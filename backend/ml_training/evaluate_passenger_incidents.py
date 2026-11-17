#!/usr/bin/env python3
"""
Safar Setu — Offline Passenger Incident Evaluation Pipeline
Module: backend/ml_training/evaluate_passenger_incidents.py

Analyzes saloon video clips offline using person detection and temporal tracking:
  Criterion (a): Sudden torso tilt or forward/backward displacement of a person.
  Criterion (b): Sudden collective motion spike across several people in the same second.

Note: fight detection: planned. Current prototype evaluates physical motion spikes and torso tilt.

Usage:
  python evaluate_passenger_incidents.py [--clips <folder>] [--labels <csv_path>]

Requirements:
  - Reads labels.csv formatted as: clip,type,start_s,end_s
  - Evaluates each clip and reports detected/missed and detection delay.
  - Computes false alerts per minute on clips labelled 'normal'.
  - If no clips exist, explicitly reports so and exits cleanly.
"""

import os
import sys
import csv
import math
import argparse
from typing import List, Dict, Any, Tuple

try:
    import cv2
    import numpy as np
except ImportError as e:
    print(f"Error: Required dependency missing ({e}). Please run inside the project virtual environment.")
    sys.exit(1)


def compute_iou(box1: Tuple[int, int, int, int], box2: Tuple[int, int, int, int]) -> float:
    """Computes IoU between two bounding boxes: (x, y, w, h)."""
    x1, y1, w1, h1 = box1
    x2, y2, w2, h2 = box2

    xi1 = max(x1, x2)
    yi1 = max(y1, y2)
    xi2 = min(x1 + w1, x2 + w2)
    yi2 = min(y1 + h1, y2 + h2)

    inter_w = max(0, xi2 - xi1)
    inter_h = max(0, yi2 - yi1)
    inter_area = inter_w * inter_h

    union_area = (w1 * h1) + (w2 * h2) - inter_area
    return inter_area / union_area if union_area > 0 else 0.0


class OfflinePassengerTracker:
    """
    Offline equivalent of frontend/src/services/vision/passengerIncidentTracker.js.
    Maintains temporal person tracks and evaluates criteria (a) and (b).
    """

    def __init__(
        self,
        tilt_thresh_deg: float = 42.0,
        disp_thresh_px: float = 85.0,
        spike_count_thresh: int = 4,
        persistence_sec: float = 1.4,
        cooldown_sec: float = 30.0,
    ):
        self.tilt_thresh_deg = tilt_thresh_deg
        self.disp_thresh_px = disp_thresh_px
        self.spike_count_thresh = spike_count_thresh
        self.persistence_sec = persistence_sec
        self.cooldown_sec = cooldown_sec

        self.tracks: Dict[int, Dict[str, Any]] = {}
        self.next_track_id = 1
        self.candidate_start_time = None
        self.last_confirmed_time = -999.0

    def reset(self):
        self.tracks.clear()
        self.next_track_id = 1
        self.candidate_start_time = None
        self.last_confirmed_time = -999.0

    def process_frame(
        self,
        detections: List[Tuple[int, int, int, int]],
        timestamp_sec: float,
        frame_w: int,
        frame_h: int,
    ) -> Dict[str, Any]:
        """
        Processes bounding boxes for current frame.
        Returns detection summary and incident confirmation flag.
        """
        matched_track_ids = set()
        unmatched_dets = []

        # 1. Associate detections with existing tracks
        for box in detections:
            x, y, w, h = box
            cx = x + w / 2.0
            cy = y + h / 2.0

            best_track_id = None
            best_score = -float("inf")

            for tid, track in self.tracks.items():
                if tid in matched_track_ids:
                    continue
                if timestamp_sec - track["last_seen"] > 1.2:
                    continue

                iou = compute_iou(box, track["last_box"])
                dist_norm = math.hypot((cx - track["cx"]) / max(1, frame_w), (cy - track["cy"]) / max(1, frame_h))
                score = iou * 2.0 - dist_norm

                if (iou > 0.10 or dist_norm < 0.22) and score > best_score:
                    best_score = score
                    best_track_id = tid

            if best_track_id is not None:
                matched_track_ids.add(best_track_id)
                t = self.tracks[best_track_id]
                t["cx"] = cx
                t["cy"] = cy
                t["last_box"] = box
                t["last_seen"] = timestamp_sec
                t["samples"].append({
                    "cx": cx,
                    "cy": cy,
                    "w": w,
                    "h": h,
                    "aspect": h / max(1.0, w),
                    "time": timestamp_sec,
                })
                # Keep rolling history up to 1.5s
                while len(t["samples"]) > 2 and (timestamp_sec - t["samples"][0]["time"]) > 1.5:
                    t["samples"].pop(0)
            else:
                unmatched_dets.append((box, cx, cy))

        # Create new tracks
        for box, cx, cy in unmatched_dets:
            tid = self.next_track_id
            self.next_track_id += 1
            self.tracks[tid] = {
                "id": tid,
                "cx": cx,
                "cy": cy,
                "last_box": box,
                "last_seen": timestamp_sec,
                "samples": [{
                    "cx": cx,
                    "cy": cy,
                    "w": box[2],
                    "h": box[3],
                    "aspect": box[3] / max(1.0, box[2]),
                    "time": timestamp_sec,
                }],
            }

        # Purge stale tracks (> 1.5s unseen)
        stale_ids = [tid for tid, tr in self.tracks.items() if timestamp_sec - tr["last_seen"] > 1.5]
        for tid in stale_ids:
            del self.tracks[tid]

        # 2. Evaluate Criterion (a) and (b)
        crit_a = False
        spike_count = 0
        max_displacement = 0.0
        max_tilt_deg = 0.0

        for track in self.tracks.values():
            if len(track["samples"]) < 2:
                continue

            now_sample = track["samples"][-1]
            target_time = timestamp_sec - 0.7
            prev_sample = min(track["samples"], key=lambda s: abs(s["time"] - target_time))

            dt = max(0.1, now_sample["time"] - prev_sample["time"])
            dx = now_sample["cx"] - prev_sample["cx"]
            dy = now_sample["cy"] - prev_sample["cy"]
            displacement = math.hypot(dx, dy)
            velocity = displacement / dt

            # Aspect ratio collapse / height drop (box-based torso tilt estimation)
            aspect_delta = abs(now_sample["aspect"] - prev_sample["aspect"]) / max(0.1, prev_sample["aspect"])
            height_drop = max(0.0, (prev_sample["h"] - now_sample["h"]) / max(1.0, prev_sample["h"]))
            tilt_deg = min(65.0, aspect_delta * 60.0 + height_drop * 45.0)

            if displacement > max_displacement:
                max_displacement = displacement
            if tilt_deg > max_tilt_deg:
                max_tilt_deg = tilt_deg

            if (displacement >= self.disp_thresh_px or tilt_deg >= self.tilt_thresh_deg) and dt <= 1.0:
                crit_a = True

            if velocity >= 38.0 or displacement >= 30.0:
                spike_count += 1

        crit_b = spike_count >= self.spike_count_thresh
        incident_active = crit_a or crit_b

        # 3. Persistence and cooldown arbitration
        incident_confirmed = False
        if incident_active:
            if self.candidate_start_time is None:
                self.candidate_start_time = timestamp_sec

            if (timestamp_sec - self.candidate_start_time) >= self.persistence_sec:
                if (timestamp_sec - self.last_confirmed_time) >= self.cooldown_sec:
                    incident_confirmed = True
                    self.last_confirmed_time = timestamp_sec
                    self.candidate_start_time = None
        else:
            self.candidate_start_time = None

        return {
            "timestamp": timestamp_sec,
            "incident_active": incident_active,
            "incident_confirmed": incident_confirmed,
            "crit_a": crit_a,
            "crit_b": crit_b,
            "spike_count": spike_count,
            "max_displacement": max_displacement,
            "max_tilt_deg": max_tilt_deg,
        }


def analyze_video_clip(
    video_path: str,
    tracker: OfflinePassengerTracker,
    hog_detector: cv2.HOGDescriptor,
) -> Tuple[List[float], float]:
    """
    Runs offline person detection & tracking across all frames of a clip.
    Returns (list_of_confirmed_event_timestamps, total_duration_seconds).
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"Warning: Could not open video file: {video_path}")
        return [], 0.0

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration_s = total_frames / max(1.0, fps)

    tracker.reset()
    confirmed_events = []
    frame_idx = 0

    # Downscale factor for real-time offline throughput
    scale = 0.5

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        timestamp_s = frame_idx / fps
        frame_idx += 1

        # Process every 6th frame (~4 Hz, matching edge PWA detection loop)
        if frame_idx % 6 != 0:
            continue

        h, w = frame.shape[:2]
        small = cv2.resize(frame, (int(w * scale), int(h * scale)))

        # Detect people with OpenCV HOG
        boxes, _ = hog_detector.detectMultiScale(
            small,
            winStride=(8, 8),
            padding=(4, 4),
            scale=1.05,
        )

        detections = []
        for bx, by, bw, bh in boxes:
            # Rescale back to native frame coords
            detections.append((
                int(bx / scale),
                int(by / scale),
                int(bw / scale),
                int(bh / scale),
            ))

        res = tracker.process_frame(detections, timestamp_s, w, h)
        if res["incident_confirmed"]:
            confirmed_events.append(timestamp_s)

    cap.release()
    return confirmed_events, duration_s


def main():
    parser = argparse.ArgumentParser(
        description="Offline evaluation of passenger incident detection on saloon CCTV clips."
    )
    parser.add_argument(
        "--clips",
        default="backend/ml_training/passenger_clips",
        help="Path to folder containing saloon video clips.",
    )
    parser.add_argument(
        "--labels",
        default="backend/ml_training/labels.csv",
        help="Path to labels.csv file (clip,type,start_s,end_s).",
    )
    parser.add_argument(
        "--torso-tilt",
        type=float,
        default=42.0,
        help="Torso tilt threshold in degrees (default: 42.0).",
    )
    parser.add_argument(
        "--disp-px",
        type=float,
        default=85.0,
        help="Displacement threshold in pixels (default: 85.0).",
    )
    parser.add_argument(
        "--spike-count",
        type=int,
        default=4,
        help="Collective motion spike person count (default: 4).",
    )
    parser.add_argument(
        "--persistence",
        type=float,
        default=1.4,
        help="Persistence window in seconds (default: 1.4s).",
    )
    parser.add_argument(
        "--cooldown",
        type=float,
        default=30.0,
        help="Alert cooldown in seconds (default: 30s).",
    )

    args = parser.parse_args()

    print("=" * 80)
    print("Safar Setu — Passenger Incident Prototype Evaluation")
    print("Architecture: Offline Frame Person Tracking & Motion Spike Arbitration")
    print("Note: fight detection: planned. System tracks torso tilt & sudden displacement.")
    print("=" * 80)

    # 1. Check if clips folder exists and has clips
    if not os.path.exists(args.clips):
        print(f"\n[Result] Clips folder not found at '{args.clips}'.")
        print("If no clips exist, say so: No clips found in evaluation directory.")
        return

    valid_exts = (".mp4", ".avi", ".mkv", ".mov", ".webm")
    available_clips = [
        f for f in os.listdir(args.clips)
        if os.path.isfile(os.path.join(args.clips, f)) and f.lower().endswith(valid_exts)
    ]

    if not available_clips:
        print(f"\n[Result] No clips found in '{args.clips}'.")
        print("If no clips exist, say so: No clips found in evaluation directory.")
        return

    # 2. Check if labels.csv exists
    if not os.path.exists(args.labels):
        print(f"\n[Result] Labels file not found at '{args.labels}'.")
        print("Please provide a ground-truth CSV with header: clip,type,start_s,end_s")
        return

    # 3. Read labels.csv
    labels_by_clip = {}
    with open(args.labels, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            clip_name = row["clip"].strip()
            labels_by_clip[clip_name] = {
                "type": row.get("type", "NORMAL").strip().upper(),
                "start_s": float(row.get("start_s", 0.0)),
                "end_s": float(row.get("end_s", 0.0)),
            }

    print(f"Loaded {len(labels_by_clip)} ground-truth clip label(s).")
    print(f"Located {len(available_clips)} video clip(s) in '{args.clips}'.")
    print("-" * 80)

    # 4. Initialize tracker and HOG detector
    tracker = OfflinePassengerTracker(
        tilt_thresh_deg=args.torso_tilt,
        disp_thresh_px=args.disp_px,
        spike_count_thresh=args.spike_count,
        persistence_sec=args.persistence,
        cooldown_sec=args.cooldown,
    )

    hog = cv2.HOGDescriptor()
    hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())

    results = []
    normal_clips_duration_s = 0.0
    normal_clips_false_alerts = 0

    for clip_name in available_clips:
        clip_path = os.path.join(args.clips, clip_name)
        gt = labels_by_clip.get(clip_name, {"type": "NORMAL", "start_s": 0.0, "end_s": 0.0})

        detected_events, duration_s = analyze_video_clip(clip_path, tracker, hog)
        is_normal = gt["type"] in ("NORMAL", "NONE", "CLEAR")

        if is_normal:
            false_count = len(detected_events)
            normal_clips_duration_s += duration_s
            normal_clips_false_alerts += false_count
            res_entry = {
                "clip": clip_name,
                "label": gt["type"],
                "status": "NORMAL" if false_count == 0 else f"FALSE ALERTS ({false_count})",
                "detection_time": f"{detected_events}" if detected_events else "None",
                "delay_s": "—",
                "duration_s": round(duration_s, 1),
            }
        else:
            # Check if an event was detected within the ground-truth temporal window
            detected_in_window = [
                t for t in detected_events
                if (gt["start_s"] - 0.5) <= t <= (gt["end_s"] + 1.2)
            ]

            if detected_in_window:
                first_det = detected_in_window[0]
                delay = max(0.0, first_det - gt["start_s"])
                status = "DETECTED"
                det_time_str = f"{first_det:.2f}s"
                delay_str = f"{delay:.2f}s"
            else:
                status = "MISSED"
                det_time_str = f"{detected_events}" if detected_events else "None"
                delay_str = "N/A"

            res_entry = {
                "clip": clip_name,
                "label": gt["type"],
                "status": status,
                "detection_time": det_time_str,
                "delay_s": delay_str,
                "duration_s": round(duration_s, 1),
            }

        results.append(res_entry)

    # 5. Print Output Summary Table
    print("\n" + "=" * 80)
    print(f"{'Clip Name':<32} | {'Label':<18} | {'Status':<14} | {'Det Time':<10} | {'Delay':<8}")
    print("-" * 80)
    for r in results:
        print(f"{r['clip']:<32} | {r['label']:<18} | {r['status']:<14} | {r['detection_time']:<10} | {r['delay_s']:<8}")

    print("=" * 80)

    # 6. Report False Alerts per Minute on Normal Clips
    total_normal_mins = normal_clips_duration_s / 60.0
    if total_normal_mins > 0:
        fa_rate = normal_clips_false_alerts / total_normal_mins
        print(f"Normal Footage Total Duration: {normal_clips_duration_s:.1f}s ({total_normal_mins:.2f} min)")
        print(f"Total False Alerts on Normal:  {normal_clips_false_alerts}")
        print(f"False Alerts per Minute:       {fa_rate:.2f} alerts/min")
    else:
        print("No normal ground-truth clips found in dataset to evaluate false alert rate.")

    print("\nEvaluation complete. Note: fight detection: planned.")


if __name__ == "__main__":
    main()
