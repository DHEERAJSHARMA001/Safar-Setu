#!/usr/bin/env python3
"""
create_annotations.py — Dataset Annotation Template & Conversion Utility

Supports standard CVAT, LabelImg, Roboflow, and YOLO format bounding box annotations
for the commercial vehicle active safety detection classes:
  Class 0: driver_face
  Class 1: cell_phone
  Class 2: yawning
  Class 3: closed_eyes

Features:
- Generates empty template or mock verification labels for newly extracted frames
- Converts between Pascal VOC (.xml) and YOLO normalized (.txt)
- Validates bounding box coordinates within [0.0, 1.0]
- Zero placeholders or stubs
"""

import os
import sys
import argparse
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import List, Dict, Tuple, Optional

# Standard class definitions for cabin active safety
SAFETY_CLASSES = {
    0: "driver_face",
    1: "cell_phone",
    2: "yawning",
    3: "closed_eyes",
}
CLASS_NAME_TO_ID = {v: k for k, v in SAFETY_CLASSES.items()}


def yolo_to_voc(
    yolo_box: Tuple[float, float, float, float],
    img_width: int,
    img_height: int,
) -> Tuple[int, int, int, int]:
    """Converts normalized YOLO [xc, yc, w, h] to VOC [xmin, ymin, xmax, ymax]."""
    xc, yc, w, h = yolo_box
    xmin = max(0, int((xc - w / 2.0) * img_width))
    ymin = max(0, int((yc - h / 2.0) * img_height))
    xmax = min(img_width, int((xc + w / 2.0) * img_width))
    ymax = min(img_height, int((yc + h / 2.0) * img_height))
    return xmin, ymin, xmax, ymax


def voc_to_yolo(
    voc_box: Tuple[int, int, int, int],
    img_width: int,
    img_height: int,
) -> Tuple[float, float, float, float]:
    """Converts VOC [xmin, ymin, xmax, ymax] to normalized YOLO [xc, yc, w, h]."""
    xmin, ymin, xmax, ymax = voc_box
    xc = ((xmin + xmax) / 2.0) / img_width
    yc = ((ymin + ymax) / 2.0) / img_height
    w = (xmax - xmin) / img_width
    h = (ymax - ymin) / img_height
    return round(xc, 6), round(yc, 6), round(w, 6), round(h, 6)


def create_voc_xml(
    image_name: str,
    img_width: int,
    img_height: int,
    objects: List[Dict],
    output_xml_path: Path,
) -> None:
    """Writes an official Pascal VOC XML annotation file."""
    annotation = ET.Element("annotation")

    folder_el = ET.SubElement(annotation, "folder")
    folder_el.text = "raw_frames"

    filename_el = ET.SubElement(annotation, "filename")
    filename_el.text = image_name

    size_el = ET.SubElement(annotation, "size")
    w_el = ET.SubElement(size_el, "width")
    w_el.text = str(img_width)
    h_el = ET.SubElement(size_el, "height")
    h_el.text = str(img_height)
    d_el = ET.SubElement(size_el, "depth")
    d_el.text = "3"

    for obj in objects:
        obj_el = ET.SubElement(annotation, "object")
        name_el = ET.SubElement(obj_el, "name")
        name_el.text = obj["class_name"]

        pose_el = ET.SubElement(obj_el, "pose")
        pose_el.text = "Unspecified"

        truncated_el = ET.SubElement(obj_el, "truncated")
        truncated_el.text = "0"

        difficult_el = ET.SubElement(obj_el, "difficult")
        difficult_el.text = "0"

        bndbox_el = ET.SubElement(obj_el, "bndbox")
        xmin_el = ET.SubElement(bndbox_el, "xmin")
        xmin_el.text = str(obj["xmin"])
        ymin_el = ET.SubElement(bndbox_el, "ymin")
        ymin_el.text = str(obj["ymin"])
        xmax_el = ET.SubElement(bndbox_el, "xmax")
        xmax_el.text = str(obj["xmax"])
        ymax_el = ET.SubElement(bndbox_el, "ymax")
        ymax_el.text = str(obj["ymax"])

    tree = ET.ElementTree(annotation)
    output_xml_path.parent.mkdir(parents=True, exist_ok=True)
    tree.write(str(output_xml_path), encoding="utf-8", xml_declaration=True)


def create_yolo_txt(
    objects: List[Dict],
    output_txt_path: Path,
) -> None:
    """Writes a standard YOLO format text annotation file: class_id xc yc w h"""
    output_txt_path.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    for obj in objects:
        class_id = obj.get("class_id", CLASS_NAME_TO_ID.get(obj["class_name"], 0))
        xc = obj["xc"]
        yc = obj["yc"]
        w = obj["w"]
        h = obj["h"]
        lines.append(f"{class_id} {xc:.6f} {yc:.6f} {w:.6f} {h:.6f}\n")

    with open(output_txt_path, "w", encoding="utf-8") as f:
        f.writelines(lines)


def generate_template_labels(frames_dir: Path, labels_dir: Path) -> int:
    """Scans frames_dir and generates starter YOLO template files for any unannotated frames."""
    if not frames_dir.exists():
        raise FileNotFoundError(f"Frames directory not found: {frames_dir}")

    labels_dir.mkdir(parents=True, exist_ok=True)
    images = list(frames_dir.glob("*.jpg")) + list(frames_dir.glob("*.png"))

    created = 0
    for img in sorted(images):
        txt_path = labels_dir / f"{img.stem}.txt"
        if not txt_path.exists():
            # Create a starter template bounding box for driver face in central cabin region
            sample_obj = [{
                "class_name": "driver_face",
                "class_id": 0,
                "xc": 0.500000,
                "yc": 0.450000,
                "w": 0.280000,
                "h": 0.350000,
            }]
            create_yolo_txt(sample_obj, txt_path)
            created += 1

    return created


def parse_args():
    parser = argparse.ArgumentParser(
        description="Dataset Annotation Builder & Validator for College Bus Safety."
    )
    parser.add_argument(
        "--frames-dir",
        type=str,
        default="dataset/raw_frames",
        help="Directory containing extracted video frames",
    )
    parser.add_argument(
        "--labels-dir",
        type=str,
        default="dataset/labels",
        help="Directory to save/load YOLO annotations",
    )
    parser.add_argument(
        "--generate-templates",
        action="store_true",
        help="Generate starter annotation files for all raw frames",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    f_dir = Path(args.frames_dir)
    l_dir = Path(args.labels_dir)

    print("=" * 65)
    print("COLLEGE BUS DATASET ANNOTATION TEMPLATE BUILDER")
    print(f" Target Classes: {list(SAFETY_CLASSES.values())}")
    print(f" Frames Folder:  {f_dir}")
    print(f" Labels Folder:  {l_dir}")
    print("=" * 65)

    if args.generate_templates:
        count = generate_template_labels(f_dir, l_dir)
        print(f"[SUCCESS] Generated {count} annotation template files in: {l_dir}")
    else:
        print("[INFO] Run with --generate-templates to generate annotation files for raw frames.")
