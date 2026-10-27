import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Satellite,
  Compass,
  Activity,
  AlertOctagon,
  Volume2,
  VolumeX,
  Crosshair,
  Shield,
  Play,
  Pause,
  RotateCcw,
  Wifi,
  WifiOff,
  Camera,
  RefreshCw,
  Database,
  MapPin,
  Eye,
  EyeOff,
  Smartphone,
  Users,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Zap,
  Radio,
  Sliders,
  Check,
  UserPlus,
  X,
  Gauge,
  Navigation,
} from 'lucide-react';

import sensorEngine, { SensorMode } from '../services/sensors/sensorFusion';
import gisEngine from '../services/engine/offlineGisEngine';
import visionEngine from '../services/vision/visionEngine';
import arbitrationEngine from '../services/engine/arbitrationEngine';
import alertActuator from '../services/engine/alertActuator';
import blackboxStorage from '../services/storage/blackboxStorage';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatSpeed(kmh) {
  return kmh != null && Number.isFinite(kmh) ? Math.round(kmh) : 0;
}

function formatCoord(val, decimals = 5) {
  return val != null && Number.isFinite(val) ? val.toFixed(decimals) : '—';
}

function getSensorModeLabel(mode) {
  switch (mode) {
    case SensorMode.GPS_LOCKED:
      return 'GPS Locked';
    case SensorMode.IMU_DEAD_RECKONING:
      return 'IMU Dead-Reckoning';
    case SensorMode.SIMULATION:
      return 'NH44 Simulation';
    case SensorMode.OFFLINE:
      return 'Sensors Offline';
    default:
      return mode || 'Standby';
  }
}

function getSensorModeBadgeClass(mode) {
  switch (mode) {
    case SensorMode.GPS_LOCKED:
      return 'sensor-badge--gps';
    case SensorMode.IMU_DEAD_RECKONING:
      return 'sensor-badge--dr';
    case SensorMode.SIMULATION:
      return 'sensor-badge--sim';
    default:
      return 'sensor-badge--offline';
  }
}

export default function DriverMobileView({
  selectedVehicle = 'JK02-1234',
  onVehicleChange,
}) {
  // Sensor & Telemetry State
  const [sensorState, setSensorState] = useState(sensorEngine.getState());
  const [gisResult, setGisResult] = useState(null);
  const [gisReady, setGisReady] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [isSimulation, setIsSimulation] = useState(false);
  const [simProgress, setSimProgress] = useState({ index: 0, total: 0, label: '' });
  const [simPaused, setSimPaused] = useState(false);

  // DR countdown in seconds
  const [drCountdown, setDrCountdown] = useState(null);

  // Vision Pipeline State
  const [visionMetrics, setVisionMetrics] = useState(visionEngine.getMetrics());
  const [activeVisionScenario, setActiveVisionScenario] = useState('NORMAL');
  const [cameraFacing, setCameraFacing] = useState('user'); // 'user' or 'environment'
  const [cameraActive, setCameraActive] = useState(false);

  // Alerts & Actuator
  const [activeAlert, setActiveAlert] = useState(null);
  const [soundMuted, setSoundMuted] = useState(false);

  // Network & Outbox Blackbox State
  const [forceOffline, setForceOffline] = useState(blackboxStorage.getForceOffline());
  const [blackboxStats, setBlackboxStats] = useState({
    totalRecords: 0,
    unsyncedCount: 0,
    currentSeqNo: 0,
    lastRecordHash: 'GENESIS_0000000000000000',
    lastSyncTimestamp: null,
  });
  const [recentRecords, setRecentRecords] = useState([]);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [showOutboxDrawer, setShowOutboxDrawer] = useState(false);
  const [showImuDetails, setShowImuDetails] = useState(false);
  const [showVisionDiagnostics, setShowVisionDiagnostics] = useState(false);
  const [showTestingTools, setShowTestingTools] = useState(false);
  const [personalSafetyScore, setPersonalSafetyScore] = useState(92.5);

  // Vehicle & Driver info
  const [vehicleReg, setVehicleReg] = useState(selectedVehicle || 'JK02-1234');
  const [driverName, setDriverName] = useState('Ramesh Kumar');
  const [driverId, setDriverId] = useState(1);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverLicense, setNewDriverLicense] = useState('');
  const [newVehicleReg, setNewVehicleReg] = useState('');
  const [isSubmittingDriver, setIsSubmittingDriver] = useState(false);

  // Video preview element
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gisIntervalRef = useRef(null);
  const heartbeatIntervalRef = useRef(null);

  // Refresh stats
  const refreshStats = useCallback(async () => {
    try {
      const stats = await blackboxStorage.getStats();
      setBlackboxStats(stats);
      const all = await blackboxStorage.getAllViolations();
      if (all && Array.isArray(all)) {
        setRecentRecords(all.slice(-5).reverse());
      }
    } catch (e) {
      // IndexedDB warming up
    }
  }, []);

  // Sync vehicle change
  useEffect(() => {
    if (selectedVehicle && selectedVehicle !== vehicleReg) {
      setVehicleReg(selectedVehicle);
    }
  }, [selectedVehicle, vehicleReg]);

  // Update backend vehicle configuration
  useEffect(() => {
    let currentDid = driverId;
    if (vehicleReg === 'JK01-5678') {
      setDriverName('Tariq Ahmed');
      currentDid = 2;
      setDriverId(2);
      setPersonalSafetyScore(84.0);
    } else if (vehicleReg === 'JK14-9988') {
      setDriverName('Sunita Devi');
      currentDid = 3;
      setDriverId(3);
      setPersonalSafetyScore(98.0);
    } else if (vehicleReg === 'JK02-1234') {
      setDriverName('Ramesh Kumar');
      currentDid = 1;
      setDriverId(1);
      setPersonalSafetyScore(92.5);
    }

    arbitrationEngine.metadata = {
      vehicleRegistration: vehicleReg,
      vehicleId: currentDid,
      driverId: currentDid,
    };
    blackboxStorage.setConfig({
      vehicleRegistration: vehicleReg,
      vehicleId: currentDid,
      driverId: currentDid,
    });
  }, [vehicleReg]);

  // Initialize GIS and Blackbox DB on mount
  useEffect(() => {
    gisEngine.initialize('jk_nh44').then(() => {
      setGisReady(true);
    }).catch((err) => {
      console.warn('[DriverMobileView] GIS init error:', err);
    });

    blackboxStorage.initDb().then(() => {
      refreshStats();
    });

    // Alert actuation listeners
    const unsubAlert = alertActuator.on('alertTriggered', (a) => setActiveAlert(a));
    const unsubDismiss = alertActuator.on('alertDismissed', () => setActiveAlert(null));

    // Violation confirmed
    const unsubConfirmed = arbitrationEngine.on('confirmedViolation', async (record) => {
      alertActuator.playAlert(record);
      const snapshot = visionEngine.generateEvidenceSnapshot(record.violation_type, record.payload_details);
      try {
        await blackboxStorage.recordViolation({
          ...record,
          vehicle_registration: vehicleReg,
          evidence_clip_ref: snapshot,
        });
        refreshStats();
      } catch (err) {
        console.error('[DriverMobileView] Blackbox write error:', err);
      }
    });

    const unsubEscalated = arbitrationEngine.on('escalatedViolation', ({ violationRecord }) => {
      alertActuator.playAlert(violationRecord);
    });

    // Sync events
    const unsubSync = blackboxStorage.on('syncSuccess', () => refreshStats());

    return () => {
      unsubAlert();
      unsubDismiss();
      unsubConfirmed();
      unsubEscalated();
      unsubSync();
    };
  }, [refreshStats, vehicleReg]);

  // Sensor state subscription
  useEffect(() => {
    const unsubState = sensorEngine.on('stateUpdate', (state) => {
      setSensorState(state);
      arbitrationEngine.updateSensorState(state);
      visionEngine.setContext({
        currentLat: state.lat || 33.08415,
        currentLon: state.lon || 75.32612,
        currentSpeed: state.speedKmh || 0,
      });

      // Update DR grace countdown if in IMU dead-reckoning
      if (state.sensorMode === SensorMode.IMU_DEAD_RECKONING && state.drDeadlineMs > 0) {
        const remaining = Math.max(0, Math.ceil((state.drDeadlineMs - Date.now()) / 1000));
        setDrCountdown(remaining);
      } else {
        setDrCountdown(null);
      }
    });

    const unsubHarsh = sensorEngine.on('harshCornering', (ev) => {
      arbitrationEngine.ingestHarshCornering(ev);
    });

    return () => {
      unsubState();
      unsubHarsh();
    };
  }, []);

  // Vision engine listener
  useEffect(() => {
    const unsubVisionCand = visionEngine.on('candidateViolation', (cand) => {
      arbitrationEngine.ingestVisionCandidate(cand);
    });
    const unsubMetrics = visionEngine.on('metricsUpdate', (m) => {
      setVisionMetrics(m);
    });
    return () => {
      unsubVisionCand();
      unsubMetrics();
    };
  }, []);

  // GIS evaluation loop (4 Hz when active)
  useEffect(() => {
    if (isStarted && gisReady) {
      gisIntervalRef.current = setInterval(() => {
        const s = sensorEngine.getState();
        if (s.lat !== 0 && s.lon !== 0) {
          const res = gisEngine.evaluateUpcomingRoad(
            s.lat,
            s.lon,
            s.speedKmh,
            s.heading,
            s.sensorMode,
          );
          setGisResult(res);
          arbitrationEngine.ingestGisEvaluation(res);
        }
      }, 250);
    }
    return () => {
      if (gisIntervalRef.current) clearInterval(gisIntervalRef.current);
    };
  }, [isStarted, gisReady]);

  // Telemetry Heartbeat Sender (Every 2 seconds to /api/telemetry/heartbeat)
  useEffect(() => {
    if (isStarted && !forceOffline) {
      heartbeatIntervalRef.current = setInterval(async () => {
        const s = sensorEngine.getState();
        const v = visionEngine.getMetrics();
        if (s.lat !== 0 && s.lon !== 0) {
          try {
            await fetch('/api/telemetry/heartbeat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                vehicle_registration: vehicleReg,
                lat: s.lat,
                lon: s.lon,
                speed: s.speedKmh || 0,
                heading: s.heading || 0,
                sensor_mode: s.sensorMode || 'GPS_LOCKED',
                driver_id: driverId,
                cabin_occupancy: v.cabinOccupancy || 18,
                active_advisory: activeAlert ? activeAlert.type : null,
              }),
            });
          } catch (e) {
            // Server offline or network deferred
          }
        }
      }, 2000);
    }
    return () => {
      if (heartbeatIntervalRef.current) clearInterval(heartbeatIntervalRef.current);
    };
  }, [isStarted, forceOffline, vehicleReg, activeAlert]);

  // Video element binding for live camera preview
  useEffect(() => {
    if (cameraActive && videoRef.current) {
      const activeStream = visionEngine.getActiveStream();
      if (activeStream && videoRef.current.srcObject !== activeStream) {
        videoRef.current.srcObject = activeStream;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [cameraActive, cameraFacing]);

  // ---------------------------------------------------------------------------
  // Camera Control (WebRTC getUserMedia with Mobile Playback & Error Fallbacks)
  // ---------------------------------------------------------------------------
  const startRealCamera = async (facing = cameraFacing) => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert('WebRTC camera is not supported or requires a secure HTTPS origin (https://10.253.13.215:5173).');
        return false;
      }

      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch (err1) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: facing },
            audio: false,
          });
        } catch (err2) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }

      if (!stream) {
        alert('No camera stream returned. Please check browser permissions.');
        return false;
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        videoRef.current.setAttribute('playsinline', 'true');
        videoRef.current.setAttribute('webkit-playsinline', 'true');
        try {
          await videoRef.current.play();
        } catch (pErr) {
          console.warn('[DriverMobileView] Video direct play deferral:', pErr);
        }
      }

      visionEngine.setLiveStream(stream, videoRef.current, facing);
      setCameraActive(true);
      setIsSimulation(false);
      setIsStarted(true);
      return true;
    } catch (err) {
      console.error('[DriverMobileView] Camera permission/access error:', err);
      alert(`Camera Access Notice: ${err.name || 'Error'} — ${err.message || 'Please enable camera permissions in your browser address bar'}`);
      return false;
    }
  };

  const stopRealCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject;
      if (stream.getTracks) {
        stream.getTracks().forEach((t) => t.stop());
      }
      videoRef.current.srcObject = null;
    }
    visionEngine.stopCameras();
    setCameraActive(false);
  };

  // ---------------------------------------------------------------------------
  // User Actions
  // ---------------------------------------------------------------------------

  const handleRegisterDriver = async (e) => {
    e.preventDefault();
    if (!newDriverName.trim() || !newDriverLicense.trim()) return;
    setIsSubmittingDriver(true);
    try {
      const res = await fetch('/api/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newDriverName.trim(),
          license_number: newDriverLicense.trim().toUpperCase(),
          rolling_safety_score: 100.0,
        }),
      });
      if (res.ok) {
        const savedDriver = await res.json();
        setDriverName(savedDriver.name);
        setDriverId(savedDriver.id);
        setPersonalSafetyScore(savedDriver.rolling_safety_score || 100.0);

        const targetReg = (newVehicleReg.trim() || vehicleReg).toUpperCase();
        await fetch(`/api/vehicles?registration=${encodeURIComponent(targetReg)}&driver_id=${savedDriver.id}`, {
          method: 'POST',
        });

        setVehicleReg(targetReg);
        if (onVehicleChange) onVehicleChange(targetReg);

        arbitrationEngine.metadata = {
          vehicleRegistration: targetReg,
          vehicleId: savedDriver.id,
          driverId: savedDriver.id,
        };
        blackboxStorage.setConfig({
          vehicleRegistration: targetReg,
          vehicleId: savedDriver.id,
          driverId: savedDriver.id,
        });

        setShowDriverModal(false);
        alert(`Driver registered! Shift assigned to ${savedDriver.name} on ${targetReg}.`);
      } else {
        alert('Could not register driver. Please verify backend status.');
      }
    } catch (err) {
      console.error('Driver registration error:', err);
      alert('Error registering driver.');
    } finally {
      setIsSubmittingDriver(false);
    }
  };

  const handleStartShift = async (useSim = false) => {
    alertActuator.unlockAudio();
    arbitrationEngine.startEvaluationLoop();

    if (useSim) {
      setIsSimulation(true);
      sensorEngine.setSimulationMode(true);
      visionEngine.setSimulationMode(true);
      const sim = sensorEngine.getSimulator();
      if (sim) {
        sim.on('waypoint', ({ index, total, waypoint }) => {
          setSimProgress({ index, total, label: waypoint.label });
        });
      }
    } else {
      setIsSimulation(false);
      sensorEngine.setSimulationMode(false);
      await sensorEngine.requestPermissionsAndStart();
      await startRealCamera();
    }

    setIsStarted(true);
  };

  const handleEndShift = () => {
    sensorEngine.stop();
    stopRealCamera();
    arbitrationEngine.stopEvaluationLoop();
    alertActuator.dismissActiveAlert();
    setIsStarted(false);
    setIsSimulation(false);
    setGisResult(null);
  };

  const handleToggleOfflineMode = () => {
    const nextMode = !forceOffline;
    setForceOffline(nextMode);
    blackboxStorage.setForceOffline(nextMode);
  };

  const handleCalibrateMount = () => {
    sensorEngine.calibrateMount();
  };

  const handleTriggerSos = () => {
    alertActuator.unlockAudio();
    arbitrationEngine.triggerSos('DRIVER');
  };

  const handleToggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    alertActuator.updateSettings({ soundEnabled: !next, voiceEnabled: !next });
  };

  const handleSyncOutboxNow = async () => {
    setIsSyncingOutbox(true);
    await blackboxStorage.syncNow();
    await refreshStats();
    setIsSyncingOutbox(false);
  };

  // Switch camera between front and rear
  const handleSwitchCameraFacing = async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    if (cameraActive) {
      stopRealCamera();
      await startRealCamera(nextFacing);
    }
  };

  // Demo injection triggers
  const handleInjectDemo = (infractionType) => {
    alertActuator.unlockAudio();
    if (!isStarted) {
      handleStartShift(true);
    }

    switch (infractionType) {
      case 'OVERSPEED': {
        const sim = sensorEngine.getSimulator();
        if (sim) {
          // Waypoint 5 is the Patnitop Hairpin entry (R=31.8m, safe=27km/h)
          sim.jumpTo(5);
        }
        sensorEngine._state.speedKmh = 56;
        sensorEngine._state.lat = 33.0838;
        sensorEngine._state.lon = 75.3255;
        sensorEngine._emit('stateUpdate', sensorEngine.getState());
        break;
      }
      case 'TUNNEL_DROPOUT': {
        const sim = sensorEngine.getSimulator();
        if (sim) {
          // Waypoint 11 is Chenani Tunnel Entry (GPS drop)
          sim.jumpTo(11);
        } else {
          sensorEngine.setTunnelDeadReckoningMode(true);
        }
        break;
      }
      case 'DROWSINESS':
        setActiveVisionScenario('DROWSINESS');
        visionEngine.simulateScenario('DROWSINESS');
        break;
      case 'PHONE_USE':
        setActiveVisionScenario('PHONE_USE');
        visionEngine.simulateScenario('PHONE_USE');
        break;
      case 'OVERCROWDING':
        setActiveVisionScenario('OVERCROWDING');
        visionEngine.simulateScenario('OVERCROWDING');
        break;
      case 'RESET_NORMAL':
        setActiveVisionScenario('NORMAL');
        visionEngine.simulateScenario('NORMAL');
        if (sensorEngine.getSimulator()) {
          sensorEngine.getSimulator().jumpTo(0);
        }
        break;
      default:
        break;
    }
  };

  // Calculated Speed & Curve Metrics
  const speed = formatSpeed(sensorState.speedKmh);
  const safeSpeed = gisResult?.safeSpeedKmh != null ? Math.round(gisResult.safeSpeedKmh) : null;
  const curveRadius = gisResult?.curveRadius != null ? Math.round(gisResult.curveRadius) : null;
  const distanceToCurve = gisResult?.distanceToCurve != null ? Math.round(gisResult.distanceToCurve) : null;
  const warningDistance = gisResult?.warningDistance != null ? Math.round(gisResult.warningDistance) : 150;
  const riskLevel = gisResult?.riskLevel || 'SAFE';

  // HUD Dynamic Colors
  const isCritical = activeAlert?.severity === 'CRITICAL' || riskLevel === 'CRITICAL';
  const isAdvisory = activeAlert?.severity === 'ADVISORY' || riskLevel === 'ADVISORY';

  const hudBorderColor = isCritical
    ? 'var(--cvs-critical)'
    : isAdvisory
    ? 'var(--cvs-advisory)'
    : 'var(--glass-border)';

  const hudGlowClass = isCritical
    ? 'animate-pulse-red'
    : isAdvisory
    ? 'animate-pulse-amber'
    : '';

  const actualSpeedColor =
    safeSpeed != null && speed > safeSpeed + 15
      ? 'var(--cvs-critical)'
      : safeSpeed != null && speed > safeSpeed + 5
      ? 'var(--cvs-advisory)'
      : 'var(--cvs-safe)';

  return (
    <div
      className={`driver-hud-container ${hudGlowClass}`}
      style={{
        minHeight: '100%',
        padding: '16px',
        maxWidth: '1280px',
        margin: '0 auto',
        border: `1.5px solid ${hudBorderColor}`,
        borderRadius: '16px',
        background: 'var(--cvs-bg-surface)',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)',
        transition: 'border-color 0.3s ease, box-shadow 0.3s ease',
      }}
    >
      {/* ====================================================================
          1. Shift Header & Hardware Status Bar (SRS 10.1)
          ==================================================================== */}
      <header
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          marginBottom: '12px',
          paddingBottom: '10px',
          borderBottom: '1px solid var(--glass-border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Shield size={20} style={{ color: 'var(--cvs-accent-cyan)' }} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <select
                  value={vehicleReg}
                  onChange={(e) => {
                    setVehicleReg(e.target.value);
                    if (onVehicleChange) onVehicleChange(e.target.value);
                  }}
                  style={{
                    background: 'var(--cvs-bg-elevated)',
                    color: 'var(--cvs-text-primary)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '6px',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    padding: '2px 6px',
                    cursor: 'pointer',
                  }}
                >
                  <option value="JK02-1234">JK02-1234 (Jammu)</option>
                  <option value="JK01-5678">JK01-5678 (Srinagar)</option>
                  <option value="JK14-9988">JK14-9988 (Udhampur)</option>
                </select>
                <span
                  style={{
                    fontSize: '0.65rem',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: 'rgba(34, 211, 238, 0.15)',
                    color: 'var(--cvs-accent-cyan)',
                    fontWeight: 600,
                  }}
                >
                  Score: {personalSafetyScore.toFixed(0)}
                </span>
              </div>
              <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-secondary)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>Driver: <strong style={{ color: 'var(--cvs-text-primary)' }}>{driverName}</strong></span>
                <button
                  onClick={() => setShowDriverModal(true)}
                  style={{
                    background: 'rgba(245, 158, 11, 0.15)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: '#fbbf24',
                    borderRadius: '4px',
                    padding: '1px 6px',
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                  title="Register new driver profile or change assigned vehicle"
                >
                  <UserPlus size={10} />
                  <span>Register / Change</span>
                </button>
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {/* Audio warning mute */}
            <button
              onClick={handleToggleSound}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--glass-border)',
                borderRadius: '8px',
                padding: '6px',
                color: soundMuted ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
                cursor: 'pointer',
              }}
              title={soundMuted ? 'Unmute Audio Warning System' : 'Mute Voice Warnings'}
            >
              {soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            {/* Network Mode Toggle (Online vs Force Offline) */}
            <button
              onClick={handleToggleOfflineMode}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 8px',
                borderRadius: '8px',
                fontSize: '0.68rem',
                fontWeight: 700,
                border: forceOffline
                  ? '1px solid var(--cvs-advisory)'
                  : '1px solid rgba(16, 185, 129, 0.4)',
                background: forceOffline
                  ? 'rgba(245, 158, 11, 0.2)'
                  : 'rgba(16, 185, 129, 0.15)',
                color: forceOffline ? 'var(--cvs-advisory)' : 'var(--cvs-safe)',
                cursor: 'pointer',
              }}
              title="Toggle network connectivity to test Outbox queueing"
            >
              {forceOffline ? <WifiOff size={13} /> : <Wifi size={13} />}
              {forceOffline ? 'Offline Mode' : 'Online'}
            </button>
          </div>
        </div>

        {/* Live Hardware Status Pills */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
          {/* Sensor Mode Pill with DR grace countdown */}
          <div className={`sensor-badge ${getSensorModeBadgeClass(sensorState.sensorMode)}`} style={{ flex: 1, justifyContent: 'center' }}>
            <span className="dot" />
            <span>{getSensorModeLabel(sensorState.sensorMode)}</span>
            {drCountdown != null && (
              <span
                style={{
                  marginLeft: '4px',
                  background: 'rgba(0,0,0,0.3)',
                  padding: '1px 5px',
                  borderRadius: '10px',
                  fontSize: '0.65rem',
                  fontFamily: 'var(--font-mono)',
                  color: 'white',
                }}
              >
                {drCountdown}s grace
              </span>
            )}
          </div>

          {/* Camera FPS indicator */}
          <div
            style={{
              padding: '3px 8px',
              borderRadius: '100px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--glass-border)',
              fontSize: '0.68rem',
              color: 'var(--cvs-text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontFamily: 'var(--font-mono)',
            }}
          >
            <Camera size={11} style={{ color: 'var(--cvs-accent-cyan)' }} />
            <span>{visionMetrics.fps || 30} FPS</span>
          </div>

          {/* Shift Control Button */}
          {isStarted ? (
            <button
              onClick={handleEndShift}
              className="btn btn-ghost"
              style={{ padding: '4px 10px', fontSize: '0.7rem', color: 'var(--cvs-critical)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
            >
              End Shift
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                onClick={() => handleStartShift(false)}
                className="btn btn-primary"
                style={{ padding: '4px 8px', fontSize: '0.68rem' }}
              >
                Start Live
              </button>
              <button
                onClick={() => handleStartShift(true)}
                className="btn btn-ghost"
                style={{ padding: '4px 8px', fontSize: '0.68rem' }}
              >
                Simulate
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ====================================================================
          Active Alert Banner (Advisory / Critical)
          ==================================================================== */}
      {activeAlert && (
        <div
          className={`glass-card ${activeAlert.severity === 'CRITICAL' ? 'animate-pulse-red' : 'animate-pulse-amber'}`}
          style={{
            padding: '10px 14px',
            marginBottom: '10px',
            borderColor: activeAlert.severity === 'CRITICAL' ? 'var(--cvs-critical)' : 'var(--cvs-advisory)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            background: activeAlert.severity === 'CRITICAL' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.15)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertOctagon
              size={22}
              style={{
                color: activeAlert.severity === 'CRITICAL' ? 'var(--cvs-critical)' : 'var(--cvs-advisory)',
                flexShrink: 0,
              }}
            />
            <div>
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  color: activeAlert.severity === 'CRITICAL' ? 'var(--cvs-critical)' : 'var(--cvs-advisory)',
                }}
              >
                {activeAlert.severity}: {activeAlert.type.replace('_', ' ')}
              </span>
              <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-primary)', marginTop: '2px' }}>
                {activeAlert.type === 'OVERSPEED_CURVE'
                  ? `Speed ${formatSpeed(activeAlert.record.speed_actual)} km/h exceeds safe curve limit (${formatSpeed(activeAlert.record.speed_safe)} km/h). Please slow down.`
                  : activeAlert.type === 'DROWSINESS'
                  ? 'Signs of fatigue/drowsiness detected! Please pull over safely and take a rest break.'
                  : activeAlert.type === 'DISTRACTION'
                  ? 'Eyes off the road! Please keep your attention focused forward.'
                  : activeAlert.type === 'PHONE_USE'
                  ? 'Mobile phone use detected! Please keep both hands on the wheel.'
                  : activeAlert.type === 'OVERCROWDING'
                  ? 'Cabin exceeds permitted legal passenger limit!'
                  : 'Emergency alert registered.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => alertActuator.dismissActiveAlert()}
            className="btn btn-ghost"
            style={{ padding: '4px 8px', fontSize: '0.65rem' }}
          >
            Dismiss
          </button>
        </div>
      )}

            {/* Responsive Cockpit Layout: Auto-stacks on Mobile, Wide 2-Column on Laptop/Desktop */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px', alignItems: 'start', marginBottom: '14px' }}>
        {/* ==================================================================
            LEFT COLUMN: Speed, Road Advisory & Vehicle Stability
            ================================================================== */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Card 1: Primary Speed & Curve Advisory Card */}
          <div
            className="glass-card"
            style={{
              padding: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Gauge size={18} style={{ color: 'var(--cvs-accent-amber)' }} />
                <span style={{ fontSize: '0.88rem', fontWeight: 800 }}>Driving Speed & Curve Guidance</span>
              </div>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '12px',
                  background: isCritical
                    ? 'rgba(244, 63, 94, 0.15)'
                    : isAdvisory
                    ? 'rgba(245, 158, 11, 0.15)'
                    : 'rgba(16, 185, 129, 0.15)',
                  color: isCritical
                    ? 'var(--cvs-critical)'
                    : isAdvisory
                    ? 'var(--cvs-advisory)'
                    : 'var(--cvs-safe)',
                  border: `1px solid ${
                    isCritical
                      ? 'rgba(244, 63, 94, 0.3)'
                      : isAdvisory
                      ? 'rgba(245, 158, 11, 0.3)'
                      : 'rgba(16, 185, 129, 0.3)'
                  }`,
                }}
              >
                {isCritical ? 'OVERSPEED' : isAdvisory ? 'CAUTION' : 'SPEED NORMAL'}
              </span>
            </div>

            {/* Speeds Row: Current Speed + Recommended Speed Limit */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: '16px', padding: '6px 0' }}>
              {/* Actual Speed */}
              <div style={{ textAlign: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '4px' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '3.6rem',
                      fontWeight: 900,
                      color: actualSpeedColor,
                      lineHeight: 1,
                    }}
                  >
                    {speed}
                  </span>
                  <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--cvs-text-muted)' }}>KM/H</span>
                </div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-secondary)', marginTop: '4px', fontWeight: 600 }}>
                  CURRENT DRIVING SPEED
                </p>
              </div>

              {/* Speed Limit Road Badge */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <div
                  style={{
                    width: '82px',
                    height: '82px',
                    borderRadius: '50%',
                    background: 'var(--cvs-bg-elevated)',
                    border: `3px solid ${isCritical ? 'var(--cvs-critical)' : isAdvisory ? 'var(--cvs-advisory)' : 'var(--cvs-safe)'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '1.8rem',
                      fontWeight: 900,
                      color: isCritical ? 'var(--cvs-critical)' : isAdvisory ? 'var(--cvs-advisory)' : 'var(--cvs-safe)',
                      lineHeight: 1,
                    }}
                  >
                    {safeSpeed != null ? safeSpeed : '50'}
                  </span>
                  <span style={{ fontSize: '0.52rem', fontWeight: 800, color: 'var(--cvs-text-muted)', letterSpacing: '0.04em' }}>
                    LIMIT KM/H
                  </span>
                </div>
                <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>
                  {curveRadius != null ? `Curve R=${curveRadius}m` : 'Straight Road'}
                </span>
              </div>
            </div>

            {/* Glanceable Road Guidance Status Ribbon */}
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '10px',
                background: isCritical
                  ? 'rgba(244, 63, 94, 0.12)'
                  : isAdvisory
                  ? 'rgba(245, 158, 11, 0.12)'
                  : 'rgba(16, 185, 129, 0.1)',
                border: `1px solid ${
                  isCritical
                    ? 'rgba(244, 63, 94, 0.3)'
                    : isAdvisory
                    ? 'rgba(245, 158, 11, 0.3)'
                    : 'rgba(16, 185, 129, 0.25)'
                }`,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Navigation
                size={16}
                style={{
                  color: isCritical
                    ? 'var(--cvs-critical)'
                    : isAdvisory
                    ? 'var(--cvs-advisory)'
                    : 'var(--cvs-safe)',
                  flexShrink: 0,
                }}
              />
              <div>
                <p style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                  {isCritical
                    ? `Speed Exceeds Safe Curve Limit (${safeSpeed} km/h)! Reduce speed now.`
                    : isAdvisory
                    ? `Upcoming Bend Ahead in ${distanceToCurve || 240}m. Maintain under ${safeSpeed} km/h.`
                    : 'Driving at Safe Speed. NH-44 Highway conditions clear.'}
                </p>
                <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                  {gisResult?.curveName || 'NH-44 Jammu • Patnitop Circular Corridor'}
                </span>
              </div>
            </div>

            {/* Distance Countdown Bar */}
            {distanceToCurve != null && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', marginBottom: '4px' }}>
                  <span style={{ color: 'var(--cvs-text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <MapPin size={11} style={{ color: 'var(--cvs-accent-amber)' }} />
                    <span>Distance to Curve:</span>
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--cvs-accent-amber)' }}>
                    {distanceToCurve} meters
                  </span>
                </div>
                <div
                  style={{
                    width: '100%',
                    height: '6px',
                    background: 'var(--cvs-bg-elevated)',
                    borderRadius: '3px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      background: isCritical
                        ? 'var(--cvs-critical)'
                        : isAdvisory
                        ? 'var(--cvs-advisory)'
                        : 'var(--cvs-safe)',
                      width: `${Math.max(5, Math.min(100, (1 - distanceToCurve / Math.max(warningDistance, 250)) * 100))}%`,
                      transition: 'width 0.2s ease',
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Vehicle Dynamics & Motion Stability */}
          <div className="glass-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Activity size={16} style={{ color: 'var(--cvs-accent-amber)' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 800 }}>Vehicle Dynamics & Stability</span>
              </div>
              <button
                type="button"
                onClick={handleCalibrateMount}
                className="btn btn-ghost"
                style={{ padding: '3px 8px', fontSize: '0.65rem' }}
                title="Zero-out dashboard mount orientation tilt"
              >
                <Crosshair size={11} /> Calibrate Mount
              </button>
            </div>

            {/* Intuitive Stability Status Bar */}
            <div
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                background: sensorState.harshCornering ? 'rgba(244, 63, 94, 0.12)' : 'rgba(16, 185, 129, 0.1)',
                border: `1px solid ${sensorState.harshCornering ? 'rgba(244, 63, 94, 0.3)' : 'rgba(16, 185, 129, 0.25)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <p style={{ fontSize: '0.75rem', fontWeight: 700 }}>
                  {sensorState.harshCornering ? '⚠ Harsh Cornering Force Detected' : '✓ Cornering Stability: Smooth & Balanced'}
                </p>
                <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>
                  Lateral Force: {(sensorState.lateralAccel / 9.81).toFixed(2)}g (Safe limit: 0.30g)
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  color: sensorState.harshCornering ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
                }}
              >
                {sensorState.harshCornering ? 'HARSH TURN' : 'STABLE'}
              </span>
            </div>

            {/* Detailed Sensor Telemetry (Collapsible) */}
            <div>
              <button
                type="button"
                onClick={() => setShowImuDetails(!showImuDetails)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--cvs-text-muted)',
                  fontSize: '0.68rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 0',
                }}
              >
                <span>{showImuDetails ? '▲ Hide Sensor Angles' : '▼ View Gyroscope Angles & Telemetry'}</span>
              </button>

              {showImuDetails && (
                <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--glass-border)', fontSize: '0.65rem', fontFamily: 'var(--font-mono)', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px' }}>
                  <div style={{ background: 'rgba(255,255,255,0.02)', padding: '4px 6px', borderRadius: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Yaw Rate: </span>
                    <span>{sensorState.gyroAlpha?.toFixed(1) || '0.0'}°/s</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', padding: '4px 6px', borderRadius: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Pitch / Roll: </span>
                    <span>{sensorState.pitch?.toFixed(0)}° / {sensorState.roll?.toFixed(0)}°</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', padding: '4px 6px', borderRadius: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>GPS Accuracy: </span>
                    <span>{sensorState.accuracy ? `${Math.round(sensorState.accuracy)}m` : 'Dead-Reckoning'}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', padding: '4px 6px', borderRadius: '4px' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Heading: </span>
                    <span>{sensorState.heading?.toFixed(0) || '0'}° N</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ==================================================================
            RIGHT COLUMN: Driver Face & Cabin Safety, Trip Log & SOS
            ================================================================== */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Card 3: Driver Attention & Cabin Occupancy Monitor */}
          <div className="glass-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Camera size={16} style={{ color: 'var(--cvs-accent-amber)' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 800 }}>Driver Attention & Cabin Monitor</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (cameraActive) {
                      stopRealCamera();
                    } else {
                      startRealCamera();
                    }
                  }}
                  className="btn"
                  style={{
                    padding: '3px 10px',
                    fontSize: '0.65rem',
                    borderRadius: '6px',
                    border: '1px solid',
                    borderColor: cameraActive ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
                    background: cameraActive ? 'rgba(244, 63, 94, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                    color: cameraActive ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
                    cursor: 'pointer',
                    fontWeight: 700,
                  }}
                >
                  {cameraActive ? '■ Stop Camera' : '● Start Camera'}
                </button>

                <button
                  type="button"
                  onClick={handleSwitchCameraFacing}
                  className="btn btn-ghost"
                  style={{ padding: '3px 8px', fontSize: '0.65rem' }}
                  title="Switch between front selfie and rear cabin camera"
                >
                  {cameraFacing === 'user' ? 'Selfie (DMS)' : 'Cabin / Road'}
                </button>
              </div>
            </div>

            {/* Video Preview Box */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '160px',
                borderRadius: '12px',
                overflow: 'hidden',
                background: '#11141a',
                border: '1px solid var(--glass-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: cameraActive ? 'block' : 'none',
                }}
              />

              {cameraActive && (
                <div
                  style={{
                    position: 'absolute',
                    top: '8px',
                    left: '8px',
                    background: 'rgba(0, 0, 0, 0.65)',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    fontSize: '0.62rem',
                    color: 'var(--cvs-safe)',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--cvs-safe)' }} />
                  Live Monitor Active ({cameraFacing === 'user' ? 'Driver Face' : 'Cabin'})
                </div>
              )}

              {!cameraActive && (
                <div style={{ textAlign: 'center', padding: '12px' }}>
                  <Camera size={28} style={{ margin: '0 auto 6px', color: 'var(--cvs-accent-amber)', opacity: 0.8 }} />
                  <p style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--cvs-text-primary)' }}>Camera Inactive</p>
                  <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>
                    Tap below to open your phone camera for driver face and cabin safety
                  </p>
                  <button
                    type="button"
                    onClick={() => startRealCamera()}
                    className="btn btn-primary"
                    style={{ marginTop: '8px', padding: '6px 14px', fontSize: '0.72rem', cursor: 'pointer' }}
                  >
                    ● Turn On {cameraFacing === 'user' ? 'Front (Driver Face)' : 'Rear (Cabin)'} Camera
                  </button>
                </div>
              )}
            </div>

            {/* Status 1: Driver Attention */}
            <div
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                background: visionMetrics.isDrowsy || visionMetrics.isDistracted || visionMetrics.phoneDetected
                  ? 'rgba(244, 63, 94, 0.12)'
                  : 'rgba(16, 185, 129, 0.1)',
                border: `1px solid ${
                  visionMetrics.isDrowsy || visionMetrics.isDistracted || visionMetrics.phoneDetected
                    ? 'rgba(244, 63, 94, 0.3)'
                    : 'rgba(16, 185, 129, 0.25)'
                }`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: visionMetrics.isDrowsy || visionMetrics.isDistracted || visionMetrics.phoneDetected
                      ? 'var(--cvs-critical)'
                      : 'var(--cvs-safe)',
                  }}
                />
                <div>
                  <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    {visionMetrics.isDrowsy
                      ? '⚠ Fatigue Warning: Driver Appears Drowsy'
                      : visionMetrics.isDistracted
                      ? '⚠ Attention Alert: Eyes Off the Road'
                      : visionMetrics.phoneDetected
                      ? '⚠ Handheld Phone in Use'
                      : '✓ Driver Attention: Alert & Focused on Road'}
                  </p>
                  <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>
                    {visionMetrics.isDrowsy
                      ? 'Prolonged eye closure detected. Take a break.'
                      : visionMetrics.isDistracted
                      ? 'Maintain forward driving gaze.'
                      : visionMetrics.phoneDetected
                      ? 'Keep both hands on steering wheel.'
                      : 'Real-time driver monitoring active'}
                  </span>
                </div>
              </div>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  color: visionMetrics.isDrowsy || visionMetrics.isDistracted || visionMetrics.phoneDetected
                    ? 'var(--cvs-critical)'
                    : 'var(--cvs-safe)',
                }}
              >
                {visionMetrics.isDrowsy || visionMetrics.isDistracted || visionMetrics.phoneDetected ? 'CAUTION' : 'CLEAR'}
              </span>
            </div>

            {/* Status 2: Cabin Capacity */}
            <div
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                background: visionMetrics.isOvercrowded ? 'rgba(244, 63, 94, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                border: `1px solid ${visionMetrics.isOvercrowded ? 'rgba(244, 63, 94, 0.3)' : 'var(--glass-border)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={16} style={{ color: visionMetrics.isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-safe)' }} />
                <div>
                  <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    Cabin Occupancy: {visionMetrics.cabinOccupancy} / 32 Passengers
                  </p>
                  <span style={{ fontSize: '0.62rem', color: visionMetrics.isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-text-muted)' }}>
                    {visionMetrics.isOvercrowded ? '⚠ Exceeds maximum legal seat capacity' : `✓ ${Math.max(0, 32 - visionMetrics.cabinOccupancy)} passenger seats open`}
                  </span>
                </div>
              </div>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  color: visionMetrics.isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
                }}
              >
                {visionMetrics.isOvercrowded ? 'OVERCROWDED' : 'NORMAL'}
              </span>
            </div>

            {/* Collapsible Vision Diagnostics */}
            <div>
              <button
                type="button"
                onClick={() => setShowVisionDiagnostics(!showVisionDiagnostics)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--cvs-text-muted)',
                  fontSize: '0.68rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 0',
                }}
              >
                <span>{showVisionDiagnostics ? '▲ Hide Camera Telemetry' : '▼ View Computer Vision Telemetry (EAR/MAR/Angles)'}</span>
              </button>

              {showVisionDiagnostics && (
                <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--glass-border)', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', fontSize: '0.65rem' }}>
                  <div style={{ padding: '6px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.02)', textAlign: 'center' }}>
                    <p style={{ color: 'var(--cvs-text-muted)', fontSize: '0.58rem' }}>Eye Aspect (EAR)</p>
                    <p style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{visionMetrics.ear?.toFixed(2)}</p>
                  </div>
                  <div style={{ padding: '6px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.02)', textAlign: 'center' }}>
                    <p style={{ color: 'var(--cvs-text-muted)', fontSize: '0.58rem' }}>Mouth Aspect (MAR)</p>
                    <p style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{visionMetrics.mar?.toFixed(2)}</p>
                  </div>
                  <div style={{ padding: '6px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.02)', textAlign: 'center' }}>
                    <p style={{ color: 'var(--cvs-text-muted)', fontSize: '0.58rem' }}>Head Yaw</p>
                    <p style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{visionMetrics.headPose?.yaw?.toFixed(0)}°</p>
                  </div>
                  <div style={{ padding: '6px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.02)', textAlign: 'center' }}>
                    <p style={{ color: 'var(--cvs-text-muted)', fontSize: '0.58rem' }}>Phone State</p>
                    <p style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: visionMetrics.phoneDetected ? 'var(--cvs-critical)' : 'var(--cvs-safe)' }}>
                      {visionMetrics.phoneDetected ? 'Detected' : 'Clear'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 4: Trip Security & Blackbox Ledger */}
          <div className="glass-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Database size={16} style={{ color: 'var(--cvs-safe)' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 800 }}>Trip Security & Fleet Sync</span>
              </div>
              <button
                type="button"
                onClick={handleSyncOutboxNow}
                disabled={isSyncingOutbox || forceOffline}
                className="btn btn-ghost"
                style={{ padding: '3px 8px', fontSize: '0.65rem' }}
              >
                <RefreshCw size={11} className={isSyncingOutbox ? 'animate-spin' : ''} />
                <span>{isSyncingOutbox ? 'Syncing…' : 'Sync Now'}</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '8px', fontSize: '0.72rem' }}>
              <span>{blackboxStats.totalRecords} Security Events Chained</span>
              <span style={{ color: blackboxStats.unsyncedCount > 0 ? 'var(--cvs-advisory)' : 'var(--cvs-safe)', fontWeight: 700 }}>
                {blackboxStats.unsyncedCount > 0 ? `${blackboxStats.unsyncedCount} Queued` : '✓ All Synced'}
              </span>
            </div>
          </div>

          {/* Card 5: Emergency Driver SOS */}
          <div>
            <button
              type="button"
              onClick={handleTriggerSos}
              className="btn btn-danger"
              style={{
                width: '100%',
                padding: '14px',
                fontSize: '0.95rem',
                fontWeight: 800,
                letterSpacing: '0.04em',
                borderRadius: '12px',
                boxShadow: '0 4px 18px rgba(244, 63, 94, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: 'pointer',
              }}
            >
              <AlertOctagon size={20} />
              EMERGENCY DRIVER SOS BEACON
            </button>
          </div>
        </div>
      </div>

      {/* ====================================================================
          Demonstration & Scenario Testing (Expandable Viva / Evaluator Drawer)
          ==================================================================== */}
      <div className="glass-card-sm" style={{ padding: '12px', marginTop: '8px' }}>
        <button
          type="button"
          onClick={() => setShowTestingTools(!showTestingTools)}
          style={{
            width: '100%',
            background: 'none',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: 'var(--cvs-text-primary)',
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Zap size={14} style={{ color: 'var(--cvs-accent-amber)' }} />
            <span>Scenario Testing & Evaluator Demonstration Tools</span>
          </span>
          <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
            {showTestingTools ? '▲ Close Testing Tools' : '▼ Expand Test Violations'}
          </span>
        </button>

        {showTestingTools && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--glass-border)' }}>
            <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', marginBottom: '8px' }}>
              Trigger real-world road and driver safety scenarios to evaluate detection and alerts:
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '6px' }}>
              <button
                type="button"
                onClick={() => handleInjectDemo('OVERSPEED')}
                className="btn btn-ghost"
                style={{ padding: '8px 6px', fontSize: '0.68rem', borderColor: 'rgba(239, 68, 68, 0.4)' }}
              >
                🏎️ Curve Overspeed
              </button>
              <button
                type="button"
                onClick={() => handleInjectDemo('TUNNEL_DROPOUT')}
                className="btn btn-ghost"
                style={{ padding: '8px 6px', fontSize: '0.68rem', borderColor: 'rgba(139, 92, 246, 0.4)' }}
              >
                🚇 GPS Tunnel (Dead-Reckoning)
              </button>
              <button
                type="button"
                onClick={() => handleInjectDemo('DROWSINESS')}
                className="btn btn-ghost"
                style={{ padding: '8px 6px', fontSize: '0.68rem', borderColor: activeVisionScenario === 'DROWSINESS' ? 'var(--cvs-critical)' : 'var(--glass-border)' }}
              >
                😴 Driver Drowsiness
              </button>
              <button
                type="button"
                onClick={() => handleInjectDemo('PHONE_USE')}
                className="btn btn-ghost"
                style={{ padding: '8px 6px', fontSize: '0.68rem', borderColor: activeVisionScenario === 'PHONE_USE' ? 'var(--cvs-critical)' : 'var(--glass-border)' }}
              >
                📱 Handheld Phone
              </button>
              <button
                type="button"
                onClick={() => handleInjectDemo('OVERCROWDING')}
                className="btn btn-ghost"
                style={{ padding: '8px 6px', fontSize: '0.68rem', borderColor: activeVisionScenario === 'OVERCROWDING' ? 'var(--cvs-critical)' : 'var(--glass-border)' }}
              >
                👥 Overcrowding
              </button>
              <button
                type="button"
                onClick={() => handleInjectDemo('RESET_NORMAL')}
                className="btn btn-ghost"
                style={{ padding: '8px 6px', fontSize: '0.68rem', color: 'var(--cvs-safe)', borderColor: 'rgba(16, 185, 129, 0.4)' }}
              >
                ✓ Reset to Normal
              </button>
            </div>
          </div>
        )}
      </div>


      {/* Footer info */}
      <div style={{ textAlign: 'center', marginTop: '10px', fontSize: '0.6rem', color: 'var(--cvs-text-muted)' }}>
        Commercial Transport Safety Companion • Real-Time Highway Assistance Active
      </div>
      {/* Driver Registration Modal */}
      {showDriverModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '16px',
          }}
        >
          <div
            className="glass-card"
            style={{
              width: '100%',
              maxWidth: '380px',
              padding: '20px',
              borderRadius: '16px',
              border: '1px solid var(--glass-border)',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.9)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserPlus size={18} style={{ color: 'var(--cvs-accent-cyan)' }} />
                <h3 style={{ fontSize: '0.95rem', fontWeight: 800 }}>New Driver Registration</h3>
              </div>
              <button
                onClick={() => setShowDriverModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--cvs-text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRegisterDriver} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Driver Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Enter driver name (e.g. Rajesh Kumar)"
                  value={newDriverName}
                  onChange={(e) => setNewDriverName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid var(--glass-border)',
                    color: 'var(--cvs-text-primary)',
                    fontSize: '0.8rem',
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Commercial Driving License No.
                </label>
                <input
                  type="text"
                  required
                  placeholder="Enter license no. (e.g. DL-01-2026-0001)"
                  value={newDriverLicense}
                  onChange={(e) => setNewDriverLicense(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid var(--glass-border)',
                    color: 'var(--cvs-text-primary)',
                    fontSize: '0.8rem',
                    textTransform: 'uppercase',
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Assigned Vehicle Plate (Registration)
                </label>
                <input
                  type="text"
                  placeholder="Enter vehicle plate (e.g. JK02-1234)"
                  value={newVehicleReg}
                  onChange={(e) => setNewVehicleReg(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid var(--glass-border)',
                    color: 'var(--cvs-text-primary)',
                    fontSize: '0.8rem',
                    textTransform: 'uppercase',
                  }}
                />
              </div>

              <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowDriverModal(false)}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid var(--glass-border)',
                    color: 'var(--cvs-text-secondary)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDriver}
                  style={{
                    flex: 2,
                    padding: '8px',
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                    border: 'none',
                    color: 'white',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 2px 10px rgba(245, 158, 11, 0.35)',
                  }}
                >
                  {isSubmittingDriver ? 'Registering…' : 'Register & Assign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
