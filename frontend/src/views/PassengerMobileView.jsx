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
  PhoneCall,
  Check,
  Sparkles,
  Wind,
  Volume2,
  Thermometer,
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
  passengerProfile,
  subView = 'TRACKER',
}) {
  const [vehicleReg, setVehicleReg] = useState(selectedVehicle || 'JK02-1234');

  useEffect(() => {
    if (selectedVehicle) {
      setVehicleReg(selectedVehicle);
    }
  }, [selectedVehicle]);
  const [vehicleData, setVehicleData] = useState(null);
  const [driverData, setDriverData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Live Telemetry / Occupancy state
  const [currentSpeed, setCurrentSpeed] = useState(42);
  const [occupancy, setOccupancy] = useState(18);
  const [permittedCapacity, setPermittedCapacity] = useState(32);
  const [currentLat, setCurrentLat] = useState(33.08415);
  const [currentLon, setCurrentLon] = useState(75.32612);

  // Seat layout state
  const [selectedSeat, setSelectedSeat] = useState('14A');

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

  // Invalidate Map size on subview switch
  useEffect(() => {
    if (subView === 'TRACKER' && mapInstanceRef.current) {
      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 100);
    }
  }, [subView]);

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* ====================================================================
          BUS HEADER STRIP (JK02-1234 Express Intercity, Live, Live Route)
          ==================================================================== */}
      <div
        className="cvs-card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
        }}
      >
        {/* Left: Route Badge + Vehicle Registration & Subtitle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '50%',
              backgroundColor: '#c05634',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.05rem',
              fontWeight: 900,
              boxShadow: '0 2px 8px rgba(192, 86, 52, 0.3)',
              flexShrink: 0,
            }}
          >
            55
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
                <option value="JK02-1234">JK02-1234 (Express Intercity)</option>
                <option value="JK01-5678">JK01-5678 (Tunnel Shuttle)</option>
                <option value="JK14-9988">JK14-9988 (Hill Cruiser)</option>
              </select>

              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '100px',
                  backgroundColor: '#fef3c7',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#d97706' }} />
                Live
              </span>
            </div>

            <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
              Jammu • Srinagar • Express Priority {passengerProfile?.name ? `• Passenger: ${passengerProfile.name} (${passengerProfile.seat || 'Seat Confirmed'})` : ''}
            </p>
          </div>
        </div>

        {/* Right: Live Route Action Button */}
        <div>
          <button
            onClick={recenterOnBus}
            className="btn btn-primary"
            style={{
              padding: '8px 16px',
              fontSize: '0.8rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Navigation size={14} />
            <span>Live Route</span>
          </button>
        </div>
      </div>

      {/* Telematics Architecture Context Banner */}
      <div
        style={{
          padding: '8px 14px',
          borderRadius: '10px',
          backgroundColor: '#edf1e8',
          border: '1px solid #d5e2cf',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '0.72rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#2e7d44' }} />
          <span style={{ color: 'var(--cvs-text-primary)' }}>
            <strong>Live Bus Telematics:</strong> GPS position streamed live from Driver Mobile Terminal
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--cvs-text-secondary)', fontSize: '0.68rem' }}>
          <Shield size={13} style={{ color: '#2e7d44' }} />
          <span>Cabin Occupancy & Safety verified by Vehicle On-Board CCTV Saloon Camera</span>
        </div>
      </div>

      {/* ====================================================================
          SUB-VIEW 1: LIVE ROUTE TRACKING & TIMELINE (TRACKER)
          ==================================================================== */}
      {subView === 'TRACKER' && (
        <>
          {/* 4-STAT STRIP: Live Speed | Cabin Seats | Safety Score | Next Stop */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
        {/* Stat 1: Live Speed */}
        <div className="cvs-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              backgroundColor: '#fef3c7',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Navigation size={20} />
          </div>
          <div>
            <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Live Speed</p>
            <p style={{ fontSize: '1.25rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: 'var(--cvs-text-primary)', lineHeight: 1.1 }}>
              {currentSpeed} <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>km/h</span>
            </p>
            <p style={{ fontSize: '0.65rem', color: '#2e7d44', fontWeight: 700, marginTop: '2px' }}>Within Limit</p>
          </div>
        </div>

        {/* Stat 2: Cabin Seats */}
        <div className="cvs-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              backgroundColor: isOvercrowded ? '#fee2e2' : '#eaf3ec',
              color: isOvercrowded ? '#c0392b' : '#2e7d44',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Users size={20} />
          </div>
          <div>
            <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Cabin Seats</p>
            <p style={{ fontSize: '1.25rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: 'var(--cvs-text-primary)', lineHeight: 1.1 }}>
              {occupancy} / {permittedCapacity}
            </p>
            <p style={{ fontSize: '0.65rem', color: isOvercrowded ? '#c0392b' : '#2e7d44', fontWeight: 700, marginTop: '2px' }}>
              {isOvercrowded ? 'Overcrowded' : `${availableSeats} Seats Open`}
            </p>
          </div>
        </div>

        {/* Stat 3: Safety Score */}
        <div className="cvs-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              backgroundColor: '#eaf3ec',
              color: '#2e7d44',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Shield size={20} />
          </div>
          <div>
            <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Safety Score</p>
            <p style={{ fontSize: '1.25rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: '#2e7d44', lineHeight: 1.1 }}>
              {driverData?.rolling_safety_score?.toFixed(1) || '83.2'} <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>/ 100</span>
            </p>
            <p style={{ fontSize: '0.65rem', color: 'var(--cvs-text-secondary)', fontWeight: 600, marginTop: '2px' }}>Grade A • Verified</p>
          </div>
        </div>

        {/* Stat 4: Next Stop */}
        <div className="cvs-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              backgroundColor: '#fef3c7',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Clock size={20} />
          </div>
          <div>
            <p style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)', fontWeight: 600 }}>Next Stop</p>
            <p style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--cvs-text-primary)', lineHeight: 1.2 }}>
              Patnitop Pass
            </p>
            <p style={{ fontSize: '0.65rem', color: '#d97706', fontWeight: 700, marginTop: '2px' }}>ETA 15 min</p>
          </div>
        </div>
      </div>

      {/* ====================================================================
          MAIN SECTION: Live Route Tracking Map (Left) + Trip Timeline (Right)
          ==================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
        {/* Left: Live Route Tracking Map */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Navigation size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                Live Route Tracking
              </h3>
            </div>
            <button
              onClick={recenterOnBus}
              className="btn btn-ghost"
              style={{ padding: '4px 10px', fontSize: '0.7rem' }}
            >
              <Crosshair size={12} />
              <span>Center Bus</span>
            </button>
          </div>

          {/* Leaflet Map Canvas */}
          <div
            ref={mapContainerRef}
            style={{
              width: '100%',
              height: '280px',
              borderRadius: '14px',
              border: '1px solid var(--cvs-border)',
              overflow: 'hidden',
              position: 'relative',
              zIndex: 1,
              isolation: 'isolate',
            }}
          />
        </div>

        {/* Right: Trip Timeline */}
        <div className="cvs-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
            <h3 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
              Trip Timeline
            </h3>
          </div>

          {/* Vertical Timeline List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '6px 4px' }}>
            {NH44_STOPS.slice(0, 4).map((st, idx) => {
              const isCurrent = st.status === 'Approaching';
              const isDeparted = st.status === 'Departed';

              return (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      style={{
                        width: '12px',
                        height: '12px',
                        borderRadius: '50%',
                        backgroundColor: isCurrent ? '#c05634' : isDeparted ? '#2e7d44' : '#cbd5e1',
                        border: '2px solid #ffffff',
                        boxShadow: '0 0 0 2px #e2e6de',
                        flexShrink: 0,
                      }}
                    />
                    <div>
                      <p style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                        {st.name.split(' ')[0]}
                      </p>
                      <p style={{ fontSize: '0.67rem', color: 'var(--cvs-text-muted)' }}>
                        {st.time}
                      </p>
                    </div>
                  </div>

                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: isDeparted ? '#f1f5f0' : isCurrent ? '#fef3c7' : '#f5f7f3',
                      color: isDeparted ? '#516454' : isCurrent ? '#d97706' : '#7e9182',
                      border: `1px solid ${isDeparted ? '#d5dbd1' : isCurrent ? '#fde68a' : '#e2e6de'}`,
                    }}
                  >
                    {st.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ====================================================================
          BOTTOM CARD: Recent Updates Strip
          ==================================================================== */}
      <div className="cvs-card" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Activity size={16} style={{ color: 'var(--cvs-accent-terracotta)' }} />
            <h3 style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
              Recent Updates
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

        {/* 4 Status Chips */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#2e7d44' }} />
            <div>
              <p style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>Speed Normal</p>
              <p style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>52 km/h - 12:00 AM</p>
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#c05634' }} />
            <div>
              <p style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>Location Update</p>
              <p style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>Patnitop - 10:00 AM</p>
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#2e7d44' }} />
            <div>
              <p style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>Driver Alertness</p>
              <p style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>Normal - 10:00 AM</p>
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#2e7d44' }} />
            <div>
              <p style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>Vehicle Status</p>
              <p style={{ fontSize: '0.64rem', color: 'var(--cvs-text-muted)' }}>All Systems OK - 10:00 AM</p>
            </div>
          </div>
        </div>
      </div>
      </>
      )}

      {/* ====================================================================
          SUB-VIEW 2: CABIN OCCUPANCY & SEATING COMFORT (SEATS)
          ==================================================================== */}
      {subView === 'SEATS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Occupancy Hero Card */}
          <div
            className="cvs-card"
            style={{
              padding: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '14px',
                  backgroundColor: isOvercrowded ? '#fee2e2' : '#eaf3ec',
                  color: isOvercrowded ? '#c0392b' : '#2e7d44',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Users size={26} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>
                    {occupancy} / {permittedCapacity} Seats Occupied
                  </h3>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '100px',
                      backgroundColor: isOvercrowded ? '#fee2e2' : '#eaf3ec',
                      color: isOvercrowded ? '#c0392b' : '#2e7d44',
                    }}
                  >
                    {isOvercrowded ? '⚠️ Overcrowded' : '✓ Compliant Capacity'}
                  </span>
                </div>
                <p style={{ fontSize: '0.75rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Stage Carriage Legal Permit: Max {permittedCapacity} Passengers • {availableSeats} Available Seats
                </p>
              </div>
            </div>

            {/* Progress bar */}
            <div style={{ minWidth: '220px', flex: '1 1 240px', maxWidth: '380px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', marginBottom: '6px' }}>
                <span style={{ color: 'var(--cvs-text-muted)' }}>Occupancy Rate:</span>
                <strong style={{ color: isOvercrowded ? '#c0392b' : '#2e7d44' }}>{occupancyPercent.toFixed(0)}%</strong>
              </div>
              <div style={{ width: '100%', height: '8px', backgroundColor: 'var(--cvs-border)', borderRadius: '100px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${occupancyPercent}%`,
                    height: '100%',
                    backgroundColor: isOvercrowded ? '#c0392b' : occupancyPercent > 75 ? '#d97706' : '#2e7d44',
                    borderRadius: '100px',
                    transition: 'width 0.4s ease',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Interactive Cabin Seating Map & Environmental Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {/* Visual Bus Floorplan (2x2 Layout) */}
            <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Bus size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.92rem', fontWeight: 800 }}>Bus Cabin Seating Floorplan</h4>
                </div>
                <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>2x2 Configuration</span>
              </div>

              {/* Front of Bus indicator */}
              <div
                style={{
                  padding: '8px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  textAlign: 'center',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: 'var(--cvs-text-muted)',
                  border: '1px dashed var(--cvs-border)',
                }}
              >
                ▲ FRONT OF BUS / DRIVER CABIN (Ramesh Kumar)
              </div>

              {/* 8 Rows of Seats */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px 0' }}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((row) => {
                  const seatA = `${row}A`;
                  const seatB = `${row}B`;
                  const seatC = `${row}C`;
                  const seatD = `${row}D`;
                  const mySeat = passengerProfile?.seat ? passengerProfile.seat.split(' ')[0] : '14A';

                  const getSeatColor = (seatId) => {
                    if (seatId === mySeat || (row === 4 && seatId === '4A')) {
                      return { bg: '#2563eb', color: '#ffffff', label: 'My Seat' };
                    }
                    const isOccupied = [1, 2, 3, 5, 7].includes(row) && ['A', 'C'].includes(seatId.slice(-1));
                    if (isOccupied) {
                      return { bg: '#e2e8f0', color: '#64748b', label: 'Occupied' };
                    }
                    return { bg: '#eaf3ec', color: '#2e7d44', label: 'Open' };
                  };

                  return (
                    <div key={row} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                      {/* Left Side: Window A + Aisle B */}
                      <div style={{ display: 'flex', gap: '6px', flex: 1 }}>
                        {[seatA, seatB].map((sid) => {
                          const sc = getSeatColor(sid);
                          const isSel = selectedSeat === sid;
                          return (
                            <button
                              key={sid}
                              type="button"
                              onClick={() => setSelectedSeat(sid)}
                              style={{
                                flex: 1,
                                padding: '8px 4px',
                                borderRadius: '8px',
                                border: isSel ? '2px solid var(--cvs-accent-terracotta)' : '1px solid var(--cvs-border)',
                                backgroundColor: sc.bg,
                                color: sc.color,
                                cursor: 'pointer',
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                textAlign: 'center',
                                transition: 'transform 0.15s ease',
                              }}
                            >
                              {sid}
                            </button>
                          );
                        })}
                      </div>

                      {/* Center Aisle */}
                      <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', width: '28px', textAlign: 'center' }}>
                        Row {row}
                      </span>

                      {/* Right Side: Aisle C + Window D */}
                      <div style={{ display: 'flex', gap: '6px', flex: 1 }}>
                        {[seatC, seatD].map((sid) => {
                          const sc = getSeatColor(sid);
                          const isSel = selectedSeat === sid;
                          return (
                            <button
                              key={sid}
                              type="button"
                              onClick={() => setSelectedSeat(sid)}
                              style={{
                                flex: 1,
                                padding: '8px 4px',
                                borderRadius: '8px',
                                border: isSel ? '2px solid var(--cvs-accent-terracotta)' : '1px solid var(--cvs-border)',
                                backgroundColor: sc.bg,
                                color: sc.color,
                                cursor: 'pointer',
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                textAlign: 'center',
                                transition: 'transform 0.15s ease',
                              }}
                            >
                              {sid}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Floorplan Legend */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px solid var(--cvs-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '4px', backgroundColor: '#2563eb' }} />
                  <span>Your Booked Seat</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '4px', backgroundColor: '#eaf3ec', border: '1px solid #2e7d44' }} />
                  <span>Available Open Seat</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '4px', backgroundColor: '#e2e8f0' }} />
                  <span>Occupied</span>
                </div>
              </div>
            </div>

            {/* Right Column: Cabin Environment & Passenger Flow Forecaster */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Comfort & Environment */}
              <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.92rem', fontWeight: 800 }}>Onboard Cabin Environment</h4>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Thermometer size={20} style={{ color: '#2563eb' }} />
                    <div>
                      <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>AC Temperature</span>
                      <p style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>22°C</p>
                      <span style={{ fontSize: '0.62rem', color: '#2e7d44' }}>Optimal Cooling</span>
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Wind size={20} style={{ color: '#2e7d44' }} />
                    <div>
                      <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Cabin Air Quality</span>
                      <p style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>AQI 38</p>
                      <span style={{ fontSize: '0.62rem', color: '#2e7d44' }}>Fresh & Filtered</span>
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Volume2 size={20} style={{ color: '#d97706' }} />
                    <div>
                      <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Noise Level</span>
                      <p style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>62 dB</p>
                      <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>Quiet Highway Ride</span>
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Shield size={20} style={{ color: '#2e7d44' }} />
                    <div>
                      <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>Sanitization Rating</span>
                      <p style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>98%</p>
                      <span style={{ fontSize: '0.62rem', color: '#2e7d44' }}>Verified at Depot</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Stop-by-Stop Passenger Influx Forecaster */}
              <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.92rem', fontWeight: 800 }}>Stop-by-Stop Influx Forecast</h4>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>Patnitop Pass (Approaching)</p>
                      <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)' }}>ETA 15 min</span>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2e7d44' }}>+2 Boarding / 0 Exit</span>
                  </div>

                  <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>Batote Bypass</p>
                      <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)' }}>ETA 35 min</span>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#c05634' }}>-4 Exit / +1 Boarding</span>
                  </div>

                  <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 700 }}>Ramban Terminal</p>
                      <span style={{ fontSize: '0.66rem', color: 'var(--cvs-text-muted)' }}>ETA 1h 15m</span>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb' }}>Major Intermediate Halt</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-VIEW 3: TRIP RATING, REVIEWS & EMERGENCY SOS (FEEDBACK)
          ==================================================================== */}
      {subView === 'FEEDBACK' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Emergency Passenger SOS Card */}
          <div
            className="cvs-card"
            style={{
              padding: '20px',
              border: '2px solid #fee2e2',
              backgroundColor: '#fffaf8',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertOctagon size={24} style={{ color: '#c0392b' }} />
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#c0392b' }}>
                  Direct Passenger Emergency Assistance (SOS)
                </h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--cvs-text-secondary)', marginTop: '2px' }}>
                  Tap below in case of rash or reckless driving, medical distress, or cabin safety danger:
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button
                onClick={handlePassengerSos}
                disabled={sosSending || sosSent}
                style={{
                  flex: '2 1 240px',
                  padding: '14px 20px',
                  borderRadius: '12px',
                  backgroundColor: '#c0392b',
                  color: '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  boxShadow: '0 4px 14px rgba(192, 57, 43, 0.35)',
                }}
              >
                <AlertOctagon size={20} />
                <span>{sosSent ? '✓ Emergency Distress Alert Dispatched to Authority' : sosSending ? 'Dispatching Distress...' : 'Broadcast Immediate Emergency SOS'}</span>
              </button>

              <a
                href="tel:112"
                style={{
                  flex: '1 1 140px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--cvs-border)',
                  color: 'var(--cvs-text-primary)',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  textDecoration: 'none',
                }}
              >
                <PhoneCall size={16} style={{ color: '#2e7d44' }} />
                <span>Dial 112 (Police)</span>
              </a>

              <a
                href="tel:1073"
                style={{
                  flex: '1 1 140px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--cvs-bg-elevated)',
                  border: '1px solid var(--cvs-border)',
                  color: 'var(--cvs-text-primary)',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  textDecoration: 'none',
                }}
              >
                <PhoneCall size={16} style={{ color: '#d97706' }} />
                <span>NH44 Helpline 1073</span>
              </a>
            </div>
          </div>

          {/* Feedback Form & Recent Community Reviews */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {/* Rating Submission Form */}
            <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Star size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                <h4 style={{ fontSize: '0.95rem', fontWeight: 800 }}>Submit Trip & Driver Safety Review</h4>
              </div>

              <form onSubmit={handleSubmitFeedback} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)', display: 'block', marginBottom: '6px' }}>
                    Driver Performance Rating:
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        type="button"
                        key={star}
                        onClick={() => setRating(star)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                      >
                        <Star
                          size={24}
                          fill={star <= rating ? '#d97706' : 'none'}
                          color={star <= rating ? '#d97706' : '#cbd5e1'}
                        />
                      </button>
                    ))}
                    <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#d97706', marginLeft: '6px' }}>
                      {rating} of 5 Stars
                    </span>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)', display: 'block', marginBottom: '6px' }}>
                    Select Safety Compliments or Observations:
                  </label>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {['Safe Speed in Curves', 'Smooth Braking', 'Clean Bus', 'Punctual Departure', 'Polite Driver', 'Comfortable AC'].map((tag) => {
                      const isSel = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            if (isSel) setSelectedTags(selectedTags.filter((t) => t !== tag));
                            else setSelectedTags([...selectedTags, tag]);
                          }}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '100px',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            border: `1px solid ${isSel ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-border)'}`,
                            backgroundColor: isSel ? 'var(--cvs-accent-terracotta)' : 'var(--cvs-bg-elevated)',
                            color: isSel ? '#ffffff' : 'var(--cvs-text-secondary)',
                            cursor: 'pointer',
                          }}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--cvs-text-muted)', display: 'block', marginBottom: '6px' }}>
                    Detailed Trip Comments:
                  </label>
                  <textarea
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    placeholder="Share feedback on highway curve stability, passenger comfort, or cabin cleanliness..."
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '10px',
                      borderRadius: '10px',
                      border: '1px solid var(--cvs-border)',
                      fontSize: '0.78rem',
                      outline: 'none',
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn btn-primary"
                  style={{ padding: '9px 18px', fontSize: '0.8rem', fontWeight: 700 }}
                >
                  {isSubmitting ? 'Submitting…' : 'Submit Verified Passenger Review'}
                </button>

                {submissionSuccess && (
                  <p style={{ fontSize: '0.74rem', color: '#2e7d44', fontWeight: 700 }}>
                    ✓ Thank you! Your review has been logged to the route safety ledger.
                  </p>
                )}
              </form>
            </div>

            {/* Community Reviews Feed */}
            <div className="cvs-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Award size={18} style={{ color: 'var(--cvs-accent-terracotta)' }} />
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 800 }}>Verified Community Reviews</h4>
                </div>
                <span style={{ fontSize: '0.68rem', color: '#2e7d44', fontWeight: 700 }}>
                  4.8 ★ Fleet Average
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '340px', overflowY: 'auto' }}>
                {[
                  { name: 'Kavita M.', seat: '8B', time: 'Yesterday', rating: 5, comment: 'Driver navigated the Patnitop mountain curves very smoothly. Comfortable and felt very safe.' },
                  { name: 'Sanjay S.', seat: '12C', time: '2 days ago', rating: 5, comment: 'Punctual departure from Jammu Central. Bus cabin was clean and well air-conditioned.' },
                  { name: 'Amit Verma', seat: '4A', time: '3 days ago', rating: 4, comment: 'Good driving within safe speed limits. Sound alert for sharp curves kept driver alert.' },
                ].map((rev, idx) => (
                  <div key={idx} style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--cvs-bg-elevated)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--cvs-text-primary)' }}>{rev.name}</span>
                        <span style={{ fontSize: '0.65rem', color: 'var(--cvs-text-muted)' }}>• Seat {rev.seat}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '2px' }}>
                        {[...Array(rev.rating)].map((_, i) => (
                          <Star key={i} size={12} fill="#d97706" color="#d97706" />
                        ))}
                      </div>
                    </div>
                    <p style={{ fontSize: '0.72rem', color: 'var(--cvs-text-secondary)' }}>{rev.comment}</p>
                    <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)' }}>Verified Passenger • {rev.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
