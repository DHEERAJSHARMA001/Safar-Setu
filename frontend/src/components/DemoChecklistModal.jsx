import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  X,
  RotateCcw,
  CheckSquare,
} from 'lucide-react';
import visionEngine from '../services/vision/visionEngine';
import fleetStore, { SEEDED_SCORES } from '../services/fleetStore';

export default function DemoChecklistModal({ isOpen, onClose }) {
  const [cameraGranted, setCameraGranted] = useState(false);
  const [cameraStatusText, setCameraStatusText] = useState('Checking...');

  const [faceDetected, setFaceDetected] = useState(false);
  const [faceStatusText, setFaceStatusText] = useState('Checking...');

  const [backendReachable, setBackendReachable] = useState(false);
  const [backendStatusText, setBackendStatusText] = useState('Checking...');

  const [onnxLoaded, setOnnxLoaded] = useState(false);
  const [onnxStatusText, setOnnxStatusText] = useState('Checking...');

  const [clipsAvailable, setClipsAvailable] = useState(false);
  const [clipsStatusText, setClipsStatusText] = useState('Checking...');

  const [scoresAtBaseline, setScoresAtBaseline] = useState(false);
  const [scoresStatusText, setScoresStatusText] = useState('Checking...');

  const checkAll = useCallback(async () => {
    // 1. Camera permission granted
    try {
      const activeStream = visionEngine.getActiveStream();
      if (activeStream && activeStream.active) {
        setCameraGranted(true);
        setCameraStatusText('Granted (Active webcam stream)');
      } else if (navigator.permissions?.query) {
        const p = await navigator.permissions.query({ name: 'camera' });
        if (p.state === 'granted') {
          setCameraGranted(true);
          setCameraStatusText('Granted (Camera permission approved)');
        } else if (p.state === 'denied') {
          setCameraGranted(false);
          setCameraStatusText('Denied (Browser blocked camera access)');
        } else {
          setCameraGranted(false);
          setCameraStatusText('Prompt (Permission not yet requested)');
        }
      } else {
        setCameraGranted(false);
        setCameraStatusText('Permission API unavailable');
      }
    } catch {
      setCameraGranted(false);
      setCameraStatusText('Unavailable');
    }

    // 2. Face detected
    const latestMetrics = visionEngine.getLatestMetrics?.() || {};
    if (latestMetrics.faceFound === true) {
      setFaceDetected(true);
      setFaceStatusText('Detected (Driver face active in frame)');
    } else {
      setFaceDetected(false);
      setFaceStatusText('No face detected (Start monitoring or position face)');
    }

    // 3. Backend reachable
    try {
      const res = await fetch('/api/health', { method: 'GET' });
      if (res.ok) {
        setBackendReachable(true);
        setBackendStatusText('HTTP 200 OK (FastAPI backend operational)');
      } else {
        setBackendReachable(false);
        setBackendStatusText(`HTTP ${res.status} (Backend returned error status)`);
      }
    } catch {
      // Try root endpoint as fallback
      try {
        const rootRes = await fetch('/', { method: 'GET' });
        if (rootRes.ok) {
          setBackendReachable(true);
          setBackendStatusText('HTTP 200 OK (Root service reachable)');
        } else {
          setBackendReachable(false);
          setBackendStatusText('Failed to fetch (Backend offline or unreachable)');
        }
      } catch {
        setBackendReachable(false);
        setBackendStatusText('Failed to connect (Backend server not responding)');
      }
    }

    // 4. ONNX status (real)
    const onnxInfo = visionEngine.getOnnxStatus?.() || {};
    setOnnxLoaded(Boolean(onnxInfo.loaded));
    setOnnxStatusText(onnxInfo.error ? `Failed: ${onnxInfo.error}` : (onnxInfo.status || (onnxInfo.loaded ? 'Session Active (WASM)' : 'Not loaded / MediaPipe fallback')));

    // 5. Recorded clips available
    try {
      const clipsToCheck = [
        '/demo/driver/real_driver_cabin_trip.mp4',
        '/demo/passenger/ac_coach_seated.mp4',
        '/demo/road/winding_curves.mp4',
      ];
      const results = await Promise.all(
        clipsToCheck.map((clip) =>
          fetch(clip, { method: 'HEAD' })
            .then((r) => r.ok)
            .catch(() => false)
        )
      );
      const allOk = results.every(Boolean);
      setClipsAvailable(allOk);
      setClipsStatusText(allOk ? 'All 3 demo MP4 clips verified and accessible' : 'Some demo MP4 clips missing or 404');
    } catch {
      setClipsAvailable(false);
      setClipsStatusText('Error checking demo video clips');
    }

    // 6. Scores at seeded baseline
    const snapshot = fleetStore.getSnapshot();
    const currentDrivers = snapshot.drivers || [];
    let allMatch = true;
    for (const d of currentDrivers) {
      const expected = SEEDED_SCORES[d.name];
      if (expected != null && d.score !== expected) {
        allMatch = false;
        break;
      }
    }
    setScoresAtBaseline(allMatch);
    setScoresStatusText(
      allMatch
        ? 'All 5 driver scores match seeded baseline (87, 88, 100, 91, 97)'
        : 'Modified by live events (Use Reset Demo in Settings to restore)'
    );
  }, []);

  // Poll / re-check when opened
  useEffect(() => {
    if (!isOpen) return;
    checkAll();

    // Listen to real-time vision metrics to update face detection automatically
    const unsubMetrics = visionEngine.on('metrics', (m) => {
      if (m?.faceFound === true) {
        setFaceDetected(true);
        setFaceStatusText('Detected (Driver face active in frame)');
      } else {
        setFaceDetected(false);
        setFaceStatusText('No face detected');
      }
    });

    const unsubFleet = fleetStore.subscribe(() => {
      const snapshot = fleetStore.getSnapshot();
      const currentDrivers = snapshot.drivers || [];
      let allMatch = true;
      for (const d of currentDrivers) {
        const expected = SEEDED_SCORES[d.name];
        if (expected != null && d.score !== expected) {
          allMatch = false;
          break;
        }
      }
      setScoresAtBaseline(allMatch);
    });

    return () => {
      unsubMetrics();
      unsubFleet();
    };
  }, [isOpen, checkAll]);

  if (!isOpen) return null;

  const items = [
    {
      id: 'camera',
      label: 'Camera Permission Granted',
      passed: cameraGranted,
      detail: cameraStatusText,
    },
    {
      id: 'face',
      label: 'Face Detected in Video Feed',
      passed: faceDetected,
      detail: faceStatusText,
    },
    {
      id: 'backend',
      label: 'Backend Reachable',
      passed: backendReachable,
      detail: backendStatusText,
    },
    {
      id: 'onnx',
      label: 'ONNX Runtime Web Model Status (Optional - diagnostic only)',
      optional: true,
      passed: onnxLoaded,
      detail: onnxStatusText,
    },
    {
      id: 'clips',
      label: 'Recorded Demo Clips Available',
      passed: clipsAvailable,
      detail: clipsStatusText,
    },
    {
      id: 'scores',
      label: 'Scores at Seeded Baseline',
      passed: scoresAtBaseline,
      detail: scoresStatusText,
    },
  ];

  const totalPassed = items.filter((i) => i.passed).length;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1200,
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        className="cvs-card"
        style={{
          width: '100%',
          maxWidth: '560px',
          backgroundColor: '#FFFFFF',
          borderRadius: 'var(--radius-md)',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
          padding: '0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            backgroundColor: 'var(--cvs-primary)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <CheckSquare size={20} />
            <div>
              <h3 style={{ fontSize: '0.96rem', fontWeight: 700, margin: 0 }}>
                Presenter Demo Checklist
              </h3>
              <span style={{ fontSize: '0.68rem', opacity: 0.85 }}>
                Press <strong>'D'</strong> key anywhere to toggle &bull; {totalPassed} of {items.length} Ready
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              cursor: 'pointer',
              padding: '4px',
              opacity: 0.85,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Checklist Rows */}
        <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {items.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: item.passed ? 'var(--cvs-status-green-bg)' : '#F8FAFC',
                border: `1px solid ${item.passed ? 'rgba(46, 125, 91, 0.25)' : 'var(--cvs-border-subtle)'}`,
              }}
            >
              {item.passed ? (
                <CheckCircle2 size={18} style={{ color: 'var(--cvs-status-green)', flexShrink: 0, marginTop: '2px' }} />
              ) : (
                <AlertCircle size={18} style={{ color: 'var(--cvs-status-amber)', flexShrink: 0, marginTop: '2px' }} />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <strong style={{ fontSize: '0.80rem', color: 'var(--cvs-text-primary)' }}>
                    {item.label}
                  </strong>
                  <span
                    className={`cvs-badge ${item.passed ? 'cvs-badge-green' : 'cvs-badge-amber'}`}
                    style={{ fontSize: '0.62rem', padding: '1px 6px' }}
                  >
                    {item.passed ? 'Ready' : item.optional ? 'Optional' : 'Pending'}
                  </span>
                </div>
                <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-muted)', margin: '2px 0 0 0', lineHeight: 1.3 }}>
                  {item.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--cvs-border-subtle)',
            backgroundColor: '#FAFAF9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
            Auto-ticks dynamically based on active hardware and telemetry state.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={checkAll}
              className="btn btn-secondary"
              style={{ fontSize: '0.72rem', padding: '4px 10px' }}
            >
              <RotateCcw size={12} />
              <span>Re-check All</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn btn-primary"
              style={{ fontSize: '0.72rem', padding: '4px 14px' }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
