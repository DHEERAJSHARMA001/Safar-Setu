import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Radio,
  Navigation,
  Satellite,
  Gauge,
  Clock,
  Compass,
  AlertTriangle,
  MapPin,
} from 'lucide-react';

function createGpsMarkerIcon(isWeak) {
  const color = isWeak ? '#D97706' : '#16A34A';
  const pulseColor = isWeak ? 'rgba(217, 119, 6, 0.35)' : 'rgba(22, 163, 74, 0.35)';

  return L.divIcon({
    className: 'cvs-live-gps-marker',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:24px;height:24px;transform:translate(-50%, -50%);">
        <div style="position:absolute;width:24px;height:24px;border-radius:50%;background-color:${pulseColor};animation:pulse 1.8s infinite ease-in-out;"></div>
        <div style="position:absolute;width:12px;height:12px;border-radius:50%;background-color:${color};border:2px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export default function LiveGpsCard({ snapshot }) {
  const liveGps = snapshot?.liveGps || null;
  const gpsTrail = snapshot?.gpsTrail || [];
  const positionSource = snapshot?.positionSource || 'SIMULATED';

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const polylineRef = useRef(null);

  const [, setTick] = useState(0);

  // Periodic 1-second refresh for "updated N s ago" counter
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // Compute age in seconds
  let ageSeconds = null;
  if (liveGps?.received_at) {
    const epoch = new Date(liveGps.received_at).getTime();
    if (!isNaN(epoch)) {
      ageSeconds = Math.max(0, Math.round((Date.now() - epoch) / 1000));
    }
  }

  // Derive status: "GPS: Live" / "GPS weak" / "no data"
  let statusMode = 'NO_DATA';
  let statusLabel = 'no data';
  let badgeClass = 'cvs-badge';
  let badgeStyle = { backgroundColor: '#F1F5F9', color: '#64748B' };

  if (liveGps && liveGps.received_at) {
    const isWeak = (!liveGps.fix) || (ageSeconds != null && ageSeconds > 5);
    if (isWeak) {
      statusMode = 'WEAK';
      statusLabel = 'GPS weak';
      badgeClass = 'cvs-badge cvs-badge-amber';
      badgeStyle = {};
    } else {
      statusMode = 'LIVE';
      statusLabel = 'GPS: Live';
      badgeClass = 'cvs-badge cvs-badge-green';
      badgeStyle = {};
    }
  }

  // -------------------------------------------------------------------------
  // Leaflet Map Initialization & Updates
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialLat = liveGps?.lat ?? 32.726601;
    const initialLon = liveGps?.lon ?? 74.857025;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLon],
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    // Breadcrumb polyline trail of the last 100 points
    const polyline = L.polyline([], {
      color: '#0284c7',
      weight: 3.5,
      opacity: 0.85,
      dashArray: null,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    mapRef.current = map;
    polylineRef.current = polyline;

    return () => {
      try {
        map.remove();
      } catch (_) {}
      mapRef.current = null;
    };
  }, []);

  // Update marker and trail when liveGps or gpsTrail changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (liveGps && liveGps.lat != null && liveGps.lon != null) {
      const pos = [liveGps.lat, liveGps.lon];
      const isWeak = statusMode === 'WEAK';
      const icon = createGpsMarkerIcon(isWeak);

      if (!markerRef.current) {
        markerRef.current = L.marker(pos, { icon }).addTo(map);
      } else {
        markerRef.current.setLatLng(pos);
        markerRef.current.setIcon(icon);
      }

      // Keep map centered on live vehicle marker
      map.panTo(pos, { animate: true, duration: 0.5 });
    }

    if (polylineRef.current && Array.isArray(gpsTrail) && gpsTrail.length > 0) {
      polylineRef.current.setLatLngs(gpsTrail);
    }
  }, [liveGps, gpsTrail, statusMode]);

  return (
    <div className="cvs-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '32px',
            height: '32px',
            borderRadius: '6px',
            backgroundColor: 'var(--cvs-primary-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--cvs-primary)',
          }}>
            <Satellite size={18} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--cvs-text-primary)', margin: 0 }}>
                Live GPS
              </h3>
              <span className={badgeClass} style={{ fontSize: '0.64rem', padding: '1px 7px', ...badgeStyle }}>
                <span className="cvs-badge-dot" />
                {statusLabel}
              </span>
            </div>
            <span style={{ fontSize: '0.68rem', color: 'var(--cvs-text-muted)' }}>
              Source: ESP32 + NEO-6M (USB)
            </span>
          </div>
        </div>

        {/* Position source indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.70rem', color: 'var(--cvs-text-muted)' }}>
          <span>Active mode:</span>
          <strong style={{ color: positionSource === 'LIVE' ? 'var(--cvs-status-green)' : 'var(--cvs-status-amber)' }}>
            {positionSource === 'LIVE' ? 'Live GPS' : 'Simulated'}
          </strong>
        </div>
      </div>

      {/* Metrics Row (6 Tiles) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '8px' }}>
        {/* Latitude */}
        <div style={{ padding: '8px 10px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border-subtle)' }}>
          <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Latitude</span>
          <strong className="font-id" style={{ fontSize: '0.82rem', color: 'var(--cvs-text-primary)' }}>
            {liveGps?.lat != null ? `${liveGps.lat.toFixed(6)}°` : '—'}
          </strong>
        </div>

        {/* Longitude */}
        <div style={{ padding: '8px 10px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border-subtle)' }}>
          <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Longitude</span>
          <strong className="font-id" style={{ fontSize: '0.82rem', color: 'var(--cvs-text-primary)' }}>
            {liveGps?.lon != null ? `${liveGps.lon.toFixed(6)}°` : '—'}
          </strong>
        </div>

        {/* Speed */}
        <div style={{ padding: '8px 10px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border-subtle)' }}>
          <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Speed</span>
          <strong className="font-id" style={{ fontSize: '0.82rem', color: 'var(--cvs-text-primary)' }}>
            {liveGps?.speed_kmh != null ? `${Number(liveGps.speed_kmh).toFixed(1)} km/h` : '—'}
          </strong>
        </div>

        {/* Satellites */}
        <div style={{ padding: '8px 10px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border-subtle)' }}>
          <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Satellites</span>
          <strong className="font-id" style={{ fontSize: '0.82rem', color: 'var(--cvs-text-primary)' }}>
            {liveGps?.sats != null ? `${liveGps.sats} tracked` : '—'}
          </strong>
        </div>

        {/* HDOP */}
        <div style={{ padding: '8px 10px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border-subtle)' }}>
          <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>HDOP</span>
          <strong className="font-id" style={{ fontSize: '0.82rem', color: 'var(--cvs-text-primary)' }}>
            {liveGps?.hdop != null ? liveGps.hdop : '—'}
          </strong>
        </div>

        {/* Freshness */}
        <div style={{ padding: '8px 10px', borderRadius: '4px', backgroundColor: 'var(--cvs-bg)', border: '1px solid var(--cvs-border-subtle)' }}>
          <span style={{ fontSize: '0.62rem', color: 'var(--cvs-text-muted)', display: 'block' }}>Freshness</span>
          <strong style={{ fontSize: '0.74rem', color: ageSeconds != null && ageSeconds > 5 ? 'var(--cvs-status-amber)' : 'var(--cvs-text-secondary)' }}>
            {ageSeconds != null ? `updated ${ageSeconds} s ago` : 'no data'}
          </strong>
        </div>
      </div>

      {/* Leaflet Live Position & Trail Map */}
      <div style={{ position: 'relative', height: '240px', borderRadius: 'var(--radius-sm)', overflow: 'hidden', border: '1px solid var(--cvs-border)' }}>
        <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

        {/* Overlay Notice when awaiting hardware data */}
        {(!liveGps || !liveGps.lat) && (
          <div style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            textAlign: 'center',
            padding: '16px',
            zIndex: 1000,
            pointerEvents: 'none',
          }}>
            <Satellite size={22} style={{ marginBottom: '6px', opacity: 0.8 }} />
            <strong style={{ fontSize: '0.82rem' }}>Awaiting USB GPS Hardware Stream</strong>
            <span style={{ fontSize: '0.70rem', opacity: 0.9, marginTop: '2px', maxWidth: '320px' }}>
              Connect ESP32 + NEO-6M via USB and run:
              <br />
              <code style={{ backgroundColor: 'rgba(0,0,0,0.5)', padding: '2px 6px', borderRadius: '3px', marginTop: '4px', display: 'inline-block' }}>
                python tools/gps_bridge.py
              </code>
            </span>
          </div>
        )}
      </div>

      {/* Footer Info line */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--cvs-text-muted)', borderTop: '1px solid var(--cvs-border-subtle)', paddingTop: '8px' }}>
        <span>Hardware Bridge: <code style={{ fontSize: '0.68rem' }}>tools/gps_bridge.py</code></span>
        <span>Trail buffer: last 100 fixes</span>
      </div>
    </div>
  );
}
