#!/usr/bin/env python3
"""
generate_sample_video.py — Sample College Bus In-Cabin Video Generator

Generates a realistic 15-second (30 FPS, 450 frames) test video:
  frontend/public/sample_bus_trip.mp4

Contains sequential active safety events for testing the dashboard's
live inference pipeline:
  00:00 - 00:03: Normal attentive driving (alert eyes EAR ~ 0.32, mouth closed)
  00:03 - 00:06: Drowsiness onset (eyes closing EAR < 0.21, drooping head)
  00:06 - 00:09: Cell phone usage (phone appears at ear, head tilted)
  00:09 - 00:12: Fatigue yawning (mouth open wide MAR > 0.60)
  00:12 - 00:15: Recovery & approaching NH-44 Patnitop mountain curve

Zero placeholders, pure OpenCV rendering with MP4V encoding.
"""

from __future__ import annotations

import sys
import math
import argparse
from pathlib import Path
import cv2
import numpy as np


def generate_video(
    output_path: Path,
    width: int = 640,
    height: int = 480,
    fps: int = 30,
    duration_sec: int = 15,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    total_frames = fps * duration_sec

    # Try MP4V / avc1 / H264 fourcc
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(output_path), fourcc, fps, (width, height))
    if not writer.isOpened():
        fourcc = cv2.VideoWriter_fourcc(*"XVID")
        writer = cv2.VideoWriter(str(output_path), fourcc, fps, (width, height))

    print(f"Generating {duration_sec}s sample video ({total_frames} frames) to {output_path}...")

    face_cx = int(width * 0.50)
    face_cy = int(height * 0.40)
    face_w = 160
    face_h = 210

    for frame_idx in range(total_frames):
        t = frame_idx / fps  # Current timestamp in seconds
        img = np.zeros((height, width, 3), dtype=np.uint8)

        # 1. Determine State
        if t < 3.0:
            state = "normal"
            lighting = "day"
            ear_sim = 0.32
            mar_sim = 0.16
            yaw_sim = 0.0
            phone_present = False
        elif t < 6.0:
            state = "drowsy"
            lighting = "day"
            progress = (t - 3.0) / 3.0
            ear_sim = max(0.12, 0.32 - progress * 0.22)  # Drops below 0.21
            mar_sim = 0.16
            yaw_sim = progress * 8.0
            phone_present = False
        elif t < 9.0:
            state = "phone"
            lighting = "day"
            ear_sim = 0.30
            mar_sim = 0.18
            yaw_sim = -18.0  # Head turned slightly towards phone
            phone_present = True
        elif t < 12.0:
            state = "yawning"
            lighting = "tunnel"  # Bus enters tunnel
            progress = (t - 9.0) / 3.0
            ear_sim = 0.24
            mar_sim = min(0.78, 0.18 + math.sin(progress * math.pi) * 0.65)  # Spikes above 0.60
            yaw_sim = 0.0
            phone_present = False
        else:
            state = "curve_approach"
            lighting = "day"
            ear_sim = 0.32
            mar_sim = 0.16
            yaw_sim = math.sin(t * 2.0) * 12.0
            phone_present = False

        # 2. Render Windshield, Highway & Cabin
        if lighting == "tunnel":
            sky_col = (55, 50, 45)
            road_col = (30, 25, 25)
            cabin_col = (25, 22, 20)
            seat_col = (40, 35, 30)
            skin_col = (135, 110, 95)
        else:
            sky_col = (220, 205, 185)
            road_col = (85, 80, 75)
            cabin_col = (45, 42, 40)
            seat_col = (60, 50, 45)
            skin_col = (195, 160, 140)

        # Windshield
        cv2.rectangle(img, (0, 0), (width, int(height * 0.70)), sky_col, -1)

        # Moving road / curve simulation
        road_shift = int(math.sin(t * 1.5) * 40)
        curve_pts = np.array([
            [0, int(height * 0.52)],
            [int(width * 0.25) + road_shift, int(height * 0.42)],
            [int(width * 0.55) + road_shift, int(height * 0.48)],
            [int(width * 0.85) + road_shift, int(height * 0.38)],
            [width, int(height * 0.48)],
            [width, int(height * 0.70)],
            [0, int(height * 0.70)]
        ], np.int32)
        cv2.fillPoly(img, [curve_pts], road_col)

        # Cabin dashboard
        cv2.rectangle(img, (0, int(height * 0.65)), (width, height), cabin_col, -1)
        # Seat
        cv2.rectangle(img, (int(width * 0.32), int(height * 0.15)), (int(width * 0.68), int(height * 0.85)), seat_col, -1)
        # Steering Wheel with slight vibration
        steer_vib = int(math.sin(frame_idx * 0.4) * 2)
        cv2.ellipse(img, (int(width * 0.50) + steer_vib, int(height * 0.90)), (130, 90), 0, 0, 360, (20, 20, 20), 16)

        # 3. Render Driver Head & Face
        cur_head_y = face_cy + (20 if state == "drowsy" else 0)
        cur_head_x = face_cx + int(yaw_sim * 1.5)

        # Head ellipse
        cv2.ellipse(img, (cur_head_x, cur_head_y), (face_w // 2, face_h // 2), 0, 0, 360, skin_col, -1)
        # Hair
        cv2.ellipse(img, (cur_head_x, cur_head_y - 40), (face_w // 2 + 5, 60), 0, 180, 360, (30, 25, 20), -1)

        # Eyes
        eye_y = cur_head_y - 20
        left_eye = (cur_head_x - 36, eye_y)
        right_eye = (cur_head_x + 36, eye_y)

        if ear_sim < 0.21:
            # Closed eyes / micro-sleep
            cv2.line(img, (left_eye[0] - 18, left_eye[1]), (left_eye[0] + 18, left_eye[1]), (40, 30, 25), 4)
            cv2.line(img, (right_eye[0] - 18, right_eye[1]), (right_eye[0] + 18, right_eye[1]), (40, 30, 25), 4)
        else:
            # Open eyes
            eye_radius = int(8 + (ear_sim - 0.21) * 25)
            cv2.circle(img, left_eye, max(3, eye_radius), (255, 255, 255), -1)
            cv2.circle(img, right_eye, max(3, eye_radius), (255, 255, 255), -1)
            cv2.circle(img, left_eye, 4, (15, 10, 10), -1)
            cv2.circle(img, right_eye, 4, (15, 10, 10), -1)

        # Mouth
        mouth_y = cur_head_y + 52
        if mar_sim > 0.60:
            # Wide yawning mouth
            yawn_h = int((mar_sim - 0.18) * 80)
            cv2.ellipse(img, (cur_head_x, mouth_y), (24, yawn_h // 2), 0, 0, 360, (40, 15, 15), -1)
            cv2.ellipse(img, (cur_head_x, mouth_y), (24, yawn_h // 2), 0, 0, 360, (40, 30, 25), 3)
        else:
            cv2.line(img, (cur_head_x - 22, mouth_y), (cur_head_x + 22, mouth_y), (40, 30, 25), 4)

        # Phone
        if phone_present:
            p_x = cur_head_x + 78
            p_y = cur_head_y - 12
            cv2.rectangle(img, (p_x - 20, p_y - 44), (p_x + 20, p_y + 44), (25, 25, 28), -1)
            cv2.rectangle(img, (p_x - 16, p_y - 38), (p_x + 16, p_y + 38), (140, 160, 180), -1)
            cv2.ellipse(img, (p_x, p_y + 40), (22, 28), 0, 0, 360, skin_col, -1)

        # 4. On-Screen Display (OSD) HUD
        font = cv2.FONT_HERSHEY_SIMPLEX
        time_str = f"T+{t:04.1f}s | CAM-01 AIS140 CABIN DMS [BUS JK02-1234]"
        state_str = f"STATUS: {state.upper()} | EAR: {ear_sim:.2f} | MAR: {mar_sim:.2f}"
        cv2.putText(img, time_str, (16, 28), font, 0.52, (240, 240, 240), 2, cv2.LINE_AA)
        
        # Color code alert status on OSD
        hud_col = (40, 200, 40) if state in ["normal", "curve_approach"] else (40, 40, 220)
        cv2.putText(img, state_str, (16, 56), font, 0.48, hud_col, 2, cv2.LINE_AA)

        writer.write(img)

    writer.release()
    file_size_mb = output_path.stat().st_size / (1024 * 1024)
    print(f"Sample bus trip video created successfully: {output_path} ({file_size_mb:.2f} MB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Sample Bus Cabin Video Generator")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("frontend/public/sample_bus_trip.mp4"),
        help="Target video file path",
    )
    args = parser.parse_args()
    generate_video(args.output)
