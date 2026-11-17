#!/usr/bin/env python3
"""
backend/ml_training/export_onnx.py

Exports MobileNetV3-Small Drowsiness model (mobilenetv3_drowsiness.pt)
to a self-contained ONNX format (weights embedded, no external data file)
and verifies that PyTorch and ONNX outputs match on 20 test images.
Copies the exported model to frontend/public/models/ for browser inference.
"""

import os
import shutil
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
from torchvision import models, transforms
from PIL import Image
import onnx
import onnxruntime as ort

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
MODELS_DIR = PROJECT_ROOT / "backend" / "ml_training" / "models"
PT_MODEL_PATH = MODELS_DIR / "mobilenetv3_drowsiness.pt"
ONNX_MODEL_PATH = MODELS_DIR / "mobilenetv3_drowsiness.onnx"
FRONTEND_MODELS_DIR = PROJECT_ROOT / "frontend" / "public" / "models"
FRONTEND_ONNX_PATH = FRONTEND_MODELS_DIR / "mobilenetv3_drowsiness.onnx"

DATASET_ROOT = PROJECT_ROOT / "backend" / "ml_training" / "kaggle_cache" / "dheerajperumandla_drowsiness-dataset" / "train"
CLASS_NAMES = ["Closed", "Open", "no_yawn", "yawn"]


def build_model() -> nn.Module:
    """Builds MobileNetV3-Small and loads trained state dict."""
    print(f"[+] Loading PyTorch model from: {PT_MODEL_PATH}")
    model = models.mobilenet_v3_small(weights=None)
    in_features = model.classifier[3].in_features
    model.classifier[3] = nn.Linear(in_features, len(CLASS_NAMES))

    state_dict = torch.load(PT_MODEL_PATH, map_location="cpu")
    model.load_state_dict(state_dict)
    model.eval()
    return model


def export_to_onnx(model: nn.Module):
    """Exports PyTorch model to a self-contained ONNX file."""
    print(f"[+] Exporting model to self-contained ONNX: {ONNX_MODEL_PATH}")
    dummy_input = torch.randn(1, 3, 224, 224, dtype=torch.float32)

    # Clean up any leftover external data files
    for p in [
        ONNX_MODEL_PATH,
        Path(str(ONNX_MODEL_PATH) + ".data"),
        FRONTEND_ONNX_PATH,
        Path(str(FRONTEND_ONNX_PATH) + ".data"),
    ]:
        if p.exists():
            p.unlink()

    # Use legacy TorchScript export (dynamo=False) to embed all parameters within the single ONNX protobuf
    torch.onnx.export(
        model,
        dummy_input,
        str(ONNX_MODEL_PATH),
        export_params=True,
        opset_version=14,
        do_constant_folding=True,
        input_names=["input"],
        output_names=["output"],
        dynamic_axes={
            "input": {0: "batch_size"},
            "output": {0: "batch_size"},
        },
        dynamo=False,
    )

    # Check model validity
    onnx_model = onnx.load(str(ONNX_MODEL_PATH))
    onnx.checker.check_model(onnx_model)
    file_size_mb = ONNX_MODEL_PATH.stat().st_size / (1024 * 1024)
    print(f"[+] ONNX export successful! Single-file size: {file_size_mb:.2f} MB")

    # Copy to frontend/public/models
    FRONTEND_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ONNX_MODEL_PATH, FRONTEND_ONNX_PATH)
    print(f"[+] Copied to frontend: {FRONTEND_ONNX_PATH}")


def verify_on_test_images(model: nn.Module):
    """Verifies that PyTorch and ONNX outputs match on 20 test images."""
    print("\n" + "=" * 65)
    print(" VERIFYING PYTORCH VS ONNX ON 20 TEST IMAGES (5 PER CLASS)")
    print("=" * 65)

    preprocess = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    ort_session = ort.InferenceSession(str(ONNX_MODEL_PATH), providers=["CPUExecutionProvider"])

    test_images = []
    for cls in CLASS_NAMES:
        cls_dir = DATASET_ROOT / cls
        images = sorted(list(cls_dir.glob("*.jpg")) + list(cls_dir.glob("*.png")))
        # Pick 5 images deterministically
        selected = images[:5]
        for img_path in selected:
            test_images.append((img_path, cls))

    print(f"[+] Selected {len(test_images)} test images across 4 classes.")

    max_diff_overall = 0.0
    all_matched = True

    print(f"\n{'#':<3} | {'Class':<8} | {'Image Name':<28} | {'PT Top Class':<12} | {'ONNX Top Class':<14} | {'Max Abs Diff':<12}")
    print("-" * 88)

    for idx, (img_path, true_cls) in enumerate(test_images, 1):
        pil_img = Image.open(img_path).convert("RGB")
        tensor = preprocess(pil_img).unsqueeze(0)  # [1, 3, 224, 224]

        # PyTorch inference
        with torch.no_grad():
            pt_out = model(tensor).cpu().numpy()[0]

        # ONNX Runtime inference
        onnx_inputs = {ort_session.get_inputs()[0].name: tensor.numpy()}
        onnx_out = ort_session.run(None, onnx_inputs)[0][0]

        diff = np.max(np.abs(pt_out - onnx_out))
        max_diff_overall = max(max_diff_overall, float(diff))

        pt_pred = CLASS_NAMES[int(np.argmax(pt_out))]
        onnx_pred = CLASS_NAMES[int(np.argmax(onnx_out))]

        match = (pt_pred == onnx_pred) and (diff < 1e-4)
        if not match:
            all_matched = False

        print(f"{idx:<3} | {true_cls:<8} | {img_path.name[:28]:<28} | {pt_pred:<12} | {onnx_pred:<14} | {diff:.2e}")

    print("-" * 88)
    print(f"Overall Max Absolute Difference: {max_diff_overall:.2e}")
    if all_matched and max_diff_overall < 1e-4:
        print("[SUCCESS] All 20 test outputs match perfectly between PyTorch and ONNX (diff < 1e-4)!")
    else:
        print("[WARNING] Differences exceeded tolerance or predictions mismatched.")

    return max_diff_overall


def main():
    model = build_model()
    export_to_onnx(model)
    verify_on_test_images(model)


if __name__ == "__main__":
    main()
