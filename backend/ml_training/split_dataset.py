#!/usr/bin/env python3
"""
split_dataset.py — Train / Validation / Test Dataset Splitter

Divides annotated college bus camera dataset into:
- 70% Train
- 15% Validation
- 15% Test

Organizes images and YOLO label text files into standard structure:
  dataset/
    ├── dataset.yaml
    ├── train/ (images/, labels/)
    ├── val/   (images/, labels/)
    └── test/  (images/, labels/)

Adheres strictly to AGENTS.md: deterministic seed, zero placeholders, full typing.
"""

import os
import sys
import shutil
import random
import argparse
from pathlib import Path
from typing import List, Tuple, Dict


def split_and_organize_dataset(
    frames_dir: Path,
    labels_dir: Path,
    output_root: Path,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
) -> Dict[str, int]:
    """
    Splits frames and labels into train/val/test directories.
    """
    assert abs((train_ratio + val_ratio + test_ratio) - 1.0) < 1e-5, "Ratios must sum to 1.0"

    if not frames_dir.exists():
        raise FileNotFoundError(f"Frames directory does not exist: {frames_dir}")

    images = sorted(list(frames_dir.glob("*.jpg")) + list(frames_dir.glob("*.png")))
    if not images:
        raise ValueError(f"No image files (.jpg, .png) found in: {frames_dir}")

    # Match each image with its label
    valid_pairs: List[Tuple[Path, Path]] = []
    unlabeled_count = 0

    for img in images:
        lbl = labels_dir / f"{img.stem}.txt"
        if lbl.exists():
            valid_pairs.append((img, lbl))
        else:
            unlabeled_count += 1

    if not valid_pairs:
        raise ValueError(
            f"No matching label files found in {labels_dir}. "
            f"Please run create_annotations.py or annotate frames first."
        )

    random.seed(seed)
    random.shuffle(valid_pairs)

    total_pairs = len(valid_pairs)
    n_train = int(total_pairs * train_ratio)
    n_val = int(total_pairs * val_ratio)
    n_test = total_pairs - (n_train + n_val)

    train_set = valid_pairs[:n_train]
    val_set = valid_pairs[n_train:n_train + n_val]
    test_set = valid_pairs[n_train + n_val:]

    splits = {
        "train": train_set,
        "val": val_set,
        "test": test_set,
    }

    counts = {}

    print("=" * 65)
    print("COLLEGE BUS DATASET TRAIN/VAL/TEST SPLITTER")
    print(f" Total Pairs Found: {total_pairs} (Unlabeled: {unlabeled_count})")
    print(f" Train Split (70%): {len(train_set)}")
    print(f" Val Split   (15%): {len(val_set)}")
    print(f" Test Split  (15%): {len(test_set)}")
    print(f" Destination Root:  {output_root}")
    print("=" * 65)

    for split_name, pairs in splits.items():
        img_dest = output_root / split_name / "images"
        lbl_dest = output_root / split_name / "labels"
        img_dest.mkdir(parents=True, exist_ok=True)
        lbl_dest.mkdir(parents=True, exist_ok=True)

        for img_path, lbl_path in pairs:
            shutil.copy2(img_path, img_dest / img_path.name)
            shutil.copy2(lbl_path, lbl_dest / lbl_path.name)

        counts[split_name] = len(pairs)

    # Generate standard dataset.yaml
    yaml_content = f"""# Commercial Vehicle Safety & Violation Detection — College Bus Dataset
path: {output_root.resolve().as_posix()}
train: train/images
val: val/images
test: test/images

# Number of classes
nc: 4

# Class names
names:
  0: driver_face
  1: cell_phone
  2: yawning
  3: closed_eyes
"""
    yaml_path = output_root / "dataset.yaml"
    with open(yaml_path, "w", encoding="utf-8") as f:
        f.write(yaml_content)

    print(f"[SUCCESS] Dataset YAML generated: {yaml_path}")
    return counts


def parse_args():
    parser = argparse.ArgumentParser(
        description="Split college bus dataset into 70% Train, 15% Val, 15% Test."
    )
    parser.add_argument(
        "--frames-dir",
        type=str,
        default="dataset/raw_frames",
        help="Path to folder containing extracted video frames",
    )
    parser.add_argument(
        "--labels-dir",
        type=str,
        default="dataset/labels",
        help="Path to folder containing YOLO .txt annotations",
    )
    parser.add_argument(
        "--output-root",
        type=str,
        default="dataset",
        help="Output dataset root directory",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Random seed for reproducibility (default: 42)",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    f_dir = Path(args.frames_dir)
    l_dir = Path(args.labels_dir)
    o_root = Path(args.output_root)

    try:
        res = split_and_organize_dataset(
            frames_dir=f_dir,
            labels_dir=l_dir,
            output_root=o_root,
            seed=args.seed,
        )
        print(f"[COMPLETED] Splitting succeeded: {res}")
        sys.exit(0)
    except Exception as exc:
        print(f"[ERROR] Dataset split failed: {exc}", file=sys.stderr)
        sys.exit(1)
