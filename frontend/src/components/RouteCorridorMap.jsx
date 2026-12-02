import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Clock,
  Crosshair,
  Compass,
  Navigation,
  Sliders,
  Flag,
} from 'lucide-react';
import { isValidGpsFix } from '../services/engine/offlineGisEngine';

/**
 * Normalizes coordinate object or array to [lat, lon]
 */
function normalizeTrailPoint(p) {
  if (!p) return null;
  if (Array.isArray(p) && p.length >= 2) {
    const lat = Number(p[0]);
    const lon = Number(p[1]);
    if (!isNaN(lat) && !isNaN(lon)) return [lat, lon];
  } else if (typeof p === 'object' && p.lat != null && p.lon != null) {
    const lat = Number(p.lat);
    const lon = Number(p.lon);
    if (!isNaN(lat) && !isNaN(lon)) return [lat, lon];
  }
  return null;
}

/**
 * Haversine formula for distance in meters
 */
function haversineDist(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Custom Bus Marker for Simulated Mode (Inline SVG L.divIcon)
 */
function createSimulatedBusIcon(reg, speed, heading = 0) {
  return L.divIcon({
    className: 'cvs-sim-bus-marker',
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%, -100%);pointer-events:auto;cursor:pointer;">
        <div style="background:#0F172A;border:2px solid #10B981;color:#FFFFFF;padding:3px 7px;border-radius:7px;font-size:10px;font-weight:700;font-family:ui-monospace,monospace;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;gap:5px;white-space:nowrap;">
          <span style="width:7px;height:7px;border-radius:50%;background-color:#10B981;box-shadow:0 0 5px #10B981;"></span>
          <span>${reg || 'JK02-1234'}</span>
          <span style="opacity:0.85;font-size:9px;font-weight:600;padding-left:3px;border-left:1px solid rgba(255,255,255,0.3);">${Math.round(speed || 0)} km/h</span>
        </div>
        <div style="width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid #0F172A;margin-top:-1px;"></div>
        <div style="width:6px;height:6px;border-radius:50%;background:#10B981;border:1.5px solid #FFFFFF;margin-top:1px;box-shadow:0 0 4px #10B981;"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/**
 * Custom High-Contrast Pulsing Marker for Live Hardware GPS Mode
 * Includes directional heading indicator, center core, and subtle HDOP accuracy ring.
 */
function createLiveGpsMarkerIcon(heading = 0, hdop = 1.0, isWeak = false) {
  const primaryColor = isWeak ? '#D97706' : '#0284C7';
  const pulseColor = isWeak ? 'rgba(217, 119, 6, 0.35)' : 'rgba(2, 132, 199, 0.35)';
  const rot = typeof heading === 'number' && !isNaN(heading) ? heading : 0;
  const hdopVal = typeof hdop === 'number' && !isNaN(hdop) ? hdop : 1.0;
  const ringSize = Math.min(50, Math.max(26, Math.round(hdopVal * 16)));

  return L.divIcon({
    className: 'cvs-live-gps-marker',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:${ringSize}px;height:${ringSize}px;transform:translate(-50%, -50%);pointer-events:none;">
        <div style="position:absolute;width:${ringSize}px;height:${ringSize}px;border-radius:50%;background-color:${pulseColor};border:1.5px dashed ${primaryColor};animation:pulse 2s infinite ease-in-out;"></div>
        <div style="position:absolute;width:24px;height:24px;transform:rotate(${rot}deg);display:flex;align-items:center;justify-content:center;">
          <svg width="24" height="24" viewBox="0 0 24 24" style="overflow:visible;">
            <polygon points="12,2 18,21 12,17 6,21" fill="${primaryColor}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round" />
          </svg>
        </div>
        <div style="position:absolute;width:6px;height:6px;border-radius:50%;background-color:#FFFFFF;box-shadow:0 0 3px rgba(0,0,0,0.6);"></div>
      </div>
    `,
    iconSize: [ringSize, ringSize],
    iconAnchor: [ringSize / 2, ringSize / 2],
  });
}

/**
 * Distinct Starting Point Marker at Jammu General Bus Stand (32.7315°N, 74.8645°E)
 */
function createStartPinIcon() {
  return L.divIcon({
    className: 'cvs-start-pin-marker',
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%, -100%);pointer-events:auto;cursor:pointer;">
        <div style="background:#059669;border:2px solid #FFFFFF;color:#FFFFFF;padding:2px 7px;border-radius:6px;font-size:9px;font-weight:800;letter-spacing:0.04em;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;gap:3px;white-space:nowrap;">
          <span style="width:5px;height:5px;border-radius:50%;background:#A7F3D0;"></span>
          <span>START · Jammu Bus Stand</span>
        </div>
        <div style="width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid #059669;margin-top:-1px;"></div>
        <div style="width:6px;height:6px;border-radius:50%;background:#059669;border:1.5px solid #FFFFFF;margin-top:1px;"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/**
 * Distinct Terminal Point Marker at Srinagar Bus Terminal (TRC) (34.0735°N, 74.8280°E)
 */
function createTerminalPinIcon() {
  return L.divIcon({
    className: 'cvs-terminal-pin-marker',
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%, -100%);pointer-events:auto;cursor:pointer;">
        <div style="background:#DC2626;border:2px solid #FFFFFF;color:#FFFFFF;padding:2px 7px;border-radius:6px;font-size:9px;font-weight:800;letter-spacing:0.04em;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;gap:3px;white-space:nowrap;">
          <span style="width:5px;height:5px;border-radius:50%;background:#FECACA;"></span>
          <span>TERMINAL · Srinagar (TRC)</span>
        </div>
        <div style="width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid #DC2626;margin-top:-1px;"></div>
        <div style="width:6px;height:6px;border-radius:50%;background:#DC2626;border:1.5px solid #FFFFFF;margin-top:1px;"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/**
 * Sequential Numbered Bus Stop Icon (1 to 16)
 */
function createNumberedStopIcon(index, stop, isNext = false) {
  const bgColor = isNext ? '#EA580C' : '#334155';
  const size = isNext ? 24 : 18;
  const borderW = isNext ? 2.5 : 2;

  return L.divIcon({
    className: 'cvs-bus-stop-numbered',
    html: `
      <div style="transform:translate(-50%, -50%);width:${size}px;height:${size}px;border-radius:50%;background:${bgColor};border:${borderW}px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;cursor:pointer;color:#FFFFFF;font-size:${isNext ? '11px' : '9px'};font-weight:800;font-family:ui-monospace,monospace;">
        ${index}
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export default function RouteCorridorMap({
  positionSource = 'SIMULATED',
  sensorState = null,
  liveGps = null,
  gpsTrail = [],
  currentSpeed = 0,
  activeBusReg = 'JK02-1234',
  fullscreen = false,
  height = '240px',
  onScrubProgress = null,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const polylineRef = useRef(null);
  const stopsGroupRef = useRef(null);
  const busMarkerRef = useRef(null);
  const trailPolylineRef = useRef(null);
  const hasCenteredInitiallyRef = useRef(false);

  const [placesData, setPlacesData] = useState(null);
  const [corridorPoints, setCorridorPoints] = useState([]);
  const [mapReady, setMapReady] = useState(false);
  const [scrubPct, setScrubPct] = useState(0);
  const [, setTick] = useState(0);

  // Periodic 1-second refresh for freshness counters
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // Compute live GPS freshness
  const liveAgeSeconds = useMemo(() => {
    if (!liveGps?.received_at) return null;
    const epoch = new Date(liveGps.received_at).getTime();
    return isNaN(epoch) ? null : Math.max(0, Math.round((Date.now() - epoch) / 1000));
  }, [liveGps?.received_at]);

  const isLiveWeak = Boolean(
    !liveGps?.fix || (liveAgeSeconds != null && liveAgeSeconds > 5)
  );

  // 1. Fetch places.json (bus stops) and route_corridor.json
  useEffect(() => {
    let isMounted = true;

    // Load bus stops
    fetch('/data/places.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.bus_stops) {
          setPlacesData(data);
        }
      })
      .catch((err) => console.warn('[RouteCorridorMap] Failed to load places.json:', err));

    // Load corridor geometry
    fetch('/data/route_corridor.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.points) {
          setCorridorPoints(data.points);
        }
      })
      .catch((err) => console.warn('[RouteCorridorMap] Failed to load route_corridor.json:', err));

    return () => {
      isMounted = false;
    };
  }, []);

  // Check if live GPS has a genuine satellite fix (never (0, 0))
  const hasValidLiveGps = positionSource === 'LIVE' && isValidGpsFix(liveGps);

  // 2. Active Bus Position
  const currentPos = useMemo(() => {
    if (positionSource === 'LIVE' && hasValidLiveGps) {
      return {
        lat: liveGps.lat,
        lon: liveGps.lon,
        speed: liveGps.speed_kmh || 0,
        heading: liveGps.course || 0,
        hdop: liveGps.hdop || 1.0,
        isLive: true,
      };
    }

    // In Simulated Mode OR Indoor Hardware Fallback:
    // Follow the Seeded Corridor Journey starting at Jammu General Bus Stand -> Srinagar (NH-44)
    if (corridorPoints.length > 0 && scrubPct > 0) {
      const idx = Math.min(
        corridorPoints.length - 1,
        Math.max(0, Math.round((scrubPct / 100) * (corridorPoints.length - 1)))
      );
      const pt = corridorPoints[idx];
      return {
        lat: pt.lat,
        lon: pt.lon,
        speed: (positionSource === 'LIVE' && liveGps?.speed_kmh != null && liveGps.speed_kmh > 0)
          ? liveGps.speed_kmh
          : (currentSpeed || 38),
        heading: pt.direction === 'left' ? 330 : pt.direction === 'right' ? 30 : 0,
        hdop: 1.0,
        dist_m: pt.dist_m || 0,
        isLive: positionSource === 'LIVE',
      };
    }

    // Default seeded start point at Jammu General Bus Stand (32.7315°N, 74.8645°E)
    return {
      lat: sensorState?.lat || 32.7315,
      lon: sensorState?.lon || 74.8645,
      speed: (positionSource === 'LIVE' && liveGps?.speed_kmh != null && liveGps.speed_kmh > 0)
        ? liveGps.speed_kmh
        : (currentSpeed || sensorState?.speed || 0),
      heading: sensorState?.heading || 0,
      hdop: 1.0,
      dist_m: 0,
      isLive: positionSource === 'LIVE',
    };
  }, [positionSource, hasValidLiveGps, liveGps, sensorState, currentSpeed, corridorPoints, scrubPct]);

  // 3. Compute Distance from Start (Jammu General Bus Stand)
  const distFromStartKm = useMemo(() => {
    if ((positionSource === 'SIMULATED' || !hasValidLiveGps) && currentPos.dist_m != null) {
      return (currentPos.dist_m / 1000).toFixed(1);
    }
    // Live mode with valid fix: find nearest corridor point chainage
    if (corridorPoints.length > 0) {
      let minDist = Infinity;
      let nearestDistM = 0;
      for (let i = 0; i < corridorPoints.length; i += 2) {
        const pt = corridorPoints[i];
        const d = haversineDist(currentPos.lat, currentPos.lon, pt.lat, pt.lon);
        if (d < minDist) {
          minDist = d;
          nearestDistM = pt.dist_m || 0;
        }
      }
      return (nearestDistM / 1000).toFixed(1);
    }
    return '0.0';
  }, [positionSource, hasValidLiveGps, currentPos, corridorPoints]);

  // 4. Compute Next Bus Stop ahead along corridor
  const nextStopInfo = useMemo(() => {
    const stops = placesData?.bus_stops || [];
    if (stops.length === 0) return null;

    if (positionSource === 'LIVE' && hasValidLiveGps) {
      let nearestStop = stops[0];
      let minDistance = Infinity;

      for (const stop of stops) {
        const d = haversineDist(currentPos.lat, currentPos.lon, stop.lat, stop.lon);
        if (d < minDistance) {
          minDistance = d;
          nearestStop = stop;
        }
      }

      const effSpeedMps = Math.max(2.0, (currentPos.speed || 30) / 3.6);
      const etaSec = Math.round(minDistance / effSpeedMps);

      return {
        stop: nearestStop,
        distanceM: Math.round(minDistance),
        etaSec,
      };
    }

    // In Simulated Mode OR Indoor Hardware Fallback: Calculate along corridor chainage
    const curChainageM = currentPos.dist_m || 0;

    // Find first upcoming stop with chainage >= curChainageM - 20
    const upcoming = stops.find((s) => s.corridor_chainage_m >= curChainageM - 20);
    const targetStop = upcoming || stops[stops.length - 1];
    const distAhead = Math.max(0, Math.round(targetStop.corridor_chainage_m - curChainageM));
    const effSpeedMps = Math.max(2.0, (currentPos.speed || 38) / 3.6);
    const etaSec = Math.round(distAhead / effSpeedMps);

    return {
      stop: targetStop,
      distanceM: distAhead,
      etaSec,
    };
  }, [placesData, currentPos, positionSource, hasValidLiveGps]);

  // 5. Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    // Center at Jammu General Bus Stand
    const initialLat = 32.7315;
    const initialLon = 74.8645;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLon],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'topleft' }).addTo(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    stopsGroupRef.current = L.layerGroup().addTo(map);

    mapRef.current = map;
    setMapReady(true);

    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // 6. Invalidate map size on fullscreen or container resize
  useEffect(() => {
    if (!mapRef.current) return;
    const timer1 = setTimeout(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    }, 50);
    const timer2 = setTimeout(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    }, 250);
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [fullscreen, height]);

  // 7. Draw Corridor Polyline when points arrive
  useEffect(() => {
    const pts = Array.isArray(corridorPoints) ? corridorPoints : [];
    if (!mapRef.current || pts.length === 0) return;

    if (polylineRef.current) {
      polylineRef.current.remove();
    }

    const latLngs = pts
      .filter((pt) => pt && typeof pt.lat === 'number' && typeof pt.lon === 'number' && !isNaN(pt.lat) && !isNaN(pt.lon))
      .map((pt) => [pt.lat, pt.lon]);

    if (latLngs.length === 0) return;

    polylineRef.current = L.polyline(latLngs, {
      color: '#0284C7',
      weight: 4,
      opacity: 0.85,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(mapRef.current);

    if (!hasCenteredInitiallyRef.current) {
      mapRef.current.setView([currentPos.lat, currentPos.lon], 13);
      hasCenteredInitiallyRef.current = true;
    }
  }, [corridorPoints, mapReady]);

  // 8. Draw Sequential Bus Stops (Stops 1 to 16) with Start Pin at Jammu and Terminal Pin at Srinagar
  useEffect(() => {
    const stops = Array.isArray(placesData?.bus_stops) ? placesData.bus_stops : [];
    if (!mapRef.current || !stopsGroupRef.current || stops.length === 0) return;

    stopsGroupRef.current.clearLayers();

    const nextStopId = nextStopInfo?.stop?.id;

    stops.forEach((stop, idx) => {
      if (!stop || typeof stop.lat !== 'number' || typeof stop.lon !== 'number' || isNaN(stop.lat) || isNaN(stop.lon)) return;
      const isNext = stop.id === nextStopId;
      const isStart = idx === 0;
      const isTerminal = idx === stops.length - 1;

      // Stop 1 gets distinct START pin; Stop 16 gets TERMINAL pin; others get numbered icon
      let icon;
      if (isStart) {
        icon = createStartPinIcon();
      } else if (isTerminal) {
        icon = createTerminalPinIcon();
      } else {
        icon = createNumberedStopIcon(idx + 1, stop, isNext);
      }
      const marker = L.marker([stop.lat, stop.lon], { icon, zIndexOffset: isNext ? 500 : isStart || isTerminal ? 300 : 200 });

      const kmText = stop.corridor_chainage_m != null ? (stop.corridor_chainage_m / 1000).toFixed(1) : '—';
      const stopAlt = stop.altitude_m != null ? Math.round(stop.altitude_m) : '—';
      marker.bindTooltip(
        `
        <div style="font-family:sans-serif;font-size:11px;padding:3px 6px;">
          <strong style="color:#0F172A;display:block;">#${idx + 1} ${stop.name || 'Stop'}</strong>
          <span style="color:#64748B;">${stop.type === 'bus_station' ? 'Bus Station / Terminal' : 'Stage Stop'}</span>
          <div style="color:#0284C7;font-size:10px;margin-top:2px;">
            Chainage: ${kmText} km · Alt: ${stopAlt} m
          </div>
        </div>
      `,
        { direction: 'top', offset: [0, -10] }
      );

      stopsGroupRef.current.addLayer(marker);
    });
  }, [placesData, nextStopInfo?.stop?.id, mapReady]);

  // 9. Update Bus Marker & Live GPS Trail
  useEffect(() => {
    if (!mapRef.current) return;

    const { lat, lon, speed, heading, hdop, isLive } = currentPos;
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return;

    // Bus Marker
    const icon = isLive
      ? createLiveGpsMarkerIcon(heading, hdop, isLiveWeak)
      : createSimulatedBusIcon(activeBusReg, speed, heading);

    if (busMarkerRef.current) {
      busMarkerRef.current.setLatLng([lat, lon]);
      busMarkerRef.current.setIcon(icon);
    } else {
      busMarkerRef.current = L.marker([lat, lon], {
        icon,
        zIndexOffset: 1000,
      }).addTo(mapRef.current);
    }

    // Live GPS Trail (only in LIVE mode)
    if (isLive && Array.isArray(gpsTrail) && gpsTrail.length > 0) {
      const validTrailPoints = gpsTrail
        .map(normalizeTrailPoint)
        .filter((pt) => pt !== null);

      if (validTrailPoints.length > 1) {
        if (trailPolylineRef.current) {
          trailPolylineRef.current.setLatLngs(validTrailPoints);
        } else {
          trailPolylineRef.current = L.polyline(validTrailPoints, {
            color: isLiveWeak ? '#D97706' : '#16A34A',
            weight: 3,
            opacity: 0.75,
            dashArray: '4, 4',
          }).addTo(mapRef.current);
        }
      } else if (trailPolylineRef.current) {
        trailPolylineRef.current.remove();
        trailPolylineRef.current = null;
      }
    } else if (trailPolylineRef.current) {
      trailPolylineRef.current.remove();
      trailPolylineRef.current = null;
    }

    // Smoothly follow position
    mapRef.current.panTo([lat, lon], { animate: true, duration: 0.5 });
  }, [currentPos, isLiveWeak, gpsTrail, activeBusReg, mapReady]);

  // Recenter map on position source toggle
  useEffect(() => {
    if (!mapRef.current) return;
    const { lat, lon } = currentPos;
    if (typeof lat === 'number' && typeof lon === 'number' && !isNaN(lat) && !isNaN(lon)) {
      mapRef.current.setView([lat, lon], positionSource === 'LIVE' ? 14 : 13, { animate: true });
    }
  }, [positionSource]);

  // Recenter button click
  const handleRecenter = () => {
    if (mapRef.current) {
      mapRef.current.setView([currentPos.lat, currentPos.lon], 14, { animate: true });
    }
  };

  // Scrubber handler for Simulated mode
  const handleScrubberChange = useCallback((e) => {
    const val = parseFloat(e.target.value);
    setScrubPct(val);

    if (corridorPoints.length > 0) {
      const idx = Math.min(
        corridorPoints.length - 1,
        Math.max(0, Math.round((val / 100) * (corridorPoints.length - 1)))
      );
      const pt = corridorPoints[idx];
      if (pt && typeof onScrubProgress === 'function') {
        onScrubProgress({
          pct: val,
          point: pt,
          lat: pt.lat,
          lon: pt.lon,
          heading: pt.direction === 'left' ? 330 : pt.direction === 'right' ? 30 : 0,
          speed: currentSpeed || 38,
          distM: pt.dist_m || 0,
        });
      }
    }
  }, [corridorPoints, onScrubProgress, currentSpeed]);

  // Jump to specific bus stop along corridor
  const handleJumpToStop = useCallback((stop) => {
    if (!stop || corridorPoints.length === 0) return;
    const totalDist = corridorPoints[corridorPoints.length - 1]?.dist_m || 319060.0;
    const targetPct = Math.min(100, Math.max(0, (stop.corridor_chainage_m / totalDist) * 100));
    setScrubPct(targetPct);

    // Find nearest point by chainage
    const pt = corridorPoints.find((p) => p.dist_m >= stop.corridor_chainage_m) || corridorPoints[0];
    if (pt && typeof onScrubProgress === 'function') {
      onScrubProgress({
        pct: targetPct,
        point: pt,
        lat: pt.lat,
        lon: pt.lon,
        heading: pt.direction === 'left' ? 330 : pt.direction === 'right' ? 30 : 0,
        speed: currentSpeed || 38,
        distM: pt.dist_m || 0,
      });
    }
  }, [corridorPoints, onScrubProgress, currentSpeed]);

  // Format ETA string
  const formatEta = (seconds) => {
    if (seconds == null || isNaN(seconds)) return '—';
    if (seconds < 45) return '< 1 min';
    if (seconds < 90) return '1 min';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins < 60) {
      return secs > 10 ? `${mins}m ${secs}s` : `${mins} min`;
    }
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  };

  const nextStop = nextStopInfo?.stop;
  const distM = nextStopInfo?.distanceM ?? null;
  const distDisplay =
    distM != null ? (distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${distM} m`) : '—';
  const etaDisplay = formatEta(nextStopInfo?.etaSec);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
      {/* Map Viewport Container */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: fullscreen ? 'calc(100vh - 350px)' : height,
          minHeight: '220px',
          backgroundColor: '#0F172A',
          borderRadius: 'var(--radius-sm)',
          overflow: 'hidden',
          border: '1px solid var(--cvs-border)',
          transition: 'height 0.2s ease',
        }}
      >
        <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

        {/* Recenter Button */}
        <button
          type="button"
          onClick={handleRecenter}
          className="btn"
          title="Recenter Map on Bus"
          style={{
            position: 'absolute',
            bottom: '10px',
            right: '10px',
            zIndex: 400,
            backgroundColor: '#FFFFFF',
            border: '1px solid var(--cvs-border)',
            borderRadius: '6px',
            padding: '5px 8px',
            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '0.68rem',
            fontWeight: 700,
            color: 'var(--cvs-text-primary)',
            cursor: 'pointer',
          }}
        >
          <Crosshair size={13} style={{ color: 'var(--cvs-primary)' }} />
          <span>Recenter</span>
        </button>

        {/* Active Mode Watermark Tag */}
        <div
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            zIndex: 400,
            pointerEvents: 'none',
          }}
        >
          {positionSource === 'LIVE' ? (
            hasValidLiveGps ? (
              <span
                className={`cvs-badge ${isLiveWeak ? 'cvs-badge-amber' : 'cvs-badge-green'}`}
                style={{ boxShadow: '0 2px 6px rgba(0,0,0,0.25)', fontSize: '0.68rem' }}
              >
                <span className="cvs-badge-dot" />
                {isLiveWeak ? 'GPS weak' : 'GPS: Live'}
              </span>
            ) : (
              <span
                className="cvs-badge"
                style={{
                  backgroundColor: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fde68a',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: '#f59e0b',
                    display: 'inline-block',
                  }}
                />
                Hardware Connected (Indoor) · Seeded Corridor Active
              </span>
            )
          ) : (
            <span
              className="cvs-badge"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.94)',
                color: 'var(--cvs-primary)',
                border: '1px solid var(--cvs-border)',
                boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                fontSize: '0.68rem',
                fontWeight: 700,
              }}
            >
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--cvs-primary)',
                  display: 'inline-block',
                }}
              />
              Position: Simulated (NH-44)
            </span>
          )}
        </div>
      </div>

      {/* Start Location & Next Stop Status Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px',
          padding: '8px 12px',
          backgroundColor: '#FFFFFF',
          borderRadius: 'var(--radius-sm)',
          border: '1px solid var(--cvs-border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}
      >
        {/* Origin / Start */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.62rem', fontWeight: 800, color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#059669' }} />
            <span>Origin / Start</span>
          </div>
          <strong style={{ fontSize: '0.78rem', color: 'var(--cvs-text-primary)', display: 'block', marginTop: '2px', lineHeight: 1.2 }}>
            Jammu General Bus Stand (Origin)
          </strong>
          <span className="font-id" style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
            {distFromStartKm} km from start
          </span>
        </div>

        {/* Next Stop */}
        <div style={{ borderLeft: '1px solid var(--cvs-border)', paddingLeft: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
            <span style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--cvs-text-muted)', textTransform: 'uppercase' }}>
              Next Stop
            </span>
            <span style={{ fontSize: '0.60rem', padding: '1px 5px', borderRadius: '4px', backgroundColor: '#EFF6FF', color: '#1D4ED8', fontWeight: 700 }}>
              {distDisplay} · {etaDisplay}
            </span>
          </div>
          <strong style={{ fontSize: '0.78rem', color: 'var(--cvs-text-primary)', display: 'block', marginTop: '2px', lineHeight: 1.2 }}>
            {nextStop ? nextStop.name : 'NH-44 Corridor Transit'}
          </strong>
          <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
            {nextStop ? (nextStop.type === 'bus_station' ? 'Terminal Station' : 'Stage Stop') : 'Corridor Transit'}
          </span>
        </div>
      </div>

      {/* Route Progress Scrubber (Simulated Mode OR Indoor Hardware Fallback) */}
      {(positionSource === 'SIMULATED' || !hasValidLiveGps) && (
        <div
          style={{
            padding: '8px 12px',
            backgroundColor: '#FFFFFF',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--cvs-border)',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.68rem', fontWeight: 700, color: 'var(--cvs-text-primary)' }}>
              <Sliders size={12} style={{ color: 'var(--cvs-primary)' }} />
              <span>Preview Route Progress {positionSource === 'LIVE' ? '(Indoor Fallback)' : ''}</span>
            </div>
            <span className="font-id" style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--cvs-text-secondary)' }}>
              {distFromStartKm} / {corridorPoints.length > 0 && corridorPoints[corridorPoints.length - 1]?.dist_m ? (corridorPoints[corridorPoints.length - 1].dist_m / 1000).toFixed(1) : '319.1'} km ({Math.round(scrubPct)}%)
            </span>
          </div>

          <input
            type="range"
            min="0"
            max="100"
            step="0.5"
            value={scrubPct}
            onChange={handleScrubberChange}
            style={{
              width: '100%',
              accentColor: 'var(--cvs-primary)',
              cursor: 'pointer',
              height: '4px',
            }}
          />

          {/* Quick Jump Bus Stop Chips */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflowX: 'auto', paddingTop: '2px' }}>
            {(Array.isArray(placesData?.bus_stops) ? placesData.bus_stops : []).map((stop, sIdx) => {
              if (!stop) return null;
              const isSelected = nextStop?.id === stop.id;
              const shortName = typeof stop.name === 'string' ? stop.name.split(' ')[0] : `Stop ${sIdx + 1}`;
              const kmDisplay = stop.corridor_chainage_m != null ? (stop.corridor_chainage_m / 1000).toFixed(1) : '0';
              return (
                <button
                  key={stop.id || `stop-${sIdx}`}
                  type="button"
                  onClick={() => handleJumpToStop(stop)}
                  className="btn"
                  style={{
                    fontSize: '0.60rem',
                    fontWeight: 700,
                    padding: '2px 5px',
                    borderRadius: '4px',
                    backgroundColor: isSelected ? '#EFF6FF' : '#F8FAFC',
                    color: isSelected ? '#1D4ED8' : '#475569',
                    border: `1px solid ${isSelected ? '#93C5FD' : '#E2E8F0'}`,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                  title={`Jump to ${stop.name || 'Stop'} (${kmDisplay} km)`}
                >
                  #{sIdx + 1} {shortName}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
