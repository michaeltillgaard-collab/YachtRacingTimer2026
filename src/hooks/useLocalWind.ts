import { useCallback, useEffect, useState } from 'react';

export type WindUnit = 'ms' | 'kts';

export interface WindReading {
  speedMs: number;
  gustsMs: number | null;
  directionDeg: number;
  fetchedAt: number;
}

const WIND_CACHE_KEY = 'racetimer.windCache';
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

function loadCachedWind(): WindReading | null {
  try {
    const raw = localStorage.getItem(WIND_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WindReading;
    if (typeof parsed.speedMs === 'number' && typeof parsed.fetchedAt === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCachedWind(reading: WindReading) {
  try {
    localStorage.setItem(WIND_CACHE_KEY, JSON.stringify(reading));
  } catch {
    // Ignore storage errors
  }
}

export function formatWindSpeed(speedMs: number, unit: WindUnit): string {
  const value = unit === 'kts' ? speedMs * 1.94384 : speedMs;
  return `${value.toFixed(1)} ${unit === 'kts' ? 'kts' : 'm/s'}`;
}

export function formatCompass(deg: number): string {
  const dirs = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
  ];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export function useLocalWind() {
  const [wind, setWind] = useState<WindReading | null>(() => loadCachedWind());
  const [loading, setLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const fetchWind = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setStatusError('GPS unsupported');
      return;
    }

    setLoading(true);
    setStatusError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(
            4
          )}&longitude=${longitude.toFixed(
            4
          )}&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=ms`;

          const res = await fetch(url);
          if (!res.ok) throw new Error('Weather request failed');
          const data = (await res.json()) as {
            current?: {
              wind_speed_10m?: number;
              wind_direction_10m?: number;
              wind_gusts_10m?: number;
            };
          };

          const cur = data.current;
          if (!cur || typeof cur.wind_speed_10m !== 'number') {
            throw new Error('No wind data');
          }

          const reading: WindReading = {
            speedMs: cur.wind_speed_10m,
            gustsMs: typeof cur.wind_gusts_10m === 'number' ? cur.wind_gusts_10m : null,
            directionDeg: typeof cur.wind_direction_10m === 'number' ? cur.wind_direction_10m : 0,
            fetchedAt: Date.now(),
          };
          setWind(reading);
          saveCachedWind(reading);
          setStatusError(null);
        } catch {
          setStatusError(navigator.onLine ? 'Wind unavailable' : 'Offline');
        } finally {
          setLoading(false);
        }
      },
      (err) => {
        setLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setStatusError('Tap to allow location');
        } else {
          setStatusError('Location unavailable');
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 180000 }
    );
  }, []);

  useEffect(() => {
    fetchWind();
    const id = setInterval(fetchWind, REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [fetchWind]);

  return { wind, loading, statusError, refreshWind: fetchWind };
}
