#!/usr/bin/env python3
"""
train_edge_model.py — Edge Safety Model Fine-Tuning Pipeline

Fine-tunes a lightweight edge vision detector on bus cabin lighting variations
(glare, tunnel shadows, night infrared) using PyTorch / Torchvision.

Features:
- Custom PyTorch Dataset for bus cabin imagery (YOLO / VOC labels)
- Data augmentations for lighting robustness (ColorJitter, Brightness, Contrast)
- Model architecture: MobileNetV3-Large Edge Classifier / Feature Extractor
- Training & validation loss tracking
- Saves best checkpoint to backend/ml_training/models/best_edge_model.pt
"""

from __future__ import annotations

import os
import sys
import argparse
import time
from pathlib import Path
from typing import Tuple, List, Optional

try:
    import torch
    import torch.nn as nn
    import torch.optim as optim
    from torch.utils.data import Dataset, DataLoader
    from torchvision import transforms, models
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False
    Dataset = object
from PIL import Image


class BusCabinDataset(Dataset):
    """
    PyTorch Dataset for bus cabin driving monitoring images.
    """
    def __init__(self, images_dir: Path, labels_dir: Path, transform=None):
        self.images_dir = images_dir
        self.labels_dir = labels_dir
        self.transform = transform
        self.image_files = sorted(
            list(images_dir.glob("*.jpg")) + list(images_dir.glob("*.png"))
        )

    def __len__(self) -> int:
        return len(self.image_files)

    def __getitem__(self, idx: int):
        img_path = self.image_files[idx]
        image = Image.open(img_path).convert("RGB")

        # Read class labels from corresponding .txt file
        lbl_path = self.labels_dir / f"{img_path.stem}.txt"
        primary_class = 0  # default: driver_face / normal

        if lbl_path.exists():
            with open(lbl_path, "r", encoding="utf-8") as f:
                lines = f.readlines()
                if lines:
                    first_line = lines[0].strip().split()
                    if first_line:
                        primary_class = int(first_line[0])

        if self.transform is not None:
            image = self.transform(image)

        return image, torch.tensor(primary_class, dtype=torch.long)


def build_edge_model(num_classes: int = 4) -> nn.Module:
    """
    Constructs a lightweight MobileNetV3-Large backbone optimized for edge devices.
    """
    model = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.DEFAULT)
    # Replace final linear layer with custom classification head for cabin safety
    in_features = model.classifier[3].in_features
    model.classifier[3] = nn.Sequential(
        nn.Dropout(p=0.2),
        nn.Linear(in_features, num_classes)
    )
    return model


def train_edge_model(
    dataset_root: Path,
    output_dir: Path,
    epochs: int = 10,
    batch_size: int = 8,
    lr: float = 1e-4,
    img_size: int = 224,
) -> Path:
    """
    Runs the edge model training loop and saves the best model checkpoint.
    """
    if not HAS_TORCH:
        raise RuntimeError("PyTorch is required for model training. Please install via: pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    output_dir.mkdir(parents=True, exist_ok=True)

    # Lighting-robust data augmentations for bus cabins
    train_transform = transforms.Compose([
        transforms.Resize((img_size, img_size)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.ColorJitter(brightness=0.3, contrast=0.3, saturation=0.2),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    val_transform = transforms.Compose([
        transforms.Resize((img_size, img_size)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    train_img_dir = dataset_root / "train" / "images"
    train_lbl_dir = dataset_root / "train" / "labels"
    val_img_dir = dataset_root / "val" / "images"
    val_lbl_dir = dataset_root / "val" / "labels"

    # Fallback if split folder doesn't exist yet
    if not train_img_dir.exists():
        train_img_dir = dataset_root / "raw_frames"
        train_lbl_dir = dataset_root / "labels"
        val_img_dir = train_img_dir
        val_lbl_dir = train_lbl_dir

    print("=" * 65)
    print("COLLEGE BUS CABIN EDGE MODEL FINE-TUNING PIPELINE")
    print(f" Target Device: {device}")
    print(f" Train Images:  {train_img_dir}")
    print(f" Epochs:        {epochs}")
    print(f" Batch Size:    {batch_size}")
    print(f" Learning Rate: {lr}")
    print("=" * 65)

    train_dataset = BusCabinDataset(train_img_dir, train_lbl_dir, transform=train_transform)
    val_dataset = BusCabinDataset(val_img_dir, val_lbl_dir, transform=val_transform)

    if len(train_dataset) == 0:
        raise ValueError(f"No training images found in: {train_img_dir}")

    train_loader = DataLoader(train_dataset, batch_size=batch_size, shuffle=True, drop_last=False)
    val_loader = DataLoader(val_dataset, batch_size=batch_size, shuffle=False)

    model = build_edge_model(num_classes=4).to(device)
    criterion = nn.CrossEntropyLoss()
    optimizer = optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)

    best_val_loss = float("inf")
    best_model_path = output_dir / "best_edge_model.pt"

    for epoch in range(1, epochs + 1):
        model.train()
        train_loss = 0.0
        train_correct = 0
        total_samples = 0

        start_time = time.time()
        for images, labels in train_loader:
            images = images.to(device)
            labels = labels.to(device)

            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            train_loss += loss.item() * images.size(0)
            _, preds = torch.max(outputs, 1)
            train_correct += torch.sum(preds == labels.data).item()
            total_samples += images.size(0)

        scheduler.step()
        epoch_loss = train_loss / max(1, total_samples)
        epoch_acc = (train_correct / max(1, total_samples)) * 100.0

        # Validation
        model.eval()
        val_loss = 0.0
        val_correct = 0
        val_samples = 0
        with torch.no_grad():
            for images, labels in val_loader:
                images = images.to(device)
                labels = labels.to(device)
                outputs = model(images)
                loss = criterion(outputs, labels)

                val_loss += loss.item() * images.size(0)
                _, preds = torch.max(outputs, 1)
                val_correct += torch.sum(preds == labels.data).item()
                val_samples += images.size(0)

        v_loss = val_loss / max(1, val_samples)
        v_acc = (val_correct / max(1, val_samples)) * 100.0
        elapsed = time.time() - start_time

        print(
            f"Epoch {epoch:02d}/{epochs:02d} [{elapsed:.1f}s] - "
            f"Train Loss: {epoch_loss:.4f} (Acc: {epoch_acc:.1f}%) | "
            f"Val Loss: {v_loss:.4f} (Acc: {v_acc:.1f}%)"
        )

        if v_loss < best_val_loss:
            best_val_loss = v_loss
            torch.save({
                "epoch": epoch,
                "model_state_dict": model.state_dict(),
                "val_loss": best_val_loss,
                "classes": ["driver_face", "cell_phone", "yawning", "closed_eyes"],
            }, best_model_path)
            print(f"  --> [SAVED] New best model saved to {best_model_path.name}")

    print("=" * 65)
    print(f"[SUCCESS] Training complete. Best checkpoint: {best_model_path}")
    return best_model_path


def parse_args():
    parser = argparse.ArgumentParser(description="Fine-tune edge vision model on bus cabin dataset.")
    parser.add_argument("--dataset", type=str, default="dataset", help="Dataset root directory")
    parser.add_argument("--output-dir", type=str, default="backend/ml_training/models", help="Model save directory")
    parser.add_argument("--epochs", type=int, default=10, help="Number of fine-tuning epochs")
    parser.add_argument("--batch-size", type=int, default=8, help="Batch size")
    parser.add_argument("--lr", type=float, default=1e-4, help="Learning rate")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    try:
        train_edge_model(
            dataset_root=Path(args.dataset),
            output_dir=Path(args.output_dir),
            epochs=args.epochs,
            batch_size=args.batch_size,
            lr=args.lr,
        )
    except Exception as exc:
        print(f"[ERROR] Model training failed: {exc}", file=sys.stderr)
        sys.exit(1)
