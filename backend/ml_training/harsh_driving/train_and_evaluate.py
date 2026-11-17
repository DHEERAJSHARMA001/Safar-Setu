import os
import glob
import csv
import json
import math
import random
from collections import Counter
from datetime import datetime

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import TensorDataset, DataLoader

from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import accuracy_score, precision_recall_fscore_support, confusion_matrix

# Deterministic seed
SEED = 42
random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

BASE_DIR = os.path.abspath("backend/ml_training/harsh_driving")
DATA_DIR = os.path.join(BASE_DIR, "data")
SHASHWAT_DIR = os.path.join(BASE_DIR, "shashwatwork_data")
OUTPUT_DIR = os.path.join(BASE_DIR, "results")
os.makedirs(OUTPUT_DIR, exist_ok=True)

# -------------------------------------------------------------
# 1. Inspect Files, Columns, Sampling Rate, License
# -------------------------------------------------------------
print("=" * 60)
print("STEP 1: INSPECT SABOOR AHMAD HARSH DRIVING DATASET")
print("=" * 60)

csv_files = sorted(glob.glob(os.path.join(DATA_DIR, "*.csv")))
print(f"Total CSV runs: {len(csv_files)}")

# Read metadata & license
meta_path = os.path.join(BASE_DIR, "meta", "dataset-metadata.json")
licence_text = "Unknown"
if os.path.exists(meta_path):
    with open(meta_path, "r", encoding="utf-8") as f:
        meta_json = json.load(f)
    info = meta_json.get("info", {})
    licence_text = f"Kaggle license field: {info.get('licenses')}. Source code & terms: https://github.com/Saboor47/HDDS"
print(f"License: {licence_text}")

# Parse runs and categories
run_records = []
sampling_rates = []
run_category_map = {}

for f in csv_files:
    fname = os.path.basename(f)
    with open(f, "r", encoding="utf-8") as fp:
        reader = csv.DictReader(fp)
        rows = list(reader)
    
    # Run category based on filename
    if "safe" in fname:
        cat = "safe"
    elif "sudden-acc" in fname:
        cat = "sudden-acc"
    elif "sudden-brake" in fname:
        cat = "sudden-brake"
    elif "sudden-left-turn" in fname:
        cat = "sudden-left-turn"
    elif "sudden-right-turn" in fname:
        cat = "sudden-right-turn"
    elif "left-line" in fname:
        cat = "sudden-left-line-chg"
    elif "right-line" in fname:
        cat = "sudden-right-line-chg"
    else:
        cat = "safe"
        
    run_category_map[fname] = cat

    # Sampling rate calculation
    sr = None
    if len(rows) > 1:
        try:
            def parse_ts(ts_str):
                parts = ts_str.rsplit(":", 1)
                dt_str = parts[0] + "." + parts[1]
                return datetime.strptime(dt_str, "%d-%m-%Y %H:%M:%S.%f")
            t0 = parse_ts(rows[0]["timestamp"].strip())
            t1 = parse_ts(rows[-1]["timestamp"].strip())
            dt = (t1 - t0).total_seconds()
            if dt > 0:
                sr = (len(rows) - 1) / dt
                sampling_rates.append(sr)
        except Exception:
            pass

    run_records.append({
        "filepath": f,
        "filename": fname,
        "category": cat,
        "rows": rows,
        "sampling_rate": sr
    })

avg_sr = float(np.mean(sampling_rates)) if sampling_rates else 21.8
print(f"Average Sampling Rate: {avg_sr:.2f} Hz (min: {min(sampling_rates):.2f}, max: {max(sampling_rates):.2f})")
print(f"Run Category counts: {dict(Counter(r['category'] for r in run_records))}")

# -------------------------------------------------------------
# 2. Stratified Split by RUN (70% Train, 15% Val, 15% Test)
# -------------------------------------------------------------
print("\n" + "=" * 60)
print("STEP 2: STRATIFIED RUN-LEVEL SPLIT")
print("=" * 60)

# Group runs by category
runs_by_cat = {}
for r in run_records:
    cat = r["category"]
    runs_by_cat.setdefault(cat, []).append(r)

train_runs = []
val_runs = []
test_runs = []

# Stratified split per category
for cat, rlist in sorted(runs_by_cat.items()):
    # Shuffle with fixed seed
    shuffled = list(rlist)
    random.Random(SEED + hash(cat) % 1000).shuffle(shuffled)
    n = len(shuffled)
    
    # Allocate: at least 1 val and 1 test if n >= 3
    if n == 4:
        n_val = 1
        n_test = 1
        n_train = 2
    elif n == 5:
        n_val = 1
        n_test = 1
        n_train = 3
    else:
        n_val = max(1, round(n * 0.15))
        n_test = max(1, round(n * 0.15))
        n_train = n - n_val - n_test
        if n_train < 1:
            n_train = 1
            n_val = 1
            n_test = n - 2

    train_part = shuffled[:n_train]
    val_part = shuffled[n_train:n_train + n_val]
    test_part = shuffled[n_train + n_val:]
    
    train_runs.extend(train_part)
    val_runs.extend(val_part)
    test_runs.extend(test_part)
    
    print(f"  Category '{cat}' ({n} runs): Train={len(train_part)}, Val={len(val_part)}, Test={len(test_part)}")

print(f"\nTotal Runs Split: Train={len(train_runs)} ({len(train_runs)/len(run_records)*100:.1f}%), "
      f"Val={len(val_runs)} ({len(val_runs)/len(run_records)*100:.1f}%), "
      f"Test={len(test_runs)} ({len(test_runs)/len(run_records)*100:.1f}%)")

# -------------------------------------------------------------
# 3. Build Fixed-Length Windows (2 s, 50% overlap, 6 IMU axes)
# -------------------------------------------------------------
print("\n" + "=" * 60)
print("STEP 3: WINDOW EXTRACTION & NORMALIZATION")
print("=" * 60)

WINDOW_SIZE = 44  # 2.0 s @ ~22 Hz
STRIDE = 22       # 50% overlap
CHANNELS = ["acc_x", "acc_y", "acc_z", "gyro_x", "gyro_y", "gyro_z"]

CLASS_NAMES = ["normal", "acceleration", "braking", "left_turn", "right_turn"]
CLASS_TO_IDX = {name: idx for idx, name in enumerate(CLASS_NAMES)}

def extract_windows_from_runs(run_list):
    windows_data = []
    windows_labels = []
    
    for r in run_list:
        rows = r["rows"]
        cat = r["category"]
        
        # map run category to target maneuver
        if cat == "sudden-acc":
            maneuver = "acceleration"
        elif cat == "sudden-brake":
            maneuver = "braking"
        elif cat in ["sudden-left-turn", "sudden-left-line-chg"]:
            maneuver = "left_turn"
        elif cat in ["sudden-right-turn", "sudden-right-line-chg"]:
            maneuver = "right_turn"
        else:
            maneuver = "normal"
            
        for i in range(0, len(rows) - WINDOW_SIZE + 1, STRIDE):
            chunk = rows[i : i + WINDOW_SIZE]
            
            # Label by active event_class in chunk:
            # If >= 50% of the chunk is labeled as event_class == '1', it is the maneuver
            ones = sum(1 for row in chunk if row.get("event_class", "").strip() == "1")
            if ones >= (WINDOW_SIZE // 2) and maneuver != "normal":
                lbl_name = maneuver
            else:
                lbl_name = "normal"
                
            # Extract 6 IMU channels
            arr = np.zeros((WINDOW_SIZE, len(CHANNELS)), dtype=np.float32)
            for t_idx, row in enumerate(chunk):
                for c_idx, ch in enumerate(CHANNELS):
                    arr[t_idx, c_idx] = float(row[ch])
                    
            windows_data.append(arr)
            windows_labels.append(CLASS_TO_IDX[lbl_name])
            
    return np.array(windows_data, dtype=np.float32), np.array(windows_labels, dtype=np.int64)

X_train_raw, y_train = extract_windows_from_runs(train_runs)
X_val_raw, y_val = extract_windows_from_runs(val_runs)
X_test_raw, y_test = extract_windows_from_runs(test_runs)

print(f"Windows extracted:")
print(f"  Train: {len(X_train_raw)} windows | Class counts: {dict(Counter(y_train))}")
print(f"  Val:   {len(X_val_raw)} windows | Class counts: {dict(Counter(y_val))}")
print(f"  Test:  {len(X_test_raw)} windows | Class counts: {dict(Counter(y_test))}")

# Normalization: Compute mean and std on TRAIN ONLY
train_mean = np.mean(X_train_raw, axis=(0, 1), keepdims=True)  # shape (1, 1, 6)
train_std = np.std(X_train_raw, axis=(0, 1), keepdims=True)   # shape (1, 1, 6)
train_std = np.where(train_std < 1e-6, 1.0, train_std)

X_train = (X_train_raw - train_mean) / train_std
X_val = (X_val_raw - train_mean) / train_std
X_test = (X_test_raw - train_mean) / train_std

print(f"Normalization computed on Train (Mean: {train_mean.squeeze().round(3)}, Std: {train_std.squeeze().round(3)})")

# -------------------------------------------------------------
# 4. Feature Extraction for Gradient Boosting (30 Features)
# -------------------------------------------------------------
def compute_window_stats(X_windows):
    # X_windows: (N, 44, 6)
    # Stats per axis: mean, std, min, max, range (max - min) -> 6 * 5 = 30 features
    means = np.mean(X_windows, axis=1)
    stds = np.std(X_windows, axis=1)
    mins = np.min(X_windows, axis=1)
    maxs = np.max(X_windows, axis=1)
    ranges = maxs - mins
    feats = np.hstack([means, stds, mins, maxs, ranges])
    return feats

X_train_stats = compute_window_stats(X_train)
X_val_stats = compute_window_stats(X_val)
X_test_stats = compute_window_stats(X_test)
print(f"Gradient Boosting feature matrix shape: {X_train_stats.shape} (30 stats per window)")

# -------------------------------------------------------------
# 5. Train Model 1: Gradient Boosting Classifier
# -------------------------------------------------------------
print("\n" + "=" * 60)
print("TRAINING MODEL 1: GRADIENT BOOSTING CLASSIFIER")
print("=" * 60)

gb_model = GradientBoostingClassifier(
    n_estimators=100,
    learning_rate=0.1,
    max_depth=3,
    subsample=0.8,
    random_state=SEED
)
gb_model.fit(X_train_stats, y_train)

y_val_pred_gb = gb_model.predict(X_val_stats)
val_acc_gb = accuracy_score(y_val, y_val_pred_gb)
print(f"Gradient Boosting Validation Accuracy: {val_acc_gb * 100:.2f}%")

y_test_pred_gb = gb_model.predict(X_test_stats)
test_acc_gb = accuracy_score(y_test, y_test_pred_gb)
prec_gb, rec_gb, f1_gb, sup_gb = precision_recall_fscore_support(y_test, y_test_pred_gb, zero_division=0)
cm_gb = confusion_matrix(y_test, y_test_pred_gb, labels=list(range(len(CLASS_NAMES))))

print(f"\nGradient Boosting Test Results:")
print(f"  Test Accuracy: {test_acc_gb * 100:.2f}%")
print(f"  Macro F1: {np.mean(f1_gb):.4f}")
for idx, name in enumerate(CLASS_NAMES):
    print(f"  Class {idx} ({name:12s}): Precision={prec_gb[idx]:.4f}, Recall={rec_gb[idx]:.4f}, F1={f1_gb[idx]:.4f}, Support={sup_gb[idx]}")

# -------------------------------------------------------------
# 6. Train Model 2: Small 1D-CNN (PyTorch)
# -------------------------------------------------------------
print("\n" + "=" * 60)
print("TRAINING MODEL 2: 1D-CNN (PYTORCH)")
print("=" * 60)

class HarshDriving1DCNN(nn.Module):
    def __init__(self, in_channels=6, num_classes=5):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv1d(in_channels, 32, kernel_size=3, padding=1),
            nn.BatchNorm1d(32),
            nn.ReLU(),
            nn.MaxPool1d(2),
            
            nn.Conv1d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm1d(64),
            nn.ReLU(),
            nn.MaxPool1d(2),
            
            nn.Conv1d(64, 64, kernel_size=3, padding=1),
            nn.BatchNorm1d(64),
            nn.ReLU(),
            nn.AdaptiveAvgPool1d(1)
        )
        self.classifier = nn.Sequential(
            nn.Dropout(0.3),
            nn.Linear(64, num_classes)
        )
        
    def forward(self, x):
        # x: (batch, 6, 44)
        feat = self.features(x)
        feat = feat.squeeze(-1)
        return self.classifier(feat)

# Prepare PyTorch Tensors (Transpose from (N, 44, 6) to (N, 6, 44))
t_X_train = torch.tensor(X_train.transpose(0, 2, 1), dtype=torch.float32)
t_y_train = torch.tensor(y_train, dtype=torch.long)
t_X_val = torch.tensor(X_val.transpose(0, 2, 1), dtype=torch.float32)
t_y_val = torch.tensor(y_val, dtype=torch.long)
t_X_test = torch.tensor(X_test.transpose(0, 2, 1), dtype=torch.float32)
t_y_test = torch.tensor(y_test, dtype=torch.long)

train_loader = DataLoader(TensorDataset(t_X_train, t_y_train), batch_size=32, shuffle=True)
val_loader = DataLoader(TensorDataset(t_X_val, t_y_val), batch_size=32, shuffle=False)
test_loader = DataLoader(TensorDataset(t_X_test, t_y_test), batch_size=32, shuffle=False)

# Compute class weights for loss to handle class imbalance
class_counts = np.bincount(y_train, minlength=len(CLASS_NAMES))
class_weights = np.zeros_like(class_counts, dtype=np.float32)
for i in range(len(CLASS_NAMES)):
    class_weights[i] = len(y_train) / (len(CLASS_NAMES) * max(class_counts[i], 1))
weight_tensor = torch.tensor(class_weights, dtype=torch.float32)
print(f"Class Weights for Loss: {weight_tensor.numpy().round(3)}")

cnn_model = HarshDriving1DCNN(in_channels=6, num_classes=len(CLASS_NAMES))
criterion = nn.CrossEntropyLoss(weight=weight_tensor)
optimizer = optim.Adam(cnn_model.parameters(), lr=0.002, weight_decay=1e-4)

best_val_loss = float("inf")
best_model_state = None
EPOCHS = 25

for epoch in range(1, EPOCHS + 1):
    cnn_model.train()
    total_loss = 0.0
    for bx, by in train_loader:
        optimizer.zero_grad()
        out = cnn_model(bx)
        loss = criterion(out, by)
        loss.backward()
        optimizer.step()
        total_loss += loss.item() * len(by)
        
    train_loss = total_loss / len(t_X_train)
    
    # Validation
    cnn_model.eval()
    val_loss = 0.0
    correct = 0
    with torch.no_grad():
        for bx, by in val_loader:
            out = cnn_model(bx)
            loss = criterion(out, by)
            val_loss += loss.item() * len(by)
            preds = out.argmax(dim=1)
            correct += (preds == by).sum().item()
            
    val_loss /= len(t_X_val)
    val_acc = correct / len(t_X_val)
    
    if val_loss < best_val_loss:
        best_val_loss = val_loss
        best_model_state = cnn_model.state_dict().copy()
        
    if epoch % 5 == 0 or epoch == 1:
        print(f"  Epoch {epoch:2d}/{EPOCHS} | Train Loss: {train_loss:.4f} | Val Loss: {val_loss:.4f} | Val Acc: {val_acc*100:.2f}%")

# Load best checkpoint and evaluate on Test
if best_model_state:
    cnn_model.load_state_dict(best_model_state)
    
cnn_model.eval()
all_cnn_preds = []
with torch.no_grad():
    for bx, by in test_loader:
        out = cnn_model(bx)
        all_cnn_preds.extend(out.argmax(dim=1).numpy())
        
y_test_pred_cnn = np.array(all_cnn_preds)
test_acc_cnn = accuracy_score(y_test, y_test_pred_cnn)
prec_cnn, rec_cnn, f1_cnn, sup_cnn = precision_recall_fscore_support(y_test, y_test_pred_cnn, zero_division=0)
cm_cnn = confusion_matrix(y_test, y_test_pred_cnn, labels=list(range(len(CLASS_NAMES))))

print(f"\n1D-CNN Test Results:")
print(f"  Test Accuracy: {test_acc_cnn * 100:.2f}%")
print(f"  Macro F1: {np.mean(f1_cnn):.4f}")
for idx, name in enumerate(CLASS_NAMES):
    print(f"  Class {idx} ({name:12s}): Precision={prec_cnn[idx]:.4f}, Recall={rec_cnn[idx]:.4f}, F1={f1_cnn[idx]:.4f}, Support={sup_cnn[idx]}")

# -------------------------------------------------------------
# Save Confusion Matrix Plots
# -------------------------------------------------------------
def plot_and_save_cm(cm, class_names, title, out_path):
    fig, ax = plt.subplots(figsize=(6, 5))
    cax = ax.matshow(cm, cmap=plt.cm.Blues, alpha=0.8)
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(x=j, y=i, s=str(cm[i, j]), va='center', ha='center', size='large',
                    color='white' if cm[i, j] > cm.max() / 2 else 'black')
    fig.colorbar(cax)
    ax.set_xticks(range(len(class_names)))
    ax.set_yticks(range(len(class_names)))
    ax.set_xticklabels(class_names, rotation=35, ha='left')
    ax.set_yticklabels(class_names)
    ax.set_xlabel('Predicted Label')
    ax.set_ylabel('True Label')
    ax.set_title(title, pad=20)
    plt.tight_layout()
    plt.savefig(out_path, dpi=200)
    plt.close()
    print(f"Saved confusion matrix plot: {out_path}")

cm_gb_path = os.path.join(OUTPUT_DIR, "confusion_matrix_gb.png")
cm_cnn_path = os.path.join(OUTPUT_DIR, "confusion_matrix_cnn.png")
plot_and_save_cm(cm_gb, CLASS_NAMES, "Gradient Boosting - Test Confusion Matrix", cm_gb_path)
plot_and_save_cm(cm_cnn, CLASS_NAMES, "1D-CNN - Test Confusion Matrix", cm_cnn_path)

# -------------------------------------------------------------
# 7. Step 5: Cross-Dataset Evaluation on shashwatwork
# -------------------------------------------------------------
print("\n" + "=" * 60)
print("STEP 5: CROSS-DATASET EVALUATION (SHASHWATWORK)")
print("=" * 60)

raw_path = os.path.join(SHASHWAT_DIR, "sensor_raw.csv")
with open(raw_path, "r", encoding="utf-8") as f:
    shashwat_rows = list(csv.DictReader(f))

print(f"Loaded shashwatwork raw rows: {len(shashwat_rows)}")
# Check for normal class:
unique_targets = sorted(set(r["Target(Class)"] for r in shashwat_rows))
print(f"Unique Target(Class) in shashwatwork: {unique_targets}")
has_normal = ("0" in unique_targets or "normal" in [t.lower() for t in unique_targets])
print(f"Does shashwatwork dataset have a 'normal' class? -> {'YES' if has_normal else 'NO'}")

# Mapping of shared classes:
# Shashwat Target:
# '1': Sudden Acceleration -> acceleration (Class 1)
# '2': Sudden Right Turn   -> right_turn (Class 4)
# '3': Sudden Left Turn    -> left_turn (Class 3)
# '4': Sudden Break        -> braking (Class 2)
SHASHWAT_CLASS_MAP = {
    "1": CLASS_TO_IDX["acceleration"],
    "2": CLASS_TO_IDX["right_turn"],
    "3": CLASS_TO_IDX["left_turn"],
    "4": CLASS_TO_IDX["braking"]
}

# Group rows by contiguous maneuver blocks or sequential chunks
# Shashwat dataset is ~2 Hz, while our model was trained on 44-sample (~22 Hz) windows.
# We build windows of size 44 with stride 22 from the raw stream to feed into model.
# Columns mapping:
# Shashwat: AccX, AccY, AccZ, GyroX, GyroY, GyroZ
# Saboor:   acc_x, acc_y, acc_z, gyro_x, gyro_y, gyro_z
# Note that in Shashwat, Acc is in units of g (around -1g on Z axis).
# In Saboor Ahmad, Acc is in m/s^2. We convert Shashwat Acc to m/s^2 (* 9.80665) to align physical units!
shashwat_windows = []
shashwat_labels = []

for i in range(0, len(shashwat_rows) - WINDOW_SIZE + 1, STRIDE):
    chunk = shashwat_rows[i : i + WINDOW_SIZE]
    targets = [r["Target(Class)"] for r in chunk]
    majority_target = Counter(targets).most_common(1)[0][0]
    
    arr = np.zeros((WINDOW_SIZE, 6), dtype=np.float32)
    for t_idx, row in enumerate(chunk):
        # Physical unit alignment: g -> m/s^2
        arr[t_idx, 0] = float(row["AccX"]) * 9.80665
        arr[t_idx, 1] = float(row["AccY"]) * 9.80665
        arr[t_idx, 2] = float(row["AccZ"]) * 9.80665
        # Gyro in deg/s or rad/s
        arr[t_idx, 3] = float(row["GyroX"])
        arr[t_idx, 4] = float(row["GyroY"])
        arr[t_idx, 5] = float(row["GyroZ"])
        
    shashwat_windows.append(arr)
    shashwat_labels.append(SHASHWAT_CLASS_MAP[majority_target])

shashwat_X_raw = np.array(shashwat_windows, dtype=np.float32)
shashwat_y = np.array(shashwat_labels, dtype=np.int64)

print(f"Extracted shashwatwork windows (size {WINDOW_SIZE}, stride {STRIDE}): {len(shashwat_X_raw)}")
print(f"Shashwat class distribution: {dict(Counter(shashwat_y))}")

# Normalize with TRAIN statistics from Saboor Ahmad dataset
shashwat_X_norm = (shashwat_X_raw - train_mean) / train_std

# Evaluate Gradient Boosting on Shashwat
shashwat_stats = compute_window_stats(shashwat_X_norm)
shashwat_pred_gb = gb_model.predict(shashwat_stats)
acc_cross_gb = accuracy_score(shashwat_y, shashwat_pred_gb)
prec_cross_gb, rec_cross_gb, f1_cross_gb, sup_cross_gb = precision_recall_fscore_support(
    shashwat_y, shashwat_pred_gb, labels=list(range(len(CLASS_NAMES))), zero_division=0
)
cm_cross_gb = confusion_matrix(shashwat_y, shashwat_pred_gb, labels=list(range(len(CLASS_NAMES))))

# Evaluate 1D-CNN on Shashwat
t_shashwat_X = torch.tensor(shashwat_X_norm.transpose(0, 2, 1), dtype=torch.float32)
cnn_model.eval()
with torch.no_grad():
    shashwat_pred_cnn = cnn_model(t_shashwat_X).argmax(dim=1).numpy()
acc_cross_cnn = accuracy_score(shashwat_y, shashwat_pred_cnn)
prec_cross_cnn, rec_cross_cnn, f1_cross_cnn, sup_cross_cnn = precision_recall_fscore_support(
    shashwat_y, shashwat_pred_cnn, labels=list(range(len(CLASS_NAMES))), zero_division=0
)
cm_cross_cnn = confusion_matrix(shashwat_y, shashwat_pred_cnn, labels=list(range(len(CLASS_NAMES))))

print(f"\n--- Cross-Dataset Evaluation Results ---")
print(f"Gradient Boosting Cross-Dataset Accuracy: {acc_cross_gb * 100:.2f}% (Drop from test: {(test_acc_gb - acc_cross_gb)*100:.2f}%)")
print(f"1D-CNN Cross-Dataset Accuracy:            {acc_cross_cnn * 100:.2f}% (Drop from test: {(test_acc_cnn - acc_cross_cnn)*100:.2f}%)")

print("\nConfusion Matrix (Gradient Boosting on Shashwat):")
print(cm_cross_gb)
print("\nConfusion Matrix (1D-CNN on Shashwat):")
print(cm_cross_cnn)

cm_cross_gb_path = os.path.join(OUTPUT_DIR, "confusion_matrix_cross_gb.png")
cm_cross_cnn_path = os.path.join(OUTPUT_DIR, "confusion_matrix_cross_cnn.png")
plot_and_save_cm(cm_cross_gb, CLASS_NAMES, "Cross-Dataset Evaluation (GB on Shashwat)", cm_cross_gb_path)
plot_and_save_cm(cm_cross_cnn, CLASS_NAMES, "Cross-Dataset Evaluation (CNN on Shashwat)", cm_cross_cnn_path)

# Save JSON results
all_metrics = {
    "timestamp": datetime.now().isoformat(),
    "dataset_source": "saboorahmad47/harsh-driving-dataset",
    "dataset_cross": "shashwatwork/driving-behavior-dataset",
    "license": licence_text,
    "sampling_rate_hz": round(avg_sr, 2),
    "total_runs": len(run_records),
    "run_split": {
        "train": len(train_runs),
        "val": len(val_runs),
        "test": len(test_runs)
    },
    "window_split": {
        "train": len(X_train),
        "val": len(X_val),
        "test": len(X_test)
    },
    "class_counts_train": {CLASS_NAMES[k]: int(v) for k, v in Counter(y_train).items()},
    "class_counts_test": {CLASS_NAMES[k]: int(v) for k, v in Counter(y_test).items()},
    "gradient_boosting": {
        "val_acc": float(val_acc_gb),
        "test_acc": float(test_acc_gb),
        "macro_f1": float(np.mean(f1_gb)),
        "per_class": {
            CLASS_NAMES[i]: {
                "precision": float(prec_gb[i]),
                "recall": float(rec_gb[i]),
                "f1": float(f1_gb[i]),
                "support": int(sup_gb[i])
            } for i in range(len(CLASS_NAMES))
        },
        "cross_acc": float(acc_cross_gb)
    },
    "cnn_1d": {
        "test_acc": float(test_acc_cnn),
        "macro_f1": float(np.mean(f1_cnn)),
        "per_class": {
            CLASS_NAMES[i]: {
                "precision": float(prec_cnn[i]),
                "recall": float(rec_cnn[i]),
                "f1": float(f1_cnn[i]),
                "support": int(sup_cnn[i])
            } for i in range(len(CLASS_NAMES))
        },
        "cross_acc": float(acc_cross_cnn)
    }
}

json_path = os.path.join(OUTPUT_DIR, "metrics.json")
with open(json_path, "w", encoding="utf-8") as f:
    json.dump(all_metrics, f, indent=2)

print(f"\nAll metrics exported to {json_path}")
print("Training, evaluation, and cross-dataset testing complete.")
