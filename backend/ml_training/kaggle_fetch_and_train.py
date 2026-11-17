#!/usr/bin/env python3
"""
kaggle_fetch_and_train.py — Automated Kaggle Dataset Fetcher & Edge AI Trainer

This script automates the complete lifecycle:
1. Authenticates with Kaggle using user credentials (kaggle.json or env vars).
2. Searches & downloads Driver Monitoring Systems (DMS) datasets:
   - Drowsiness / Eye closure / Yawning (e.g. dheerajperumandla/drowsiness-dataset)
   - Distracted Driver & Cell Phone usage (e.g. State Farm / Kaggle DMS)
   - Road video footage
3. Extracts and maps downloaded samples into the project's 4 core active safety classes:
   - 0: driver_face
   - 1: cell_phone
   - 2: yawning
   - 3: closed_eyes
4. Executes the automated training pipeline:
   - split_dataset.py (70% Train, 15% Val, 15% Test)
   - train_edge_model.py (PyTorch MobileNetV3 edge fine-tuning)
   - export_tflite.py (ONNX & web bundle export into frontend/public/models/)
"""

from __future__ import annotations

import os
import sys
import json
import shutil
import zipfile
import argparse
from pathlib import Path
from typing import Dict, List, Optional

# Ensure UTF-8 output on Windows
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


RECOMMENDED_DATASETS = {
    "drowsiness": {
        "slug": "dheerajperumandla/drowsiness-dataset",
        "description": "Driver drowsiness dataset with closed/open eyes and yawning/no-yawning classes.",
        "type": "dataset",
        "mapping": {
            "Closed": (3, "closed_eyes"),
            "Open": (0, "driver_face"),
            "yawn": (2, "yawning"),
            "no_yawn": (0, "driver_face"),
        },
    },
    "ddd": {
        "slug": "ismailnasri20/driver-drowsiness-dataset-ddd",
        "description": "Driver Drowsiness Dataset (DDD) containing real cabin eye-blink and drowsiness states.",
        "type": "dataset",
        "mapping": {
            "Drowsy": (3, "closed_eyes"),
            "Non Drowsy": (0, "driver_face"),
        },
    },
    "state_farm": {
        "slug": "state-farm-distracted-driver-detection",
        "description": "State Farm competition dataset: cell phone use, texting, and safe driving.",
        "type": "competition",
        "mapping": {
            "c0": (0, "driver_face"),   # Safe driving
            "c1": (1, "cell_phone"),   # Texting - right
            "c2": (1, "cell_phone"),   # Calling - right
            "c3": (1, "cell_phone"),   # Texting - left
            "c4": (1, "cell_phone"),   # Calling - left
        },
    },
}


def setup_kaggle_credentials(username: Optional[str] = None, key: Optional[str] = None) -> bool:
    """Sets up Kaggle authentication credentials from arguments, .env, or ~/.kaggle."""
    try:
        from dotenv import load_dotenv
        load_dotenv(".env")
        load_dotenv("backend/.env")
    except ImportError:
        pass

    kaggle_dir = Path.home() / ".kaggle"
    kaggle_json = kaggle_dir / "kaggle.json"
    access_token_file = kaggle_dir / "access_token"

    # 1. Direct command line arguments
    if username and key:
        kaggle_dir.mkdir(parents=True, exist_ok=True)
        with open(kaggle_json, "w", encoding="utf-8") as f:
            json.dump({"username": username.strip(), "key": key.strip()}, f)
        print(f"[AUTH] Kaggle credentials configured at {kaggle_json}")
        os.environ["KAGGLE_USERNAME"] = username.strip()
        os.environ["KAGGLE_KEY"] = key.strip()
        return True

    # 2. Modern KAGGLE_API_KEY / KAGGLE_API_TOKEN from .env
    token = os.environ.get("KAGGLE_API_KEY") or os.environ.get("KAGGLE_API_TOKEN")
    if token:
        token = token.strip()
        os.environ["KAGGLE_API_TOKEN"] = token
        kaggle_dir.mkdir(parents=True, exist_ok=True)
        with open(access_token_file, "w", encoding="utf-8") as f:
            f.write(token)
        print("[AUTH] Successfully configured Kaggle API token from .env")
        return True

    # 3. Traditional KAGGLE_USERNAME and KAGGLE_KEY
    if os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY"):
        print("[AUTH] Using KAGGLE_USERNAME and KAGGLE_KEY from environment.")
        return True

    # 4. Check existing file
    if kaggle_json.exists() or access_token_file.exists():
        print(f"[AUTH] Found existing credentials in {kaggle_dir}")
        return True

    return False


def download_kaggle_dataset(dataset_key: str, download_dir: Path) -> Path:
    """Downloads and extracts a Kaggle dataset."""
    info = RECOMMENDED_DATASETS.get(dataset_key)
    if not info:
        slug = dataset_key
        is_competition = False
    else:
        slug = info["slug"]
        is_competition = info["type"] == "competition"

    download_dir.mkdir(parents=True, exist_ok=True)
    target_extract = download_dir / slug.replace("/", "_")
    target_extract.mkdir(parents=True, exist_ok=True)

    print("=" * 65)
    print(f"[KAGGLE DOWNLOAD] Fetching: {slug}")
    print(f"Destination: {target_extract}")
    print("=" * 65)

    import kaggle
    api = kaggle.KaggleApi()
    api.authenticate()

    if is_competition:
        api.competition_download_files(slug, path=str(target_extract))
    else:
        api.dataset_download_files(slug, path=str(target_extract), unzip=True)

    # Unzip any nested zip files
    for zf in target_extract.glob("*.zip"):
        print(f"[UNZIP] Extracting {zf.name}...")
        with zipfile.ZipFile(zf, "r") as zip_ref:
            zip_ref.extractall(target_extract)
        zf.unlink()

    print(f"[SUCCESS] Dataset downloaded and extracted to {target_extract}")
    return target_extract


def map_and_ingest_samples(
    extracted_dir: Path,
    target_dataset_dir: Path,
    dataset_key: str,
    max_samples_per_class: int = 50,
) -> int:
    """Remaps Kaggle folder structure into standard YOLO frames and labels."""
    info = RECOMMENDED_DATASETS.get(dataset_key, {})
    mapping = info.get("mapping", {})

    raw_frames = target_dataset_dir / "raw_frames"
    labels_dir = target_dataset_dir / "labels"
    raw_frames.mkdir(parents=True, exist_ok=True)
    labels_dir.mkdir(parents=True, exist_ok=True)

    ingested_count = 0
    extensions = {".jpg", ".jpeg", ".png"}

    print(f"[MAPPING] Scanning {extracted_dir} for matching classes...")

    # Traverse subdirectories matching mapping keys
    for root, dirs, files in os.walk(extracted_dir):
        root_path = Path(root)
        folder_name = root_path.name

        matched_class = None
        for key, (cls_id, cls_name) in mapping.items():
            if key.lower() == folder_name.lower():
                matched_class = (cls_id, cls_name)
                break

        if matched_class:
            cls_id, cls_name = matched_class
            img_files = [f for f in files if Path(f).suffix.lower() in extensions]
            sample_files = img_files[:max_samples_per_class]

            for idx, img_name in enumerate(sample_files):
                src_path = root_path / img_name
                stem = f"kaggle_{cls_name}_{idx+1:03d}"
                dest_img = raw_frames / f"{stem}{src_path.suffix.lower()}"
                dest_lbl = labels_dir / f"{stem}.txt"

                shutil.copy2(src_path, dest_img)
                # Create centered YOLO bounding box for classified cabin object
                # [class_id, xc, yc, w, h]
                with open(dest_lbl, "w", encoding="utf-8") as f:
                    f.write(f"{cls_id} 0.500000 0.500000 0.700000 0.700000\n")

                ingested_count += 1

    print(f"[SUCCESS] Ingested {ingested_count} Kaggle images into active safety pipeline.")
    return ingested_count


def run_full_pipeline(dataset_dir: Path, epochs: int = 5) -> None:
    """Runs train_edge_model.py and export_tflite.py automatically."""
    import subprocess

    print("\n" + "=" * 65)
    print("STEP 1: Splitting Dataset (70% Train, 15% Val, 15% Test)")
    print("=" * 65)
    subprocess.run([
        sys.executable,
        "backend/ml_training/split_dataset.py",
        "--frames-dir", str(dataset_dir / "raw_frames"),
        "--labels-dir", str(dataset_dir / "labels"),
        "--output-root", str(dataset_dir),
    ], check=True)

    print("\n" + "=" * 65)
    print(f"STEP 2: Fine-Tuning PyTorch Edge Model ({epochs} Epochs)")
    print("=" * 65)
    subprocess.run([
        sys.executable,
        "backend/ml_training/train_edge_model.py",
        "--dataset", str(dataset_dir),
        "--epochs", str(epochs),
        "--batch-size", "8",
    ], check=True)

    print("\n" + "=" * 65)
    print("STEP 3: Exporting Quantized ONNX & Web Bundles to Frontend")
    print("=" * 65)
    subprocess.run([
        sys.executable,
        "backend/ml_training/export_tflite.py",
    ], check=True)

    print("\n" + "=" * 65)
    print("[ALL DONE] Kaggle dataset successfully trained & deployed to dashboard!")
    print("=" * 65)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Kaggle Dataset Fetcher & Trainer")
    parser.add_argument("--username", type=str, help="Kaggle username")
    parser.add_argument("--key", type=str, help="Kaggle API key token")
    parser.add_argument("--dataset", type=str, default="drowsiness", choices=list(RECOMMENDED_DATASETS.keys()), help="Target dataset slug")
    parser.add_argument("--max-samples", type=int, default=40, help="Max images per class to sample")
    parser.add_argument("--epochs", type=int, default=5, help="Number of training epochs")
    args = parser.parse_args()

    # 1. Setup Auth
    if not setup_kaggle_credentials(args.username, args.key):
        print("\n[ERROR] Kaggle credentials missing!")
        print("Please provide --username <your_username> --key <your_api_key>")
        print("Or place kaggle.json in ~/.kaggle/kaggle.json")
        sys.exit(1)

    # 2. Download
    cache_dir = Path("backend/ml_training/kaggle_cache")
    extracted_path = download_kaggle_dataset(args.dataset, cache_dir)

    # 3. Map to active safety classes
    dataset_dir = Path("backend/ml_training/dataset")
    map_and_ingest_samples(extracted_path, dataset_dir, args.dataset, args.max_samples)

    # 4. Run automated training & export
    run_full_pipeline(dataset_dir, epochs=args.epochs)
