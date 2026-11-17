import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * useOnlineStatus Hook
 *
 * Tracks network connectivity using both navigator.onLine event listeners
 * and active periodic lightweight probes (as navigator.onLine alone is notoriously
 * prone to false positives on captive portals, dead Wi-Fi, or tunnel drops).
 *
 * Exposes:
 *  - isOnline (boolean): Live connectivity status
 *  - checkConnectivity (function): Trigger an immediate connectivity verification probe
 */

// Global cached status for non-React service access
let globalIsOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

export function getIsOnlineNow() {
  return globalIsOnline;
}

export function setIsOnlineOverride(val) {
  globalIsOnline = Boolean(val);
}

export default function useOnlineStatus(probeIntervalMs = 15000) {
  const [isOnline, setIsOnline] = useState(globalIsOnline);
  const isCheckingRef = useRef(false);

  const checkConnectivity = useCallback(async () => {
    if (isCheckingRef.current) return isOnline;
    isCheckingRef.current = true;

    // 1. If the browser's hardware layer says offline, trust it immediately
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      globalIsOnline = false;
      setIsOnline(false);
      isCheckingRef.current = false;
      return false;
    }

    // 2. Perform a lightweight ping to verify actual data packet transmission
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    try {
      // Probe local backend health first
      const res = await fetch('/api/health', {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const reachable = res.ok || res.status < 500;
      globalIsOnline = reachable;
      setIsOnline(reachable);
      isCheckingRef.current = false;
      return reachable;
    } catch (localErr) {
      clearTimeout(timeoutId);

      // If local proxy failed (e.g. backend temporarily restarting), probe OSM tile endpoint
      try {
        const extController = new AbortController();
        const extTimeoutId = setTimeout(() => extController.abort(), 2000);

        await fetch('https://tile.openstreetmap.org/0/0/0.png', {
          method: 'HEAD',
          mode: 'no-cors',
          cache: 'no-store',
          signal: extController.signal,
        });
        clearTimeout(extTimeoutId);

        globalIsOnline = true;
        setIsOnline(true);
        isCheckingRef.current = false;
        return true;
      } catch (extErr) {
        // Truly disconnected
        globalIsOnline = false;
        setIsOnline(false);
        isCheckingRef.current = false;
        return false;
      }
    }
  }, [isOnline]);

  useEffect(() => {
    const handleOnlineEvent = () => {
      checkConnectivity();
    };

    const handleOfflineEvent = () => {
      globalIsOnline = false;
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnlineEvent);
    window.addEventListener('offline', handleOfflineEvent);

    // Initial check
    checkConnectivity();

    // Periodic check
    const interval = setInterval(() => {
      checkConnectivity();
    }, probeIntervalMs);

    return () => {
      window.removeEventListener('online', handleOnlineEvent);
      window.removeEventListener('offline', handleOfflineEvent);
      clearInterval(interval);
    };
  }, [checkConnectivity, probeIntervalMs]);

  return { isOnline, checkConnectivity };
}
