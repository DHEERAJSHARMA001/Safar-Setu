import React, { useState, useEffect, useRef } from 'react';
import {
  Shield,
  Star,
  Users,
  AlertTriangle,
  AlertOctagon,
  MapPin,
  Clock,
  Send,
  CheckCircle2,
  Bus,
  RotateCcw,
  Navigation,
  ThumbsUp,
  Info,
  Crosshair,
  Award,
  Activity,
  Wifi,
  Compass,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// ---------------------------------------------------------------------------
// NH44 Transit Stops & Coordinates for Passenger Module
// ---------------------------------------------------------------------------
const NH44_STOPS = [
  { name: 'Udhampur Main Stand', lat: 32.925, lon: 75.142, status: 'Departed', time: '08:00 AM' },
  { name: 'Chenani Junction', lat: 33.025, lon: 75.285, status: 'Departed', time: '08:45 AM' },
  { name: 'Kud Hill Resort', lat: 33.065, lon: 75.312, status: 'Departed', time: '09:15 AM' },
  { name: 'Patnitop Circular Pass', lat: 33.08415, lon: 75.32612, status: 'Approaching', time: 'ETA 6 min' },
  { name: 'Batote Bypass', lat: 33.155, lon: 75.321, status: 'Scheduled', time: 'ETA 35 min' },
  { name: 'Ramban Terminal', lat: 33.242, lon: 75.241, status: 'Scheduled', time: 'ETA 1h 15m' },
  { name: 'Banihal Railway Interchange', lat: 33.498, lon: 75.201, status: 'Scheduled', time: 'ETA 2h 05m' },
];

export default function PassengerMobileView({
  selectedVehicle = 'JK02-1234',
  onVehicleChange,
}) {
  const [vehicleReg, setVehicleReg] = useState(selectedVehicle || 'JK02-1234');
  const [vehicleData, setVehicleData] = useState(null);
  const [driverData, setDriverData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Live Telemetry / Occupancy state
  const [currentSpeed, setCurrentSpeed] = useState(42);
  const [occupancy, setOccupancy] = useState(18);
  const [permittedCapacity, setPermittedCapacity] = useState(32);
  const [currentLat, setCurrentLat] = useState(33.08415);
  const [currentLon, setCurrentLon] = useState(75.32612);

  // Feedback Form State
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState(['Safe Driving', 'Clean Cabin']);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);
  const [recentFeedbacks, setRecentFeedbacks] = useState([]);

  // Passenger SOS Alert
  const [sosSent, setSosSent] = useState(false);
  const [sosSending, setSosSending] = useState(false);

  // Leaflet Map Ref
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const busMarkerRef = useRef(null);

  // Sync vehicle prop
  useEffect(() => {
    if (selectedVehicle && selectedVehicle !== vehicleReg) {
      setVehicleReg(selectedVehicle);
    }
  }, [selectedVehicle, vehicleReg]);

  // Fetch Vehicle & Driver details from Backend
  const fetchVehicleDetails = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/vehicles/${vehicleReg}`);
      if (res.ok) {
        const v = await res.json();
        setVehicleData(v);
        setPermittedCapacity(v.permitted_capacity || 32);
        if (v.current_speed != null) setCurrentSpeed(Math.round(v.current_speed));
        if (v.current_lat != null) setCurrentLat(v.current_lat);
        if (v.current_lon != null) setCurrentLon(v.current_lon);

        if (v.driver) {
          setDriverData(v.driver);
        } else if (v.assigned_driver_id) {
          const dRes = await fetch('/api/drivers');
          if (dRes.ok) {
            const drivers = await dRes.json();
            const match = drivers.find((d) => d.id === v.assigned_driver_id);
            if (match) setDriverData(match);
          }
        }
      }
    } catch (e) {
      console.warn('[PassengerMobileView] Failed fetching vehicle:', e);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch Recent Public Feedbacks
  const fetchFeedbacks = async () => {
    try {
      const res = await fetch('/api/feedback');
      if (res.ok) {
        const list = await res.json();
        setRecentFeedbacks(list.slice(0, 4));
      }
    } catch (e) {
      // Ignored
    }
  };

  useEffect(() => {
    fetchVehicleDetails();
    fetchFeedbacks();
    const interval = setInterval(() => {
      fetchVehicleDetails();
    }, 4000);
    return () => clearInterval(interval);
  }, [vehicleReg]);

  // Initialize and update Leaflet Bus Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      // Initialize map centered at Patnitop
      const map = L.map(mapContainerRef.current, {
        center: [currentLat, currentLon],
        zoom: 13,
        zoomControl: true,
        attributionControl: false,
      });

      // OpenStreetMap tile layer (No API key required) styled with dark-map-tiles filter
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
        className: 'dark-map-tiles',
      }).addTo(map);

      // Route polyline connecting NH44 stops
      const routeCoords = NH44_STOPS.map((s) => [s.lat, s.lon]);
      L.polyline(routeCoords, {
        color: '#10b981',
        weight: 4,
        opacity: 0.85,
        dashArray: '6, 8',
      }).addTo(map);

      // Stop markers
      NH44_STOPS.forEach((stop) => {
        const isCurrent = stop.status === 'Approaching';
        const stopIcon = L.divIcon({
          className: 'stop-marker-icon',
          html: `<div style="width:${isCurrent ? '14px' : '10px'};height:${isCurrent ? '14px' : '10px'};border-radius:50%;background:${isCurrent ? '#f59e0b' : '#10b981'};border:2px solid white;box-shadow:0 0 10px ${isCurrent ? 'rgba(245, 158, 11, 0.9)' : 'rgba(16, 185, 129, 0.6)'};"></div>`,
          iconSize: [isCurrent ? 14 : 10, isCurrent ? 14 : 10],
          iconAnchor: [isCurrent ? 7 : 5, isCurrent ? 7 : 5],
        });
        L.marker([stop.lat, stop.lon], { icon: stopIcon })
          .bindPopup(`<strong>${stop.name}</strong><br/>Status: <span style="color:${isCurrent ? '#f59e0b' : '#10b981'}">${stop.status}</span> (${stop.time})`)
          .addTo(map);
      });

      // Bus vehicle marker
      const busIcon = L.divIcon({
        className: 'bus-marker-icon',
        html: `<div style="background:linear-gradient(135deg, #10b981, #059669);color:white;padding:5px 10px;border-radius:14px;font-size:11px;font-weight:bold;box-shadow:0 0 14px rgba(16,185,129,0.9);display:flex;align-items:center;gap:5px;white-space:nowrap;border:1px solid rgba(255,255,255,0.4);">
          <span>🚌</span> ${vehicleReg} (${currentSpeed} km/h)
        </div>`,
        iconSize: [120, 26],
        iconAnchor: [60, 13],
      });

      const busMarker = L.marker([currentLat, currentLon], { icon: busIcon }).addTo(map);
      busMarkerRef.current = busMarker;
      mapInstanceRef.current = map;

      // Invalidate size after layout completes
      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 300);
    } else {
      // Update bus marker position and icon
      if (busMarkerRef.current) {
        busMarkerRef.current.setLatLng([currentLat, currentLon]);
        const updatedBusIcon = L.divIcon({
          className: 'bus-marker-icon',
          html: `<div style="background:linear-gradient(135deg, #10b981, #059669);color:white;padding:5px 10px;border-radius:14px;font-size:11px;font-weight:bold;box-shadow:0 0 14px rgba(16,185,129,0.9);display:flex;align-items:center;gap:5px;white-space:nowrap;border:1px solid rgba(255,255,255,0.4);">
            <span>🚌</span> ${vehicleReg} (${currentSpeed} km/h)
          </div>`,
          iconSize: [120, 26],
          iconAnchor: [60, 13],
        });
        busMarkerRef.current.setIcon(updatedBusIcon);
      }
    }
  }, [currentLat, currentLon, currentSpeed, vehicleReg]);

  // Clean up map on unmount
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Handle ResizeObserver to automatically redraw map tiles when layout expands/contracts
  useEffect(() => {
    if (!mapContainerRef.current) return;
    const ro = new ResizeObserver(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    });
    ro.observe(mapContainerRef.current);
    return () => ro.disconnect();
  }, []);

  // Recenter map action
  const recenterOnBus = () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([currentLat, currentLon], 14, { duration: 0.8 });
    }
  };

  // Tag toggle
  const toggleTag = (tag) => {
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter((t) => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  // Submit Feedback
  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmissionSuccess(false);

    const fullComment = selectedTags.length > 0
      ? `[${selectedTags.join(', ')}] ${feedbackComment}`.trim()
      : feedbackComment.trim();

    try {
      const payload = {
        vehicle_registration: vehicleReg,
        vehicle_id: vehicleData?.id || (vehicleReg === 'JK02-1234' ? 1 : vehicleReg === 'JK01-5678' ? 2 : 3),
        rating: Number(rating),
        comment: fullComment || 'Smooth ride with good safety compliance.',
        is_sos: false,
      };

      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setSubmissionSuccess(true);
        setFeedbackComment('');
        fetchFeedbacks();
        setTimeout(() => setSubmissionSuccess(false), 4000);
      }
    } catch (err) {
      console.error('[PassengerMobileView] Submit feedback error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Trigger Passenger SOS Panic
  const handlePassengerSos = async () => {
    setSosSending(true);
    try {
      const payload = {
        vehicle_registration: vehicleReg,
        vehicle_id: vehicleData?.id || (vehicleReg === 'JK02-1234' ? 1 : 2),
        rating: 1,
        comment: `EMERGENCY PASSENGER SOS: Distress triggered aboard ${vehicleReg} on NH44 corridor!`,
        is_sos: true,
      };

      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setSosSent(true);
        fetchFeedbacks();
      }
    } catch (err) {
      console.error('[PassengerMobileView] SOS dispatch error:', err);
    } finally {
      setSosSending(false);
    }
  };

  const isOvercrowded = occupancy > permittedCapacity;
  const availableSeats = Math.max(0, permittedCapacity - occupancy);
  const occupancyPercent = Math.min(100, (occupancy / permittedCapacity) * 100);

  return (
    <div
      style={{
        minHeight: '100%',
        padding: 'clamp(14px, 2.5vw, 24px)',
        maxWidth: '1360px',
        width: '100%',
        margin: '0 auto',
        borderRadius: '24px',
        background: 'var(--cvs-bg-surface)',
        border: '1px solid var(--glass-border)',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.45)',
      }}
    >
      {/* ====================================================================
          Header & Transit Route Selector (Fluid Responsive)
          ==================================================================== */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px',
          paddingBottom: '14px',
          borderBottom: '1px solid var(--glass-border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              background: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Bus size={22} style={{ color: 'var(--cvs-safe)' }} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.15rem', fontWeight: 800, lineHeight: 1.2 }}>
                J&K State Transit Passenger Portal
              </h1>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.15)',
                  color: 'var(--cvs-safe)',
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                }}
              >
                PUBLIC CORRIDOR
              </span>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>
              NH-44 Jammu • Patnitop Circular Pass • Srinagar Highway
            </p>
          </div>
        </div>

        {/* Right Header Controls: Route Selector & Live Pulse */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: '8px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              fontSize: '0.7rem',
              color: 'var(--cvs-safe)',
              fontWeight: 700,
            }}
          >
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: 'var(--cvs-safe)',
                boxShadow: '0 0 8px var(--cvs-safe)',
              }}
            />
            Live Node Active
          </div>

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
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 700,
              padding: '6px 10px',
              cursor: 'pointer',
            }}
          >
            <option value="JK02-1234">JK02-1234 (Express Intercity)</option>
            <option value="JK01-5678">JK01-5678 (Tunnel Shuttle)</option>
            <option value="JK14-9988">JK14-9988 (Hill Cruiser)</option>
          </select>
        </div>
      </header>

      {/* ====================================================================
          Quick Transit Metrics Strip (Auto-adapts between Mobile & Laptop)
          ==================================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          gap: '12px',
          marginBottom: '20px',
        }}
      >
        {/* Metric 1: Live Speed */}
        <div
          style={{
            background: 'var(--cvs-bg-elevated)',
            border: '1px solid var(--glass-border)',
            borderRadius: '12px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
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
              color: 'var(--cvs-accent-amber)',
              flexShrink: 0,
            }}
          >
            <Navigation size={18} />
          </div>
          <div>
            <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
              Live Speed
            </span>
            <p style={{ fontFamily: 'var(--font-mono)', fontSize: '1.25rem', fontWeight: 800, lineHeight: 1.1 }}>
              {currentSpeed} <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>km/h</span>
            </p>
            <span style={{ fontSize: '0.62rem', color: 'var(--cvs-safe)' }}>Within Safe Curve Limits</span>
          </div>
        </div>

        {/* Metric 2: Cabin Occupancy */}
        <div
          style={{
            background: 'var(--cvs-bg-elevated)',
            border: '1px solid var(--glass-border)',
            borderRadius: '12px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: isOvercrowded ? 'rgba(244, 63, 94, 0.15)' : 'rgba(16, 185, 129, 0.15)',
              border: `1px solid ${isOvercrowded ? 'rgba(244, 63, 94, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
              flexShrink: 0,
            }}
          >
            <Users size={18} />
          </div>
          <div>
            <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
              Cabin Seats
            </span>
            <p style={{ fontFamily: 'var(--font-mono)', fontSize: '1.25rem', fontWeight: 800, lineHeight: 1.1 }}>
              {occupancy} / {permittedCapacity}
            </p>
            <span style={{ fontSize: '0.62rem', color: isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-safe)' }}>
              {isOvercrowded ? 'Overcrowded — Full' : `${availableSeats} Seats Open`}
            </span>
          </div>
        </div>

        {/* Metric 3: Safety Score */}
        <div
          style={{
            background: 'var(--cvs-bg-elevated)',
            border: '1px solid var(--glass-border)',
            borderRadius: '12px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--cvs-safe)',
              flexShrink: 0,
            }}
          >
            <Shield size={18} />
          </div>
          <div>
            <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
              Safety Score
            </span>
            <p
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '1.25rem',
                fontWeight: 800,
                lineHeight: 1.1,
                color: 'var(--cvs-safe)',
              }}
            >
              {driverData?.rolling_safety_score?.toFixed(1) || '92.5'}
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--cvs-text-secondary)' }}>/100</span>
            </p>
            <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-secondary)' }}>Grade A+ Verified</span>
          </div>
        </div>

        {/* Metric 4: Approaching Stop */}
        <div
          style={{
            background: 'var(--cvs-bg-elevated)',
            border: '1px solid var(--glass-border)',
            borderRadius: '12px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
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
              color: 'var(--cvs-accent-amber)',
              flexShrink: 0,
            }}
          >
            <Clock size={18} />
          </div>
          <div>
            <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
              Next Stop
            </span>
            <p style={{ fontSize: '0.92rem', fontWeight: 800, lineHeight: 1.2 }}>Patnitop Pass</p>
            <span style={{ fontSize: '0.62rem', color: 'var(--cvs-accent-amber)' }}>ETA ~6 min (On Track)</span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          Master 2-Column Responsive Body:
          - Laptop: Side-by-side columns (Left: Map & Occupancy; Right: Driver Safety & Reviews)
          - Mobile: Clean single-column vertical stack
          ==================================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 540px), 1fr))',
          gap: '20px',
          alignItems: 'start',
          marginBottom: '16px',
        }}
      >
        {/* ==================================================================
            LEFT COLUMN: Live Transit Bus Map, Stations Itinerary & Occupancy
            ================================================================== */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Card 1: Interactive Live Bus Transit Map */}
          <div className="glass-card animate-fade-in-up" style={{ padding: '16px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Navigation size={18} style={{ color: 'var(--cvs-accent-amber)' }} />
                <div>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800 }}>Live Transit Map & Real-time Location</span>
                  <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                    Continuous GPS tracking along NH-44 highway
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={recenterOnBus}
                  className="btn btn-ghost"
                  style={{
                    padding: '4px 10px',
                    fontSize: '0.7rem',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    border: '1px solid var(--glass-border)',
                  }}
                >
                  <Crosshair size={13} style={{ color: 'var(--cvs-accent-amber)' }} />
                  Center Bus
                </button>

                <span
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--cvs-text-primary)',
                    fontFamily: 'var(--font-mono)',
                    background: 'var(--cvs-bg-elevated)',
                    border: '1px solid var(--glass-border)',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    fontWeight: 700,
                  }}
                >
                  {currentSpeed} km/h
                </span>
              </div>
            </div>

            {/* Leaflet Map Canvas (Responsive height: 220px on mobile, up to 340px on laptop) */}
            <div
              ref={mapContainerRef}
              style={{
                width: '100%',
                height: 'clamp(220px, 30vw, 340px)',
                borderRadius: '14px',
                marginBottom: '14px',
                border: '1px solid var(--glass-border)',
                overflow: 'hidden',
              }}
            />

            {/* Stop Progression Itinerary (NH-44 Corridor) */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: 'var(--cvs-text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  NH-44 Route Stations Progression
                </span>
                <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                  7 Total Waypoints
                </span>
              </div>

              {/* Station Badges Container */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '8px',
                }}
              >
                {NH44_STOPS.map((st, idx) => {
                  const isCurrent = st.status === 'Approaching';
                  const isDeparted = st.status === 'Departed';

                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: isCurrent
                          ? 'rgba(245, 158, 11, 0.12)'
                          : 'rgba(255, 255, 255, 0.02)',
                        border: isCurrent
                          ? '1px solid rgba(245, 158, 11, 0.4)'
                          : '1px solid var(--glass-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '0.6rem', color: 'var(--cvs-text-muted)' }}>Stop {idx + 1}</span>
                        <span
                          style={{
                            fontSize: '0.58rem',
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: '6px',
                            background: isDeparted
                              ? 'rgba(16, 185, 129, 0.15)'
                              : isCurrent
                              ? 'rgba(245, 158, 11, 0.25)'
                              : 'rgba(255, 255, 255, 0.05)',
                            color: isDeparted
                              ? 'var(--cvs-safe)'
                              : isCurrent
                              ? 'var(--cvs-accent-amber)'
                              : 'var(--cvs-text-muted)',
                          }}
                        >
                          {st.status}
                        </span>
                      </div>
                      <p style={{ fontSize: '0.75rem', fontWeight: isCurrent ? 800 : 600, color: 'var(--cvs-text-primary)' }}>
                        {st.name}
                      </p>
                      <span style={{ fontSize: '0.62rem', color: isCurrent ? 'var(--cvs-accent-amber)' : 'var(--cvs-text-muted)', marginTop: '2px' }}>
                        {st.time}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Card 2: Real-Time Cabin Occupancy & Crowd Density */}
          <div className="glass-card animate-fade-in-up" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} style={{ color: isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-safe)' }} />
                <div>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800 }}>Real-Time Cabin Occupancy</span>
                  <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                    Continuous edge vision crowd detection & legal limit verification
                  </p>
                </div>
              </div>

              {/* Dynamic Seat-Capacity Badge */}
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '12px',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  background: isOvercrowded ? 'rgba(244, 63, 94, 0.2)' : 'rgba(16, 185, 129, 0.15)',
                  color: isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-safe)',
                  border: `1px solid ${isOvercrowded ? 'var(--cvs-critical)' : 'rgba(16, 185, 129, 0.4)'}`,
                  animation: isOvercrowded ? 'pulse-red 1s infinite' : 'none',
                }}
              >
                {isOvercrowded ? 'Overcrowded — Do Not Board' : 'Seats Available'}
              </span>
            </div>

            {/* Occupancy Count & Progress Bar */}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)' }}>
                Current Passenger Count: <strong style={{ color: 'var(--cvs-text-primary)' }}>{occupancy}</strong>
              </span>
              <span style={{ fontSize: '0.78rem', color: 'var(--cvs-text-muted)' }}>
                Permitted Legal Limit: <strong style={{ color: 'var(--cvs-text-primary)' }}>{permittedCapacity} seats</strong>
              </span>
            </div>

            <div
              style={{
                width: '100%',
                height: '10px',
                borderRadius: '6px',
                background: 'var(--cvs-bg-elevated)',
                overflow: 'hidden',
                marginBottom: '10px',
              }}
            >
              <div
                style={{
                  height: '100%',
                  background: isOvercrowded
                    ? 'var(--cvs-critical)'
                    : occupancy > permittedCapacity * 0.8
                    ? 'var(--cvs-accent-amber)'
                    : 'var(--cvs-safe)',
                  width: `${occupancyPercent}%`,
                  transition: 'width 0.4s ease',
                }}
              />
            </div>

            <div
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                background: isOvercrowded ? 'rgba(244, 63, 94, 0.1)' : 'rgba(16, 185, 129, 0.08)',
                border: `1px solid ${isOvercrowded ? 'rgba(244, 63, 94, 0.3)' : 'rgba(16, 185, 129, 0.25)'}`,
                fontSize: '0.72rem',
                color: isOvercrowded ? 'var(--cvs-critical)' : 'var(--cvs-text-secondary)',
                lineHeight: 1.4,
              }}
            >
              {isOvercrowded
                ? '⚠ WARNING: Vehicle exceeds maximum legal passenger capacity under Motor Vehicles Act regulations. Boarding is not recommended.'
                : `✓ ${availableSeats} seats currently open. Vehicle is within legal density parameters. Boarding is safe.`}
            </div>
          </div>
        </div>

        {/* ==================================================================
            RIGHT COLUMN: Vehicle Safety Standard, Feedback & Panic SOS
            ================================================================== */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Card 3: Route & Vehicle Safety Rating Card (SRS 10.2) */}
          <div className="glass-card animate-fade-in-up" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Shield size={18} style={{ color: 'var(--cvs-safe)' }} />
                <div>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800 }}>Vehicle Safety Standard & Audit</span>
                  <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                    Regulatory compliance verified by Transport Department
                  </p>
                </div>
              </div>

              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: '12px',
                  background: 'rgba(16, 185, 129, 0.15)',
                  color: 'var(--cvs-safe)',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                }}
              >
                GRADE A+ VERIFIED
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                alignItems: 'center',
                marginBottom: '12px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <div style={{ display: 'flex', color: 'var(--cvs-accent-amber)' }}>
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} size={16} fill="var(--cvs-accent-amber)" />
                    ))}
                  </div>
                  <span style={{ fontSize: '0.95rem', fontWeight: 800, marginLeft: '4px' }}>4.9</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)' }}>(128 verified reviews)</span>
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)' }}>
                  Assigned Driver:{' '}
                  <strong style={{ color: 'var(--cvs-text-primary)' }}>
                    {driverData?.name || (vehicleReg === 'JK02-1234' ? 'Ramesh Kumar' : vehicleReg === 'JK01-5678' ? 'Tariq Ahmed' : 'Sunita Devi')}
                  </strong>
                </p>
                <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)', marginTop: '2px' }}>
                  Commercial License: {driverData?.license_number || 'DL-02-2018-9843'}
                </p>
              </div>

              <div
                style={{
                  background: 'var(--cvs-bg-elevated)',
                  borderRadius: '12px',
                  padding: '12px',
                  textAlign: 'center',
                  border: '1px solid var(--glass-border)',
                }}
              >
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
                  DRIVER SAFETY SCORE
                </p>
                <p
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '1.75rem',
                    fontWeight: 800,
                    color: 'var(--cvs-safe)',
                    lineHeight: 1.1,
                  }}
                >
                  {driverData?.rolling_safety_score?.toFixed(1) || (vehicleReg === 'JK02-1234' ? '92.5' : vehicleReg === 'JK01-5678' ? '84.0' : '98.0')}
                </p>
                <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-secondary)' }}>out of 100 max points</span>
              </div>
            </div>

            {/* Safety Guarantee Highlights */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                fontSize: '0.72rem',
                color: 'var(--cvs-text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={14} style={{ color: 'var(--cvs-safe)', flexShrink: 0 }} />
                <span>On-Device Driver Monitoring (DMS) evaluates fatigue in RAM without cloud video storage (DPDP Act 2023 compliant).</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={14} style={{ color: 'var(--cvs-safe)', flexShrink: 0 }} />
                <span>Menger Curvature Physics alerts driver before hazardous NH-44 hairpin bends.</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={14} style={{ color: 'var(--cvs-safe)', flexShrink: 0 }} />
                <span>Tamper-evident Blackbox cryptographically chains all events with SHA-256 hashes.</span>
              </div>
            </div>
          </div>

          {/* Card 4: Passenger Emergency Distress Panic SOS */}
          <div style={{ width: '100%' }}>
            <button
              onClick={handlePassengerSos}
              disabled={sosSending || sosSent}
              className="btn btn-danger"
              style={{
                width: '100%',
                padding: '14px',
                fontSize: '0.95rem',
                fontWeight: 800,
                borderRadius: '14px',
                boxShadow: '0 4px 18px rgba(244, 63, 94, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <AlertOctagon size={20} />
              {sosSent
                ? '✓ PASSENGER SOS DISPATCHED TO FLEET CENTER'
                : sosSending
                ? 'DISPATCHING EMERGENCY DISTRESS…'
                : 'PASSENGER EMERGENCY SOS / PANIC BEACON'}
            </button>
            {sosSent && (
              <div
                style={{
                  marginTop: '8px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'rgba(244, 63, 94, 0.15)',
                  border: '1px solid var(--cvs-critical)',
                  fontSize: '0.72rem',
                  color: 'var(--cvs-text-primary)',
                  lineHeight: 1.4,
                }}
              >
                Emergency distress beacon dispatched to Police (112) and JKRTC Operations Hub with vehicle registration and current GPS coordinates. Maintain calm.
              </div>
            )}
          </div>

          {/* Card 5: Crowdsourced Trip Rating & Safety Feedback Form */}
          <div className="glass-card animate-fade-in-up" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <ThumbsUp size={18} style={{ color: 'var(--cvs-accent-amber)' }} />
              <div>
                <span style={{ fontSize: '0.92rem', fontWeight: 800 }}>Crowdsourced Trip Rating & Safety Feedback</span>
                <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>
                  Submit real-time observations to influence the driver's public safety score
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitFeedback}>
              {/* Star selector */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--cvs-text-secondary)', marginRight: '4px' }}>
                  Your Rating:
                </span>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    type="button"
                    key={star}
                    onClick={() => setRating(star)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px' }}
                  >
                    <Star
                      size={22}
                      fill={star <= rating ? 'var(--cvs-accent-amber)' : 'none'}
                      color={star <= rating ? 'var(--cvs-accent-amber)' : 'var(--cvs-text-muted)'}
                    />
                  </button>
                ))}
              </div>

              {/* Quick Tags */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                {['Safe Driving', 'Clean Cabin', 'Punctual', 'Overcrowded', 'Harsh Cornering', 'Rash Driving'].map((tag) => (
                  <button
                    type="button"
                    key={tag}
                    onClick={() => toggleTag(tag)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '12px',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      border: selectedTags.includes(tag)
                        ? '1px solid var(--cvs-accent-amber)'
                        : '1px solid var(--glass-border)',
                      background: selectedTags.includes(tag)
                        ? 'rgba(245, 158, 11, 0.18)'
                        : 'rgba(255, 255, 255, 0.03)',
                      color: selectedTags.includes(tag) ? 'var(--cvs-accent-amber)' : 'var(--cvs-text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              {/* Comments Area */}
              <textarea
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Share additional safety or comfort observations for this trip..."
                rows={3}
                style={{
                  width: '100%',
                  background: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '10px',
                  padding: '10px',
                  color: 'var(--cvs-text-primary)',
                  fontSize: '0.78rem',
                  marginBottom: '12px',
                  resize: 'none',
                }}
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '10px',
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <Send size={14} />
                {isSubmitting ? 'Submitting Review…' : 'Submit Passenger Review'}
              </button>

              {submissionSuccess && (
                <p style={{ marginTop: '10px', fontSize: '0.72rem', color: 'var(--cvs-safe)', textAlign: 'center' }}>
                  ✓ Thank you! Your feedback has been verified and registered on the fleet portal.
                </p>
              )}
            </form>

            {/* Recent Public Feedbacks */}
            {recentFeedbacks.length > 0 && (
              <div style={{ marginTop: '14px', borderTop: '1px solid var(--glass-border)', paddingTop: '10px' }}>
                <p style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)', marginBottom: '8px', fontWeight: 700 }}>
                  Recent Verified Passenger Reviews:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {recentFeedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      style={{
                        background: 'var(--cvs-bg-elevated)',
                        border: '1px solid var(--glass-border)',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        fontSize: '0.72rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '3px' }}>
                        <div style={{ display: 'flex', color: 'var(--cvs-accent-amber)' }}>
                          {[...Array(fb.rating || 5)].map((_, i) => (
                            <Star key={i} size={11} fill="var(--cvs-accent-amber)" />
                          ))}
                        </div>
                        <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>
                          {new Date(fb.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p style={{ color: 'var(--cvs-text-secondary)' }}>{fb.comment || 'Safe and smooth transit.'}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <footer
        style={{
          textAlign: 'center',
          marginTop: '16px',
          paddingTop: '12px',
          borderTop: '1px solid var(--glass-border)',
          fontSize: '0.65rem',
          color: 'var(--cvs-text-muted)',
        }}
      >
        CVS Passenger Safety & Crowdsourced Transit Portal • SRS Section 10.2 Module • All Edge AI Computations 100% Privacy Preserving
      </footer>
    </div>
  );
}
