import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Square,
  AlertTriangle,
  AlertOctagon,
  Eye,
  Camera,
  CheckCircle2,
  Users,
  Compass,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Radio,
  Siren,
  RotateCcw,
  CameraOff,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  X,
} from 'lucide-react';
import visionEngine from '../services/vision/visionEngine';
import arbitrationEngine from '../services/engine/arbitrationEngine';
import alarmManager, { ALERT_SOURCES } from '../services/engine/alarmManager';
import sensorEngine from '../services/sensors/sensorFusion';
import gisEngine from '../services/engine/offlineGisEngine';
import fleetStore, { formatTimeOnly, normalizeRecordSource } from '../services/fleetStore';
import passengerIncidentTracker from '../services/vision/passengerIncidentTracker';

/**
 * Calculates letterbox / pillarbox scale, dimensions, and offset for canvas mapping.
 * fitMode: 'contain' ("Fit") preserves full frame with letterboxing/pillarboxing.
 * fitMode: 'cover' ("Fill") fills container, cropping excess.
 */
export function getVideoDisplayRect(containerW, containerH, videoW, videoH, fitMode = 'contain') {
  if (!videoW || !videoH || !containerW || !containerH) {
    return { offsetX: 0, offsetY: 0, displayW: containerW, displayH: containerH, scale: 1 };
  }
  const scale = fitMode === 'cover'
    ? Math.max(containerW / videoW, containerH / videoH)
    : Math.min(containerW / videoW, containerH / videoH);
  const displayW = videoW * scale;
  const displayH = videoH * scale;
  const offsetX = (containerW - displayW) / 2;
  const offsetY = (containerH - displayH) / 2;
  return { offsetX, offsetY, displayW, displayH, scale };
}

const fallbackVideoConfig = {
  driver: [
    { label: 'Driver In-Cabin (Standard)', file: 'real_driver_cabin_trip.mp4' },
    { label: 'Driver Face View (85% Face Det)', file: 'candidate_driver_rHAkyynLGeA.mp4' },
  ],
  passenger: [
    { label: 'AC Coach Seated (Aisle Movement)', file: 'ac_coach_seated.mp4' },
    { label: 'School Bus (Standing Mixed)', file: 'school_bus_standing.mp4' },
    { label: 'School Bus (Seated Full)', file: 'school_bus_seated.mp4' },
  ],
  road: [
    { label: 'Winding Mountain Curves', file: 'winding_curves.mp4' },
    { label: 'Clear Highway Corridor', file: 'highway_clear.mp4' },
    { label: 'Calm City Route', file: 'city_calm.mp4' },
    { label: 'US Highway Dashcam', file: 'us_highway.mp4' },
  ],
};

/**
 * 500m Route Ahead Look-Ahead Strip & Profile Chart Component
 * Visualizes OpenStreetMap corridor polyline ahead with curve marker pins,
 * bridge/tunnel milestones, and DEM elevation/gradient profile.
 */
function RouteLookAheadStrip({ lookAhead }) {
  if (!lookAhead || lookAhead.length === 0) {
    return (
      <div style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)', backgroundColor: '#FFFFFF', border: '1px solid var(--cvs-border)', fontSize: '0.70rem', color: 'var(--cvs-text-muted)', textAlign: 'center' }}>
        Awaiting 500m look-ahead route points from OpenStreetMap corridor...
      </div>
    );
  }

  const svgW = 440;
  const svgH = 58;
  const padL = 36;
  const padR = 36;
  const availW = svgW - padL - padR;

  // Identify distinct curve markers (radius < 250m, local minima)
  const curveMarkers = [];
  for (let i = 1; i < lookAhead.length - 1; i++) {
    const r = lookAhead[i].radius_m;
    if (r < 250 && r <= lookAhead[i - 1].radius_m && r <= lookAhead[i + 1].radius_m) {
      if (curveMarkers.length === 0 || Math.abs(lookAhead[i].distanceAhead_m - curveMarkers[curveMarkers.length - 1].dist) > 50) {
        curveMarkers.push({
          dist: lookAhead[i].distanceAhead_m,
          radius: r,
          dir: lookAhead[i].direction,
          x: padL + Math.min(1, lookAhead[i].distanceAhead_m / 500) * availW,
        });
      }
    }
  }

  const getDotColor = (r) => {
    if (r < 35) return 'var(--cvs-status-red)';
    if (r < 80) return 'var(--cvs-status-amber)';
    return 'var(--cvs-status-green)';
  };

  return (
    <div style={{ borderRadius: 'var(--radius-sm)', backgroundColor: '#FFFFFF', border: '1px solid var(--cvs-border)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.70rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
          500 m Route Look-Ahead
        </span>
        <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
          {curveMarkers.length > 0 ? `${curveMarkers.length} curve${curveMarkers.length > 1 ? 's' : ''} detected` : 'Straight corridor ahead'}
        </span>
      </div>

      <div style={{ width: '100%', overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block', backgroundColor: '#FFFFFF' }}>
          {/* Thin horizontal base route line */}
          <line x1={padL} y1={28} x2={padL + availW} y2={28} stroke="var(--cvs-border)" strokeWidth="2" strokeLinecap="round" />

          {/* Distance tick marks and readable 12px labels */}
          {[0, 100, 200, 300, 400, 500].map((d) => {
            const gx = padL + (d / 500) * availW;
            return (
              <g key={d}>
                <line x1={gx} y1={24} x2={gx} y2={32} stroke="#94a3b8" strokeWidth="1" />
                <text x={gx} y={48} fill="#64748b" fontSize="12" textAnchor="middle" fontFamily="sans-serif">
                  {d}m
                </text>
              </g>
            );
          })}

          {/* Bus position at 0m */}
          <circle cx={padL} cy={28} r="5" fill="var(--cvs-status-green)" />
          <text x={padL} y={15} fill="var(--cvs-status-green)" fontSize="10" fontWeight="bold" textAnchor="middle" fontFamily="sans-serif">
            BUS
          </text>

          {/* Curve dots along the line */}
          {curveMarkers.map((cm, idx) => {
            const color = getDotColor(cm.radius);
            const arrow = cm.dir === 'left' ? '↰' : cm.dir === 'right' ? '↱' : '';
            return (
              <g key={idx}>
                <circle cx={cm.x} cy={28} r="4.5" fill={color} stroke="#FFFFFF" strokeWidth="1.5" />
                <text x={cm.x} y={15} fill="#1e293b" fontSize="12" fontWeight="600" textAnchor="middle" fontFamily="sans-serif">
                  {arrow}R{Math.round(cm.radius)}m
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * Lightweight SVG Live Chart for EAR (Eye Aspect Ratio) and MAR (Mouth Aspect Ratio)
 * Tracks the last 10 seconds of telemetry with dashed threshold lines from Settings.
 */
export function EarMarLiveChart({ history, earThreshold = 0.21, marThreshold = 0.60, currentEar, currentMar, faceFound = true }) {
  const width = 280;
  const height = 68;
  const padL = 40;
  const padR = 8;
  const padT = 8;
  const padB = 18;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yMax = 0.85;
  const now = Date.now();
  const tMin = now - 10000;

  // Filter history to last 10 seconds
  const pts = (history || []).filter((p) => p.t >= tMin);

  const getX = (t) => padL + Math.max(0, Math.min(1, (t - tMin) / 10000)) * plotW;
  const getY = (val) => padT + (1 - Math.max(0, Math.min(1, val / yMax))) * plotH;

  const earYThresh = getY(earThreshold);
  const marYThresh = getY(marThreshold);

  let earPath = '';
  let marPath = '';
  if (faceFound) {
    if (pts.length >= 2) {
      earPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(p.t).toFixed(1)} ${getY(p.ear).toFixed(1)}`).join(' ');
      marPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(p.t).toFixed(1)} ${getY(p.mar).toFixed(1)}`).join(' ');
    } else if (currentEar != null && currentMar != null) {
      const eVal = Number(currentEar);
      const mVal = Number(currentMar);
      earPath = `M ${padL} ${getY(eVal).toFixed(1)} L ${padL + plotW} ${getY(eVal).toFixed(1)}`;
      marPath = `M ${padL} ${getY(mVal).toFixed(1)} L ${padL + plotW} ${getY(mVal).toFixed(1)}`;
    }
  }

  return (
    <div
      style={{
        padding: '6px 8px',
        backgroundColor: '#FFFFFF',
        border: '1px solid var(--cvs-border)',
        borderRadius: 'var(--radius-sm)',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
        <span style={{ fontWeight: 600 }}>10s Live EAR & MAR</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: faceFound ? 'var(--cvs-status-green)' : 'var(--cvs-text-muted)', fontWeight: 600 }}>
            EAR: {faceFound && currentEar != null ? Number(currentEar).toFixed(2) : 'n/a'}
          </span>
          <span style={{ color: faceFound ? 'var(--cvs-status-amber)' : 'var(--cvs-text-muted)', fontWeight: 600 }}>
            MAR: {faceFound && currentMar != null ? Number(currentMar).toFixed(2) : 'n/a'}
          </span>
        </div>
      </div>

      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', overflow: 'visible' }}>
        <rect x={padL} y={padT} width={plotW} height={plotH} fill="#FAFAF9" stroke="#EDF2F7" strokeWidth="1" rx="2" />

        {/* MAR Threshold dashed line */}
        <line
          x1={padL}
          y1={marYThresh}
          x2={padL + plotW}
          y2={marYThresh}
          stroke="var(--cvs-status-amber)"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <text x={padL - 3} y={marYThresh + 3} textAnchor="end" fontSize="7.5" fill="var(--cvs-status-amber)" fontWeight="600">
          MAR {marThreshold.toFixed(2)}
        </text>

        {/* EAR Threshold dashed line */}
        <line
          x1={padL}
          y1={earYThresh}
          x2={padL + plotW}
          y2={earYThresh}
          stroke="var(--cvs-status-red)"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <text x={padL - 3} y={earYThresh + 3} textAnchor="end" fontSize="7.5" fill="var(--cvs-status-red)" fontWeight="600">
          EAR {earThreshold.toFixed(2)}
        </text>

        {!faceFound ? (
          <text
            x={padL + plotW / 2}
            y={padT + plotH / 2 + 4}
            textAnchor="middle"
            fontSize="10"
            fill="var(--cvs-text-muted)"
            fontWeight="600"
          >
            No face detected
          </text>
        ) : (
          <>
            {/* Live MAR series (Amber) */}
            {marPath && (
              <path d={marPath} fill="none" stroke="var(--cvs-status-amber)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
            )}

            {/* Live EAR series (Status Green) */}
            {earPath && (
              <path d={earPath} fill="none" stroke="var(--cvs-status-green)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </>
        )}

        {/* Time markers */}
        <text x={padL} y={height - 4} fontSize="7" fill="var(--cvs-text-muted)">-10s</text>
        <text x={padL + plotW / 2} y={height - 4} textAnchor="middle" fontSize="7" fill="var(--cvs-text-muted)">-5s</text>
        <text x={padL + plotW} y={height - 4} textAnchor="end" fontSize="7" fill="var(--cvs-text-muted)">now</text>
      </svg>
    </div>
  );
}

/**
 * Clean, single one-line Demo Data Notice with standard status legend.
 */
export function DemoDataNotice() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '8px',
        padding: '6px 12px',
        backgroundColor: '#FAFAF9',
        border: '1px solid var(--cvs-border)',
        borderRadius: 'var(--radius-sm)',
        fontSize: '0.74rem',
        color: 'var(--cvs-text-secondary)',
      }}
    >
      <div>
        <strong style={{ color: 'var(--cvs-text-primary)' }}>Demo data:</strong> positions, fleet and seeded events are simulated.
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.70rem' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: 'var(--cvs-status-green)' }} />
          Good
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: 'var(--cvs-status-amber)' }} />
          Warning
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: 'var(--cvs-status-red)' }} />
          Critical
        </span>
      </div>
    </div>
  );
}

const captureVideoSnapshot = (videoEl) => {
  if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, 320, 180);
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch (err) {
    console.warn('[Snapshot] Failed to capture video snapshot:', err);
    return null;
  }
};

export default function LiveMonitoringView({ snapshot, activeBusReg, onSelectBus }) {
  const { vehicles, events } = snapshot;
  const currentBus = vehicles.find((v) => v.registration === activeBusReg) || vehicles[0] || {};

  // Playback & Monitoring State (3 independent simultaneous panel video sources)
  const [isMonitoringActive, setIsMonitoringActive] = useState(true);
  const [driverVideoSource, setDriverVideoSource] = useState('/demo/driver/real_driver_cabin_trip.mp4');
  const [passengerVideoSource, setPassengerVideoSource] = useState('/demo/passenger/ac_coach_seated.mp4');
  const [roadVideoSource, setRoadVideoSource] = useState('/demo/road/winding_curves.mp4');

  // Video Fit Mode per Panel ('contain' = Fit, 'cover' = Fill; default 'contain')
  const [fitModes, setFitModes] = useState({
    DRIVER: 'contain',
    PASSENGER: 'contain',
    ROAD: 'contain',
  });

  // Dynamic Catalog from /demo/videos.json & Custom Local Clips State
  const [videosConfig, setVideosConfig] = useState(null);
  const [videosConfigError, setVideosConfigError] = useState(null);
  const [customClips, setCustomClips] = useState({
    DRIVER: [],
    PASSENGER: [],
    ROAD: [],
  });

  // Alarm Manager State
  const [activeAlerts, setActiveAlerts] = useState(alarmManager.getActiveAlerts());
  const [isAudioUnlocked, setIsAudioUnlocked] = useState(alarmManager.getIsAudioUnlocked());
  const [isMuted, setIsMuted] = useState(alarmManager.getIsMuted());

  // Fullscreen State
  const [fullscreenPanel, setFullscreenPanel] = useState(null); // 'DRIVER' | 'PASSENGER' | 'ROAD' | null

  // Video Load / Decode Error States
  const [driverVideoError, setDriverVideoError] = useState(null);
  const [passengerVideoError, setPassengerVideoError] = useState(null);
  const [roadVideoError, setRoadVideoError] = useState(null);

  // Passenger detector outputs (MediaPipe efficientdet_lite0)
  const [passengerDetections, setPassengerDetections] = useState([]);
  const [passengerCount, setPassengerCount] = useState(0);
  const [passengerDetectorUnavailable, setPassengerDetectorUnavailable] = useState(false);
  const [incidentTrackerResult, setIncidentTrackerResult] = useState(null);
  const [activePassengerIncident, setActivePassengerIncident] = useState(null);

  // Vision & Sensor Live State
  const [visionMetrics, setVisionMetrics] = useState(visionEngine.getMetrics());
  const [sensorState, setSensorState] = useState(sensorEngine.getState());
  const [gisState, setGisState] = useState(null);
  const [isSimulatedOverspeed, setIsSimulatedOverspeed] = useState(false);
  const [scriptedOverspeed, setScriptedOverspeed] = useState(false);
  const [isOnnxDiagnosticExpanded, setIsOnnxDiagnosticExpanded] = useState(false);
  const [isRouteDetailsExpanded, setIsRouteDetailsExpanded] = useState(false);

  // 10s Rolling history buffer for Live EAR & MAR Chart
  const earMarHistoryRef = useRef([]);
  const [earMarHistory, setEarMarHistory] = useState([]);

  // Panel Container Refs for Fullscreen API
  const driverPanelRef = useRef(null);
  const passengerPanelRef = useRef(null);
  const roadPanelRef = useRef(null);

  // DOM Refs for each of the three simultaneous video elements
  const driverVideoRef = useRef(null);
  const driverCanvasRef = useRef(null);
  const passengerVideoRef = useRef(null);
  const passengerCanvasRef = useRef(null);
  const roadVideoRef = useRef(null);
  const roadCanvasRef = useRef(null);
  const loggedGisErrors = useRef(new Set());
  const passengerCountBufferRef = useRef([]); // Rolling samples buffer for passenger count smoothing (2.5s window)

  // Hidden file inputs for "Add video from computer..." (URL.createObjectURL)
  const driverFileInputRef = useRef(null);
  const passengerFileInputRef = useRef(null);
  const roadFileInputRef = useRef(null);
  const activeObjectUrlsRef = useRef(new Set());

  // Cleanup object URLs on unmount to prevent memory leaks
  useEffect(() => {
    const urls = activeObjectUrlsRef.current;
    return () => {
      urls.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {}
      });
      urls.clear();
    };
  }, []);

  // Fetch /demo/videos.json on mount
  useEffect(() => {
    let isMounted = true;
    fetch('/demo/videos.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (isMounted) {
          setVideosConfig(data);
          setVideosConfigError(null);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.warn('[LiveMonitoring] Failed to fetch /demo/videos.json:', err);
          setVideosConfigError('demo/videos.json configuration unavailable');
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Local file selection via URL.createObjectURL (in-memory, not uploaded or saved)
  const handleLocalFileSelect = (panelKey, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    activeObjectUrlsRef.current.add(objectUrl);
    const newOption = {
      label: `📁 ${file.name}`,
      value: objectUrl,
      isLocal: true,
    };
    setCustomClips((prev) => ({
      ...prev,
      [panelKey]: [...prev[panelKey], newOption],
    }));
    if (panelKey === 'DRIVER') {
      setDriverVideoSource(objectUrl);
    } else if (panelKey === 'PASSENGER') {
      setPassengerVideoSource(objectUrl);
    } else if (panelKey === 'ROAD') {
      setRoadVideoSource(objectUrl);
    }
    e.target.value = '';
  };

  const handleSourceChange = (panelKey, val) => {
    if (val === '__ADD_LOCAL_FILE__') {
      if (panelKey === 'DRIVER') driverFileInputRef.current?.click();
      else if (panelKey === 'PASSENGER') passengerFileInputRef.current?.click();
      else if (panelKey === 'ROAD') roadFileInputRef.current?.click();
      return;
    }
    if (panelKey === 'DRIVER') setDriverVideoSource(val);
    else if (panelKey === 'PASSENGER') setPassengerVideoSource(val);
    else if (panelKey === 'ROAD') setRoadVideoSource(val);
  };

  const getPanelOptions = (panelKey) => {
    const cfg = videosConfig || fallbackVideoConfig;
    const custom = customClips[panelKey] || [];
    if (panelKey === 'DRIVER') {
      const list = (cfg.driver || []).map((item) => ({
        label: `👤 ${item.label}`,
        value: `/demo/driver/${item.file}`,
      }));
      return [
        { label: '📷 Local Webcam', value: 'WEBCAM' },
        ...list,
        ...custom,
        { label: '📁 + Add video from computer...', value: '__ADD_LOCAL_FILE__' },
      ];
    } else if (panelKey === 'PASSENGER') {
      const list = (cfg.passenger || cfg.saloon || []).map((item) => ({
        label: `👥 ${item.label}`,
        value: `/demo/passenger/${item.file}`,
      }));
      return [
        ...list,
        { label: '🚫 No Saloon Feed', value: 'NONE' },
        ...custom,
        { label: '📁 + Add video from computer...', value: '__ADD_LOCAL_FILE__' },
      ];
    } else if (panelKey === 'ROAD') {
      const list = (cfg.road || []).map((item) => ({
        label: `🛣️ ${item.label}`,
        value: `/demo/road/${item.file}`,
      }));
      return [
        ...list,
        ...custom,
        { label: '📁 + Add video from computer...', value: '__ADD_LOCAL_FILE__' },
      ];
    }
    return [];
  };

  const renderFitFillToggle = (panelKey) => (
    <div
      style={{
        display: 'inline-flex',
        borderRadius: '4px',
        border: '1px solid var(--cvs-border)',
        overflow: 'hidden',
        fontSize: '0.66rem',
        backgroundColor: 'var(--cvs-bg)',
      }}
    >
      <button
        type="button"
        onClick={() => setFitModes((prev) => ({ ...prev, [panelKey]: 'contain' }))}
        style={{
          padding: '2px 8px',
          border: 'none',
          backgroundColor: fitModes[panelKey] === 'contain' ? 'var(--cvs-primary)' : 'transparent',
          color: fitModes[panelKey] === 'contain' ? '#ffffff' : 'var(--cvs-text-secondary)',
          cursor: 'pointer',
          fontWeight: fitModes[panelKey] === 'contain' ? 700 : 500,
          transition: 'all 0.15s ease',
        }}
        title="Fit (letterbox / show full frame)"
      >
        Fit
      </button>
      <button
        type="button"
        onClick={() => setFitModes((prev) => ({ ...prev, [panelKey]: 'cover' }))}
        style={{
          padding: '2px 8px',
          border: 'none',
          borderLeft: '1px solid var(--cvs-border)',
          backgroundColor: fitModes[panelKey] === 'cover' ? 'var(--cvs-primary)' : 'transparent',
          color: fitModes[panelKey] === 'cover' ? '#ffffff' : 'var(--cvs-text-secondary)',
          cursor: 'pointer',
          fontWeight: fitModes[panelKey] === 'cover' ? 700 : 500,
          transition: 'all 0.15s ease',
        }}
        title="Fill (crop frame to fill panel)"
      >
        Fill
      </button>
    </div>
  );

  // Fullscreen Toggle Handler using HTML5 Fullscreen API
  const handleToggleFullscreen = (panelRef) => {
    if (!document.fullscreenElement) {
      if (panelRef.current?.requestFullscreen) {
        panelRef.current.requestFullscreen().catch((err) => {
          console.warn('[Fullscreen] Request failed:', err);
        });
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch((err) => {
          console.warn('[Fullscreen] Exit failed:', err);
        });
      }
    }
  };

  // Listen to Fullscreen Change Event
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl = document.fullscreenElement;
      if (fsEl === driverPanelRef.current) {
        setFullscreenPanel('DRIVER');
      } else if (fsEl === passengerPanelRef.current) {
        setFullscreenPanel('PASSENGER');
      } else if (fsEl === roadPanelRef.current) {
        setFullscreenPanel('ROAD');
      } else {
        setFullscreenPanel(null);
      }
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Derived Cabin Status (Real MediaPipe EfficientDet-Lite0 count)
  const hasBusSpecificCap = typeof currentBus.capacity === 'number' && currentBus.capacity > 0;
  const busCap = hasBusSpecificCap ? currentBus.capacity : (snapshot?.thresholds?.busCapacity || 32);
  const busCapSource = hasBusSpecificCap ? `Bus spec (${currentBus.registration})` : 'Settings standard';
  const isPassengerOvercrowded = passengerCount !== null && passengerCount > busCap;
  const occupancyPercent = passengerCount !== null ? Math.min(100, Math.round((passengerCount / busCap) * 100)) : 0;

  // Derived Road Status (Physics formula: v_safe = 3.6 * sqrt(R * g * (e + f)))
  const gisAvailable = gisState != null && gisState.curveRadius != null;
  const curveRadius = gisAvailable ? Math.round(gisState.curveRadius) : null;
  const curveDist = gisAvailable && gisState.distanceToCurve != null ? Math.round(gisState.distanceToCurve) : null;
  const curveDirection = gisState?.curveDirection || 'straight';
  const curveGradient = gisState?.gradient != null ? gisState.gradient : 0;
  const currentAltitude = gisState?.altitude_m != null ? Math.round(gisState.altitude_m) : null;
  const lookAheadData = gisState?.lookAhead || [];
  const safeSpeed = gisState?.safeSpeedKmh != null ? Math.round(gisState.safeSpeedKmh) : null;
  const warningDist = gisState?.warningDistance != null ? Math.round(gisState.warningDistance) : null;
  // Determine whether a curve is ahead within 500m (Item 1 edge case)
  const hasCurveAhead = Boolean(
    gisAvailable &&
    curveDist != null &&
    curveDist <= 500 &&
    curveRadius != null &&
    (curveDirection === 'left' || curveDirection === 'right' || curveRadius < 300)
  );

  // Simulated speed follows safe limit near curves unless "Simulate Overspeed" is pressed
  const baseSimSpeed = currentBus.speed || 38;
  const isNearCurve = gisAvailable && curveDist != null && curveDist <= Math.max(warningDist || 50, 60);
  const compliantSimSpeed = isNearCurve && safeSpeed != null ? Math.min(baseSimSpeed, safeSpeed) : baseSimSpeed;
  const currentSpeed = isSimulatedOverspeed
    ? Math.round((safeSpeed || 30) + 16)
    : (sensorState.speedKmh || compliantSimSpeed);

  // Speed Margin: safe minus current (Item 1)
  const speedMargin = (safeSpeed != null && currentSpeed != null) ? (safeSpeed - currentSpeed) : null;

  // Unified Road Risk Tier & Status Line (Item 1 & Item 5 - computed from the same two numbers so they NEVER disagree)
  let roadRiskTier = 'LOW'; // 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN'
  let roadStatusText = '';
  let roadStatusColor = '';

  if (currentSpeed == null) {
    roadRiskTier = 'UNKNOWN';
    roadStatusText = 'n/a';
    roadStatusColor = 'var(--cvs-text-muted)';
  } else if (!hasCurveAhead || safeSpeed == null) {
    roadRiskTier = 'LOW';
    roadStatusText = 'Within safe speed';
    roadStatusColor = 'var(--cvs-status-green)';
  } else if (currentSpeed > safeSpeed) {
    roadRiskTier = 'HIGH';
    roadStatusText = `Slow down: ${currentSpeed} vs ${safeSpeed}`;
    roadStatusColor = 'var(--cvs-status-red)';
  } else if (currentSpeed >= Math.round(0.9 * safeSpeed)) {
    roadRiskTier = 'MEDIUM';
    roadStatusText = 'Within 10% of safe speed';
    roadStatusColor = 'var(--cvs-status-amber)';
  } else {
    roadRiskTier = 'LOW';
    roadStatusText = 'Within safe speed';
    roadStatusColor = 'var(--cvs-status-green)';
  }

  const isOverspeed = roadRiskTier === 'HIGH';
  const roadRiskLevel = roadRiskTier === 'HIGH' ? 'High' : roadRiskTier === 'MEDIUM' ? 'Medium' : roadRiskTier === 'LOW' ? 'Low' : 'n/a';

  // 1. Initialize Engines & Alarm Listeners
  useEffect(() => {
    alarmManager.unlockAudio().then((unlocked) => {
      setIsAudioUnlocked(unlocked);
    });

    arbitrationEngine.startEvaluationLoop();

    const unsubAlerts = alarmManager.on('alertsChanged', (list) => {
      setActiveAlerts([...list]);
    });

    const unsubAudioUnlocked = alarmManager.on('audioUnlocked', (unlocked) => {
      setIsAudioUnlocked(unlocked);
    });

    const unsubMute = alarmManager.on('muteChanged', (muted) => {
      setIsMuted(muted);
    });

    const unsubVision = visionEngine.on('metricsUpdate', (m) => {
      setVisionMetrics(m);
      const now = Date.now();
      const ear = m?.ear != null ? Number(m.ear) : null;
      const mar = m?.mar != null ? Number(m.mar) : null;
      if (ear !== null && mar !== null && !isNaN(ear) && !isNaN(mar)) {
        const next = [...earMarHistoryRef.current, { t: now, ear, mar }].filter((p) => p.t >= now - 10000);
        earMarHistoryRef.current = next;
        setEarMarHistory(next);
      }
    });
    const unsubCand = visionEngine.on('candidateViolation', (c) => arbitrationEngine.ingestVisionCandidate(c));

    const unsubSensor = sensorEngine.on('stateUpdate', (s) => {
      setSensorState(s);
      arbitrationEngine.updateSensorState(s);
    });

    const unsubHarsh = sensorEngine.on('harshCornering', (hc) => {
      arbitrationEngine.ingestHarshCornering(hc);
    });

    const unsubConfirmed = arbitrationEngine.on('confirmedViolation', (rec) => {
      const isPhone = rec.violation_type === 'PHONE_USE' || String(rec.type || '').toUpperCase().includes('PHONE');
      const isDrowsy = rec.violation_type === 'DROWSINESS' || String(rec.type || '').toUpperCase().includes('DROWS');
      const isCurve = rec.violation_type === 'OVERSPEED_CURVE' || String(rec.type || '').toUpperCase().includes('CURVE');
      const isCrowd = rec.violation_type === 'OVERCROWDING' || String(rec.type || '').toUpperCase().includes('CROWD');
      const isBraking = rec.violation_type === 'HARSH_BRAKING' || String(rec.type || '').toUpperCase().includes('BRAK');
      const isCornering = rec.violation_type === 'HARSH_CORNERING' || String(rec.type || '').toUpperCase().includes('CORNER');

      // Overspeed or telematics alerts during simulation mode are flagged simulated
      const isSim = Boolean(
        rec.isSimulated ||
        rec.is_simulated ||
        rec.sensor_mode === 'SIMULATION' ||
        rec.sensor_mode === 'IMU_DEAD_RECKONING' ||
        rec.sensor_mode === 'OFFLINE' ||
        sensorState.simulationActive ||
        isSimulatedOverspeed
      );

      let source = ALERT_SOURCES.DRIVER;
      if (isSim && (isCurve || isBraking || isCornering)) source = 'Vehicle sensors (simulated)';
      else if (isCrowd) source = ALERT_SOURCES.CABIN;
      else if (isCurve) source = ALERT_SOURCES.ROAD;
      else if (isBraking || isCornering) source = 'Vehicle Telematics (IMU)';

      const normType = isSim && isCurve
        ? 'Overspeed on curve (Simulated)'
        : (isPhone ? 'Phone use' : (rec.violation_type?.replace('_', ' ') || 'Safety Advisory'));
      const normSev = isPhone ? 'CRITICAL' : (rec.severity || 'ADVISORY');

      alarmManager.triggerAlert({
        source,
        type: normType,
        severity: normSev,
        details: isPhone
          ? 'Mobile phone usage detected while vehicle in motion.'
          : isDrowsy
          ? 'Prolonged eye closure / micro-sleep detected!'
          : isCurve
          ? `Speed ${rec.speed_actual || sensorState.speedKmh || 38} km/h exceeds safe curve limit (${rec.speed_safe || 33} km/h).`
          : isCrowd
          ? 'Saloon occupancy exceeds permitted passenger capacity.'
          : (rec.advisory_text || 'Safety threshold reached.'),
        record: rec,
        isSimulated: isSim,
      });

      const isDrowsyType = rec.violation_type === 'DROWSINESS';
      const isPhoneType = rec.violation_type === 'PHONE_USE';
      const isDistractionType = rec.violation_type === 'DISTRACTION';
      const eventSource = isSim
        ? 'simulated'
        : (isDrowsyType || isPhoneType || isDistractionType)
        ? (driverVideoSource === 'WEBCAM' ? 'live' : 'recorded')
        : 'recorded';

      let snapshot = null;
      if (!isSim) {
        if (isDrowsyType || isPhoneType || isDistractionType || normType.toLowerCase().includes('yawn')) {
          snapshot = captureVideoSnapshot(driverVideoRef.current);
        } else if (normType.toLowerCase().includes('passenger') || normType.toLowerCase().includes('crowd')) {
          snapshot = captureVideoSnapshot(passengerVideoRef.current);
        } else if (normType.toLowerCase().includes('curve') || normType.toLowerCase().includes('speed')) {
          snapshot = captureVideoSnapshot(roadVideoRef.current);
        }
      }

      fleetStore.addEvent({
        bus: currentBus.registration,
        driver: currentBus.driverName,
        source: eventSource,
        type: normType,
        severity: normSev,
        location: `Corridor Milestone (33.084°N, 75.326°E)`,
        speedActual: rec.speed_actual || sensorState.speedKmh || 38,
        speedSafe: rec.speed_safe || safeSpeed || 30,
        ear: visionMetrics.ear,
        mar: visionMetrics.mar,
        evidenceSnapshot: snapshot,
        details: isPhone
          ? 'Mobile phone usage detected while vehicle in motion.'
          : (rec.advisory_text || 'Safety threshold reached.'),
        isSimulated: isSim,
      });
    });

    // GIS evaluation loop (Patnitop corridor) — reads only from evaluateUpcomingRoad
    const runGisEvaluation = (speedOverride = null) => {
      if (!gisEngine.isReady()) return;
      try {
        const lat = sensorState.lat || 33.08415;
        const lon = sensorState.lon || 75.32612;
        const heading = sensorState.heading || 80;
        const sensorMode = sensorState.sensorMode || 'SIMULATION';
        const baseSpeed = currentBus.speed || 38;

        // In simulation, follow the safe limit near curves unless simulate overspeed is active
        const safeLimit = gisState?.safeSpeedKmh;
        const distAhead = gisState?.distanceToCurve;
        const warnDist = gisState?.warningDistance || 50;
        const isNear = distAhead != null && distAhead <= Math.max(warnDist, 60);
        const compliantSpeed = isNear && safeLimit != null ? Math.min(baseSpeed, Math.floor(safeLimit)) : baseSpeed;

        const effectiveSpeed = speedOverride != null
          ? speedOverride
          : isSimulatedOverspeed
          ? Math.round((safeLimit || 33) + 16)
          : (sensorState.speedKmh || compliantSpeed);

        const res = gisEngine.evaluateUpcomingRoad(lat, lon, effectiveSpeed, heading, sensorMode);
        setGisState(res);
        arbitrationEngine.ingestGisEvaluation(res);
      } catch (err) {
        const errKey = err?.message || String(err);
        if (!loggedGisErrors.current.has(errKey)) {
          loggedGisErrors.current.add(errKey);
          console.warn('[LiveMonitoring] GIS evaluation error:', err);
        }
      }
    };

    gisEngine.initialize('jk_nh44').then(() => {
      runGisEvaluation();
    }).catch((err) => {
      const errKey = err?.message || String(err);
      if (!loggedGisErrors.current.has(errKey)) {
        loggedGisErrors.current.add(errKey);
        console.warn('[LiveMonitoring] GIS initialization error:', err);
      }
    });

    const gisInterval = setInterval(() => {
      runGisEvaluation();
    }, 1000);

    return () => {
      clearInterval(gisInterval);
      unsubAlerts();
      unsubAudioUnlocked();
      unsubMute();
      unsubVision();
      unsubCand();
      unsubSensor();
      unsubHarsh();
      unsubConfirmed();
    };
  }, [currentBus.registration, isSimulatedOverspeed]);

  // 2. Driver Video Player Binding (Webcam or In-Cabin Video)
  useEffect(() => {
    const v = driverVideoRef.current;
    if (!v) return;

    if (!isMonitoringActive) {
      v.pause();
      return;
    }

    if (driverVideoSource === 'WEBCAM') {
      navigator.mediaDevices?.getUserMedia({ video: { width: 640, height: 480 } })
        .then((stream) => {
          v.srcObject = stream;
          v.play().catch(() => {});
          visionEngine.setLiveStream(stream, v, 'user', 'WEBCAM');
          setDriverVideoError(null);
        })
        .catch((err) => {
          console.warn('[LiveMonitoring] Webcam unavailable:', err);
          setDriverVideoError(`Camera access was denied or hardware is unavailable (${err.name || 'NotAllowedError'}).`);
        });
      return () => {
        if (v.srcObject?.getTracks) v.srcObject.getTracks().forEach((t) => t.stop());
      };
    } else {
      if (v.srcObject) {
        v.srcObject.getTracks().forEach((t) => t.stop());
        v.srcObject = null;
      }
      v.src = driverVideoSource;
      v.loop = true;
      v.muted = true;
      v.playsInline = true;
      v.play().catch((err) => {
        console.warn('[LiveMonitoring] Driver video playback error:', err);
      });
      visionEngine.setLiveStream(null, v, 'user', driverVideoSource);
    }
  }, [driverVideoSource, isMonitoringActive]);

  // 3. Passenger Video Player Binding
  useEffect(() => {
    const v = passengerVideoRef.current;
    if (!v) return;

    if (!isMonitoringActive || passengerVideoSource === 'NONE') {
      v.pause();
      if (passengerVideoSource === 'NONE') {
        v.removeAttribute('src');
        v.load();
      }
      return;
    }

    v.src = passengerVideoSource;
    v.loop = true;
    v.muted = true;
    v.playsInline = true;
    v.play().catch((err) => {
      console.warn('[LiveMonitoring] Passenger video playback error:', err);
    });
  }, [passengerVideoSource, isMonitoringActive]);

  // Reset detections and incident tracker when saloon feed changes
  useEffect(() => {
    passengerIncidentTracker.reset();
    passengerCountBufferRef.current = [];
    setIncidentTrackerResult(null);
    setActivePassengerIncident(null);
    if (passengerVideoSource === 'NONE') {
      setPassengerDetections([]);
      setPassengerCount(0);
      setPassengerVideoError(null);
    }
  }, [passengerVideoSource]);

  // 4. Road Windshield Video Player Binding
  useEffect(() => {
    const v = roadVideoRef.current;
    if (!v) return;

    if (!isMonitoringActive) {
      v.pause();
      return;
    }

    v.src = roadVideoSource;
    v.loop = true;
    v.muted = true;
    v.playsInline = true;
    v.play().catch((err) => {
      console.warn('[LiveMonitoring] Road video playback error:', err);
    });
  }, [roadVideoSource, isMonitoringActive]);

  // 5. Driver Real-Time Canvas Overlay Renderer (with letterbox / pillarbox mapping)
  useEffect(() => {
    let animId;
    const renderDriver = () => {
      const canvas = driverCanvasRef.current;
      const video = driverVideoRef.current;
      if (canvas && video) {
        const w = canvas.clientWidth || 320;
        const h = canvas.clientHeight || 170;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, w, h);
          ctx.clip();

          const rect = getVideoDisplayRect(w, h, video.videoWidth || 640, video.videoHeight || 480, fitModes.DRIVER);

          // Draw driver face bounding box when face is detected
          if (visionMetrics.faceFound && visionMetrics.faceBox) {
            const box = visionMetrics.faceBox;
            const bx = rect.offsetX + box.x * rect.displayW;
            const by = rect.offsetY + box.y * rect.displayH;
            const bw = box.width * rect.displayW;
            const bh = box.height * rect.displayH;

            let strokeColor = '#2E7D5B';
            if (visionMetrics.isDrowsy) strokeColor = '#C0392B';
            else if (visionMetrics.isYawning || visionMetrics.isDistracted) strokeColor = '#D9962B';
            else if (visionMetrics.phoneDetected) strokeColor = '#C0392B';

            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, by, bw, bh);

            // Label badge above or inside box (driven strictly by MediaPipe EAR/MAR)
            const stateLabel = visionMetrics.isDrowsy
              ? 'Drowsy'
              : visionMetrics.isYawning
              ? 'Yawning'
              : visionMetrics.isDistracted
              ? 'Distracted'
              : 'Driver Face';
            ctx.font = 'bold 9px monospace';
            const textW = ctx.measureText(stateLabel).width;
            ctx.fillStyle = strokeColor;
            ctx.fillRect(bx, Math.max(rect.offsetY, by - 14), textW + 6, 14);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(stateLabel, bx + 3, Math.max(rect.offsetY + 10, by - 3));

            // Phone Box if detected
            if (visionMetrics.phoneDetected && visionMetrics.phoneBox) {
              const pBox = visionMetrics.phoneBox;
              const px = rect.offsetX + pBox.x * rect.displayW;
              const py = rect.offsetY + pBox.y * rect.displayH;
              const pw = pBox.width * rect.displayW;
              const ph = pBox.height * rect.displayH;

              ctx.strokeStyle = '#C0392B';
              ctx.fillStyle = 'rgba(192, 57, 43, 0.25)';
              ctx.fillRect(px, py, pw, ph);
              ctx.strokeRect(px, py, pw, ph);

              ctx.fillStyle = '#C0392B';
              ctx.fillRect(px, Math.max(rect.offsetY, py - 14), 50, 14);
              ctx.fillStyle = '#ffffff';
              ctx.fillText('Phone', px + 3, Math.max(rect.offsetY + 10, py - 3));
            }
          } else if (!visionMetrics.faceFound && driverVideoSource !== 'NONE' && video.readyState >= 2) {
            // Draw subtle "No face detected" watermark banner on canvas
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.fillRect(rect.offsetX + 8, rect.offsetY + 8, 114, 20);
            ctx.font = 'bold 10px monospace';
            ctx.fillStyle = '#94a3b8';
            ctx.fillText('No face detected', rect.offsetX + 14, rect.offsetY + 22);
          }

          ctx.restore();
        }
      }
      animId = requestAnimationFrame(renderDriver);
    };

    animId = requestAnimationFrame(renderDriver);
    return () => cancelAnimationFrame(animId);
  }, [driverVideoSource, visionMetrics, fitModes.DRIVER]);

  // 6. Passenger Panel Detector & Canvas Overlay (MediaPipe EfficientDet-Lite0)
  useEffect(() => {
    let animId;
    let lastDetectionTime = 0;

    const processPassengerFrame = (now) => {
      const v = passengerVideoRef.current;
      const canvas = passengerCanvasRef.current;

      if (passengerVideoSource === 'NONE' || passengerVideoError) {
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        animId = requestAnimationFrame(processPassengerFrame);
        return;
      }

      if (v && !v.paused && v.readyState >= 2 && v.videoWidth > 0) {
        // Run MediaPipe ObjectDetector at ~4 Hz (every 240ms) to conserve CPU/GPU
        if (now - lastDetectionTime >= 240) {
          lastDetectionTime = now;
          const result = visionEngine.detectPassengers(v);
          if (result) {
            if (result.unavailable) {
              setPassengerDetectorUnavailable(true);
              setPassengerDetections([]);
              passengerCountBufferRef.current = [];
              setPassengerCount(0);
            } else {
              setPassengerDetectorUnavailable(false);
              if (Array.isArray(result.detections)) {
                setPassengerDetections(result.detections);

                // Rolling average filter over 2.5s window to stabilize person count against detection jitter
                const rawCount = Number(result.count || 0);
                passengerCountBufferRef.current.push({ count: rawCount, time: now });
                const windowCutoff = now - 2500;
                passengerCountBufferRef.current = passengerCountBufferRef.current.filter((s) => s.time >= windowCutoff);
                const smoothedCount = passengerCountBufferRef.current.length > 0
                  ? Math.round(passengerCountBufferRef.current.reduce((acc, s) => acc + s.count, 0) / passengerCountBufferRef.current.length)
                  : rawCount;
                setPassengerCount(smoothedCount);

                // Run passenger incident prototype analysis on detections
                const currentThresholds = snapshot?.thresholds || {};
                const trackingRes = passengerIncidentTracker.update(
                  result.detections,
                  v.currentTime ? Math.round(v.currentTime * 1000) : now,
                  v.videoWidth || 640,
                  v.videoHeight || 480,
                  currentThresholds
                );
                setIncidentTrackerResult(trackingRes);

                // Confirm an incident only if it persists for configurable window (default 1.4s) + 30s cooldown and enabled in Demo Controls
                if (trackingRes.incidentConfirmed && snapshot?.thresholds?.enablePassengerIncidentDetection) {
                  const incidentDetail = trackingRes.critA
                    ? `Sudden torso tilt (${trackingRes.maxTiltDeg}°) / displacement (${trackingRes.maxDisplacement}px) detected in saloon.`
                    : `Collective motion spike across ${trackingRes.spikeCount} passengers detected in saloon.`;

                  const newIncident = {
                    id: `pax-${Date.now().toString(36)}`,
                    timestamp: new Date().toISOString(),
                    source: 'Saloon CAM-03',
                    type: 'Passenger incident (prototype - unvalidated)',
                    severity: 'CRITICAL',
                    details: incidentDetail,
                  };
                  setActivePassengerIncident(newIncident);

                  // Spoken alert & in-cabin banner through alarmManager (Priority 2)
                  alarmManager.triggerAlert({
                    source: 'Saloon CAM-03',
                    type: 'Passenger incident (prototype - unvalidated)',
                    severity: 'CRITICAL',
                    details: incidentDetail,
                    customPhrase: 'Passenger incident detected in saloon.',
                    isSimulated: false,
                  });

                  const paxSnapshot = captureVideoSnapshot(passengerVideoRef.current);

                  // Add event to Events feed and Blackbox tamper-evident hash chain (does not change driver score)
                  fleetStore.addEvent({
                    bus: currentBus.registration,
                    driver: currentBus.driverName,
                    source: 'Saloon CAM-03',
                    type: 'Passenger incident (prototype - unvalidated)',
                    severity: 'CRITICAL',
                    location: 'Saloon Cabin CAM-03',
                    speedActual: currentSpeed || 38,
                    speedSafe: safeSpeed || 30,
                    evidenceSnapshot: paxSnapshot,
                    details: incidentDetail,
                    isSimulated: false,
                  });
                }
              }
            }
          }
        }

        // Render detected person bounding boxes onto canvas mapped via getVideoDisplayRect
        if (canvas) {
          const w = canvas.clientWidth || 320;
          const h = canvas.clientHeight || 170;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, w, h);
            ctx.clip();

            const rect = getVideoDisplayRect(w, h, v.videoWidth, v.videoHeight, fitModes.PASSENGER);

            if (passengerDetections.length > 0) {
              passengerDetections.forEach((det) => {
                const box = det.boundingBox;
                if (!box) return;
                const bx = rect.offsetX + box.originX * rect.scale;
                const by = rect.offsetY + box.originY * rect.scale;
                const bw = box.width * rect.scale;
                const bh = box.height * rect.scale;

                // Check if this detection belongs to an affected track (only if enabled)
                const isPaxIncidentActive = Boolean(snapshot?.thresholds?.enablePassengerIncidentDetection);
                const isAffected = isPaxIncidentActive && incidentTrackerResult?.affectedTracks?.some(
                  (t) => Math.hypot((t.cx - (box.originX + box.width / 2)), (t.cy - (box.originY + box.height / 2))) < 40
                );

                const strokeColor = isAffected ? '#DC2626' : '#2E7D5B';
                const fillColor = isAffected ? 'rgba(220, 38, 38, 0.88)' : 'rgba(46, 125, 91, 0.88)';

                ctx.strokeStyle = strokeColor;
                ctx.lineWidth = isAffected ? 2.5 : 1.8;
                ctx.strokeRect(bx, by, bw, bh);

                // Detection confidence badge
                const label = isAffected
                  ? `Incident Warning (${(det.score * 100).toFixed(0)}%)`
                  : `Person ${(det.score * 100).toFixed(0)}%`;
                ctx.font = 'bold 9px monospace';
                const textW = ctx.measureText(label).width;
                ctx.fillStyle = fillColor;
                ctx.fillRect(bx, Math.max(rect.offsetY, by - 13), textW + 6, 13);
                ctx.fillStyle = '#ffffff';
                ctx.fillText(label, bx + 3, Math.max(rect.offsetY + 10, by - 3));
              });
            }

            // Draw incident banner on saloon canvas overlay if active and enabled in Demo Controls
            const isPaxEnabledForOverlay = Boolean(snapshot?.thresholds?.enablePassengerIncidentDetection);
            if (isPaxEnabledForOverlay && (incidentTrackerResult?.incidentActive || activePassengerIncident)) {
              const bannerText = 'Passenger incident (prototype - unvalidated): Motion spike / displacement';
              ctx.font = 'bold 9px monospace';
              const textW = ctx.measureText(bannerText).width;
              ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
              ctx.fillRect(rect.offsetX + 8, rect.offsetY + 8, textW + 16, 20);
              ctx.fillStyle = '#FFFFFF';
              ctx.fillText(bannerText, rect.offsetX + 16, rect.offsetY + 22);
            }

            ctx.restore();
          }
        }
      }

      animId = requestAnimationFrame(processPassengerFrame);
    };

    animId = requestAnimationFrame(processPassengerFrame);
    return () => cancelAnimationFrame(animId);
  }, [passengerDetections, passengerVideoSource, passengerVideoError, fitModes.PASSENGER, incidentTrackerResult, activePassengerIncident, snapshot?.thresholds, currentBus.registration, currentBus.driverName, currentSpeed, safeSpeed]);

  // 7. Road Real-Time Canvas Overlay Renderer
  useEffect(() => {
    let animId;
    const renderRoad = () => {
      const canvas = roadCanvasRef.current;
      const v = roadVideoRef.current;
      if (canvas && v) {
        const w = canvas.clientWidth || 320;
        const h = canvas.clientHeight || 170;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, w, h);
          ctx.clip();

          const rect = getVideoDisplayRect(w, h, v.videoWidth || 640, v.videoHeight || 360, fitModes.ROAD);

          // Road corridor guide mapped within video display rect
          ctx.strokeStyle = 'rgba(6, 182, 212, 0.7)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(rect.offsetX + rect.displayW * 0.15, rect.offsetY + rect.displayH);
          ctx.lineTo(rect.offsetX + rect.displayW * 0.45, rect.offsetY + rect.displayH * 0.55);
          ctx.moveTo(rect.offsetX + rect.displayW * 0.85, rect.offsetY + rect.displayH);
          ctx.lineTo(rect.offsetX + rect.displayW * 0.55, rect.offsetY + rect.displayH * 0.55);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.restore();
        }
      }
      animId = requestAnimationFrame(renderRoad);
    };

    animId = requestAnimationFrame(renderRoad);
    return () => cancelAnimationFrame(animId);
  }, [fitModes.ROAD]);

  // Derived Driver Status (strictly driven by MediaPipe EAR / MAR / HeadPose geometry)
  let driverStatusText = 'Attentive';
  let driverStatusColor = 'var(--cvs-status-green)';
  if (!visionMetrics.faceFound) {
    driverStatusText = 'No face detected';
    driverStatusColor = 'var(--cvs-text-muted)';
  } else if (visionMetrics.isDrowsy) {
    driverStatusText = 'Drowsy';
    driverStatusColor = 'var(--cvs-status-red)';
  } else if (visionMetrics.phoneDetected) {
    driverStatusText = 'Phone in Hand';
    driverStatusColor = 'var(--cvs-status-red)';
  } else if (visionMetrics.isYawning) {
    driverStatusText = 'Yawning';
    driverStatusColor = 'var(--cvs-status-amber)';
  } else if (visionMetrics.isDistracted) {
    driverStatusText = 'Distracted';
    driverStatusColor = 'var(--cvs-status-amber)';
  }

  // Independent panel border flashing states
  const driverFlash = alarmManager.getPanelFlashingState(ALERT_SOURCES.DRIVER);
  const cabinFlash = alarmManager.getPanelFlashingState(ALERT_SOURCES.CABIN);
  const roadFlash = alarmManager.getPanelFlashingState(ALERT_SOURCES.ROAD);

  const driverBorderClass = driverFlash === 'CRITICAL' ? 'panel-flashing-critical' : driverFlash === 'ADVISORY' ? 'panel-flashing-advisory' : '';
  const cabinBorderClass = cabinFlash === 'CRITICAL' ? 'panel-flashing-critical' : cabinFlash === 'ADVISORY' ? 'panel-flashing-advisory' : '';
  const roadBorderClass = roadFlash === 'CRITICAL' ? 'panel-flashing-critical' : roadFlash === 'ADVISORY' ? 'panel-flashing-advisory' : '';

  // Last 5 events for this bus
  const recentEvents = (events || [])
    .filter((e) => !activeBusReg || e.bus === activeBusReg)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 5);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Demo Data Notice once per page with small legend */}
      <DemoDataNotice />

      {/* Audio Autoplay Blocked Notice (Requirement 6) */}
      {!isAudioUnlocked && (
        <div
          onClick={() => {
            alarmManager.unlockAudio();
            setIsAudioUnlocked(true);
          }}
          style={{
            cursor: 'pointer',
            backgroundColor: '#FEF3C7',
            border: '1px solid #F59E0B',
            borderRadius: 'var(--radius-sm)',
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <VolumeX size={16} style={{ color: '#D97706', flexShrink: 0 }} />
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#92400E' }}>
              Audio alerts muted by browser autoplay policy.
            </span>
          </div>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#B45309', textDecoration: 'underline' }}>
            Click to enable sound
          </span>
        </div>
      )}

      {/* Top Bar: Bus Selector, Driver, Mute, Start/Stop */}
      <div className="cvs-card" style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--cvs-text-muted)', display: 'block' }}>
              Select Vehicle
            </span>
            <select
              value={currentBus.registration}
              onChange={(e) => onSelectBus(e.target.value)}
              className="cvs-select font-id"
              style={{ fontWeight: 700, padding: '4px 10px', fontSize: '0.85rem' }}
            >
              {vehicles.map((v) => (
                <option key={v.registration} value={v.registration}>
                  {v.registration} — {v.model?.slice(0, 20)}
                </option>
              ))}
            </select>
          </div>

          <div style={{ borderLeft: '1px solid var(--cvs-border)', paddingLeft: '14px' }}>
            <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--cvs-text-muted)', display: 'block' }}>
              Primary User (Driver)
            </span>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
              {currentBus.driverName || '—'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Master Mute Button (Requirement 3) */}
          <button
            type="button"
            onClick={() => {
              alarmManager.unlockAudio();
              setIsAudioUnlocked(true);
              const nextMuted = alarmManager.toggleMute();
              setIsMuted(nextMuted);
            }}
            className="btn btn-secondary"
            title={isMuted ? 'Unmute Audio Alerts' : 'Mute Audio Alerts'}
            style={{ fontSize: '0.78rem', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            {isMuted ? (
              <>
                <VolumeX size={14} style={{ color: 'var(--cvs-status-red)' }} />
                <span>Muted</span>
              </>
            ) : (
              <>
                <Volume2 size={14} style={{ color: 'var(--cvs-status-green)' }} />
                <span>Sound: On</span>
              </>
            )}
          </button>

          {/* Start / Stop Monitoring Button (Unlocks Audio on Start) */}
          <button
            type="button"
            onClick={() => {
              if (!isMonitoringActive) {
                alarmManager.unlockAudio();
                setIsAudioUnlocked(true);
              }
              setIsMonitoringActive(!isMonitoringActive);
            }}
            className={isMonitoringActive ? 'btn btn-secondary' : 'btn btn-accent'}
            style={{ minWidth: '95px' }}
          >
            {isMonitoringActive ? (
              <>
                <Square size={13} style={{ fill: '#C0392B', stroke: '#C0392B' }} />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play size={13} />
                <span>Start</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Stacked Alert List: Shows all active alerts with their source (Requirement 4) */}
      {activeAlerts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {activeAlerts.map((alert) => (
            <div
              key={alert.id}
              style={{
                backgroundColor: alert.severity === 'CRITICAL' ? 'var(--cvs-status-red-bg)' : 'var(--cvs-status-amber-bg)',
                border: `1px solid ${alert.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)'}`,
                borderRadius: 'var(--radius-sm)',
                padding: '10px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <AlertOctagon
                  size={18}
                  style={{
                    color: alert.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)',
                    flexShrink: 0,
                  }}
                />
                <span className="cvs-badge cvs-badge-blue" style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                  {alert.source}
                </span>
                <span
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: alert.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)',
                  }}
                >
                  {alert.severity}: {alert.type}
                </span>
                {alert.isSimulated && (
                  <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.64rem', padding: '1px 5px' }}>
                    Simulated
                  </span>
                )}
                <span style={{ fontSize: '0.75rem', color: 'var(--cvs-text-primary)' }}>
                  {alert.details}
                </span>
                <span className="font-id" style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
                  {formatTimeOnly(alert.timestamp)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => alarmManager.dismissAlert(alert.id)}
                className="btn btn-ghost"
                style={{ fontSize: '0.72rem', padding: '3px 8px' }}
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {/* THREE EQUAL PANELS: ALL PLAY SIMULTANEOUSLY WITH INDEPENDENT FLASHING & FULLSCREEN */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(245px, 1fr))', gap: '16px' }}>
        {/* Panel 1: DRIVER (CAM-01) */}
        <div
          ref={driverPanelRef}
          className={`cvs-card ${driverBorderClass}`}
          style={{
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            position: 'relative',
          }}
        >
          {/* Inside Fullscreen Alert Banner (Requirement Part A.3) */}
          {fullscreenPanel === 'DRIVER' && activeAlerts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {activeAlerts.map((a) => (
                <div
                  key={a.id}
                  style={{
                    backgroundColor: a.severity === 'CRITICAL' ? 'var(--cvs-status-red-bg)' : 'var(--cvs-status-amber-bg)',
                    border: `1px solid ${a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)'}`,
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <AlertOctagon size={16} style={{ color: a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)' }}>
                      [{a.source}] {a.severity}: {a.type}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--cvs-text-primary)' }}>
                      {a.details}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => alarmManager.dismissAlert(a.id)}
                    className="btn btn-ghost"
                    style={{ fontSize: '0.68rem', padding: '2px 6px' }}
                  >
                    Dismiss
                  </button>
                </div>
              ))}
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                CAM-01 In-Cabin DMS (Driver)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <select
                  value={driverVideoSource}
                  onChange={(e) => handleSourceChange('DRIVER', e.target.value)}
                  className="cvs-select"
                  style={{ fontSize: '0.70rem', padding: '2px 8px' }}
                >
                  {getPanelOptions('DRIVER').map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <span className={`cvs-badge ${driverVideoSource === 'WEBCAM' && isMonitoringActive ? 'cvs-badge-green' : 'cvs-badge-amber'}`}>
                  <span className="cvs-badge-dot" />
                  {driverVideoSource === 'WEBCAM' && isMonitoringActive ? 'Camera: Live' : 'Camera: Demo'}
                </span>

                {renderFitFillToggle('DRIVER')}

                {/* Fullscreen Toggle Button (Requirement Part A.1) */}
                <button
                  type="button"
                  onClick={() => handleToggleFullscreen(driverPanelRef)}
                  className="btn btn-ghost"
                  title={fullscreenPanel === 'DRIVER' ? 'Exit Fullscreen (Esc)' : 'Fullscreen Driver Panel'}
                  style={{ padding: '3px 6px', fontSize: '0.70rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  {fullscreenPanel === 'DRIVER' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
              </div>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
              Monitors eye closure (EAR), yawning (MAR), and phone usage
            </p>
          </div>

          {/* Dedicated Driver Video & Canvas Preview */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: fullscreenPanel === 'DRIVER' ? 'calc(100vh - 360px)' : '170px',
              minHeight: '170px',
              backgroundColor: '#000000',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
              transition: 'height 0.2s ease',
            }}
          >
            <video
              ref={driverVideoRef}
              style={{ width: '100%', height: '100%', objectFit: fitModes.DRIVER, backgroundColor: '#000000' }}
              playsInline
              muted
              onError={(e) => {
                console.warn('[LiveMonitoring] Driver video decode error:', e);
                setDriverVideoError(`Unable to load driver video (${String(driverVideoSource).split('/').pop()}).`);
              }}
              onLoadedData={() => setDriverVideoError(null)}
            />
            <canvas
              ref={driverCanvasRef}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            />
            {driverVideoError && (
              <div style={{ position: 'absolute', inset: 0, backgroundColor: '#0f172a', color: '#f87171', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '16px', textAlign: 'center', fontSize: '0.74rem', zIndex: 10 }}>
                <AlertTriangle size={22} style={{ color: '#ef4444', marginBottom: '6px' }} />
                <strong style={{ color: '#fca5a5' }}>Camera Blocked or Unavailable</strong>
                <span style={{ fontSize: '0.68rem', color: '#cbd5e1', marginTop: '4px', maxWidth: '280px' }}>{driverVideoError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setDriverVideoSource('/demo/driver/real_driver_cabin_trip.mp4');
                    setDriverVideoError(null);
                  }}
                  className="btn btn-secondary"
                  style={{
                    marginTop: '10px',
                    fontSize: '0.72rem',
                    padding: '5px 12px',
                    backgroundColor: 'var(--cvs-primary)',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 600,
                  }}
                >
                  Use Recorded In-Cabin Clip
                </button>
              </div>
            )}
          </div>

          {/* Large Driver Status Text */}
          <div style={{ textAlign: 'center', padding: '6px 0' }}>
            <p style={{ fontSize: '1.25rem', fontWeight: 800, color: driverStatusColor, lineHeight: 1.3 }}>
              {driverStatusText}
            </p>
          </div>

          {/* Status Chips (driven by MediaPipe EAR / MAR geometry only) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
            <div style={{ padding: '6px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Eyes</span>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: !visionMetrics.faceFound ? 'var(--cvs-text-muted)' : visionMetrics.isDrowsy ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)' }}>
                {!visionMetrics.faceFound ? 'n/a' : (visionMetrics.isDrowsy ? 'Closed' : 'Open')}
              </span>
            </div>

            <div style={{ padding: '6px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Yawn</span>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: !visionMetrics.faceFound ? 'var(--cvs-text-muted)' : visionMetrics.isYawning ? 'var(--cvs-status-amber)' : 'var(--cvs-text-primary)' }}>
                {!visionMetrics.faceFound ? 'n/a' : (visionMetrics.isYawning ? 'Active' : '0')}
              </span>
            </div>

            <div style={{ padding: '6px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Head Pose</span>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: !visionMetrics.faceFound ? 'var(--cvs-text-muted)' : visionMetrics.isDistracted ? 'var(--cvs-status-amber)' : 'var(--cvs-status-green)' }}>
                {!visionMetrics.faceFound ? 'n/a' : (visionMetrics.isDistracted ? 'Distracted' : 'Focused')}
              </span>
            </div>

            <div style={{ padding: '6px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', textAlign: 'center' }}>
              <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Phone</span>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: visionMetrics.phoneDetected ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)' }}>
                {visionMetrics.phoneDetected ? 'In Hand' : 'Clear'}
              </span>
            </div>
          </div>

          {/* 10s Live EAR & MAR Chart */}
          <EarMarLiveChart
            history={earMarHistory}
            earThreshold={snapshot?.thresholds?.earThreshold ?? 0.21}
            marThreshold={snapshot?.thresholds?.yawnLimitMar ?? 0.60}
            currentEar={visionMetrics.ear}
            currentMar={visionMetrics.mar}
            faceFound={visionMetrics.faceFound}
          />

          {/* Diagnostics (Collapsed by default per specification) */}
          <div
            style={{
              borderRadius: 'var(--radius-sm)',
              backgroundColor: '#FFFFFF',
              border: '1px solid var(--cvs-border)',
              overflow: 'hidden',
              fontSize: '0.72rem',
            }}
          >
            <button
              type="button"
              onClick={() => setIsOnnxDiagnosticExpanded((prev) => !prev)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '7px 10px',
                backgroundColor: 'var(--cvs-bg)',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                gap: '8px',
              }}
              aria-expanded={isOnnxDiagnosticExpanded}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {isOnnxDiagnosticExpanded ? (
                  <ChevronDown size={14} style={{ color: 'var(--cvs-text-muted)' }} />
                ) : (
                  <ChevronRight size={14} style={{ color: 'var(--cvs-text-muted)' }} />
                )}
                <span style={{ fontWeight: 700, fontSize: '0.68rem', color: 'var(--cvs-text-secondary)' }}>
                  Diagnostic only - not used for alerts
                </span>
              </div>
              <span
                className={`cvs-badge ${visionMetrics.onnxModelActive ? 'cvs-badge-green' : 'cvs-badge-amber'}`}
                style={{ fontSize: '0.58rem', padding: '1px 5px', whiteSpace: 'nowrap' }}
              >
                {visionMetrics.onnxModelActive ? 'ONNX Active' : 'ONNX Inactive'}
              </span>
            </button>

            {isOnnxDiagnosticExpanded && (
              <div
                style={{
                  padding: '10px',
                  borderTop: '1px solid var(--cvs-border-subtle)',
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  fontSize: '0.68rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Classifier model:</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--cvs-text-primary)' }}>
                    mobilenetv3_drowsiness.onnx
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>ONNX:</span>
                  <span style={{ fontWeight: 600, color: visionMetrics.onnxModelActive ? 'var(--cvs-status-green)' : 'var(--cvs-text-muted)' }}>
                    {visionMetrics.onnxModelActive ? 'Session Active (WASM)' : 'not loaded'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>Alerts:</span>
                  <span style={{ fontWeight: 600, color: 'var(--cvs-status-green)' }}>
                    MediaPipe WASM active
                  </span>
                </div>

                {visionMetrics.onnxError && (
                  <div style={{ padding: '6px 8px', borderRadius: '4px', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: 'var(--cvs-status-red)', fontSize: '0.64rem', wordBreak: 'break-word' }}>
                    <strong>Load Error:</strong> {visionMetrics.onnxError}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--cvs-text-muted)' }}>ONNX output:</span>
                  <span style={{ fontWeight: 700, color: (visionMetrics.faceFound && visionMetrics.eyeState === 'Closed') ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)' }}>
                    {!visionMetrics.faceFound ? 'n/a' : `${visionMetrics.eyeState || 'Open'} (${Math.round((visionMetrics.drowsinessConfidence || 0.95) * 100)}%)`}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', padding: '4px 6px', backgroundColor: 'var(--cvs-bg)', borderRadius: '3px' }}>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)', fontSize: '0.62rem' }}>pClosed: </span>
                    <strong className="font-id" style={{ color: (visionMetrics.pClosed || 0) > 0.5 ? 'var(--cvs-status-red)' : 'var(--cvs-text-primary)' }}>
                      {visionMetrics.faceFound && visionMetrics.pClosed != null ? `${(visionMetrics.pClosed * 100).toFixed(1)}%` : 'n/a'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)', fontSize: '0.62rem' }}>pOpen: </span>
                    <strong className="font-id" style={{ color: 'var(--cvs-text-primary)' }}>
                      {visionMetrics.faceFound && visionMetrics.pOpen != null ? `${(visionMetrics.pOpen * 100).toFixed(1)}%` : 'n/a'}
                    </strong>
                  </div>
                </div>

                <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '6px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '4px 10px' }}>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>face_detected: </span>
                    <strong style={{ color: visionMetrics.faceFound ? 'var(--cvs-status-green)' : 'var(--cvs-status-red)' }}>
                      {visionMetrics.faceFound ? 'true' : 'false'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>FPS: </span>
                    <strong className="font-id" style={{ color: 'var(--cvs-text-primary)' }}>{visionMetrics.fps || 15}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>EAR: </span>
                    <strong className="font-id">{visionMetrics.faceFound && visionMetrics.ear != null ? Number(visionMetrics.ear).toFixed(3) : 'n/a'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>MAR: </span>
                    <strong className="font-id">{visionMetrics.faceFound && visionMetrics.mar != null ? Number(visionMetrics.mar).toFixed(3) : 'n/a'}</strong>
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Head pose: </span>
                    <strong className="font-id">
                      {visionMetrics.faceFound && visionMetrics.headPose ? `${Math.round(visionMetrics.headPose.yaw)}° yaw / ${Math.round(visionMetrics.headPose.pitch)}° pitch` : 'n/a'}
                    </strong>
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Video source: </span>
                    <strong className="font-id" style={{ fontSize: '0.62rem' }}>
                      {driverVideoSource === 'WEBCAM' ? 'WEBCAM (live)' : `${String(driverVideoSource).split('/').pop()} (recorded)`}
                    </strong>
                  </div>
                </div>

                {/* Saloon Dynamics & Fight Detection Diagnostics (Moved from Cabin Card) */}
                <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Saloon Dynamics:</span>
                    <span style={{ fontWeight: 600, color: !snapshot?.thresholds?.passengerIncidentTrackerEnabled ? 'var(--cvs-text-muted)' : (activeAlerts.some(a => a.type?.includes('Passenger incident')) ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)') }}>
                      {!snapshot?.thresholds?.passengerIncidentTrackerEnabled ? 'Off' : (activeAlerts.some(a => a.type?.includes('Passenger incident')) ? 'Incident active' : 'Stable (prototype - unvalidated)')}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Fight detection:</span>
                    <span style={{ color: 'var(--cvs-text-muted)', fontStyle: 'italic' }}>
                      Planned (not active)
                    </span>
                  </div>
                </div>

                {/* Curve Physics Table */}
                <div style={{ borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '8px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.66rem', color: 'var(--cvs-text-primary)', marginBottom: '4px' }}>
                    Curve Safe Speed Physics (v = 3.6 × √(R × g × (e + f)))
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.62rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--cvs-border-subtle)', color: 'var(--cvs-text-muted)' }}>
                        <th style={{ padding: '2px 4px' }}>Radius R</th>
                        <th style={{ padding: '2px 4px' }}>e</th>
                        <th style={{ padding: '2px 4px' }}>f</th>
                        <th style={{ padding: '2px 4px', textAlign: 'right' }}>Unrounded Speed</th>
                        <th style={{ padding: '2px 4px', textAlign: 'right' }}>Displayed Speed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { r: curveRadius || 32, label: `Current (${curveRadius || 32}m)` },
                        { r: 30, label: '30m' },
                        { r: 45, label: '45m' },
                        { r: 60, label: '60m' },
                        { r: 100, label: '100m' },
                      ].map((row, idx) => {
                        const e = 0.07;
                        const f = 0.15;
                        const unrounded = 3.6 * Math.sqrt(Math.max(0.1, row.r * 9.81 * (e + f)));
                        const displayed = Math.round(unrounded);
                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td className="font-id" style={{ padding: '2px 4px', fontWeight: 600 }}>{row.label}</td>
                            <td style={{ padding: '2px 4px', color: 'var(--cvs-text-muted)' }}>{e}</td>
                            <td style={{ padding: '2px 4px', color: 'var(--cvs-text-muted)' }}>{f}</td>
                            <td className="font-id" style={{ padding: '2px 4px', textAlign: 'right' }}>{unrounded.toFixed(2)} km/h</td>
                            <td className="font-id" style={{ padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: 'var(--cvs-status-green)' }}>{displayed} km/h</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', fontStyle: 'italic', borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '4px' }}>
                  Diagnostic only — not used for alerts. Alerts are triggered solely by MediaPipe EAR/MAR geometry.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Panel 2: CABIN PASSENGER (CAM-03) */}
        <div
          ref={passengerPanelRef}
          className={`cvs-card ${cabinBorderClass}`}
          style={{
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            position: 'relative',
          }}
        >
          {/* Inside Fullscreen Alert Banner (Requirement Part A.3) */}
          {fullscreenPanel === 'PASSENGER' && activeAlerts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {activeAlerts.map((a) => (
                <div
                  key={a.id}
                  style={{
                    backgroundColor: a.severity === 'CRITICAL' ? 'var(--cvs-status-red-bg)' : 'var(--cvs-status-amber-bg)',
                    border: `1px solid ${a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)'}`,
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <AlertOctagon size={16} style={{ color: a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)' }}>
                      [{a.source}] {a.severity}: {a.type}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--cvs-text-primary)' }}>
                      {a.details}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => alarmManager.dismissAlert(a.id)}
                    className="btn btn-ghost"
                    style={{ fontSize: '0.68rem', padding: '2px 6px' }}
                  >
                    Dismiss
                  </button>
                </div>
              ))}
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                CAM-03 Saloon Passenger Compartment
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <select
                  value={passengerVideoSource}
                  onChange={(e) => handleSourceChange('PASSENGER', e.target.value)}
                  className="cvs-select"
                  style={{ fontSize: '0.70rem', padding: '2px 8px' }}
                >
                  {getPanelOptions('PASSENGER').map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {passengerVideoSource === 'NONE' ? (
                  <span className="cvs-badge cvs-badge-gray" style={{ fontSize: '0.62rem', padding: '2px 6px' }}>
                    No saloon feed selected
                  </span>
                ) : passengerDetectorUnavailable ? (
                  <span className="cvs-badge cvs-badge-amber" style={{ fontSize: '0.62rem', padding: '2px 6px' }}>
                    Passenger detector unavailable
                  </span>
                ) : (
                  <span className="cvs-badge cvs-badge-green" style={{ fontSize: '0.62rem', padding: '2px 6px' }}>
                    <span className="cvs-badge-dot" />
                    Prototype estimate
                  </span>
                )}

                {renderFitFillToggle('PASSENGER')}

                {/* Fullscreen Toggle Button (Requirement Part A.1) */}
                <button
                  type="button"
                  onClick={() => handleToggleFullscreen(passengerPanelRef)}
                  className="btn btn-ghost"
                  title={fullscreenPanel === 'PASSENGER' ? 'Exit Fullscreen (Esc)' : 'Fullscreen Passenger Panel'}
                  style={{ padding: '3px 6px', fontSize: '0.70rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  {fullscreenPanel === 'PASSENGER' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
              </div>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
              Monitors seat occupancy and saloon safety via interior CCTV
            </p>
          </div>

          {/* Dedicated Passenger Video & Real MediaPipe Detection Canvas */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: fullscreenPanel === 'PASSENGER' ? 'calc(100vh - 360px)' : '170px',
              minHeight: '170px',
              backgroundColor: '#000000',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
              transition: 'height 0.2s ease',
            }}
          >
            {passengerVideoSource === 'NONE' ? (
              <div style={{ position: 'absolute', inset: 0, backgroundColor: '#0f172a', color: '#94a3b8', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '12px', textAlign: 'center', fontSize: '0.74rem' }}>
                <CameraOff size={24} style={{ color: '#64748b', marginBottom: '6px' }} />
                <strong style={{ color: '#e2e8f0', fontSize: '0.80rem' }}>No saloon feed selected</strong>
                <span style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '4px' }}>Select an on-board camera feed above to resume detection</span>
              </div>
            ) : (
              <>
                <video
                  ref={passengerVideoRef}
                  style={{ width: '100%', height: '100%', objectFit: fitModes.PASSENGER, backgroundColor: '#000000' }}
                  playsInline
                  muted
                  loop
                  autoPlay
                  onError={(e) => {
                    console.warn('[LiveMonitoring] Passenger video decode error:', e);
                    setPassengerVideoError(`Unable to load passenger video (${passengerVideoSource.split('/').pop()}). Check codec support.`);
                    setPassengerDetections([]);
                    setPassengerCount(null);
                    passengerCountBufferRef.current = [];
                    const canvas = passengerCanvasRef.current;
                    if (canvas) {
                      const ctx = canvas.getContext('2d');
                      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                    }
                  }}
                  onLoadedData={() => setPassengerVideoError(null)}
                />
                <canvas
                  ref={passengerCanvasRef}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                />
                {passengerVideoError && (
                  <div style={{ position: 'absolute', inset: 0, backgroundColor: '#0f172a', color: '#f87171', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '12px', textAlign: 'center', fontSize: '0.74rem' }}>
                    <AlertTriangle size={20} style={{ color: '#ef4444', marginBottom: '6px' }} />
                    <strong>Video Load / Decode Error</strong>
                    <span style={{ fontSize: '0.66rem', color: '#94a3b8', marginTop: '4px' }}>{passengerVideoError}</span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Real AI Occupancy Summary Card */}
          <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={20} style={{ color: passengerVideoSource === 'NONE' || passengerVideoError ? 'var(--cvs-text-muted)' : isPassengerOvercrowded ? 'var(--cvs-status-red)' : 'var(--cvs-primary)' }} />
                <div>
                  <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)', display: 'block' }}>
                    AI Saloon Passenger Count
                  </span>
                  <span style={{ fontSize: '0.62rem', color: passengerVideoSource === 'NONE' || passengerVideoError ? 'var(--cvs-text-muted)' : passengerDetectorUnavailable ? 'var(--cvs-status-amber)' : 'var(--cvs-primary)', fontWeight: 600 }}>
                    {passengerVideoSource === 'NONE'
                      ? 'No saloon feed selected'
                      : passengerVideoError
                      ? 'Video decode error'
                      : passengerDetectorUnavailable
                      ? 'Passenger detector unavailable'
                      : 'Prototype estimate (MediaPipe EfficientDet-Lite0)'}
                  </span>
                </div>
              </div>
              {passengerVideoSource === 'NONE' ? (
                <p style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--cvs-text-muted)', margin: 0 }}>
                  No saloon feed selected
                </p>
              ) : passengerVideoError ? (
                <p className="font-id" style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--cvs-text-muted)', margin: 0 }}>
                  n/a <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--cvs-text-muted)' }}>/ {busCap}</span>
                </p>
              ) : passengerDetectorUnavailable ? (
                <p style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-status-amber)', margin: 0 }}>
                  Passenger detector unavailable
                </p>
              ) : (
                <p className="font-id" style={{ fontSize: '1.4rem', fontWeight: 800, color: isPassengerOvercrowded ? 'var(--cvs-status-red)' : 'var(--cvs-text-primary)' }}>
                  {passengerCount !== null ? passengerCount : 'n/a'} <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--cvs-text-muted)' }}>/ {busCap}</span>
                </p>
              )}
            </div>

            {/* Occupancy Progress Bar */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.70rem', color: 'var(--cvs-text-muted)', marginBottom: '3px' }}>
                <span>Saloon Occupancy</span>
                {passengerVideoSource !== 'NONE' && !passengerDetectorUnavailable && !passengerVideoError && passengerCount !== null && (
                  <span className="font-id" style={{ fontWeight: 700, color: isPassengerOvercrowded ? 'var(--cvs-status-red)' : 'var(--cvs-text-primary)' }}>
                    {occupancyPercent}%
                  </span>
                )}
              </div>
              {passengerVideoSource === 'NONE' ? (
                <div style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontStyle: 'italic', padding: '2px 0' }}>
                  No saloon feed selected
                </div>
              ) : passengerVideoError ? (
                <div style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontStyle: 'italic', padding: '2px 0' }}>
                  Video load/decode error — occupancy unavailable
                </div>
              ) : passengerDetectorUnavailable ? (
                <div style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontStyle: 'italic', padding: '2px 0' }}>
                  Occupancy tracking unavailable
                </div>
              ) : (
                <div style={{ width: '100%', height: '7px', backgroundColor: '#E2E8F0', borderRadius: '100px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${occupancyPercent}%`,
                      height: '100%',
                      backgroundColor: isPassengerOvercrowded ? 'var(--cvs-status-red)' : 'var(--cvs-status-green)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              )}
            </div>

            {/* Seated/Standing Display */}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', padding: '2px 2px', flexWrap: 'wrap', gap: '4px' }}>
              <span>Seated: <strong>n/a</strong></span>
              <span>Standing: <strong>n/a</strong></span>
              <span>Legal Limit: <strong>{busCap}</strong> <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>({busCapSource})</span></span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.66rem', color: 'var(--cvs-text-muted)', paddingTop: '2px' }}>
              <span>Model: efficientdet_lite0 (MediaPipe Edge)</span>
            </div>
          </div>
        </div>

        {/* Panel 3: ROAD AHEAD (CAM-02) */}
        <div
          ref={roadPanelRef}
          className={`cvs-card ${roadBorderClass}`}
          style={{
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            position: 'relative',
          }}
        >
          {/* Inside Fullscreen Alert Banner (Requirement Part A.3) */}
          {fullscreenPanel === 'ROAD' && activeAlerts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {activeAlerts.map((a) => (
                <div
                  key={a.id}
                  style={{
                    backgroundColor: a.severity === 'CRITICAL' ? 'var(--cvs-status-red-bg)' : 'var(--cvs-status-amber-bg)',
                    border: `1px solid ${a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)'}`,
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <AlertOctagon size={16} style={{ color: a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: a.severity === 'CRITICAL' ? 'var(--cvs-status-red)' : 'var(--cvs-status-amber)' }}>
                      [{a.source}] {a.severity}: {a.type}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--cvs-text-primary)' }}>
                      {a.details}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => alarmManager.dismissAlert(a.id)}
                    className="btn btn-ghost"
                    style={{ fontSize: '0.68rem', padding: '2px 6px' }}
                  >
                    Dismiss
                  </button>
                </div>
              ))}
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                CAM-02 Windshield Road Corridor
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <select
                  value={roadVideoSource}
                  onChange={(e) => handleSourceChange('ROAD', e.target.value)}
                  className="cvs-select"
                  style={{ fontSize: '0.70rem', padding: '2px 8px' }}
                >
                  {getPanelOptions('ROAD').map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <span className={`cvs-badge ${roadRiskLevel === 'Low' ? 'cvs-badge-green' : roadRiskLevel === 'Medium' ? 'cvs-badge-amber' : roadRiskLevel === 'High' ? 'cvs-badge-red' : ''}`} style={roadRiskLevel === 'n/a' ? { color: 'var(--cvs-text-muted)', backgroundColor: '#f1f5f9', borderColor: '#cbd5e1' } : undefined}>
                  {roadRiskLevel !== 'n/a' && <span className="cvs-badge-dot" />}
                  Road Risk: {roadRiskLevel}
                </span>

                {renderFitFillToggle('ROAD')}

                {/* Fullscreen Toggle Button (Requirement Part A.1) */}
                <button
                  type="button"
                  onClick={() => handleToggleFullscreen(roadPanelRef)}
                  className="btn btn-ghost"
                  title={fullscreenPanel === 'ROAD' ? 'Exit Fullscreen (Esc)' : 'Fullscreen Road Panel'}
                  style={{ padding: '3px 6px', fontSize: '0.70rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  {fullscreenPanel === 'ROAD' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
              </div>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
              Tracks forward road geometry, upcoming curves, and safe speeds
            </p>
          </div>

          {/* Dedicated Road Windshield Video & Corridor Overlay */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: fullscreenPanel === 'ROAD' ? 'calc(100vh - 360px)' : '170px',
              minHeight: '170px',
              backgroundColor: '#000000',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
              transition: 'height 0.2s ease',
            }}
          >
            <video
              ref={roadVideoRef}
              style={{ width: '100%', height: '100%', objectFit: fitModes.ROAD, backgroundColor: '#000000' }}
              playsInline
              muted
              loop
              autoPlay
              onError={(e) => {
                console.warn('[LiveMonitoring] Road video decode error:', e);
                setRoadVideoError(`Unable to load road windshield video (${String(roadVideoSource).split('/').pop()}).`);
              }}
              onLoadedData={() => setRoadVideoError(null)}
            />
            <canvas
              ref={roadCanvasRef}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            />
            {roadVideoError && (
              <div style={{ position: 'absolute', inset: 0, backgroundColor: '#0f172a', color: '#f87171', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '12px', textAlign: 'center', fontSize: '0.74rem' }}>
                <AlertTriangle size={20} style={{ color: '#ef4444', marginBottom: '6px' }} />
                <strong>Video Load / Decode Error</strong>
                <span style={{ fontSize: '0.66rem', color: '#94a3b8', marginTop: '4px' }}>{roadVideoError}</span>
              </div>
            )}
          </div>

          {/* Curve Ahead & Speed Physics Card */}
          <div style={{ borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border)', display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px' }}>
            {/* 1. Headline with Turn Arrow */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '1.1rem', lineHeight: 1, color: hasCurveAhead ? (curveDirection === 'left' ? '#b45309' : '#1d4ed8') : 'var(--cvs-text-muted)' }}>
                {hasCurveAhead ? (curveDirection === 'left' ? '↰' : '↱') : '↑'}
              </span>
              <h4 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
                {hasCurveAhead
                  ? `${curveDirection === 'left' ? 'Left' : 'Right'} curve in ${curveDist} m`
                  : 'No curve in next 500 m'}
              </h4>
            </div>

            {/* 2. Numbers Row */}
            {hasCurveAhead ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', padding: '10px 12px', borderRadius: '4px', backgroundColor: '#FFFFFF', border: '1px solid var(--cvs-border)' }}>
                <div>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Your speed</span>
                  <p className="font-id" style={{ fontSize: '1.25rem', fontWeight: 800, color: isOverspeed ? 'var(--cvs-status-red)' : 'var(--cvs-text-primary)', margin: '2px 0 0 0', lineHeight: 1.1 }}>
                    {currentSpeed != null ? currentSpeed : 'n/a'} <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'var(--cvs-text-muted)' }}>km/h</span>
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Safe speed</span>
                  <p className="font-id" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-status-green)', margin: '2px 0 0 0', lineHeight: 1.1 }}>
                    {safeSpeed != null ? safeSpeed : 'n/a'} <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'var(--cvs-text-muted)' }}>km/h</span>
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Margin</span>
                  <p className="font-id" style={{ fontSize: '1.25rem', fontWeight: 800, color: speedMargin == null ? 'var(--cvs-text-muted)' : speedMargin < 0 ? 'var(--cvs-status-red)' : speedMargin <= 5 ? 'var(--cvs-status-amber)' : 'var(--cvs-status-green)', margin: '2px 0 0 0', lineHeight: 1.1 }}>
                    {speedMargin != null ? (speedMargin > 0 ? `+${speedMargin}` : speedMargin) : 'n/a'} <span style={{ fontSize: '0.70rem', fontWeight: 500, color: 'var(--cvs-text-muted)' }}>km/h</span>
                  </p>
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px', padding: '10px 12px', borderRadius: '4px', backgroundColor: '#FFFFFF', border: '1px solid var(--cvs-border)' }}>
                <div>
                  <span style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Your speed</span>
                  <p className="font-id" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--cvs-text-primary)', margin: '2px 0 0 0', lineHeight: 1.1 }}>
                    {currentSpeed != null ? currentSpeed : 'n/a'} <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'var(--cvs-text-muted)' }}>km/h</span>
                  </p>
                </div>
              </div>
            )}

            {/* 3. Status Line */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', fontWeight: 600, color: roadStatusColor, padding: '2px 0' }}>
              {roadRiskTier !== 'UNKNOWN' && (
                <span style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: roadStatusColor,
                  display: 'inline-block',
                  flexShrink: 0
                }} />
              )}
              <span>{roadStatusText}</span>
            </div>

            {/* 4. 500m Route Look-Ahead Strip */}
            <RouteLookAheadStrip lookAhead={lookAheadData} />

            {/* 5. Collapsed Route Details Accordion */}
            <div style={{ borderTop: '1px solid var(--cvs-border)', paddingTop: '6px' }}>
              <button
                type="button"
                onClick={() => setIsRouteDetailsExpanded(!isRouteDetailsExpanded)}
                className="btn btn-ghost"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '4px 6px',
                  fontSize: '0.72rem',
                  color: 'var(--cvs-text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 600 }}>Route details</span>
                {isRouteDetailsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {isRouteDetailsExpanded && (
                <div style={{
                  marginTop: '8px',
                  padding: '10px 12px',
                  backgroundColor: '#FFFFFF',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--cvs-border)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '8px',
                  fontSize: '0.72rem',
                }}>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.64rem' }}>Curve Radius</span>
                    <strong style={{ color: 'var(--cvs-text-primary)' }}>
                      {curveRadius != null ? `R = ${curveRadius} m` : 'Straight (R = ∞)'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.64rem' }}>Elevation</span>
                    <strong style={{ color: 'var(--cvs-text-primary)' }}>
                      {currentAltitude != null ? `${currentAltitude} m` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.64rem' }}>Road Grade</span>
                    <strong style={{ color: curveGradient > 0 ? '#16a34a' : curveGradient < -0.04 ? '#dc2626' : '#d97706' }}>
                      {curveGradient != null ? `${(curveGradient * 100).toFixed(1)}%` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)', display: 'block', fontSize: '0.64rem' }}>Stopping Distance</span>
                    <strong style={{ color: 'var(--cvs-text-primary)' }}>
                      {warningDist != null ? `${warningDist} m` : '—'}
                    </strong>
                  </div>
                  <div style={{ gridColumn: 'span 2', borderTop: '1px solid #f1f5f9', paddingTop: '6px', fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>
                    <span>Physics inputs: </span>
                    <code style={{ fontSize: '0.64rem', color: 'var(--cvs-text-secondary)', fontFamily: 'monospace' }}>
                      v_safe = 3.6 × √(R × g × (e + f)) [e=0.07, f=0.15, g=9.81 m/s²]
                    </code>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 6. Single Footer Line */}
          <div style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', textAlign: 'center', padding: '4px 0' }}>
            Route data: OpenStreetMap · Elevation: DEM · Position simulated
          </div>
        </div>
      </div>

      {/* Below Panels: Recent Events */}
      <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div>
          <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
            Recent Events (This Bus)
          </h3>
          <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0' }}>
            Audited log of edge detections and active alerts for {currentBus.registration}
          </p>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="cvs-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Source</th>
                <th>Type</th>
                <th>Severity</th>
                <th>Details</th>
                <th style={{ textAlign: 'right' }}>Speed</th>
              </tr>
            </thead>
            <tbody>
              {recentEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '20px', color: 'var(--cvs-text-muted)' }}>
                    No safety infractions recorded during this operational window.
                  </td>
                </tr>
              ) : (
                recentEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="font-id" style={{ fontSize: '0.76rem', color: 'var(--cvs-text-muted)' }}>
                      {formatTimeOnly(ev.timestamp)}
                    </td>
                    <td>
                      <span className="cvs-badge cvs-badge-gray" style={{ fontSize: '0.64rem', padding: '2px 6px' }}>
                        {normalizeRecordSource(ev.source, ev.isSimulated)}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      <span>{ev.type}</span>
                    </td>
                    <td>
                      <span className={`cvs-badge ${ev.severity === 'CRITICAL' ? 'cvs-badge-red' : ev.severity === 'ADVISORY' ? 'cvs-badge-amber' : 'cvs-badge-green'}`}>
                        <span className="cvs-badge-dot" />
                        {ev.severity}
                      </span>
                    </td>
                    <td style={{ color: 'var(--cvs-text-secondary)', fontSize: '0.76rem' }}>
                      {ev.details || '—'}
                    </td>
                    <td className="font-id" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {ev.speedActual != null ? `${ev.speedActual} km/h` : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* Hidden file inputs for "Add video from computer..." */}
      <input
        type="file"
        ref={driverFileInputRef}
        accept="video/*"
        style={{ display: 'none' }}
        onChange={(e) => handleLocalFileSelect('DRIVER', e)}
      />
      <input
        type="file"
        ref={passengerFileInputRef}
        accept="video/*"
        style={{ display: 'none' }}
        onChange={(e) => handleLocalFileSelect('PASSENGER', e)}
      />
      <input
        type="file"
        ref={roadFileInputRef}
        accept="video/*"
        style={{ display: 'none' }}
        onChange={(e) => handleLocalFileSelect('ROAD', e)}
      />
    </div>
  );
}
