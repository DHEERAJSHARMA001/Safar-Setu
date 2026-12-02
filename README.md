# Safar Setu (SafarSetu.ai) — Edge-AI & Deterministic Physics Commercial Transit Safety System

**Safar Setu** is an edge-AI and deterministic physics platform for commercial bus safety across mountainous highway corridors. Designed around a 5-stage **Sense → Perceive → Decide → Act & Record → Sync & Show** pipeline, it runs computer vision, curve speed physics, and tamper-evident cryptographic logging directly on the edge before synchronizing verified records to a unified fleet operations dashboard.

---

## Core Capabilities

- **Edge AI & Driver Monitoring System (DMS):**
  - **MediaPipe FaceLandmarker** computes real-time Eye Aspect Ratio (`EAR < 0.21`) and Mouth Aspect Ratio (`MAR > 0.60`) with a `1.8 s` continuous persistence debounce to eliminate blink false alarms.
  - **BlazeFace** sunglasses fallback tracking delivers a `78.8%` false-alert reduction under dark eyewear.
  - **MobileNetV3 ONNX** eye-state classifier achieves `98.1%` validation accuracy (`96.9%` on real-world driver test images) running locally via `onnxruntime-web`.
  - **EfficientDet-Lite0** monitors cabin saloon occupancy against certified seating capacity using a rolling temporal window to flag overcrowding.
- **Offline GIS Curve Physics:**
  - Pre-cached **NH-44 Jammu General Bus Stand → Srinagar (16 stations)** corridor geometry (`frontend/public/data/route_corridor.json` and `places.json`, 9,117 points / ~319.1 km).
  - Computes Menger curvature radius $R = \frac{a \cdot b \cdot c}{4A}$, safe curve speed $v_{\text{safe}} = 3.6 \sqrt{R \cdot g \cdot (e + f)}$, and dynamic braking warning distance $d_{\text{warn}}$ completely offline with zero cellular dependency.
- **Tamper-Evident Digital Black Box:**
  - Sequential **SHA-256** cryptographic hash chain (`H_n = SHA256(prev_hash + canonical_json(payload))`) anchored at `GENESIS_0000000000000000`, with single-click integrity verification (`Verify integrity`) and idempotent outbox synchronization.
  - **Volatile-RAM Privacy:** Video frames are processed strictly in volatile memory and discarded immediately after inference, retaining only compressed metadata and watermarked infraction snapshots (`>99.9%` cloud data reduction).
- **Hardware Prototype (ESP32 + NEO-6M GNSS):**
  - Live telemetry bridge reading JSON/GNSS serial frames from an **ESP32 + u-blox NEO-6M** module over USB UART (`PySerial` at `115200` baud) and posting authenticated fixes (`X-Device-Key`) to `POST /api/v1/gps`.

---

## Project Structure

```text
CVS_Project/
├── AGENTS.md                         # Engineering & architecture rules
├── README.md                         # Project overview & setup instructions
├── SafarSetu-Poster-30x48.pdf        # JK AI Conclave 30x48" print-ready poster
├── safar_setu_poster.html            # Poster HTML/CSS source & assets
├── .env.example                      # Environment variable template (GPS_DEVICE_KEY)
├── start.bat / start.ps1             # One-click Windows launcher (Backend + Frontend)
├── stop.bat / stop.ps1               # Clean service shutdown scripts
├── Docs/                             # Reference specifications (SRS, Synopsis, Patent)
├── backend/                          # Python 3.11+ FastAPI fleet & blackbox backend
│   ├── main.py                       # FastAPI REST endpoints & WebSocket broadcast
│   ├── models.py                     # SQLAlchemy 2.0 ORM models
│   ├── schemas.py                    # Pydantic v2 validation schemas
│   ├── crypto_chain.py               # SHA-256 hash chain & evidence verification
│   ├── gis_engine.py                 # Menger curvature & safe-speed calculations
│   ├── safety_scorer.py              # Rolling 0–100 driver safety scoring
│   ├── seed_data.py                  # Demo fleet & blackbox chain seeding
│   ├── database.py                   # SQLite engine & session management
│   ├── requirements.txt              # Python backend dependencies
│   ├── tests/test_backend.py         # Automated pytest suite
│   └── ml_training/                  # Dataset scripts, evaluation & RESULTS.md
├── frontend/                         # React + Vite + Tailwind Mobile Edge PWA
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── public/
│   │   ├── data/                     # Offline NH-44 corridor & 16-station JSONs
│   │   └── models/                   # MediaPipe tasks, TFLite, ONNX & ORT WASM runtime
│   └── src/
│       ├── App.jsx                   # Unified 6-page Bus Owner dashboard shell
│       ├── components/               # LiveMap, RouteCorridorMap, LiveGpsCard, modals
│       ├── services/
│       │   ├── fleetStore.js         # Single source of truth for fleet state
│       │   ├── cryptoChain.js        # Client-side SHA-256 chain verifier
│       │   ├── sensors/              # GPS, IMU & SimulationController hooks
│       │   ├── storage/              # IndexedDB Blackbox & Outbox sync worker
│       │   ├── engine/               # Offline GIS engine, arbitration & alarm manager
│       │   └── vision/visionEngine.js# FaceLandmarker, BlazeFace, ONNX & EfficientDet
│       └── views/                    # FleetOverview, LiveMonitoring, Events, Blackbox, Drivers, Settings
├── scripts/                          # Corridor & station JSON builders + parity checks
└── tools/
    └── gps_bridge.py                 # ESP32 + NEO-6M USB serial-to-API PySerial bridge
```

---

## Local Setup & Run Instructions

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** and `npm`
- *(Optional for live GNSS)* **ESP32 + NEO-6M** connected over USB (`pyserial` and `requests`)

### 1. Environment Configuration
Copy `.env.example` to `.env` in the repository root and set your hardware bridge key:
```powershell
Copy-Item .env.example .env
# Edit .env and set:
# GPS_DEVICE_KEY=your-secure-gps-device-key
```

### 2. Backend Setup (FastAPI)
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

cd backend
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```
Interactive API documentation is available at `http://127.0.0.1:8000/docs`.

Run the automated backend test suite:
```powershell
.\.venv\Scripts\pytest.exe backend\tests -v
```

### 3. Frontend Setup (React + Vite)
In a separate terminal:
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173/` (or set `VITE_HTTPS=true` when testing mobile camera/IMU sensors over local Wi-Fi).

> **Windows Quick Launch:** Double-click `start.bat` (or run `.\start.ps1`) after creating `.venv` and `frontend/node_modules` to start both FastAPI (`:8000`) and Vite (`:5173`), and run `.\stop.ps1` to stop them.

### 4. Hardware ESP32 + NEO-6M Serial Bridge
Close any Serial Monitor holding the COM port, ensure `GPS_DEVICE_KEY` matches `.env`, and run:
```powershell
pip install pyserial requests
$env:GPS_DEVICE_KEY="your-secure-gps-device-key"
python tools\gps_bridge.py COM3
```
*(Replace `COM3` with your assigned serial port. The bridge listens at `115200` baud and forwards JSON telemetry to `http://localhost:8000/api/v1/gps`.)*
