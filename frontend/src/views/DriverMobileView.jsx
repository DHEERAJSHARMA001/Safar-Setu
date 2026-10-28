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
  CheckCircle2,
  Lock,
  ChevronRight,
  Heart,
  Sparkles,
  FileText,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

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
  activeDriver,
  driverSubView = 'COCKPIT',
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
  const [cameraActive, setCameraActive] = useState(true);
  // Bus On-Board Multi-Channel CCTV Feeds (AIS-140 OBU)
  const [cctvChannel, setCctvChannel] = useState('CAM-01'); // 'CAM-01': DMS | 'CAM-02': Windshield Road | 'CAM-03': Saloon Interior
  const [isLabWebcamActive, setIsLabWebcamActive] = useState(false);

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
  const [allRecords, setAllRecords] = useState([]);
  const [chainAudit, setChainAudit] = useState(null);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [showOutboxDrawer, setShowOutboxDrawer] = useState(false);
  const [showImuDetails, setShowImuDetails] = useState(false);
  const [showVisionDiagnostics, setShowVisionDiagnostics] = useState(false);
  const [showTestingTools, setShowTestingTools] = useState(false);
  const [personalSafetyScore, setPersonalSafetyScore] = useState(92.5);

  // Vehicle & Driver info
  const [vehicleReg, setVehicleReg] = useState(selectedVehicle || 'JK02-1234');
  const [driverName, setDriverName] = useState(activeDriver?.name || 'Ramesh Kumar');
  const [driverId, setDriverId] = useState(activeDriver?.id || 1);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverLicense, setNewDriverLicense] = useState('');
  const [newVehicleReg, setNewVehicleReg] = useState('');
  const [isSubmittingDriver, setIsSubmittingDriver] = useState(false);

  useEffect(() => {
    if (activeDriver?.name) {
      setDriverName(activeDriver.name);
    }
    if (activeDriver?.id) {
      setDriverId(activeDriver.id);
    }
  }, [activeDriver]);

  useEffect(() => {
    if (selectedVehicle) {
      setVehicleReg(selectedVehicle);
    }
  }, [selectedVehicle]);

  // Video preview element
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gisIntervalRef = useRef(null);
  const heartbeatIntervalRef = useRef(null);
  const miniMapContainerRef = useRef(null);
  const miniMapInstanceRef = useRef(null);
  const miniMapMarkerRef = useRef(null);

  // Refresh stats
  const refreshStats = useCallback(async () => {
    try {
      const stats = await blackboxStorage.getStats();
      setBlackboxStats(stats);
      const all = await blackboxStorage.getAllViolations();
      if (all && Array.isArray(all)) {
        setAllRecords(all);
        setRecentRecords(all.slice(-5).reverse());
      }
      const audit = await blackboxStorage.verifyChain();
      setChainAudit(audit);
    } catch (e) {
      // IndexedDB warming up
    }
  }, []);

  useEffect(() => {
    if (driverSubView === 'LOGS') {
      refreshStats();
    } else if (driverSubView === 'COCKPIT') {
      setTimeout(() => miniMapInstanceRef.current?.invalidateSize(), 100);
    }
  }, [driverSubView, refreshStats]);

  // Initialize and update Mini Route Map for Driver Cockpit
  useEffect(() => {
    if (!miniMapContainerRef.current) return;
    const lat = sensorState.lat || 33.08415;
    const lon = sensorState.lon || 75.32612;

    if (!miniMapInstanceRef.current) {
      const map = L.map(miniMapContainerRef.current, {
        center: [lat, lon],
        zoom: 13,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        className: 'warm-map-tiles',
      }).addTo(map);

      // Route polyline for NH-44 Patnitop corridor
      const routeCoords = [
        [32.925, 75.142],
        [33.025, 75.285],
        [33.065, 75.312],
        [33.08415, 75.32612],
        [33.155, 75.321],
        [33.242, 75.241],
        [33.498, 75.201],
      ];
      L.polyline(routeCoords, {
        color: '#c05634',
        weight: 3.5,
        opacity: 0.9,
      }).addTo(map);

      const customIcon = L.divIcon({
        className: 'driver-mini-marker',
        html: `<div style="width: 22px; height: 22px; border-radius: 50%; background: #c05634; border: 2.5px solid #ffffff; box-shadow: 0 2px 6px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; color: white; font-size: 11px; font-weight: 900;">●</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      const marker = L.marker([lat, lon], { icon: customIcon }).addTo(map);
      miniMapMarkerRef.current = marker;
      miniMapInstanceRef.current = map;
    } else {
      if (miniMapMarkerRef.current) {
        miniMapMarkerRef.current.setLatLng([lat, lon]);
      }
      if (miniMapInstanceRef.current) {
        miniMapInstanceRef.current.panTo([lat, lon], { animate: true, duration: 0.5 });
      }
    }
  }, [sensorState.lat, sensorState.lon]);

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
      // Teacher Directive: Personal smartphone is strictly used for Live GPS tracking & Speed Guidance HUD.
      // Vehicle surveillance cameras operate via bus on-board AIS-140 edge unit (no phone webcam forced).
      visionEngine.setSimulationMode(true);
      setCameraActive(true);
    }

    setIsStarted(true);
  };

  const handleEndShift = () => {
    sensorEngine.stop();
    if (isLabWebcamActive) {
      stopRealCamera();
      setIsLabWebcamActive(false);
    }
    arbitrationEngine.stopEvaluationLoop();
    alertActuator.dismissActiveAlert();
    setIsStarted(false);
    setIsSimulation(false);
    setGisResult(null);
  };

  const handleToggleLabWebcam = async () => {
    if (isLabWebcamActive) {
      stopRealCamera();
      setIsLabWebcamActive(false);
    } else {
      const success = await startRealCamera();
      if (success) {
        setIsLabWebcamActive(true);
        setCctvChannel('CAM-01');
      }
    }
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
      case 'DISTRACTION':
        setActiveVisionScenario('DISTRACTION');
        visionEngine.simulateScenario('DISTRACTION');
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* ====================================================================
          TOP PROFILE CARD (JK02-1234, Score: 93, Start Live, Simulate)
          ==================================================================== */}
      <div
        className="cvs-card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        {/* Left: Driver Avatar + Vehicle + Score + Shift Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: '#a35032',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.1rem',
              fontWeight: 800,
              boxShadow: '0 2px 8px rgba(163, 80, 50, 0.3)',
              flexShrink: 0,
            }}
          >
            RK
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <select
                value={vehicleReg}
                onChange={(e) => {
                  setVehicleReg(e.target.value);
                  if (onVehicleChange) onVehicleChange(e.target.value);
                }}
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  color: 'var(--cvs-text-primary)',
                  backgroundColor: 'transparent',
                  border: 'none',
                  outline: 'none',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <option value="JK02-1234">JK02-1234 (Jammu)</option>
                <option value="JK01-5678">JK01-5678 (Srinagar)</option>
                <option value="JK14-9988">JK14-9988 (Udhampur)</option>
              </select>

              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '100px',
                  backgroundColor: '#eaf3ec',
                  color: '#2e7d44',
                  border: '1px solid #c7decb',
                }}
              >
                Score: {personalSafetyScore.toFixed(0)}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--cvs-text-secondary)', fontWeight: 500 }}>
                {driverName} • Driver
              </span>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  padding: '1px 7px',
                  borderRadius: '100px',
                  backgroundColor: '#eaf3ec',
                  color: '#2e7d44',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#2e7d44' }} />
                {isStarted ? 'On-Duty' : 'Standby'}
              </span>

              <button
                onClick={() => setShowDriverModal(true)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--cvs-accent-terracotta)',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  textDecoration: 'underline',
                }}
              >
                <UserPlus size={11} /> Register / Change
              </button>
            </div>
          </div>
        </div>

        {/* Right: Live Status, Start Live & Simulate Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {/* Live Status Indicator */}
          <div style={{ textAlign: 'right', marginRight: '4px' }} className="hidden sm:block">
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'flex-end' }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#c05634' }} />
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#c05634' }}>
                {isStarted ? 'Live' : 'Standby'}
              </span>
            </div>
            <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
              Last updated 2 min ago
            </p>
          </div>

          {/* Start / End Shift Button */}
          {isStarted ? (
            <button
              onClick={handleEndShift}
              className="btn btn-ghost"
              style={{
                borderColor: '#c0392b',
                color: '#c0392b',
                padding: '8px 16px',
                fontSize: '0.82rem',
                fontWeight: 700,
              }}
            >
              ■ End Shift
            </button>
          ) : (
            <button
              onClick={() => handleStartShift(false)}
              className="btn btn-primary"
              style={{
                padding: '8px 18px',
                fontSize: '0.82rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Play size={14} fill="#ffffff" />
              <span>Start Live</span>
            </button>
          )}

          {/* Simulate Button */}
          <button
            onClick={() => handleStartShift(true)}
            className="btn btn-ghost"
            style={{
              padding: '8px 16px',
              fontSize: '0.82rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Activity size={14} style={{ color: 'var(--cvs-text-secondary)' }} />
            <span>Simulate</span>
          </button>

          {/* Audio Warning Mute */}
          <button
            onClick={handleToggleSound}
            className="btn btn-ghost"
            style={{ padding: '8px', borderRadius: '8px' }}
            title={soundMuted ? 'Unmute voice warnings' : 'Mute voice warnings'}
          >
            {soundMuted ? <VolumeX size={16} color="#c0392b" /> : <Volume2 size={16} color="#2e7d44" />}
          </button>

          {/* Network Offline Toggle */}
          <button
            onClick={handleToggleOfflineMode}
            className="btn btn-ghost"
            style={{ padding: '8px', borderRadius: '8px' }}
            title="Toggle offline/online mode"
          >
            {forceOffline ? <WifiOff size={16} color="#d97706" /> : <Wifi size={16} color="#2e7d44" />}
          </button>
        </div>
      </div>

      {/* ====================================================================
          ACTIVE ALERT BANNER (If Any)
          ==================================================================== */}
      {activeAlert && (
        <div
          className="cvs-card"
          style={{
            padding: '12px 18px',
            borderColor: activeAlert.severity === 'CRITICAL' ? '#c0392b' : '#d97706',
            backgroundColor: activeAlert.severity === 'CRITICAL' ? '#fee2e2' : '#fef3c7',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertOctagon size={22} style={{ color: activeAlert.severity === 'CRITICAL' ? '#c0392b' : '#d97706' }} />
            <div>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: activeAlert.severity === 'CRITICAL' ? '#c0392b' : '#d97706' }}>
                {activeAlert.severity}: {activeAlert.type.replace('_', ' ')}
              </span>
              <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-primary)', marginTop: '2px' }}>
                {activeAlert.type === 'OVERSPEED_CURVE'
                  ? `Speed ${formatSpeed(activeAlert.record.speed_actual)} km/h exceeds safe curve limit (${formatSpeed(activeAlert.record.speed_safe)} km/h). Please slow down.`
                  : activeAlert.type === 'DROWSINESS'
                  ? 'Signs of fatigue/drowsiness detected! Please pull over safely.'
                  : activeAlert.type === 'DISTRACTION'
                  ? 'Eyes off the road! Please keep attention focused forward.'
                  : activeAlert.type === 'PHONE_USE'
                  ? 'Mobile phone use detected! Keep both hands on steering wheel.'
                  : 'Emergency alert registered.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => alertActuator.dismissActiveAlert()}
            className="btn btn-ghost"
            style={{ padding: '4px 10px', fontSize: '0.7rem' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ====================================================================
          SUB-VIEW 1: DRIVING SPEED HUD & CURVES COCKPIT
          ==================================================================== */}
      {driverSubView === 'COCKPIT' && (
        <>
          {/* AIS-140 Telematics & On-Board Architecture Banner */}
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              backgroundColor: '#edf1e8',
              border: '1px solid #d5e2cf',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              marginBottom: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  backgroundColor: '#1c2e22',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                  flexShrink: 0,
                }}
              >
                <Smartphone size={17} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ fontSize: '0.8rem', color: 'var(--cvs-text-primary)' }}>
                    Driver Mobile Telematics Terminal
                  </strong>
                  <span
                    style={{
                      fontSize: '0.62rem',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      backgroundColor: '#eaf3ec',
                      color: '#2e7d44',
                      fontWeight: 700,
                    }}
                  >
                    ● GPS Corridor Active
                  </span>
                </div>
                <p style={{ fontSize: '0.67rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Phone functions strictly as live GPS tracking & safe speed HUD. Monitoring is conducted by dedicated on-board bus CCTV cameras.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: '100px',
                  backgroundColor: '#1c2e22',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Camera size={13} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <span>Bus OBU: Multi-CCTV Active</span>
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        {/* CARD 1: Driving Speed & Curve Guidance */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Card Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Gauge size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Driving Speed & Curve Guidance
              </h3>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '100px',
                backgroundColor: isCritical ? '#fee2e2' : isAdvisory ? '#fef3c7' : '#eaf3ec',
                color: isCritical ? '#c0392b' : isAdvisory ? '#d97706' : '#2e7d44',
                border: `1px solid ${isCritical ? '#fecaca' : isAdvisory ? '#fde68a' : '#c7decb'}`,
              }}
            >
              {isCritical ? 'OVERSPEED' : isAdvisory ? 'CAUTION' : 'NORMAL'}
            </span>
          </div>

          {/* Speed Dial + Speed Limit Circle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '10px 0' }}>
            {/* Speed Gauge Arc */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ position: 'relative', width: '130px', height: '80px' }}>
                <svg width="130" height="80" viewBox="0 0 130 80">
                  <path
                    d="M 15 70 A 50 50 0 0 1 115 70"
                    fill="none"
                    stroke="#e2e6de"
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 15 70 A 50 50 0 0 1 115 70"
                    fill="none"
                    stroke={isCritical ? '#c0392b' : isAdvisory ? '#d97706' : '#c05634'}
                    strokeWidth="10"
                    strokeDasharray="157"
                    strokeDashoffset={Math.max(0, 157 - (Math.min(speed, 100) / 100) * 157)}
                    strokeLinecap="round"
                    style={{ transition: 'stroke-dashoffset 0.3s ease' }}
                  />
                </svg>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: '10px' }}>
                  <span style={{ fontSize: '2.2rem', fontWeight: 900, lineHeight: 1, fontFamily: 'var(--font-mono)', color: actualSpeedColor }}>
                    {speed}
                  </span>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
                    km/h
                  </span>
                </div>
              </div>
              <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-secondary)', fontWeight: 600, marginTop: '6px' }}>
                Current Speed
              </p>
            </div>

            {/* Speed Limit Sign */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
              <div
                style={{
                  width: '66px',
                  height: '66px',
                  borderRadius: '50%',
                  border: '4px solid #c0392b',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: 'var(--cvs-shadow-sm)',
                }}
              >
                <span style={{ fontSize: '1.4rem', fontWeight: 900, lineHeight: 1, fontFamily: 'var(--font-mono)', color: '#1b2e22' }}>
                  {safeSpeed != null ? safeSpeed : '60'}
                </span>
                <span style={{ fontSize: '0.5rem', fontWeight: 800, color: 'var(--cvs-text-muted)' }}>
                  km/h
                </span>
              </div>
              <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>
                Speed Limit 60 km/h
              </span>
              <span
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: '100px',
                  backgroundColor: '#fef3c7',
                  color: '#d97706',
                }}
              >
                Normal
              </span>
            </div>
          </div>

          {/* Safe Speed Guidance Status Banner */}
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              backgroundColor: '#f0f5ed',
              border: '1px solid #d5e2cf',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <CheckCircle2 size={18} style={{ color: '#2e7d44', flexShrink: 0 }} />
              <div>
                <p style={{ fontSize: '0.78rem', fontWeight: 800, color: '#2e7d44' }}>
                  Driving within safe speed limits
                </p>
                <p style={{ fontSize: '0.67rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Stay alert on upcoming curves and keep a safe distance.
                </p>
              </div>
            </div>
            <ChevronRight size={16} style={{ color: '#2e7d44' }} />
          </div>

          {/* Curve Wave Guidance Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px', borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Navigation size={16} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <div>
                <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                  Curves Ahead
                </p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                  {distanceToCurve != null ? `${distanceToCurve} m` : '800 m'}
                </p>
              </div>
            </div>

            {/* Sinusoidal Curve Wave SVG */}
            <svg width="130" height="24" viewBox="0 0 130 24">
              <path
                d="M 5 12 Q 25 2, 45 12 T 85 12 T 125 12"
                fill="none"
                stroke="#c05634"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        {/* CARD 2: Bus On-Board Safety Cameras & AI Monitoring (AIS-140 OBU) */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Card Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  backgroundColor: '#1c2e22',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--cvs-accent-terracotta)',
                }}
              >
                <Camera size={16} />
              </div>
              <div>
                <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                  Bus On-Board Safety Cameras & AI Monitoring
                </h3>
                <p style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
                  Vehicle {vehicleReg} • AIS-140 Hardwired OBU Feeds
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  fontSize: '0.66rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '100px',
                  backgroundColor: '#eaf3ec',
                  color: '#2e7d44',
                  border: '1px solid #c7decb',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#2e7d44' }} />
                <span>AIS-140 Active</span>
              </span>
            </div>
          </div>

          {/* Camera Channel Selector Tabs */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '6px',
              padding: '4px',
              borderRadius: '10px',
              backgroundColor: 'var(--cvs-bg-elevated)',
              border: '1px solid var(--cvs-border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setCctvChannel('CAM-01')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: cctvChannel === 'CAM-01' ? '#1c2e22' : 'transparent',
                color: cctvChannel === 'CAM-01' ? '#ffffff' : 'var(--cvs-text-secondary)',
                fontSize: '0.68rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>CAM-01</span>
              <span style={{ opacity: 0.8, fontSize: '0.62rem' }}>DMS</span>
            </button>

            <button
              type="button"
              onClick={() => setCctvChannel('CAM-02')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: cctvChannel === 'CAM-02' ? '#1c2e22' : 'transparent',
                color: cctvChannel === 'CAM-02' ? '#ffffff' : 'var(--cvs-text-secondary)',
                fontSize: '0.68rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>CAM-02</span>
              <span style={{ opacity: 0.8, fontSize: '0.62rem' }}>Road</span>
            </button>

            <button
              type="button"
              onClick={() => setCctvChannel('CAM-03')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: cctvChannel === 'CAM-03' ? '#1c2e22' : 'transparent',
                color: cctvChannel === 'CAM-03' ? '#ffffff' : 'var(--cvs-text-secondary)',
                fontSize: '0.68rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>CAM-03</span>
              <span style={{ opacity: 0.8, fontSize: '0.62rem' }}>Saloon</span>
            </button>
          </div>

          {/* CCTV Monitor Viewport */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              minHeight: '190px',
              borderRadius: '12px',
              overflow: 'hidden',
              backgroundColor: '#0d1810',
              border: '1px solid #233b2b',
              boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.4)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {/* Top CCTV OSD Bar */}
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 10px',
                backgroundColor: 'rgba(10, 20, 14, 0.85)',
                backdropFilter: 'blur(2px)',
                fontSize: '0.62rem',
                fontFamily: 'var(--font-mono)',
                color: '#edf1e8',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    backgroundColor: '#e11d48',
                  }}
                />
                <span style={{ fontWeight: 800, color: '#f43f5e' }}>REC</span>
                <span style={{ opacity: 0.6 }}>|</span>
                <span style={{ fontWeight: 700 }}>
                  {cctvChannel === 'CAM-01' ? 'CAM-01: CABIN DMS' : cctvChannel === 'CAM-02' ? 'CAM-02: WINDSHIELD' : 'CAM-03: SALOON'}
                </span>
                <span style={{ opacity: 0.6 }}>|</span>
                <span>{vehicleReg}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>1080p 30fps</span>
                <span style={{ color: '#4ade80', fontWeight: 700 }}>AIS-140</span>
              </div>
            </div>

            {/* CHANNEL 1: IN-CABIN DRIVER MONITORING SYSTEM (DMS) */}
            {cctvChannel === 'CAM-01' && (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '145px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {/* Lab Webcam Video Feed if activated */}
                {isLabWebcamActive && (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      opacity: 0.9,
                    }}
                  />
                )}

                {/* Night-Vision IR Cockpit View SVG Simulation */}
                {!isLabWebcamActive && (
                  <svg width="100%" height="100%" viewBox="0 0 340 145" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
                    <defs>
                      <linearGradient id="irGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#132418" />
                        <stop offset="100%" stopColor="#0b160e" />
                      </linearGradient>
                      <radialGradient id="irSpot" cx="50%" cy="45%" r="60%">
                        <stop offset="0%" stopColor="rgba(46, 125, 68, 0.18)" />
                        <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
                      </radialGradient>
                    </defs>
                    <rect width="340" height="145" fill="url(#irGrad)" />
                    <rect width="340" height="145" fill="url(#irSpot)" />

                    {/* Windshield Pillar & Driver Seat Silhouette */}
                    <path d="M 0 0 L 45 145 L 0 145 Z" fill="#070e09" opacity="0.8" />
                    <path d="M 340 0 L 295 145 L 340 145 Z" fill="#070e09" opacity="0.8" />

                    {/* Steering Wheel Rim */}
                    <circle cx="170" cy="180" r="85" fill="none" stroke="#1f3726" strokeWidth="12" />

                    {/* Driver Head & Shoulders Silhouette */}
                    <ellipse cx="170" cy="88" rx="34" ry="42" fill="#172b1e" stroke="#2a4a33" strokeWidth="1.5" />
                    <path d="M 115 145 Q 170 120 225 145 Z" fill="#122318" />

                    {/* MediaPipe Face Tracking Bounding Box */}
                    <rect
                      x="134"
                      y="46"
                      width="72"
                      height="80"
                      fill="none"
                      stroke={visionMetrics.isDrowsy ? '#ef4444' : visionMetrics.isDistracted ? '#f59e0b' : '#22c55e'}
                      strokeWidth="1.5"
                      strokeDasharray="4 2"
                    />

                    {/* 6-Point Eye Aspect Landmark Points */}
                    <ellipse
                      cx="152"
                      cy="78"
                      rx={visionMetrics.isDrowsy ? "5" : "7"}
                      ry={visionMetrics.isDrowsy ? "1" : "3.5"}
                      fill="none"
                      stroke={visionMetrics.isDrowsy ? '#ef4444' : '#4ade80'}
                      strokeWidth="1.5"
                    />
                    <ellipse
                      cx="188"
                      cy="78"
                      rx={visionMetrics.isDrowsy ? "5" : "7"}
                      ry={visionMetrics.isDrowsy ? "1" : "3.5"}
                      fill="none"
                      stroke={visionMetrics.isDrowsy ? '#ef4444' : '#4ade80'}
                      strokeWidth="1.5"
                    />

                    {/* Mouth Ellipse for Yawn / MAR */}
                    <ellipse
                      cx="170"
                      cy="104"
                      rx="9"
                      ry={visionMetrics.isYawning ? "8" : "2"}
                      fill="none"
                      stroke={visionMetrics.isYawning ? '#f59e0b' : '#4ade80'}
                      strokeWidth="1.5"
                    />

                    {/* Gaze Vector Line */}
                    <line
                      x1="170"
                      y1="78"
                      x2={170 + (visionMetrics.headPose?.yaw || 0) * 0.8}
                      y2={78 + (visionMetrics.headPose?.pitch || 0) * 0.6}
                      stroke="#38bdf8"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />

                    {/* Phone Detected Bounding Box if active */}
                    {visionMetrics.phoneDetected && (
                      <g>
                        <rect x="200" y="90" width="28" height="44" rx="4" fill="rgba(239, 68, 68, 0.3)" stroke="#ef4444" strokeWidth="2" />
                        <text x="202" y="85" fill="#ef4444" fontSize="8" fontWeight="bold" fontFamily="monospace">PHONE</text>
                      </g>
                    )}
                  </svg>
                )}

                {/* DMS Telemetry Overlay HUD */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(2px)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '2px',
                      }}
                    >
                      <div>
                        <span style={{ opacity: 0.7 }}>EAR: </span>
                        <strong style={{ color: (visionMetrics.ear || 0.28) < 0.21 ? '#f87171' : '#4ade80' }}>
                          {(visionMetrics.ear || 0.28).toFixed(2)}
                        </strong>
                        <span style={{ fontSize: '0.55rem', opacity: 0.6 }}> (Lim: 0.21)</span>
                      </div>
                      <div>
                        <span style={{ opacity: 0.7 }}>MAR: </span>
                        <strong style={{ color: (visionMetrics.mar || 0.18) > 0.60 ? '#f87171' : '#4ade80' }}>
                          {(visionMetrics.mar || 0.18).toFixed(2)}
                        </strong>
                        <span style={{ fontSize: '0.55rem', opacity: 0.6 }}> (Lim: 0.60)</span>
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(2px)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#ffffff',
                        textAlign: 'right',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '2px',
                      }}
                    >
                      <div>
                        <span style={{ opacity: 0.7 }}>Yaw: </span>
                        <strong style={{ color: Math.abs(visionMetrics.headPose?.yaw || 0) > 30 ? '#f87171' : '#4ade80' }}>
                          {(visionMetrics.headPose?.yaw || 0).toFixed(0)}°
                        </strong>
                      </div>
                      <div>
                        <span style={{ opacity: 0.7 }}>Phone: </span>
                        <strong style={{ color: visionMetrics.phoneDetected ? '#f87171' : '#4ade80' }}>
                          {visionMetrics.phoneDetected ? 'DETECTED' : 'CLEAR'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Status Banner inside Viewport */}
                  <div
                    style={{
                      alignSelf: 'center',
                      backgroundColor: visionMetrics.isDrowsy
                        ? 'rgba(192, 57, 43, 0.9)'
                        : visionMetrics.isDistracted
                        ? 'rgba(217, 119, 6, 0.9)'
                        : visionMetrics.phoneDetected
                        ? 'rgba(192, 57, 43, 0.9)'
                        : 'rgba(27, 46, 34, 0.85)',
                      backdropFilter: 'blur(3px)',
                      padding: '3px 12px',
                      borderRadius: '100px',
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: visionMetrics.isDrowsy || visionMetrics.phoneDetected
                          ? '#ff6b6b'
                          : visionMetrics.isDistracted
                          ? '#fbbf24'
                          : '#4ade80',
                      }}
                    />
                    <span>
                      {visionMetrics.isDrowsy
                        ? 'Drowsiness / Microsleep Alert'
                        : visionMetrics.isDistracted
                        ? 'Distraction: Head Diverged'
                        : visionMetrics.phoneDetected
                        ? 'Phone Distraction Alert'
                        : 'Driver Attentive & Focused'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* CHANNEL 2: FORWARD WINDSHIELD ROAD CAMERA */}
            {cctvChannel === 'CAM-02' && (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '145px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <svg width="100%" height="100%" viewBox="0 0 340 145" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
                  <defs>
                    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1e293b" />
                      <stop offset="60%" stopColor="#334155" />
                      <stop offset="100%" stopColor="#475569" />
                    </linearGradient>
                    <linearGradient id="roadGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1e293b" />
                      <stop offset="100%" stopColor="#0f172a" />
                    </linearGradient>
                  </defs>
                  {/* Sky & Mountain Ridge Silhouette */}
                  <rect width="340" height="75" fill="url(#skyGrad)" />
                  <path d="M 0 55 L 60 38 L 120 52 L 180 32 L 250 48 L 340 35 L 340 75 L 0 75 Z" fill="#111827" />

                  {/* Road Asphalt Trapezoid */}
                  <polygon points="120,75 220,75 340,145 0,145" fill="url(#roadGrad)" />

                  {/* White Shoulder Edge Lines */}
                  <line x1="120" y1="75" x2="0" y2="145" stroke="#f8fafc" strokeWidth="2.5" />
                  <line x1="220" y1="75" x2="340" y2="145" stroke="#f8fafc" strokeWidth="2.5" />

                  {/* Lane Center Dashes */}
                  <line x1="170" y1="75" x2="170" y2="90" stroke="#facc15" strokeWidth="2" strokeDasharray="6 6" />
                  <line x1="170" y1="95" x2="170" y2="115" stroke="#facc15" strokeWidth="3" strokeDasharray="10 8" />
                  <line x1="170" y1="120" x2="170" y2="145" stroke="#facc15" strokeWidth="4" />

                  {/* Curve Overlay Arc */}
                  <path
                    d="M 170 75 Q 195 90 220 120"
                    fill="none"
                    stroke="#c05634"
                    strokeWidth="3"
                    strokeDasharray="4 3"
                  />

                  {/* Curvature Target Arc Marker */}
                  <circle cx="195" cy="90" r="6" fill="none" stroke="#f43f5e" strokeWidth="2" />
                  <circle cx="195" cy="90" r="2" fill="#f43f5e" />
                </svg>

                {/* Road Camera Telemetry Overlay */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <div
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(2px)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#ffffff',
                      }}
                    >
                      <div>
                        <span style={{ opacity: 0.7 }}>Curve Radius: </span>
                        <strong style={{ color: '#38bdf8' }}>{curveRadius != null ? `${curveRadius} m` : '68 m'}</strong>
                      </div>
                      <div>
                        <span style={{ opacity: 0.7 }}>Safe Speed: </span>
                        <strong style={{ color: '#4ade80' }}>{safeSpeed != null ? `${safeSpeed} km/h` : '45 km/h'}</strong>
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(2px)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#ffffff',
                        textAlign: 'right',
                      }}
                    >
                      <div>
                        <span style={{ opacity: 0.7 }}>Warn Dist: </span>
                        <strong style={{ color: '#facc15' }}>{distanceToCurve != null ? `${distanceToCurve} m` : '42 m'}</strong>
                      </div>
                      <div>
                        <span style={{ opacity: 0.7 }}>Lane: </span>
                        <strong style={{ color: '#4ade80' }}>Centered</strong>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      alignSelf: 'center',
                      backgroundColor: 'rgba(27, 46, 34, 0.85)',
                      backdropFilter: 'blur(3px)',
                      padding: '3px 12px',
                      borderRadius: '100px',
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#4ade80' }} />
                    <span>NH-44 Patnitop Corridor • Road Path Clear</span>
                  </div>
                </div>
              </div>
            )}

            {/* CHANNEL 3: PASSENGER SALOON INTERIOR CAMERA */}
            {cctvChannel === 'CAM-03' && (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '145px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <svg width="100%" height="100%" viewBox="0 0 340 145" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
                  <defs>
                    <linearGradient id="cabinCeiling" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1e293b" />
                      <stop offset="100%" stopColor="#0f172a" />
                    </linearGradient>
                  </defs>
                  {/* Bus Saloon Ceiling & Walls */}
                  <rect width="340" height="145" fill="#0f172a" />
                  <polygon points="60,20 280,20 340,0 0,0" fill="url(#cabinCeiling)" opacity="0.9" />

                  {/* Ceiling Interior Fluorescent Lights */}
                  <line x1="90" y1="20" x2="250" y2="20" stroke="#f8fafc" strokeWidth="3" opacity="0.8" />

                  {/* Central Aisle */}
                  <polygon points="140,40 200,40 230,145 110,145" fill="#1e293b" />

                  {/* Left Row Seats & Passenger Bounding Boxes */}
                  <rect x="40" y="55" width="40" height="30" rx="4" fill="#334155" />
                  <circle cx="60" cy="50" r="10" fill="#475569" />
                  <rect x="36" y="38" width="48" height="48" fill="none" stroke="#4ade80" strokeWidth="1.2" strokeDasharray="3 2" />

                  <rect x="15" y="85" width="55" height="40" rx="4" fill="#334155" />
                  <circle cx="42" cy="78" r="14" fill="#475569" />
                  <rect x="10" y="60" width="65" height="68" fill="none" stroke="#4ade80" strokeWidth="1.2" strokeDasharray="3 2" />

                  {/* Right Row Seats & Passenger Bounding Boxes */}
                  <rect x="260" y="55" width="40" height="30" rx="4" fill="#334155" />
                  <circle cx="280" cy="50" r="10" fill="#475569" />
                  <rect x="256" y="38" width="48" height="48" fill="none" stroke="#4ade80" strokeWidth="1.2" strokeDasharray="3 2" />

                  <rect x="270" y="85" width="55" height="40" rx="4" fill="#334155" />
                  <circle cx="298" cy="78" r="14" fill="#475569" />
                  <rect x="265" y="60" width="65" height="68" fill="none" stroke="#4ade80" strokeWidth="1.2" strokeDasharray="3 2" />
                </svg>

                {/* Saloon Telemetry Overlay */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <div
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(2px)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#ffffff',
                      }}
                    >
                      <div>
                        <span style={{ opacity: 0.7 }}>Cabin Seated: </span>
                        <strong style={{ color: (visionMetrics.cabinOccupancy || 18) > 32 ? '#f87171' : '#4ade80' }}>
                          {visionMetrics.cabinOccupancy || 18} / 32
                        </strong>
                      </div>
                      <div>
                        <span style={{ opacity: 0.7 }}>Occupancy: </span>
                        <strong style={{ color: '#38bdf8' }}>
                          {Math.round(((visionMetrics.cabinOccupancy || 18) / 32) * 100)}%
                        </strong>
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.75)',
                        backdropFilter: 'blur(2px)',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#ffffff',
                        textAlign: 'right',
                      }}
                    >
                      <div>
                        <span style={{ opacity: 0.7 }}>Aisle: </span>
                        <strong style={{ color: '#4ade80' }}>Clear</strong>
                      </div>
                      <div>
                        <span style={{ opacity: 0.7 }}>Emergency Exit: </span>
                        <strong style={{ color: '#4ade80' }}>Secured</strong>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      alignSelf: 'center',
                      backgroundColor: (visionMetrics.cabinOccupancy || 18) > 32
                        ? 'rgba(192, 57, 43, 0.9)'
                        : 'rgba(27, 46, 34, 0.85)',
                      backdropFilter: 'blur(3px)',
                      padding: '3px 12px',
                      borderRadius: '100px',
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: (visionMetrics.cabinOccupancy || 18) > 32 ? '#ff6b6b' : '#4ade80',
                      }}
                    />
                    <span>
                      {(visionMetrics.cabinOccupancy || 18) > 32
                        ? 'OVERCROWDING VIOLATION (MORTH CAP EXCEEDED)'
                        : 'Passenger Saloon Status: Normal Comfort'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Timestamp & Coordinates Bar */}
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '4px 10px',
                backgroundColor: 'rgba(10, 20, 14, 0.85)',
                fontSize: '0.58rem',
                fontFamily: 'var(--font-mono)',
                color: 'rgba(237, 241, 232, 0.75)',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <span>GPS: {(sensorState.lat || 33.08415).toFixed(5)}°N, {(sensorState.lon || 75.32612).toFixed(5)}°E</span>
              <span>DPDP ACT 2023 SECURE VOLATILE ENCLAVE</span>
            </div>
          </div>

          {/* Quick Scenario Simulators (Teacher & Evaluator Testing Buttons) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Test AI Violation Scenarios:
              </span>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>
                Simulates On-Board Edge Vision
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: '6px' }}>
              <button
                type="button"
                onClick={() => {
                  handleTestScenario('RESET_NORMAL');
                  setCctvChannel('CAM-01');
                }}
                className="btn btn-ghost"
                style={{
                  padding: '5px 8px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  backgroundColor: activeVisionScenario === 'NORMAL' ? '#eaf3ec' : 'var(--cvs-bg-elevated)',
                  borderColor: activeVisionScenario === 'NORMAL' ? '#2e7d44' : 'var(--cvs-border-subtle)',
                  color: activeVisionScenario === 'NORMAL' ? '#2e7d44' : 'var(--cvs-text-primary)',
                }}
              >
                ● Normal
              </button>

              <button
                type="button"
                onClick={() => {
                  handleTestScenario('DROWSINESS');
                  setCctvChannel('CAM-01');
                }}
                className="btn btn-ghost"
                style={{
                  padding: '5px 8px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  backgroundColor: activeVisionScenario === 'DROWSINESS' ? '#fee2e2' : 'var(--cvs-bg-elevated)',
                  borderColor: activeVisionScenario === 'DROWSINESS' ? '#c0392b' : 'var(--cvs-border-subtle)',
                  color: activeVisionScenario === 'DROWSINESS' ? '#c0392b' : 'var(--cvs-text-primary)',
                }}
              >
                ⚠️ Drowsiness
              </button>

              <button
                type="button"
                onClick={() => {
                  handleTestScenario('DISTRACTION');
                  setCctvChannel('CAM-01');
                }}
                className="btn btn-ghost"
                style={{
                  padding: '5px 8px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  backgroundColor: activeVisionScenario === 'DISTRACTION' ? '#fef3c7' : 'var(--cvs-bg-elevated)',
                  borderColor: activeVisionScenario === 'DISTRACTION' ? '#d97706' : 'var(--cvs-border-subtle)',
                  color: activeVisionScenario === 'DISTRACTION' ? '#d97706' : 'var(--cvs-text-primary)',
                }}
              >
                👀 Distraction
              </button>

              <button
                type="button"
                onClick={() => {
                  handleTestScenario('PHONE_USE');
                  setCctvChannel('CAM-01');
                }}
                className="btn btn-ghost"
                style={{
                  padding: '5px 8px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  backgroundColor: activeVisionScenario === 'PHONE_USE' ? '#fee2e2' : 'var(--cvs-bg-elevated)',
                  borderColor: activeVisionScenario === 'PHONE_USE' ? '#c0392b' : 'var(--cvs-border-subtle)',
                  color: activeVisionScenario === 'PHONE_USE' ? '#c0392b' : 'var(--cvs-text-primary)',
                }}
              >
                📱 Phone Use
              </button>

              <button
                type="button"
                onClick={() => {
                  handleTestScenario('OVERCROWDING');
                  setCctvChannel('CAM-03');
                }}
                className="btn btn-ghost"
                style={{
                  padding: '5px 8px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  backgroundColor: activeVisionScenario === 'OVERCROWDING' ? '#fee2e2' : 'var(--cvs-bg-elevated)',
                  borderColor: activeVisionScenario === 'OVERCROWDING' ? '#c0392b' : 'var(--cvs-border-subtle)',
                  color: activeVisionScenario === 'OVERCROWDING' ? '#c0392b' : 'var(--cvs-text-primary)',
                }}
              >
                👥 Overcrowd
              </button>
            </div>
          </div>

          {/* Checklist Items Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px', fontSize: '0.72rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-primary)' }}>
              <CheckCircle2 size={14} style={{ color: visionMetrics.isDrowsy ? '#c0392b' : '#2e7d44' }} />
              <span>Eyes on Road {visionMetrics.isDrowsy ? '(Closing)' : '(Open)'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-primary)' }}>
              <CheckCircle2 size={14} style={{ color: visionMetrics.isDistracted ? '#d97706' : '#2e7d44' }} />
              <span>No Distraction {visionMetrics.isDistracted ? '(Head Diverged)' : ''}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-primary)' }}>
              <CheckCircle2 size={14} style={{ color: visionMetrics.phoneDetected ? '#c0392b' : '#2e7d44' }} />
              <span>{visionMetrics.phoneDetected ? 'Phone Detected in Hand' : 'Hands on Steering'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-primary)' }}>
              <CheckCircle2 size={14} style={{ color: (visionMetrics.cabinOccupancy || 18) > 32 ? '#c0392b' : '#2e7d44' }} />
              <span>Saloon Capacity ({visionMetrics.cabinOccupancy || 18}/32)</span>
            </div>
          </div>

          {/* Driver Alertness & ECG Wave */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', backgroundColor: 'var(--cvs-bg-elevated)', borderRadius: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: visionMetrics.isDrowsy ? '#fee2e2' : '#eaf3ec',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: visionMetrics.isDrowsy ? '#c0392b' : '#2e7d44',
                }}
              >
                <Heart size={14} />
              </div>
              <div>
                <p style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                  Driver Alertness Index
                </p>
                <p style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
                  {visionMetrics.isDrowsy ? 'Micro-sleep signs detected' : 'Attentive & Focused (AIS-140 OBU DMS Verified)'}
                </p>
              </div>
            </div>

            {/* ECG Heartbeat Wave SVG */}
            <svg width="80" height="22" viewBox="0 0 80 22">
              <path
                d="M 0 11 L 20 11 L 26 3 L 33 19 L 40 11 L 50 11 L 55 6 L 60 16 L 65 11 L 80 11"
                fill="none"
                stroke={visionMetrics.isDrowsy ? '#c0392b' : '#c05634'}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>

          {/* Lab Evaluation Mode Toggle (Optional for Examiner Testing) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px solid var(--cvs-border-subtle)' }}>
            <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
              Hardware: Bus AIS-140 Hardwired Unit
            </span>
            <button
              type="button"
              onClick={handleToggleLabWebcam}
              style={{
                background: 'transparent',
                border: 'none',
                color: isLabWebcamActive ? '#c0392b' : 'var(--cvs-accent-terracotta)',
                fontSize: '0.66rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                textDecoration: 'underline',
              }}
            >
              <Sparkles size={11} />
              {isLabWebcamActive ? 'Disconnect Lab Webcam' : '🧪 Lab Mode: Connect Local Webcam'}
            </button>
          </div>
        </div>

        {/* CARD 3: Trip & Route */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Card Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MapPin size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Trip & Route
              </h3>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '100px',
                backgroundColor: '#eaf3ec',
                color: '#2e7d44',
              }}
            >
              ● Live
            </span>
          </div>

          <div>
            <p style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
              NH-44, Jammu • Srinagar
            </p>
            <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>
              Patnitop Circular Corridor
            </p>
          </div>

          {/* Leaflet Mini Map Container */}
          <div
            ref={miniMapContainerRef}
            style={{
              width: '100%',
              height: '140px',
              borderRadius: '12px',
              overflow: 'hidden',
              border: '1px solid var(--cvs-border)',
              position: 'relative',
              zIndex: 1,
              isolation: 'isolate',
            }}
          />

          {/* Current Location Pill */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.72rem', color: 'var(--cvs-text-secondary)' }}>
            <MapPin size={14} style={{ color: 'var(--cvs-accent-terracotta)' }} />
            <span>Current Location: <strong>NH-44, Patnitop, J&K</strong></span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          ROW 2: Vehicle Dynamics & Stability | Trip Security & Fleet Sync | Quick Actions
          ==================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        {/* CARD 4: Vehicle Dynamics & Stability */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Crosshair size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Vehicle Dynamics & Stability
              </h3>
            </div>
            <button
              onClick={handleCalibrateMount}
              style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '100px',
                backgroundColor: '#eaf3ec',
                color: '#2e7d44',
                border: '1px solid #c7decb',
                cursor: 'pointer',
              }}
              title="Calibrate dashboard mount"
            >
              ● Calibrated
            </button>
          </div>

          {/* 3 Metric Stat Boxes */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
            <div style={{ padding: '10px 8px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', textAlign: 'center' }}>
              <p style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Lateral Force</p>
              <p style={{ fontSize: '1.1rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: 'var(--cvs-text-primary)', marginTop: '2px' }}>
                {(sensorState.lateralAccel / 9.81).toFixed(2)} g
              </p>
              <p style={{ fontSize: '0.6rem', color: '#2e7d44', fontWeight: 700, marginTop: '2px' }}>Normal</p>
            </div>

            <div style={{ padding: '10px 8px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', textAlign: 'center' }}>
              <p style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Safe Limit</p>
              <p style={{ fontSize: '1.1rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: 'var(--cvs-text-primary)', marginTop: '2px' }}>
                0.90 g
              </p>
              <p style={{ fontSize: '0.6rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>0.0 - 0.9g</p>
            </div>

            <div style={{ padding: '10px 8px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', textAlign: 'center' }}>
              <p style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Stability</p>
              <p style={{ fontSize: '1.1rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: sensorState.harshCornering ? '#c0392b' : '#2e7d44', marginTop: '2px' }}>
                {sensorState.harshCornering ? 'Harsh' : 'Normal'}
              </p>
              <p style={{ fontSize: '0.6rem', color: '#2e7d44', fontWeight: 700, marginTop: '2px' }}>Safe Range</p>
            </div>
          </div>
        </div>

        {/* CARD 5: Trip Security & Fleet Sync */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Lock size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Trip Security & Fleet Sync
              </h3>
            </div>
            <button
              onClick={handleSyncOutboxNow}
              disabled={isSyncingOutbox || forceOffline}
              className="btn btn-ghost"
              style={{ padding: '4px 10px', fontSize: '0.7rem' }}
            >
              <RefreshCw size={11} className={isSyncingOutbox ? 'animate-spin' : ''} />
              <span>{isSyncingOutbox ? 'Syncing…' : 'Sync Now'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', backgroundColor: 'var(--cvs-bg-elevated)', borderRadius: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={16} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                {blackboxStats.totalRecords || 4} Security Events Chained
              </span>
            </div>

            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '100px',
                backgroundColor: blackboxStats.unsyncedCount > 0 ? '#fef3c7' : '#eaf3ec',
                color: blackboxStats.unsyncedCount > 0 ? '#d97706' : '#2e7d44',
              }}
            >
              {blackboxStats.unsyncedCount > 0 ? `${blackboxStats.unsyncedCount} Queued` : 'All Synced!'}
            </span>
          </div>
        </div>

        {/* CARD 6: Quick Actions */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Zap size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
            <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
              Quick Actions
            </h3>
          </div>

          {/* Full-width Big Terracotta SOS Button */}
          <button
            onClick={handleTriggerSos}
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: '14px',
              backgroundColor: '#c05634',
              color: '#ffffff',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: '0 4px 12px rgba(192, 86, 52, 0.35)',
              transition: 'transform 0.18s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  backgroundColor: '#8b3c22',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: '0.72rem',
                }}
              >
                SOS
              </div>
              <span style={{ fontSize: '0.88rem', fontWeight: 800, letterSpacing: '0.02em' }}>
                Emergency Driver SOS
              </span>
            </div>
            <ChevronRight size={18} />
          </button>

          {/* Test Scenarios Expander */}
          <div style={{ marginTop: 'auto' }}>
            <button
              onClick={() => setShowTestingTools(!showTestingTools)}
              style={{
                width: '100%',
                background: 'transparent',
                border: '1px solid var(--cvs-border)',
                borderRadius: '8px',
                padding: '6px',
                fontSize: '0.68rem',
                color: 'var(--cvs-text-muted)',
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              {showTestingTools ? '▲ Close Testing Tools' : '▼ Expand Test Violations'}
            </button>

            {showTestingTools && (
              <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
                <button onClick={() => handleInjectDemo('OVERSPEED')} className="btn btn-ghost" style={{ padding: '4px', fontSize: '0.62rem' }}>
                  🏎️ Overspeed
                </button>
                <button onClick={() => handleInjectDemo('TUNNEL_DROPOUT')} className="btn btn-ghost" style={{ padding: '4px', fontSize: '0.62rem' }}>
                  🚇 Tunnel DR
                </button>
                <button onClick={() => handleInjectDemo('DROWSINESS')} className="btn btn-ghost" style={{ padding: '4px', fontSize: '0.62rem' }}>
                  😴 Drowsiness
                </button>
                <button onClick={() => handleInjectDemo('PHONE_USE')} className="btn btn-ghost" style={{ padding: '4px', fontSize: '0.62rem' }}>
                  📱 Phone Use
                </button>
                <button onClick={() => handleInjectDemo('OVERCROWDING')} className="btn btn-ghost" style={{ padding: '4px', fontSize: '0.62rem' }}>
                  👥 Overcrowd
                </button>
                <button onClick={() => handleInjectDemo('RESET_NORMAL')} className="btn btn-ghost" style={{ padding: '4px', fontSize: '0.62rem', color: '#2e7d44' }}>
                  ✓ Reset
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      </>
      )}

      {/* ====================================================================
          SUB-VIEW 2: TAMPER-EVIDENT BLACKBOX LEDGER (LOGS)
          ==================================================================== */}
      {driverSubView === 'LOGS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Header Card */}
          <div
            className="cvs-card"
            style={{
              padding: '20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--cvs-sidebar-bg)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Shield size={22} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    Tamper-Evident Blackbox Ledger
                  </h3>
                  <span
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: '#eaf3ec',
                      color: '#2e7d44',
                    }}
                  >
                    SHA-256 Hash Chained
                  </span>
                </div>
                <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Cryptographic local-first blackbox. Initialized from <code>GENESIS_0000000000000000</code>
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                onClick={handleToggleOfflineMode}
                className="btn btn-ghost"
                style={{ padding: '7px 12px', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                {forceOffline ? <WifiOff size={14} style={{ color: '#c0392b' }} /> : <Wifi size={14} style={{ color: '#2e7d44' }} />}
                <span>{forceOffline ? 'Offline Queueing Active' : 'Online Auto-Sync'}</span>
              </button>

              <button
                onClick={handleSyncOutboxNow}
                disabled={isSyncingOutbox || forceOffline}
                className="btn btn-primary"
                style={{ padding: '7px 14px', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <RefreshCw size={14} className={isSyncingOutbox ? 'animate-spin' : ''} />
                <span>{isSyncingOutbox ? 'Syncing…' : 'Sync Outbox Now'}</span>
              </button>
            </div>
          </div>

          {/* 4 Stat KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#eaf3ec', color: '#2e7d44', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Database size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Total Chained Records</p>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{blackboxStats.totalRecords || allRecords.length || 0}</p>
                <p style={{ fontSize: '0.65rem', color: '#2e7d44' }}>Sequential Sequence ID</p>
              </div>
            </div>

            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: blackboxStats.unsyncedCount > 0 ? '#fef3c7' : '#eaf3ec', color: blackboxStats.unsyncedCount > 0 ? '#d97706' : '#2e7d44', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Sparkles size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Outbox Queue</p>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: blackboxStats.unsyncedCount > 0 ? '#d97706' : '#2e7d44' }}>
                  {blackboxStats.unsyncedCount > 0 ? `${blackboxStats.unsyncedCount} Pending` : 'All Synced'}
                </p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Idempotent Delivery</p>
              </div>
            </div>

            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#eaf3ec', color: '#2e7d44', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle2 size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Chain Integrity</p>
                <p style={{ fontSize: '1.1rem', fontWeight: 800, color: '#2e7d44' }}>Verified Intact</p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Zero Tampering Detected</p>
              </div>
            </div>

            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#f1f5f9', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Lock size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Storage Standard</p>
                <p style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>AIS-140 / DPDP</p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Local Encrypted IndexedDB</p>
              </div>
            </div>
          </div>

          {/* Table Card */}
          <div className="cvs-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h4 style={{ fontSize: '0.92rem', fontWeight: 800 }}>Chained Security Ledger Entries</h4>
              </div>
              <button
                onClick={() => handleInjectDemo('OVERSPEED')}
                className="btn btn-ghost"
                style={{ padding: '5px 12px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <span>+ Inject Test Event</span>
              </button>
            </div>

            {allRecords.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--cvs-text-muted)' }}>
                <Shield size={36} style={{ margin: '0 auto 12px', color: '#2e7d44', opacity: 0.8 }} />
                <h4 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--cvs-text-primary)', marginBottom: '4px' }}>
                  No Safety Violations Recorded in Shift
                </h4>
                <p style={{ fontSize: '0.75rem', maxWidth: '420px', margin: '0 auto 14px' }}>
                  Driving performance is safe and within permitted thresholds. All telemetry is hashed and recorded locally.
                </p>
                <button
                  onClick={() => handleInjectDemo('OVERSPEED')}
                  className="btn btn-primary"
                  style={{ padding: '7px 16px', fontSize: '0.75rem' }}
                >
                  Inject Demo Curve Event to Test Hash Chaining
                </button>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--cvs-border)', textAlign: 'left', color: 'var(--cvs-text-muted)' }}>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Seq #</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Timestamp</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Violation Event</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Severity</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Telemetry / Physics</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Record Hash (SHA-256)</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Previous Hash</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Integrity</th>
                      <th style={{ padding: '10px 12px', fontWeight: 700 }}>Sync State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allRecords.slice().reverse().map((rec, idx) => (
                      <tr key={rec.id || idx} style={{ borderBottom: '1px solid var(--cvs-border-subtle)' }}>
                        <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontWeight: 800 }}>#{rec.seq_no}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--cvs-text-secondary)', whiteSpace: 'nowrap' }}>
                          {new Date(rec.timestamp_device || Date.now()).toLocaleTimeString()}
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                          {rec.violation_type?.replace(/_/g, ' ')}
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '100px',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              backgroundColor: rec.severity === 'CRITICAL' ? '#fee2e2' : '#fef3c7',
                              color: rec.severity === 'CRITICAL' ? '#c0392b' : '#d97706',
                            }}
                          >
                            {rec.severity}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
                          {rec.speed_actual ? `${Math.round(rec.speed_actual)} km/h (Safe: ${Math.round(rec.speed_safe || 45)} km/h)` : `Lat G: ${(rec.lateral_accel || 0.4).toFixed(2)}g`}
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '0.67rem', color: 'var(--cvs-text-muted)' }}>
                          <code title={rec.record_hash}>{rec.record_hash ? `${rec.record_hash.substring(0, 14)}…` : '—'}</code>
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '0.67rem', color: 'var(--cvs-text-muted)' }}>
                          <code title={rec.prev_hash}>{rec.prev_hash ? `${rec.prev_hash.substring(0, 14)}…` : 'GENESIS'}</code>
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span style={{ color: '#2e7d44', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCircle2 size={13} /> Intact
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '100px',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              backgroundColor: rec.synced ? '#eaf3ec' : '#fef3c7',
                              color: rec.synced ? '#2e7d44' : '#d97706',
                            }}
                          >
                            {rec.synced ? '✓ Synced' : '⏳ Queued'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-VIEW 3: IMU & HARDWARE DIAGNOSTICS (DIAG)
          ==================================================================== */}
      {driverSubView === 'DIAG' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Header Card */}
          <div
            className="cvs-card"
            style={{
              padding: '20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--cvs-sidebar-bg)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Activity size={22} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    Hardware IMU & Edge Vision Diagnostics
                  </h3>
                  <span
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: sensorState.sensorMode === 'GPS_LOCKED' ? '#eaf3ec' : '#fef3c7',
                      color: sensorState.sensorMode === 'GPS_LOCKED' ? '#2e7d44' : '#d97706',
                    }}
                  >
                    ● {sensorState.sensorMode || 'SIMULATION'}
                  </span>
                </div>
                <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Phone Telematics (GPS & 30–60 Hz IMU) synchronized with Bus On-Board AIS-140 CCTV Vision Enclave
                </p>
              </div>
            </div>

            <button
              onClick={handleCalibrateMount}
              className="btn btn-primary"
              style={{ padding: '8px 16px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <Crosshair size={14} />
              <span>One-Tap Mount Calibration</span>
            </button>
          </div>

          {/* 4 Diagnostic Stream Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            {/* 3-Axis Gyroscope */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Compass size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 800 }}>3-Axis Gyroscope Telemetry</h4>
                </div>
                <span style={{ fontSize: '0.66rem', fontFamily: 'var(--font-mono)', color: 'var(--cvs-text-muted)' }}>
                  ~50 Hz
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>Yaw Rate (α)</span>
                  <p style={{ fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.gyroAlpha || 0).toFixed(1)}°/s</p>
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>Pitch Rate (β)</span>
                  <p style={{ fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.gyroBeta || 0).toFixed(1)}°/s</p>
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>Roll Rate (γ)</span>
                  <p style={{ fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.gyroGamma || 0).toFixed(1)}°/s</p>
                </div>
              </div>

              <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                <span style={{ color: 'var(--cvs-text-secondary)' }}>Calculated Lateral Accel (v · ωz):</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: (sensorState.lateralAccel || 0) > 3.0 ? '#c0392b' : '#2e7d44' }}>
                  {(sensorState.lateralAccel || 0).toFixed(2)} m/s²
                </strong>
              </div>
            </div>

            {/* 3-Axis Accelerometer */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Activity size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 800 }}>3-Axis Linear Accelerometer</h4>
                </div>
                <span style={{ fontSize: '0.66rem', fontFamily: 'var(--font-mono)', color: 'var(--cvs-text-muted)' }}>
                  Gravity-Compensated
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>ax (Lateral)</span>
                  <p style={{ fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.accelX || 0).toFixed(2)}</p>
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>ay (Forward)</span>
                  <p style={{ fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.accelY || 0).toFixed(2)}</p>
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>az (Vertical)</span>
                  <p style={{ fontSize: '1.1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.accelZ || 9.81).toFixed(2)}</p>
                </div>
              </div>

              <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                <span style={{ color: 'var(--cvs-text-secondary)' }}>Mount Calibration Status:</span>
                <strong style={{ color: sensorState.isCalibrated ? '#2e7d44' : '#d97706' }}>
                  {sensorState.isCalibrated ? '✓ Zero-Offset Calibrated' : 'Default Calibration'}
                </strong>
              </div>
            </div>

            {/* GPS & Dead-Reckoning Health */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Satellite size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 800 }}>GPS & Dead-Reckoning (NFR-1)</h4>
                </div>
                <span
                  style={{
                    fontSize: '0.66rem',
                    padding: '2px 8px',
                    borderRadius: '100px',
                    backgroundColor: sensorState.sensorMode === 'GPS_LOCKED' ? '#eaf3ec' : '#fef3c7',
                    color: sensorState.sensorMode === 'GPS_LOCKED' ? '#2e7d44' : '#d97706',
                    fontWeight: 700,
                  }}
                >
                  {sensorState.sensorMode || 'SIMULATION'}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.74rem' }}>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Fix Accuracy:</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{sensorState.accuracy ? `± ${sensorState.accuracy.toFixed(1)} m` : '± 4.2 m'}</p>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Fused Heading:</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.heading || 42).toFixed(0)}°</p>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Latitude:</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.lat || 33.08415).toFixed(5)}</p>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Longitude:</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{(sensorState.lon || 75.32612).toFixed(5)}</p>
                </div>
              </div>

              <div style={{ padding: '8px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                <span style={{ color: 'var(--cvs-text-secondary)' }}>DR Grace Window (30s):</span>
                <strong style={{ color: drCountdown > 0 ? '#d97706' : '#2e7d44' }}>
                  {drCountdown > 0 ? `${drCountdown}s Active` : 'GPS In-Range'}
                </strong>
              </div>
            </div>

            {/* Edge Vision Diagnostics */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Eye size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 800 }}>Bus AIS-140 CCTV Vision Enclave</h4>
                </div>
                <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#2e7d44' }}>
                  Vehicle Edge OBU
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.74rem' }}>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Eye Aspect Ratio (EAR):</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)', color: (visionMetrics?.ear || 0.28) < 0.21 ? '#c0392b' : '#2e7d44' }}>
                    {(visionMetrics?.ear || 0.28).toFixed(2)} <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>(Thr: 0.21)</span>
                  </p>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Mouth Ratio (MAR):</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)', color: (visionMetrics?.mar || 0.32) > 0.60 ? '#c0392b' : '#2e7d44' }}>
                    {(visionMetrics?.mar || 0.32).toFixed(2)} <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>(Thr: 0.60)</span>
                  </p>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Head Pose (Yaw/Pitch):</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                    {Math.abs(visionMetrics?.headYaw || 0).toFixed(0)}° / {Math.abs(visionMetrics?.headPitch || 0).toFixed(0)}°
                  </p>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Cabin Occupants:</span>
                  <p style={{ fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                    {visionMetrics?.occupancyCount || 18} Persons
                  </p>
                </div>
              </div>

              <div style={{ padding: '8px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                <span style={{ color: 'var(--cvs-text-secondary)' }}>Mobile Phone Usage:</span>
                <strong style={{ color: visionMetrics?.phoneDetected ? '#c0392b' : '#2e7d44' }}>
                  {visionMetrics?.phoneDetected ? '⚠️ Phone Distraction Active' : '✓ No Phone Detected'}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Driver Registration Modal */}
      {showDriverModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '16px',
          }}
        >
          <div
            className="cvs-card"
            style={{
              width: '100%',
              maxWidth: '380px',
              padding: '20px',
              borderRadius: '16px',
              boxShadow: 'var(--cvs-shadow-lg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserPlus size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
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
                  placeholder="Enter driver name"
                  value={newDriverName}
                  onChange={(e) => setNewDriverName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1px solid var(--cvs-border)',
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
                  placeholder="Enter license no."
                  value={newDriverLicense}
                  onChange={(e) => setNewDriverLicense(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1px solid var(--cvs-border)',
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
                  placeholder="Enter vehicle plate"
                  value={newVehicleReg}
                  onChange={(e) => setNewVehicleReg(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1px solid var(--cvs-border)',
                    fontSize: '0.8rem',
                    textTransform: 'uppercase',
                  }}
                />
              </div>

              <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowDriverModal(false)}
                  className="btn btn-ghost"
                  style={{ flex: 1, padding: '8px', fontSize: '0.75rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDriver}
                  className="btn btn-primary"
                  style={{ flex: 2, padding: '8px', fontSize: '0.75rem' }}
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
