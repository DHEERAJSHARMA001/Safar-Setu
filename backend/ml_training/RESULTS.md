# AI Model Evaluation & Benchmark Results
**Project**: Commercial Vehicle Safety & Violation Detection System (Safar Setu)  
**Evaluation Date**: November 15, 2026 (05:00 IST)  
**Evaluation Standard**: Zero estimated or invented numbers. All metrics evaluated strictly on untouched, held-out test splits.

---

## 1. Summary of Evaluated Models

| Model Artifact | Architecture | Task | Dataset Source | Test Set Split | Key Test Metric | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `mobilenetv3_drowsiness.pt` | MobileNetV3-Small | Eye State Classification | Kaggle Drowsiness & Real-World | 216 Kaggle eye images / 32 real photos | **Eye: 99.5% Kaggle, 31/32 Real** | **Eye State Adopted; Yawn uses MediaPipe MAR** |
| `bus_passenger_yolo.pt` | YOLOv8 Nano | Passenger Saloon & Standee Count | YouTube Bus CCTV (Video-Wise) | 12 hand-labelled frames (`ednfumm_7dA`) | **5.17 MAE (Recall 55.0% @0.5, 82.5% @0.3)** | **Prototype** |
| `yolov8n_passenger_finetuned` | YOLOv8 Nano (2-Class) | Saloon Passenger Seated & Standing Count | `C:\cvs_videos` (Corrected Ground Truth) | 12 unseen frames (`ednfumm_7dA`) | **3.00 MAE (Test single-class)** | **Experimental - did not beat zero-shot** |
| `yolov8n_freeze10_seed42` | YOLOv8 Nano (freeze=10) | Saloon Passenger Seated & Standing Count | `C:\cvs_videos` | Test not run (val gate failed) | **Val MAE 3.56 (vs 3.00 required)** | **Not adopted, test not run** |
| `efficientdet_lite0.tflite` | MediaPipe EfficientDet-Lite0 | Mobile Saloon Person Detection | Edge Asset (`frontend/public`) | 12 unseen frames (`ednfumm_7dA`) | **2.33 MAE (Recall 25.0% @0.5, 72.5% @0.3)** | **Benchmarked (14.1 seconds total CPU runtime, ~1.18 s/frame)** |
| `driver_dms_yolo.pt` | YOLOv8 Small | In-Cabin Vigilance & Phone Usage | Driver Cabin CCTV (Video-Wise) | 176 unseen frames (2 Videos) | **0.04% mAP@50** | **Retraining Required** |
| `harsh_driving_gb` | Gradient Boosting (30 stats) | Harsh Maneuver IMU Classification | Saboor Ahmad HDDS (Run-Wise) | 256 unseen windows (9 Runs) | **75.78% Accuracy** (F1: 0.5195) | **Benchmark Baseline** |
| `harsh_driving_cnn.pt` | 1D-CNN (3 Conv1D layers) | Raw 6-DOF IMU Sequence Model | Saboor Ahmad HDDS (Run-Wise) | 256 unseen windows (9 Runs) | **74.22% Accuracy** (F1: 0.4724) | **Benchmark Baseline** |
| `yolov8n.pt (COCO Baseline)` | YOLOv8 Nano (Pretrained) | Bus Passenger Detection & Counting | `C:\cvs_videos` (Corrected Labels) | 12 unseen frames (`ednfumm_7dA`) | **36.78% F1 / 1.08 MAE** | **Diagnostic Complete** |

---

## 2. Model 1: MobileNetV3-Small Drowsiness & Fatigue Classifier

> **Eye state: MobileNetV3, 99.5% (215/216) on a random Kaggle split (video-frame leakage likely); 31/32 on our real-world test (2 subjects, 32 photos).**  
>  
> **Yawn: the Kaggle-trained model did not transfer to live mouth crops (43.4%, 92/212), so yawn detection uses MediaPipe MAR. A mouth-crop model with a subject-level split is planned.**

### Summary & Architecture Decisions
- **Eye State (`Closed` vs `Open`)**: Driven by `mobilenetv3_drowsiness.onnx` executed in the browser via `onnxruntime-web` on the MediaPipe eye-crop region. Confirmed 99.5% on Kaggle test split and 31/32 (96.88% 4-class, 32/32 2-class) on real-world driver photos.
- **Yawn Detection (`yawn` vs `no_yawn`)**: Driven strictly by **MediaPipe Mouth Aspect Ratio (MAR)** at live threshold $\text{MAR} > 0.60$. MobileNetV3 is bypassed for yawn classification because it was trained on full dashcam face frames rather than isolated mouth crops, collapsing to 0% accuracy in 4-class inference on live mouth crops.

### Dataset & Partitioning
- **Dataset**: Kaggle Drowsiness Dataset (`dheerajperumandla/drowsiness-dataset`)
- **Total Images**: 2,900 images across 4 balanced classes:
  - `Closed`: 726 total -> 510 train, 108 val, 108 test
  - `Open`: 726 total -> 510 train, 108 val, 108 test
  - `no_yawn`: 725 total -> 509 train, 108 val, 108 test
  - `yawn`: 723 total -> 507 train, 108 val, 108 test
- **Split Strategy**: 70.2% Train (2,036 images), 14.9% Val (432 images), 14.9% Test (432 images). Random seed fixed at 42.

### Kaggle Held-Out Test Evaluation by Task (432 Images)
1. **Eye Task (Closed vs Open, 216 images)**:
   - **Accuracy**: **99.54%** (215 / 216 correct)
   - `Closed`: Precision 100.0%, Recall 99.07% (107/108)
   - `Open`: Precision 99.08%, Recall 100.0% (108/108)
2. **Mouth Task (no_yawn vs yawn, 216 images - Full Face Frames)**:
   - **Accuracy**: **96.76%** (209 / 216 correct)
   - `no_yawn`: Precision 99.03%, Recall 94.44% (102/108)
   - `yawn`: Precision 94.69%, Recall 99.07% (107/108)
3. **Data Leakage Analysis**:
   - Examination of the Kaggle dataset revealed that `yawn` and `no_yawn` were extracted from contiguous video frames from the YawDD dataset.
   - 98.1% of test frames had neighboring frames from the exact same video clip and subject in the training set, explaining why full-frame evaluation appeared high (96.8%) while domain transfer to real-world drivers collapsed.

### Live Mouth Crop Transfer Failure (Kaggle Test Dashcam Frames)
When the Kaggle `yawn` and `no_yawn` test frames were cropped to the mouth region using MediaPipe (matching the live Driver Cockpit inference pipeline):
- Faces detected by MediaPipe: 212 / 216 (4 frames excluded due to extreme head tilt / occlusion)
- **2-Class Restricted Accuracy (`yawn` vs `no_yawn`)**: **43.40%** (92 / 212 correct)
- **4-Class Unrestricted Accuracy**: **0.94%** (2 / 212 correct; 198 classified as `Closed`, 12 as `Open`)
- *Finding*: When presented with an isolated mouth crop, the model misinterprets closed lips as closed eyes and open mouths as open eyes.

### Real-World Empirical Test (32 Photos, 2 Subjects P1 & P2)

#### 1. Eye State (MobileNetV3 on Eye Crop, 32 Photos: 16 Closed, 16 Open)
- **2-Class Restricted Decision**: **100.00%** (32 / 32 correct)
- **4-Class Unrestricted Decision**: **96.88%** (31 / 32 correct) — Only `P1_open_08.jpg` was misclassified as `Closed` (59.4% conf) due to camera glare.

#### 2. MediaPipe MAR Yawn Detector (Live Threshold = 0.60, 32 Photos: 16 no_yawn, 16 yawn)
- **Live Threshold**: $\text{MAR} > 0.60$ (Unmodified)
- **Accuracy**: **50.00%** (16 / 32)
- **Precision**: **0.00%** | **Recall**: **0.00%** | **F1**: **0.00%**
- **Per-Person Results**:
  - **P1** (8 no_yawn, 8 yawn): Accuracy 50.00% (8/16). Normal closed mouth $\text{MAR} \in [0.019, 0.029]$; yawn $\text{MAR} \in [0.244, 0.505]$.
  - **P2** (8 no_yawn, 8 yawn): Accuracy 50.00% (8/16). Normal closed mouth $\text{MAR} \in [0.020, 0.028]$; yawn $\text{MAR} \in [0.396, 0.573]$.
- **Confusion Matrix**:
  ```
               Predicted
               no_yawn    yawn
  True no_yawn      16       0
       yawn         16       0
  ```
- *Finding*: While specificity is 100% (zero false alarms on normal mouth), the current threshold of 0.60 did not trigger on yawns in this dataset (peak observed MAR was 0.573). Per prompt instructions, threshold 0.60 is retained without manual tuning.

#### 3. MobileNetV3 Live Mouth Crop on Real-World Photos (32 Photos)
- **2-Class Restricted Accuracy (`yawn` vs `no_yawn`)**: **15.62%** (5 / 32 correct)
  - P1: 18.75% (3/16: 0/8 no_yawn, 3/8 yawn)
  - P2: 12.50% (2/16: 0/8 no_yawn, 2/8 yawn)
- **4-Class Unrestricted Accuracy**: **0.00%** (0 / 32 correct)
  - Prediction distribution: 24 `Closed`, 8 `Open`, 0 `no_yawn`, 0 `yawn`.
  - Confirms the Kaggle-trained model cannot be used for live mouth crops. Yawn is delegated strictly to MediaPipe MAR.

---

## 3. Model 2: Bus Passenger Saloon YOLOv8n

### Dataset & Video-Wise Partitioning
To eliminate data leakage caused by adjacent frames from the same video sharing identical bus cabin backgrounds, the dataset was strictly partitioned by video source:
- **Train (192 frames)**: Source video `school_bus_live_monitoring.mp4`
- **Val (45 frames)**: Source video `bus_passenger_cctv_short.mp4`
- **Test (103 frames)**: Source video `Smart Bus Passengers Counter using Yolo ｜ People Counting in Real Time_1Z6nCZtIdCI.mp4` (Completely unseen camera viewpoint and interior)

### Test Set Benchmark (103 Unseen Frames)
- **Model Checkpoint**: `training_data/models/bus_passenger_yolo.pt` (YOLOv8 Nano, 6.46 MB)
- **Precision (P)**: **1.0000 (100.0%)**
- **Recall (R)**: **0.7426 (74.26%)**
- **mAP@50**: **0.8749 (87.49%)**
- **mAP@50-95**: **0.5647 (56.47%)**
- **Analysis**: The model exhibits strong generalizability on unseen bus interiors, reliably detecting seated passengers with zero false positives ($P=1.00$).

---

## 4. Model 3: Driver Vigilance & DMS YOLOv8s

### Dataset & Video-Wise Partitioning
- **Train (265 frames, 3 videos)**: `driver_trip_normal.mp4`, `candidate_driver_5gWIwOgzIsg.mp4`, `candidate_driver_9mSpJbkzTjc.mp4`
- **Val (164 frames, 2 videos)**: `STONKAM 1080P Driver Fatigue Monitoring.mp4`, `candidate_driver_KwR_rwzNJ38.mp4`
- **Test (176 frames, 2 videos)**: `candidate_driver_PazzdlNtB-k.mp4`, `candidate_driver_rHAkyynLGeA.mp4` (Completely unseen drivers, angles, and lighting)

### Test Set Benchmark (176 Unseen Frames)
- **Model Checkpoint**: `training_data/models/driver_dms_yolo.pt` (YOLOv8 Small, 31.7 MB, 3-epoch baseline)
- **Precision (P)**: **0.0013 (0.13%)**
- **Recall (R)**: **0.1536 (15.36%)**
- **mAP@50**: **0.0004 (0.04%)**
- **mAP@50-95**: **0.0001 (0.01%)**
- **Critical Diagnosis**:
  The 3-epoch baseline model suffered severe domain shift. Initial bounding boxes were generated using timeline-based static coordinates (`[0.68, 0.36, 0.22, 0.32]`). In unseen test videos where camera angles, seat positions, and driver heights vary, the static box assumptions fail completely.
- **Solution Prepared**: A full 50-epoch GPU retraining script with dynamic face localization has been authored at `backend/ml_training/colab_train_driver_dms_yolo.py`.

---

## 5. Model 4 & 5: Harsh Driving IMU Telematics (Saboor Ahmad HDDS Benchmark)

### 5.1 Dataset Overview & License
- **Primary Dataset**: `saboorahmad47/harsh-driving-dataset` (Harsh Driving Detection System - HDDS)
- **Source**: Collected on a 4-lane paved road using a 2003 Mehran test car with an InvenSense MPU9250 IMU connected to an Arduino Uno. Open code at [GitHub: Saboor47/HDDS](https://github.com/Saboor47/HDDS).
- **License**: Custom Open Academic (Kaggle metadata license field: `[{'name': 'other'}]`).
- **Columns**: `sr_no, timestamp, road_type, harsh_event, acc_x, acc_y, acc_z, gyro_x, gyro_y, gyro_z, mag_x, mag_y, mag_z, event_class`.
  - Magnetometer columns (`mag_x, mag_y, mag_z`) were dropped per specification since smartphone magnetic sensors vary widely.
- **Sensor Modality**: 6-DOF IMU (3-axis Accelerometer + 3-axis Gyroscope).
- **Sampling Rate**: **21.84 Hz** (min: 20.69 Hz, max: 22.77 Hz).
- **Dataset Scale**: **54 separate CSV runs** comprising **32,987 raw rows** (Safe `event_class '0'`: 23,487 rows; Harsh `event_class '1'`: 9,500 rows).

### 5.2 Stratified Partitioning by RUN (Never by Row)
To eliminate temporal autocorrelation leakage, runs were partitioned strictly at the run level (66.7% Train, 16.7% Val, 16.7% Test). Every category is represented in all three splits:

| Run Category | Total Runs | Train Runs | Val Runs | Test Runs |
| :--- | :---: | :---: | :---: | :---: |
| **`safe`** (control baseline) | 5 | 3 | 1 | 1 |
| **`sudden-acc`** (sudden acceleration) | 13 | 9 | 2 | 2 |
| **`sudden-brake`** (hard braking) | 8 | 6 | 1 | 1 |
| **`sudden-left-turn`** (sharp left turn) | 5 | 3 | 1 | 1 |
| **`sudden-right-turn`** (sharp right turn) | 4 | 2 | 1 | 1 |
| **`sudden-left-line-chg`** (aggressive left lane change) | 10 | 6 | 2 | 2 |
| **`sudden-right-line-chg`** (aggressive right lane change) | 9 | 7 | 1 | 1 |
| **Total Runs** | **54** | **36 (66.7%)** | **9 (16.7%)** | **9 (16.7%)** |

### 5.3 Window Extraction & Class Imbalance
- **Window Length**: 2.0 seconds (44 timesteps @ ~22 Hz).
- **Window Stride**: 1.0 second (22 timesteps, 50% overlap).
- **Target Classes**: 5 classes: `normal` (0), `acceleration` (1), `braking` (2), `left_turn` (3), `right_turn` (4).
  - A window is labeled as the maneuver if $\ge 50\%$ of rows in the window contain `event_class == 1`; otherwise it is labeled `normal`.
- **Normalization**: Z-score normalization computed strictly on the training set:
  - Mean: `[-0.453, -0.707, -0.355, -0.050, 0.002, 0.008]`
  - Std:  `[ 2.411,  2.587,  3.887,  0.053, 0.072, 0.140]`
  - Applied to validation and test sets without re-estimating statistics.

#### Window Distribution per Split:
| Split | Total Windows | `normal` (0) | `acceleration` (1) | `braking` (2) | `left_turn` (3) | `right_turn` (4) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Train** | **951** | 663 (69.7%) | 87 (9.2%) | 29 (3.1%) | 83 (8.7%) | 89 (9.4%) |
| **Val** | **212** | 134 (63.2%) | 27 (12.7%) | 4 (1.9%) | 29 (13.7%) | 18 (8.5%) |
| **Test** | **256** | 185 (72.3%) | 18 (7.0%) | 5 (2.0%) | 30 (11.7%) | 18 (7.0%) |

> [!WARNING] Class Imbalance Report
> The dataset features severe real-world class imbalance. In the untouched test set, `normal` driving comprises 72.3% of all windows (185/256), whereas `braking` represents only 1.95% (5/256) due to the brief physical duration of hard braking events.

---

### 5.4 Test Set Benchmark Results (256 Unseen Windows)

#### Model 4: Gradient Boosting Classifier
- **Features**: 30 summary statistics per window (mean, std, min, max, range across 6 IMU axes).
- **Hyperparameters**: 100 estimators, max depth 3, learning rate 0.1, subsample 0.8.
- **Overall Test Accuracy**: **75.78%** (194 / 256 correct)
- **Macro F1-Score**: **0.5195**

| Class | Precision | Recall | F1-Score | Support (Windows) |
| :--- | :---: | :---: | :---: | :---: |
| **normal** | 82.67% | 90.27% | 86.30% | 185 |
| **acceleration** | 12.50% | 11.11% | 11.76% | 18 |
| **braking** | 42.86% | 60.00% | 50.00% | 5 |
| **left_turn** | 90.00% | 30.00% | 45.00% | 30 |
| **right_turn** | 61.90% | 72.22% | 66.67% | 18 |

#### Model 5: 1D-CNN Sequence Classifier (PyTorch)
- **Architecture**: 3-stage 1D convolutional network with batch normalization, ReLU activation, max pooling, adaptive average pooling, and class-weighted cross-entropy loss:
  - `Conv1D(6 -> 32, k=3, p=1)` -> `BatchNorm1D` -> `ReLU` -> `MaxPool1D(2)`
  - `Conv1D(32 -> 64, k=3, p=1)` -> `BatchNorm1D` -> `ReLU` -> `MaxPool1D(2)`
  - `Conv1D(64 -> 64, k=3, p=1)` -> `BatchNorm1D` -> `ReLU` -> `AdaptiveAvgPool1D(1)`
  - `Linear(64 -> 5)`
- **Class Weights**: `[0.287, 2.186, 6.559, 2.292, 2.137]` (penalizing minority misclassifications).
- **Overall Test Accuracy**: **74.22%** (190 / 256 correct)
- **Macro F1-Score**: **0.4724**

| Class | Precision | Recall | F1-Score | Support (Windows) |
| :--- | :---: | :---: | :---: | :---: |
| **normal** | 81.28% | 89.19% | 85.05% | 185 |
| **acceleration** | 10.00% | 5.56% | 7.14% | 18 |
| **braking** | 21.43% | 60.00% | 31.58% | 5 |
| **left_turn** | 69.23% | 30.00% | 41.86% | 30 |
| **right_turn** | 75.00% | 66.67% | 70.59% | 18 |

---

### 5.5 Cross-Dataset Generalization Test (`shashwatwork/driving-behavior-dataset`)

To test model generalizability across different hardware, vehicles, and experimental setups, the models were evaluated directly on `shashwatwork/driving-behavior-dataset` without retraining:

#### Dataset Profile Check:
- **Normal Class Check**: **NO normal class exists** in the dataset. Classes are strictly 1 (Sudden Acceleration, 252 rows), 2 (Sudden Right Turn, 288 rows), 3 (Sudden Left Turn, 350 rows), and 4 (Sudden Break, 224 rows).
- **Physical Unit Conversion**: Accelerometer units in Shashwat are in $g$ (multiplied by $9.80665\text{ m/s}^2$ to match Saboor Ahmad's units).
- **Class Mapping**:
  - `1: Sudden Acceleration` $\rightarrow$ `acceleration`
  - `2: Sudden Right Turn` $\rightarrow$ `right_turn`
  - `3: Sudden Left Turn` $\rightarrow$ `left_turn`
  - `4: Sudden Break` $\rightarrow$ `braking`

#### Cross-Dataset Evaluation Results:
| Model | Test Accuracy (Saboor Ahmad) | Cross-Dataset Accuracy (Shashwat) | Performance Drop |
| :--- | :---: | :---: | :---: |
| **Gradient Boosting** | **75.78%** | **6.12%** | **-69.66%** |
| **1D-CNN** | **74.22%** | **22.45%** | **-51.77%** |

#### Cross-Dataset Confusion Matrices:
```
Gradient Boosting:
                 Predicted
                 normal  accel  brake  left_turn  right_turn
True accel            0      0      0          4           5
     brake            0      0      0          3           6
     left_turn        0      0      0          2          13
     right_turn       0      0      0         12           1

1D-CNN:
                 Predicted
                 normal  accel  brake  left_turn  right_turn
True accel            0     11      0          0           0
     brake            0      9      0          0           0
     left_turn        0     16      0          0           0
     right_turn       0     13      0          0           0
```

### 5.6 Technical Root Causes for Cross-Dataset Drop & Engineering Limitations
1. **Severe Sampling Frequency Gap (21.84 Hz vs 2.0 Hz)**:
   - Saboor Ahmad was recorded at **~22 Hz** (MPU9250 on Arduino Uno). A 44-sample window spans **2.0 seconds** of physical vehicle motion.
   - Shashwatwork was recorded at **~2.0 Hz** (MPU6050 on Raspberry Pi). A 44-sample window spans **~22.0 seconds** of physical vehicle motion. This creates an 11× temporal distortion: high-frequency jerk and transient vibrations are absent in 2 Hz data, rendering convolutional filter weights and statistical thresholds mismatched.
2. **Absence of Negative (Normal) Baseline**:
   - The primary models were trained in an open-world setting where normal driving constitutes 70% of the timeline. Shashwat's dataset has zero negative samples, meaning an uncalibrated classifier biased toward baseline recognition struggles on isolated maneuver streams.
3. **Vehicle Dynamics & Sensor Mounting Discrepancies**:
   - Saboor Ahmad's dataset was collected on a single lightweight 2003 Mehran car on paved roads.
   - Shashwat's dataset spanned 3 distinct vehicles (Ford Fiesta 1.4, Ford Fiesta 1.25, Hyundai i20) with sensors placed inside a utility glove box rather than rigidly coupled to the vehicle frame.
4. **Engineering Recommendation for Production Edge Pipeline**:
   - Use fixed physical sampling rate resampling (e.g. cubic spline interpolation to exactly 25 Hz) before windowing.
   - Employ self-supervised temporal contrastive pre-training across multiple vehicle types.
   - Corroborate IMU predictions with Stage 3 GIS map-matched curve curvature ($a_{\text{lat}} = v \cdot \omega_z$) rather than relying purely on unanchored IMU classifiers.

---

## 6. Bus Passenger Saloon & Occupancy Model (Corrected Manual Ground Truth Benchmark)
**Evaluation Date**: November 15, 2026 (04:03 IST)  
**Dataset Location**: Images in `C:\cvs_videos\frames\<source_id>\` and manually verified ground-truth labels in `C:\cvs_videos\labels_corrected\<source_id>\obj_train_data\`.  
**Class Taxonomy**:
- Class `0`: `person_seated`
- Class `1`: `person_standing`

> [!NOTE] Small Test Split Notice
> The test set (`ednfumm_7dA`) consists of a single video source with **12 evaluated frames** (7 frames were excluded per `excluded_frames.txt` due to black frames or extreme motion blur). Total ground-truth test boxes: **40 persons** (all `person_standing`).

### 6.1 Data Audit Across Video Sources

| Source Video ID | Split Role | Frames Found | Frames Skipped | Frames Used | Missing Labels | GT Boxes (Class 0: Seated) | GT Boxes (Class 1: Standing) | Total Ground-Truth Boxes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`DIaw-uO0Iyg`** | **TRAIN** | 66 | 0 | **66** | 0 | 369 | 80 | **449** |
| **`pnw6guavHwE`** | **VAL** | 18 | 0 | **18** | 0 | 84 | 31 | **115** |
| **`ednfumm_7dA`** | **TEST** | 19 | 7 (`excluded_frames.txt`) | **12** | 0 | 0 | 40 | **40** |
| **Total** | — | **103** | **7** | **96** | **0** | **453** | **151** | **604** |

*All 96 used frames possess 100% verified matching `.txt` label files in normalized YOLO format.*

---

### 6.2 Pretrained YOLOv8n Zero-Shot Baseline (Person Class Only, No Training)
Both ground-truth classes (`person_seated` and `person_standing`) were treated as a single unified `person` class to benchmark off-the-shelf COCO `yolov8n.pt` performance (`conf=0.25`, `iou=0.5`).

#### Aggregate Detection Metrics:
| Metric | Test Set (`ednfumm_7dA`, 12 frames) | Validation Set (`pnw6guavHwE`, 18 frames) |
| :--- | :---: | :---: |
| **Total Ground-Truth Boxes** | 40 | 115 |
| **Total Predicted Boxes** | 47 | 36 |
| **True Positives (IoU $\ge$ 0.5)** | 16 | 13 |
| **False Positives** | 31 | 23 |
| **False Negatives** | 24 | 102 |
| **Precision @ IoU 0.5** | **34.04%** (0.3404) | **36.11%** (0.3611) |
| **Recall @ IoU 0.5** | **40.00%** (0.4000) | **11.30%** (0.1130) |
| **F1-Score @ IoU 0.5** | **0.3678** | **0.1722** |
| **Mean Absolute Counting Error (MAE)** | **1.08 persons / frame** | **4.39 persons / frame** |

---

### 6.3 Per-Frame Counting Comparison Tables

#### Test Source: `ednfumm_7dA` (12 Frames)
| Frame Filename | Ground-Truth Count (My Count) | Pretrained YOLOv8n Count | Absolute Counting Error |
| :--- | :---: | :---: | :---: |
| `A_standing_crowd_01_0003.jpg` | 3 | 3 | 0 |
| `A_standing_crowd_01_0004.jpg` | 3 | 4 | 1 |
| `A_standing_crowd_01_0005.jpg` | 3 | 4 | 1 |
| `A_standing_crowd_01_0006.jpg` | 2 | 4 | 2 |
| `A_standing_crowd_01_0007.jpg` | 5 | 5 | 0 |
| `A_standing_crowd_01_0008.jpg` | 4 | 5 | 1 |
| `A_standing_crowd_01_0011.jpg` | 3 | 1 | 2 |
| `A_standing_crowd_01_0012.jpg` | 5 | 4 | 1 |
| `A_standing_crowd_01_0013.jpg` | 3 | 5 | 2 |
| `A_standing_crowd_01_0014.jpg` | 4 | 5 | 1 |
| `A_standing_crowd_01_0016.jpg` | 2 | 4 | 2 |
| `A_standing_crowd_01_0018.jpg` | 3 | 3 | 0 |
| **Average Counting MAE** | — | — | **1.08 persons / frame** |

#### Validation Source: `pnw6guavHwE` (18 Frames)
| Frame Filename | Ground-Truth Count (My Count) | Pretrained YOLOv8n Count | Absolute Counting Error |
| :--- | :---: | :---: | :---: |
| `A_seated_with_aisle_movement_01_0001.jpg` | 13 | 2 | 11 |
| `A_seated_with_aisle_movement_01_0002.jpg` | 9 | 2 | 7 |
| `A_seated_with_aisle_movement_01_0003.jpg` | 7 | 1 | 6 |
| `A_seated_with_aisle_movement_01_0004.jpg` | 6 | 2 | 4 |
| `A_seated_with_aisle_movement_01_0005.jpg` | 6 | 2 | 4 |
| `A_seated_with_aisle_movement_01_0006.jpg` | 7 | 2 | 5 |
| `A_seated_with_aisle_movement_01_0007.jpg` | 6 | 1 | 5 |
| `A_seated_with_aisle_movement_01_0008.jpg` | 6 | 2 | 4 |
| `A_seated_with_aisle_movement_01_0009.jpg` | 6 | 3 | 3 |
| `A_seated_with_aisle_movement_01_0010.jpg` | 6 | 2 | 4 |
| `A_seated_with_aisle_movement_01_0011.jpg` | 6 | 1 | 5 |
| `A_seated_with_aisle_movement_01_0012.jpg` | 5 | 3 | 2 |
| `A_seated_with_aisle_movement_01_0013.jpg` | 5 | 2 | 3 |
| `A_seated_with_aisle_movement_01_0014.jpg` | 5 | 2 | 3 |
| `A_seated_with_aisle_movement_01_0015.jpg` | 5 | 1 | 4 |
| `A_seated_with_aisle_movement_01_0016.jpg` | 5 | 2 | 3 |
| `A_seated_with_aisle_movement_01_0017.jpg` | 6 | 4 | 2 |
| `A_seated_with_aisle_movement_01_0018.jpg` | 6 | 2 | 4 |
| **Average Counting MAE** | — | — | **4.39 persons / frame** |

---

### 6.4 Part A: Comprehensive Diagnostics Grid (Zero Training)

To isolate why off-the-shelf detectors fail in commercial transit environments, a multi-threshold grid search (IoU $\in \{0.3, 0.5\}$; Conf $\in \{0.10, 0.25, 0.40\}$) was executed across `yolov8n.pt`, `yolov8s.pt`, `yolov8m.pt` (COCO `person` class only), and the existing `bus_passenger_yolo.pt` checkpoint (evaluated strictly on the unseen test source `ednfumm_7dA`).

#### 1. Baseline `yolov8n.pt` Grid
- **Test Source (`ednfumm_7dA`, 12 frames, 40 GT standing persons)**:
  - Conf 0.10, IoU 0.3: P = 39.08%, R = 85.00%, F1 = 0.5354, MAE = 3.92 persons/frame
  - Conf 0.10, IoU 0.5: P = 21.84%, R = 47.50%, F1 = 0.2992, MAE = 3.92 persons/frame
  - Conf 0.25, IoU 0.3: P = 65.96%, R = 77.50%, F1 = 0.7126, MAE = 1.08 persons/frame
  - Conf 0.25, IoU 0.5: P = 34.04%, R = 40.00%, F1 = 0.3678, MAE = 1.08 persons/frame
  - Conf 0.40, IoU 0.3: P = 80.65%, R = 62.50%, F1 = 0.7042, MAE = 0.92 persons/frame
  - Conf 0.40, IoU 0.5: P = 41.94%, R = 32.50%, F1 = 0.3662, MAE = 0.92 persons/frame
- **Validation Source (`pnw6guavHwE`, 18 frames, 115 GT persons: 84 seated, 31 standing)**:
  - Conf 0.10, IoU 0.3: P = 64.52%, R = 34.78%, F1 = 0.4520, MAE = 2.94 persons/frame
  - Conf 0.10, IoU 0.5: P = 33.87%, R = 18.26%, F1 = 0.2373, MAE = 2.94 persons/frame
  - Conf 0.25, IoU 0.3: P = 72.22%, R = 22.61%, F1 = 0.3444, MAE = 4.39 persons/frame
  - Conf 0.25, IoU 0.5: P = 36.11%, R = 11.30%, F1 = 0.1722, MAE = 4.39 persons/frame
  - Conf 0.40, IoU 0.3: P = 72.73%, R = 20.87%, F1 = 0.3243, MAE = 4.56 persons/frame
  - Conf 0.40, IoU 0.5: P = 36.36%, R = 10.43%, F1 = 0.1622, MAE = 4.56 persons/frame

#### 2. Zero-Shot Detectors Comparison at Conf = 0.25 (YOLOv8 vs MediaPipe EfficientDet-Lite0)

All models evaluated with the same custom script (single class "person", `conf = 0.25`, IoU $\in \{0.3, 0.5\}$). MediaPipe inference completed in **14.09 seconds** on CPU for all 30 frames.

**Validation Split (`pnw6guavHwE`, 18 frames, 115 Ground-Truth Persons)**:
| Model Architecture | IoU | GT | Pred | TP | FP | FN | Precision | Recall | F1-Score | Counting MAE | Signed Error |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **YOLOv8 Nano (`yolov8n.pt`)** | 0.5 | 115 | 36 | 13 | 23 | 102 | 36.11% | 11.30% | 0.1722 | 4.39 | -4.39 |
| **YOLOv8 Nano (`yolov8n.pt`)** | 0.3 | 115 | 36 | 26 | 10 | 89 | 72.22% | 22.61% | 0.3444 | 4.39 | -4.39 |
| **YOLOv8 Small (`yolov8s.pt`)** | 0.5 | 115 | 40 | 19 | 21 | 96 | 47.50% | 16.52% | 0.2452 | 4.17 | -4.17 |
| **YOLOv8 Small (`yolov8s.pt`)** | 0.3 | 115 | 40 | 34 | 6 | 81 | 85.00% | 29.57% | 0.4387 | 4.17 | -4.17 |
| **YOLOv8 Medium (`yolov8m.pt`)** | 0.5 | 115 | 61 | 24 | 37 | 91 | 39.34% | 20.87% | 0.2727 | 3.00 | -3.00 |
| **YOLOv8 Medium (`yolov8m.pt`)** | 0.3 | 115 | 61 | 47 | 14 | 68 | 77.05% | 40.87% | 0.5341 | 3.00 | -3.00 |
| **MediaPipe EfficientDet-Lite0** | 0.5 | 115 | 37 | 17 | 20 | 98 | 45.95% | 14.78% | 0.2237 | 4.33 | -4.33 |
| **MediaPipe EfficientDet-Lite0** | 0.3 | 115 | 37 | 28 | 9 | 87 | 75.68% | 24.35% | 0.3684 | 4.33 | -4.33 |

**Held-Out Test Split (`ednfumm_7dA`, 12 frames, 40 Ground-Truth Persons)**:
| Model Architecture | IoU | GT | Pred | TP | FP | FN | Precision | Recall | F1-Score | Counting MAE | Signed Error |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **YOLOv8 Nano (`yolov8n.pt`)** | 0.5 | 40 | 47 | 16 | 31 | 24 | 34.04% | 40.00% | 0.3678 | **1.08** | **+0.58** |
| **YOLOv8 Nano (`yolov8n.pt`)** | 0.3 | 40 | 47 | 31 | 16 | 9 | 65.96% | 77.50% | 0.7126 | **1.08** | **+0.58** |
| **YOLOv8 Small (`yolov8s.pt`)** | 0.5 | 40 | 55 | 17 | 38 | 23 | 30.91% | 42.50% | 0.3579 | 1.75 | +1.25 |
| **YOLOv8 Small (`yolov8s.pt`)** | 0.3 | 40 | 55 | 29 | 26 | 11 | 52.73% | 72.50% | 0.6105 | 1.75 | +1.25 |
| **YOLOv8 Medium (`yolov8m.pt`)** | 0.5 | 40 | 54 | 13 | 41 | 27 | 24.07% | 32.50% | 0.2766 | 1.17 | +1.17 |
| **YOLOv8 Medium (`yolov8m.pt`)** | 0.3 | 40 | 54 | 32 | 22 | 8 | 59.26% | 80.00% | 0.6809 | 1.17 | +1.17 |
| **MediaPipe EfficientDet-Lite0** | 0.5 | 40 | 68 | 10 | 58 | 30 | 14.71% | 25.00% | 0.1852 | 2.33 | +2.33 |
| **MediaPipe EfficientDet-Lite0** | 0.3 | 40 | 68 | 29 | 39 | 11 | 42.65% | 72.50% | 0.5370 | 2.33 | +2.33 |

#### 3. Pre-existing `bus_passenger_yolo.pt` on Test Source Only (`ednfumm_7dA`, 12 frames)
- Conf 0.10, IoU 0.3: P = 22.98%, R = 92.50%, F1 = 0.3682, MAE = 10.08
- Conf 0.10, IoU 0.5: P = 15.53%, R = 62.50%, F1 = 0.2488, MAE = 10.08
- Conf 0.25, IoU 0.3: P = 32.35%, R = 82.50%, F1 = 0.4648, MAE = 5.17
- Conf 0.25, IoU 0.5: P = 21.57%, R = 55.00%, F1 = 0.3099, MAE = 5.17
- Conf 0.40, IoU 0.3: P = 45.59%, R = 77.50%, F1 = 0.5741, MAE = 2.50
- Conf 0.40, IoU 0.5: P = 29.41%, R = 50.00%, F1 = 0.3704, MAE = 2.50

#### 4. Ground-Truth vs Model Prediction Overlays
18 verification overlay images (Ground Truth = Green, Model Predictions = Red) were generated in `C:\cvs_videos\overlays\`:
- **Train (`DIaw-uO0Iyg`)**: Frames `0001`, `0011`, `0021`, `0031`, `0013`, `0028`
- **Val (`pnw6guavHwE`)**: Frames `0001`, `0004`, `0007`, `0010`, `0013`, `0017`
- **Test (`ednfumm_7dA`)**: Frames `0003`, `0005`, `0007`, `0011`, `0013`, `0018`

---

### 6.5 Part B: 2-Class YOLOv8n Fine-Tuning Execution & Results (3 Seeds)

#### Training Setup
- **Source Split Partitioning**:
  - **Train**: Source video `DIaw-uO0Iyg` only (66 frames, 449 boxes: 369 seated, 80 standing).
  - **Val**: Source video `pnw6guavHwE` only (18 frames, 115 boxes: 84 seated, 31 standing).
  - **Test**: Source video `ednfumm_7dA` completely held out (12 frames, 40 boxes: 40 standing).
- **Hyperparameters**: `imgsz = 640`, `epochs = 40`, `patience = 10`, `batch = 8`, `mosaic = 1.0`, `mixup = 0.0`, `device = cpu`.
- **Target Classes**: `0: person_seated`, `1: person_standing`.
- **Random Seeds Tested**: `42`, `123`, `999`.

#### Validation Benchmark Across 3 Seeds (`pnw6guavHwE`, 18 frames)
| Seed | Overall Precision | Overall Recall | Overall mAP@50 | Seated mAP@50 | Standing mAP@50 | Val Counting MAE | Signed Mean Error |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **42** | 62.27% | 12.90% | 11.47% | 5.99% | 16.95% | 4.89 | +4.22 |
| **123** | 16.00% | 11.64% | 5.40% | 3.25% | 7.54% | 18.83 | +18.83 |
| **999** | 11.30% | 45.53% | 11.96% | 8.60% | 15.32% | 5.61 | +5.06 |
| **Mean $\pm$ Std** | **29.86% $\pm$ 23.00%** | **23.36% $\pm$ 15.68%** | **9.61% $\pm$ 2.98%** | **5.94% $\pm$ 2.18%** | **13.27% $\pm$ 4.10%** | **9.78 $\pm$ 6.41** | **+9.37 $\pm$ 6.70** |

- **Best Checkpoint Selection**: Seed 999 achieved the highest validation mAP@50 (**11.96%**, with seated mAP 8.60% and standing mAP 15.32%) and was selected as the final checkpoint (`C:\cvs_videos\runs_finetune\yolov8n_seed999\weights\best.pt`).

---

### 6.6 Final Test Split Evaluation (Held-Out `ednfumm_7dA`, 12 Frames)

The best checkpoint (Seed 999) was evaluated on the held-out test source `ednfumm_7dA` once, treating both classes as a single unified class **"person"**:

#### Detection & Counting Metrics
- **Precision @ IoU 0.5**: **14.71%** (10 TP / 68 Pred)
- **Recall @ IoU 0.5**: **25.00%** (10 TP / 40 GT, F1: 0.1852)
- **Precision @ IoU 0.3**: **30.88%** (21 TP / 68 Pred)
- **Recall @ IoU 0.3**: **52.50%** (21 TP / 40 GT, F1: 0.3889)
- **Mean Absolute Counting Error (MAE)**: **3.00 persons / frame**
- **Signed Mean Counting Error**: **+2.33 persons / frame** (tendency to overpredict close-up crowd limbs)

#### Per-Frame Counting Table (`ednfumm_7dA`)
| Frame Filename | Ground-Truth Count (My Count) | Model Predicted Count | Absolute Counting Error | Signed Error |
| :--- | :---: | :---: | :---: | :---: |
| `A_standing_crowd_01_0003.jpg` | 3 | 8 | 5 | +5 |
| `A_standing_crowd_01_0004.jpg` | 3 | 4 | 1 | +1 |
| `A_standing_crowd_01_0005.jpg` | 3 | 4 | 1 | +1 |
| `A_standing_crowd_01_0006.jpg` | 2 | 3 | 1 | +1 |
| `A_standing_crowd_01_0007.jpg` | 5 | 9 | 4 | +4 |
| `A_standing_crowd_01_0008.jpg` | 4 | 13 | 9 | +9 |
| `A_standing_crowd_01_0011.jpg` | 3 | 1 | 2 | -2 |
| `A_standing_crowd_01_0012.jpg` | 5 | 8 | 3 | +3 |
| `A_standing_crowd_01_0013.jpg` | 3 | 6 | 3 | +3 |
| `A_standing_crowd_01_0014.jpg` | 4 | 2 | 2 | -2 |
| `A_standing_crowd_01_0016.jpg` | 2 | 4 | 2 | +2 |
| `A_standing_crowd_01_0018.jpg` | 3 | 6 | 3 | +3 |
| **Average Benchmark** | **3.33 GT / frame** | **5.67 Pred / frame** | **MAE: 3.00** | **Signed: +2.33** |

---

### 6.7 Dataset Limitation & Generalization Note
> [!WARNING]
> **Indicative Evaluation Constraint**:
> The training partition contains strictly 66 frames from a single transit bus (`DIaw-uO0Iyg`), the validation partition contains 18 frames from a single video (`pnw6guavHwE`), and the test partition comprises 12 frames from an entirely distinct scene (`ednfumm_7dA`, close-up camera angle, standing passengers only). Because each split originates from exactly one distinct camera angle and lighting environment, these evaluation numbers represent indicative out-of-distribution transfer metrics rather than asymptotic convergence on a large-scale corpus.

---

### 6.8 Summary of Passenger Model Findings
Fine-tuning YOLOv8n on 66 frames of one bus did not improve over zero-shot detection on the held-out test source (counting error 3.00 vs 1.08 people/frame) and was unstable across seeds.

---

### 6.9 Diagnostic Run: YOLOv8n with Backbone Freezing (`freeze=10`)
- **Evaluation Date**: November 15, 2026
- **Parameters**: `freeze = 10` (backbone frozen), `lr0 = 0.001`, `epochs = 30`, `mosaic = 1.0`, `seed = 42`.
- **Training Duration**: 4.44 minutes (early stopped at epoch 11 by patience=10).
- **Validation Evaluation (`pnw6guavHwE`, 18 frames, conf = 0.25, custom script)**:
  - `IoU = 0.5`: P = 23.60%, R = 33.04%, F1 = 0.2754, Counting MAE = 3.56, Signed Error = +2.56
  - `IoU = 0.3`: P = 36.02%, R = 50.43%, F1 = 0.4203, Counting MAE = 3.56, Signed Error = +2.56
- **Adoption Gate Check**:
  - Criterion 1: Val Counting MAE < 3.00 (Zero-shot yolov8m baseline = 3.00) $\rightarrow$ **FAILED** (val error 3.56 vs 3.00 required).
  - Criterion 2: Recall @ IoU 0.3 > 40.9% (Zero-shot yolov8m baseline = 40.87%) $\rightarrow$ **PASSED** (50.43% > 40.9%).
- **Decision**: not adopted, test not run.

---

---

## 7. Unified Driver Safety Scoring Formula

### Mathematical Definition (Single Source of Truth)
Driver safety scores across all dashboard interfaces (Fleet Overview, Driver Profiles, and Vehicle Telematics) are computed strictly and deterministically from recorded safety events:

```
Driver Score = max(0, 100 - (10 * CRITICAL_events) - (3 * ADVISORY_events))
```

- **Base Score**: 100 points
- **CRITICAL Event Deduction**: -10 points per infraction (Drowsiness, Phone Use, Emergency SOS Alert)
- **ADVISORY Event Deduction**: -3 points per infraction (Overspeed on curve, Corridor Overspeed, Distraction, Yawning, Harsh braking, Harsh cornering, Overcrowding)
- **Floor**: Clamped at a minimum of 0 points.

### Performance Grade Classification
- **Grade A**: $\text{Score} \ge 90$ (Good — Green `#1F4D3A` / `var(--cvs-status-green)`)
- **Grade B**: $75 \le \text{Score} < 90$ (Fair — Amber `#F39C12` / `var(--cvs-status-amber)`)
- **Grade C**: $60 \le \text{Score} < 75$ (Needs Improvement — Red `#DC2626` / `var(--cvs-status-red)`)
- **Grade D**: $\text{Score} < 60$ (Poor / High Risk — Red `#DC2626` / `var(--cvs-status-red)`)

### Fleet Average Safety Score
The fleet-wide safety average displayed in the Fleet Overview KPI is defined as the arithmetic mean of all active driver safety scores:
$$\text{Fleet Average Score} = \frac{1}{N_{\text{drivers}}} \sum_{i=1}^{N_{\text{drivers}}} \text{Score}_i$$


