#!/usr/bin/env python3
"""
backend/ml_training/evaluate_real_world.py

Evaluates the exported MobileNetV3-Small Drowsiness model on real-world driver photos
in backend/ml_training/real_world_test/ (subfolders: Open, Closed, yawn, no_yawn).

Crop logic (identical to Driver Cockpit):
  - 'Closed' and 'Open': Eye crop using MediaPipe eye landmarks (left/right eye with 20% margin)
    matching the Kaggle CEW/MRL eye-crop training domain.
  - 'yawn' and 'no_yawn': Face crop using MediaPipe facial contour landmarks with 20% margin
    matching the Kaggle YawDD driver-face training domain.

If the folder is empty or missing, prints an informative message and exits cleanly.
"""

import sys
import re
from pathlib import Path
from collections import defaultdict
import numpy as np
import cv2
from PIL import Image
import matplotlib.pyplot as plt
import onnxruntime as ort
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
TEST_DIR = PROJECT_ROOT / "backend" / "ml_training" / "real_world_test"
ONNX_MODEL_PATH = PROJECT_ROOT / "backend" / "ml_training" / "models" / "mobilenetv3_drowsiness.onnx"
FACE_LANDMARKER_PATH = PROJECT_ROOT / "frontend" / "public" / "models" / "face_landmarker.task"
CM_SAVE_PATH = PROJECT_ROOT / "backend" / "ml_training" / "models" / "real_world_confusion_matrix.png"

CLASS_NAMES = ["Closed", "Open", "no_yawn", "yawn"]
CLASS_TO_IDX = {name: i for i, name in enumerate(CLASS_NAMES)}

# MediaPipe Landmark Indices
LEFT_EYE_INDICES = [33, 160, 158, 133, 153, 144]
RIGHT_EYE_INDICES = [362, 385, 387, 263, 373, 380]
ALL_EYE_INDICES = LEFT_EYE_INDICES + RIGHT_EYE_INDICES
MOUTH_INDICES = [61, 291, 0, 17, 78, 308, 13, 14]


def extract_person_id(file_path: Path) -> str:
    """Extracts person identifier from parent folder or file name."""
    # If nested in a person folder like Open/person1/img.jpg
    if file_path.parent.name not in CLASS_NAMES and file_path.parent.parent.name in CLASS_NAMES:
        return file_path.parent.name
    # Parse from filename pattern like 'p1_open.jpg', 'person2_01.jpg', 'driver_A_01.jpg'
    stem = file_path.stem
    match = re.match(r"^([a-zA-Z0-9]+?)[_\-]", stem)
    if match:
        return match.group(1)
    return "person_unknown"


def preprocess_crop(crop_bgr: np.ndarray) -> np.ndarray:
    """Preprocesses a cropped BGR image for MobileNetV3 ONNX input (1, 3, 224, 224)."""
    rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
    resized = cv2.resize(rgb, (224, 224), interpolation=cv2.INTER_LINEAR)
    # Normalize to [0, 1] then ImageNet mean and std
    arr = resized.astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    arr = (arr - mean) / std
    # HWC -> CHW -> NCHW
    arr = np.transpose(arr, (2, 0, 1))
    arr = np.expand_dims(arr, axis=0)
    return arr


def main():
    print("=" * 65)
    print(" REAL-WORLD DROWSINESS & YAWN EVALUATION")
    print(f" Target Directory: {TEST_DIR}")
    print("=" * 65)

    if not TEST_DIR.exists():
        print(f"[!] {TEST_DIR} does not exist. Creating empty directory structure...")
        for cls in CLASS_NAMES:
            (TEST_DIR / cls).mkdir(parents=True, exist_ok=True)
        print("backend/ml_training/real_world_test/ is empty. Exiting.")
        sys.exit(0)

    # Collect images
    all_images = []
    for cls in CLASS_NAMES:
        cls_dir = TEST_DIR / cls
        if cls_dir.exists():
            files = sorted(list(cls_dir.glob("*.jpg")) + list(cls_dir.glob("*.jpeg")) + list(cls_dir.glob("*.png")))
            for f in files:
                all_images.append((f, cls))

    if len(all_images) == 0:
        print("backend/ml_training/real_world_test/ is empty. Exiting.")
        sys.exit(0)

    print(f"[+] Found {len(all_images)} test images in {TEST_DIR}")

    # Initialize MediaPipe FaceLandmarker
    if not FACE_LANDMARKER_PATH.exists():
        print(f"[ERROR] FaceLandmarker task model not found at: {FACE_LANDMARKER_PATH}")
        sys.exit(1)

    base_options = python.BaseOptions(model_asset_path=str(FACE_LANDMARKER_PATH))
    options = vision.FaceLandmarkerOptions(
        base_options=base_options,
        output_face_blendshapes=False,
        output_facial_transformation_matrixes=False,
        num_faces=1,
    )
    detector = vision.FaceLandmarker.create_from_options(options)

    # Initialize ONNX session
    if not ONNX_MODEL_PATH.exists():
        print(f"[ERROR] ONNX model not found at: {ONNX_MODEL_PATH}")
        sys.exit(1)

    session = ort.InferenceSession(str(ONNX_MODEL_PATH), providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    y_true = []
    y_pred = []
    confidences = []
    photos_per_class = defaultdict(int)
    photos_per_person = defaultdict(int)
    excluded_count = 0
    excluded_files = []

    print(f"\n{'#':<3} | {'True Class':<10} | {'Person':<10} | {'Pred Class':<10} | {'Conf':<6} | {'Status':<8} | {'File Name':<25}")
    print("-" * 85)

    for idx, (img_path, true_cls) in enumerate(all_images, 1):
        person_id = extract_person_id(img_path)
        img_bgr = cv2.imread(str(img_path))
        if img_bgr is None:
            print(f"[!] Warning: Unable to read image {img_path.name}")
            excluded_count += 1
            excluded_files.append((img_path.name, "Corrupt or unreadable image"))
            continue

        h, w, _ = img_bgr.shape
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB))
        detection = detector.detect(mp_img)

        if not detection.face_landmarks or len(detection.face_landmarks) == 0:
            excluded_count += 1
            excluded_files.append((img_path.name, "No face detected by MediaPipe"))
            print(f"{idx:<3} | {true_cls:<10} | {person_id:<10} | {'None':<10} | {'-':<6} | {'EXCLUDED':<8} | {img_path.name[:25]:<25}")
            continue

        landmarks = detection.face_landmarks[0]
        pts = np.array([[lm.x * w, lm.y * h] for lm in landmarks])

        # Apply exact Driver Cockpit crop:
        # Eye crop for Closed/Open; Face crop for yawn/no_yawn
        if true_cls in ["Closed", "Open"]:
            eye_pts = pts[ALL_EYE_INDICES]
            x_min, y_min = np.min(eye_pts, axis=0)
            x_max, y_max = np.max(eye_pts, axis=0)
            pad_x = (x_max - x_min) * 0.20
            pad_y = (y_max - y_min) * 0.25
            crop_box = [
                max(0, int(x_min - pad_x)),
                max(0, int(y_min - pad_y)),
                min(w, int(x_max + pad_x)),
                min(h, int(y_max + pad_y)),
            ]
        else:
            # yawn / no_yawn: face contour bounding box
            x_min, y_min = np.min(pts, axis=0)
            x_max, y_max = np.max(pts, axis=0)
            pad_x = (x_max - x_min) * 0.20
            pad_y = (y_max - y_min) * 0.20
            crop_box = [
                max(0, int(x_min - pad_x)),
                max(0, int(y_min - pad_y)),
                min(w, int(x_max + pad_x)),
                min(h, int(y_max + pad_y)),
            ]

        x1, y1, x2, y2 = crop_box
        if (x2 - x1) < 10 or (y2 - y1) < 10:
            excluded_count += 1
            excluded_files.append((img_path.name, "Invalid face crop geometry"))
            continue

        cropped = img_bgr[y1:y2, x1:x2]
        tensor_in = preprocess_crop(cropped)

        logits = session.run(None, {input_name: tensor_in})[0][0]
        # Softmax
        exp_l = np.exp(logits - np.max(logits))
        probs = exp_l / np.sum(exp_l)
        pred_idx = int(np.argmax(probs))
        pred_cls = CLASS_NAMES[pred_idx]
        conf = float(probs[pred_idx])

        true_idx = CLASS_TO_IDX[true_cls]
        y_true.append(true_idx)
        y_pred.append(pred_idx)
        confidences.append(conf)

        photos_per_class[true_cls] += 1
        photos_per_person[person_id] += 1

        status_str = "MATCH" if pred_cls == true_cls else "FAIL"
        print(f"{idx:<3} | {true_cls:<10} | {person_id:<10} | {pred_cls:<10} | {conf*100:5.1f}% | {status_str:<8} | {img_path.name[:25]:<25}")

    print("-" * 85)

    # Summary Statistics
    total_valid = len(y_true)
    print("\n" + "=" * 65)
    print(" EVALUATION SUMMARY")
    print("=" * 65)
    print(f"Total Photos Processed: {len(all_images)}")
    print(f"Valid Faces Evaluated:  {total_valid}")
    print(f"Excluded (No Face):     {excluded_count}")

    if excluded_count > 0:
        print("\nExcluded Photos List:")
        for fn, reason in excluded_files:
            print(f"  - {fn}: {reason}")

    print("\nPhotos per Class:")
    for cls in CLASS_NAMES:
        print(f"  - {cls:<10}: {photos_per_class[cls]} photos")

    print("\nPhotos per Person:")
    for pid, count in sorted(photos_per_person.items()):
        print(f"  - {pid:<15}: {count} photos")

    if total_valid == 0:
        print("\n[!] No valid face images to compute accuracy.")
        return

    # Compute metrics
    y_true_arr = np.array(y_true)
    y_pred_arr = np.array(y_pred)
    acc = float(np.mean(y_true_arr == y_pred_arr))

    print(f"\nOverall Top-1 Accuracy: {acc*100:.2f}%")
    print("\nPer-Class Breakdown:")
    print(f"{'Class':<10} | {'Precision':<10} | {'Recall':<10} | {'F1-Score':<10} | {'Support':<8}")
    print("-" * 55)

    n_classes = len(CLASS_NAMES)
    cm = np.zeros((n_classes, n_classes), dtype=int)
    for t, p in zip(y_true, y_pred):
        cm[t, p] += 1

    for c in range(n_classes):
        tp = cm[c, c]
        fp = np.sum(cm[:, c]) - tp
        fn = np.sum(cm[c, :]) - tp
        p = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        r = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * p * r) / (p + r) if (p + r) > 0 else 0.0
        sup = int(np.sum(cm[c, :]))
        print(f"{CLASS_NAMES[c]:<10} | {p*100:9.1f}% | {r*100:9.1f}% | {f1*100:9.1f}% | {sup:<8}")

    print("-" * 55)

    # Save Confusion Matrix
    CM_SAVE_PATH.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(6, 5))
    im = ax.imshow(cm, interpolation="nearest", cmap=plt.cm.Blues)
    ax.figure.colorbar(im, ax=ax)
    ax.set(
        xticks=np.arange(cm.shape[1]),
        yticks=np.arange(cm.shape[0]),
        xticklabels=CLASS_NAMES,
        yticklabels=CLASS_NAMES,
        title="Real-World Drowsiness Confusion Matrix",
        ylabel="True Class",
        xlabel="Predicted Class",
    )
    plt.setp(ax.get_xticklabels(), rotation=45, ha="right", rotation_mode="anchor")
    thresh = cm.max() / 2.0 if cm.max() > 0 else 1
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(j, i, format(cm[i, j], "d"), ha="center", va="center",
                    color="white" if cm[i, j] > thresh else "black", fontweight="bold")
    fig.tight_layout()
    plt.savefig(CM_SAVE_PATH, dpi=200)
    plt.close()
    print(f"\n[+] Confusion matrix saved to: {CM_SAVE_PATH}")


if __name__ == "__main__":
    main()
