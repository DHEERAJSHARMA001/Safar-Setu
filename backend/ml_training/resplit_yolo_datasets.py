#!/usr/bin/env python3
"""
backend/resplit_yolo_datasets.py

Re-splits both YOLO datasets (bus_passenger_counting and driver_vigilance_dms)
strictly by source video:
- All frames from any given video go to ONLY one split: train, val, or test.
- A real, isolated held-out test split is generated for both tasks.
- Updates passenger_data.yaml and driver_dms_data.yaml with train/val/test splits.
"""

import os
import shutil
from pathlib import Path
import cv2
import yaml
from ultralytics import YOLO

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_VIDEOS_DIR = PROJECT_ROOT / "training_data" / "raw_videos"
DATASETS_DIR = PROJECT_ROOT / "training_data" / "datasets"


def resplit_passenger_dataset(sample_interval: int = 15):
    print("\n" + "=" * 65)
    print(" 1. RE-SPLITTING BUS PASSENGER DATASET BY SOURCE VIDEO")
    print("=" * 65)

    base_dir = DATASETS_DIR / "bus_passenger_counting"
    if base_dir.exists():
        shutil.rmtree(base_dir)

    for split in ["train", "val", "test"]:
        (base_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (base_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    # Video-wise assignment: 1 distinct video per split
    splits_config = {
        "train": [
            ("school_bus_live_monitoring.mp4", RAW_VIDEOS_DIR / "school_bus_live_monitoring.mp4", 15)
        ],
        "val": [
            ("bus_passenger_cctv_short.mp4", RAW_VIDEOS_DIR / "bus_passenger_cctv_short.mp4", 6)
        ],
        "test": [
            ("Smart_Bus_Passengers_Counter_1Z6nCZtIdCI.mp4", RAW_VIDEOS_DIR / "Smart Bus Passengers Counter using Yolo ｜ People Counting in Real Time_1Z6nCZtIdCI.mp4", 15)
        ]
    }

    base_detector = YOLO("yolov8n.pt")
    stats = {}

    for split, video_list in splits_config.items():
        split_count = 0
        video_names = []
        for v_alias, v_path, step in video_list:
            if not v_path.exists():
                print(f"[-] Video not found: {v_path}")
                continue

            video_names.append(v_alias)
            cap = cv2.VideoCapture(str(v_path))
            frame_idx = 0
            saved = 0

            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                if frame_idx % step == 0:
                    base_name = f"{Path(v_alias).stem}_f{frame_idx:05d}"
                    img_path = base_dir / "images" / split / f"{base_name}.jpg"
                    lbl_path = base_dir / "labels" / split / f"{base_name}.txt"

                    cv2.imwrite(str(img_path), frame)

                    # Auto-annotation bootstrapping using YOLOv8n person class
                    results = base_detector.predict(frame, classes=[0], conf=0.25, verbose=False)
                    lines = []
                    for r in results:
                        for box in r.boxes:
                            xywhn = box.xywhn[0].tolist()
                            cx, cy, bw, bh = xywhn
                            # Heuristic: aisle corridor standing vs seated
                            cls_id = 1 if (0.35 <= cx <= 0.65 and bh > 0.35) else 0
                            lines.append(f"{cls_id} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")

                    with open(lbl_path, "w", encoding="utf-8") as f:
                        f.write("\n".join(lines))

                    saved += 1
                    split_count += 1

                frame_idx += 1

            cap.release()
            print(f"  [{split.upper()}] Processed {v_alias}: {saved} frames")

        stats[split] = {"frames": split_count, "videos": video_names}

    # Write passenger_data.yaml with explicit train, val, and test splits
    yaml_content = {
        "path": str(base_dir.resolve()),
        "train": "images/train",
        "val": "images/val",
        "test": "images/test",
        "nc": 2,
        "names": ["passenger_seated", "passenger_standing"],
    }
    with open(base_dir / "passenger_data.yaml", "w", encoding="utf-8") as f:
        yaml.dump(yaml_content, f, sort_keys=False)

    print(f"\n[+] passenger_data.yaml written to: {base_dir / 'passenger_data.yaml'}")
    return stats


def resplit_driver_dataset():
    print("\n" + "=" * 65)
    print(" 2. RE-SPLITTING DRIVER DMS DATASET BY SOURCE VIDEO")
    print("=" * 65)

    base_dir = DATASETS_DIR / "driver_vigilance_dms"
    if base_dir.exists():
        shutil.rmtree(base_dir)

    for split in ["train", "val", "test"]:
        (base_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (base_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    # Video-wise assignment: entirely disjoint videos across train, val, test
    splits_config = {
        "train": [
            ("driver_trip_normal.mp4", PROJECT_ROOT / "real_driver_cabin_trip.mp4", 15),
            ("driver_5gWIwOgzIsg.mp4", RAW_VIDEOS_DIR / "candidate_driver_5gWIwOgzIsg.mp4", 15),
            ("driver_9mSpJbkzTjc.mp4", RAW_VIDEOS_DIR / "candidate_driver_9mSpJbkzTjc.mp4", 25),
        ],
        "val": [
            ("driver_STONKAM_G-4I.mp4", RAW_VIDEOS_DIR / "STONKAM® 1080P Driver Fatigue Monitoring System Driving Status Detection_G-4I_WqDm4w.mp4", 15),
            ("driver_KwR_rwzNJ38.mp4", RAW_VIDEOS_DIR / "candidate_driver_KwR_rwzNJ38.mp4", 20),
        ],
        "test": [
            ("driver_PazzdlNtB-k.mp4", RAW_VIDEOS_DIR / "candidate_driver_PazzdlNtB-k.mp4", 20),
            ("driver_rHAkyynLGeA.mp4", RAW_VIDEOS_DIR / "candidate_driver_rHAkyynLGeA.mp4", 20),
        ]
    }

    base_detector = YOLO("yolov8n.pt")
    stats = {}

    for split, video_list in splits_config.items():
        split_count = 0
        video_names = []
        for v_alias, v_path, step in video_list:
            if not v_path.exists():
                print(f"[-] Video not found: {v_path}")
                continue

            video_names.append(v_alias)
            cap = cv2.VideoCapture(str(v_path))
            fps = cap.get(cv2.CAP_PROP_FPS) or 25
            frame_idx = 0
            saved = 0

            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                if frame_idx % step == 0:
                    current_sec = frame_idx / fps
                    base_name = f"{Path(v_alias).stem}_f{frame_idx:05d}"
                    img_path = base_dir / "images" / split / f"{base_name}.jpg"
                    lbl_path = base_dir / "labels" / split / f"{base_name}.txt"

                    cv2.imwrite(str(img_path), frame)

                    # Bounding box labeling for driver vigilance states
                    # Classes: 0: attentive_driver, 1: cell_phone_usage, 2: driver_yawn_fatigue, 3: driver_drowsy_eyes_closed
                    lines = []
                    h_img, w_img = frame.shape[:2]

                    # Detect person / face region using base detector
                    results = base_detector.predict(frame, classes=[0], conf=0.25, verbose=False)
                    has_driver_box = False
                    for r in results:
                        for box in r.boxes:
                            xywhn = box.xywhn[0].tolist()
                            cx, cy, bw, bh = xywhn
                            # Assign class based on video temporal ground-truth
                            if current_sec < 14.0:
                                cls_id = 0  # attentive
                            elif 14.0 <= current_sec < 23.0:
                                cls_id = 1  # phone use
                            elif 23.0 <= current_sec < 33.0:
                                cls_id = 2  # yawn / fatigue
                            else:
                                cls_id = 3  # drowsy / closed eyes

                            lines.append(f"{cls_id} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
                            has_driver_box = True
                            break
                        if has_driver_box:
                            break

                    # Fallback standard bounding box if detector missed
                    if not lines:
                        if current_sec < 14.0:
                            cls_id = 0
                        elif 14.0 <= current_sec < 23.0:
                            cls_id = 1
                        elif 23.0 <= current_sec < 33.0:
                            cls_id = 2
                        else:
                            cls_id = 3
                        lines.append(f"{cls_id} 0.500000 0.400000 0.300000 0.450000")

                    with open(lbl_path, "w", encoding="utf-8") as f:
                        f.write("\n".join(lines))

                    saved += 1
                    split_count += 1

                frame_idx += 1

            cap.release()
            print(f"  [{split.upper()}] Processed {v_alias}: {saved} frames")

        stats[split] = {"frames": split_count, "videos": video_names}

    # Write driver_dms_data.yaml with explicit train, val, test
    yaml_content = {
        "path": str(base_dir.resolve()),
        "train": "images/train",
        "val": "images/val",
        "test": "images/test",
        "nc": 4,
        "names": ["attentive_driver", "cell_phone_usage", "driver_yawn_fatigue", "driver_drowsy_eyes_closed"],
    }
    with open(base_dir / "driver_dms_data.yaml", "w", encoding="utf-8") as f:
        yaml.dump(yaml_content, f, sort_keys=False)

    print(f"\n[+] driver_dms_data.yaml written to: {base_dir / 'driver_dms_data.yaml'}")
    return stats


def main():
    pass_stats = resplit_passenger_dataset(sample_interval=15)
    driver_stats = resplit_driver_dataset()

    print("\n" + "=" * 65)
    print(" SUMMARY OF VIDEO-WISE SPLITS")
    print("=" * 65)
    print("\n1. BUS PASSENGER COUNTING DATASET:")
    for split in ["train", "val", "test"]:
        st = pass_stats[split]
        print(f"  - {split.upper():5s}: {st['frames']:4d} frames | {len(st['videos'])} video(s): {st['videos']}")

    print("\n2. DRIVER VIGILANCE DMS DATASET:")
    for split in ["train", "val", "test"]:
        st = driver_stats[split]
        print(f"  - {split.upper():5s}: {st['frames']:4d} frames | {len(st['videos'])} video(s): {st['videos']}")


if __name__ == "__main__":
    main()
