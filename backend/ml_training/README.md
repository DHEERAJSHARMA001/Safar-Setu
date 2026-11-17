# College Bus Dataset Model Training Pipeline

This directory contains the official automated pipeline to process video footage collected by cameras installed on the college buses, train an edge safety AI model, and export it for in-browser execution on the **Bus Owner / Management Dashboard**.

---

## 5-Step Pipeline Overview

```mermaid
flowchart TD
    V["Raw Bus Camera Video (.mp4)"] --> S1["1. extract_frames.py<br/>(1 FPS Sampling)"]
    S1 --> S2["2. create_annotations.py<br/>(YOLO / Pascal VOC)"]
    S2 --> S3["3. split_dataset.py<br/>(70% Train, 15% Val, 15% Test)"]
    S3 --> S4["4. train_edge_model.py<br/>(PyTorch Edge Fine-Tuning)"]
    S4 --> S5["5. export_tflite.py<br/>(ONNX / TFLite Quantization)"]
    S5 --> PWA["Frontend Public Models<br/>(In-Browser Edge AI)"]
```

---

## Instructions

### Step 1: Extract Frames (1 FPS)
Extracts 1 frame every second to eliminate redundant adjacent frames:
```bash
python backend/ml_training/extract_frames.py --video "path/to/bus_trip.mp4" --output-dir "dataset/raw_frames"
```

### Step 2: Annotate Classes
Label the extracted frames using CVAT, Roboflow, or LabelImg with the 4 standard classes:
- `0: driver_face` (cabin focused)
- `1: cell_phone` (phone in hand or near ear)
- `2: yawning` (fatigue / mouth open)
- `3: closed_eyes` (drowsiness / micro-sleep)

To generate initial starter annotation files:
```bash
python backend/ml_training/create_annotations.py --generate-templates
```

### Step 3: Split Dataset (70 / 15 / 15)
Divides the images and annotations into Train, Validation, and Test sets and produces `dataset/dataset.yaml`:
```bash
python backend/ml_training/split_dataset.py
```

### Step 4: Fine-Tune Edge Model
Trains a lightweight MobileNetV3 edge model with lighting-robust data augmentations:
```bash
python backend/ml_training/train_edge_model.py --epochs 15 --batch-size 8
```

### Step 5: Export to ONNX / TFLite
Exports the trained model to `.onnx` and quantized `.tflite` directly into `frontend/public/models/`:
```bash
python backend/ml_training/export_tflite.py
```

---

## Live In-Browser Testing
Once exported, open the **Bus Owner Dashboard**, navigate to **Live Bus Monitor**, click **"📁 Upload College Bus Video (.mp4)"**, and select the recorded trip file. The edge vision pipeline will execute live inference with face landmarking, speed vs. safe curve speed verification, and automatic cryptographic Blackbox logging.
