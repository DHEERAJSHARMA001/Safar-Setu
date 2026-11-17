#!/usr/bin/env python3
"""
backend/ml_training/train_mobilenet_kaggle.py

Trains a MobileNetV3-Small classifier on the Kaggle Drowsiness Dataset
(Closed, Open, no_yawn, yawn) using a strict 70% Train / 15% Val / 15% Test split.
Evaluates strictly on the held-out test split, prints real metrics, and saves a
confusion matrix plot.
"""

import os
import random
import time
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms, models
from PIL import Image
import matplotlib.pyplot as plt

# Set random seeds for reproducibility
SEED = 42
random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATASET_ROOT = PROJECT_ROOT / "backend" / "ml_training" / "kaggle_cache" / "dheerajperumandla_drowsiness-dataset" / "train"
MODELS_DIR = PROJECT_ROOT / "backend" / "ml_training" / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

CLASS_NAMES = ["Closed", "Open", "no_yawn", "yawn"]
CLASS_TO_IDX = {name: i for i, name in enumerate(CLASS_NAMES)}


class KaggleDrowsinessDataset(Dataset):
    def __init__(self, samples: List[Tuple[Path, int]], transform=None):
        self.samples = samples
        self.transform = transform

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int]:
        path, label = self.samples[idx]
        image = Image.open(path).convert("RGB")
        if self.transform:
            image = self.transform(image)
        return image, label


def prepare_dataset_splits(val_ratio: float = 0.15, test_ratio: float = 0.15):
    """
    Scans Kaggle dataset directory and splits into 70% Train, 15% Val, 15% Test.
    Stratified by class to preserve class balance.
    """
    train_samples, val_samples, test_samples = [], [], []

    for cls_name in CLASS_NAMES:
        cls_dir = DATASET_ROOT / cls_name
        if not cls_dir.exists():
            raise FileNotFoundError(f"Class folder not found: {cls_dir}")

        files = sorted(list(cls_dir.glob("*.jpg")) + list(cls_dir.glob("*.png")))
        random.shuffle(files)

        n_total = len(files)
        n_val = int(n_total * val_ratio)
        n_test = int(n_total * test_ratio)
        n_train = n_total - n_val - n_test

        cls_id = CLASS_TO_IDX[cls_name]
        train_samples.extend([(f, cls_id) for f in files[:n_train]])
        val_samples.extend([(f, cls_id) for f in files[n_train:n_train + n_val]])
        test_samples.extend([(f, cls_id) for f in files[n_train + n_val:]])

        print(f"Class '{cls_name}': {n_total} total -> {n_train} train, {n_val} val, {n_test} test")

    random.shuffle(train_samples)
    random.shuffle(val_samples)
    random.shuffle(test_samples)

    print(f"\nTotal Dataset Split:")
    print(f"  Train: {len(train_samples)} images ({len(train_samples)/2900*100:.1f}%)")
    print(f"  Val:   {len(val_samples)} images ({len(val_samples)/2900*100:.1f}%)")
    print(f"  Test:  {len(test_samples)} images ({len(test_samples)/2900*100:.1f}%)")

    return train_samples, val_samples, test_samples


def compute_classification_metrics(y_true: np.ndarray, y_pred: np.ndarray):
    """
    Computes exact accuracy, per-class precision, recall, F1, and confusion matrix.
    Zero estimation.
    """
    n_classes = len(CLASS_NAMES)
    cm = np.zeros((n_classes, n_classes), dtype=int)
    for t, p in zip(y_true, y_pred):
        cm[t, p] += 1

    accuracy = float(np.sum(np.diag(cm)) / np.sum(cm))

    per_class = {}
    precisions, recalls, f1s = [], [], []

    for c in range(n_classes):
        tp = cm[c, c]
        fp = np.sum(cm[:, c]) - tp
        fn = np.sum(cm[c, :]) - tp

        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

        precisions.append(precision)
        recalls.append(recall)
        f1s.append(f1)

        per_class[CLASS_NAMES[c]] = {
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "support": int(np.sum(cm[c, :])),
        }

    macro_precision = float(np.mean(precisions))
    macro_recall = float(np.mean(recalls))
    macro_f1 = float(np.mean(f1s))

    return {
        "accuracy": accuracy,
        "macro_precision": macro_precision,
        "macro_recall": macro_recall,
        "macro_f1": macro_f1,
        "per_class": per_class,
        "confusion_matrix": cm,
    }


def plot_and_save_confusion_matrix(cm: np.ndarray, save_path: Path):
    """Plots and saves confusion matrix plot with clean annotations."""
    fig, ax = plt.subplots(figsize=(6.5, 5.5))
    im = ax.imshow(cm, interpolation="nearest", cmap=plt.cm.Blues)
    ax.figure.colorbar(im, ax=ax)

    ax.set(
        xticks=np.arange(cm.shape[1]),
        yticks=np.arange(cm.shape[0]),
        xticklabels=CLASS_NAMES,
        yticklabels=CLASS_NAMES,
        title="MobileNetV3 Drowsiness Confusion Matrix (Test Set)",
        ylabel="True Class",
        xlabel="Predicted Class",
    )
    plt.setp(ax.get_xticklabels(), rotation=45, ha="right", rotation_mode="anchor")

    thresh = cm.max() / 2.0
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(
                j, i, format(cm[i, j], "d"),
                ha="center", va="center",
                color="white" if cm[i, j] > thresh else "black",
                fontweight="bold"
            )

    fig.tight_layout()
    plt.savefig(save_path, dpi=200)
    plt.close()
    print(f"[+] Confusion matrix saved to: {save_path}")


def train_and_evaluate(epochs: int = 4, batch_size: int = 32):
    train_samples, val_samples, test_samples = prepare_dataset_splits(val_ratio=0.15, test_ratio=0.15)

    train_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(brightness=0.2, contrast=0.2),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    val_test_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    train_ds = KaggleDrowsinessDataset(train_samples, transform=train_transform)
    val_ds = KaggleDrowsinessDataset(val_samples, transform=val_test_transform)
    test_ds = KaggleDrowsinessDataset(test_samples, transform=val_test_transform)

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, num_workers=0)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=0)
    test_loader = DataLoader(test_ds, batch_size=batch_size, shuffle=False, num_workers=0)

    # Initialize MobileNetV3-Small
    print("\n[+] Building MobileNetV3-Small Backbone...")
    model = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.DEFAULT)
    in_features = model.classifier[3].in_features
    model.classifier[3] = nn.Linear(in_features, len(CLASS_NAMES))

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"[+] Using device: {device}")
    model = model.to(device)

    criterion = nn.CrossEntropyLoss()
    optimizer = optim.Adam(model.parameters(), lr=0.001)

    best_val_acc = 0.0
    best_weights_path = MODELS_DIR / "mobilenetv3_drowsiness.pt"

    print("\n" + "=" * 65)
    print(" TRAINING MOBILENETV3 ON KAGGLE DROWSINESS DATASET")
    print("=" * 65)

    for epoch in range(1, epochs + 1):
        t0 = time.time()
        model.train()
        running_loss = 0.0
        correct = 0
        total = 0

        for images, labels in train_loader:
            images = images.to(device)
            labels = labels.to(device)

            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            running_loss += loss.item() * images.size(0)
            _, preds = torch.max(outputs, 1)
            correct += torch.sum(preds == labels.data).item()
            total += labels.size(0)

        epoch_loss = running_loss / total
        epoch_acc = correct / total

        # Validation phase
        model.eval()
        val_loss = 0.0
        val_correct = 0
        val_total = 0

        with torch.no_grad():
            for images, labels in val_loader:
                images = images.to(device)
                labels = labels.to(device)
                outputs = model(images)
                loss = criterion(outputs, labels)

                val_loss += loss.item() * images.size(0)
                _, preds = torch.max(outputs, 1)
                val_correct += torch.sum(preds == labels.data).item()
                val_total += labels.size(0)

        val_epoch_loss = val_loss / val_total
        val_epoch_acc = val_correct / val_total
        elapsed = time.time() - t0

        print(f"Epoch {epoch}/{epochs} ({elapsed:.1f}s) | "
              f"Train Loss: {epoch_loss:.4f}, Train Acc: {epoch_acc*100:.2f}% | "
              f"Val Loss: {val_epoch_loss:.4f}, Val Acc: {val_epoch_acc*100:.2f}%")

        if val_epoch_acc > best_val_acc:
            best_val_acc = val_epoch_acc
            torch.save(model.state_dict(), best_weights_path)

    print(f"\n[+] Training complete! Best Val Acc: {best_val_acc*100:.2f}%. Model saved to {best_weights_path}")

    # =========================================================================
    # STRICT EVALUATION ON UNTOUCHED HELD-OUT TEST SET
    # =========================================================================
    print("\n" + "=" * 65)
    print(" EVALUATING BEST MODEL ON HELD-OUT TEST SET (15% UNSEEN)")
    print("=" * 65)

    model.load_state_dict(torch.load(best_weights_path, map_location=device))
    model.eval()

    all_preds = []
    all_targets = []

    with torch.no_grad():
        for images, labels in test_loader:
            images = images.to(device)
            outputs = model(images)
            _, preds = torch.max(outputs, 1)
            all_preds.extend(preds.cpu().numpy().tolist())
            all_targets.extend(labels.numpy().tolist())

    y_pred = np.array(all_preds)
    y_true = np.array(all_targets)

    metrics = compute_classification_metrics(y_true, y_pred)

    print(f"\nREAL TEST SET METRICS:")
    print(f"  Overall Test Accuracy: {metrics['accuracy']*100:.2f}%")
    print(f"  Macro Precision:      {metrics['macro_precision']*100:.2f}%")
    print(f"  Macro Recall:         {metrics['macro_recall']*100:.2f}%")
    print(f"  Macro F1-Score:       {metrics['macro_f1']*100:.2f}%")

    print("\nPER-CLASS TEST BREAKDOWN:")
    for cls_name, vals in metrics["per_class"].items():
        print(f"  - {cls_name:10s} | Precision: {vals['precision']*100:5.2f}% | "
              f"Recall: {vals['recall']*100:5.2f}% | F1: {vals['f1']*100:5.2f}% | Support: {vals['support']}")

    print("\nCONFUSION MATRIX (Row=True, Col=Pred):")
    print("        " + "  ".join([f"{c:>7s}" for c in CLASS_NAMES]))
    for i, row in enumerate(metrics["confusion_matrix"]):
        row_str = "  ".join([f"{val:7d}" for val in row])
        print(f"{CLASS_NAMES[i]:10s}  {row_str}")

    cm_path = MODELS_DIR / "mobilenetv3_confusion_matrix.png"
    plot_and_save_confusion_matrix(metrics["confusion_matrix"], cm_path)

    return metrics


if __name__ == "__main__":
    train_and_evaluate(epochs=4, batch_size=32)
