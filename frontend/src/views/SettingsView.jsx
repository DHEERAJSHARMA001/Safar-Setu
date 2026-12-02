import React, { useState, useEffect } from 'react';
import {
  Sliders,
  Key,
  Cpu,
  ChevronDown,
  ChevronUp,
  Check,
  ExternalLink,
  ShieldAlert,
  RotateCcw,
  Plus,
  Radio,
  Clock,
  Camera,
  AlertTriangle,
  Compass,
  AlertOctagon,
  Siren,
} from 'lucide-react';
import fleetStore from '../services/fleetStore';
import visionEngine from '../services/vision/visionEngine';
import arbitrationEngine from '../services/engine/arbitrationEngine';
import sensorEngine from '../services/sensors/sensorFusion';
import alarmManager from '../services/engine/alarmManager';
import { DemoDataNotice } from './LiveMonitoringView';

export default function SettingsView({ snapshot }) {
  const { thresholds, apiKeys } = snapshot;

  // Threshold form state
  const [formThresholds, setFormThresholds] = useState({ ...thresholds });
  const [saveSuccess, setSaveSuccess] = useState(false);

  // New API Key form state
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyGenerated, setNewKeyGenerated] = useState(null);

  // Demo Controls Accordion state (Collapsed by default per specification)
  const [demoExpanded, setDemoExpanded] = useState(false);
  const [demoNotice, setDemoNotice] = useState(null);
  const [scriptedOverspeed, setScriptedOverspeed] = useState(false);

  // Dynamic model metrics state loaded from RESULTS.md / results_metrics.json via /api/ai/models
  const [modelMetrics, setModelMetrics] = useState(null);
  const [modelsLoading, setModelsLoading] = useState(true);

  useEffect(() => {
    fetch('/api/ai/models')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        setModelMetrics(data);
        setModelsLoading(false);
      })
      .catch(() => {
        // Fallback to real benchmark values from RESULTS.md
        setModelMetrics({
          models: [
            {
              name: 'mobilenetv3_drowsiness.pt',
              task: 'Drowsiness & Fatigue',
              badge_label: 'Eye state: MobileNetV3, Yawn: MediaPipe MAR',
              badge_class: 'cvs-badge-amber',
              detail_text: 'Eye state: MobileNetV3, 99.5% (215/216) on a random Kaggle split (video-frame leakage likely); 31/32 on our real-world test (2 subjects, 32 photos). Yawn: the Kaggle-trained model did not transfer to live mouth crops (43.4%, 92/212), so yawn detection uses MediaPipe MAR. A mouth-crop model with a subject-level split is planned.',
            },
            {
              name: 'bus_passenger_yolo.pt',
              task: 'Saloon Passenger Count',
              badge_label: 'Prototype',
              badge_class: 'cvs-badge-amber',
              detail_text: 'Prototype (conf 0.25: recall 55.0% @0.5, 82.5% @0.3, counting error 5.17 people/frame)',
            },
            {
              name: 'yolov8n_passenger_finetuned.pt',
              task: 'Saloon Passenger Count (Fine-tuned)',
              badge_label: 'Experimental - did not beat zero-shot',
              badge_class: '',
              badge_style: { backgroundColor: '#F1F5F9', color: '#64748B', border: '1px solid #CBD5E1' },
              detail_text: 'Fine-tuning YOLOv8n on 66 frames of one bus did not improve over zero-shot detection on the held-out test source (counting error 3.00 vs 1.08 people/frame) and was unstable across seeds.',
            },
            {
              name: 'driver_dms_yolo.pt',
              task: 'Driver DMS Vigilance',
              test_metrics: { map50: 0.0004 },
            },
            {
              name: 'efficientdet_lite0.tflite',
              task: 'Saloon Passenger Count (MediaPipe Edge)',
              badge_label: 'Edge Asset',
              badge_class: 'cvs-badge-amber',
              detail_text: 'Edge asset (conf 0.25: test recall 72.5% @0.3, test MAE 2.33 people/frame, total runtime 14.1 seconds across 12 test frames, ~1.18 s/frame on CPU)',
            },
          ],
        });
        setModelsLoading(false);
      });
  }, []);

  // Save Thresholds
  const handleSaveThresholds = (e) => {
    e.preventDefault();
    fleetStore.updateThresholds(formThresholds);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  // Generate API Key
  const handleGenerateApiKey = () => {
    const key = fleetStore.generateApiKey(newKeyName.trim() || 'Custom Fleet Integration');
    setNewKeyGenerated(key);
    setNewKeyName('');
  };

  // Demo Simulation Triggers
  const handleSimulate = (scenario) => {
    arbitrationEngine.startEvaluationLoop();
    visionEngine.simulateScenario(scenario);
    setDemoNotice(`Simulation trigger active: ${scenario}. Check Live Monitoring or Events.`);
    setTimeout(() => setDemoNotice(null), 3000);
  };

  // Blackbox Tamper Test
  const handleTamperTest = () => {
    const tampered = fleetStore.tamperTripRecord('JK02-1234', 'TRIP-104', 3);
    if (tampered) {
      setDemoNotice('Blackbox Record #4 altered in memory! Navigate to Blackbox page and click "Verify integrity" to verify detection.');
    } else {
      setDemoNotice('Tamper test could not locate active trip record.');
    }
  };

  const handleToggleScriptedOverspeed = (e) => {
    const val = e.target.checked;
    setScriptedOverspeed(val);
    sensorEngine.setScriptedOverspeed(val);
    setDemoNotice(`Scripted overspeed ${val ? 'enabled' : 'disabled'}.`);
    setTimeout(() => setDemoNotice(null), 3000);
  };

  const handleSimulateHarshBraking = () => {
    alarmManager.unlockAudio();
    alarmManager.triggerAlert({
      source: 'Vehicle sensors (simulated)',
      type: 'Harsh braking (Simulated)',
      severity: 'ADVISORY',
      details: 'Simulated rapid deceleration event (0.55g) along winding corridor.',
      customPhrase: 'Simulation: Harsh braking deceleration detected.',
      isSimulated: true,
    });
    fleetStore.addEvent({
      bus: 'JK02-1234',
      driver: 'Ramesh Kumar',
      source: 'Vehicle sensors (simulated)',
      type: 'Harsh braking (Simulated)',
      severity: 'ADVISORY',
      location: 'Near Jammu Bus Stand (32.731°N, 74.864°E)',
      speedActual: 32,
      speedSafe: 40,
      details: 'Simulated rapid deceleration event (0.55g). Interactive operator test.',
      isSimulated: true,
    });
    setDemoNotice('Simulated harsh braking event dispatched.');
    setTimeout(() => setDemoNotice(null), 3000);
  };

  const handleSimulateHarshCornering = () => {
    alarmManager.unlockAudio();
    alarmManager.triggerAlert({
      source: 'Vehicle sensors (simulated)',
      type: 'Harsh cornering (Simulated)',
      severity: 'ADVISORY',
      details: 'Simulated lateral cornering acceleration threshold breached on curve.',
      customPhrase: 'Simulation: Harsh cornering, slow down.',
      isSimulated: true,
    });
    fleetStore.addEvent({
      bus: 'JK02-1234',
      driver: 'Ramesh Kumar',
      source: 'Vehicle sensors (simulated)',
      type: 'Harsh cornering (Simulated)',
      severity: 'ADVISORY',
      location: 'Nagrota – Jhajjar Kotli Sector (32.840°N, 74.940°E)',
      speedActual: 38,
      speedSafe: 28,
      details: 'Simulated lateral cornering acceleration threshold breached. Interactive operator test.',
      isSimulated: true,
    });
    setDemoNotice('Simulated harsh cornering event dispatched.');
    setTimeout(() => setDemoNotice(null), 3000);
  };

  const handleSimulateImpact = () => {
    alarmManager.unlockAudio();
    alarmManager.triggerAlert({
      source: 'Vehicle sensors (simulated)',
      type: 'Impact (Simulated)',
      severity: 'CRITICAL',
      details: 'Simulated high-G collision deceleration sensor threshold breached.',
      customPhrase: 'Simulation: Collision impact detected.',
      isSimulated: true,
    });
    fleetStore.addEvent({
      bus: 'JK02-1234',
      driver: 'Ramesh Kumar',
      source: 'Vehicle sensors (simulated)',
      type: 'Impact (Simulated)',
      severity: 'CRITICAL',
      location: 'Patnitop – Batote Sector (33.084°N, 75.326°E)',
      speedActual: 45,
      speedSafe: 30,
      details: 'Simulated collision impact event. High-G accelerometer trigger.',
      isSimulated: true,
    });
    setDemoNotice('Simulated impact event dispatched.');
    setTimeout(() => setDemoNotice(null), 3000);
  };

  const handleSimulateSOS = () => {
    alarmManager.unlockAudio();
    alarmManager.triggerAlert({
      source: 'Vehicle sensors (simulated)',
      type: 'SOS (Simulated)',
      severity: 'CRITICAL',
      details: 'Simulated manual emergency distress beacon triggered.',
      customPhrase: 'Simulation: SOS distress beacon activated.',
      isSimulated: true,
    });
    fleetStore.addEvent({
      bus: 'JK02-1234',
      driver: 'Ramesh Kumar',
      source: 'Vehicle sensors (simulated)',
      type: 'SOS (Simulated)',
      severity: 'CRITICAL',
      location: 'Near Srinagar Bus Terminal (34.073°N, 74.828°E)',
      speedActual: 38,
      speedSafe: 30,
      details: 'Simulated manual emergency SOS beacon transmitted.',
      isSimulated: true,
    });
    setDemoNotice('Simulated SOS distress beacon dispatched.');
    setTimeout(() => setDemoNotice(null), 3000);
  };

  // Reset Demo
  const handleResetDemo = () => {
    visionEngine.simulateScenario('NORMAL');
    setScriptedOverspeed(false);
    sensorEngine.setScriptedOverspeed(false);
    fleetStore.resetDemo();
    setDemoNotice('Demo state restored to Normal. Baseline seeded scores restored.');
    setTimeout(() => setDemoNotice(null), 3000);
  };

  const handleFullReset = () => {
    fleetStore.fullReset();
    setScriptedOverspeed(false);
    sensorEngine.setScriptedOverspeed(false);
    setDemoNotice('Full rehearsal reset applied. Baseline metrics and seeded scores restored.');
    setTimeout(() => setDemoNotice(null), 3000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Header */}
      <div>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
          Settings & API
        </h2>
        <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-muted)' }}>
          System threshold configuration, developer API keys, hardware diagnostics, and testing controls
        </p>
      </div>

      {/* Demo Data Notice once per page with small legend */}
      <DemoDataNotice />

      {demoNotice && (
        <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-status-green-bg)', border: '1px solid var(--cvs-status-green)', color: 'var(--cvs-status-green)', fontSize: '0.78rem', fontWeight: 600 }}>
          {demoNotice}
        </div>
      )}

      {/* SECTION A: THRESHOLDS */}
      <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Sliders size={18} style={{ color: 'var(--cvs-primary)' }} />
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
              (a) Safety & Detection Thresholds
            </h3>
            <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
              Default - not validated
            </span>
          </div>
          <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)', margin: '4px 0 0 0' }}>
            Configure arbitration persistence limits, passenger thresholds, and curve friction parameters
          </p>
        </div>

        <form onSubmit={handleSaveThresholds} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Eyes-Closed Drowsiness Duration (seconds)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.5"
                max="5.0"
                value={formThresholds.eyesClosedSeconds}
                onChange={(e) => setFormThresholds({ ...formThresholds, eyesClosedSeconds: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 1.8s (debounced window)
              </span>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Yawn Limit MAR Threshold
              </label>
              <input
                type="number"
                step="0.05"
                min="0.40"
                max="0.90"
                value={formThresholds.yawnLimitMar}
                onChange={(e) => setFormThresholds({ ...formThresholds, yawnLimitMar: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 0.60 mouth aspect ratio
              </span>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Overspeed Warning Margin (km/h)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                max="25"
                value={formThresholds.overspeedMarginKmh}
                onChange={(e) => setFormThresholds({ ...formThresholds, overspeedMarginKmh: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 5 km/h above safe curve limit
              </span>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Harsh Braking Limit (g-force)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.20"
                max="0.80"
                value={formThresholds.harshBrakingG}
                onChange={(e) => setFormThresholds({ ...formThresholds, harshBrakingG: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 0.45g deceleration
              </span>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Harsh Cornering Limit (g-force)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.20"
                max="0.80"
                value={formThresholds.harshCorneringG}
                onChange={(e) => setFormThresholds({ ...formThresholds, harshCorneringG: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 0.50g lateral acceleration
              </span>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Standard Bus Saloon Capacity
              </label>
              <input
                type="number"
                min="10"
                max="80"
                value={formThresholds.busCapacity}
                onChange={(e) => setFormThresholds({ ...formThresholds, busCapacity: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 32 passenger legal seats
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Curve Superelevation (e)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  assumption, not validated
                </span>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max="0.15"
                value={formThresholds.superelevationE ?? 0.07}
                onChange={(e) => setFormThresholds({ ...formThresholds, superelevationE: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 0.07 — Formula: v_safe = 3.6 * sqrt(R * g * (e + f))
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Side Friction Factor (f)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  assumption, not validated
                </span>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.05"
                max="0.30"
                value={formThresholds.frictionF ?? 0.15}
                onChange={(e) => setFormThresholds({ ...formThresholds, frictionF: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 0.15 — Formula: v_safe = 3.6 * sqrt(R * g * (e + f))
              </span>
            </div>

            {/* Passenger Incident (Prototype) Thresholds */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Passenger Torso Tilt Limit (degrees)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Default - not validated
                </span>
              </div>
              <input
                type="number"
                step="1"
                min="10"
                max="60"
                value={formThresholds.passengerTorsoTiltDeg ?? 42}
                onChange={(e) => setFormThresholds({ ...formThresholds, passengerTorsoTiltDeg: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 42° sudden torso inclination / forward-backward lean
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Passenger Sudden Displacement (px)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Default - not validated
                </span>
              </div>
              <input
                type="number"
                step="5"
                min="15"
                max="150"
                value={formThresholds.passengerDisplacementPx ?? 85}
                onChange={(e) => setFormThresholds({ ...formThresholds, passengerDisplacementPx: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 85 px forward/backward displacement in 1.0s
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Collective Motion Spike (person count)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Default - not validated
                </span>
              </div>
              <input
                type="number"
                step="1"
                min="2"
                max="10"
                value={formThresholds.passengerMotionSpikeCount ?? 4}
                onChange={(e) => setFormThresholds({ ...formThresholds, passengerMotionSpikeCount: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 4 persons with simultaneous high displacement in 1.0s
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Incident Persistence Window (seconds)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Default - not validated
                </span>
              </div>
              <input
                type="number"
                step="0.1"
                min="0.3"
                max="3.0"
                value={formThresholds.passengerPersistenceSec ?? 1.4}
                onChange={(e) => setFormThresholds({ ...formThresholds, passengerPersistenceSec: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 1.4s continuous duration before incident confirmation
              </span>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', gap: '6px' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>
                  Incident Cooldown Period (seconds)
                </label>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Default - not validated
                </span>
              </div>
              <input
                type="number"
                step="5"
                min="10"
                max="120"
                value={formThresholds.passengerCooldownSec ?? 30}
                onChange={(e) => setFormThresholds({ ...formThresholds, passengerCooldownSec: Number(e.target.value) })}
                className="cvs-input font-id"
                style={{ width: '100%' }}
              />
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginTop: '2px' }}>
                Default: 30s cooldown before next alert can trigger
              </span>
            </div>

            <div style={{ gridColumn: '1 / -1', padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '4px', border: '1px solid var(--cvs-border)', fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span><strong>Passenger Incident Detection (Prototype):</strong> Torso tilt & displacement tracking across saloon frames.</span>
              <span style={{ fontWeight: 600, color: 'var(--cvs-text-muted)', fontStyle: 'italic' }}>fight detection: planned</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
            <button type="submit" className="btn btn-accent">
              <Check size={14} />
              <span>Save Thresholds</span>
            </button>
            {saveSuccess && (
              <span style={{ fontSize: '0.74rem', color: 'var(--cvs-status-green)', fontWeight: 600 }}>
                ✓ Thresholds updated successfully!
              </span>
            )}
          </div>
        </form>
      </div>

      {/* SECTION B: API KEYS & DOCUMENTATION */}
      <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Key size={18} style={{ color: 'var(--cvs-primary)' }} />
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
              (b) Developer API Keys
            </h3>
            <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
              Demo data
            </span>
          </div>

          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
            style={{ fontSize: '0.74rem' }}
          >
            <ExternalLink size={13} />
            <span>View /api/v1 Documentation</span>
          </a>
        </div>

        {/* Generate API Key Row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', maxWidth: '420px' }}>
          <input
            type="text"
            placeholder="Key label (e.g. Telematics Sync)..."
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            className="cvs-input"
            style={{ flex: 1 }}
          />
          <button
            type="button"
            onClick={handleGenerateApiKey}
            className="btn btn-accent"
          >
            <Plus size={14} />
            <span>Generate key</span>
          </button>
        </div>

        {newKeyGenerated && (
          <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-status-green-bg)', border: '1px solid var(--cvs-status-green)', fontSize: '0.76rem' }}>
            <strong>New API Key Generated:</strong> <code className="font-id">{newKeyGenerated.prefix}...</code> — Copy and store securely.
          </div>
        )}

        {/* API Keys Table */}
        <div style={{ overflowX: 'auto', border: '1px solid var(--cvs-border)', borderRadius: 'var(--radius-sm)' }}>
          <table className="cvs-table">
            <thead>
              <tr>
                <th>Key Name</th>
                <th>Prefix</th>
                <th>Created Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {apiKeys.map((k) => (
                <tr key={k.id}>
                  <td style={{ fontWeight: 600 }}>{k.name}</td>
                  <td className="font-id">{k.prefix}••••••••</td>
                  <td style={{ color: 'var(--cvs-text-muted)' }}>{k.created}</td>
                  <td>
                    <span className="cvs-badge cvs-badge-green">
                      <span className="cvs-badge-dot" />
                      Active
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION C: SYSTEM STATUS */}
      <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Cpu size={18} style={{ color: 'var(--cvs-primary)' }} />
          <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
            (c) System Status
          </h3>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: '14px', alignItems: 'start' }}>
          {/* Left Column: AI Models Loaded */}
          <div style={{ padding: '14px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block' }}>
                AI Models Loaded
              </span>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>
                Test Split Metrics
              </span>
            </div>
            <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {modelsLoading ? (
                <span style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)' }}>Loading model metrics...</span>
              ) : (
                modelMetrics?.models?.map((m) => {
                  const isDrowsiness = m.name?.includes('mobilenetv3') || m.id?.includes('mobilenet');
                  const isPassenger = m.name?.includes('passenger');
                  const isDriverDms = m.name?.includes('driver_dms');

                  let badgeLabel = m.badge_label || 'Production Ready';
                  let badgeClass = m.badge_class || 'cvs-badge-green';
                  let badgeStyle = m.badge_style || {};
                  let detailText = m.detail_text || '';

                  if (!m.detail_text) {
                    if (isDrowsiness) {
                      badgeLabel = 'Eye state: MobileNetV3, Yawn: MediaPipe MAR';
                      badgeClass = 'cvs-badge-amber';
                      detailText = 'Eye state: MobileNetV3, 99.5% (215/216) on a random Kaggle split (video-frame leakage likely); 31/32 on our real-world test (2 subjects, 32 photos). Yawn: the Kaggle-trained model did not transfer to live mouth crops (43.4%, 92/212), so yawn detection uses MediaPipe MAR. A mouth-crop model with a subject-level split is planned.';
                    } else if (isPassenger) {
                      if (m.name?.includes('finetuned') || m.id?.includes('finetuned')) {
                        badgeLabel = 'Experimental - did not beat zero-shot';
                        badgeClass = '';
                        badgeStyle = { backgroundColor: '#F1F5F9', color: '#64748B', border: '1px solid #CBD5E1' };
                        detailText = 'Fine-tuning YOLOv8n on 66 frames of one bus did not improve over zero-shot detection on the held-out test source (counting error 3.00 vs 1.08 people/frame) and was unstable across seeds.';
                      } else {
                        badgeLabel = 'Prototype';
                        badgeClass = 'cvs-badge-amber';
                        detailText = 'Prototype (conf 0.25: recall 55.0% @0.5, 82.5% @0.3, counting error 5.17 people/frame)';
                      }
                    } else if (isDriverDms) {
                      badgeLabel = 'Experimental - not deployed';
                      badgeClass = '';
                      badgeStyle = { backgroundColor: '#F1F5F9', color: '#64748B', border: '1px solid #CBD5E1' };
                      detailText = 'Experimental - not deployed; failed on unseen drivers (test mAP50 0.04%)';
                    } else {
                      badgeLabel = 'Validated';
                      badgeClass = 'cvs-badge-amber';
                      detailText = 'Benchmark evaluation';
                    }
                  }

                  return (
                    <div
                      key={m.name || m.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '3px',
                        padding: '6px 8px',
                        backgroundColor: '#FFFFFF',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--cvs-border-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.76rem', color: 'var(--cvs-text-primary)' }}>
                          {m.name}
                        </span>
                        <span
                          className={`cvs-badge ${badgeClass}`}
                          style={{ fontSize: '0.62rem', padding: '1px 6px', ...badgeStyle }}
                        >
                          {!isDriverDms && !badgeLabel.includes('Experimental') && <span className="cvs-badge-dot" />}
                          {badgeLabel}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-secondary)', lineHeight: 1.35 }}>
                        {detailText}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Hardware & Ingestion Telemetry Cards (Stacked without empty space) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
                  Vehicle Multi-Camera Feed
                </span>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Demo data
                </span>
              </div>
              <p style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-status-green)', marginTop: '4px' }}>
                Connected (CAM-01, CAM-02, CAM-03)
              </p>
            </div>

            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
                  GPS Corridor Lock
                </span>
                <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.60rem', padding: '1px 5px' }}>
                  Demo data
                </span>
              </div>
              <p style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-status-green)', marginTop: '4px' }}>
                Active (NH-44 Jammu ↔ Srinagar Corridor)
              </p>
            </div>

            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block' }}>
                Last Outbox Blackbox Sync
              </span>
              <p className="font-id" style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-text-primary)', marginTop: '4px' }}>
                Just now (0 pending outbox events)
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION D: DEMO CONTROLS (COLLAPSED / ACCORDION) */}
      <div className="cvs-card" style={{ padding: '0', overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => setDemoExpanded(!demoExpanded)}
          style={{
            width: '100%',
            padding: '16px 20px',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: 'var(--cvs-text-primary)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Radio size={18} style={{ color: 'var(--cvs-accent)' }} />
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700 }}>
              (d) Demo Controls (Examiner & Testing)
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-muted)' }}>
            <span style={{ fontSize: '0.72rem' }}>{demoExpanded ? 'Collapse' : 'Expand'}</span>
            {demoExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </div>
        </button>

        {demoExpanded && (
          <div style={{ padding: '0 20px 20px 20px', borderTop: '1px solid var(--cvs-border)', display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '16px' }}>
            {/* Position Source Switch (Simulated vs Live GPS) */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              padding: '12px 14px',
              backgroundColor: 'var(--cvs-bg)',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--cvs-border)',
            }}>
              <div>
                <strong style={{ fontSize: '0.80rem', color: 'var(--cvs-text-primary)', display: 'block' }}>
                  Position source: Simulated / Live GPS
                </strong>
                <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
                  Select telemetry source for vehicle tracking. In Live mode, incoming USB fixes from ESP32 + NEO-6M are tracked live on the dashboard. Default: Simulated.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#FFFFFF', padding: '3px', borderRadius: '6px', border: '1px solid var(--cvs-border)' }}>
                <button
                  type="button"
                  onClick={() => fleetStore.setPositionSource('SIMULATED')}
                  className="btn"
                  style={{
                    padding: '4px 12px',
                    fontSize: '0.74rem',
                    fontWeight: snapshot?.positionSource !== 'LIVE' ? 700 : 500,
                    backgroundColor: snapshot?.positionSource !== 'LIVE' ? 'var(--cvs-primary)' : 'transparent',
                    color: snapshot?.positionSource !== 'LIVE' ? '#FFFFFF' : 'var(--cvs-text-secondary)',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  Simulated
                </button>
                <button
                  type="button"
                  onClick={() => fleetStore.setPositionSource('LIVE')}
                  className="btn"
                  style={{
                    padding: '4px 12px',
                    fontSize: '0.74rem',
                    fontWeight: snapshot?.positionSource === 'LIVE' ? 700 : 500,
                    backgroundColor: snapshot?.positionSource === 'LIVE' ? 'var(--cvs-status-green)' : 'transparent',
                    color: snapshot?.positionSource === 'LIVE' ? '#FFFFFF' : 'var(--cvs-text-secondary)',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  Live GPS
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--cvs-text-muted)' }}>
                Inject real-time scenario violations to test arbitration, HUD cues, and Blackbox recording:
              </span>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600, color: 'var(--cvs-text-primary)' }}>
                <input
                  type="checkbox"
                  checked={scriptedOverspeed}
                  onChange={handleToggleScriptedOverspeed}
                  style={{ cursor: 'pointer' }}
                />
                <span>Scripted overspeed demo</span>
              </label>
            </div>

            {/* Quick Simulate Buttons */}
            <div>
              <span style={{ fontSize: '0.70rem', fontWeight: 700, color: 'var(--cvs-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '6px' }}>
                Edge Vision Scenarios:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleSimulate('DROWSINESS')}
                  className="btn btn-secondary"
                >
                  Simulate Drowsiness
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulate('DISTRACTION')}
                  className="btn btn-secondary"
                >
                  Simulate Distraction
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulate('PHONE_USE')}
                  className="btn btn-secondary"
                >
                  Simulate Phone Use
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulate('OVERSPEED')}
                  className="btn btn-secondary"
                >
                  Simulate Overspeed
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulate('OVERCROWDING')}
                  className="btn btn-secondary"
                >
                  Simulate Overcrowd
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulate('NORMAL')}
                  className="btn btn-secondary"
                >
                  Simulate Normal
                </button>
              </div>
            </div>

            {/* Vehicle Sensor Simulation Buttons */}
            <div>
              <span style={{ fontSize: '0.70rem', fontWeight: 700, color: 'var(--cvs-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '6px' }}>
                Vehicle Telematics & Inertial Sensors (Simulated):
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleSimulateHarshBraking}
                  className="btn btn-secondary"
                >
                  <AlertTriangle size={13} style={{ color: 'var(--cvs-status-amber)' }} />
                  <span>Simulate harsh braking</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateHarshCornering}
                  className="btn btn-secondary"
                >
                  <Compass size={13} style={{ color: 'var(--cvs-status-amber)' }} />
                  <span>Simulate harsh cornering</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateImpact}
                  className="btn btn-secondary"
                >
                  <AlertOctagon size={13} style={{ color: 'var(--cvs-status-red)' }} />
                  <span>Simulate impact (accident)</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateSOS}
                  className="btn btn-secondary"
                  style={{ color: '#B91C1C', borderColor: '#FCA5A5' }}
                >
                  <Siren size={13} style={{ color: 'var(--cvs-status-red)' }} />
                  <span>SOS</span>
                </button>
              </div>
            </div>

            {/* Sunglasses Phone Filter Toggle (Default ON) */}
            <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <strong style={{ fontSize: '0.78rem', color: 'var(--cvs-text-primary)' }}>Sunglasses Phone False-Positive Filter:</strong>
                <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
                  Filters out false phone detections caused by dark sunglasses/frames in the eye-bridge region. Default: ON.
                </p>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(formThresholds.enableSunglassesPhoneFilter)}
                  onChange={(e) => {
                    const updated = { ...formThresholds, enableSunglassesPhoneFilter: e.target.checked };
                    setFormThresholds(updated);
                    fleetStore.updateThresholds({ enableSunglassesPhoneFilter: e.target.checked });
                  }}
                  style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: 'var(--cvs-primary)' }}
                />
                <span>Enable Sunglasses Filter</span>
              </label>
            </div>

            {/* Auxiliary BlazeFace Detector Toggle (Default ON) */}
            <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <strong style={{ fontSize: '0.78rem', color: 'var(--cvs-text-primary)' }}>Auxiliary Face Detector (BlazeFace Fallback):</strong>
                <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
                  Maintains driver face localization under dark sunglasses and 3/4 profiles when 3D face mesh presence drops. Default: ON.
                </p>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(formThresholds.enableBlazeFaceFallback)}
                  onChange={(e) => {
                    const updated = { ...formThresholds, enableBlazeFaceFallback: e.target.checked };
                    setFormThresholds(updated);
                    fleetStore.updateThresholds({ enableBlazeFaceFallback: e.target.checked });
                  }}
                  style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: 'var(--cvs-primary)' }}
                />
                <span>Enable BlazeFace Fallback</span>
              </label>
            </div>

            {/* Passenger Incident Prototype Toggle (Default OFF) */}
            <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <strong style={{ fontSize: '0.78rem', color: 'var(--cvs-text-primary)' }}>Saloon Dynamics / Passenger Incident Detection:</strong>
                <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
                  Prototype - unvalidated. Evaluates passenger motion spikes and torso displacement. Default OFF.
                </p>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(formThresholds.enablePassengerIncidentDetection)}
                  onChange={(e) => {
                    const updated = { ...formThresholds, enablePassengerIncidentDetection: e.target.checked };
                    setFormThresholds(updated);
                    fleetStore.updateThresholds({ enablePassengerIncidentDetection: e.target.checked });
                  }}
                  style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: 'var(--cvs-primary)' }}
                />
                <span>Enable Prototype Incident Monitoring</span>
              </label>
            </div>

            {/* Tamper Test & Reset */}
            <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <strong style={{ fontSize: '0.78rem', color: 'var(--cvs-text-primary)' }}>Blackbox Tamper & State Management:</strong>
                <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
                  Alters record #4 in memory to demonstrate cryptographic verification failure, or resets to seeded baseline.
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleTamperTest}
                  className="btn btn-secondary"
                  style={{ color: 'var(--cvs-status-red)', borderColor: 'rgba(192, 57, 43, 0.3)' }}
                >
                  <ShieldAlert size={14} />
                  <span>Test Blackbox Tampering</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="btn btn-secondary"
                  style={{ color: '#475569' }}
                  title="Remove all simulated events and restore baseline demo metrics"
                >
                  <RotateCcw size={14} />
                  <span>Reset Demo</span>
                </button>

                <button
                  type="button"
                  onClick={handleFullReset}
                  className="btn btn-accent"
                  title="Full rehearsal reset to baseline metrics"
                >
                  <RotateCcw size={14} />
                  <span>Full reset (rehearsal)</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
