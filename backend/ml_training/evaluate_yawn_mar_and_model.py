#!/usr/bin/env python3
"""
Evaluate MediaPipe MAR detector and MobileNetV3 live mouth crops on the 32 real-world
yawn and no_yawn photos (P1 and P2).
"""

import sys
import math
from pathlib import Path
from collections import defaultdict
import numpy as np
import cv2
import onnxruntime as ort
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
TEST_DIR = PROJECT_ROOT / "backend" / "ml_training" / "real_world_test"
ONNX_MODEL_PATH = PROJECT_ROOT / "backend" / "ml_training" / "models" / "mobilenetv3_drowsiness.onnx"
FACE_LANDMARKER_PATH = PROJECT_ROOT / "frontend" / "public" / "models" / "face_landmarker.task"

CLASS_NAMES = ["Closed", "Open", "no_yawn", "yawn"]
MOUTH_TOP_INDEX = 13
MOUTH_BOTTOM_INDEX = 14
MOUTH_LEFT_CORNER_INDEX = 78
MOUTH_RIGHT_CORNER_INDEX = 308
MOUTH_INDICES = [61, 291, 0, 17, 78, 308, 13, 14]
MAR_YAWN_THRESHOLD = 0.60  # Live threshold


def euclidean_distance(p1, p2):
    return math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2 + (p1.z - p2.z) ** 2)


def compute_mar(landmarks):
    top = landmarks[MOUTH_TOP_INDEX]
    bottom = landmarks[MOUTH_BOTTOM_INDEX]
    left = landmarks[MOUTH_LEFT_CORNER_INDEX]
    right = landmarks[MOUTH_RIGHT_CORNER_INDEX]
    vert = euclidean_distance(top, bottom)
    horiz = euclidean_distance(left, right)
    if horiz <= 1e-6:
        return 0.20
    return vert / horiz


def get_mouth_crop_box(landmarks, width, height):
    xs = [landmarks[idx].x * width for idx in MOUTH_INDICES]
    ys = [landmarks[idx].y * height for idx in MOUTH_INDICES]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    pad_x = (max_x - min_x) * 0.35
    pad_y = (max_y - min_y) * 0.35
    x = max(0, int(min_x - pad_x))
    y = max(0, int(min_y - pad_y))
    w = min(width - x, int((max_x - min_x) + 2 * pad_x))
    h = min(height - y, int((max_y - min_y) + 2 * pad_y))
    return x, y, max(10, w), max(10, h)


def preprocess_crop(crop_bgr):
    rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
    resized = cv2.resize(rgb, (224, 224), interpolation=cv2.INTER_LINEAR)
    arr = resized.astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    arr = (arr - mean) / std
    arr = np.transpose(arr, (2, 0, 1))
    return np.expand_dims(arr, axis=0)


def softmax(x):
    e = np.exp(x - np.max(x))
    return e / np.sum(e)


def main():
    base_options = python.BaseOptions(model_asset_path=str(FACE_LANDMARKER_PATH))
    options = vision.FaceLandmarkerOptions(
        base_options=base_options,
        output_face_blendshapes=False,
        output_facial_transformation_matrixes=False,
        num_faces=1,
    )
    detector = vision.FaceLandmarker.create_from_options(options)
    session = ort.InferenceSession(str(ONNX_MODEL_PATH), providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    results = []

    for label in ["no_yawn", "yawn"]:
        folder = TEST_DIR / label
        files = sorted(list(folder.glob("*.jpg")) + list(folder.glob("*.jpeg")) + list(folder.glob("*.png")))
        for f in files:
            person = "P1" if f.name.startswith("P1") else "P2"
            img_bgr = cv2.imread(str(f))
            h, w, _ = img_bgr.shape
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB))
            detection = detector.detect(mp_img)

            if not detection.face_landmarks:
                results.append({
                    "file": f.name,
                    "person": person,
                    "true_label": label,
                    "face_found": False,
                })
                continue

            lms = detection.face_landmarks[0]
            mar = compute_mar(lms)
            mar_pred = "yawn" if mar > MAR_YAWN_THRESHOLD else "no_yawn"

            # Mouth crop
            bx, by, bw, bh = get_mouth_crop_box(lms, w, h)
            mouth_crop = img_bgr[by:by+bh, bx:bx+bw]
            tensor = preprocess_crop(mouth_crop)
            logits = session.run(None, {input_name: tensor})[0][0]
            probs = softmax(logits)

            # 4-class prediction
            pred_4cls = CLASS_NAMES[int(np.argmax(probs))]
            p_4cls = float(np.max(probs))

            # 2-class restricted prediction (yawn vs no_yawn)
            p_noyawn = probs[2]
            p_yawn = probs[3]
            pred_2cls = "yawn" if p_yawn > p_noyawn else "no_yawn"
            conf_2cls = float(p_yawn if pred_2cls == "yawn" else p_noyawn) / (p_yawn + p_noyawn + 1e-9)

            results.append({
                "file": f.name,
                "person": person,
                "true_label": label,
                "face_found": True,
                "mar": mar,
                "mar_pred": mar_pred,
                "pred_2cls": pred_2cls,
                "conf_2cls": conf_2cls,
                "pred_4cls": pred_4cls,
                "p_4cls": p_4cls,
                "logits": logits.tolist(),
                "probs": probs.tolist(),
            })

    print(f"\nTotal photos evaluated: {len(results)}")
    print(f"{'File':<18} | {'Person':<4} | {'True':<7} | {'MAR':<6} | {'MAR Pred':<8} | {'2-Cls':<8} | {'4-Cls Pred':<10} | {'4-Cls Conf'}")
    print("-" * 85)
    for r in results:
        if not r["face_found"]:
            print(f"{r['file']:<18} | {r['person']:<4} | {r['true_label']:<7} | NO FACE FOUND")
        else:
            print(f"{r['file']:<18} | {r['person']:<4} | {r['true_label']:<7} | {r['mar']:.4f} | {r['mar_pred']:<8} | {r['pred_2cls']:<8} | {r['pred_4cls']:<10} | {r['p_4cls']*100:.1f}%")

    # Metrics evaluation function
    def compute_metrics(y_true, y_pred, pos_label="yawn"):
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == pos_label and p == pos_label)
        tn = sum(1 for t, p in zip(y_true, y_pred) if t != pos_label and p != pos_label)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != pos_label and p == pos_label)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == pos_label and p != pos_label)
        acc = (tp + tn) / len(y_true) if len(y_true) > 0 else 0
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
        return {
            "tp": tp, "tn": tn, "fp": fp, "fn": fn,
            "accuracy": acc, "precision": prec, "recall": rec, "f1": f1,
            "total": len(y_true)
        }

    print("\n" + "=" * 60)
    print("PART 3: MEDIAPIPE MAR YAWN DETECTOR (Threshold = 0.60)")
    print("=" * 60)
    for person in ["P1", "P2", "Overall"]:
        subset = [r for r in results if r["face_found"] and (person == "Overall" or r["person"] == person)]
        yt = [r["true_label"] for r in subset]
        yp = [r["mar_pred"] for r in subset]
        m = compute_metrics(yt, yp)
        print(f"\n--- {person} (n={len(subset)}) ---")
        print(f"Accuracy : {m['accuracy']*100:.2f}% ({m['tp']+m['tn']}/{m['total']})")
        print(f"Precision: {m['precision']*100:.2f}%")
        print(f"Recall   : {m['recall']*100:.2f}%")
        print(f"F1-Score : {m['f1']*100:.2f}%")
        print(f"Confusion Matrix (True \\ Pred):")
        print(f"             no_yawn   yawn")
        print(f"  no_yawn     {m['tn']:<8} {m['fp']}")
        print(f"  yawn        {m['fn']:<8} {m['tp']}")

    print("\n" + "=" * 60)
    print("PART 4: MOBILENETV3 LIVE MOUTH CROP EVALUATION")
    print("=" * 60)
    for person in ["P1", "P2", "Overall"]:
        subset = [r for r in results if r["face_found"] and (person == "Overall" or r["person"] == person)]
        yt = [r["true_label"] for r in subset]
        yp_2cls = [r["pred_2cls"] for r in subset]
        yp_4cls = [r["pred_4cls"] for r in subset]
        m2 = compute_metrics(yt, yp_2cls)
        # 4-class accuracy
        acc_4cls = sum(1 for t, p in zip(yt, yp_4cls) if t == p) / len(subset) if len(subset) > 0 else 0

        print(f"\n--- {person} (n={len(subset)}) ---")
        print(f"2-Class Restricted Accuracy (yawn vs no_yawn): {m2['accuracy']*100:.2f}% ({m2['tp']+m2['tn']}/{m2['total']})")
        print(f"  Precision: {m2['precision']*100:.2f}%, Recall: {m2['recall']*100:.2f}%, F1: {m2['f1']*100:.2f}%")
        print(f"  Confusion Matrix 2-Class:")
        print(f"               no_yawn   yawn")
        print(f"    no_yawn     {m2['tn']:<8} {m2['fp']}")
        print(f"    yawn        {m2['fn']:<8} {m2['tp']}")
        print(f"4-Class Unrestricted Accuracy: {acc_4cls*100:.2f}% ({sum(1 for t, p in zip(yt, yp_4cls) if t == p)}/{len(subset)})")
        preds_dist = defaultdict(int)
        for p in yp_4cls:
            preds_dist[p] += 1
        print(f"  4-Class Prediction Distribution: {dict(preds_dist)}")


if __name__ == "__main__":
    main()
