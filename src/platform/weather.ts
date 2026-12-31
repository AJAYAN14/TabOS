import type {
  WeatherAlertItem,
  WeatherClimateAverages,
  WeatherDailyItem,
  WeatherHourlyItem,
  WeatherMinutelyData,
  WeatherMonthlyAverage,
  WeatherSnapshot,
  WeatherWidgetData,
} from '../types';
import { isZhLang, type SupportedLang } from '../i18n/types';

export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
const CLIMATE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface OpenMeteoArchiveResponse {
  daily?: {
    time?: string[];
    temperature_2m_max?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
    precipitation_sum?: Array<number | null>;
  };
}

function getTodayMonthDayKey(now = new Date()): string {
  return `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function isClimateAverageFresh(
  avg?: WeatherClimateAverages | null,
  now = new Date()
): boolean {
  if (!avg || typeof avg.updatedAt !== 'number') return false;
  if (!Array.isArray(avg.monthly) || avg.monthly.length !== 12) return false;
  if (avg.dayKey !== getTodayMonthDayKey(now)) return false;
  return Date.now() - avg.updatedAt < CLIMATE_CACHE_TTL_MS;
}

async function fetchClimateAverages(
  coord?: string,
  existing?: WeatherClimateAverages | null
): Promise<WeatherClimateAverages | undefined> {
  if (isClimateAverageFresh(existing)) return existing!;
  if (!coord) return undefined;
  const parts = coord.split(',');
  if (parts.length !== 2) return undefined;
  const lon = Number(parts[0]);
  const lat = Number(parts[1]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return undefined;

  const now = new Date();
  const endYear = now.getFullYear() - 1;
  const startYear = endYear - 9;
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${encodeURIComponent(
    lat.toFixed(2)
  )}&longitude=${encodeURIComponent(
    lon.toFixed(2)
  )}&start_date=${startYear}-01-01&end_date=${endYear}-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;

  try {
    const res = await fetch(url);
    if (!res.ok) return existing ?? undefined;
    const data = (await res.json()) as OpenMeteoArchiveResponse;
    const times = data.daily?.time;
    const maxArr = data.daily?.temperature_2m_max;
    const minArr = data.daily?.temperature_2m_min;
    const precipArr = data.daily?.precipitation_sum;
    if (
      !Array.isArray(times) ||
      !Array.isArray(maxArr) ||
      !Array.isArray(minArr) ||
      times.length < 300
    ) {
      return existing ?? undefined;
    }

    const targetMonth = now.getMonth() + 1;
    const targetDay = now.getDate();
    const targetMs = Date.UTC(2024, targetMonth - 1, targetDay);

    let dayHighSum = 0;
    let dayLowSum = 0;
    let dayPrecipSum = 0;
    let dayCount = 0;
    let rangeMin = Number.POSITIVE_INFINITY;
    let rangeMax = Number.NEGATIVE_INFINITY;

    const monthStats = Array.from({ length: 12 }, () => ({
      highSum: 0,
      lowSum: 0,
      tempCount: 0,
      precipSum: 0,
      years: new Set<number>(),
    }));

    for (let i = 0; i < times.length; i += 1) {
      const ds = times[i];
      const match = ds.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) continue;
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const mx = maxArr[i];
      const mn = minArr[i];
      const pr = precipArr?.[i];
      if (month < 1 || month > 12) continue;

      const ms = monthStats[month - 1];
      if (typeof mx === 'number' && Number.isFinite(mx) && typeof mn === 'number' && Number.isFinite(mn)) {
        ms.highSum += mx;
        ms.lowSum += mn;
        ms.tempCount += 1;

        const curRefMs = Date.UTC(2024, month - 1, day);
        let diffDays = Math.abs(Math.round((curRefMs - targetMs) / 86_400_000));
        if (diffDays > 183) diffDays = 366 - diffDays;
        if (diffDays <= 3) {
          dayHighSum += mx;
          dayLowSum += mn;
          dayPrecipSum += typeof pr === 'number' && Number.isFinite(pr) ? pr : 0;
          dayCount += 1;
          if (mn < rangeMin) rangeMin = mn;
          if (mx > rangeMax) rangeMax = mx;
        }
      }
      if (typeof pr === 'number' && Number.isFinite(pr)) {
        ms.precipSum += pr;
        ms.years.add(year);
      }
    }

    if (dayCount === 0) return existing ?? undefined;

    const monthly: WeatherMonthlyAverage[] = monthStats.map((ms, idx) => ({
      month: idx + 1,
      avgHigh: ms.tempCount > 0 ? Math.round(ms.highSum / ms.tempCount) : 0,
      avgLow: ms.tempCount > 0 ? Math.round(ms.lowSum / ms.tempCount) : 0,
      avgPrecip: ms.years.size > 0 ? Math.round(ms.precipSum / ms.years.size) : 0,
    }));

    return {
      updatedAt: Date.now(),
      dayKey: getTodayMonthDayKey(now),
      yearsSpan: `${startYear}–${endYear}`,
      todayAvgHigh: Math.round(dayHighSum / dayCount),
      todayAvgLow: Math.round(dayLowSum / dayCount),
      todayRangeMin: Math.round(Number.isFinite(rangeMin) ? rangeMin : dayLowSum / dayCount),
      todayRangeMax: Math.round(Number.isFinite(rangeMax) ? rangeMax : dayHighSum / dayCount),
      todayAvgPrecip: Math.round((dayPrecipSum / dayCount) * 10) / 10,
      monthly,
    };
  } catch {
    return existing ?? undefined;
  }
}

export interface WeatherCityOption {
  id: string;
  name: string;
  adm1: string;
  adm2: string;
  lon?: string;
  lat?: string;
}

export interface WeatherCredentials {
  apiHost?: string;
  apiKey?: string;
}

interface QWeatherNowResponse {
  code: string;
  fxLink?: string;
  now?: {
    temp: string;
    text: string;
    icon: string;
    feelsLike: string;
    humidity: string;
    dew?: string;
    precip?: string;
    windDir?: string;
    windScale?: string;
    windSpeed?: string;
    wind360?: string;
    vis?: string;
    pressure?: string;
  };
}

interface QWeatherAirNowResponse {
  code: string;
  now?: {
    aqi?: string;
    category?: string;
    primary?: string;
    pm2p5?: string;
    pm10?: string;
    no2?: string;
    so2?: string;
    co?: string;
    o3?: string;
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
    moonrise?: string;
    moonset?: string;
    moonPhase?: string;
    windScaleDay?: string;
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
    wind360?: string;
    windDir?: string;
    windScale?: string;
    windSpeed?: string;
    humidity?: string;
    precip?: string;
    pressure?: string;
    dew?: string;
  }>;
}

interface QWeatherWarningResponse {
  code: string;
  fxLink?: string;
  warning?: Array<{
    id?: string;
    sender?: string;
    pubTime?: string;
    title?: string;
    startTime?: string;
    endTime?: string;
    status?: string;
    level?: string;
    severity?: string;
    severityColor?: string;
    typeName?: string;
    text?: string;
  }>;
}

interface QWeatherGeoResponse {
  code: string;
  location?: WeatherCityOption[];
}

interface QWeatherMinutelyResponse {
  code: string;
  updateTime?: string;
  summary?: string;
  minutely?: Array<{
    fxTime: string;
    precip: string;
    type?: string;
  }>;
}

function formatCoord(lon?: string | number, lat?: string | number): string | undefined {
  const lonNum = Number(lon);
  const latNum = Number(lat);
  if (!Number.isFinite(lonNum) || !Number.isFinite(latNum)) return undefined;
  return `${lonNum.toFixed(2)},${latNum.toFixed(2)}`;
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
  if (cached.hourly.length > 0) {
    const sample = cached.hourly[0];
    if (
      sample.windSpeed === undefined &&
      sample.humidity === undefined &&
      sample.pressure === undefined
    ) {
      return false;
    }
  }
  if (cached.aqi && !cached.aqiPollutants) {
    return false;
  }
  if (cached.alerts && cached.alerts.length > 0 && !cached.alertFxLink && !cached.fxLink) {
    return false;
  }
  return Date.now() - cached.updatedAt < WEATHER_CACHE_TTL_MS;
}

const FALLBACK_BEIJING_ID = '101010100';
const FALLBACK_BEIJING_NAME = '北京';
const FALLBACK_BEIJING_COORD = '116.41,39.90';

const HIGH_ACCURACY_THRESHOLD_METERS = 2_000;

function getBrowserGeolocation(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }

    if (typeof navigator.geolocation.watchPosition !== 'function') {
      try {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 8_000,
          maximumAge: 0,
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    let settled = false;
    let bestPos: GeolocationPosition | null = null;
    let watchId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          // ignore
        }
        watchId = null;
      }
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const finishResolve = (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(pos);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    timerId = setTimeout(() => {
      if (bestPos) {
        finishResolve(bestPos);
      } else {
        finishReject(new Error('Geolocation timeout'));
      }
    }, 8_000);

    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : Infinity;
          const bestAcc =
            bestPos && Number.isFinite(bestPos.coords.accuracy)
              ? bestPos.coords.accuracy
              : Infinity;
          if (!bestPos || acc < bestAcc) {
            bestPos = pos;
          }
          if (acc <= HIGH_ACCURACY_THRESHOLD_METERS) {
            finishResolve(pos);
          }
        },
        (err) => {
          if (bestPos) {
            finishResolve(bestPos);
          } else {
            finishReject(err);
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 8_000,
          maximumAge: 0,
        }
      );
    } catch (err) {
      finishReject(err);
    }
  });
}

async function lookupCityByCoord(
  apiHost: string,
  apiKey: string,
  coord: string
): Promise<{ id: string; name: string; coord: string } | null> {
  try {
    const geoUrl = `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(coord)}&key=${encodeURIComponent(apiKey)}`;
    const geoRes = await fetch(geoUrl);
    if (!geoRes.ok) return null;
    const geoData = (await geoRes.json()) as QWeatherGeoResponse;
    const first = geoData.code === '200' ? geoData.location?.[0] : undefined;
    if (!first) return null;
    return {
      id: first.id,
      name: first.name || first.adm2 || first.adm1,
      coord: formatCoord(first.lon, first.lat) ?? coord,
    };
  } catch {
    return null;
  }
}

async function fetchAirNow(
  apiHost: string,
  apiKey: string,
  locationId: string
): Promise<
  | {
      aqi: string;
      category?: string;
      primary?: string;
      pollutants?: {
        pm2p5?: string;
        pm10?: string;
        no2?: string;
        so2?: string;
        co?: string;
        o3?: string;
      };
    }
  | undefined
> {
  try {
    const url = `https://${apiHost}/v7/air/now?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const data = (await res.json()) as QWeatherAirNowResponse;
    if (data.code !== '200' || !data.now?.aqi) return undefined;
    return {
      aqi: data.now.aqi,
      category: data.now.category,
      primary: data.now.primary && data.now.primary !== 'NA' ? data.now.primary : undefined,
      pollutants: {
        pm2p5: data.now.pm2p5,
        pm10: data.now.pm10,
        no2: data.now.no2,
        so2: data.now.so2,
        co: data.now.co,
        o3: data.now.o3,
      },
    };
  } catch {
    return undefined;
  }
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
    return data.hourly.slice(0, 24).map((h) => ({
      fxTime: h.fxTime,
      temp: h.temp,
      icon: h.icon,
      text: h.text,
      pop: h.pop,
      wind360: h.wind360,
      windDir: h.windDir,
      windScale: h.windScale,
      windSpeed: h.windSpeed,
      humidity: h.humidity,
      precip: h.precip,
      pressure: h.pressure,
      dew: h.dew,
    }));
  } catch {
    return [];
  }
}

async function fetchWeatherWarnings(
  apiHost: string,
  apiKey: string,
  locationId: string
): Promise<{ items: WeatherAlertItem[]; fxLink?: string } | undefined> {
  try {
    const url = `https://${apiHost}/v7/warning/now?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const data = (await res.json()) as QWeatherWarningResponse;
    if (data.code !== '200' || !Array.isArray(data.warning) || data.warning.length === 0) {
      return undefined;
    }
    const items = data.warning
      .filter((w) => Boolean(w.title && w.text))
      .slice(0, 5)
      .map((w, idx) => ({
        id: w.id || `${locationId}-warn-${idx}`,
        sender: w.sender,
        pubTime: w.pubTime,
        title: w.title ?? '',
        startTime: w.startTime,
        endTime: w.endTime,
        status: w.status,
        level: w.level,
        severity: w.severity,
        severityColor: w.severityColor,
        typeName: w.typeName,
        text: w.text ?? '',
      }));
    if (items.length === 0) return undefined;
    return { items, fxLink: data.fxLink };
  } catch {
    return undefined;
  }
}

function extractIsoOffset(iso?: string): string | undefined {
  if (!iso) return undefined;
  const match = iso.match(/([+-]\d{2}:\d{2}|Z)$/);
  if (!match) return undefined;
  return match[1] === 'Z' ? '+00:00' : match[1];
}

export function formatCityLocalClock(utcOffset?: string, nowMs = Date.now()): string {
  if (!utcOffset) {
    const d = new Date(nowMs);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const m = utcOffset.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!m) {
    const d = new Date(nowMs);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const sign = m[1] === '-' ? -1 : 1;
  const offsetMin = sign * (Number(m[2]) * 60 + Number(m[3]));
  const shifted = new Date(nowMs + offsetMin * 60_000);
  return `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(shifted.getUTCMinutes()).padStart(2, '0')}`;
}

export type PressureTrend = 'rising' | 'falling' | 'steady';

export function computePressureTrend(hourly?: WeatherHourlyItem[]): PressureTrend | null {
  if (!hourly || hourly.length < 4) return null;
  const pts = hourly
    .slice(0, 6)
    .map((h) => Number(h.pressure))
    .filter((v) => Number.isFinite(v));
  if (pts.length < 3) return null;
  const delta = pts[pts.length - 1] - pts[0];
  if (delta >= 1.5) return 'rising';
  if (delta <= -1.5) return 'falling';
  return 'steady';
}

async function fetchMinutelyForecast(
  apiHost: string,
  apiKey: string,
  coord?: string
): Promise<WeatherMinutelyData | undefined> {
  if (!coord) return undefined;
  try {
    const url = `https://${apiHost}/v7/minutely/5m?location=${encodeURIComponent(coord)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const data = (await res.json()) as QWeatherMinutelyResponse;
    if (data.code !== '200' || !Array.isArray(data.minutely) || data.minutely.length === 0) {
      return undefined;
    }
    return {
      summary: data.summary ?? '',
      updateTime: data.updateTime,
      items: data.minutely.slice(0, 24).map((m) => ({
        fxTime: m.fxTime,
        precip: m.precip,
        type: m.type,
      })),
    };
  } catch {
    return undefined;
  }
}

async function resolveCityCoordById(
  apiHost: string,
  apiKey: string,
  locationId: string
): Promise<string | undefined> {
  try {
    const geoUrl = `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(geoUrl);
    if (!res.ok) return undefined;
    const data = (await res.json()) as QWeatherGeoResponse;
    const first = data.code === '200' ? data.location?.[0] : undefined;
    return first ? formatCoord(first.lon, first.lat) : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchWeatherSnapshot(
  config: Pick<
    WeatherWidgetData,
    'locationMode' | 'customLocationId' | 'customLocationName' | 'apiHost' | 'apiKey'
  > & { coord?: string; existingClimate?: WeatherClimateAverages | null }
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
  let locationCoord = config.coord;
  let isFallbackLocation = false;

  if (config.locationMode === 'custom' && config.customLocationId && config.customLocationName) {
    locationId = config.customLocationId;
    locationName = config.customLocationName;
    if (!locationCoord) {
      locationCoord = await resolveCityCoordById(apiHost, apiKey, locationId);
    }
  } else {
    const hasCachedRealCoord = Boolean(config.coord && config.coord !== FALLBACK_BEIJING_COORD);
    try {
      const pos = await getBrowserGeolocation();
      const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : Infinity;
      const isLowAccuracy = acc > HIGH_ACCURACY_THRESHOLD_METERS;
      if (!isLowAccuracy || !hasCachedRealCoord) {
        const coord = formatCoord(pos.coords.longitude, pos.coords.latitude);
        if (coord) {
          locationCoord = coord;
          const resolved = await lookupCityByCoord(apiHost, apiKey, coord);
          if (resolved) {
            locationId = resolved.id;
            locationName = resolved.name;
            locationCoord = resolved.coord;
          }
        }
      }
    } catch {
      // Fall back to last real coordinate before defaulting to Beijing
    }
    if (!locationId && hasCachedRealCoord && config.coord) {
      const fallbackReal = await lookupCityByCoord(apiHost, apiKey, config.coord);
      if (fallbackReal) {
        locationId = fallbackReal.id;
        locationName = fallbackReal.name;
        locationCoord = fallbackReal.coord;
      }
    }
    if (!locationId) {
      locationId = FALLBACK_BEIJING_ID;
      locationName = FALLBACK_BEIJING_NAME;
      locationCoord = FALLBACK_BEIJING_COORD;
      isFallbackLocation = true;
    }
  }

  const nowUrl = `https://${apiHost}/v7/weather/now?location=${encodeURIComponent(locationId)}&key=${encodeURIComponent(apiKey)}`;

  const [nowRes, dailyData, hourly, minutely, airNow, alerts, climateAverages] = await Promise.all([
    fetch(nowUrl),
    fetchDailyForecast(apiHost, apiKey, locationId),
    fetchHourlyForecast(apiHost, apiKey, locationId),
    fetchMinutelyForecast(apiHost, apiKey, locationCoord),
    fetchAirNow(apiHost, apiKey, locationId),
    fetchWeatherWarnings(apiHost, apiKey, locationId),
    fetchClimateAverages(locationCoord, config.existingClimate),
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
      moonrise: d.moonrise,
      moonset: d.moonset,
      moonPhase: d.moonPhase,
      windScaleDay: d.windScaleDay,
    }));

  return {
    location: locationName,
    coord: locationCoord,
    temp: nowData.now.temp,
    tempMax: today.tempMax,
    tempMin: today.tempMin,
    text: nowData.now.text,
    icon: nowData.now.icon,
    feelsLike: nowData.now.feelsLike,
    humidity: nowData.now.humidity,
    dew: nowData.now.dew,
    precip: today.precip ?? nowData.now.precip,
    windDir: nowData.now.windDir,
    windScale: nowData.now.windScale,
    windSpeed: nowData.now.windSpeed,
    wind360: nowData.now.wind360,
    uvIndex: today.uvIndex,
    vis: nowData.now.vis,
    pressure: nowData.now.pressure,
    sunrise: today.sunrise,
    sunset: today.sunset,
    moonrise: today.moonrise,
    moonset: today.moonset,
    moonPhase: today.moonPhase,
    aqi: airNow?.aqi,
    aqiCategory: airNow?.category,
    aqiPrimary: airNow?.primary,
    aqiPollutants: airNow?.pollutants,
    hourly,
    daily,
    minutely,
    alerts: alerts?.items,
    alertFxLink: alerts?.fxLink,
    fxLink: nowData.fxLink,
    climateAverages,
    utcOffset: extractIsoOffset(hourly[0]?.fxTime),
    isFallbackLocation,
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
  | 'fog'
  | 'haze'
  | 'dust';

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
  if (code === 502 || code === 511 || code === 512 || code === 513) return 'haze';
  if (code === 503 || code === 504 || code === 507 || code === 508) return 'dust';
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
        gradient: 'linear-gradient(180deg, #005aff 0%, #2b79fb 50%, #5d95fb 100%)',
        glowColor: 'rgba(255, 224, 130, 0.16)',
      };
    case 'moon':
      return {
        kind,
        isNight: true,
        gradient: 'linear-gradient(180deg, #0b1b3f 0%, #1a2f59 52%, #2c4374 100%)',
        glowColor: 'rgba(147, 197, 253, 0.14)',
      };
    case 'partly-cloudy':
      return {
        kind,
        isNight: false,
        gradient: 'linear-gradient(180deg, #2764c8 0%, #4d85d2 50%, #7aa3da 100%)',
        glowColor: 'rgba(255, 255, 255, 0.14)',
      };
    case 'partly-cloudy-night':
      return {
        kind,
        isNight: true,
        gradient: 'linear-gradient(180deg, #162139 0%, #263452 54%, #3b4a69 100%)',
        glowColor: 'rgba(186, 210, 255, 0.12)',
      };
    case 'cloud':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #1e2531 0%, #2f3848 54%, #464f5e 100%)'
          : 'linear-gradient(180deg, #516d89 0%, #6d88a3 52%, #8ca1b8 100%)',
        glowColor: 'rgba(226, 232, 240, 0.12)',
      };
    case 'storm':
      return {
        kind,
        isNight: true,
        gradient: 'linear-gradient(180deg, #181a26 0%, #26293b 52%, #363a50 100%)',
        glowColor: 'rgba(167, 139, 250, 0.16)',
      };
    case 'rain':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #1b2330 0%, #2a3444 54%, #3b4555 100%)'
          : 'linear-gradient(180deg, #3c5067 0%, #546980 52%, #728497 100%)',
        glowColor: 'rgba(138, 212, 255, 0.12)',
      };
    case 'snow':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #233044 0%, #374861 54%, #506177 100%)'
          : 'linear-gradient(180deg, #627fa0 0%, #7e98b6 52%, #a0b4c9 100%)',
        glowColor: 'rgba(241, 245, 249, 0.16)',
      };
    case 'fog':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #272d36 0%, #39404b 54%, #4f5762 100%)'
          : 'linear-gradient(180deg, #637381 0%, #7c8b97 52%, #9aa7b2 100%)',
        glowColor: 'rgba(226, 232, 240, 0.14)',
      };
    case 'haze':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #30291D 0%, #453A28 54%, #5D4E35 100%)'
          : 'linear-gradient(180deg, #72613D 0%, #8E7A4E 52%, #B09866 100%)',
        glowColor: night ? 'rgba(232, 196, 112, 0.16)' : 'rgba(245, 214, 130, 0.22)',
      };
    case 'dust':
      return {
        kind,
        isNight: night,
        gradient: night
          ? 'linear-gradient(180deg, #352414 0%, #4B331C 54%, #664526 100%)'
          : 'linear-gradient(180deg, #7E5831 0%, #A0703E 52%, #C48E52 100%)',
        glowColor: night ? 'rgba(232, 162, 88, 0.16)' : 'rgba(255, 198, 122, 0.24)',
      };
  }
}

const TEMP_COLOR_STOPS: Array<{ temp: number; rgb: [number, number, number] }> = [
  { temp: -8, rgb: [90, 200, 250] },
  { temp: 5, rgb: [100, 210, 255] },
  { temp: 15, rgb: [165, 227, 122] },
  { temp: 24, rgb: [255, 214, 10] },
  { temp: 32, rgb: [255, 159, 10] },
  { temp: 39, rgb: [255, 105, 97] },
];

function formatRgb([r, g, b]: [number, number, number]): string {
  return `rgb(${r}, ${g}, ${b})`;
}

function tempToColor(temp: number): string {
  if (temp <= TEMP_COLOR_STOPS[0].temp) return formatRgb(TEMP_COLOR_STOPS[0].rgb);
  const last = TEMP_COLOR_STOPS[TEMP_COLOR_STOPS.length - 1];
  if (temp >= last.temp) return formatRgb(last.rgb);
  for (let i = 0; i < TEMP_COLOR_STOPS.length - 1; i++) {
    const a = TEMP_COLOR_STOPS[i];
    const b = TEMP_COLOR_STOPS[i + 1];
    if (temp >= a.temp && temp <= b.temp) {
      const ratio = (temp - a.temp) / (b.temp - a.temp);
      const rgb: [number, number, number] = [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * ratio),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * ratio),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * ratio),
      ];
      return formatRgb(rgb);
    }
  }
  return formatRgb(TEMP_COLOR_STOPS[3].rgb);
}

export interface SunCycleState {
  sunrise: string;
  sunset: string;
  nextEvent: 'sunrise' | 'sunset';
  minutesUntil: number;
  isDaytime: boolean;
  curveU: number;
}

export function getSunCycleState(
  sunrise?: string,
  sunset?: string,
  nextSunrise?: string,
  now = new Date()
): SunCycleState | null {
  const riseMin = parseHmMinutes(sunrise);
  const setMin = parseHmMinutes(sunset);
  if (riseMin === null || setMin === null || setMin <= riseMin || !sunrise || !sunset) {
    return null;
  }

  const curMin = now.getHours() * 60 + now.getMinutes();

  if (curMin >= riseMin && curMin < setMin) {
    const daySpan = Math.max(1, setMin - riseMin);
    const dayProgress = (curMin - riseMin) / daySpan;
    return {
      sunrise,
      sunset,
      nextEvent: 'sunset',
      minutesUntil: setMin - curMin,
      isDaytime: true,
      curveU: 0.25 + dayProgress * 0.5,
    };
  }

  if (curMin < riseMin) {
    const nightSpan = Math.max(1, 1440 - setMin + riseMin);
    const nightProgress = (1440 - setMin + curMin) / nightSpan;
    const curveU = nightProgress < 0.5 ? 0.75 + nightProgress * 0.5 : (nightProgress - 0.5) * 0.5;
    return {
      sunrise,
      sunset,
      nextEvent: 'sunrise',
      minutesUntil: riseMin - curMin,
      isDaytime: false,
      curveU,
    };
  }

  const targetRiseMin = parseHmMinutes(nextSunrise) ?? riseMin;
  const nightSpan = Math.max(1, 1440 - setMin + targetRiseMin);
  const nightProgress = (curMin - setMin) / nightSpan;
  const curveU = nightProgress < 0.5 ? 0.75 + nightProgress * 0.5 : (nightProgress - 0.5) * 0.5;
  return {
    sunrise,
    sunset,
    nextEvent: 'sunrise',
    minutesUntil: 1440 - curMin + targetRiseMin,
    isDaytime: false,
    curveU,
  };
}

export function formatSunCountdown(
  minutesUntil: number,
  lang: SupportedLang,
  labels: { soon: string; min: string; hr: string }
): string {
  const safeMin = Math.max(0, Math.round(minutesUntil));
  if (safeMin <= 1) return labels.soon;
  if (safeMin < 60) {
    return isZhLang(lang) ? `${safeMin}${labels.min}` : `in ${safeMin} ${labels.min}`;
  }
  const hours = Math.max(1, Math.round(safeMin / 60));
  return isZhLang(lang) ? `${hours}${labels.hr}` : `in ${hours} ${labels.hr}`;
}

export type HourlyTimelineEntry =
  | { kind: 'hour'; item: WeatherHourlyItem; isNow: boolean; ts: number }
  | { kind: 'sun'; event: 'sunrise' | 'sunset'; timeLabel: string; ts: number };

function buildDayEventTs(baseDate: Date, dayOffset: number, hm?: string): number | null {
  const mins = parseHmMinutes(hm);
  if (mins === null) return null;
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + dayOffset, Math.floor(mins / 60), mins % 60, 0, 0);
  return d.getTime();
}

export function buildHourlyTimeline(
  hourly: WeatherHourlyItem[],
  sunrise?: string,
  sunset?: string,
  nextSunrise?: string,
  maxCount = 6
): HourlyTimelineEntry[] {
  const slice = hourly.slice(0, maxCount);
  if (slice.length === 0) return [];

  const entries: HourlyTimelineEntry[] = slice.map((item, idx) => ({
    kind: 'hour',
    item,
    isNow: idx === 0,
    ts: Date.parse(item.fxTime),
  }));

  const firstTs = entries[0].ts;
  const lastTs = entries[entries.length - 1].ts;
  if (!Number.isFinite(firstTs) || !Number.isFinite(lastTs) || lastTs <= firstTs) {
    return entries;
  }

  const baseDate = new Date(firstTs);
  const candidates: Array<{ event: 'sunrise' | 'sunset'; timeLabel: string; ts: number | null }> = [
    ...(sunrise ? [{ event: 'sunrise' as const, timeLabel: sunrise, ts: buildDayEventTs(baseDate, 0, sunrise) }] : []),
    ...(sunset ? [{ event: 'sunset' as const, timeLabel: sunset, ts: buildDayEventTs(baseDate, 0, sunset) }] : []),
    ...(nextSunrise || sunrise
      ? [
          {
            event: 'sunrise' as const,
            timeLabel: nextSunrise || sunrise || '',
            ts: buildDayEventTs(baseDate, 1, nextSunrise || sunrise),
          },
        ]
      : []),
  ];

  const sunEntries: HourlyTimelineEntry[] = [];
  for (const c of candidates) {
    if (c.ts !== null && c.ts > firstTs && c.ts <= lastTs) {
      sunEntries.push({
        kind: 'sun',
        event: c.event,
        timeLabel: c.timeLabel,
        ts: c.ts,
      });
    }
  }

  if (sunEntries.length === 0) return entries;

  return [...entries, ...sunEntries]
    .sort((a, b) => a.ts - b.ts)
    .slice(0, maxCount);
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

export function resolveWindDirectionDeg(wind360?: string, windDir?: string): number | null {
  if (wind360 !== undefined && wind360 !== '') {
    const deg = Number(wind360);
    if (Number.isFinite(deg) && deg >= 0 && deg <= 360) {
      return ((deg % 360) + 360) % 360;
    }
  }
  const dir = (windDir ?? '').trim().toUpperCase();
  if (!dir) return null;
  if (dir.includes('东北') || dir === 'NE' || dir === 'NNE' || dir === 'ENE') return 45;
  if (dir.includes('东南') || dir === 'SE' || dir === 'SSE' || dir === 'ESE') return 135;
  if (dir.includes('西南') || dir === 'SW' || dir === 'SSW' || dir === 'WSW') return 225;
  if (dir.includes('西北') || dir === 'NW' || dir === 'NNW' || dir === 'WNW') return 315;
  if (dir.includes('北') || dir === 'N') return 0;
  if (dir.includes('东') || dir === 'E') return 90;
  if (dir.includes('南') || dir === 'S') return 180;
  if (dir.includes('西') || dir === 'W') return 270;
  return null;
}
