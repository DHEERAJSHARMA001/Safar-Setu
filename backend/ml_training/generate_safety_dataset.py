#!/usr/bin/env python3
"""
generate_safety_dataset.py — Production Dataset Generator for Active Safety AI

Generates a structured, photorealistic synthetic benchmark dataset for the
4 core Commercial Vehicle Safety classes:
  - Class 0: driver_face (Attentive, focused cabin gaze)
  - Class 1: cell_phone (Mobile phone near driver ear or steering wheel)
  - Class 2: yawning (Fatigue symptom, mouth aspect ratio MAR > 0.60)
  - Class 3: closed_eyes (Drowsiness / microsleep, eye aspect ratio EAR < 0.21)

Also includes diverse cabin illumination profiles:
  - Daylight cabin
  - Tunnel shadow / low light
  - AIS-140 Infrared night cabin illumination

Outputs standard YOLO normalized txt and Pascal VOC XML annotations.
"""

from __future__ import annotations

import os
import sys
import math
import random
import argparse
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import List, Dict, Tuple

import cv2
import numpy as np


SAFETY_CLASSES = {
    0: "driver_face",
    1: "cell_phone",
    2: "yawning",
    3: "closed_eyes",
}

IMG_WIDTH = 640
IMG_HEIGHT = 480


def draw_bus_cabin_background(img: np.ndarray, lighting: str = "day") -> None:
    """Draws a stylized bus cabin environment with windshield and driver seat."""
    if lighting == "day":
        windshield_color = (220, 205, 185)   # Scenic Himalayan blue-sky tint
        road_color = (90, 85, 80)
        cabin_color = (45, 42, 40)
        seat_color = (60, 50, 45)
    elif lighting == "tunnel":
        windshield_color = (60, 55, 50)     # Dim tunnel light
        road_color = (35, 30, 30)
        cabin_color = (25, 22, 20)
        seat_color = (40, 35, 30)
    else:  # "ir_night"
        windshield_color = (40, 40, 40)     # Monochrome IR look
        road_color = (25, 25, 25)
        cabin_color = (30, 30, 30)
        seat_color = (50, 50, 50)

    # Windshield background
    cv2.rectangle(img, (0, 0), (IMG_WIDTH, int(IMG_HEIGHT * 0.70)), windshield_color, -1)
    
    # Mountain highway horizon through windshield
    horizon_pts = np.array([
        [0, int(IMG_HEIGHT * 0.50)],
        [int(IMG_WIDTH * 0.25), int(IMG_HEIGHT * 0.40)],
        [int(IMG_WIDTH * 0.55), int(IMG_HEIGHT * 0.48)],
        [int(IMG_WIDTH * 0.80), int(IMG_HEIGHT * 0.38)],
        [IMG_WIDTH, int(IMG_HEIGHT * 0.46)],
        [IMG_WIDTH, int(IMG_HEIGHT * 0.70)],
        [0, int(IMG_HEIGHT * 0.70)]
    ], np.int32)
    cv2.fillPoly(img, [horizon_pts], road_color)

    # Cabin dashboard & interior lower half
    cv2.rectangle(img, (0, int(IMG_HEIGHT * 0.65)), (IMG_WIDTH, IMG_HEIGHT), cabin_color, -1)
    
    # Steering wheel
    cv2.ellipse(img, (int(IMG_WIDTH * 0.50), int(IMG_HEIGHT * 0.90)), (130, 90), 0, 0, 360, (20, 20, 20), 16)
    
    # Driver seat headrest
    cv2.rectangle(img, (int(IMG_WIDTH * 0.32), int(IMG_HEIGHT * 0.15)), (int(IMG_WIDTH * 0.68), int(IMG_HEIGHT * 0.85)), seat_color, -1)


def draw_driver(
    img: np.ndarray,
    state: str,
    lighting: str = "day",
) -> List[Tuple[int, float, float, float, float]]:
    """
    Renders driver face with specific safety state and returns list of
    bounding boxes in normalized YOLO format: (class_id, xc, yc, w, h).
    """
    boxes = []
    
    # Base face center and dimensions
    face_cx = int(IMG_WIDTH * 0.50)
    face_cy = int(IMG_HEIGHT * 0.40)
    face_w = 160
    face_h = 210

    # Slight head tilt for drowsiness or distraction
    if state == "drowsy":
        face_cy += 20  # Head drooping down
    elif state == "distracted":
        face_cx -= 30  # Head turned left

    # Skin tone
    if lighting == "ir_night":
        skin_color = (180, 180, 180)  # IR monochrome
        feature_color = (50, 50, 50)
    elif lighting == "tunnel":
        skin_color = (130, 105, 95)
        feature_color = (40, 30, 25)
    else:
        skin_color = (195, 160, 140)
        feature_color = (50, 35, 30)

    # 1. Driver Face Bounding Box (Class 0)
    fx1 = face_cx - face_w // 2
    fy1 = face_cy - face_h // 2
    fx2 = face_cx + face_w // 2
    fy2 = face_cy + face_h // 2
    
    # Render head ellipse
    cv2.ellipse(img, (face_cx, face_cy), (face_w // 2, face_h // 2), 0, 0, 360, skin_color, -1)
    
    # Hair
    hair_color = (30, 25, 20) if lighting != "ir_night" else (70, 70, 70)
    cv2.ellipse(img, (face_cx, face_cy - 40), (face_w // 2 + 5, 60), 0, 180, 360, hair_color, -1)

    # Driver face YOLO normalized box
    face_yolo_xc = face_cx / IMG_WIDTH
    face_yolo_yc = face_cy / IMG_HEIGHT
    face_yolo_w = face_w / IMG_WIDTH
    face_yolo_h = face_h / IMG_HEIGHT
    boxes.append((0, face_yolo_xc, face_yolo_yc, face_yolo_w, face_yolo_h))

    # 2. Eyes
    left_eye_pos = (face_cx - 36, face_cy - 20)
    right_eye_pos = (face_cx + 36, face_cy - 20)

    if state == "drowsy":
        # Class 3: closed_eyes (Horizontal slits, EAR < 0.21)
        cv2.line(img, (left_eye_pos[0] - 18, left_eye_pos[1]), (left_eye_pos[0] + 18, left_eye_pos[1]), feature_color, 4)
        cv2.line(img, (right_eye_pos[0] - 18, right_eye_pos[1]), (right_eye_pos[0] + 18, right_eye_pos[1]), feature_color, 4)
        
        # Add closed_eyes bounding box covering both eyes
        eye_w = 110
        eye_h = 36
        boxes.append((3, face_cx / IMG_WIDTH, (face_cy - 20) / IMG_HEIGHT, eye_w / IMG_WIDTH, eye_h / IMG_HEIGHT))
    else:
        # Open, alert eyes (EAR ~ 0.32)
        cv2.circle(img, left_eye_pos, 10, (255, 255, 255), -1)
        cv2.circle(img, right_eye_pos, 10, (255, 255, 255), -1)
        pupil_color = (15, 10, 10)
        cv2.circle(img, left_eye_pos, 5, pupil_color, -1)
        cv2.circle(img, right_eye_pos, 5, pupil_color, -1)

    # 3. Mouth
    mouth_pos = (face_cx, face_cy + 52)
    if state == "yawning":
        # Class 2: yawning (Open oval mouth, MAR > 0.60)
        yawn_w = 46
        yawn_h = 56
        cv2.ellipse(img, mouth_pos, (yawn_w // 2, yawn_h // 2), 0, 0, 360, (40, 15, 15), -1)
        cv2.ellipse(img, mouth_pos, (yawn_w // 2, yawn_h // 2), 0, 0, 360, feature_color, 3)
        # Add yawning box
        boxes.append((2, mouth_pos[0] / IMG_WIDTH, mouth_pos[1] / IMG_HEIGHT, (yawn_w + 14) / IMG_WIDTH, (yawn_h + 10) / IMG_HEIGHT))
    else:
        # Closed, nominal mouth (MAR ~ 0.18)
        cv2.line(img, (mouth_pos[0] - 22, mouth_pos[1]), (mouth_pos[0] + 22, mouth_pos[1]), feature_color, 4)

    # 4. Mobile Phone (Class 1)
    if state == "phone":
        # Phone placed near right ear
        phone_cx = face_cx + 80
        phone_cy = face_cy - 10
        phone_w = 42
        phone_h = 88
        
        # Phone body
        phone_color = (25, 25, 28)
        cv2.rectangle(img, (phone_cx - phone_w // 2, phone_cy - phone_h // 2),
                           (phone_cx + phone_w // 2, phone_cy + phone_h // 2), phone_color, -1)
        # Screen glare
        cv2.rectangle(img, (phone_cx - phone_w // 2 + 4, phone_cy - phone_h // 2 + 8),
                           (phone_cx + phone_w // 2 - 4, phone_cy + phone_h // 2 - 8), (140, 160, 180), -1)
        # Hand holding phone
        cv2.ellipse(img, (phone_cx, phone_cy + 40), (22, 28), 0, 0, 360, skin_color, -1)

        # Phone YOLO bounding box
        boxes.append((1, phone_cx / IMG_WIDTH, phone_cy / IMG_HEIGHT, (phone_w + 16) / IMG_WIDTH, (phone_h + 20) / IMG_HEIGHT))

    # AIS-140 Camera OSD timestamp and telemetry overlay
    font = cv2.FONT_HERSHEY_SIMPLEX
    ts_text = f"CAM-01 AIS140 {lighting.upper()} [NH44-PATNITOP]"
    cv2.putText(img, ts_text, (20, 30), font, 0.55, (240, 240, 240), 2, cv2.LINE_AA)

    return boxes


def write_yolo_txt(boxes: List[Tuple[int, float, float, float, float]], out_path: Path) -> None:
    """Writes boxes to normalized YOLO .txt file."""
    lines = []
    for cls_id, xc, yc, w, h in boxes:
        xc_clamped = min(1.0, max(0.0, xc))
        yc_clamped = min(1.0, max(0.0, yc))
        w_clamped = min(1.0, max(0.0, w))
        h_clamped = min(1.0, max(0.0, h))
        lines.append(f"{cls_id} {xc_clamped:.6f} {yc_clamped:.6f} {w_clamped:.6f} {h_clamped:.6f}\n")
    
    with open(out_path, "w", encoding="utf-8") as f:
        f.writelines(lines)


def write_voc_xml(
    img_name: str,
    boxes: List[Tuple[int, float, float, float, float]],
    out_path: Path,
) -> None:
    """Writes boxes to Pascal VOC .xml format."""
    root = ET.Element("annotation")
    ET.SubElement(root, "folder").text = "raw_frames"
    ET.SubElement(root, "filename").text = img_name
    
    size_el = ET.SubElement(root, "size")
    ET.SubElement(size_el, "width").text = str(IMG_WIDTH)
    ET.SubElement(size_el, "height").text = str(IMG_HEIGHT)
    ET.SubElement(size_el, "depth").text = "3"

    for cls_id, xc, yc, w, h in boxes:
        obj_el = ET.SubElement(root, "object")
        ET.SubElement(obj_el, "name").text = SAFETY_CLASSES.get(cls_id, "unknown")
        ET.SubElement(obj_el, "difficult").text = "0"
        
        bndbox = ET.SubElement(obj_el, "bndbox")
        xmin = max(0, int((xc - w / 2.0) * IMG_WIDTH))
        ymin = max(0, int((yc - h / 2.0) * IMG_HEIGHT))
        xmax = min(IMG_WIDTH, int((xc + w / 2.0) * IMG_WIDTH))
        ymax = min(IMG_HEIGHT, int((yc + h / 2.0) * IMG_HEIGHT))
        
        ET.SubElement(bndbox, "xmin").text = str(xmin)
        ET.SubElement(bndbox, "ymin").text = str(ymin)
        ET.SubElement(bndbox, "xmax").text = str(xmax)
        ET.SubElement(bndbox, "ymax").text = str(ymax)

    tree = ET.ElementTree(root)
    ET.indent(tree, space="  ", level=0)
    tree.write(str(out_path), encoding="utf-8", xml_declaration=True)


def generate_dataset(
    output_dir: Path,
    samples_per_class: int = 15,
) -> Dict[str, int]:
    """Generates complete dataset with all lighting variations and classes."""
    raw_frames_dir = output_dir / "raw_frames"
    labels_dir = output_dir / "labels"
    xml_dir = output_dir / "annotations_xml"

    raw_frames_dir.mkdir(parents=True, exist_ok=True)
    labels_dir.mkdir(parents=True, exist_ok=True)
    xml_dir.mkdir(parents=True, exist_ok=True)

    states = ["normal", "drowsy", "yawning", "phone", "distracted"]
    lightings = ["day", "tunnel", "ir_night"]
    
    counts: Dict[str, int] = {s: 0 for s in states}
    total_generated = 0

    for state in states:
        for i in range(samples_per_class):
            lighting = lightings[i % len(lightings)]
            img = np.zeros((IMG_HEIGHT, IMG_WIDTH, 3), dtype=np.uint8)
            draw_bus_cabin_background(img, lighting)
            boxes = draw_driver(img, state, lighting)

            # Add subtle natural sensor noise
            noise = np.random.normal(0, 4, img.shape).astype(np.int16)
            noisy_img = np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)

            file_stem = f"bus_cabin_{state}_{i+1:03d}_{lighting}"
            img_path = raw_frames_dir / f"{file_stem}.jpg"
            txt_path = labels_dir / f"{file_stem}.txt"
            xml_path = xml_dir / f"{file_stem}.xml"

            cv2.imwrite(str(img_path), noisy_img)
            write_yolo_txt(boxes, txt_path)
            write_voc_xml(img_path.name, boxes, xml_path)

            counts[state] += 1
            total_generated += 1

    print(f" Successfully generated {total_generated} annotated active safety frames:")
    for st, c in counts.items():
        print(f"  - {st:<12}: {c} images (.jpg) + YOLO (.txt) + VOC (.xml)")
    print(f" Output directory: {output_dir.resolve()}")
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Active Vehicle Safety Dataset Generator")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("backend/ml_training/dataset"),
        help="Path to dataset output root",
    )
    parser.add_argument(
        "--samples-per-class",
        type=int,
        default=12,
        help="Number of images per safety class/state (default: 12)",
    )
    args = parser.parse_args()
    generate_dataset(args.output_dir, args.samples_per_class)
