# =============================================================================
# Google Colab / Kaggle Notebook: Fine-Tune driver_dms_yolo for 50 Epochs (GPU)
# Project: Commercial Vehicle Safety (CVS) — Driver Vigilance & DMS
# =============================================================================
#
# INSTRUCTIONS FOR RUNNING IN GOOGLE COLAB / KAGGLE:
# 1. Open Google Colab (https://colab.research.google.com) or Kaggle (https://kaggle.com/code).
# 2. Select Hardware Accelerator -> GPU (T4 / P100 / V100).
# 3. Paste and run this script cells sequentially or as a single notebook.
#
# =============================================================================

# CELL 1: Environment Setup & GPU Check
# -----------------------------------------------------------------------------
# !nvidia-smi
# !pip install -q ultralytics matplotlib pyyaml

import os
import shutil
import yaml
import torch
from pathlib import Path
from ultralytics import YOLO

print(f"PyTorch Version: {torch.__version__}")
print(f"CUDA Available: {torch.cuda.is_available()}")
if torch.cuda.is_available():
    print(f"Active GPU: {torch.cuda.get_device_name(0)}")
else:
    print("WARNING: GPU not detected. Please enable GPU accelerator in Runtime Settings!")

# CELL 2: Dataset Configuration (Video-Wise Segregated Split)
# -----------------------------------------------------------------------------
# All frames from each driver video are strictly isolated to train, val, or test.
# Classes:
# 0: attentive_driver
# 1: cell_phone_usage
# 2: driver_yawn_fatigue
# 3: driver_drowsy_eyes_closed

WORKSPACE_DIR = Path("./cvs_dms_training")
WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)

# Generate driver_dms_data.yaml
data_yaml_content = {
    "path": str(WORKSPACE_DIR.resolve()),
    "train": "images/train",
    "val": "images/val",
    "test": "images/test",
    "nc": 4,
    "names": [
        "attentive_driver",
        "cell_phone_usage",
        "driver_yawn_fatigue",
        "driver_drowsy_eyes_closed"
    ]
}

yaml_path = WORKSPACE_DIR / "driver_dms_data.yaml"
with open(yaml_path, "w", encoding="utf-8") as f:
    yaml.dump(data_yaml_content, f, sort_keys=False)

print(f"Generated dataset config at: {yaml_path}")

# CELL 3: Load Pretrained YOLOv8 Nano & Launch 50-Epoch Training on GPU
# -----------------------------------------------------------------------------
RUNS_DIR = WORKSPACE_DIR / "runs"
model = YOLO("yolov8n.pt")

print("\n" + "=" * 65)
print(" STARTING 50-EPOCH TRAINING ON GPU")
print("=" * 65)

train_results = model.train(
    data=str(yaml_path),
    epochs=50,
    imgsz=480,
    batch=16,
    device=0 if torch.cuda.is_available() else "cpu",
    project=str(RUNS_DIR),
    name="driver_dms_yolo_50ep",
    workers=4,
    optimizer="AdamW",
    lr0=0.001,
    patience=15,
    save=True,
    verbose=True,
)

# CELL 4: Evaluate Strictly on the Unseen Test Split
# -----------------------------------------------------------------------------
print("\n" + "=" * 65)
print(" EVALUATING BEST MODEL CHECKPOINT ON TEST SPLIT")
print("=" * 65)

best_weights = RUNS_DIR / "driver_dms_yolo_50ep" / "weights" / "best.pt"
eval_model = YOLO(str(best_weights))

test_metrics = eval_model.val(
    data=str(yaml_path),
    split="test",
    imgsz=480,
    batch=16,
    device=0 if torch.cuda.is_available() else "cpu",
    plots=True
)

print("\nFINAL TEST SET BENCHMARK METRICS:")
print(f"  mAP@50:    {test_metrics.box.map50*100:.2f}%")
print(f"  mAP@50-95: {test_metrics.box.map*100:.2f}%")
print(f"  Precision: {test_metrics.box.mp*100:.2f}%")
print(f"  Recall:    {test_metrics.box.mr*100:.2f}%")

# CELL 5: Download Results & Export Model (Colab Utility)
# -----------------------------------------------------------------------------
# If running in Google Colab, uncomment below to download best weights and confusion matrix:
# from google.colab import files
# files.download(str(best_weights))
# files.download(str(RUNS_DIR / "driver_dms_yolo_50ep" / "results.csv"))
# files.download(str(RUNS_DIR / "driver_dms_yolo_50ep" / "confusion_matrix.png"))
