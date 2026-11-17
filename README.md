# Safar Setu — Commercial Vehicle Safety System
### Mobile Edge PWA + Fleet Safety Backend

> **Safar Setu** is an AI-driven commercial vehicle safety prototype platform designed to assist **Bus Owners** (Secondary Users) in monitoring transit safety across commercial bus routes. It features on-device edge AI computer vision, deterministic IMU dead-reckoning, offline GIS Menger curvature safe-speed physics, cryptographic tamper-evident Blackbox ledger, and idempotent offline-first sync.

---

## 1. System Architecture & Patent Roles

The system is architected around the core patent actors and a deterministic 5-stage real-time edge-to-backend pipeline operating at sub-500ms latency:

* **Primary User (Driver)**: Operating the commercial vehicle terminal on the road, guided by real-time speed vs. safe-speed advisory and edge attentiveness audio/haptic cues.
* **Secondary User (Bus Owner)**: Monitoring fleet health, live cabin occupancy, driver vigilance, verified tamper-evident Blackbox timelines, and safety audit records from a unified single dashboard.
* **Tamper-Evident Blackbox**: An immutable cryptographic hash chain ledger (`SHA-256(prev_hash + canonical_json(payload))`) initialized from `GENESIS_0000000000000000`, guaranteeing audit non-repudiation.

```mermaid
flowchart LR
    A["Stage 1: SENSE\nGPS (1-5Hz), IMU (30-60Hz)\nFront & Cabin CCTV Cameras"] --> B["Stage 2: PERCEIVE\nMediaPipe & Edge Vision\nDriver Vigilance & Passenger Count\nIMU Dead-Reckoning"]
    B --> C["Stage 3: DECIDE\nOffline GIS Menger Radius\nSafe-Speed v_safe Physics\nArbitration State Machine"]
    C --> D["Stage 4: ACT & RECORD\nIn-Cabin Alerts\nTamper-Evident Blackbox Ledger\nVolatile Memory Frame Processing"]
    D --> E["Stage 5: SYNC & SHOW\nIdempotent Outbox Sync\nSafar Setu Bus Owner Dashboard\nUnified Fleet Store"]
```

---

## 2. Safar Setu Unified Dashboard (6 Core Pages)

In accordance with system design requirements, the interface is consolidated into **one unified dashboard** with **one user type (Bus Owner)**, a shared single source of truth (`fleetStore.js`), clean light styling (`#F5F7F4` background, white cards, `#1F4D3A` primary, `#2E7D5B` status green, `#D9962B` status amber, `#C0392B` status red), and exactly **6 sidebar pages**:

1. **Fleet Overview (Home)**
   - **4 Unified KPI Cards**: Total Buses (5), Active Now (5), Average Safety Score (93 / 100), Open Alerts (sourced synchronously from `fleetStore`).
   - **Left Table**: Real-time vehicle list (`Bus`, `Driver`, `Status` badge, `Last seen`, `Safety score`, `View live` action) with instant search filter.
   - **Right Interactive Map**: Free OpenStreetMap Leaflet corridor map centered on commercial transit corridors (NH-44 Patnitop / Chenani). Clicking any table row dynamically focuses the map marker.
   - **Action Buttons**: `+ Add bus` modal and `Export report` (CSV).

2. **Live Monitoring**
   - **Top Control Bar**: Select Bus, Primary User (Driver) badge, Video Source selector (`Webcam`, `Driver In-Cabin Video`, `Bus Saloon Passenger CCTV`, `Forward Road Camera`), and `Start / Stop` control.
   - **Dynamic Warning Strip**: Appears **strictly while an alert is active** (e.g. Phone Use, Drowsiness, Curve Overspeed).
   - **3 Equal Live Panels**:
     1. **DRIVER (CAM-01)**: Driver DMS video stream, face bounding box, status indicator (`Attentive`, `Drowsy`, `Distracted`, `Yawning`), live chips for Eyes (`Open`/`Closed`), Yawn count, Phone (`Clear`/`Active`), and 10s EAR/MAR history strip.
     2. **CABIN (CAM-03)**: Passenger count (e.g., `22 / 32`), visual occupancy progress bar, seated layout, and dynamic `Overcrowded` alert badge when exceeding certified capacity.
     3. **ROAD AHEAD (CAM-02)**: Forward windshield stream with road curve geometry overlay, `"Curve ahead: <type>, <distance> m"`, live speed vs safe speed comparison ($v_{\text{actual}}$ vs $v_{\text{safe}}$), and Road Risk badge (`Low`, `Medium`, `High`).
   - **Recent Safety Events**: Last 5 debounced events displayed in a clean timeline table below the camera panels.
   - **Collapsible Diagnostics**: Model diagnostics, face detected status, EAR/MAR values, backend in use (MediaPipe / ONNX), and frame FPS.

3. **Events**
   - **Multi-Criteria Filter Bar**: Instant filtering by Bus, Driver, Infraction Type, Severity (`CRITICAL`, `ADVISORY`), and Time Range.
   - **Infraction Log Table**: Timestamp, Bus ID (monospaced), Driver, Infraction Type, Status badge, GPS Corridor Location, and `Inspect` action.
   - **Evidence Slide-Over Drawer**: Displays demo footage evidence snapshot, debounced trigger duration, verified Blackbox hash, and event telemetry.
   - **Export**: `Export CSV` button for audit records.

4. **Blackbox**
   - **Vehicle & Trip Selector**: Choose any registered commercial bus and active/historical trip.
   - **Per-Bus Status Line**: Hardware link status (`Online`/`Offline`), pending outbox sync records count, and last sync timestamp.
   - **Plain Integrity Verifier**: Single-click `"Verify integrity"` button evaluating consecutive SHA-256 blocks from genesis with plain user-friendly status (*"All records verified — cryptographic chain is intact"* or *"Problem found at record N"*).
   - **Trip Audit Timeline**: Plain tabular audit ledger (Index, Time, Actual Speed, Safe Speed, Event, Sync status badge).
   - **Export Options**: `Export CSV` and `Export PDF` buttons for safety audit records.

5. **Drivers**
   - **Driver Fleet Roster**: Table listing Driver Name, License Number, Assigned Bus, Rolling Safety Score, Safety Grade badge (`Grade A`, `Grade B`, `Grade C`), and Events this month.
   - **Driver Performance Profile**: Clicking any driver displays their comprehensive profile:
     - 7-Shift Safety Score Trend line chart powered by Chart.js.
     - Infraction distribution by category (Drowsiness, Yawning, Distraction, Phone use, Harsh maneuvers).
     - "How this score is calculated" transparent calculation reference table.

6. **Settings & API**
   - **(a) Safety & Detection Thresholds**: Configurable parameters with defaults: Eyes-closed duration (1.8s), Yawn limit MAR (0.60), Overspeed warning margin (5 km/h), Harsh braking limit (0.45g), Harsh cornering limit (0.50g), Standard bus capacity (32 passengers).
   - **(b) Developer API Keys**: Manage gateway API keys for telematics hardware and external systems, with direct link to interactive Swagger documentation (`/docs`).
   - **(c) System Status**: Status badges for Edge AI models, camera feeds, GPS corridor lock, and Blackbox outbox synchronization.
   - **(d) Demo & Examiner Controls**: Test controls to simulate specific infractions (harsh braking, harsh cornering, overspeed, impact, SOS), test Blackbox tampering, and reset demo data.

---

## 3. Real vs Simulated vs Planned Capabilities

To maintain full transparency, the system strictly distinguishes between what is measured in real-time from camera/sensor streams, what is simulated/seeded in the prototype demonstration, and what is planned for physical edge deployment:

| Category | Capability / Feature | Status | Implementation Details & Real Benchmarks |
| :--- | :--- | :--- | :--- |
| **Real** | **Driver Eye State Classification** | Active | Evaluated live on video/webcam frames via MediaPipe FaceMesh EAR only. |
| **Real** | **Driver Yawn Detection** | Active | Evaluated live on 468 3D facial landmarks using Mouth Aspect Ratio ($\text{MAR} > 0.60$ threshold over 8 inner/outer lip coordinates). Bypasses Kaggle classifier which collapsed to 43.4% on cropped mouth frames. |
| **Real** | **Driver Head Pose Distraction** | Active | Real-time 3D facial mesh solve computing Euclidean yaw ($\pm 30^\circ$) and pitch ($\pm 25^\circ$). Flags distraction when driver looks away from the road for $\ge 2.0$ seconds. |
| **Real** | **Saloon Passenger Detection** | Active | Periodic estimate evaluated on video/webcam frames via MediaPipe EfficientDet-Lite0 (`efficientdet_lite0.tflite`). Benchmark: **2.33 MAE** (Recall 72.5% @ IoU 0.3, 25.0% @ IoU 0.5) on held-out test frames (`ednfumm_7dA`), running at ~1.18 s/frame on CPU. Stabilized via a 2–3s rolling average filter. |
| **Real** | **Evidence Snapshot & Hash Integrity** | Active | Frame captures saved as watermarked JPEG snapshots. Cryptographic ledger binds SHA-256 of snapshot string (`snapshot_hash`), EAR, and MAR into canonical JSON payload. Tampering with image, EAR, or MAR invalidates chain verification. |
| **Real** | **Deterministic Scoring Math** | Active | $\text{Score} = \max(0, 100 - (10 \times N_{\text{CRITICAL}}) - (3 \times N_{\text{ADVISORY}}))$. Live client scoring runs synchronously from recorded/simulated events. |
| **Simulated** | **Corridor GPS Coordinates** | Seeded | Vehicle positions projected along the Patnitop NH-44 mountain highway corridor from `frontend/public/data/route_corridor.json` (10m spaced corridor points). |
| **Simulated** | **Fleet Vehicles & Shifts** | Seeded | 5 commercial buses (`JK02-1234`, `JK01-5678`, `JK10-7040`, `JK17-2405`, `JK14-9988`) and baseline scores (87, 88, 100, 91, 97). |
| **Simulated** | **Telematics & Dynamic Maneuvers** | Scripted | Harsh braking ($-0.52g$), harsh cornering ($0.58g$), vehicle rollover impact ($3.2g$), and manual driver SOS beacon triggered via Settings > Demo Controls. |
| **Simulated** | **Historical Trip Blackbox Ledgers** | Seeded | Pre-generated sequential cryptographic hash chains (TRIP-104, TRIP-103, TRIP-201, etc.) verifying from `GENESIS_0000000000000000`. |
| **Planned** | **Raspberry Pi 4 / CM4 Edge Hardware** | Planned | Dedicated in-vehicle compute hardware replacing laptop/smartphone browser execution. |
| **Planned** | **Hardware GPS Receiver (NEO-6M)** | Planned | Physical u-blox GPS module providing 5Hz NMEA pulse-per-second navigation data. |
| **Planned** | **Hardware 6-DOF IMU (MPU-6050)** | Planned | Direct I2C hardware accelerometer and gyroscope streaming at 60Hz. |
| **Planned** | **GSM / 4G Cellular Modem (SIM800L / SIM7600)**| Planned | Hardware outbox uplink for real-time cellular telemetry transmission across remote mountain corridors. |
| **Planned** | **Frame-Based Optical Flow Speed Estimation**| Planned | Monocular visual odometry computed from CAM-02 windshield camera frames when GPS is denied. |
| **Planned** | **Saloon Seat Load-Cell Sensors** | Planned | Physical pressure mats under passenger seats for exact weight-based overcrowding measurement. |
| **Planned** | **Crash Automated Emergency SMS Beacon** | Planned | Direct GSM SMS transmission of crash GPS coordinates and blackbox record hash to emergency dispatch upon high-G impact trigger. |

### Offline Model Evaluation (Not used for live alerts)

- **MobileNetV3-Small Eye State Classifier (`mobilenetv3_drowsiness.onnx`)**: Evaluated offline on cropped eye datasets. Achieved **99.54% (215/216)** on the Kaggle test split and **31/32 (96.88%)** on real-world driver photos. In the live web application, this classifier runs strictly as an optional background diagnostic; live drowsiness alerts are driven strictly by geometric MediaPipe EAR thresholds.

---

## 4. Demo Clips Data Breakdown

The demonstration environment includes 3 curated clips illustrating the multi-camera pipeline. The table below specifies exactly what is computed live from the video frames versus what is simulated or sourced from static data:

| Demo Clip | Target View | Computed Live from Video Frames | Simulated or Scripted Context |
| :--- | :--- | :--- | :--- |
| **`real_driver_cabin_trip.mp4`** | Driver In-Cabin (CAM-01) | - Face bounding box and 468 3D landmarks.<br>- Eye Aspect Ratio (EAR) and blink tracking.<br>- Mouth Aspect Ratio (MAR) and yawn classification.<br>- Head pose yaw and pitch angles.<br>- In-memory JPEG snapshot capture upon infraction trigger. | - Vehicle speed HUD display (38–44 km/h).<br>- Driver name ("Ramesh Kumar") and Bus registration ("JK02-1234").<br>- GIS road corridor location ("Patnitop Hairpin #5"). |
| **`ac_coach_seated.mp4`** | Cabin Saloon (CAM-03) | - Person bounding box detections via EfficientDet-Lite0.<br>- 2–3s rolling average smoothed passenger count.<br>- Saloon occupancy percentage against seated capacity.<br>- Motion displacement tracking in central aisle. | - Certified vehicle seating capacity (32 passengers).<br>- Bus route and scheduled service ID.<br>- Vehicle telematics status sync. |
| **`winding_curves.mp4`** | Road Ahead (CAM-02) | - Live video playback of windshield view. | - Example values that vary with simulated position: curve radius (e.g., $R = 31.8\text{ m}$) from corridor geometry, corridor gradient (e.g., -4.2%) and elevation (e.g., 2,024 m) from DEM.<br>- Safe speed ($v_{\text{safe}} = 3.6\sqrt{R \cdot g \cdot (e + f)}$) physics calculation.<br>- Dynamic braking warning distance ($d_{\text{warn}}$). |

---

## 5. Startup Instructions

> [!NOTE]
> **Phone Testing over Wi-Fi & Demo Clips**:
> - Phone testing over Wi-Fi needs `VITE_HTTPS=true` (to allow browser camera and motion sensor APIs over a secure context).
> - Demo clips are not in git due to file size constraints and must be copied manually into `frontend/public/demo/` (or selected from your computer via "+ Add video from computer...").

### ⚡ One-Click Startup (Windows)
Double-click **`start.bat`** (or execute `.\start.ps1` in PowerShell). This automatically starts:
1. **FastAPI Fleet Backend** on `http://127.0.0.1:8000` (API Docs: `http://127.0.0.1:8000/docs`)
2. **Vite Progressive Web App** on `https://localhost:5173/` (and local Wi-Fi IP for smartphone testing)

To stop all services cleanly, double-click **`stop.bat`** (or execute `.\stop.ps1`).

---

### Manual Startup

#### Step 1: Start Backend Service
```powershell
# From project root
.\.venv\Scripts\Activate.ps1
cd backend
python -m uvicorn main:app --port 8000 --host 127.0.0.1
```

#### Step 2: Start Frontend Application
```powershell
# In a new terminal window
cd frontend
npm run dev
```
Navigate to `https://localhost:5173/` in your browser.

---

## 6. Verification & Test Suite

### Run Automated Backend Verification
```powershell
.\.venv\Scripts\pytest.exe backend/tests -v
```
Validates:
1. Menger curvature radius calculation ($R = \frac{a \cdot b \cdot c}{4A}$).
2. Safe curve speed physics ($v_{\text{safe}} = 3.6\sqrt{R \cdot g \cdot (e + f)}$).
3. Dynamic braking reaction warning distance ($d_{\text{warn}}$).
4. SHA-256 Blackbox hash chain non-repudiation from genesis.
5. Evidence snapshot hashing (`snapshot_hash`), EAR, and MAR tamper detection.
6. Idempotent Outbox deduplication and offline late-arrival flagging.
7. Role-authorized evidence access control and audit logging.

---

## 7. Monorepo Organization

```text
CVS_Project/
├── AGENTS.md                  # Principal Architect engineering standards & math specs
├── README.md                  # Project documentation & architecture overview
├── Docs/                      # Reference specifications (SRS, Synopsis, Patent drafts)
├── backend/                   # Python 3.11+ / FastAPI Service
│   ├── main.py                # FastAPI endpoints & WebSocket fleet broadcast
│   ├── models.py              # SQLAlchemy 2.0 ORM typed models
│   ├── schemas.py             # Pydantic v2 strict data schemas
│   ├── crypto_chain.py        # SHA-256 hash chaining & tamper detection
│   ├── gis_engine.py          # Menger curvature & safe speed physics
│   ├── safety_scorer.py       # Rolling safety score engine (0–100)
│   ├── database.py            # SQLite engine & session management
│   ├── tests/                 # Automated pytest suite (15 tests)
│   └── ml_training/           # ML datasets, evaluation scripts & RESULTS.md
└── frontend/                  # React / Vite Progressive Web App
    ├── src/
    │   ├── App.jsx            # Single dashboard container & 6-page navigation
    │   ├── index.css          # Design system & CSS variables
    │   ├── components/        # Reusable UI components & Demo Checklist modal
    │   ├── services/
    │   │   ├── fleetStore.js  # Single source of truth for counts & fleet state
    │   │   ├── cryptoChain.js # Pure JS SHA-256 hash chain verifier
    │   │   ├── engine/        # GIS look-ahead, physics, & alarm manager
    │   │   └── vision/        # MediaPipe FaceLandmarker & EfficientDet pipelines
    │   └── views/
    │       ├── FleetOverviewView.jsx   # Page 1: 4 KPIs, Table, OpenStreetMap
    │       ├── LiveMonitoringView.jsx  # Page 2: Driver, Cabin, Road Ahead
    │       ├── EventsView.jsx          # Page 3: Audited events & Evidence drawer
    │       ├── BlackboxView.jsx        # Page 4: Tamper-evident trip timeline & PDF/CSV
    │       ├── DriversView.jsx         # Page 5: Driver roster & Scorecard profile
    │       └── SettingsView.jsx        # Page 6: Thresholds, API keys, Demo Controls
    └── public/
        ├── data/              # Pre-cached Patnitop NH-44 corridor geometry
        ├── demo/              # Verified demo clips (driver, passenger, road)
        └── models/            # MediaPipe tasks & MobileNetV3 ONNX model
```
