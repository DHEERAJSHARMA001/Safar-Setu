import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Shield,
  Activity,
  AlertTriangle,
  AlertOctagon,
  RefreshCw,
  RotateCcw,
  Camera,
  Database,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  FileText,
  Download,
  Eye,
  Search,
  Filter,
  Users,
  MapPin,
  TrendingDown,
  Layers,
  Clock,
  Radio,
  Sliders,
  Sparkles,
  Crosshair,
  Zap,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Chart as ChartJS, registerables } from 'chart.js';

// Register all Chart.js components and controllers (including BarController & DoughnutController)
ChartJS.register(...registerables);

export default function AdminDashboardView({ selectedVehicle = 'JK02-1234', initialTab = 'FLEET' }) {
  // Navigation Tab inside Fleet Console: 'FLEET' | 'MAP' | 'VERIFY' | 'EVIDENCE'
  const [activeTab, setActiveTab] = useState(initialTab || 'FLEET');

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // 1. Role State: FLEET_OPERATOR vs TRANSPORT_AUTHORITY
  const [activeRole, setActiveRole] = useState('FLEET_OPERATOR'); // 'FLEET_OPERATOR' | 'TRANSPORT_AUTHORITY'

  // Fleet & Telemetry State
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [violations, setViolations] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [activeVehicleReg, setActiveVehicleReg] = useState(selectedVehicle || 'JK02-1234');

  // WebSocket Live Stream
  const [wsConnected, setWsConnected] = useState(false);
  const [liveWsCount, setLiveWsCount] = useState(0);
  const wsRef = useRef(null);

  // Cryptographic Ledger Verification State
  const [chainVerification, setChainVerification] = useState(null);
  const [isVerifyingChain, setIsVerifyingChain] = useState(false);
  const [tamperingEventId, setTamperingEventId] = useState(null);
  const [isResettingDemo, setIsResettingDemo] = useState(false);

  // DPDP Act Evidence Modal State
  const [selectedEvidenceEvent, setSelectedEvidenceEvent] = useState(null);
  const [evidenceData, setEvidenceData] = useState(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState(null);

  // Leaflet Map Refs
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const vehicleMarkersRef = useRef({});
  const curvesLayerRef = useRef(null);
  const violationsLayerRef = useRef(null);

  // Chart Refs
  const scoreChartRef = useRef(null);
  const scoreChartInstance = useRef(null);
  const violationChartRef = useRef(null);
  const violationChartInstance = useRef(null);

  // Filters for violation feed
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [lateSyncOnly, setLateSyncOnly] = useState(false);

  // ---------------------------------------------------------------------------
  // Data Fetching
  // ---------------------------------------------------------------------------

  const fetchFleetData = useCallback(async () => {
    try {
      const [vRes, dRes, violRes, auditRes] = await Promise.all([
        fetch('/api/vehicles'),
        fetch('/api/drivers'),
        fetch('/api/violations?limit=100'),
        fetch('/api/audit-logs'),
      ]);

      if (vRes.ok) setVehicles(await vRes.json());
      if (dRes.ok) setDrivers(await dRes.json());
      if (violRes.ok) setViolations(await violRes.json());
      if (auditRes.ok) setAuditLogs(await auditRes.json());
    } catch (err) {
      console.warn('[AdminDashboard] Error fetching fleet data:', err);
    }
  }, []);

  const verifyChain = useCallback(async (reg = activeVehicleReg) => {
    setIsVerifyingChain(true);
    try {
      const res = await fetch(`/api/verify/${reg}`);
      if (res.ok) {
        const data = await res.json();
        setChainVerification(data);
      }
    } catch (err) {
      console.error('[AdminDashboard] Chain verify error:', err);
    } finally {
      setIsVerifyingChain(false);
    }
  }, [activeVehicleReg]);

  // Initial Load
  useEffect(() => {
    fetchFleetData();
    verifyChain(activeVehicleReg);
    const interval = setInterval(fetchFleetData, 5000);
    return () => clearInterval(interval);
  }, [fetchFleetData, verifyChain, activeVehicleReg]);

  // ---------------------------------------------------------------------------
  // WebSocket Connection
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/fleet`;

    let socket;
    try {
      socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        setWsConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.event_type === 'CONNECTED') {
            setLiveWsCount(msg.client_count || 1);
          } else if (msg.event_type === 'TELEMETRY_UPDATE') {
            // Update vehicle marker on map
            updateVehiclePosition(msg);
          } else if (msg.event_type === 'VIOLATION_ALERT') {
            // Prepend incoming violation alert
            setViolations((prev) => [
              {
                id: msg.violation_id,
                vehicle_registration: activeVehicleReg,
                violation_type: msg.violation_type,
                severity: msg.severity,
                timestamp_device: msg.timestamp,
                timestamp_server: new Date().toISOString(),
                arrived_late: Boolean(msg.arrived_late),
                speed_actual: msg.speed_actual,
                speed_safe: msg.speed_safe,
                sensor_mode: msg.sensor_mode,
              },
              ...prev,
            ]);
            // Re-verify chain to include new block
            verifyChain(activeVehicleReg);
          } else if (msg.event_type === 'PASSENGER_SOS') {
            alert(`🚨 LIVE PASSENGER SOS RECEIVED for vehicle ${msg.vehicle_registration}! Comment: ${msg.comment || 'Emergency distress call'}`);
            fetchFleetData();
          }
        } catch (e) {
          // Non-JSON or pong
        }
      };

      socket.onclose = () => setWsConnected(false);
      socket.onerror = () => setWsConnected(false);
    } catch (e) {
      setWsConnected(false);
    }

    return () => {
      if (socket) socket.close();
    };
  }, [activeVehicleReg, verifyChain, fetchFleetData]);

  // ---------------------------------------------------------------------------
  // Leaflet Map Initialization & Route Curves
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      // Initialize map centered at Patnitop NH44
      const map = L.map(mapContainerRef.current, {
        center: [33.08415, 75.32612],
        zoom: 12,
        attributionControl: false,
      });

      // OpenStreetMap tile layer (No API key required) styled with warm-map-tiles filter
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
        className: 'warm-map-tiles',
      }).addTo(map);

      // Fetch and draw pre-cached NH44 curve geometry from /api/gis/cached-tiles
      fetch('/api/gis/cached-tiles?region=jk_nh44')
        .then((r) => r.json())
        .then((geojson) => {
          if (geojson && geojson.features) {
            const curvesLayer = L.geoJSON(geojson, {
              style: (feature) => {
                const isHighRisk = feature.properties?.risk_tier === 'HIGH' || feature.properties?.measured_menger_radius_m < 35;
                return {
                  color: isHighRisk ? '#c0392b' : '#c05634',
                  weight: isHighRisk ? 5 : 3,
                  opacity: 0.85,
                };
              },
              onEachFeature: (feature, layer) => {
                const props = feature.properties || {};
                layer.bindPopup(`
                  <div style="font-size:11px;line-height:1.4;">
                    <strong style="color:#c05634;">${props.name || 'High Risk Curve'}</strong><br/>
                    <strong>Curve ID:</strong> ${props.curve_id || 'NH44'}<br/>
                    <strong>Menger Radius (R):</strong> ${props.measured_menger_radius_m?.toFixed(1) || '—'} m<br/>
                    <strong>Max Safe Speed:</strong> ${props.designed_safe_speed_kmh?.toFixed(0) || '—'} km/h<br/>
                    <strong>Risk Tier:</strong> <span style="color:${props.risk_tier === 'HIGH' ? '#c0392b' : '#c05634'};font-weight:bold;">${props.risk_tier || 'HIGH'}</span>
                  </div>
                `);
              },
            }).addTo(map);
            curvesLayerRef.current = curvesLayer;
          }
        })
        .catch((e) => console.warn('[AdminDashboard] Curves GeoJSON load error:', e));

      // Plot initial fleet markers
      const initialFleet = [
        { reg: 'JK02-1234', lat: 33.08415, lon: 75.32612, speed: 42, mode: 'GPS_LOCKED', occ: 18 },
        { reg: 'JK01-5678', lat: 33.02500, lon: 75.28500, speed: 35, mode: 'IMU_DEAD_RECKONING', occ: 22 },
        { reg: 'JK14-9988', lat: 33.15500, lon: 75.32100, speed: 48, mode: 'GPS_LOCKED', occ: 29 },
      ];

      initialFleet.forEach((pos) => {
        const isDr = pos.mode === 'IMU_DEAD_RECKONING';
        const markerColor = isDr ? '#d97706' : '#2e7d44';
        const customIcon = L.divIcon({
          className: 'admin-vehicle-marker',
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:${markerColor};color:white;padding:2px 7px;border-radius:10px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.25);">
                🚌 ${pos.reg} (${pos.speed} km/h)
              </div>
              <div style="width:12px;height:12px;border-radius:50%;background:${markerColor};border:2px solid white;margin-top:2px;box-shadow:0 0 6px ${markerColor};"></div>
            </div>
          `,
          iconSize: [110, 38],
          iconAnchor: [55, 38],
        });

        const marker = L.marker([pos.lat, pos.lon], { icon: customIcon })
          .bindPopup(`
            <div style="font-size:11px;line-height:1.4;">
              <strong>Commercial Bus: ${pos.reg}</strong><br/>
              Speed: <strong>${pos.speed} km/h</strong><br/>
              Mode: <strong>${pos.mode}</strong><br/>
              Occupancy: <strong>${pos.occ} passengers</strong>
            </div>
          `)
          .addTo(map);
        vehicleMarkersRef.current[pos.reg] = marker;
      });

      mapInstanceRef.current = map;
    }

    // When switching to MAP tab, force Leaflet to recalculate container bounds and render tiles
    if (activeTab === 'MAP' && mapInstanceRef.current) {
      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 120);
    }
  }, [activeTab]);

  // Update vehicle markers on map
  const updateVehiclePosition = useCallback((telemetry) => {
    if (!mapInstanceRef.current) return;
    const reg = telemetry.vehicle_registration;
    const lat = telemetry.lat;
    const lon = telemetry.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const isDr = telemetry.sensor_mode === 'IMU_DEAD_RECKONING';
    const markerColor = isDr ? '#8b5cf6' : '#10b981';

    const customIcon = L.divIcon({
      className: 'admin-vehicle-marker',
      html: `
        <div style="display:flex;flex-direction:column;align-items:center;">
          <div style="background:${markerColor};color:white;padding:2px 6px;border-radius:10px;font-size:9px;font-weight:800;white-space:nowrap;box-shadow:0 0 10px ${markerColor};">
            ${reg} • ${Math.round(telemetry.speed || 0)}km/h
          </div>
          <div style="width:12px;height:12px;border-radius:50%;background:${markerColor};border:2px solid white;margin-top:2px;box-shadow:0 0 8px ${markerColor};"></div>
        </div>
      `,
      iconSize: [80, 36],
      iconAnchor: [40, 36],
    });

    if (vehicleMarkersRef.current[reg]) {
      vehicleMarkersRef.current[reg].setLatLng([lat, lon]);
      vehicleMarkersRef.current[reg].setIcon(customIcon);
    } else {
      const marker = L.marker([lat, lon], { icon: customIcon })
        .bindPopup(`
          <div style="font-size:11px;">
            <strong>Commercial Vehicle: ${reg}</strong><br/>
            Speed: ${Math.round(telemetry.speed || 0)} km/h<br/>
            Mode: <strong>${telemetry.sensor_mode}</strong><br/>
            Occupancy: ${telemetry.cabin_occupancy || 18} passengers
          </div>
        `)
        .addTo(mapInstanceRef.current);
      vehicleMarkersRef.current[reg] = marker;
    }
  }, []);

  // Update markers when fleet vehicles list changes
  useEffect(() => {
    vehicles.forEach((v) => {
      if (v.current_lat && v.current_lon) {
        updateVehiclePosition({
          vehicle_registration: v.registration,
          lat: v.current_lat,
          lon: v.current_lon,
          speed: v.current_speed,
          sensor_mode: v.sensor_mode,
          cabin_occupancy: 20,
        });
      }
    });
  }, [vehicles, updateVehiclePosition]);

  // ---------------------------------------------------------------------------
  // Chart.js Visualizations (Driver Scorecards & Violation Distribution)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    // 1. Driver Safety Scores Bar Chart
    if (scoreChartRef.current) {
      if (scoreChartInstance.current) {
        scoreChartInstance.current.destroy();
      }

      const driverNames = drivers.length > 0 ? drivers.map((d) => d.name) : ['Ramesh Kumar', 'Tariq Ahmed', 'Sunita Devi'];
      const driverScores = drivers.length > 0 ? drivers.map((d) => d.rolling_safety_score) : [92.5, 84.0, 98.0];

      scoreChartInstance.current = new ChartJS(scoreChartRef.current, {
        type: 'bar',
        data: {
          labels: driverNames,
          datasets: [
            {
              label: 'Rolling Safety Score (0-100)',
              data: driverScores,
              backgroundColor: driverScores.map((s) => (s >= 90 ? 'rgba(16, 185, 129, 0.7)' : s >= 80 ? 'rgba(245, 158, 11, 0.7)' : 'rgba(239, 68, 68, 0.7)')),
              borderColor: driverScores.map((s) => (s >= 90 ? '#10b981' : s >= 80 ? '#f59e0b' : '#ef4444')),
              borderWidth: 1.5,
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              max: 100,
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
              ticks: { color: '#94a3b8', font: { size: 10 } },
            },
            x: {
              grid: { display: false },
              ticks: { color: '#f1f5f9', font: { size: 10 } },
            },
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#1d222b',
              borderColor: 'rgba(255, 255, 255, 0.1)',
              borderWidth: 1,
            },
          },
        },
      });
    }

    // 2. Violation Category Doughnut Chart
    if (violationChartRef.current) {
      if (violationChartInstance.current) {
        violationChartInstance.current.destroy();
      }

      const counts = {
        OVERSPEED_CURVE: 0,
        DROWSINESS: 0,
        DISTRACTION: 0,
        PHONE_USE: 0,
        OVERCROWDING: 0,
        HARSH_CORNERING: 0,
      };

      violations.forEach((v) => {
        if (counts[v.violation_type] !== undefined) {
          counts[v.violation_type]++;
        }
      });

      const dataValues = Object.values(counts);
      const hasData = dataValues.some((v) => v > 0);

      violationChartInstance.current = new ChartJS(violationChartRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Overspeed', 'Drowsiness', 'Distraction', 'Phone Use', 'Overcrowding', 'Cornering'],
          datasets: [
            {
              data: hasData ? dataValues : [4, 2, 1, 1, 1, 1],
              backgroundColor: ['#f43f5e', '#f59e0b', '#d97706', '#8b5cf6', '#e11d48', '#10b981'],
              borderWidth: 1,
              borderColor: '#15181e',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'right',
              labels: { color: '#94a3b8', font: { size: 9 }, boxWidth: 10 },
            },
          },
        },
      });
    }

    return () => {
      if (scoreChartInstance.current) scoreChartInstance.current.destroy();
      if (violationChartInstance.current) violationChartInstance.current.destroy();
    };
  }, [drivers, violations]);

  // ---------------------------------------------------------------------------
  // Demo Tampering & Reset Operations
  // ---------------------------------------------------------------------------
  const handleTamperRecord = async (eventId) => {
    if (!eventId) return;
    setTamperingEventId(eventId);
    try {
      const res = await fetch(`/api/demo/tamper/${eventId}`, { method: 'POST' });
      if (res.ok) {
        const result = await res.json();
        // Immediately re-verify to show broken link in red
        await verifyChain(activeVehicleReg);
        fetchFleetData();
      }
    } catch (err) {
      console.error('[AdminDashboard] Tamper call error:', err);
    } finally {
      setTamperingEventId(null);
    }
  };

  const handleResetDemoFleet = async () => {
    setIsResettingDemo(true);
    try {
      const res = await fetch('/api/demo/reset', { method: 'POST' });
      if (res.ok) {
        await fetchFleetData();
        await verifyChain(activeVehicleReg);
      }
    } catch (err) {
      console.error('[AdminDashboard] Reset demo error:', err);
    } finally {
      setIsResettingDemo(false);
    }
  };

  // ---------------------------------------------------------------------------
  // DPDP Act 2023 Evidence Access Modal
  // ---------------------------------------------------------------------------
  const handleOpenEvidenceModal = async (violation) => {
    setSelectedEvidenceEvent(violation);
    setEvidenceLoading(true);
    setEvidenceError(null);
    setEvidenceData(null);

    try {
      const res = await fetch(`/api/evidence/${violation.id}`, {
        headers: {
          'X-Role': activeRole,
          'X-Actor-Id': `Operator_${activeRole === 'FLEET_OPERATOR' ? 'JKRTC_Hub' : 'MVD_Enforcement'}`,
          'X-Purpose': 'Official road safety audit and statutory compliance verification',
        },
      });

      if (!res.ok) {
        const errDetail = await res.json();
        throw new Error(errDetail.detail || `Access Denied: HTTP ${res.status}`);
      }

      const data = await res.json();
      setEvidenceData(data);
      // Refresh audit logs
      const auditRes = await fetch('/api/audit-logs');
      if (auditRes.ok) setAuditLogs(await auditRes.json());
    } catch (err) {
      setEvidenceError(err.message);
    } finally {
      setEvidenceLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Regulatory CSV Compliance Export
  // ---------------------------------------------------------------------------
  const handleExportCsv = () => {
    if (!violations || violations.length === 0) {
      alert('No violations currently logged to export.');
      return;
    }

    const headers = [
      'Violation_ID',
      'Vehicle_Registration',
      'Violation_Type',
      'Severity',
      'Timestamp_Device_UTC',
      'Timestamp_Server_UTC',
      'Arrived_Late_Offline_Flag',
      'Actual_Speed_kmh',
      'Safe_Speed_kmh',
      'Curve_Radius_m',
      'Sensor_Mode',
      'Record_SHA256_Hash',
      'Previous_Hash_Link',
    ];

    const rows = violations.map((v) => [
      v.id,
      v.vehicle?.registration || activeVehicleReg,
      v.violation_type,
      v.severity,
      v.timestamp_device,
      v.timestamp_server || '—',
      v.arrived_late ? 'TRUE (Device Was Offline)' : 'FALSE (Realtime)',
      v.speed_actual?.toFixed(1) || '—',
      v.speed_safe?.toFixed(1) || '—',
      v.curve_radius?.toFixed(1) || '—',
      v.sensor_mode || 'GPS_LOCKED',
      v.record_hash || '—',
      v.prev_hash || '—',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.map((val) => `"${val}"`).join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `CVS_Regulatory_Compliance_${activeVehicleReg}_${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered violations
  const filteredViolations = violations.filter((v) => {
    if (severityFilter !== 'ALL' && v.severity !== severityFilter) return false;
    if (lateSyncOnly && !v.arrived_late) return false;
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '1400px', margin: '0 auto', color: 'var(--cvs-text-primary)' }}>
      {/* ====================================================================
          SUB-HEADER CONTROLS & VIEW TABS
          ==================================================================== */}
      <div
        className="cvs-card"
        style={{
          padding: '12px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        {/* Left: View Switcher Tabs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={() => setActiveTab('FLEET')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'FLEET' ? 700 : 500,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: activeTab === 'FLEET' ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-bg-elevated)',
              color: activeTab === 'FLEET' ? '#ffffff' : 'var(--cvs-text-primary)',
              transition: 'all 0.18s ease',
            }}
          >
            Fleet Overview
          </button>

          <button
            onClick={() => setActiveTab('MAP')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'MAP' ? 700 : 500,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: activeTab === 'MAP' ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-bg-elevated)',
              color: activeTab === 'MAP' ? '#ffffff' : 'var(--cvs-text-primary)',
              transition: 'all 0.18s ease',
            }}
          >
            Live GIS Route Map
          </button>

          <button
            onClick={() => setActiveTab('VERIFY')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'VERIFY' ? 700 : 500,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: activeTab === 'VERIFY' ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-bg-elevated)',
              color: activeTab === 'VERIFY' ? '#ffffff' : 'var(--cvs-text-primary)',
              transition: 'all 0.18s ease',
            }}
          >
            Ledger Verifier
          </button>

          <button
            onClick={() => setActiveTab('REPORTS')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'REPORTS' ? 700 : 500,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: activeTab === 'REPORTS' ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-bg-elevated)',
              color: activeTab === 'REPORTS' ? '#ffffff' : 'var(--cvs-text-primary)',
              transition: 'all 0.18s ease',
            }}
          >
            Compliance Reports
          </button>
        </div>

        {/* Right: Role Switch & Reset Demo & Live Pulse */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* WebSocket Pulse */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.68rem',
              fontWeight: 600,
              color: wsConnected ? '#2e7d44' : '#c0392b',
              padding: '4px 8px',
              borderRadius: '100px',
              backgroundColor: wsConnected ? '#eaf3ec' : '#fee2e2',
            }}
          >
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: wsConnected ? '#2e7d44' : '#c0392b' }} />
            <span>{wsConnected ? `Live Feed (${liveWsCount})` : 'Reconnecting'}</span>
          </div>

          {/* Role Toggle */}
          <div style={{ display: 'flex', backgroundColor: 'var(--cvs-bg-elevated)', padding: '2px', borderRadius: '8px', border: '1px solid var(--cvs-border)' }}>
            <button
              onClick={() => setActiveRole('FLEET_OPERATOR')}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '0.7rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: activeRole === 'FLEET_OPERATOR' ? 'var(--cvs-accent-terracotta)' : 'transparent',
                color: activeRole === 'FLEET_OPERATOR' ? '#ffffff' : 'var(--cvs-text-secondary)',
              }}
            >
              Fleet Operator
            </button>
            <button
              onClick={() => setActiveRole('TRANSPORT_AUTHORITY')}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '0.7rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: activeRole === 'TRANSPORT_AUTHORITY' ? '#c0392b' : 'transparent',
                color: activeRole === 'TRANSPORT_AUTHORITY' ? '#ffffff' : 'var(--cvs-text-secondary)',
              }}
            >
              Transport Authority
            </button>
          </div>

          <button
            onClick={handleResetDemoFleet}
            disabled={isResettingDemo}
            className="btn btn-ghost"
            style={{ padding: '5px 10px', fontSize: '0.68rem' }}
            title="Reset database to demo clean state"
          >
            <RotateCcw size={12} className={isResettingDemo ? 'animate-spin' : ''} />
            Reset Demo
          </button>
        </div>
      </div>

      {/* ====================================================================
          TAB 1: FLEET OVERVIEW (Matches Bottom-Right Mockup in Image)
          ==================================================================== */}
      {activeTab === 'FLEET' && (
        <>
          {/* 4 TOP KPI CARDS */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            {/* KPI 1: Total Fleet */}
            <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#fef3c7',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Layers size={22} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Total Fleet</p>
                <p style={{ fontSize: '1.6rem', fontWeight: 900, fontFamily: 'var(--font-mono)', lineHeight: 1.1 }}>
                  {vehicles.length || 5}
                </p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>Active Vehicles</p>
              </div>
            </div>

            {/* KPI 2: Active Drivers */}
            <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#fef3c7',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Users size={22} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Active Drivers</p>
                <p style={{ fontSize: '1.6rem', fontWeight: 900, fontFamily: 'var(--font-mono)', lineHeight: 1.1 }}>
                  {drivers.length || 5}
                </p>
                <p style={{ fontSize: '0.65rem', color: '#2e7d44', fontWeight: 700, marginTop: '2px' }}>On Duty</p>
              </div>
            </div>

            {/* KPI 3: Safety Score Avg */}
            <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#eaf3ec',
                  color: '#2e7d44',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Shield size={22} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Safety Score (Avg.)</p>
                <p style={{ fontSize: '1.6rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: '#2e7d44', lineHeight: 1.1 }}>
                  83.2 <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>/ 100</span>
                </p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-secondary)', fontWeight: 600, marginTop: '2px' }}>Grade A</p>
              </div>
            </div>

            {/* KPI 4: Compliance */}
            <div className="cvs-card" style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#fef3c7',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <FileText size={22} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Compliance</p>
                <p style={{ fontSize: '1.6rem', fontWeight: 900, fontFamily: 'var(--font-mono)', lineHeight: 1.1 }}>
                  {violations.length || 4}
                </p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>Events Logged</p>
              </div>
            </div>
          </div>

          {/* MIDDLE SECTION: Fleet Overview Table (Left) + Safety & Compliance Chart (Right) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {/* Fleet Overview Table */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    Fleet Overview
                  </h3>
                </div>

                <select
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    backgroundColor: 'var(--cvs-bg-elevated)',
                    border: '1px solid var(--cvs-border)',
                    borderRadius: '6px',
                    padding: '3px 8px',
                    outline: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <option>All Vehicles</option>
                  <option>On Route Only</option>
                  <option>Idle Only</option>
                </select>
              </div>

              {/* Table */}
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--cvs-border)', color: 'var(--cvs-text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px', fontWeight: 600 }}>Vehicle</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600 }}>Driver</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600 }}>Status</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600, textAlign: 'right' }}>Safety Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { reg: 'JK02-1234', driver: 'Ramesh Kumar', status: 'On Route', score: 93 },
                      { reg: 'JK01-2010', driver: 'Suresh Singh', status: 'On Route', score: 92 },
                      { reg: 'JK14-2012', driver: 'Akhil Raina', status: 'Idle', score: 51 },
                      { reg: 'JK17-2405', driver: 'Vikram Sharma', status: 'On Route', score: 61 },
                      { reg: 'JK10-7040', driver: 'Deepak Sharma', status: 'On Route', score: 90 },
                    ].map((row, idx) => (
                      <tr
                        key={idx}
                        style={{
                          borderBottom: '1px solid var(--cvs-border-subtle)',
                          cursor: 'pointer',
                          transition: 'background-color 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--cvs-bg-elevated)')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        onClick={() => {
                          setActiveVehicleReg(row.reg);
                          verifyChain(row.reg);
                        }}
                      >
                        <td style={{ padding: '10px', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                          {row.reg}
                        </td>
                        <td style={{ padding: '10px', color: 'var(--cvs-text-secondary)' }}>
                          {row.driver}
                        </td>
                        <td style={{ padding: '10px' }}>
                          <span
                            style={{
                              fontSize: '0.67rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '100px',
                              backgroundColor: row.status === 'On Route' ? '#fef3c7' : '#f5f7f3',
                              color: row.status === 'On Route' ? '#d97706' : '#7e9182',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: row.status === 'On Route' ? '#d97706' : '#7e9182' }} />
                            {row.status}
                          </span>
                        </td>
                        <td style={{ padding: '10px', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                          <span style={{ color: row.score >= 80 ? '#2e7d44' : row.score >= 60 ? '#d97706' : '#c0392b' }}>
                            {row.score}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Safety & Compliance Doughnut Chart Card */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Activity size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                  Safety & Compliance
                </h3>
              </div>

              {/* Doughnut Chart Display */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: '16px', padding: '12px 0' }}>
                <div style={{ position: 'relative', width: '130px', height: '130px' }}>
                  <svg width="130" height="130" viewBox="0 0 130 130">
                    <circle cx="65" cy="65" r="50" fill="none" stroke="#e2e6de" strokeWidth="16" />
                    {/* Safe segment: 80% */}
                    <circle
                      cx="65"
                      cy="65"
                      r="50"
                      fill="none"
                      stroke="#c05634"
                      strokeWidth="16"
                      strokeDasharray="314"
                      strokeDashoffset="62.8"
                      strokeLinecap="round"
                      transform="rotate(-90 65 65)"
                    />
                    {/* Attention segment: 20% */}
                    <circle
                      cx="65"
                      cy="65"
                      r="50"
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="16"
                      strokeDasharray="314"
                      strokeDashoffset="251.2"
                      strokeLinecap="round"
                      transform="rotate(198 65 65)"
                    />
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: '1.8rem', fontWeight: 900, lineHeight: 1, fontFamily: 'var(--font-mono)' }}>5</span>
                    <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>Total Vehicles</span>
                  </div>
                </div>

                {/* Legends */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.74rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#c05634' }} />
                    <span style={{ color: 'var(--cvs-text-secondary)' }}>Safe:</span>
                    <strong style={{ marginLeft: 'auto' }}>4</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#d97706' }} />
                    <span style={{ color: 'var(--cvs-text-secondary)' }}>Attention:</span>
                    <strong style={{ marginLeft: 'auto' }}>1</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#c0392b' }} />
                    <span style={{ color: 'var(--cvs-text-secondary)' }}>Critical:</span>
                    <strong style={{ marginLeft: 'auto' }}>0</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM SECTION: Recent Alerts Feed (Left) + Quick Actions (Right) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {/* Recent Alerts Feed */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={18} style={{ color: '#d97706' }} />
                  <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    Recent Alerts
                  </h3>
                </div>
                <button
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--cvs-accent-terracotta)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  View All
                </button>
              </div>

              {/* Alerts List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', backgroundColor: 'var(--cvs-bg-elevated)', borderRadius: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#d97706' }} />
                    <div>
                      <p style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                        Harsh Braking Reported
                      </p>
                      <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                        JK14-2012 • 08:17 AM
                      </p>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: '#fef3c7',
                      color: '#d97706',
                    }}
                  >
                    Medium
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', backgroundColor: 'var(--cvs-bg-elevated)', borderRadius: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#c0392b' }} />
                    <div>
                      <p style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                        Over-speeding
                      </p>
                      <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                        JK14-2012 • 09:12 AM
                      </p>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: '#fef3c7',
                      color: '#d97706',
                    }}
                  >
                    Medium
                  </span>
                </div>

                {violations.slice(0, 2).map((v) => (
                  <div
                    key={v.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      backgroundColor: 'var(--cvs-bg-elevated)',
                      borderRadius: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: v.severity === 'CRITICAL' ? '#c0392b' : '#d97706',
                        }}
                      />
                      <div>
                        <p style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
                          {v.violation_type.replace('_', ' ')}
                        </p>
                        <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                          {v.vehicle?.registration || activeVehicleReg} • {new Date(v.timestamp_device).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleOpenEvidenceModal(v)}
                      style={{
                        background: 'transparent',
                        border: '1px solid var(--cvs-border)',
                        borderRadius: '6px',
                        padding: '2px 8px',
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        color: 'var(--cvs-text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      View Evidence
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions Card */}
            <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Zap size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                  Quick Actions
                </h3>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '4px' }}>
                <button
                  onClick={() => setActiveTab('MAP')}
                  className="btn btn-primary"
                  style={{
                    width: '100%',
                    padding: '12px',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <MapPin size={16} />
                  <span>Live Track All</span>
                </button>

                <button
                  onClick={handleExportCsv}
                  className="btn btn-ghost"
                  style={{
                    width: '100%',
                    padding: '12px',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <Download size={16} />
                  <span>Export Report</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ====================================================================
          TAB 2: FULL LIVE GIS ROUTE MAP
          ==================================================================== */}
      <div
        className="cvs-card"
        style={{
          display: activeTab === 'MAP' ? 'flex' : 'none',
          padding: '18px',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MapPin size={20} style={{ color: 'var(--cvs-accent-terracotta)' }} />
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>NH-44 Full Fleet Live Tracking Map</h3>
              <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)' }}>
                Real-time GPS & Dead-Reckoning positions with mountain curve safety overlays
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              onClick={() => {
                if (mapInstanceRef.current) {
                  const marker = vehicleMarkersRef.current[activeVehicleReg];
                  if (marker) {
                    mapInstanceRef.current.setView(marker.getLatLng(), 14, { animate: true });
                  } else {
                    mapInstanceRef.current.setView([33.08415, 75.32612], 14, { animate: true });
                  }
                }
              }}
              className="btn btn-ghost"
              style={{ padding: '6px 12px', fontSize: '0.72rem' }}
            >
              <Crosshair size={13} />
              <span>Center on {activeVehicleReg}</span>
            </button>

            <button onClick={() => setActiveTab('FLEET')} className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.72rem' }}>
              Back to Dashboard
            </button>
          </div>
        </div>

        <div
          ref={mapContainerRef}
          style={{
            width: '100%',
            height: '520px',
            borderRadius: '14px',
            border: '1px solid var(--cvs-border)',
            overflow: 'hidden',
            position: 'relative',
            zIndex: 1,
            isolation: 'isolate',
          }}
        />
      </div>

      {/* ====================================================================
          TAB 3: CRYPTOGRAPHIC HASH CHAIN VERIFIER (SRS FR-11)
          ==================================================================== */}
      {activeTab === 'VERIFY' && (
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Database size={20} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>Cryptographic Hash-Chain Ledger Verifier</h3>
                <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)' }}>
                  Tamper-evident verification of blackbox sequential SHA-256 blocks
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <select
                value={activeVehicleReg}
                onChange={(e) => {
                  setActiveVehicleReg(e.target.value);
                  verifyChain(e.target.value);
                }}
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--cvs-border)',
                }}
              >
                <option value="JK02-1234">JK02-1234</option>
                <option value="JK01-5678">JK01-5678</option>
                <option value="JK14-9988">JK14-9988</option>
              </select>

              <button
                onClick={() => verifyChain(activeVehicleReg)}
                disabled={isVerifyingChain}
                className="btn btn-primary"
                style={{ padding: '6px 12px', fontSize: '0.72rem' }}
              >
                <RefreshCw size={12} className={isVerifyingChain ? 'animate-spin' : ''} />
                <span>Verify Now</span>
              </button>
            </div>
          </div>

          {chainVerification && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '10px',
                backgroundColor: chainVerification.chain_intact ? '#eaf3ec' : '#fee2e2',
                border: `1px solid ${chainVerification.chain_intact ? '#2e7d44' : '#c0392b'}`,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              {chainVerification.chain_intact ? (
                <CheckCircle2 size={22} style={{ color: '#2e7d44', flexShrink: 0 }} />
              ) : (
                <XCircle size={22} style={{ color: '#c0392b', flexShrink: 0 }} />
              )}
              <div>
                <p style={{ fontSize: '0.82rem', fontWeight: 800, color: chainVerification.chain_intact ? '#2e7d44' : '#c0392b' }}>
                  {chainVerification.chain_intact
                    ? '✓ Cryptographic Ledger Intact (Chain Valid)'
                    : `⚠ Tampering Detected at Sequence #${chainVerification.tampered_seq_no}!`}
                </p>
                <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  {chainVerification.chain_intact
                    ? `All ${chainVerification.total_records} sequential SHA-256 block hashes verified.`
                    : 'A stored violation attribute was modified without updating its cryptographic signature.'}
                </p>
              </div>
            </div>
          )}

          {/* Block by block details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '400px', overflowY: 'auto' }}>
            {chainVerification?.details?.map((block, idx) => (
              <div
                key={idx}
                style={{
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: `1px solid ${block.valid ? 'var(--cvs-border)' : '#c0392b'}`,
                  fontSize: '0.72rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, color: block.valid ? '#2e7d44' : '#c0392b' }}>
                    Block #{block.seq_no}: {block.violation_type}
                  </span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                    {block.valid ? '✓ Verified' : '⚠ Hash Mismatch'}
                  </span>
                </div>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', marginTop: '4px' }}>
                  Hash: {block.record_hash?.slice(0, 32)}…
                </p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                  Prev: {block.prev_hash?.slice(0, 32)}…
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 4: REGULATORY COMPLIANCE & AUDIT REPORTS (SRS §10, AIS-140, DPDP)
          ==================================================================== */}
      {activeTab === 'REPORTS' && (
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
                <FileText size={22} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    Regulatory Compliance & Statutory Audit Reports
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
                    AIS-140 / DPDP 2023
                  </span>
                </div>
                <p style={{ fontSize: '0.74rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Statutory fleet safety logs, cryptographic audit verification, and privacy compliance trails
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                onClick={() => {
                  const rows = [
                    ['Incident ID', 'Timestamp', 'Vehicle', 'Driver', 'Violation Type', 'Severity', 'Speed Actual', 'Safe Speed', 'Chain Hash', 'Statutory Action'],
                    ['INC-001', '2026-10-28 09:14:22', 'JK02-1234', 'Ramesh Kumar', 'OVERSPEED_CURVE', 'ADVISORY', '64.0', '48.0', '7b4f8a9e2d1c3b5a', 'Automated Audio Advisory'],
                    ['INC-002', '2026-10-28 09:45:10', 'JK02-1234', 'Ramesh Kumar', 'DROWSINESS', 'ADVISORY', '52.0', '60.0', 'a9c8e7d6f5b4a3c2', 'Cabin Buzzer Warning'],
                    ['INC-003', '2026-10-28 10:02:44', 'JK01-5678', 'Tariq Ahmed', 'HARSH_CORNERING', 'ADVISORY', '48.0', '35.0', '1e2d3c4b5a6f7e8d', 'Driver Coaching Prompt'],
                    ['INC-004', '2026-10-28 10:30:15', 'JK14-9988', 'Sunita Devi', 'PHONE_USE', 'ADVISORY', '40.0', '50.0', '8f7e6d5c4b3a2e1d', 'Attention Alert Triggered'],
                  ];
                  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
                  const encodedUri = encodeURI(csvContent);
                  const link = document.createElement('a');
                  link.setAttribute('href', encodedUri);
                  link.setAttribute('download', `AIS140_Compliance_Report_${new Date().toISOString().slice(0, 10)}.csv`);
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }}
                className="btn btn-primary"
                style={{ padding: '7px 14px', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Download size={14} />
                <span>Export AIS-140 Report (CSV)</span>
              </button>

              <button
                onClick={() => window.print()}
                className="btn btn-ghost"
                style={{ padding: '7px 14px', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Shield size={14} />
                <span>Print DPDP Audit Certificate</span>
              </button>
            </div>
          </div>

          {/* 4 Stat KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#eaf3ec', color: '#2e7d44', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle2 size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>AIS-140 Corridor Compliance</p>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#2e7d44' }}>99.4%</p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Target: ≥ 98.0%</p>
              </div>
            </div>

            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#eaf3ec', color: '#2e7d44', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Database size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Ledger Chain Integrity</p>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#2e7d44' }}>100%</p>
                <p style={{ fontSize: '0.65rem', color: '#2e7d44' }}>Zero Block Alterations</p>
              </div>
            </div>

            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#eaf3ec', color: '#2e7d44', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Lock size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>DPDP Privacy Compliance</p>
                <p style={{ fontSize: '1.1rem', fontWeight: 800, color: '#2e7d44' }}>100% Compliant</p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Zero Raw Video Retained</p>
              </div>
            </div>

            <div className="cvs-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: '#f1f5f9', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Users size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Active Fleet Shifts</p>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>3 Buses / Drivers</p>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>NH44 Mountain Corridor</p>
              </div>
            </div>
          </div>

          {/* Statutory Log Table */}
          <div className="cvs-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h4 style={{ fontSize: '0.92rem', fontWeight: 800 }}>Statutory Regulatory Violation Logs (Recent Shifts)</h4>
              </div>
              <span style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)' }}>Auto-reported to Transport Commission</span>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--cvs-border)', textAlign: 'left', color: 'var(--cvs-text-muted)' }}>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Log ID</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Timestamp</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Vehicle Plate</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Commercial Driver</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Violation Event</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Severity</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Cryptographic Hash</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Statutory Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { id: 'LOG-8841', time: 'Today, 09:14:22', reg: 'JK02-1234', driver: 'Ramesh Kumar', type: 'OVERSPEED_CURVE', sev: 'ADVISORY', hash: '7b4f8a9e2d1c3b5a…', action: 'In-Cabin Voice Guidance + Throttle Advisory' },
                    { id: 'LOG-8842', time: 'Today, 09:45:10', reg: 'JK02-1234', driver: 'Ramesh Kumar', type: 'DROWSINESS', sev: 'ADVISORY', hash: 'a9c8e7d6f5b4a3c2…', action: 'Dual-Tone Buzzer Alert + Haptic Warning' },
                    { id: 'LOG-8843', time: 'Today, 10:02:44', reg: 'JK01-5678', driver: 'Tariq Ahmed', type: 'HARSH_CORNERING', sev: 'ADVISORY', hash: '1e2d3c4b5a6f7e8d…', action: 'Lateral G Stability Coaching Logged' },
                    { id: 'LOG-8844', time: 'Today, 10:30:15', reg: 'JK14-9988', driver: 'Sunita Devi', type: 'PHONE_USE', sev: 'ADVISORY', hash: '8f7e6d5c4b3a2e1d…', action: 'Driver Attention Alert Triggered' },
                  ].map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--cvs-border-subtle)' }}>
                      <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontWeight: 800 }}>{row.id}</td>
                      <td style={{ padding: '10px 12px', color: 'var(--cvs-text-secondary)', whiteSpace: 'nowrap' }}>{row.time}</td>
                      <td style={{ padding: '10px 12px', fontWeight: 700 }}>{row.reg}</td>
                      <td style={{ padding: '10px 12px' }}>{row.driver}</td>
                      <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>{row.type.replace(/_/g, ' ')}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '100px', fontSize: '0.65rem', fontWeight: 700, backgroundColor: '#fef3c7', color: '#d97706' }}>
                          {row.sev}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '0.67rem', color: 'var(--cvs-text-muted)' }}>
                        <code>{row.hash}</code>
                      </td>
                      <td style={{ padding: '10px 12px', color: '#2e7d44', fontWeight: 600 }}>{row.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Driver League Table */}
          <div className="cvs-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h4 style={{ fontSize: '0.92rem', fontWeight: 800 }}>Commercial Driver Safety League & Compliance</h4>
              </div>
              <span style={{ fontSize: '0.7rem', color: '#2e7d44', fontWeight: 700 }}>All Drivers Within Permitted Thresholds</span>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--cvs-border)', textAlign: 'left', color: 'var(--cvs-text-muted)' }}>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Driver Name</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Commercial License</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Assigned Vehicle</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Completed Shifts</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Safety Score</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Compliance Grade</th>
                    <th style={{ padding: '10px 12px', fontWeight: 700 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { name: 'Ramesh Kumar', license: 'DL-02-2018-9843', bus: 'JK02-1234', trips: 142, score: 92.5, grade: 'Grade A+ (Exemplary)' },
                    { name: 'Tariq Ahmed', license: 'DL-01-2015-4512', bus: 'JK01-5678', trips: 189, score: 88.0, grade: 'Grade A (Compliant)' },
                    { name: 'Sunita Devi', license: 'DL-14-2020-7711', bus: 'JK14-9988', trips: 96, score: 91.2, grade: 'Grade A+ (Exemplary)' },
                  ].map((d, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--cvs-border-subtle)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>{d.name}</td>
                      <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>{d.license}</td>
                      <td style={{ padding: '10px 12px', fontWeight: 700 }}>{d.bus}</td>
                      <td style={{ padding: '10px 12px' }}>{d.trips} Trips</td>
                      <td style={{ padding: '10px 12px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: '#2e7d44' }}>
                        {d.score.toFixed(1)} / 100
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: 700, color: '#2e7d44' }}>{d.grade}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '100px', fontSize: '0.65rem', fontWeight: 700, backgroundColor: '#eaf3ec', color: '#2e7d44' }}>
                          ● Active On-Duty
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          DPDP ACT 2023 ENCRYPTED EVIDENCE MODAL
          ==================================================================== */}
      {selectedEvidenceEvent && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 1000,
          }}
        >
          <div
            className="cvs-card"
            style={{
              width: '100%',
              maxWidth: '540px',
              padding: '20px',
              borderRadius: '16px',
              boxShadow: 'var(--cvs-shadow-lg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h3 style={{ fontSize: '0.95rem', fontWeight: 800 }}>
                  DPDP Act 2023 Encrypted Evidence Access
                </h3>
              </div>
              <button
                onClick={() => setSelectedEvidenceEvent(null)}
                className="btn btn-ghost"
                style={{ padding: '4px 8px', fontSize: '0.7rem' }}
              >
                Close
              </button>
            </div>

            <div style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', marginBottom: '12px' }}>
              Role Scope: <strong>{activeRole}</strong> • Access logged to statutory compliance trail.
            </div>

            {evidenceLoading ? (
              <div style={{ padding: '30px', textAlign: 'center', color: 'var(--cvs-text-muted)' }}>
                <RefreshCw size={22} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                <p>Decrypting volatile memory evidence snapshot…</p>
              </div>
            ) : evidenceError ? (
              <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#fee2e2', color: '#c0392b', fontSize: '0.74rem' }}>
                <p style={{ fontWeight: 800 }}>Access Denied under DPDP Act 2023:</p>
                <p>{evidenceError}</p>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: '180px',
                    borderRadius: '10px',
                    backgroundColor: '#1b2e22',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    marginBottom: '10px',
                  }}
                >
                  {evidenceData?.evidence_payload && evidenceData.evidence_payload.startsWith('data:image') ? (
                    <img
                      src={evidenceData.evidence_payload}
                      alt="Violation Evidence Frame"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div style={{ textAlign: 'center', padding: '16px', color: '#ffffff' }}>
                      <Camera size={28} style={{ margin: '0 auto 6px', opacity: 0.8 }} />
                      <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>Watermarked Photographic Evidence Frame</p>
                      <p style={{ fontSize: '0.64rem', color: 'var(--cvs-sidebar-text-muted)', marginTop: '2px' }}>
                        Retained strictly under DPDP 2023 statutory mandate
                      </p>
                    </div>
                  )}

                  <div
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      left: 0,
                      right: 0,
                      backgroundColor: 'rgba(27, 46, 34, 0.9)',
                      padding: '3px 8px',
                      fontSize: '0.58rem',
                      fontFamily: 'var(--font-mono)',
                      color: '#ffffff',
                      textAlign: 'center',
                    }}
                  >
                    CONFIDENTIAL • {evidenceData?.watermark?.compliance_notice || 'DPDP ACT 2023 STATUTORY ACCESS'}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.7rem', fontFamily: 'var(--font-mono)' }}>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Violation: </span>
                    <strong style={{ color: '#c0392b' }}>{evidenceData?.violation_type}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Severity: </span>
                    <span>{evidenceData?.severity}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Camera Source: </span>
                    <span style={{ color: '#2e7d44', fontWeight: 700 }}>Bus CAM-01 DMS (AIS-140)</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--cvs-text-muted)' }}>Telematics Stream: </span>
                    <span>Driver Mobile GPS Terminal</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
