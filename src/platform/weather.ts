import type {
  WeatherDailyItem,
  WeatherHourlyItem,
  WeatherSnapshot,
  WeatherWidgetData,
} from '../types';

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
    windDir?: string;
    windScale?: string;
    vis?: string;
    pressure?: string;
  };
}

interface QWeatherDailyResponse {
  code: string;
  daily?: Array<{
    fxDate?: string;
    tempMax: string;
    tempMin: string;
    iconDay?: string;
    textDay?: string;
    iconNight?: string;
    textNight?: string;
    precip?: string;
    uvIndex?: string;
    sunrise?: string;
    sunset?: string;
  }>;
}

interface QWeather24HResponse {
  code: string;
  hourly?: Array<{
    fxTime: string;
    temp: string;
    icon: string;
    text: string;
    pop?: string;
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
  if (!Array.isArray(cached.hourly) || !Array.isArray(cached.daily)) return false;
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

async function fetchDailyForecast(
  apiHost: string,
  apiKey: string,
  locationId: string
): Promise<QWeatherDailyResponse> {
  const sevenDayUrl = `https://${apiHost}/v7/weather/7d?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
  try {
    const res7 = await fetch(sevenDayUrl);
    if (res7.ok) {
      const data7 = (await res7.json()) as QWeatherDailyResponse;
      if (data7.code === '200' && Array.isArray(data7.daily) && data7.daily.length > 0) {
        return data7;
      }
    }
  } catch {
    // Fallback to 3d endpoint if 7d fails or is restricted
  }

  const threeDayUrl = `https://${apiHost}/v7/weather/3d?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
  const res3 = await fetch(threeDayUrl);
  if (!res3.ok) {
    throw new Error(`Weather daily API ${res3.status}`);
  }
  return (await res3.json()) as QWeatherDailyResponse;
}

async function fetchHourlyForecast(
  apiHost: string,
  apiKey: string,
  locationId: string
): Promise<WeatherHourlyItem[]> {
  try {
    const url = `https://${apiHost}/v7/weather/24h?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as QWeather24HResponse;
    if (data.code !== '200' || !Array.isArray(data.hourly)) return [];
    return data.hourly.slice(0, 12).map((h) => ({
      fxTime: h.fxTime,
      temp: h.temp,
      icon: h.icon,
      text: h.text,
      pop: h.pop,
    }));
  } catch {
    return [];
  }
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

  const [nowRes, dailyData, hourly] = await Promise.all([
    fetch(nowUrl),
    fetchDailyForecast(apiHost, apiKey, locationId),
    fetchHourlyForecast(apiHost, apiKey, locationId),
  ]);

  if (!nowRes.ok) {
    throw new Error(`Weather API ${nowRes.status}`);
  }

  const nowData = (await nowRes.json()) as QWeatherNowResponse;

  if (nowData.code !== '200' || dailyData.code !== '200' || !nowData.now || !dailyData.daily?.[0]) {
    throw new Error(`QWeather code ${nowData.code}/${dailyData.code}`);
  }

  const today = dailyData.daily[0];
  const daily: WeatherDailyItem[] = dailyData.daily
    .filter((d) => Boolean(d.fxDate))
    .slice(0, 7)
    .map((d) => ({
      fxDate: d.fxDate ?? '',
      tempMax: d.tempMax,
      tempMin: d.tempMin,
      iconDay: d.iconDay ?? nowData.now!.icon,
      textDay: d.textDay ?? nowData.now!.text,
      iconNight: d.iconNight,
      textNight: d.textNight,
      precip: d.precip,
      uvIndex: d.uvIndex,
      sunrise: d.sunrise,
      sunset: d.sunset,
    }));

  return {
    location: locationName,
    temp: nowData.now.temp,
    tempMax: today.tempMax,
    tempMin: today.tempMin,
    text: nowData.now.text,
    icon: nowData.now.icon,
    feelsLike: nowData.now.feelsLike,
    humidity: nowData.now.humidity,
    windDir: nowData.now.windDir,
    windScale: nowData.now.windScale,
    uvIndex: today.uvIndex,
    vis: nowData.now.vis,
    pressure: nowData.now.pressure,
    sunrise: today.sunrise,
    sunset: today.sunset,
    hourly,
    daily,
    updatedAt: Date.now(),
  };
}

export type WeatherIconKind =
  | 'sun'
  | 'moon'
  | 'partly-cloudy'
  | 'partly-cloudy-night'
  | 'cloud'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog';

export interface WeatherVisualTheme {
  kind: WeatherIconKind;
  gradient: string;
  glowColor: string;
  isNight: boolean;
}

const NIGHT_ICON_CODES = new Set([150, 151, 152, 153, 350, 351, 456, 457]);

function parseHmMinutes(hm?: string): number | null {
  if (!hm) return null;
  const parts = hm.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function isNightTime(
  iconCode?: string,
  sunrise?: string,
  sunset?: string,
  now = new Date()
): boolean {
  const code = Number(iconCode || '100');
  if (NIGHT_ICON_CODES.has(code)) return true;
  const riseMin = parseHmMinutes(sunrise);
  const setMin = parseHmMinutes(sunset);
  if (riseMin !== null && setMin !== null) {
    const curMin = now.getHours() * 60 + now.getMinutes();
    return curMin < riseMin || curMin >= setMin;
  }
  const hour = now.getHours();
  return hour >= 19 || hour < 6;
}

export function getWeatherIconKind(iconCode?: string, night = false): WeatherIconKind {
  const code = Number(iconCode || '100');
  if (code === 150) return 'moon';
  if (code === 151 || code === 152 || code === 153) return 'partly-cloudy-night';
  if (code === 100) return night ? 'moon' : 'sun';
  if (code === 101 || code === 102 || code === 103) {
    return night ? 'partly-cloudy-night' : 'partly-cloudy';
  }
  if (code === 104) return 'cloud';
  if (code === 302 || code === 303 || code === 304) return 'storm';
  if (code >= 300 && code < 400) return 'rain';
  if (code >= 400 && code < 500) return 'snow';
  if (code >= 500 && code < 600) return 'fog';
  return night ? 'partly-cloudy-night' : 'partly-cloudy';
}

export function getWeatherTheme(
  iconCode?: string,
  sunrise?: string,
  sunset?: string
): WeatherVisualTheme {
  const night = isNightTime(iconCode, sunrise, sunset);
  const kind = getWeatherIconKind(iconCode, night);

  switch (kind) {
    case 'sun':
      return {
        kind,
        isNight: false,
        gradient: 'linear-gradient(180deg, #1b6bc2 0%, #3088d8 48%, #5aa9eb 100%)',
        glowColor: 'rgba(255, 224, 130, 0.24)',
      };
    case 'moon':
      return {
        kind,
        isNight: true,
        gradient: 'linear-gradient(180deg, #0b1126 0%, #162348 52%, #243866 100%)',
        glowColor: 'rgba(147, 197, 253, 0.16)',
      };
    case 'partly-cloudy':
      return {
        kind,
        isNight: false,
        gradient: 'linear-gradient(180deg, #2768ad 0%, #4481be 50%, #6ea1cf 100%)',
        glowColor: 'rgba(255, 255, 255, 0.2)',
      };
    case 'partly-cloudy-night':
      return {
        kind,
        isNight: true,
        gradient: 'linear-gradient(180deg, #121b33 0%, #202e50 55%, #314369 100%)',
        glowColor: 'rgba(186, 210, 255, 0.14)',
      };
    case 'cloud':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #1d2536 0%, #2b3549 55%, #3d495e 100%)'
          : 'linear-gradient(180deg, #4b627a 0%, #627a93 52%, #7d94ab 100%)',
        glowColor: 'rgba(226, 232, 240, 0.14)',
      };
    case 'storm':
      return {
        kind,
        isNight: true,
        gradient: 'linear-gradient(180deg, #1b2234 0%, #2a334a 52%, #3d4862 100%)',
        glowColor: 'rgba(167, 139, 250, 0.18)',
      };
    case 'rain':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #1a2638 0%, #27374f 55%, #374a64 100%)'
          : 'linear-gradient(180deg, #324a63 0%, #45607c 52%, #5e7994 100%)',
        glowColor: 'rgba(125, 211, 252, 0.14)',
      };
    case 'snow':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #1f2b42 0%, #2f405e 55%, #445879 100%)'
          : 'linear-gradient(180deg, #567696 0%, #7191b0 52%, #92aec9 100%)',
        glowColor: 'rgba(241, 245, 249, 0.2)',
      };
    case 'fog':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #27303d 0%, #374252 55%, #495668 100%)'
          : 'linear-gradient(180deg, #5d6a78 0%, #73808e 52%, #8e9aa7 100%)',
        glowColor: 'rgba(226, 232, 240, 0.16)',
      };
  }
}

const TEMP_COLOR_STOPS: Array<{ temp: number; color: string }> = [
  { temp: -10, color: '#3b82f6' },
  { temp: 5, color: '#38bdf8' },
  { temp: 15, color: '#4ade80' },
  { temp: 22, color: '#facc15' },
  { temp: 30, color: '#fb923c' },
  { temp: 38, color: '#f87171' },
];

function tempToColor(temp: number): string {
  if (temp <= TEMP_COLOR_STOPS[0].temp) return TEMP_COLOR_STOPS[0].color;
  const last = TEMP_COLOR_STOPS[TEMP_COLOR_STOPS.length - 1];
  if (temp >= last.temp) return last.color;
  for (let i = 0; i < TEMP_COLOR_STOPS.length - 1; i++) {
    const a = TEMP_COLOR_STOPS[i];
    const b = TEMP_COLOR_STOPS[i + 1];
    if (temp >= a.temp && temp <= b.temp) {
      const ratio = (temp - a.temp) / (b.temp - a.temp);
      return ratio < 0.5 ? a.color : b.color;
    }
  }
  return '#facc15';
}

export function getAppleTempBarStyle(
  dayMin: number,
  dayMax: number,
  weekMin: number,
  weekMax: number,
  currentTemp?: number
): {
  leftPct: number;
  widthPct: number;
  gradient: string;
  dotPct: number | null;
} {
  const span = Math.max(1, weekMax - weekMin);
  const rawLeft = ((dayMin - weekMin) / span) * 100;
  const rawRight = ((dayMax - weekMin) / span) * 100;
  const leftPct = Math.max(0, Math.min(92, rawLeft));
  const widthPct = Math.max(8, Math.min(100 - leftPct, rawRight - leftPct));

  const startColor = tempToColor(dayMin);
  const midColor = tempToColor((dayMin + dayMax) / 2);
  const endColor = tempToColor(dayMax);
  const gradient = `linear-gradient(90deg, ${startColor} 0%, ${midColor} 50%, ${endColor} 100%)`;

  let dotPct: number | null = null;
  if (typeof currentTemp === 'number' && Number.isFinite(currentTemp)) {
    const clamped = Math.max(dayMin, Math.min(dayMax, currentTemp));
    const ratio = ((clamped - weekMin) / span) * 100;
    dotPct = Math.max(leftPct + 2, Math.min(leftPct + widthPct - 2, ratio));
  }

  return { leftPct, widthPct, gradient, dotPct };
}
