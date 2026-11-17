# Commercial Vehicle Active Safety — AI Model Training & Telematics Datasets

This document provides complete documentation of the **Active Safety Vision, Passenger Occupancy, and Vehicle Telematics/IMU Datasets** used for training, fine-tuning, and evaluating the in-cabin edge detection models, passenger counting models, and vehicle dynamics arbitration logic in this system.

---

## 1. Safety Vision Taxonomy & Ground-Truth Classes

All driver monitoring models and datasets follow the unified 4-class taxonomy required by the active safety patent (INPA-1325):

| Class ID | Class Name | Description | Key Metric / Trigger Threshold |
| :---: | :--- | :--- | :--- |
| **`0`** | **`driver_face`** | Driver face centered, attentive gaze forward on windshield. | Normal / Attentive baseline. |
| **`1`** | **`cell_phone`** | Mobile phone detected in driver hand or near ear. | Detected for $\ge 2.0\text{ s}$ $\rightarrow$ `PHONE_USE` alert. |
| **`2`** | **`yawning`** | Mouth opened wide with facial fatigue expression. | $\text{MAR} = \frac{\|p_2 - p_8\| + \|p_3 - p_7\| + \|p_4 - p_6\|}{2 \cdot \|p_1 - p_5\|} > 0.60$ for $\ge 1.8\text{ s}$ $\rightarrow$ `DROWSINESS` advisory. |
| **`3`** | **`closed_eyes`** | Prolonged eyelid closure / micro-sleep. | $\text{EAR} = \frac{\|p_2 - p_6\| + \|p_3 - p_5\|}{2 \cdot \|p_1 - p_4\|} < 0.21$ for $\ge 1.8\text{ s}$ $\rightarrow$ `DROWSINESS` critical. |

---

## 2. Directory Structure & Splits

The vision dataset directory is partitioned according to standard ML practices (70% Train, 15% Validation, 15% Test) with strictly partitioned video sources to prevent cross-frame data leakage:

```
backend/ml_training/dataset/
├── dataset.yaml                <-- Official YOLOv8 / PyTorch dataset specification
├── raw_frames/                 <-- All extracted .jpg images from bus camera footage
├── labels/                     <-- Normalized YOLO format bounding box text files (.txt)
├── annotations_xml/            <-- Pascal VOC XML annotations for CVAT / LabelImg compatibility
├── train/
│   ├── images/                 <-- 70% Training images
│   └── labels/                 <-- 70% Training labels
├── val/
│   ├── images/                 <-- 15% Validation images (for checkpoint selection)
│   └── labels/                 <-- 15% Validation labels
└── test/
    ├── images/                 <-- 15% Unseen test images (for final mAP & latency benchmarking)
    └── labels/                 <-- 15% Test labels
```

### Label Formats Supported

1. **YOLO Normalized Format (`.txt`)**:
   ```
   <class_id> <x_center> <y_center> <width> <height>
   0 0.501234 0.402315 0.250000 0.437500
   1 0.625000 0.385000 0.085000 0.180000
   ```
   All coordinates are normalized to $[0.0, 1.0]$.

2. **Pascal VOC Format (`.xml`)**:
   Contains `<annotation>`, `<size>`, and `<bndbox>` (`xmin, ymin, xmax, ymax`) elements.

---

## 3. Benchmark Public Vision Datasets Integrated

The system includes pre-configured mappings for benchmark vision datasets:

### A. State Farm Distracted Driver Detection (Kaggle)
* **Dataset Size:** 102,159 labeled cabin images.
* **Relevant Classes:**
  * `c1`: Driving & texting right $\rightarrow$ Mapped to `Class 1: cell_phone`
  * `c2`: Talking on phone right $\rightarrow$ Mapped to `Class 1: cell_phone`
  * `c3`: Driving & texting left $\rightarrow$ Mapped to `Class 1: cell_phone`
  * `c4`: Talking on phone left $\rightarrow$ Mapped to `Class 1: cell_phone`
  * `c0`: Safe driving $\rightarrow$ Mapped to `Class 0: driver_face`

### B. YawDD: Yawning Detection Dataset (Univ. of Ottawa)
* **Dataset Size:** 322 video clips under natural vehicle illumination.
* **Relevant Classes:**
  * `normal` $\rightarrow$ Mapped to `Class 0: driver_face`
  * `talking` $\rightarrow$ Mapped to `Class 0: driver_face`
  * `yawning` $\rightarrow$ Mapped to `Class 2: yawning`

### C. NTHU-DDD: National Tsing Hua University Driver Drowsiness
* **Dataset Size:** 36 subjects across 5 cabin scenarios (day, night, glasses, sunglasses, bare-face).
* **Relevant Classes:**
  * `slow_blinking` / `sleeping` $\rightarrow$ Mapped to `Class 3: closed_eyes`
  * `yawning` $\rightarrow$ Mapped to `Class 2: yawning`
  * `normal` $\rightarrow$ Mapped to `Class 0: driver_face`

### D. Kaggle Driver Drowsiness Dataset (4-Class)
* **Slug:** `drowsiness-dataset` / Drowsiness Multi-Class Benchmark
* **Dataset Size:** 2,900 images across 4 classes: `Closed`, `Open`, `yawn`, `no_yawn`
* **Splits:** 70% Train (2,030 images), 15% Validation (435 images), 15% Test (435 images)
* **Evaluated Model:** MobileNetV3-Small classifier achieving 96.09% test accuracy (Macro F1: 0.9610).

---

## 4. Real-World Commercial Vehicle Video Dataset (`C:\cvs_videos`)

A dedicated pipeline manages external commercial bus camera footage cataloged in `C:\cvs_videos\video_catalog.csv` and `C:\cvs_videos\clips_catalog.csv`.

### 4.1 Group A: Bus Passenger Density & Crowd Counting

Group A captures the interior saloon of transit and commercial buses to model passenger boarding, seating, standing density, and overcrowding detection.

| Source ID | Video Context | Sampling Rate | Clip Names | Extracted Frames | Pseudo-Labeled Boxes | Split |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: |
| **`DIaw-uO0Iyg`** | Heavy passenger crowd inside transit bus (Delhi, India); top & bottom overlay bars cropped. | 1 frame / 3 s | `A_standing_mixed_01`<br>`A_seated_full_01` | **66** | **768** (avg 11.6 / frame) | **Train** |
| **`pnw6guavHwE`** | City bus saloon interior; seated passengers with aisle traversal; full frame. | 1 frame / 1 s | `A_seated_with_aisle_movement_01` | **18** | **36** (avg 2.0 / frame) | **Val** |
| **`ednfumm_7dA`** | Dense standing crowd inside DTC bus; NDTV banner cropped (`crop=608:778:0:302`). | 1 frame / 2 s | `A_standing_crowd_01` | **19** | **62** (avg 3.3 / frame) | **Test** |
| **Total** | — | — | **4 clips** | **103 frames** | **866 boxes** | **100% video-wise** |

#### Labeling & Annotation Method:
1. **Pretrained Base Detection**: Extracted `.jpg` frames were passed through a pretrained `yolov8n.pt` (COCO checkpoint) targeting class `0` (`person`).
2. **Export Format**: Standard YOLO normalized bounding box format (`<class_id> <x_center> <y_center> <width> <height>`) saved into corresponding `.txt` files alongside a `data.yaml` and `classes.txt` (`person`).
3. **Manual Curation Workflow**: A single consolidated class `"person"` is maintained at this pseudo-labeling stage so annotators can import the frames and bounding boxes directly into Roboflow or CVAT to visually verify boundaries and manually tag sub-classes (`person_seated` vs `person_standing`).
4. **Data Leakage Prevention**: Frames from each source video are assigned exclusively to a single split (DIaw-uO0Iyg $\rightarrow$ Train, pnw6guavHwE $\rightarrow$ Val, ednfumm_7dA $\rightarrow$ Test), guaranteeing zero frame correlation between training and evaluation splits.

---

### 4.2 Groups B & D: Bus Road Maneuvers & Driving Dynamics

Groups B and D capture exterior forward-facing windshield perspectives of commercial bus trips under normal and challenging driving conditions.

* **Total Clips**: 40 trimmed clips logged in `C:\cvs_videos\clips_catalog.csv` with 3-second temporal padding on both boundaries.
  * **Group D (Normal Driving — 30 clips)**: Smooth highway cruising, calm city transit, clear lane following, retarder braking, and wet/rough road navigation from source videos `tCiagIUDsiI`, `WC2FUEmKEu8`, `wgMxv-Y1mRo`, `LhvWPprHbLc`, `iVZGZ7tC5c4`.
  * **Group B (Harsh Driving Candidates — 7 clips)**: Candidate aggressive overtakes, fast curves, and sudden maneuvers tagged with `?` in catalog notes for supervisor verification.
  * **Group A (Passenger Saloon — 3 unique segments / 4 clips)**: Density and overcrowding footage.
* **Merged Overlapping Segments**:
  * `D_narrow_road_fast_01`: Formed by merging segments `02:47 - 03:17` and `03:13 - 03:43` from `LhvWPprHbLc` into a single continuous 56-second clip (`02:47 - 03:43`).
  * `D_winding_curves_01`: Formed by merging segments `05:47 - 06:17` and `06:13 - 06:43` from `LhvWPprHbLc` into a single continuous 56-second clip (`05:47 - 06:43`).

---

## 5. Kaggle Telematics, Accelerometer & Gyroscope Driving Behavior Datasets

To support Stage 3 & Stage 4 edge violation arbitration (corroborating GPS curve speed against IMU forward deceleration $a_x$ and lateral centripetal acceleration $a_y = v \cdot \omega_z$), the following public Kaggle accelerometer and gyroscope datasets were surveyed and analyzed using the Kaggle API:

### 5.1 Telematics Datasets Comparison Matrix

| # | Dataset Name & Kaggle Slug | Modality & Hardware | Size | Target Classes / Events | License | Subject / Trip ID Support |
| :-: | :--- | :--- | :-: | :--- | :-: | :-: |
| **1** | **`dinupadevinda/byd-atto-bmi160-imu-driving-events`**<br>BYD Atto BMI160 IMU Driving Events | Bosch BMI160 6-DOF IMU on Raspberry Pi 4B (BYD Atto EV) | 3.55 MB | • Harsh braking<br>• Lane change (+1 left, -1 right, 0 background) | CC BY 4.0 | **Yes** (Timestamped run files + session metadata) |
| **2** | **`saboorahmad47/harsh-driving-dataset`**<br>Harsh Driving Dataset (HDDS) | InvenSense MPU9250 (Acc, Gyro, Mag) on Arduino Uno | 1.26 MB | • Sudden acceleration<br>• Sudden braking<br>• Sudden turning<br>• Aggressive lane change<br>• Safe driving baseline (0 vs 1) | Custom / Open Academic | **Yes** (Trip runs isolated into discrete speed-stamped CSV files) |
| **3** | **`shashwatwork/driving-behavior-dataset`**<br>Driving Behavior Dataset (Mendeley V2) | InvenSense MPU6050 (Acc, Gyro) at 2 Hz on Raspberry Pi 3B | 6.63 MB | • Class 1: Sudden Acceleration<br>• Class 2: Sudden Right Turn<br>• Class 3: Sudden Left Turn<br>• Class 4: Sudden Break | CC BY 4.0 | **Yes** (3 distinct drivers aged 27, 28, 37 across 3 car models) |
| **4** | **`outofskills/driving-behavior`**<br>Driving Behavior | Samsung Galaxy S21 Smartphone IMU (Acc & Gyro) at 2 Hz | 0.19 MB | • `SLOW` (2,604 rows)<br>• `NORMAL` (2,197 rows)<br>• `AGGRESSIVE` (1,927 rows) | CC BY 4.0 | **No** (Direct `train_motion_data.csv` and `test_motion_data.csv` splits) |
| **5** | **`datasetengineer/driver-behavior-and-route-anomaly-dataset-dbra24`**<br>Driver Behavior & Route Anomaly (DBRA24) | Multi-modal Telematics + GPS + OBD + IMU (120,000 records) | 15.54 MB | • Harsh braking (`anomalous_event`)<br>• Sharp turning (`steering_angle`)<br>• Lane deviation (`lane_deviation`)<br>• Route anomaly | CC0: Public Domain | **Yes** (`driver_id`, `vehicle_id`, and `trip_id` columns) |
| **6** | **`yotamkatz/car-driver-behavior-4-drivers-1-route-1-car`**<br>Car Driver Behavior: 4 Drivers, 1 Route | Phone IMU (7–11 Hz) + Bluetooth OBD-II + GPS | 3.22 MB | • Driver behavioral fingerprinting<br>• Cornering & jerk dynamics<br>• Harsh braking rates | CC BY-NC-SA 4.0 | **Yes** (4 distinct drivers `Y, R, E, G` on identical route) |
| **7** | **`drabdulbari/smartphone-imu-road-accident-detection-dataset`**<br>Smartphone IMU Road Accident Detection | Smartphone IMU (Acc, Gyro) + GPS speed (8,000 records) | 0.71 MB | • `Crash_Label: 0` (Normal driving)<br>• `Crash_Label: 1` (Severe impact / crash deceleration) | CC0: Public Domain | **No** (Flat sequential time series) |

---

### 5.2 Detailed Candidate Profiles

#### 1. BYD Atto BMI160 IMU Driving Events (`dinupadevinda/byd-atto-bmi160-imu-driving-events`)
* **Source:** Final year research project "Vehicular Black Box: Vehicle Violation Detector" (Zenodo DOI: 10.5281/zenodo.20807506).
* **Hardware & Sensor Alignment:** Dedicated Bosch BMI160 6-axis IMU connected via I2C to Raspberry Pi 4B, mounted flat inside a commercial electric vehicle. Strict axis alignment: $+X$ forward, $+Y$ vehicle left, $+Z$ vertical gravity axis.
* **Columns:** `timestamp`, `acc_x`, `acc_y`, `acc_z`, `gyro_x`, `gyro_y`, `gyro_z`, `event_class`, `event_type`.
* **Classes:** Harsh braking events and lane change maneuvers (tagged with directionality $+1$ for left and $-1$ for right, and $0$ for steady driving).
* **Fit for Project:** Highly aligned with the system's AIS-140 edge blackbox requirements because sensor axes are physically aligned with the vehicle chassis.

#### 2. Harsh Driving Dataset - HDDS (`saboorahmad47/harsh-driving-dataset`)
* **Source:** Harsh Driving Detection System (GitHub: `Saboor47/HDDS`).
* **Hardware:** MPU9250 IMU on Arduino Uno recorded in a vehicle operating on a 4-lane paved road.
* **Columns:** Time-indexed accelerometer, gyroscope, and magnetometer readings partitioned by event type and entry speed (20 km/h, 40 km/h, 60 km/h).
* **Classes:** 4 distinct hazardous behaviors (sudden acceleration, sudden braking, sharp turning, aggressive lane changes) alongside steady-state control runs. Binary classification `0` (safe) vs `1` (harsh).
* **Fit for Project:** Ideal for calibrating IMU threshold debouncing in Stage 3 arbitration logic because experiments are segregated by known vehicle velocity.

#### 3. Driving Behavior Dataset (`shashwatwork/driving-behavior-dataset`)
* **Source:** Mendeley Data V2 (Asim Yuksel & Serafettin Atmaca, doi: 10.17632/jj3tw8kj6h.2).
* **Hardware:** MPU6050 IMU on Raspberry Pi 3 Model B sampled at 2 Hz across 3 distinct vehicle models (Ford Fiesta 1.4, Ford Fiesta 1.25, Hyundai i20).
* **Columns:** `AccX, AccY, AccZ, GyroX, GyroY, GyroZ, Class, Timestamp` alongside pre-computed 14-second sliding window statistical feature tables (`features_14.csv`).
* **Classes:**
  1. `Class 1: Sudden Acceleration`
  2. `Class 2: Sudden Right Turn`
  3. `Class 3: Sudden Left Turn`
  4. `Class 4: Sudden Break`
* **Fit for Project:** Provides multi-driver, multi-vehicle generalizability with explicit cornering directionality (right turn vs left turn).

#### 4. Smartphone Driving Behavior (`outofskills/driving-behavior`)
* **Source:** University research on deep learning-based aggressive driving detection (Paul-Stefan Popescu & Ion Cojocaru, RoCHI 2022).
* **Hardware:** Samsung Galaxy S21 Android application recording linear acceleration ($m/s^2$, gravity removed) and angular rate ($^\circ/s$) at 2 Hz.
* **Sample Sizes:** Total 6,728 rows (Train: 3,644 rows, Test: 3,084 rows).
  * Train: `NORMAL`: 1,200 | `AGGRESSIVE`: 1,113 | `SLOW`: 1,331
  * Test: `NORMAL`: 997 | `AGGRESSIVE`: 814 | `SLOW`: 1,273
* **Columns:** `AccX, AccY, AccZ, GyroX, GyroY, GyroZ, Class, Timestamp`.
* **Fit for Project:** Lightweight baseline for validating smartphone-terminal telematics when hardware AIS-140 sensors are in dead-reckoning fallback mode.

---

## 6. How to Add New Video Footage Collected from College Buses

When additional college bus video collection is completed:

### Step 1: Copy Video to Workspace
Place the recorded bus video file (e.g. `college_bus_trip_01.mp4`) into `backend/ml_training/raw_videos/`.

### Step 2: Extract Keyframes (1 FPS)
```bash
python backend/ml_training/extract_frames.py --video "backend/ml_training/raw_videos/college_bus_trip_01.mp4" --output-dir "backend/ml_training/dataset/raw_frames"
```

### Step 3: Create or Review Annotations
```bash
python backend/ml_training/create_annotations.py --generate-templates
```
Open CVAT (https://www.cvat.ai/) or LabelImg locally to review and fine-tune bounding box positions.

### Step 4: Split into Train / Val / Test (70 / 15 / 15)
```bash
python backend/ml_training/split_dataset.py
```

### Step 5: Run Model Training & Export
```bash
python backend/ml_training/train_edge_model.py --epochs 15 --batch-size 8
python backend/ml_training/export_tflite.py
```

---

## 7. Built-in Sample Test Video

For immediate verification without waiting for external hardware or uploads, a high-fidelity test video is generated directly inside:
`frontend/public/sample_bus_trip.mp4`

It contains a sequential 15-second scenario progression:
1. `00:00 - 00:03`: Normal attentive driving (Alert eyes $\text{EAR} = 0.32$, mouth nominal)
2. `00:03 - 00:06`: Drowsiness onset (Eyes slowly closing $\text{EAR} < 0.21$)
3. `00:06 - 00:09`: Mobile phone pickup (Hand raising phone to ear)
4. `00:09 - 00:12`: Fatigue yawning inside tunnel ($\text{MAR} > 0.60$)
5. `00:12 - 00:15`: Patnitop mountain curve approach ($v > v_{\text{safe}}$)
