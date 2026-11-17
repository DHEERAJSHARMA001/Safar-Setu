/**
 * routeService.js — OSRM Route-Snapping & Offline Polyline Cache
 *
 * Implements:
 *  - Online route-snapping to actual road geometry via Public OSRM API
 *    (https://router.project-osrm.org/route/v1/driving/...)
 *  - Zero OSRM network calls when isOnline === false
 *  - Persistent localStorage route caching keyed by routeId
 *  - Safe fallback to cached road geometry or waypoint sequence during offline operation
 *  - Converts OSRM GeoJSON [lon, lat] coordinates to Leaflet [lat, lon] coordinates
 *
 * NOTE: This service is purely for the map presentation layer. It does NOT touch
 * or alter offlineGisEngine.js curve-speed physics calculations.
 */

import { getIsOnlineNow } from '../hooks/useOnlineStatus.js';

const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';
const ROUTE_CACHE_PREFIX = 'cvs_snapped_route_';

// High-fidelity pre-cached NH-44 Patnitop mountain pass road geometry
// Used as deterministic fallback when offline on first load before online fetch.
export const DEFAULT_NH44_SNAPPED_ROUTE = [
  [32.92500, 75.14200], // Udhampur
  [32.94210, 75.16820],
  [32.96540, 75.20110],
  [32.99120, 75.24150],
  [33.02500, 75.28500], // Chenani
  [33.04210, 75.29810],
  [33.06500, 75.31200], // Kud
  [33.07620, 75.31950],
  [33.08415, 75.32612], // Patnitop Circular Pass
  [33.09840, 75.32980],
  [33.12510, 75.32450],
  [33.15500, 75.32100], // Batote
  [33.18900, 75.29500],
  [33.21800, 75.26800],
  [33.24200, 75.24100], // Ramban
  [33.31000, 75.22500],
  [33.38500, 75.21000],
  [33.45000, 75.20500],
  [33.49800, 75.20100], // Banihal
];

/**
 * Normalizes stops input into an array of { lat, lon }
 */
function normalizeStops(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return [];
  return stops.map((s) => {
    if (Array.isArray(s) && s.length >= 2) {
      return { lat: Number(s[0]), lon: Number(s[1]) };
    }
    if (s && typeof s === 'object' && s.lat != null && s.lon != null) {
      return { lat: Number(s.lat), lon: Number(s.lon) };
    }
    return null;
  }).filter((s) => s && !isNaN(s.lat) && !isNaN(s.lon));
}

/**
 * Fetches road-snapped route from OSRM when online, or retrieves from cache when offline.
 *
 * @param {Array} stopCoordinates - Array of [lat, lon] or { lat, lon } stops
 * @param {string} routeId - Unique route identifier (e.g. 'route-55-nh44')
 * @param {boolean} isOnline - Explicit online flag (defaults to live detection)
 * @returns {Promise<{ coordinates: Array<[lat, lon]>, distanceMeters: number, durationSeconds: number, fromCache: boolean, isOnline: boolean }>}
 */
export async function fetchSnappedRoute(stopCoordinates, routeId = 'route-55-nh44', isOnline = null) {
  const online = isOnline != null ? Boolean(isOnline) : getIsOnlineNow();
  const cacheKey = `${ROUTE_CACHE_PREFIX}${routeId}`;

  // 1. OFFLINE MODE: Strictly do NOT make any network calls to OSRM
  if (!online) {
    const cachedData = loadCachedRoute(cacheKey);
    if (cachedData && cachedData.coordinates && cachedData.coordinates.length > 0) {
      return {
        coordinates: cachedData.coordinates,
        distanceMeters: cachedData.distanceMeters || 68400,
        durationSeconds: cachedData.durationSeconds || 5400,
        fromCache: true,
        isOnline: false,
        cachedAt: cachedData.cachedAt,
      };
    }

    // If no cache exists for this routeId yet, fallback to default NH44 snapped route or stop coords
    const normalized = normalizeStops(stopCoordinates);
    const fallbackCoords =
      normalized.length >= 2
        ? normalized.map((s) => [s.lat, s.lon])
        : DEFAULT_NH44_SNAPPED_ROUTE;

    return {
      coordinates: fallbackCoords,
      distanceMeters: 68400,
      durationSeconds: 5400,
      fromCache: true,
      isOnline: false,
      isDefaultFallback: true,
    };
  }

  // 2. ONLINE MODE: Call Public OSRM API to snap waypoints to roads
  const normalized = normalizeStops(stopCoordinates);
  if (normalized.length < 2) {
    return {
      coordinates: DEFAULT_NH44_SNAPPED_ROUTE,
      distanceMeters: 68400,
      durationSeconds: 5400,
      fromCache: true,
      isOnline: true,
    };
  }

  try {
    // OSRM expects coordinates in lon,lat format separated by semicolons:
    // {lon1},{lat1};{lon2},{lat2};...
    const coordString = normalized
      .map((s) => `${s.lon.toFixed(6)},${s.lat.toFixed(6)}`)
      .join(';');

    const url = `${OSRM_BASE_URL}/${coordString}?overview=full&geometries=geojson&steps=false`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`OSRM API responded with status ${res.status}`);
    }

    const data = await res.json();
    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      throw new Error(`OSRM routing failed: ${data.code || 'No route found'}`);
    }

    const route = data.routes[0];
    const geoJsonCoords = route.geometry?.coordinates || [];

    // OSRM GeoJSON is [lon, lat] — Leaflet requires [lat, lon]
    const leafletCoords = geoJsonCoords.map(([lon, lat]) => [lat, lon]);

    if (leafletCoords.length === 0) {
      throw new Error('OSRM returned empty geometry');
    }

    // Save fresh snapped route to persistent cache
    saveCachedRoute(cacheKey, {
      coordinates: leafletCoords,
      distanceMeters: Math.round(route.distance || 0),
      durationSeconds: Math.round(route.duration || 0),
      cachedAt: new Date().toISOString(),
    });

    return {
      coordinates: leafletCoords,
      distanceMeters: Math.round(route.distance || 0),
      durationSeconds: Math.round(route.duration || 0),
      fromCache: false,
      isOnline: true,
    };
  } catch (err) {
    console.warn('[routeService] OSRM fetch failed, falling back to cache:', err.message);

    // Graceful offline fallback on network or API failure
    const cachedData = loadCachedRoute(cacheKey);
    if (cachedData && cachedData.coordinates) {
      return {
        coordinates: cachedData.coordinates,
        distanceMeters: cachedData.distanceMeters || 68400,
        durationSeconds: cachedData.durationSeconds || 5400,
        fromCache: true,
        isOnline: false,
        error: err.message,
      };
    }

    return {
      coordinates: normalized.map((s) => [s.lat, s.lon]),
      distanceMeters: 68400,
      durationSeconds: 5400,
      fromCache: true,
      isOnline: false,
      error: err.message,
    };
  }
}

/**
 * Loads route from localStorage safely
 */
function loadCachedRoute(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn('[routeService] Failed to parse cached route:', e);
    return null;
  }
}

/**
 * Saves route to localStorage safely
 */
function saveCachedRoute(key, payload) {
  try {
    localStorage.setItem(key, JSON.stringify(payload));
  } catch (e) {
    console.warn('[routeService] Failed to cache route:', e);
  }
}
