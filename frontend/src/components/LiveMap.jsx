import React, { useEffect, useRef, useState, useCallback } from 'react';
import ReactDOM from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Navigation,
  Crosshair,
  WifiOff,
  AlertTriangle,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import useOnlineStatus from '../hooks/useOnlineStatus';

/**
 * Custom SVG DivIcons for Leaflet
 * Coloured by status: Active green (#2E7D5B), Idle grey (#64748B)
 * Highlighted with accent border & glow when focused
 */
function createVehicleIcon(vehicle, isPrimary = false) {
  const reg = vehicle.registration || vehicle.reg || 'JK02-1234';
  const speed = vehicle.speed != null ? Math.round(vehicle.speed) : 0;
  const status = (vehicle.status || 'ACTIVE').toUpperCase();
  const isActive = status === 'ACTIVE';

  // Active green (#2E7D5B), Idle grey (#64748B) per Requirement 4
  const bg = isActive
    ? (isPrimary ? '#1F4D3A' : '#2E7D5B')
    : (isPrimary ? '#475569' : '#64748B');
  const borderColor = isPrimary
    ? '#1F4D3A'
    : (isActive ? '#1B4D36' : '#334155');
  const badgeDot = isActive ? '#4ADE80' : '#CBD5E1';
  const statusLabel = isActive ? `${speed} km/h` : 'Idle';
  const halo = isPrimary
    ? '0 0 0 3px rgba(31, 77, 58, 0.45), 0 4px 12px rgba(0,0,0,0.35)'
    : '0 2px 6px rgba(0,0,0,0.25)';

  return L.divIcon({
    className: 'cvs-vehicle-marker-wrapper',
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%, -100%);pointer-events:auto;cursor:pointer;">
        <!-- Vehicle Badge -->
        <div style="background:${bg};border:2px solid ${borderColor};color:#ffffff;padding:4px 8px;border-radius:10px;font-size:11px;font-weight:700;font-family:ui-monospace, monospace;box-shadow:${halo};display:flex;align-items:center;gap:6px;white-space:nowrap;transition:all 0.2s ease;">
          <span style="width:7px;height:7px;border-radius:50%;background-color:${badgeDot};box-shadow:0 0 4px ${badgeDot};"></span>
          <span>${reg}</span>
          <span style="opacity:0.85;font-size:10px;font-weight:600;padding-left:3px;border-left:1px solid rgba(255,255,255,0.25);">${statusLabel}</span>
        </div>
        <!-- Direction Pointer / Arrow Anchor -->
        <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${borderColor};margin-top:-1px;"></div>
        <!-- Anchor Dot -->
        <div style="width:6px;height:6px;border-radius:50%;background:${borderColor};margin-top:1px;"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createStopIcon(stop, isCurrent = false) {
  const isApproaching = stop.status === 'Approaching' || isCurrent;
  const color = isApproaching ? '#D9962B' : '#2E7D5B';

  return L.divIcon({
    className: 'cvs-stop-marker-wrapper',
    html: `
      <div style="transform:translate(-50%, -50%);width:${isApproaching ? '16px' : '12px'};height:${isApproaching ? '16px' : '12px'};border-radius:50%;background:#ffffff;border:3px solid ${color};box-shadow:0 2px 6px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;">
        <div style="width:4px;height:4px;border-radius:50%;background:${color};"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/**
 * Normalizes coordinate object or array to [lat, lon]
 */
function toLatLng(coord) {
  if (!coord) return null;
  if (Array.isArray(coord) && coord.length >= 2) {
    const lat = Number(coord[0]);
    const lon = Number(coord[1]);
    if (!isNaN(lat) && !isNaN(lon)) return [lat, lon];
  }
  if (typeof coord === 'object' && coord.lat != null && coord.lon != null) {
    const lat = Number(coord.lat);
    const lon = Number(coord.lon);
    if (!isNaN(lat) && !isNaN(lon)) return [lat, lon];
  }
  return null;
}

export default function LiveMap({
  currentPosition,
  routeGeometry,
  isOnline: propIsOnline,
  vehicles = [],
  stops = [],
  height = '360px',
  zoom = 13,
  interactive = true,
  mode = 'single', // 'single' | 'fleet'
  selectedVehicleReg = 'JK02-1234',
  onVehicleClick,
  allowFullScreen = true,
  onFullScreenChange,
  className = '',
  style = {},
}) {
  // Use online status hook, allowing parent prop override
  const { isOnline: hookIsOnline } = useOnlineStatus();
  const isOnline = propIsOnline != null ? Boolean(propIsOnline) : hookIsOnline;

  const mapContainerRef = useRef(null);
  const rootContainerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const polylineRef = useRef(null);
  const markersGroupRef = useRef(null);
  const stopsGroupRef = useRef(null);
  const hasFittedBoundsRef = useRef(false);
  const prevSelectedRegRef = useRef(null);

  const [mapReady, setMapReady] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);

  // Toggle Full Screen / Minimize
  const toggleFullScreen = useCallback(() => {
    const el = rootContainerRef.current;
    if (!el) return;

    const isCurrentlyFs = Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      isFullScreen
    );

    if (!isCurrentlyFs) {
      if (el.requestFullscreen) {
        el.requestFullscreen().then(() => {
          setIsFullScreen(true);
          if (onFullScreenChange) onFullScreenChange(true);
        }).catch(() => {
          // Fallback to CSS fullscreen
          setIsFullScreen(true);
          if (onFullScreenChange) onFullScreenChange(true);
        });
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
        setIsFullScreen(true);
        if (onFullScreenChange) onFullScreenChange(true);
      } else {
        setIsFullScreen(true);
        if (onFullScreenChange) onFullScreenChange(true);
      }
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
      setIsFullScreen(false);
      if (onFullScreenChange) onFullScreenChange(false);
    }
  }, [isFullScreen, onFullScreenChange]);

  // Sync with browser native fullscreen events
  useEffect(() => {
    const handleFsChange = () => {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullScreen(isFs);
      if (onFullScreenChange) onFullScreenChange(isFs);
      setTimeout(() => {
        try {
          if (mapRef.current) mapRef.current.invalidateSize();
        } catch (_) {}
      }, 100);
      setTimeout(() => {
        try {
          if (mapRef.current) mapRef.current.invalidateSize();
        } catch (_) {}
      }, 300);
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, [onFullScreenChange]);

  // Escape key listener to exit full screen
  useEffect(() => {
    if (!isFullScreen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
        setIsFullScreen(false);
        if (onFullScreenChange) onFullScreenChange(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullScreen, onFullScreenChange]);

  // Lock background scroll when in full screen mode
  useEffect(() => {
    if (isFullScreen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isFullScreen]);

  // Invalidate Leaflet map layout dimensions when full screen toggles
  useEffect(() => {
    if (!mapRef.current) return;
    const t1 = setTimeout(() => {
      try {
        if (mapRef.current) mapRef.current.invalidateSize();
      } catch (_) {}
    }, 100);
    const t2 = setTimeout(() => {
      try {
        if (mapRef.current) mapRef.current.invalidateSize();
      } catch (_) {}
    }, 300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isFullScreen]);

  // Derive primary position
  const primaryCoord = toLatLng(currentPosition) || [33.08415, 75.32612];

  // -------------------------------------------------------------------------
  // 1. Initialize Map Instance
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapRef.current) return; // Prevent double initialization

    // Center and zoom: for fleet mode, show entire regional transit corridor (zoom 9)
    const initialCenter = mode === 'fleet' ? [33.30, 75.12] : primaryCoord;
    const initialZoom = mode === 'fleet' ? (zoom !== 13 ? zoom : 9) : zoom;

    // Create Leaflet Map centered on primary position
    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: interactive ? 'center' : false,
      doubleClickZoom: interactive,
      touchZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
      attributionControl: true,
    });

    // 2. Add Free OpenStreetMap Base Tile Layer (No API key required)
    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
    });

    tileLayer.on('tileerror', () => {
      // Flag tile error (e.g. offline and tile not yet cached in PWA)
      setTileError(true);
    });

    tileLayer.on('tileload', () => {
      setTileError(false);
    });

    tileLayer.addTo(map);
    tileLayerRef.current = tileLayer;

    // Feature Groups
    const stopsGroup = L.featureGroup().addTo(map);
    const markersGroup = L.featureGroup().addTo(map);

    stopsGroupRef.current = stopsGroup;
    markersGroupRef.current = markersGroup;
    mapRef.current = map;
    setMapReady(true);

    // Initial resize trigger
    const initialResizeTimer = setTimeout(() => {
      try {
        if (mapRef.current) {
          mapRef.current.invalidateSize();
        }
      } catch (_) {}
    }, 150);

    // ResizeObserver to handle layout / container resizing cleanly
    const ro = new ResizeObserver(() => {
      try {
        if (mapRef.current) {
          mapRef.current.invalidateSize();
        }
      } catch (_) {}
    });
    if (mapContainerRef.current) {
      ro.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(initialResizeTimer);
      ro.disconnect();
      if (mapRef.current) {
        try {
          mapRef.current.remove();
        } catch (_) {}
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, []);

  // -------------------------------------------------------------------------
  // 2. Render Route Polyline
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!mapRef.current || !mapReady) return;
    const map = mapRef.current;

    if (polylineRef.current) {
      map.removeLayer(polylineRef.current);
      polylineRef.current = null;
    }

    const rawCoords = Array.isArray(routeGeometry)
      ? routeGeometry
      : (routeGeometry?.coordinates || []);

    if (Array.isArray(rawCoords) && rawCoords.length >= 2) {
      const validPoints = rawCoords.map(toLatLng).filter(Boolean);

      if (validPoints.length >= 2) {
        // Outer glow/shadow line
        const outlinePoly = L.polyline(validPoints, {
          color: '#ffffff',
          weight: 6,
          opacity: 0.8,
          lineCap: 'round',
          lineJoin: 'round',
        });

        // Main polyline
        const mainPoly = L.polyline(validPoints, {
          color: '#2e7d44',
          weight: 4,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
        });

        const group = L.featureGroup([outlinePoly, mainPoly]).addTo(map);
        polylineRef.current = group;
      }
    }
  }, [routeGeometry, mapReady]);

  // -------------------------------------------------------------------------
  // 3. Render Route Stops
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!stopsGroupRef.current || !mapReady) return;
    const group = stopsGroupRef.current;
    group.clearLayers();

    if (Array.isArray(stops) && stops.length > 0) {
      stops.forEach((stop) => {
        const coord = toLatLng(stop);
        if (!coord) return;

        const icon = createStopIcon(stop);
        const marker = L.marker(coord, { icon });

        marker.bindPopup(`
          <div style="font-size:12px;padding:4px;min-width:140px;line-height:1.4;">
            <strong style="color:#1F4D3A;font-size:13px;">${stop.name || 'Transit Stop'}</strong><br/>
            <span style="color:#718096;">Status: </span><strong>${stop.status || 'Active'}</strong><br/>
            ${stop.time ? `<span style="color:#718096;">Time: </span><span>${stop.time}</span>` : ''}
          </div>
        `);

        group.addLayer(marker);
      });
    }
  }, [stops, mapReady]);

  // -------------------------------------------------------------------------
  // 4. Render Vehicle Markers (Single & Fleet Modes)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!markersGroupRef.current || !mapReady) return;
    const group = markersGroupRef.current;
    group.clearLayers();

    if (mode === 'fleet' && Array.isArray(vehicles) && vehicles.length > 0) {
      // Auto-fit bounds on initial fleet mount so all vehicle markers are visible
      if (!hasFittedBoundsRef.current && mapRef.current) {
        const validCoords = vehicles.map(toLatLng).filter(Boolean);
        if (validCoords.length > 1) {
          try {
            const bounds = L.latLngBounds(validCoords);
            mapRef.current.fitBounds(bounds, { padding: [40, 40] });
            hasFittedBoundsRef.current = true;
          } catch (_) {}
        }
      }

      // FLEET MODE: Multiple vehicle beacons
      vehicles.forEach((veh) => {
        const coord = toLatLng(veh);
        if (!coord) return;

        const isPrimary = veh.registration === selectedVehicleReg || veh.reg === selectedVehicleReg;
        const icon = createVehicleIcon(veh, isPrimary);
        const marker = L.marker(coord, { icon, zIndexOffset: isPrimary ? 1000 : 500 });

        marker.bindPopup(`
          <div style="font-size:12px;padding:6px;min-width:170px;line-height:1.4;font-family:sans-serif;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;border-bottom:1px solid #EDF2F7;padding-bottom:4px;">
              <strong style="color:#1F4D3A;font-size:13px;font-family:monospace;">${veh.registration || veh.reg}</strong>
              <span style="background:${veh.status === 'ACTIVE' ? '#EAF5F0' : '#F1F5F9'};color:${veh.status === 'ACTIVE' ? '#2E7D5B' : '#718096'};padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;">${veh.status === 'ACTIVE' ? 'Active' : 'Idle'}</span>
            </div>
            <div><strong>Driver:</strong> ${veh.driverName || '—'}</div>
            <div><strong>Speed:</strong> ${Math.round(veh.speed || 0)} km/h</div>
            <div><strong>Status:</strong> ${veh.status === 'ACTIVE' ? 'Active on Route' : 'Idle / Standby'}</div>
          </div>
        `);

        marker.on('click', () => {
          if (onVehicleClick) onVehicleClick(veh);
          if (mapRef.current) {
            mapRef.current.flyTo(coord, Math.max(mapRef.current.getZoom(), 13), { duration: 0.6 });
          }
        });

        group.addLayer(marker);
      });
    } else {
      // SINGLE MODE: Primary vehicle beacon
      const coord = toLatLng(currentPosition);
      if (coord) {
        const vehObj = typeof currentPosition === 'object' && !Array.isArray(currentPosition)
          ? { ...currentPosition, registration: selectedVehicleReg }
          : { lat: coord[0], lon: coord[1], registration: selectedVehicleReg };

        const icon = createVehicleIcon(vehObj, true);
        const marker = L.marker(coord, { icon, zIndexOffset: 1000 });

        marker.bindPopup(`
          <div style="font-size:12px;padding:4px;line-height:1.4;">
            <strong style="color:#1F4D3A;">Vehicle ${selectedVehicleReg}</strong><br/>
            <span>Speed: </span><strong>${Math.round(vehObj.speed || 0)} km/h</strong><br/>
            <span>Status: </span><span style="color:#2E7D5B;font-weight:bold;">Driving Safe</span>
          </div>
        `);

        group.addLayer(marker);
      }
    }
  }, [currentPosition, vehicles, mode, selectedVehicleReg, onVehicleClick, mapReady]);

  // Focus on selected bus when selectedVehicleReg changes (from table row or external selection)
  useEffect(() => {
    if (!mapRef.current || !mapReady) return;
    if (mode === 'fleet' && Array.isArray(vehicles) && vehicles.length > 0 && selectedVehicleReg) {
      // Only flyTo when user explicitly selects a different vehicle after initial render
      if (prevSelectedRegRef.current && prevSelectedRegRef.current !== selectedVehicleReg) {
        const target = vehicles.find((v) => (v.registration || v.reg) === selectedVehicleReg);
        if (target) {
          const coord = toLatLng(target);
          if (coord) {
            mapRef.current.flyTo(coord, 13, { duration: 0.8 });
          }
        }
      }
      prevSelectedRegRef.current = selectedVehicleReg;
    }
  }, [selectedVehicleReg, vehicles, mode, mapReady]);

  // -------------------------------------------------------------------------
  // 5. Centering & Pan Action
  // -------------------------------------------------------------------------
  const handleRecenter = useCallback(() => {
    if (!mapRef.current) return;
    const coord = toLatLng(currentPosition);
    if (coord) {
      mapRef.current.flyTo(coord, zoom, { duration: 0.8 });
    }
  }, [currentPosition, zoom]);

  return (
    <div
      ref={rootContainerRef}
      style={{
        position: isFullScreen ? 'fixed' : 'relative',
        inset: isFullScreen ? 0 : 'auto',
        top: isFullScreen ? 0 : 'auto',
        left: isFullScreen ? 0 : 'auto',
        width: isFullScreen ? '100vw' : '100%',
        height: isFullScreen ? '100dvh' : height,
        zIndex: isFullScreen ? 999999 : 1,
        borderRadius: isFullScreen ? '0px' : '14px',
        overflow: 'hidden',
        border: isFullScreen ? 'none' : '1px solid var(--cvs-border)',
        boxShadow: isFullScreen ? '0 25px 60px rgba(0,0,0,0.45)' : 'var(--cvs-shadow-sm)',
        backgroundColor: '#e6ede3',
        ...(!isFullScreen ? style : {}),
      }}
      className={`cvs-map-wrapper ${isFullScreen ? 'cvs-map-fixed-fullscreen' : ''} ${className}`}
    >
      {/* Leaflet Map DOM Mount Target */}
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          zIndex: 1,
        }}
      />

      {/* Fullscreen Floating Top Glassmorphism HUD Bar */}
      {isFullScreen && (
        <div
          style={{
            position: 'absolute',
            top: '16px',
            left: '16px',
            right: '16px',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '12px 18px',
            borderRadius: '16px',
            backgroundColor: 'rgba(255, 255, 255, 0.88)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            border: '1px solid rgba(255, 255, 255, 0.85)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.15)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                backgroundColor: 'var(--cvs-sidebar-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
              }}
            >
              <Navigation size={18} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--cvs-text-primary)', margin: 0, lineHeight: 1.2 }}>
                  {mode === 'fleet' ? 'Fleet Operations Live Map' : `Route Navigation — ${selectedVehicleReg}`}
                </h3>
                <span
                  style={{
                    fontSize: '0.64rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '100px',
                    backgroundColor: isOnline ? '#eaf3ec' : '#fee2e2',
                    color: isOnline ? '#2e7d44' : '#c0392b',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: isOnline ? '#2e7d44' : '#c0392b' }} />
                  {isOnline ? 'OSRM Live Snapped' : 'Offline Route Cache'}
                </span>
              </div>
              <p style={{ fontSize: '0.70rem', color: 'var(--cvs-text-secondary)', margin: '2px 0 0' }}>
                Full Screen View • Click Minimize or press Esc to return
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleRecenter}
              title="Recenter Map"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '10px',
                backgroundColor: 'rgba(255, 255, 255, 0.9)',
                border: '1px solid var(--cvs-border)',
                color: 'var(--cvs-text-primary)',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Crosshair size={15} style={{ color: 'var(--cvs-accent-terracotta)' }} />
              <span>Recenter</span>
            </button>

            <button
              type="button"
              onClick={toggleFullScreen}
              title="Minimize Screen (Esc)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                borderRadius: '10px',
                backgroundColor: 'var(--cvs-accent-terracotta)',
                border: 'none',
                color: '#ffffff',
                fontSize: '0.80rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(192, 86, 52, 0.35)',
                transition: 'all 0.15s ease',
              }}
            >
              <Minimize2 size={16} />
              <span>Minimize Screen</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Offline Notification Banner */}
      {!isOnline && (
        <div
          style={{
            position: 'absolute',
            top: isFullScreen ? '80px' : '12px',
            left: '12px',
            right: '12px',
            zIndex: 1000,
            backgroundColor: 'rgba(28, 46, 34, 0.94)',
            backdropFilter: 'blur(4px)',
            color: '#ffffff',
            padding: '7px 12px',
            borderRadius: '10px',
            fontSize: '0.74rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
            border: '1px solid rgba(255,255,255,0.15)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <WifiOff size={15} style={{ color: '#fbbf24', flexShrink: 0 }} />
            <span>Offline Mode — Showing cached route & last known position</span>
          </div>
          <span
            style={{
              fontSize: '0.62rem',
              backgroundColor: '#d97706',
              padding: '2px 6px',
              borderRadius: '4px',
              color: '#ffffff',
              textTransform: 'uppercase',
            }}
          >
            Offline
          </span>
        </div>
      )}

      {/* Tile Cache Notice (If offline and user pans into unvisited area) */}
      {!isOnline && tileError && (
        <div
          style={{
            position: 'absolute',
            bottom: '12px',
            left: '12px',
            zIndex: 1000,
            backgroundColor: 'rgba(254, 243, 199, 0.95)',
            color: '#92400e',
            padding: '4px 10px',
            borderRadius: '8px',
            fontSize: '0.67rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
            border: '1px solid #fde68a',
          }}
        >
          <AlertTriangle size={13} style={{ color: '#d97706' }} />
          <span>Map tiles cached for visited areas. Navigation telemetry remains active.</span>
        </div>
      )}

      {/* Floating Action Buttons: Full Screen / Minimize & Recenter */}
      {interactive && (
        <div
          style={{
            position: 'absolute',
            bottom: '16px',
            right: '16px',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          {/* Full Screen / Minimize Screen Button */}
          {allowFullScreen && (
            <button
              type="button"
              onClick={toggleFullScreen}
              title={isFullScreen ? 'Minimize Screen (Esc)' : 'Full Screen Map View'}
              aria-label={isFullScreen ? 'Minimize screen' : 'Full screen map view'}
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: isFullScreen ? 'var(--cvs-accent-terracotta)' : 'rgba(255, 255, 255, 0.88)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                border: isFullScreen ? '1px solid var(--cvs-accent-terracotta)' : '1px solid rgba(255, 255, 255, 0.85)',
                boxShadow: '0 4px 14px rgba(0,0,0,0.18), inset 0 1px 1px rgba(255,255,255,0.95)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isFullScreen ? '#ffffff' : 'var(--cvs-accent-terracotta)',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
              }}
            >
              {isFullScreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          )}

          {/* Recenter Button */}
          <button
            type="button"
            onClick={handleRecenter}
            title="Recenter on vehicle"
            aria-label="Recenter on vehicle"
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              border: '1px solid rgba(255, 255, 255, 0.85)',
              boxShadow: '0 4px 14px rgba(0,0,0,0.18), inset 0 1px 1px rgba(255,255,255,0.95)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--cvs-accent-terracotta)',
              cursor: 'pointer',
              transition: 'all 0.18s ease',
            }}
          >
            <Crosshair size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
