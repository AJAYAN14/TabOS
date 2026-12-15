import type { WeatherSnapshot, WeatherWidgetData } from '../types';

export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

export interface WeatherCityOption {
  id: string;
  name: string;
  adm1: string;
  adm2: string;
}

export interface WeatherCredentials {
  apiHost?: string;
  apiKey?: string;
}

interface QWeatherNowResponse {
  code: string;
  now?: {
    temp: string;
    text: string;
    icon: string;
    feelsLike: string;
    humidity: string;
  };
}

interface QWeather3DResponse {
  code: string;
  daily?: Array<{
    tempMax: string;
    tempMin: string;
  }>;
}

interface QWeatherGeoResponse {
  code: string;
  location?: WeatherCityOption[];
}

function normalizeHost(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

export function resolveWeatherCredentials(override?: WeatherCredentials): {
  apiHost: string;
  apiKey: string;
} {
  const envHost = (import.meta.env.VITE_QWEATHER_API_HOST as string | undefined) ?? '';
  const envKey = (import.meta.env.VITE_QWEATHER_API_KEY as string | undefined) ?? '';
  return {
    apiHost: normalizeHost(override?.apiHost?.trim() || envHost),
    apiKey: (override?.apiKey?.trim() || envKey).trim(),
  };
}

export function isWeatherCacheFresh(cached?: WeatherSnapshot | null): boolean {
  if (!cached || typeof cached.updatedAt !== 'number') return false;
  return Date.now() - cached.updatedAt < WEATHER_CACHE_TTL_MS;
}

function getBrowserGeolocation(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        timeout: 5000,
        maximumAge: 300_000,
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function searchWeatherCities(
  query: string,
  override?: WeatherCredentials
): Promise<WeatherCityOption[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const { apiHost, apiKey } = resolveWeatherCredentials(override);
  if (!apiHost || !apiKey) {
    throw new Error('MISSING_CONFIG');
  }
  const url = `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(trimmed)}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Geo API ${res.status}`);
  }
  const payload = (await res.json()) as QWeatherGeoResponse;
  if (payload.code !== '200' || !Array.isArray(payload.location)) {
    return [];
  }
  return payload.location;
}

export async function fetchWeatherSnapshot(
  config: Pick<
    WeatherWidgetData,
    'locationMode' | 'customLocationId' | 'customLocationName' | 'apiHost' | 'apiKey'
  >
): Promise<WeatherSnapshot> {
  const { apiHost, apiKey } = resolveWeatherCredentials({
    apiHost: config.apiHost,
    apiKey: config.apiKey,
  });
  if (!apiHost || !apiKey) {
    throw new Error('MISSING_CONFIG');
  }

  let locationId = '';
  let locationName = '';

  if (config.locationMode === 'custom' && config.customLocationId && config.customLocationName) {
    locationId = config.customLocationId;
    locationName = config.customLocationName;
  } else {
    try {
      const pos = await getBrowserGeolocation();
      const coord = `${pos.coords.longitude.toFixed(2)},${pos.coords.latitude.toFixed(2)}`;
      const geoUrl = `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(coord)}&key=${encodeURIComponent(apiKey)}`;
      const geoRes = await fetch(geoUrl);
      if (geoRes.ok) {
        const geoData = (await geoRes.json()) as QWeatherGeoResponse;
        const first = geoData.code === '200' ? geoData.location?.[0] : undefined;
        if (first) {
          locationId = first.id;
          locationName = first.name || first.adm2 || first.adm1;
        }
      }
    } catch {
      // Fall back to Beijing when geolocation is denied or times out
    }
    if (!locationId) {
      locationId = '101010100';
      locationName = '北京';
    }
  }

  const nowUrl = `https://${apiHost}/v7/weather/now?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
  const dailyUrl = `https://${apiHost}/v7/weather/3d?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;

  const [nowRes, dailyRes] = await Promise.all([fetch(nowUrl), fetch(dailyUrl)]);
  if (!nowRes.ok || !dailyRes.ok) {
    throw new Error(`Weather API ${nowRes.status}/${dailyRes.status}`);
  }

  const nowData = (await nowRes.json()) as QWeatherNowResponse;
  const dailyData = (await dailyRes.json()) as QWeather3DResponse;

  if (nowData.code !== '200' || dailyData.code !== '200' || !nowData.now || !dailyData.daily?.[0]) {
    throw new Error(`QWeather code ${nowData.code}/${dailyData.code}`);
  }

  const today = dailyData.daily[0];
  return {
    location: locationName,
    temp: nowData.now.temp,
    tempMax: today.tempMax,
    tempMin: today.tempMin,
    text: nowData.now.text,
    icon: nowData.now.icon,
    feelsLike: nowData.now.feelsLike,
    humidity: nowData.now.humidity,
    updatedAt: Date.now(),
  };
}

export type WeatherIconKind =
  | 'sun'
  | 'moon'
  | 'partly-cloudy'
  | 'cloud'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog';

export interface WeatherVisualTheme {
  kind: WeatherIconKind;
  gradient: string;
}

export function getWeatherTheme(iconCode?: string): WeatherVisualTheme {
  const code = Number(iconCode || '100');
  if (code === 100) {
    return {
      kind: 'sun',
      gradient: 'linear-gradient(145deg, #3b82f6 0%, #2563eb 55%, #1d4ed8 100%)',
    };
  }
  if (code === 150 || code === 151 || code === 152 || code === 153) {
    return {
      kind: 'moon',
      gradient: 'linear-gradient(145deg, #1e293b 0%, #312e81 100%)',
    };
  }
  if (code === 101 || code === 102 || code === 103) {
    return {
      kind: 'partly-cloudy',
      gradient: 'linear-gradient(145deg, #38bdf8 0%, #2563eb 100%)',
    };
  }
  if (code === 104) {
    return {
      kind: 'cloud',
      gradient: 'linear-gradient(145deg, #64748b 0%, #475569 100%)',
    };
  }
  if (code === 302 || code === 303 || code === 304) {
    return {
      kind: 'storm',
      gradient: 'linear-gradient(145deg, #334155 0%, #4c1d95 100%)',
    };
  }
  if (code >= 300 && code < 400) {
    return {
      kind: 'rain',
      gradient: 'linear-gradient(145deg, #0284c7 0%, #1e3a8a 100%)',
    };
  }
  if (code >= 400 && code < 500) {
    return {
      kind: 'snow',
      gradient: 'linear-gradient(145deg, #60a5fa 0%, #6366f1 100%)',
    };
  }
  if (code >= 500 && code < 600) {
    return {
      kind: 'fog',
      gradient: 'linear-gradient(145deg, #6b7280 0%, #374151 100%)',
    };
  }
  return {
    kind: 'partly-cloudy',
    gradient: 'linear-gradient(145deg, #38bdf8 0%, #2563eb 100%)',
  };
}
