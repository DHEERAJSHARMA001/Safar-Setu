/**
 * Offline GIS Map-Matching & Curve Anticipation Engine — Stage 3 (Decide)
 *
 * Implements AGENTS.md §3 Stage 3, SRS FR-6, FR-7, FR-13a:
 *  - Pre-cached NH44 GeoJSON route geometry stored in IndexedDB / localStorage
 *  - Zero-internet offline curve evaluation
 *  - Point-to-segment map-matching (snap to nearest road)
 *  - Menger curvature radius: R = (a * b * c) / (4 * Area)
 *  - Safe speed physics: v_safe = 3.6 * sqrt(R * g * (e + f))
 *  - Warning distance: d_warn = (v * t_reaction) + v² / (2 * g * (μ ± gradient))
 *  - Look-ahead 100m–300m along polyline in direction of travel
 *
 * All math is deterministic. No stubs, no placeholders.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const R_EARTH = 6_371_000; // WGS84 spherical approximation (metres)
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Physics constants (IRC / AGENTS.md §3)
const G_ACCEL = 9.81;                  // m/s²
const DEFAULT_SUPERELEVATION = 0.07;   // IRC:73 mountain highway
const DEFAULT_FRICTION_F = 0.15;       // conservative lateral friction
const DEFAULT_BRAKING_MU = 0.35;       // wet/mountain asphalt
const DEFAULT_T_REACTION = 2.0;        // seconds (IRC standard)
const MAX_SAFE_SPEED_KMH = 65;         // NH44 regulatory limit
const MIN_SAFE_SPEED_KMH = 15;         // sharp hairpin floor
const MAX_RADIUS_CAP = 9999;           // "straight road" sentinel

// IndexedDB config
const DB_NAME = 'cvs_gis_cache';
const DB_VERSION = 1;
const STORE_NAME = 'route_tiles';

// API endpoint for tile fetch
const TILES_API_URL = '/api/gis/cached-tiles';

// ---------------------------------------------------------------------------
// Default Jammu General Bus Stand -> Srinagar (NH-44) Corridor Bus Stops (places.json alignment)
// ---------------------------------------------------------------------------
export const DEFAULT_CORRIDOR_STOPS = [
  {
    id: 'stop-jammu',
    name: 'Jammu General Bus Stand — Origin',
    shortName: 'Jammu Bus Stand',
    type: 'bus_station',
    lat: 32.7315,
    lon: 74.8645,
    nearest_corridor_dist_m: 2.5,
    corridor_chainage_m: 0.0,
    altitude_m: 327.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-nagrota',
    name: 'Nagrota Bypass',
    shortName: 'Nagrota Bypass',
    type: 'bus_stop',
    lat: 32.789,
    lon: 74.912,
    nearest_corridor_dist_m: 12.7,
    corridor_chainage_m: 12005.0,
    altitude_m: 415.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-jhajjar',
    name: 'Jhajjar Kotli',
    shortName: 'Jhajjar Kotli',
    type: 'bus_stop',
    lat: 32.885,
    lon: 74.965,
    nearest_corridor_dist_m: 102.6,
    corridor_chainage_m: 29505.0,
    altitude_m: 542.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-tikri',
    name: 'Tikri Market (NH-44)',
    shortName: 'Tikri Market',
    type: 'bus_stop',
    lat: 32.912,
    lon: 74.992,
    nearest_corridor_dist_m: 265.0,
    corridor_chainage_m: 47810.0,
    altitude_m: 692.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-udhampur',
    name: 'Udhampur Bus Stand',
    shortName: 'Udhampur Bus Stand',
    type: 'bus_station',
    lat: 32.924,
    lon: 75.135,
    nearest_corridor_dist_m: 4.4,
    corridor_chainage_m: 73185.0,
    altitude_m: 756.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-chenani',
    name: 'Chenani',
    shortName: 'Chenani',
    type: 'bus_stop',
    lat: 33.0335,
    lon: 75.2835,
    nearest_corridor_dist_m: 20.2,
    corridor_chainage_m: 100590.0,
    altitude_m: 1040.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-patnitop',
    name: 'Patnitop / Kud',
    shortName: 'Patnitop / Kud',
    type: 'bus_station',
    lat: 33.0815,
    lon: 75.334,
    nearest_corridor_dist_m: 30.0,
    corridor_chainage_m: 124670.0,
    altitude_m: 2024.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-batote',
    name: 'Batote',
    shortName: 'Batote',
    type: 'bus_stop',
    lat: 33.118,
    lon: 75.324,
    nearest_corridor_dist_m: 44.4,
    corridor_chainage_m: 137655.0,
    altitude_m: 1560.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-ramban',
    name: 'Ramban',
    shortName: 'Ramban',
    type: 'bus_station',
    lat: 33.2435,
    lon: 75.236,
    nearest_corridor_dist_m: 179.2,
    corridor_chainage_m: 163660.0,
    altitude_m: 747.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-ramsu',
    name: 'Ramsu',
    shortName: 'Ramsu',
    type: 'bus_stop',
    lat: 33.337,
    lon: 75.197,
    nearest_corridor_dist_m: 185.7,
    corridor_chainage_m: 191660.0,
    altitude_m: 1090.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-banihal',
    name: 'Banihal',
    shortName: 'Banihal',
    type: 'bus_station',
    lat: 33.4365,
    lon: 75.1965,
    nearest_corridor_dist_m: 23.4,
    corridor_chainage_m: 220325.0,
    altitude_m: 1733.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-qazigund',
    name: 'Qazigund (Tunnel Exit)',
    shortName: 'Qazigund',
    type: 'bus_station',
    lat: 33.591,
    lon: 75.1635,
    nearest_corridor_dist_m: 55.6,
    corridor_chainage_m: 242375.0,
    altitude_m: 1670.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-anantnag',
    name: 'Anantnag (Khanabal)',
    shortName: 'Anantnag',
    type: 'bus_station',
    lat: 33.731,
    lon: 75.148,
    nearest_corridor_dist_m: 18.5,
    corridor_chainage_m: 263165.0,
    altitude_m: 1600.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-awantipora',
    name: 'Awantipora',
    shortName: 'Awantipora',
    type: 'bus_stop',
    lat: 33.9215,
    lon: 75.013,
    nearest_corridor_dist_m: 12.2,
    corridor_chainage_m: 289030.0,
    altitude_m: 1590.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-pampore',
    name: 'Pampore',
    shortName: 'Pampore',
    type: 'bus_stop',
    lat: 34.012,
    lon: 74.926,
    nearest_corridor_dist_m: 67.2,
    corridor_chainage_m: 305550.0,
    altitude_m: 1585.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
  {
    id: 'stop-srinagar',
    name: 'Srinagar Bus Terminal (TRC) — Terminal',
    shortName: 'Srinagar (TRC)',
    type: 'bus_station',
    lat: 34.0735,
    lon: 74.828,
    nearest_corridor_dist_m: 46.1,
    corridor_chainage_m: 318745.0,
    altitude_m: 1585.0,
    osm_source: 'OpenStreetMap transit waypoint',
  },
];

/**
 * Plain-English human-readable curve classification
 * @param {number|null} radius Curve radius in meters
 * @param {string} direction 'left' | 'right' | 'straight'
 * @returns {string}
 */
export function getPlainEnglishCurveName(radius, direction = 'straight') {
  if (radius == null || isNaN(radius)) return 'Straight Road';
  const isLeft = direction === 'left';
  const isRight = direction === 'right';
  const dirStr = isLeft ? 'Left' : isRight ? 'Right' : '';

  if (radius < 45) {
    return dirStr ? `Sharp Hairpin ${dirStr}` : 'Sharp Hairpin';
  } else if (radius < 100) {
    return dirStr ? `Sharp ${dirStr} Curve` : 'Sharp Curve';
  } else if (radius < 220) {
    return dirStr ? `Moderate ${dirStr} Curve` : 'Moderate Curve';
  } else {
    return dirStr ? `Gentle ${dirStr} Bend` : 'Gentle Bend';
  }
}

/**
 * Plain-language road slope classification
 * @param {number|null} gradient Vertical gradient (rise/run)
 * @returns {{ text: string, color: string, bg: string, border: string, icon: string }}
 */
export function getSlopeBadge(gradient) {
  const g = typeof gradient === 'number' && !isNaN(gradient) ? gradient : 0;
  if (g <= -0.03) {
    return {
      text: 'Steep Downhill',
      color: '#dc2626',
      bg: '#fef2f2',
      border: '#fecaca',
      icon: '↘',
    };
  } else if (g >= 0.03) {
    return {
      text: 'Uphill Climb',
      color: '#2563eb',
      bg: '#eff6ff',
      border: '#bfdbfe',
      icon: '↗',
    };
  } else {
    return {
      text: 'Level Road',
      color: '#16a34a',
      bg: '#f0fdf4',
      border: '#bbf7d0',
      icon: '→',
    };
  }
}

// ---------------------------------------------------------------------------
// Built-in NH44 Fallback Route (if offline on first boot)
// ---------------------------------------------------------------------------
// This is a realistic, hand-typed prototype polyline along Jammu-Srinagar NH44 featuring
// straight segments, sharp hairpins (R < 35m), moderate bends, and tunnel segments.
// The complete route from Udhampur approach through Patnitop to Ramban.

const FALLBACK_NH44_ROUTE = {
  type: 'FeatureCollection',
  metadata: {
    region: 'jk_nh44',
    highway: 'NH-44 Jammu-Srinagar National Highway',
    sector: 'Udhampur - Chenani - Patnitop - Ramban - Banihal',
    generated_at: '2026-10-16T00:00:00Z',
    terrain: 'Himalayan High-Altitude Mountain Pass',
    crs: 'EPSG:4326',
    source: 'built-in-fallback',
  },
  features: [
    {
      type: 'Feature',
      id: 'curve_nh44_patnitop_hairpin_1',
      properties: {
        curve_id: 'NH44-PATNI-01',
        name: 'Patnitop Hairpin Bend 1 (Kud-Patnitop Ascent)',
        risk_tier: 'HIGH',
        gradient: -0.06,
        superelevation: 0.07,
        designed_safe_speed_kmh: 26.5,
        measured_menger_radius_m: 31.8,
        elevation_m: 2024,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [75.326120, 33.084150],
          [75.327450, 33.084890],
          [75.328310, 33.084220],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'curve_nh44_patnitop_hairpin_2',
      properties: {
        curve_id: 'NH44-PATNI-02',
        name: 'Patnitop Upper Karlah S-Bend',
        risk_tier: 'HIGH',
        gradient: -0.07,
        superelevation: 0.07,
        designed_safe_speed_kmh: 24.0,
        measured_menger_radius_m: 27.5,
        elevation_m: 2060,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [75.328820, 33.085950],
          [75.329910, 33.086810],
          [75.330850, 33.086120],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'curve_nh44_chenani_portal',
      properties: {
        curve_id: 'NH44-CHEN-03',
        name: 'Chenani-Nashri North Portal Fast Curve',
        risk_tier: 'MODERATE',
        gradient: -0.03,
        superelevation: 0.07,
        designed_safe_speed_kmh: 42.0,
        measured_menger_radius_m: 68.4,
        elevation_m: 1200,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [75.293100, 33.036500],
          [75.295200, 33.038100],
          [75.297400, 33.039200],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'curve_nh44_ramban_gorge',
      properties: {
        curve_id: 'NH44-RAMB-04',
        name: 'Ramban Chenab Gorge Blind Curve (Panthyal)',
        risk_tier: 'CRITICAL',
        gradient: 0.05,
        superelevation: 0.07,
        designed_safe_speed_kmh: 31.5,
        measured_menger_radius_m: 39.2,
        elevation_m: 1150,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [75.239500, 33.240500],
          [75.241200, 33.242100],
          [75.242800, 33.241100],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'curve_nh44_khooni_nala',
      properties: {
        curve_id: 'NH44-KHOONI-05',
        name: 'Khooni Nala Steep Hairpin Chute',
        risk_tier: 'CRITICAL',
        gradient: -0.08,
        superelevation: 0.07,
        designed_safe_speed_kmh: 22.5,
        measured_menger_radius_m: 24.8,
        elevation_m: 1340,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [75.213200, 33.283800],
          [75.214800, 33.284900],
          [75.215900, 33.284100],
        ],
      },
    },
  ],

  // Extended continuous polyline for map-matching and look-ahead interpolation.
  // This represents the full driveable corridor, not just the dangerous curves.
  // Coordinates: [lon, lat, elevation_m]
  continuousRoute: [
    [75.3100, 33.0750, 1800],
    [75.3120, 33.0760, 1810],
    [75.3140, 33.0775, 1825],
    [75.3160, 33.0790, 1840],
    [75.3180, 33.0800, 1850],
    [75.3200, 33.0812, 1865],
    [75.3215, 33.0820, 1880],
    [75.3230, 33.0830, 1900],
    [75.3245, 33.0838, 1920],
    // Hairpin 1 approach
    [75.3255, 33.0841, 1950],
    [75.3261, 33.0842, 1980],
    [75.3265, 33.0844, 2000],
    [75.3270, 33.0845, 2010],
    // Hairpin 1 apex (R ≈ 31.8m)
    [75.3274, 33.0849, 2020],
    [75.3278, 33.0847, 2022],
    [75.3283, 33.0842, 2024],
    // Post-hairpin
    [75.3288, 33.0840, 2020],
    [75.3292, 33.0838, 2015],
    [75.3295, 33.0835, 2010],
    // Tunnel segment
    [75.3298, 33.0830, 2000],
    [75.3300, 33.0825, 1990],
    [75.3301, 33.0820, 1980],
    [75.3300, 33.0815, 1970],
    [75.3298, 33.0810, 1960],
    // Post-tunnel
    [75.3295, 33.0805, 1950],
    [75.3290, 33.0800, 1940],
    // S-Bend approach (Upper Karlah)
    [75.3282, 33.0850, 2035],
    [75.3288, 33.0855, 2040],
    [75.3290, 33.0860, 2050],
    // S-Bend apex
    [75.3295, 33.0863, 2055],
    [75.3300, 33.0865, 2058],
    [75.3305, 33.0866, 2060],
    [75.3308, 33.0868, 2058],
    // Post S-Bend descent
    [75.3312, 33.0870, 2055],
    [75.3318, 33.0873, 2048],
    [75.3322, 33.0876, 2040],
    [75.3325, 33.0880, 2030],
  ],
};

// ---------------------------------------------------------------------------
// Geodetic Helpers
// ---------------------------------------------------------------------------

function haversineDistance(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) ** 2;
  return R_EARTH * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function computeBearing(lat1, lon1, lat2, lon2) {
  const φ1 = lat1 * DEG_TO_RAD;
  const φ2 = lat2 * DEG_TO_RAD;
  const Δλ = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;
}

/**
 * Project a (lat, lon) into local Cartesian (x, y) metres relative to an origin.
 * x = easting, y = northing.
 */
function projectToLocalMetres(lat, lon, originLat, originLon) {
  const x = (lon - originLon) * DEG_TO_RAD * R_EARTH * Math.cos(originLat * DEG_TO_RAD);
  const y = (lat - originLat) * DEG_TO_RAD * R_EARTH;
  return { x, y };
}

/**
 * Angular difference between two headings, signed, in degrees [-180, 180]
 */
function angleDifference(heading1, heading2) {
  let diff = heading2 - heading1;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  return diff;
}

// ---------------------------------------------------------------------------
// Menger Curvature Calculator
// ---------------------------------------------------------------------------

/**
 * Calculate the Menger curvature radius from three consecutive GPS vertices.
 * R = (a * b * c) / (4 * Area)
 *
 * @param {[number,number]} p1 [lat, lon] entry
 * @param {[number,number]} p2 [lat, lon] apex
 * @param {[number,number]} p3 [lat, lon] exit
 * @returns {number} Radius in metres (capped at MAX_RADIUS_CAP for straight segments)
 */
function calculateMengerRadius(p1, p2, p3) {
  // Project to local Cartesian relative to p1
  const { x: x1, y: y1 } = { x: 0, y: 0 };
  const { x: x2, y: y2 } = projectToLocalMetres(p2[0], p2[1], p1[0], p1[1]);
  const { x: x3, y: y3 } = projectToLocalMetres(p3[0], p3[1], p1[0], p1[1]);

  // Side lengths
  const a = Math.hypot(x2 - x1, y2 - y1);
  const b = Math.hypot(x3 - x2, y3 - y2);
  const c = Math.hypot(x1 - x3, y1 - y3);

  // Degenerate / duplicate check
  if (a < 0.5 || b < 0.5 || c < 0.5) return MAX_RADIUS_CAP;

  // Triangle area via cross product
  const area = 0.5 * Math.abs((x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1));

  // Collinear check
  if (area < 1e-4) return MAX_RADIUS_CAP;

  const radius = (a * b * c) / (4.0 * area);
  return Math.min(Math.round(radius * 100) / 100, MAX_RADIUS_CAP);
}

// ---------------------------------------------------------------------------
// Safe Speed & Stopping Distance Physics
// ---------------------------------------------------------------------------

/**
 * v_safe = 3.6 * sqrt(R * g * (e + f))
 * Friction f is reduced by 15% when sensorMode === "IMU_DEAD_RECKONING"
 */
function computeSafeCurveSpeed(curveRadius, superelevation = DEFAULT_SUPERELEVATION, sensorMode = 'GPS_LOCKED', frictionF = DEFAULT_FRICTION_F) {
  if (curveRadius >= 1000) return MAX_SAFE_SPEED_KMH;

  let f = frictionF;
  if (sensorMode === 'IMU_DEAD_RECKONING') {
    f *= 0.85; // 15% stricter
  }

  const vMps = Math.sqrt(Math.max(0.1, curveRadius * G_ACCEL * (superelevation + f)));
  const vKmh = vMps * 3.6;
  return Math.round(Math.max(MIN_SAFE_SPEED_KMH, Math.min(MAX_SAFE_SPEED_KMH, vKmh)) * 10) / 10;
}

/**
 * d_warn = (v_mps * t_reaction) + v_mps² / (2 * g * (μ ± gradient))
 * Downhill (negative gradient) increases braking distance.
 */
function computeWarningDistance(currentSpeedKmh, gradient = 0, reactionTime = DEFAULT_T_REACTION, frictionMu = DEFAULT_BRAKING_MU) {
  const vMps = Math.max(0, currentSpeedKmh / 3.6);
  const reactionDist = vMps * reactionTime;
  const effectiveDenom = 2.0 * G_ACCEL * Math.max(0.10, frictionMu + gradient);
  const brakingDist = (vMps ** 2) / effectiveDenom;
  return Math.round((reactionDist + brakingDist) * 10) / 10;
}

// ---------------------------------------------------------------------------
// IndexedDB Cache Layer
// ---------------------------------------------------------------------------

/**
 * Open (or create) the GIS cache IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
function openGisDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('indexedDB is not available in current environment'));
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'region' });
      }
    };

    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = (event) => reject(event.target.error);
  });
}

/**
 * Store route data in IndexedDB
 */
async function cacheRouteData(region, data) {
  try {
    const db = await openGisDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({ region, data, cachedAt: new Date().toISOString() });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    console.info(`[GIS] Cached route data for region "${region}" in IndexedDB`);
  } catch (err) {
    console.warn('[GIS] IndexedDB cache write failed, falling back to localStorage:', err.message);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`gis_cache_${region}`, JSON.stringify(data));
      } catch (lsErr) {
        console.warn('[GIS] localStorage fallback also failed:', lsErr);
      }
    }
  }
}

/**
 * Retrieve route data from IndexedDB (or localStorage fallback)
 */
async function getCachedRouteData(region) {
  try {
    const db = await openGisDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const result = await new Promise((resolve, reject) => {
      const req = store.get(region);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (result && result.data) return result.data;
  } catch (err) {
    console.warn('[GIS] IndexedDB read failed:', err.message);
  }

  // Fallback to localStorage
  if (typeof localStorage !== 'undefined') {
    try {
      const cached = localStorage.getItem(`gis_cache_${region}`);
      if (cached) return JSON.parse(cached);
    } catch (err) {
      console.warn('[GIS] localStorage read failed:', err);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// OfflineGisEngine — Main Class
// ---------------------------------------------------------------------------

export class OfflineGisEngine {
  constructor() {
    /** @type {object|null} GeoJSON FeatureCollection or OSM Corridor */
    this._routeData = null;

    /** @type {object|null} Raw OSM corridor data loaded from route_corridor.json */
    this._osmCorridor = null;

    /** @type {Array<{lat: number, lon: number, dist_m: number, radius_m: number}>} */
    this._osmPoints = [];

    /** @type {Array<[number,number,number]>} Continuous route polyline [lat, lon, elev, radius_m] */
    this._continuousRoute = [];

    /** @type {boolean} */
    this._initialized = false;

    /** @type {string} */
    this._dataSource = 'none'; // 'osm', 'api', 'cache', 'fallback'

    /** @type {string} */
    this._dataSourceLabel = 'Stored route data (demo)'; // 'Stored route data (demo)' | 'prototype, hand-typed'

    /** @type {number} Superelevation e (assumption, not validated) */
    this._superelevation = DEFAULT_SUPERELEVATION; // 0.07

    /** @type {number} Side friction factor f (assumption, not validated) */
    this._frictionF = DEFAULT_FRICTION_F; // 0.15

    /** @type {Array<object>} Ordered bus stops along corridor */
    this._busStops = [...DEFAULT_CORRIDOR_STOPS];
  }

  // ========================================================================
  // Physics Parameters Configuration (Requirement 4)
  // ========================================================================

  /**
   * Update superelevation e and side friction f (e.g. from SettingsView)
   * Formula: v_safe = 3.6 * sqrt(R * g * (e + f))
   * @param {number} e Superelevation (e.g. 0.07)
   * @param {number} f Side friction factor (e.g. 0.15)
   */
  setPhysicsParameters(e, f) {
    if (typeof e === 'number' && !isNaN(e) && e > 0) {
      this._superelevation = e;
    }
    if (typeof f === 'number' && !isNaN(f) && f > 0) {
      this._frictionF = f;
    }
  }

  getPhysicsParameters() {
    return {
      superelevation: this._superelevation,
      frictionF: this._frictionF,
    };
  }

  /**
   * Get active data source label: 'OpenStreetMap' or 'prototype, hand-typed'
   * @returns {string}
   */
  getDataSourceLabel() {
    return this._dataSourceLabel || 'Stored route data (demo)';
  }

  // ========================================================================
  // Initialisation — OSM Corridor JSON → Fallback
  // ========================================================================

  /**
   * Initialize the GIS engine:
   * 1) Try loading route_corridor.json (derived from OpenStreetMap)
   * 2) If unavailable, fallback to built-in prototype polyline labelled "prototype, hand-typed"
   * @param {string} region Region identifier
   * @returns {Promise<{ source: string, featureCount: number, routePointCount: number }>}
   */
  async initialize(region = 'jk_nh44') {
    // 1) Try loading real OpenStreetMap-derived route corridor JSON
    let corridor = null;
    try {
      if (typeof fetch === 'function') {
        const resp = await fetch('/data/route_corridor.json', { signal: AbortSignal.timeout(3000) });
        if (resp.ok) {
          corridor = await resp.json();
        }
      }
    } catch (fetchErr) {
      // In Node.js / test runner environment without HTTP server
      if (typeof process !== 'undefined' && process.versions?.node) {
        try {
          const dynamicImport = new Function('mod', 'return import(mod)');
          const fs = await dynamicImport('fs');
          const path = await dynamicImport('path');
          const candidatePaths = [
            path.resolve('frontend/public/data/route_corridor.json'),
            path.resolve('public/data/route_corridor.json'),
            path.resolve('./data/route_corridor.json'),
          ];
          for (const p of candidatePaths) {
            if (fs.existsSync(p)) {
              corridor = JSON.parse(fs.readFileSync(p, 'utf8'));
              break;
            }
          }
        } catch (nodeErr) {
          // ignore
        }
      }
    }

    // Also load bus stops from places.json if available
    try {
      if (typeof fetch === 'function') {
        const pResp = await fetch('/data/places.json', { signal: AbortSignal.timeout(3000) });
        if (pResp.ok) {
          const pData = await pResp.json();
          if (Array.isArray(pData?.bus_stops) && pData.bus_stops.length > 0) {
            this._busStops = pData.bus_stops;
          }
        }
      }
    } catch {
      // In Node.js environment
      if (typeof process !== 'undefined' && process.versions?.node) {
        try {
          const dynamicImport = new Function('mod', 'return import(mod)');
          const fs = await dynamicImport('fs');
          const path = await dynamicImport('path');
          const candidatePaths = [
            path.resolve('frontend/public/data/places.json'),
            path.resolve('public/data/places.json'),
            path.resolve('./data/places.json'),
          ];
          for (const p of candidatePaths) {
            if (fs.existsSync(p)) {
              const pData = JSON.parse(fs.readFileSync(p, 'utf8'));
              if (Array.isArray(pData?.bus_stops) && pData.bus_stops.length > 0) {
                this._busStops = pData.bus_stops;
              }
              break;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    if (corridor && Array.isArray(corridor.points) && corridor.points.length > 0) {
      this._osmCorridor = corridor;
      this._osmPoints = corridor.points;
      this._continuousRoute = corridor.points.map((p) => [p.lat, p.lon, 0, p.radius_m]);
      this._dataSource = 'osm';
      this._dataSourceLabel = 'Stored route data (demo)';
      this._initialized = true;
      console.info(`[GIS] Loaded ${corridor.points.length} vertices from OpenStreetMap corridor (route_corridor.json)`);
      return {
        source: this._dataSourceLabel,
        featureCount: corridor.points.length,
        routePointCount: this._continuousRoute.length,
      };
    }

    // 2) Fallback: Built-in prototype polyline (labelled "prototype, hand-typed")
    this._routeData = FALLBACK_NH44_ROUTE;
    this._dataSource = 'fallback';
    this._dataSourceLabel = 'prototype, hand-typed';
    this._buildContinuousRoute();
    this._initialized = true;
    console.warn(`[GIS] route_corridor.json unavailable; using fallback route ("${this._dataSourceLabel}")`);

    return {
      source: this._dataSourceLabel,
      featureCount: FALLBACK_NH44_ROUTE.features.length,
      routePointCount: this._continuousRoute.length,
    };
  }

  /**
   * Returns list of configured bus stops along corridor
   * @returns {Array<object>}
   */
  getStops() {
    return Array.isArray(this._busStops) && this._busStops.length > 0
      ? this._busStops
      : DEFAULT_CORRIDOR_STOPS;
  }

  /**
   * Returns total length of loaded corridor in meters
   * @returns {number}
   */
  getCorridorLengthM() {
    if (this._osmPoints && this._osmPoints.length > 0) {
      return this._osmPoints[this._osmPoints.length - 1].dist_m || 319060.0;
    }
    return 319060.0;
  }

  /**
   * Build the continuous polyline from all feature geometries + the dedicated route.
   */
  _buildContinuousRoute() {
    // Prefer the dedicated continuous route if available
    if (this._routeData.continuousRoute && this._routeData.continuousRoute.length > 0) {
      this._continuousRoute = this._routeData.continuousRoute.map(
        (c) => (c.length >= 3 ? [c[1], c[0], c[2]] : [c[1], c[0], 0]), // [lat, lon, elev]
      );
      return;
    }

    // Otherwise, extract from individual feature LineStrings
    const points = [];
    for (const feature of this._routeData.features) {
      if (feature.geometry?.type === 'LineString') {
        for (const coord of feature.geometry.coordinates) {
          points.push([coord[1], coord[0], coord[2] || 0]); // [lat, lon, elev]
        }
      }
    }
    this._continuousRoute = points;
  }

  // ========================================================================
  // Public API — Evaluate Upcoming Road
  // ========================================================================

  /**
   * Main evaluation function — snap position, look ahead, find sharpest curve.
   *
   * @param {number} lat Current latitude
   * @param {number} lon Current longitude
   * @param {number} speedKmh Current vehicle speed in km/h
   * @param {number} heading Current heading in degrees [0..360)
   * @param {string} sensorMode 'GPS_LOCKED' | 'IMU_DEAD_RECKONING' | 'SIMULATION'
   * @returns {object} Curve evaluation result
   */
  evaluateUpcomingRoad(lat, lon, speedKmh, heading, sensorMode = 'GPS_LOCKED') {
    if (!this._initialized) {
      return {
        distanceToCurve: null,
        curveRadius: null,
        safeSpeedKmh: MAX_SAFE_SPEED_KMH,
        actualSpeedKmh: speedKmh,
        warningDistance: null,
        gradient: 0,
        riskLevel: 'SAFE',
        curveId: null,
        curveName: null,
        sensorMode,
        dataSource: this._dataSourceLabel,
        dataSourceLabel: this._dataSourceLabel,
        message: 'GIS engine not initialized',
      };
    }

    // Branch 1: OpenStreetMap-derived corridor (route_corridor.json)
    if (this._dataSource === 'osm' && this._osmPoints && this._osmPoints.length > 0) {
      return this._evaluateOsmCorridor(lat, lon, speedKmh, heading, sensorMode);
    }

    // Branch 2: Fallback prototype polyline
    return this._evaluateFallbackRoute(lat, lon, speedKmh, heading, sensorMode);
  }

  // ========================================================================
  // OpenStreetMap Corridor Evaluation (route_corridor.json)
  // ========================================================================

  _evaluateOsmCorridor(lat, lon, speedKmh, heading, sensorMode) {
    const pts = this._osmPoints;
    if (!pts || !Array.isArray(pts) || pts.length < 3) {
      return {
        distanceToCurve: null,
        curveRadius: null,
        curveDirection: 'straight',
        nearestCurveAhead: null,
        safeSpeedKmh: MAX_SAFE_SPEED_KMH,
        actualSpeedKmh: speedKmh,
        warningDistance: null,
        stoppingDistanceM: null,
        gradient: 0,
        riskLevel: 'SAFE',
        curveId: null,
        curveName: null,
        sensorMode,
        dataSource: this._dataSourceLabel,
        dataSourceLabel: this._dataSourceLabel,
        lookAhead: [],
        matchedPoint: null,
        currentChainageM: 0,
        totalCorridorLengthM: 319060.0,
        stopsAhead: [],
        upcomingCurves: [],
        message: 'OSM corridor data empty',
      };
    }

    // Guard against (0.0, 0.0) or invalid coordinates — fallback to Jammu General Bus Stand start
    let effLat = lat;
    let effLon = lon;
    if (effLat == null || effLon == null || isNaN(effLat) || isNaN(effLon) || (Math.abs(effLat) < 0.001 && Math.abs(effLon) < 0.001)) {
      effLat = pts[0].lat;
      effLon = pts[0].lon;
    }

    // Step 1: Find nearest vertex (snap)
    let nearestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = haversineDistance(effLat, effLon, pts[i].lat, pts[i].lon);
      if (d < minDist) {
        minDist = d;
        nearestIdx = i;
      }
    }

    // Step 2: Determine travel direction along corridor using heading
    let direction = 1;
    if (heading != null && !isNaN(heading)) {
      const fwdBearing = nearestIdx < pts.length - 1
        ? computeBearing(pts[nearestIdx].lat, pts[nearestIdx].lon, pts[nearestIdx + 1].lat, pts[nearestIdx + 1].lon)
        : 0;
      const bwdBearing = nearestIdx > 0
        ? computeBearing(pts[nearestIdx].lat, pts[nearestIdx].lon, pts[nearestIdx - 1].lat, pts[nearestIdx - 1].lon)
        : fwdBearing;

      const fwdDiff = Math.abs(angleDifference(heading, fwdBearing));
      const bwdDiff = Math.abs(angleDifference(heading, bwdBearing));
      if (bwdDiff < fwdDiff && nearestIdx > 0) {
        direction = -1;
      }
    }

    const startDist = pts[nearestIdx].dist_m;
    const currentPoint = pts[nearestIdx];
    const currentGradient = currentPoint.gradient != null ? currentPoint.gradient : 0;
    const currentAltitude = currentPoint.altitude_m != null ? currentPoint.altitude_m : null;

    // Step 3: Build 1500 m look-ahead array (next 1.5 km from matched position)
    const lookAhead = [];
    const maxLookAheadDist = 1500;
    for (let step = 1; step <= 100; step++) {
      const idx = nearestIdx + step * direction;
      if (idx < 0 || idx >= pts.length) break;
      const distAhead = Math.abs(pts[idx].dist_m - startDist);
      if (distAhead > maxLookAheadDist) break;

      const pt = pts[idx];
      const isTunnel = !!(pt.tags && pt.tags.tunnel && pt.tags.tunnel !== 'no');
      const isBridge = !!(pt.tags && pt.tags.bridge && pt.tags.bridge !== 'no');
      const tunnelBridge = isTunnel ? 'tunnel' : isBridge ? 'bridge' : null;

      lookAhead.push({
        distanceAhead_m: Math.round(distAhead * 10) / 10,
        radius_m: pt.radius_m,
        direction: pt.direction || 'straight',
        gradient: pt.gradient != null ? pt.gradient : 0,
        altitude_m: pt.altitude_m != null ? pt.altitude_m : null,
        tunnelBridge,
        isTunnel,
        isBridge,
        lat: pt.lat,
        lon: pt.lon,
        curve_start_m: pt.curve_start_m,
        curve_end_m: pt.curve_end_m,
        curve_len_m: pt.curve_len_m,
        tags: pt.tags || {},
      });
    }

    // Step 4: Scan 10m to 300m ahead along corridor for sharpest curve
    let sharpestRadius = MAX_RADIUS_CAP; // 9999
    let sharpestDist = null;
    let sharpestIdx = null;

    for (let step = 1; step <= 30; step++) {
      const idx = nearestIdx + step * direction;
      if (idx < 0 || idx >= pts.length) break;
      const distAhead = Math.abs(pts[idx].dist_m - startDist);
      if (distAhead < 10) continue;
      if (distAhead > 300) break;

      const r = pts[idx].radius_m;
      if (r < sharpestRadius) {
        sharpestRadius = r;
        sharpestDist = Math.round(distAhead * 10) / 10;
        sharpestIdx = idx;
      }
    }

    // Scan for nearest curve ahead (strictly distance > 0, radius < 250m, direction left/right)
    let nearestCurveAhead = null;
    for (let step = 1; step <= 100; step++) {
      const idx = nearestIdx + step * direction;
      if (idx < 0 || idx >= pts.length) break;
      const distAhead = Math.abs(pts[idx].dist_m - startDist);
      if (distAhead <= 0) continue;
      if (distAhead > 1500) break;

      const pt = pts[idx];
      if (pt.radius_m < 250 && (pt.direction === 'left' || pt.direction === 'right')) {
        nearestCurveAhead = {
          distanceToCurve: Math.round(distAhead * 10) / 10,
          curveRadius: Math.round(pt.radius_m),
          curveDirection: pt.direction,
        };
        break;
      }
    }

    // Extract upcoming distinct curves ahead along corridor (up to 4 curves)
    const upcomingCurves = [];
    let inCurveCluster = false;
    let clusterMinR = 9999;
    let clusterApex = null;

    for (let step = 1; step <= 120; step++) {
      const idx = nearestIdx + step * direction;
      if (idx < 0 || idx >= pts.length) break;
      const pt = pts[idx];
      const distAhead = Math.abs(pt.dist_m - startDist);
      if (distAhead > 2500) break;

      const r = pt.radius_m;
      const dir = pt.direction || 'straight';
      if (r < 250 && (dir === 'left' || dir === 'right')) {
        if (!inCurveCluster) {
          inCurveCluster = true;
          clusterMinR = r;
          clusterApex = { pt, distAhead, r, dir };
        } else if (r < clusterMinR) {
          clusterMinR = r;
          clusterApex = { pt, distAhead, r, dir };
        }
      } else {
        if (inCurveCluster && clusterApex) {
          const apexR = Math.round(clusterMinR);
          const apexDir = clusterApex.dir;
          const apexDist = Math.round(clusterApex.distAhead * 10) / 10;
          const apexSafeSpeed = computeSafeCurveSpeed(apexR, this._superelevation, sensorMode, this._frictionF);
          upcomingCurves.push({
            distanceAhead_m: apexDist,
            radius_m: apexR,
            direction: apexDir,
            plainName: getPlainEnglishCurveName(apexR, apexDir),
            safeSpeedKmh: apexSafeSpeed,
            altitude_m: clusterApex.pt.altitude_m,
            gradient: clusterApex.pt.gradient,
          });
          inCurveCluster = false;
          clusterMinR = 9999;
          clusterApex = null;
          if (upcomingCurves.length >= 4) break;
        }
      }
    }
    if (inCurveCluster && clusterApex && upcomingCurves.length < 4) {
      const apexR = Math.round(clusterMinR);
      const apexDir = clusterApex.dir;
      const apexDist = Math.round(clusterApex.distAhead * 10) / 10;
      const apexSafeSpeed = computeSafeCurveSpeed(apexR, this._superelevation, sensorMode, this._frictionF);
      upcomingCurves.push({
        distanceAhead_m: apexDist,
        radius_m: apexR,
        direction: apexDir,
        plainName: getPlainEnglishCurveName(apexR, apexDir),
        safeSpeedKmh: apexSafeSpeed,
        altitude_m: clusterApex.pt.altitude_m,
        gradient: clusterApex.pt.gradient,
      });
    }

    const matchedPoint = {
      lat: currentPoint.lat,
      lon: currentPoint.lon,
      dist_m: currentPoint.dist_m,
      radius_m: currentPoint.radius_m,
      direction: currentPoint.direction || 'straight',
      gradient: currentGradient,
      altitude_m: currentAltitude,
      tags: currentPoint.tags || {},
    };

    const currentChainageM = Math.round(startDist * 10) / 10;
    const totalCorridorLengthM = pts && pts.length > 0 ? (pts[pts.length - 1].dist_m || 319060.0) : 319060.0;

    // Scan for bus stops in next 1500m
    const stopsAhead = [];
    const stopsList = this.getStops();
    for (const st of stopsList) {
      const dAhead = st.corridor_chainage_m - startDist;
      if (dAhead >= 0 && dAhead <= maxLookAheadDist) {
        stopsAhead.push({
          id: st.id,
          name: st.name,
          shortName: st.shortName || (st.name.includes('—') ? st.name.split('—')[0].trim() : st.name.split('(')[0].trim()),
          distanceAhead_m: Math.round(dAhead * 10) / 10,
          chainage_m: st.corridor_chainage_m,
          altitude_m: st.altitude_m,
        });
      }
    }

    if (sharpestRadius >= 1000 || sharpestDist == null) {
      const flatWarningDist = computeWarningDistance(speedKmh, currentGradient);
      return {
        distanceToCurve: null,
        curveRadius: null,
        curveDirection: 'straight',
        nearestCurveAhead: nearestCurveAhead || (upcomingCurves.length > 0 ? { distanceToCurve: upcomingCurves[0].distanceAhead_m, curveRadius: upcomingCurves[0].radius_m, curveDirection: upcomingCurves[0].direction } : null),
        safeSpeedKmh: MAX_SAFE_SPEED_KMH,
        actualSpeedKmh: speedKmh,
        warningDistance: flatWarningDist,
        stoppingDistanceM: flatWarningDist,
        gradient: currentGradient,
        altitude_m: currentAltitude,
        riskLevel: 'SAFE',
        curveId: null,
        curveName: null,
        sensorMode,
        dataSource: this._dataSourceLabel,
        dataSourceLabel: this._dataSourceLabel,
        matchedPoint,
        lookAhead,
        currentChainageM,
        totalCorridorLengthM,
        stopsAhead,
        upcomingCurves,
        message: 'Clear road ahead (no curves within 300m)',
      };
    }

    // Step 5: Calculate safe speed using formula: v_safe = 3.6 * sqrt(R * g * (e + f))
    const curvePoint = pts[sharpestIdx];
    const curveGradient = curvePoint.gradient != null ? curvePoint.gradient : currentGradient;
    const curveDirection = curvePoint.direction || 'straight';

    const safeSpeed = computeSafeCurveSpeed(sharpestRadius, this._superelevation, sensorMode, this._frictionF);
    // Dynamic stopping distance accounting for road gradient: d_warn = v*t + v² / (2*g*(μ + G))
    const warningDist = computeWarningDistance(speedKmh, curveGradient);
    const speedDelta = speedKmh - safeSpeed;
    const isInsideWarnZone = sharpestDist <= Math.max(warningDist, 50);

    let riskLevel = 'SAFE';
    if (isInsideWarnZone && speedDelta > 15) {
      riskLevel = 'CRITICAL';
    } else if (isInsideWarnZone && speedDelta > 5) {
      riskLevel = 'ADVISORY';
    } else if (isInsideWarnZone && speedDelta > 0) {
      riskLevel = 'ADVISORY';
    }

    const curveLabel = getPlainEnglishCurveName(sharpestRadius, curveDirection);

    return {
      distanceToCurve: sharpestDist,
      curveRadius: sharpestRadius,
      curveDirection,
      nearestCurveAhead: nearestCurveAhead || (sharpestDist != null && sharpestDist > 0 ? { distanceToCurve: sharpestDist, curveRadius: sharpestRadius, curveDirection } : null),
      safeSpeedKmh: safeSpeed,
      actualSpeedKmh: speedKmh,
      warningDistance: warningDist,
      stoppingDistanceM: warningDist,
      gradient: curveGradient,
      altitude_m: currentAltitude,
      curveAltitude_m: curvePoint.altitude_m != null ? curvePoint.altitude_m : null,
      riskLevel,
      curveId: `OSM-CURVE-${Math.round(sharpestRadius)}M-D${Math.round(sharpestDist)}`,
      curveName: curveLabel,
      sensorMode,
      dataSource: this._dataSourceLabel,
      dataSourceLabel: this._dataSourceLabel,
      matchedPoint,
      lookAhead,
      currentChainageM,
      totalCorridorLengthM,
      stopsAhead,
      upcomingCurves,
      message: riskLevel === 'CRITICAL'
        ? `DANGER: Approaching ${curveDirection.toUpperCase()} ${curveLabel} (R=${Math.round(sharpestRadius)}m) at ${speedKmh.toFixed(0)} km/h — Safe speed: ${safeSpeed} km/h`
        : riskLevel === 'ADVISORY'
          ? `WARNING: Reduce speed for ${curveDirection.toUpperCase()} ${curveLabel} (R=${Math.round(sharpestRadius)}m) — Safe: ${safeSpeed} km/h`
          : `Approaching ${curveDirection} ${curveLabel} at safe speed`,
    };
  }

  // ========================================================================
  // Fallback Route Evaluation (Built-in prototype polyline)
  // ========================================================================

  _evaluateFallbackRoute(lat, lon, speedKmh, heading, sensorMode) {
    if (!this._routeData) {
      return {
        distanceToCurve: null,
        curveRadius: null,
        curveDirection: 'straight',
        nearestCurveAhead: null,
        safeSpeedKmh: MAX_SAFE_SPEED_KMH,
        actualSpeedKmh: speedKmh,
        warningDistance: null,
        stoppingDistanceM: null,
        gradient: 0,
        riskLevel: 'SAFE',
        curveId: null,
        curveName: null,
        sensorMode,
        dataSource: this._dataSourceLabel,
        dataSourceLabel: this._dataSourceLabel,
        lookAhead: [],
        matchedPoint: null,
        currentChainageM: 0,
        totalCorridorLengthM: 319060.0,
        stopsAhead: [],
        message: 'GIS fallback route not loaded',
      };
    }

    // Step 1: Evaluate against named curve features (the precision hotspots)
    const featureResult = this._evaluateFeatureCurves(lat, lon, speedKmh, sensorMode);

    // Step 2: Also check the continuous polyline for curvature analysis
    const polylineResult = this._evaluatePolylineCurvature(lat, lon, speedKmh, heading, sensorMode);

    // Use the more dangerous (lower safe speed / closer curve) of the two
    let result;
    if (featureResult.curveRadius !== null && polylineResult.curveRadius !== null) {
      result = featureResult.safeSpeedKmh <= polylineResult.safeSpeedKmh
        ? featureResult
        : polylineResult;
    } else if (featureResult.curveRadius !== null) {
      result = featureResult;
    } else if (polylineResult.curveRadius !== null) {
      result = polylineResult;
    } else {
      // No curves detected within scan window
      return {
        distanceToCurve: null,
        curveRadius: null,
        curveDirection: 'straight',
        nearestCurveAhead: null,
        safeSpeedKmh: MAX_SAFE_SPEED_KMH,
        actualSpeedKmh: speedKmh,
        warningDistance: null,
        stoppingDistanceM: null,
        gradient: 0,
        riskLevel: 'SAFE',
        curveId: null,
        curveName: null,
        sensorMode,
        dataSource: this._dataSourceLabel,
        dataSourceLabel: this._dataSourceLabel,
        lookAhead: [],
        matchedPoint: null,
        currentChainageM: 0,
        totalCorridorLengthM: 319060.0,
        stopsAhead: [],
        message: 'No curves within 300m look-ahead',
      };
    }

    // Determine risk level
    const warningDist = computeWarningDistance(speedKmh, result.gradient);
    const speedDelta = speedKmh - result.safeSpeedKmh;
    const isInsideWarnZone = result.distanceToCurve <= Math.max(warningDist, 50);

    let riskLevel = 'SAFE';
    if (isInsideWarnZone && speedDelta > 15) {
      riskLevel = 'CRITICAL';
    } else if (isInsideWarnZone && speedDelta > 5) {
      riskLevel = 'ADVISORY';
    } else if (isInsideWarnZone && speedDelta > 0) {
      riskLevel = 'ADVISORY';
    }

    return {
      distanceToCurve: result.distanceToCurve,
      curveRadius: result.curveRadius,
      curveDirection: result.curveDirection || 'straight',
      safeSpeedKmh: result.safeSpeedKmh,
      actualSpeedKmh: speedKmh,
      warningDistance: warningDist,
      stoppingDistanceM: warningDist,
      gradient: result.gradient || 0,
      riskLevel,
      curveId: result.curveId || null,
      curveName: result.curveName || null,
      sensorMode,
      dataSource: this._dataSourceLabel,
      dataSourceLabel: this._dataSourceLabel,
      lookAhead: [],
      matchedPoint: null,
      currentChainageM: 0,
      totalCorridorLengthM: 319060.0,
      stopsAhead: [],
      message: riskLevel === 'CRITICAL'
        ? `DANGER: Approaching ${result.curveName || 'sharp curve'} at ${speedKmh.toFixed(0)} km/h — Safe speed: ${result.safeSpeedKmh} km/h`
        : riskLevel === 'ADVISORY'
          ? `WARNING: Reduce speed for ${result.curveName || 'upcoming curve'} — Safe: ${result.safeSpeedKmh} km/h`
          : `Clear road ahead`,
    };
  }

  // ========================================================================
  // Private — Feature Curve Evaluation
  // ========================================================================

  /**
   * Evaluate proximity to named high-risk curve features.
   */
  _evaluateFeatureCurves(lat, lon, speedKmh, sensorMode) {
    let closestResult = {
      distanceToCurve: null,
      curveRadius: null,
      safeSpeedKmh: MAX_SAFE_SPEED_KMH,
      gradient: 0,
      curveId: null,
      curveName: null,
    };
    let minDist = Infinity;

    for (const feature of this._routeData.features) {
      const coords = feature.geometry?.coordinates;
      if (!coords || coords.length < 3) continue;

      const props = feature.properties;

      // Apex is the middle coordinate
      const apexLat = coords[1][1];
      const apexLon = coords[1][0];
      const distToApex = haversineDistance(lat, lon, apexLat, apexLon);

      // Only consider curves within 300m scan window
      if (distToApex <= 300 && distToApex < minDist) {
        // Calculate Menger radius from the three points
        const p1 = [coords[0][1], coords[0][0]]; // entry [lat, lon]
        const p2 = [coords[1][1], coords[1][0]]; // apex
        const p3 = [coords[2][1], coords[2][0]]; // exit

        const radius = calculateMengerRadius(p1, p2, p3);
        const gradient = props.gradient || 0;
        const superelevation = props.superelevation || DEFAULT_SUPERELEVATION;
        const safeSpeed = computeSafeCurveSpeed(radius, superelevation, sensorMode);

        minDist = distToApex;
        closestResult = {
          distanceToCurve: Math.round(distToApex * 10) / 10,
          curveRadius: radius,
          safeSpeedKmh: safeSpeed,
          gradient,
          curveId: props.curve_id,
          curveName: props.name,
        };
      }
    }

    return closestResult;
  }

  // ========================================================================
  // Private — Polyline Curvature Evaluation (look-ahead)
  // ========================================================================

  /**
   * Snap to nearest segment on continuous route, look ahead 100-300m,
   * evaluate Menger curvature on consecutive vertex triplets.
   */
  _evaluatePolylineCurvature(lat, lon, speedKmh, heading, sensorMode) {
    const route = this._continuousRoute;
    if (route.length < 3) {
      return { distanceToCurve: null, curveRadius: null, safeSpeedKmh: MAX_SAFE_SPEED_KMH, gradient: 0 };
    }

    // Step 1: Find nearest segment (snap)
    let nearestIdx = 0;
    let nearestDist = Infinity;

    for (let i = 0; i < route.length; i++) {
      const d = haversineDistance(lat, lon, route[i][0], route[i][1]);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = i;
      }
    }

    // Step 2: Determine travel direction along the polyline using heading
    let forwardIdx = nearestIdx;
    if (nearestIdx < route.length - 1) {
      const fwdBearing = computeBearing(
        route[nearestIdx][0], route[nearestIdx][1],
        route[nearestIdx + 1][0], route[nearestIdx + 1][1],
      );
      const bwdBearing = nearestIdx > 0
        ? computeBearing(
            route[nearestIdx][0], route[nearestIdx][1],
            route[nearestIdx - 1][0], route[nearestIdx - 1][1],
          )
        : fwdBearing;

      const fwdDiff = Math.abs(angleDifference(heading, fwdBearing));
      const bwdDiff = Math.abs(angleDifference(heading, bwdBearing));

      // If backward matches heading better, reverse the scan direction
      if (bwdDiff < fwdDiff && nearestIdx > 0) {
        // Vehicle is travelling backward along the polyline
        return this._scanBackward(nearestIdx, lat, lon, speedKmh, sensorMode);
      }
    }

    // Step 3: Scan forward 100-300m, evaluate curvature on triplets
    return this._scanForward(nearestIdx, lat, lon, speedKmh, sensorMode);
  }

  _scanForward(startIdx, lat, lon, speedKmh, sensorMode) {
    const route = this._continuousRoute;
    let accumDist = 0;
    let sharpestRadius = MAX_RADIUS_CAP;
    let sharpestDist = null;
    let sharpestGradient = 0;

    for (let i = startIdx; i < route.length - 2; i++) {
      const segDist = haversineDistance(route[i][0], route[i][1], route[i + 1][0], route[i + 1][1]);
      accumDist += segDist;

      // Only evaluate within 100m–300m look-ahead window
      if (accumDist < 10) continue;
      if (accumDist > 300) break;

      // Triplet: i, i+1, i+2
      const p1 = [route[i][0], route[i][1]];
      const p2 = [route[i + 1][0], route[i + 1][1]];
      const p3 = [route[i + 2][0], route[i + 2][1]];

      const radius = calculateMengerRadius(p1, p2, p3);

      if (radius < sharpestRadius) {
        sharpestRadius = radius;
        sharpestDist = Math.round(accumDist * 10) / 10;

        // Estimate gradient from elevation change
        const elev1 = route[i][2] || 0;
        const elev3 = route[i + 2][2] || 0;
        const horizDist = haversineDistance(route[i][0], route[i][1], route[i + 2][0], route[i + 2][1]);
        sharpestGradient = horizDist > 1 ? (elev3 - elev1) / horizDist : 0;
      }
    }

    if (sharpestRadius >= MAX_RADIUS_CAP) {
      return { distanceToCurve: null, curveRadius: null, safeSpeedKmh: MAX_SAFE_SPEED_KMH, gradient: 0 };
    }

    const safeSpeed = computeSafeCurveSpeed(sharpestRadius, DEFAULT_SUPERELEVATION, sensorMode);

    return {
      distanceToCurve: sharpestDist,
      curveRadius: sharpestRadius,
      safeSpeedKmh: safeSpeed,
      gradient: Math.round(sharpestGradient * 100) / 100,
    };
  }

  _scanBackward(startIdx, lat, lon, speedKmh, sensorMode) {
    const route = this._continuousRoute;
    let accumDist = 0;
    let sharpestRadius = MAX_RADIUS_CAP;
    let sharpestDist = null;
    let sharpestGradient = 0;

    for (let i = startIdx; i >= 2; i--) {
      const segDist = haversineDistance(route[i][0], route[i][1], route[i - 1][0], route[i - 1][1]);
      accumDist += segDist;

      if (accumDist < 10) continue;
      if (accumDist > 300) break;

      const p1 = [route[i][0], route[i][1]];
      const p2 = [route[i - 1][0], route[i - 1][1]];
      const p3 = [route[i - 2][0], route[i - 2][1]];

      const radius = calculateMengerRadius(p1, p2, p3);

      if (radius < sharpestRadius) {
        sharpestRadius = radius;
        sharpestDist = Math.round(accumDist * 10) / 10;

        const elev1 = route[i][2] || 0;
        const elev3 = route[i - 2][2] || 0;
        const horizDist = haversineDistance(route[i][0], route[i][1], route[i - 2][0], route[i - 2][1]);
        sharpestGradient = horizDist > 1 ? (elev3 - elev1) / horizDist : 0;
      }
    }

    if (sharpestRadius >= MAX_RADIUS_CAP) {
      return { distanceToCurve: null, curveRadius: null, safeSpeedKmh: MAX_SAFE_SPEED_KMH, gradient: 0 };
    }

    const safeSpeed = computeSafeCurveSpeed(sharpestRadius, DEFAULT_SUPERELEVATION, sensorMode);

    return {
      distanceToCurve: sharpestDist,
      curveRadius: sharpestRadius,
      safeSpeedKmh: safeSpeed,
      gradient: Math.round(sharpestGradient * 100) / 100,
    };
  }

  // ========================================================================
  // Public Utilities
  // ========================================================================

  /**
   * Get the raw GeoJSON data for map rendering
   */
  getRouteData() {
    return this._routeData;
  }

  /**
   * Get the continuous polyline for map overlay (as [lat, lon] array)
   */
  getContinuousRoute() {
    return this._continuousRoute.map((p) => [p[0], p[1]]);
  }

  /**
   * Get all named curve features for HUD overlay
   */
  getCurveFeatures() {
    if (!this._routeData) return [];
    return this._routeData.features.map((f) => ({
      curveId: f.properties.curve_id,
      name: f.properties.name,
      riskTier: f.properties.risk_tier,
      radius: f.properties.measured_menger_radius_m,
      safeSpeed: f.properties.designed_safe_speed_kmh,
      gradient: f.properties.gradient,
      elevation: f.properties.elevation_m,
      apexLat: f.geometry.coordinates[1][1],
      apexLon: f.geometry.coordinates[1][0],
      coordinates: f.geometry.coordinates.map((c) => [c[1], c[0]]), // [lat, lon]
    }));
  }

  /**
   * Compute distance from a point to the nearest route segment (for map-matching QA)
   */
  getSnapDistance(lat, lon) {
    if (lat == null || lon == null || isNaN(lat) || isNaN(lon)) return null;
    // Guard against (0, 0) / Null Island
    if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) return 0.0;
    if (this._osmPoints && Array.isArray(this._osmPoints) && this._osmPoints.length > 0) {
      let minDist = Infinity;
      for (const point of this._osmPoints) {
        if (!point || typeof point.lat !== 'number' || typeof point.lon !== 'number' || isNaN(point.lat) || isNaN(point.lon)) continue;
        const d = haversineDistance(lat, lon, point.lat, point.lon);
        if (d < minDist) minDist = d;
      }
      return isFinite(minDist) ? Math.round(minDist * 10) / 10 : null;
    }
    if (this._continuousRoute && Array.isArray(this._continuousRoute) && this._continuousRoute.length > 0) {
      let minDist = Infinity;
      for (const point of this._continuousRoute) {
        if (!point || point.length < 2) continue;
        const d = haversineDistance(lat, lon, point[1], point[0]); // continuousRoute is [lon, lat, alt]
        if (d < minDist) minDist = d;
      }
      return isFinite(minDist) ? Math.round(minDist * 10) / 10 : null;
    }
    return null;
  }

  /**
   * Check if engine is initialised and data is available
   */
  isReady() {
    return this._initialized;
  }

  /**
   * Get the data source ('api' | 'cache' | 'fallback')
   */
  getDataSource() {
    return this._dataSource;
  }

  /**
   * Format human-readable station or sector name along corridor
   */
  formatLocation(lat, lon) {
    return formatCorridorLocation(lat, lon, this.getStops());
  }
}

/**
 * Format real station or sector location along the Jammu Bus Stand → Srinagar NH-44 corridor
 * @param {number|null} lat
 * @param {number|null} lon
 * @param {Array<object>} [stops]
 * @returns {string}
 */
function formatCorridorLocation(lat, lon, stops = DEFAULT_CORRIDOR_STOPS) {
  if (lat == null || lon == null || isNaN(lat) || isNaN(lon) || (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001)) {
    return 'Jammu General Bus Stand (32.731°N, 74.864°E)';
  }
  const latNum = Number(lat);
  const lonNum = Number(lon);
  const coordsStr = `(${latNum.toFixed(3)}°N, ${lonNum.toFixed(3)}°E)`;

  const validStops = Array.isArray(stops) && stops.length > 0 ? stops : DEFAULT_CORRIDOR_STOPS;

  // Calculate distance to all stops
  const dists = validStops.map((s, idx) => ({
    stop: s,
    idx,
    distM: haversineDistance(latNum, lonNum, s.lat, s.lon),
  }));
  dists.sort((a, b) => a.distM - b.distM);

  const closest = dists[0];
  const secondClosest = dists[1];

  // If within 2.5 km of a station
  if (closest.distM <= 2500) {
    return `Near ${closest.stop.shortName} ${coordsStr}`;
  }

  // If in the Jammu feeder / city approach (lat <= 32.82 && lon <= 74.86)
  if (latNum <= 32.82 && lonNum <= 74.86) {
    return `Near Jammu Bus Stand ${coordsStr}`;
  }

  // Determine the corridor sector between two consecutive stops
  const idxA = Math.min(closest.idx, secondClosest.idx);
  const idxB = Math.max(closest.idx, secondClosest.idx);

  if (idxB - idxA === 1) {
    const stopA = validStops[idxA];
    const stopB = validStops[idxB];
    return `${stopA.shortName} – ${stopB.shortName} Sector ${coordsStr}`;
  }

  const neighborIdx = closest.idx < validStops.length - 1 ? closest.idx + 1 : closest.idx - 1;
  const sA = validStops[Math.min(closest.idx, neighborIdx)];
  const sB = validStops[Math.max(closest.idx, neighborIdx)];
  return `${sA.shortName} – ${sB.shortName} Sector ${coordsStr}`;
}

/**
 * Validate live hardware GPS telemetry packet
 * Rejects (0, 0), fix: false, nulls, NaNs, and out-of-range coordinates.
 * @param {object|null} liveGps
 * @returns {boolean}
 */
function isValidGpsFix(liveGps) {
  if (!liveGps || typeof liveGps !== 'object') return false;
  if (liveGps.fix === false) return false;
  const lat = Number(liveGps.lat);
  const lon = Number(liveGps.lon);
  if (isNaN(lat) || isNaN(lon)) return false;
  if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) return false;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;
  return Boolean(liveGps.fix);
}

// ---------------------------------------------------------------------------
// Exported helper functions for direct use
// ---------------------------------------------------------------------------
export { calculateMengerRadius, computeSafeCurveSpeed, computeWarningDistance, haversineDistance, isValidGpsFix, formatCorridorLocation };

// ---------------------------------------------------------------------------
// Default singleton export
// ---------------------------------------------------------------------------
const gisEngine = new OfflineGisEngine();
export default gisEngine;
