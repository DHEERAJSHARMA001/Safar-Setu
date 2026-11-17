/**
 * CVS PWA Service Worker — Offline Tile & Asset Cache
 *
 * Implements a Cache-First runtime caching strategy for OpenStreetMap tiles:
 * - When tile requests match https://*.tile.openstreetmap.org/*:
 *   1. Returns cached tile if available (enabling offline map rendering).
 *   2. Fetches from network if uncached, clones and saves into 'cvs-osm-tiles-v1'.
 *   3. If network fails and tile is uncached, gracefully fails without crashing.
 *
 * All non-tile requests pass through standard network strategy.
 */

const CACHE_NAME = 'cvs-osm-tiles-v1';
const MAX_CACHED_TILES = 1200; // Cap cache entries to avoid quota exhaustion

self.addEventListener('install', (event) => {
  // Activate worker immediately
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key.startsWith('cvs-osm-tiles-') && key !== CACHE_NAME) {
            console.log('[CVS SW] Purging outdated tile cache:', key);
            return caches.delete(key);
          }
          return null;
        })
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Check if the request is for OpenStreetMap raster tiles
  const isOsmTile =
    url.hostname.endsWith('tile.openstreetmap.org') ||
    url.pathname.includes('/tile/');

  if (isOsmTile && event.request.method === 'GET') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        // 1. Cache-First: check if tile is already cached
        const cachedResponse = await cache.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }

        // 2. Network Fetch if not cached
        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse && networkResponse.status === 200) {
            // Clone response before putting into cache
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        } catch (error) {
          // 3. Offline and tile not in cache: return empty/transparent or 503
          // Leaflet's tileerror handler in LiveMap will flag tileError state
          return new Response('', {
            status: 503,
            statusText: 'Service Unavailable (Offline - Tile Uncached)',
            headers: new Headers({ 'Content-Type': 'image/png' }),
          });
        }
      })
    );
    return;
  }

  // All other requests: standard network pass-through
});
