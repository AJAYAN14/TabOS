import { isZhLang, type SupportedLang } from '../i18n/types';
import type { WorldClockSlot } from '../types';

export const WORLD_CLOCK_STORAGE_KEY = 'tabos_clock_world_cities_v1';

export interface WorldClockCity {
  id: string;
  code: string;
  timeZone: string;
  zhName: string;
  enName: string;
  zhRegion: string;
  enRegion: string;
  lat: number;
  lon: number;
}

export interface ZonedClockParts {
  year: number;
  month: number;
  day: number;
  hour24: number;
  minute: number;
  second: number;
  ms: number;
  isNight: boolean;
  offsetMinutes: number;
  dayDiff: -1 | 0 | 1;
}

export interface SunTimes {
  sunrise: string;
  sunset: string;
  sunriseMin: number;
  sunsetMin: number;
}

export interface ConvertedWorldTimeItem {
  cityId: string;
  label: string;
  enLabel?: string;
  region?: string;
  timeZone: string;
  date: string;
  time: string;
  weekday: string;
  dayDiffFromSource: -1 | 0 | 1;
  offsetMinutesFromSource: number;
  offsetLabel: string;
  utcOffsetMinutes: number;
  utcOffsetLabel: string;
  isNight: boolean;
  isWorkHours: boolean;
  sunrise: string | null;
  sunset: string | null;
}

export interface ConvertWorldTimeResult {
  source: {
    cityId: string;
    label: string;
    timeZone: string;
    date: string;
    time: string;
    weekday: string;
    utcOffsetMinutes: number;
    utcOffsetLabel: string;
    dstWarning?: boolean;
  };
  targets: ConvertedWorldTimeItem[];
}

export const WORLD_CLOCK_CITIES: WorldClockCity[] = [
  { id: 'cupertino', code: 'CUP', timeZone: 'America/Los_Angeles', zhName: '库比提诺', enName: 'Cupertino', zhRegion: '美国', enRegion: 'United States', lat: 37.32, lon: -122.03 },
  { id: 'tokyo', code: 'TYO', timeZone: 'Asia/Tokyo', zhName: '东京', enName: 'Tokyo', zhRegion: '日本', enRegion: 'Japan', lat: 35.68, lon: 139.69 },
  { id: 'sydney', code: 'SYD', timeZone: 'Australia/Sydney', zhName: '悉尼', enName: 'Sydney', zhRegion: '澳大利亚', enRegion: 'Australia', lat: -33.87, lon: 151.21 },
  { id: 'paris', code: 'PAR', timeZone: 'Europe/Paris', zhName: '巴黎', enName: 'Paris', zhRegion: '法国', enRegion: 'France', lat: 48.86, lon: 2.35 },
  { id: 'beijing', code: 'BJS', timeZone: 'Asia/Shanghai', zhName: '北京', enName: 'Beijing', zhRegion: '中国', enRegion: 'China', lat: 39.90, lon: 116.41 },
  { id: 'shanghai', code: 'SHA', timeZone: 'Asia/Shanghai', zhName: '上海', enName: 'Shanghai', zhRegion: '中国', enRegion: 'China', lat: 31.23, lon: 121.47 },
  { id: 'hongkong', code: 'HKG', timeZone: 'Asia/Hong_Kong', zhName: '香港', enName: 'Hong Kong', zhRegion: '中国', enRegion: 'China', lat: 22.32, lon: 114.17 },
  { id: 'taipei', code: 'TPE', timeZone: 'Asia/Taipei', zhName: '台北', enName: 'Taipei', zhRegion: '中国', enRegion: 'China', lat: 25.03, lon: 121.57 },
  { id: 'seoul', code: 'SEL', timeZone: 'Asia/Seoul', zhName: '首尔', enName: 'Seoul', zhRegion: '韩国', enRegion: 'South Korea', lat: 37.57, lon: 126.98 },
  { id: 'singapore', code: 'SIN', timeZone: 'Asia/Singapore', zhName: '新加坡', enName: 'Singapore', zhRegion: '新加坡', enRegion: 'Singapore', lat: 1.35, lon: 103.82 },
  { id: 'bangkok', code: 'BKK', timeZone: 'Asia/Bangkok', zhName: '曼谷', enName: 'Bangkok', zhRegion: '泰国', enRegion: 'Thailand', lat: 13.76, lon: 100.50 },
  { id: 'mumbai', code: 'BOM', timeZone: 'Asia/Kolkata', zhName: '孟买', enName: 'Mumbai', zhRegion: '印度', enRegion: 'India', lat: 19.08, lon: 72.88 },
  { id: 'dubai', code: 'DXB', timeZone: 'Asia/Dubai', zhName: '迪拜', enName: 'Dubai', zhRegion: '阿联酋', enRegion: 'UAE', lat: 25.20, lon: 55.27 },
  { id: 'cairo', code: 'CAI', timeZone: 'Africa/Cairo', zhName: '开罗', enName: 'Cairo', zhRegion: '埃及', enRegion: 'Egypt', lat: 30.04, lon: 31.24 },
  { id: 'moscow', code: 'MOW', timeZone: 'Europe/Moscow', zhName: '莫斯科', enName: 'Moscow', zhRegion: '俄罗斯', enRegion: 'Russia', lat: 55.76, lon: 37.62 },
  { id: 'london', code: 'LON', timeZone: 'Europe/London', zhName: '伦敦', enName: 'London', zhRegion: '英国', enRegion: 'United Kingdom', lat: 51.51, lon: -0.13 },
  { id: 'berlin', code: 'BER', timeZone: 'Europe/Berlin', zhName: '柏林', enName: 'Berlin', zhRegion: '德国', enRegion: 'Germany', lat: 52.52, lon: 13.40 },
  { id: 'zurich', code: 'ZRH', timeZone: 'Europe/Zurich', zhName: '苏黎世', enName: 'Zurich', zhRegion: '瑞士', enRegion: 'Switzerland', lat: 47.37, lon: 8.54 },
  { id: 'amsterdam', code: 'AMS', timeZone: 'Europe/Amsterdam', zhName: '阿姆斯特丹', enName: 'Amsterdam', zhRegion: '荷兰', enRegion: 'Netherlands', lat: 52.37, lon: 4.90 },
  { id: 'rome', code: 'ROM', timeZone: 'Europe/Rome', zhName: '罗马', enName: 'Rome', zhRegion: '意大利', enRegion: 'Italy', lat: 41.90, lon: 12.50 },
  { id: 'madrid', code: 'MAD', timeZone: 'Europe/Madrid', zhName: '马德里', enName: 'Madrid', zhRegion: '西班牙', enRegion: 'Spain', lat: 40.42, lon: -3.70 },
  { id: 'newyork', code: 'NYC', timeZone: 'America/New_York', zhName: '纽约', enName: 'New York', zhRegion: '美国', enRegion: 'United States', lat: 40.71, lon: -74.01 },
  { id: 'toronto', code: 'YYZ', timeZone: 'America/Toronto', zhName: '多伦多', enName: 'Toronto', zhRegion: '加拿大', enRegion: 'Canada', lat: 43.65, lon: -79.38 },
  { id: 'chicago', code: 'CHI', timeZone: 'America/Chicago', zhName: '芝加哥', enName: 'Chicago', zhRegion: '美国', enRegion: 'United States', lat: 41.88, lon: -87.63 },
  { id: 'denver', code: 'DEN', timeZone: 'America/Denver', zhName: '丹佛', enName: 'Denver', zhRegion: '美国', enRegion: 'United States', lat: 39.74, lon: -104.99 },
  { id: 'losangeles', code: 'LAX', timeZone: 'America/Los_Angeles', zhName: '洛杉矶', enName: 'Los Angeles', zhRegion: '美国', enRegion: 'United States', lat: 34.05, lon: -118.24 },
  { id: 'vancouver', code: 'YVR', timeZone: 'America/Vancouver', zhName: '温哥华', enName: 'Vancouver', zhRegion: '加拿大', enRegion: 'Canada', lat: 49.28, lon: -123.12 },
  { id: 'saopaulo', code: 'SAO', timeZone: 'America/Sao_Paulo', zhName: '圣保罗', enName: 'São Paulo', zhRegion: '巴西', enRegion: 'Brazil', lat: -23.55, lon: -46.63 },
  { id: 'melbourne', code: 'MEL', timeZone: 'Australia/Melbourne', zhName: '墨尔本', enName: 'Melbourne', zhRegion: '澳大利亚', enRegion: 'Australia', lat: -37.81, lon: 144.96 },
  { id: 'auckland', code: 'AKL', timeZone: 'Pacific/Auckland', zhName: '奥克兰', enName: 'Auckland', zhRegion: '新西兰', enRegion: 'New Zealand', lat: -36.85, lon: 174.76 },
];

export const DEFAULT_WORLD_CLOCK_IDS = ['cupertino', 'tokyo', 'sydney', 'paris'] as const;

export function isValidTimeZone(timeZone?: string): timeZone is string {
  if (!timeZone || !timeZone.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function findWorldClockCity(query?: {
  cityId?: string;
  timeZone?: string;
  cityLabel?: string;
}): WorldClockCity | undefined {
  if (!query) return undefined;
  if (query.cityId) {
    const byId = WORLD_CLOCK_CITIES.find((c) => c.id === query.cityId);
    if (byId) return byId;
  }
  if (query.cityLabel) {
    const trimmed = query.cityLabel.trim().toLowerCase();
    const byName = WORLD_CLOCK_CITIES.find(
      (c) =>
        c.zhName.toLowerCase() === trimmed ||
        c.enName.toLowerCase() === trimmed ||
        c.code.toLowerCase() === trimmed
    );
    if (byName) return byName;
  }
  if (query.timeZone) {
    return WORLD_CLOCK_CITIES.find((c) => c.timeZone === query.timeZone);
  }
  return undefined;
}

export function getDefaultWorldClockCities(lang: SupportedLang): WorldClockSlot[] {
  return DEFAULT_WORLD_CLOCK_IDS.map((id) => {
    const city = WORLD_CLOCK_CITIES.find((c) => c.id === id) ?? WORLD_CLOCK_CITIES[0];
    return {
      cityId: city.id,
      timeZone: city.timeZone,
      cityLabel: isZhLang(lang) ? city.zhName : city.enName,
    };
  });
}

export function resolveWorldClockSlots(
  data: { cities?: WorldClockSlot[] },
  lang: SupportedLang
): WorldClockSlot[] {
  const defaults = getDefaultWorldClockCities(lang);
  if (!data.cities || data.cities.length === 0) return defaults;
  return defaults.map((fallback, idx) => {
    const item = data.cities?.[idx];
    if (!item || !item.timeZone) return fallback;
    const matched = findWorldClockCity(item);
    return {
      cityId: item.cityId || matched?.id || fallback.cityId,
      timeZone: item.timeZone,
      cityLabel:
        item.cityLabel?.trim() ||
        (matched ? (isZhLang(lang) ? matched.zhName : matched.enName) : fallback.cityLabel),
    };
  });
}

export function getCityCode(label: string, timeZone?: string): string {
  const matched = findWorldClockCity({ cityLabel: label, timeZone });
  if (matched) return matched.code;
  const trimmed = label.trim();
  if (/^[\u4e00-\u9fa5]+$/.test(trimmed)) {
    return trimmed.slice(0, 3);
  }
  if (trimmed.length >= 2 && trimmed.length <= 4) {
    return trimmed.toUpperCase();
  }
  const source = trimmed || timeZone?.split('/').pop()?.replace(/_/g, ' ') || 'CUP';
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join('')
      .slice(0, 3)
      .toUpperCase();
  }
  return source.slice(0, 3).toUpperCase();
}

export function resolveSingleCitySlot(
  data: { cityLabel?: string; timeZone?: string },
  lang: SupportedLang
): WorldClockCity {
  const matched = findWorldClockCity({
    timeZone: data.timeZone,
    cityLabel: data.cityLabel,
  });
  if (matched) return matched;
  if (data.timeZone && isValidTimeZone(data.timeZone)) {
    const fallbackName =
      data.cityLabel?.trim() ||
      data.timeZone.split('/').pop()?.replace(/_/g, ' ') ||
      (isZhLang(lang) ? '库比提诺' : 'Cupertino');
    return {
      id: data.timeZone,
      code: getCityCode(fallbackName, data.timeZone),
      timeZone: data.timeZone,
      zhName: fallbackName,
      enName: fallbackName,
      zhRegion: '',
      enRegion: '',
      lat: 0,
      lon: 0,
    };
  }
  return WORLD_CLOCK_CITIES[0];
}

export function normalizeWorldClockCities(raw: unknown): WorldClockSlot[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: WorldClockSlot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<WorldClockSlot>;
    const timeZone = typeof item.timeZone === 'string' ? item.timeZone.trim() : '';
    if (!isValidTimeZone(timeZone)) continue;
    const cityId =
      typeof item.cityId === 'string' && item.cityId.trim()
        ? item.cityId.trim()
        : `tz:${timeZone.toLowerCase()}`;
    if (seen.has(cityId)) continue;
    seen.add(cityId);
    const matched = findWorldClockCity({ cityId, timeZone, cityLabel: item.cityLabel });
    const cityLabel =
      typeof item.cityLabel === 'string' && item.cityLabel.trim()
        ? item.cityLabel.trim()
        : matched?.zhName || timeZone.split('/').pop()?.replace(/_/g, ' ') || timeZone;
    result.push({ cityId, timeZone, cityLabel });
  }
  return result;
}

export interface ResolvedWorldClockInput {
  slot: WorldClockSlot;
  matched?: WorldClockCity;
  isCustom: boolean;
}

const CITY_ID_ALIASES: Record<string, string> = {
  sf: 'cupertino',
  sanfrancisco: 'cupertino',
  旧金山: 'cupertino',
  la: 'losangeles',
  ny: 'newyork',
  nyc: 'newyork',
  bj: 'beijing',
  sh: 'shanghai',
  hk: 'hongkong',
  uk: 'london',
  sg: 'singapore',
};

export function resolveWorldClockCityInput(
  input: {
    cityId?: string;
    city?: string;
    timeZone?: string;
    cityLabel?: string;
  },
  lang: SupportedLang = 'zh-CN'
): ResolvedWorldClockInput | null {
  const rawCityId = input.cityId?.trim() ?? '';
  const rawCity = input.city?.trim() ?? '';
  const rawTz = input.timeZone?.trim() ?? '';
  const rawLabel = input.cityLabel?.trim() ?? '';

  const lookupToken = (raw: string): WorldClockCity | undefined => {
    if (!raw) return undefined;
    const lower = raw.toLowerCase();
    const compact = lower.replace(/[\s_-]+/g, '');
    const aliasId = CITY_ID_ALIASES[compact];
    if (aliasId) {
      const hit = WORLD_CLOCK_CITIES.find((c) => c.id === aliasId);
      if (hit) return hit;
    }
    return (
      WORLD_CLOCK_CITIES.find((c) => c.id.toLowerCase() === lower) ??
      WORLD_CLOCK_CITIES.find(
        (c) =>
          c.zhName.toLowerCase() === lower ||
          c.enName.toLowerCase() === lower ||
          c.code.toLowerCase() === lower
      ) ??
      WORLD_CLOCK_CITIES.find(
        (c) =>
          c.zhName.toLowerCase().includes(lower) ||
          c.enName.toLowerCase().includes(lower) ||
          c.zhRegion.toLowerCase() === lower ||
          c.enRegion.toLowerCase() === lower
      )
    );
  };

  const matched =
    lookupToken(rawCityId) ??
    lookupToken(rawCity) ??
    lookupToken(rawLabel) ??
    (rawTz ? WORLD_CLOCK_CITIES.find((c) => c.timeZone.toLowerCase() === rawTz.toLowerCase()) : undefined);

  if (matched) {
    return {
      slot: {
        cityId: matched.id,
        timeZone: matched.timeZone,
        cityLabel: isZhLang(lang) ? matched.zhName : matched.enName,
      },
      matched,
      isCustom: false,
    };
  }

  const candidateTz =
    (rawTz && isValidTimeZone(rawTz) ? rawTz : '') ||
    (rawCity && isValidTimeZone(rawCity) ? rawCity : '') ||
    (rawCityId && isValidTimeZone(rawCityId) ? rawCityId : '');

  if (candidateTz) {
    const label =
      rawLabel ||
      (rawCity && !isValidTimeZone(rawCity) ? rawCity : '') ||
      candidateTz.split('/').pop()?.replace(/_/g, ' ') ||
      candidateTz;
    return {
      slot: {
        cityId: `tz:${candidateTz.toLowerCase()}`,
        timeZone: candidateTz,
        cityLabel: label,
      },
      isCustom: true,
    };
  }

  return null;
}

export function extractWallClock(date: Date, timeZone?: string) {
  const useTz = isValidTimeZone(timeZone) ? timeZone : undefined;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: useTz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const val = parts.find((p) => p.type === type)?.value;
    return val ? parseInt(val, 10) : 0;
  };
  const year = read('year');
  const month = read('month');
  const day = read('day');
  const rawHour = read('hour');
  const hour24 = rawHour === 24 ? 0 : rawHour;
  const minute = read('minute');
  const second = read('second');
  return { year, month, day, hour24, minute, second };
}

export function getZonedClockParts(date: Date, timeZone?: string): ZonedClockParts {
  const target = extractWallClock(date, timeZone);
  const local = {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour24: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };

  const targetAsUtc = Date.UTC(
    target.year,
    target.month - 1,
    target.day,
    target.hour24,
    target.minute,
    0
  );
  const localAsUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour24,
    local.minute,
    0
  );
  const offsetMinutes = Math.round((targetAsUtc - localAsUtc) / 60000);

  const targetDateKey = Date.UTC(target.year, target.month - 1, target.day);
  const localDateKey = Date.UTC(local.year, local.month - 1, local.day);
  const rawDayDiff = Math.round((targetDateKey - localDateKey) / 86400000);
  const dayDiff: -1 | 0 | 1 = rawDayDiff > 0 ? 1 : rawDayDiff < 0 ? -1 : 0;

  return {
    ...target,
    ms: date.getMilliseconds(),
    isNight: target.hour24 < 6 || target.hour24 >= 18,
    offsetMinutes,
    dayDiff,
  };
}

export function formatRelativeDayText(
  dayDiff: -1 | 0 | 1,
  labels: { today: string; tomorrow: string; yesterday: string }
): string {
  if (dayDiff > 0) return labels.tomorrow;
  if (dayDiff < 0) return labels.yesterday;
  return labels.today;
}

export function formatHourDiffText(
  offsetMinutes: number,
  lang: SupportedLang
): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (isZhLang(lang)) {
    if (mins === 0) return `${sign}${hours}小时`;
    return `${sign}${hours}小时${mins}分`;
  }
  if (mins === 0) return `${sign}${hours}HRS`;
  return `${sign}${hours}H ${mins}M`;
}

export function formatTimeZoneOffsetText(
  parts: ZonedClockParts,
  labels: {
    today: string;
    tomorrow: string;
    yesterday: string;
    offsetSame: string;
    offsetHours: string;
    offsetMinutes: string;
  }
): string {
  const dayText = formatRelativeDayText(parts.dayDiff, labels);
  if (parts.offsetMinutes === 0) {
    return labels.offsetSame;
  }
  const sign = parts.offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(parts.offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (mins === 0) {
    return labels.offsetHours
      .replace('{day}', dayText)
      .replace('{sign}', sign)
      .replace('{hours}', String(hours));
  }
  return labels.offsetMinutes
    .replace('{day}', dayText)
    .replace('{sign}', sign)
    .replace('{hours}', String(hours))
    .replace('{minutes}', String(mins));
}

export function formatUtcOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return mm === '00' ? `UTC${sign}${Math.floor(abs / 60)}` : `UTC${sign}${hh}:${mm}`;
}

export function getSolarDeclinationRad(date: Date): number {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = (date.getTime() - startOfYear.getTime()) / 86400000;
  const declinationDeg = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  return (declinationDeg * Math.PI) / 180;
}

export function getZoneUtcOffsetMinutes(date: Date, timeZone?: string): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(date);
    const read = (type: Intl.DateTimeFormatPartTypes) => {
      const val = parts.find((p) => p.type === type)?.value;
      return val ? parseInt(val, 10) : 0;
    };
    const rawHour = read('hour');
    const wallUtc = Date.UTC(
      read('year'),
      read('month') - 1,
      read('day'),
      rawHour === 24 ? 0 : rawHour,
      read('minute'),
      read('second')
    );
    return Math.round((wallUtc - date.getTime()) / 60000);
  } catch {
    return -date.getTimezoneOffset();
  }
}

/**
 * 结合城市纬度、经度、太阳赤纬与目标 IANA 时区偏移计算日出与日落时间
 */
export function estimateSunriseSunset(
  lat: number,
  lon: number,
  date: Date,
  timeZone?: string
): SunTimes {
  const declRad = getSolarDeclinationRad(date);
  const latRad = (lat * Math.PI) / 180;
  const cosH = Math.max(-0.98, Math.min(0.98, -Math.tan(latRad) * Math.tan(declRad)));
  const halfDayMin = ((Math.acos(cosH) * 180) / Math.PI) * 4;
  const solarNoonUtcMin = 720 - 4 * lon;
  const tzOffsetMin = getZoneUtcOffsetMinutes(date, timeZone);

  const normalize = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440;
  const fmt = (totalMin: number) => {
    const normalized = normalize(totalMin);
    const hh = Math.floor(normalized / 60);
    const mm = normalized % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  const sunriseMin = normalize(solarNoonUtcMin - halfDayMin + tzOffsetMin);
  const sunsetMin = normalize(solarNoonUtcMin + halfDayMin + tzOffsetMin);
  return {
    sunrise: fmt(sunriseMin),
    sunset: fmt(sunsetMin),
    sunriseMin,
    sunsetMin,
  };
}

export function isNightBySun(nowMin: number, sun: SunTimes | null, fallback: boolean): boolean {
  if (!sun) return fallback;
  if (sun.sunriseMin === sun.sunsetMin) return fallback;
  if (sun.sunriseMin < sun.sunsetMin) {
    return nowMin < sun.sunriseMin || nowMin >= sun.sunsetMin;
  }
  return nowMin >= sun.sunsetMin && nowMin < sun.sunriseMin;
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatHm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getWeekdayZhByWallDate(year: number, month: number, day: number): string {
  return WEEKDAY_ZH[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

interface TemporalLike {
  ZonedDateTime: {
    from: (input: string, options?: { disambiguation?: 'compatible' | 'reject' }) => {
      epochMilliseconds: number;
    };
  };
}

function resolveInstantInTimeZone(
  dateStr: string,
  timeStr: string,
  timeZone: string
): { instant: Date; dstWarning: boolean } {
  const temporal = (globalThis as { Temporal?: TemporalLike }).Temporal;
  if (temporal?.ZonedDateTime?.from) {
    const inputStr = `${dateStr}T${timeStr}[${timeZone}]`;
    let dstWarning = false;
    try {
      temporal.ZonedDateTime.from(inputStr, { disambiguation: 'reject' });
    } catch (err) {
      if (err instanceof RangeError) {
        dstWarning = true;
      }
    }
    const zdt = temporal.ZonedDateTime.from(inputStr, { disambiguation: 'compatible' });
    return { instant: new Date(zdt.epochMilliseconds), dstWarning };
  }

  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const targetWallUtc = Date.UTC(y, m - 1, d, hh, mm, 0);

  let guessMs = targetWallUtc - getZoneUtcOffsetMinutes(new Date(targetWallUtc), timeZone) * 60000;
  for (let i = 0; i < 2; i += 1) {
    const offsetMin = getZoneUtcOffsetMinutes(new Date(guessMs), timeZone);
    guessMs = targetWallUtc - offsetMin * 60000;
  }

  const resolvedWall = extractWallClock(new Date(guessMs), timeZone);
  const dstWarning =
    resolvedWall.year !== y ||
    resolvedWall.month !== m ||
    resolvedWall.day !== d ||
    resolvedWall.hour24 !== hh ||
    resolvedWall.minute !== mm;

  return { instant: new Date(guessMs), dstWarning };
}

export function convertTimeBetweenZones(params: {
  source: { cityId: string; label: string; timeZone: string };
  dateStr: string;
  timeStr: string;
  targets: Array<{ cityId: string; label: string; timeZone: string; matched?: WorldClockCity }>;
  lang?: SupportedLang;
}): ConvertWorldTimeResult {
  const lang = params.lang ?? 'zh-CN';
  const sourceTz = isValidTimeZone(params.source.timeZone)
    ? params.source.timeZone
    : getLocalTimeZone();
  const { instant, dstWarning } = resolveInstantInTimeZone(
    params.dateStr,
    params.timeStr,
    sourceTz
  );
  const srcWall = extractWallClock(instant, sourceTz);
  const srcUtcOffset = getZoneUtcOffsetMinutes(instant, sourceTz);
  const srcDateUtc = Date.UTC(srcWall.year, srcWall.month - 1, srcWall.day);

  const targets: ConvertedWorldTimeItem[] = params.targets.map((target) => {
    const tz = isValidTimeZone(target.timeZone) ? target.timeZone : 'UTC';
    const wall = extractWallClock(instant, tz);
    const utcOffsetMinutes = getZoneUtcOffsetMinutes(instant, tz);
    const offsetMinutesFromSource = utcOffsetMinutes - srcUtcOffset;
    const tgtDateUtc = Date.UTC(wall.year, wall.month - 1, wall.day);
    const rawDayDiff = Math.round((tgtDateUtc - srcDateUtc) / 86400000);
    const dayDiffFromSource: -1 | 0 | 1 =
      rawDayDiff > 0 ? 1 : rawDayDiff < 0 ? -1 : 0;

    const sun = target.matched
      ? estimateSunriseSunset(target.matched.lat, target.matched.lon, instant, tz)
      : null;
    const nowMin = wall.hour24 * 60 + wall.minute;
    const isNight = isNightBySun(nowMin, sun, wall.hour24 < 6 || wall.hour24 >= 18);
    const isWorkHours = wall.hour24 >= 9 && wall.hour24 < 18;

    const dayLabel =
      dayDiffFromSource > 0
        ? isZhLang(lang)
          ? '明天'
          : 'Tomorrow'
        : dayDiffFromSource < 0
        ? isZhLang(lang)
          ? '昨天'
          : 'Yesterday'
        : isZhLang(lang)
        ? '同一天'
        : 'Same day';
    const offsetLabel =
      offsetMinutesFromSource === 0
        ? isZhLang(lang)
          ? '与源时区相同'
          : 'Same time'
        : `${dayLabel} ${formatHourDiffText(offsetMinutesFromSource, lang)}`;

    return {
      cityId: target.cityId,
      label: target.label,
      ...(target.matched ? { enLabel: target.matched.enName, region: target.matched.zhRegion } : {}),
      timeZone: tz,
      date: formatDateKey(wall.year, wall.month, wall.day),
      time: formatHm(wall.hour24, wall.minute),
      weekday: getWeekdayZhByWallDate(wall.year, wall.month, wall.day),
      dayDiffFromSource,
      offsetMinutesFromSource,
      offsetLabel,
      utcOffsetMinutes,
      utcOffsetLabel: formatUtcOffsetLabel(utcOffsetMinutes),
      isNight,
      isWorkHours,
      sunrise: sun?.sunrise ?? null,
      sunset: sun?.sunset ?? null,
    };
  });

  return {
    source: {
      cityId: params.source.cityId,
      label: params.source.label,
      timeZone: sourceTz,
      date: formatDateKey(srcWall.year, srcWall.month, srcWall.day),
      time: formatHm(srcWall.hour24, srcWall.minute),
      weekday: getWeekdayZhByWallDate(srcWall.year, srcWall.month, srcWall.day),
      utcOffsetMinutes: srcUtcOffset,
      utcOffsetLabel: formatUtcOffsetLabel(srcUtcOffset),
      ...(dstWarning ? { dstWarning: true } : {}),
    },
    targets,
  };
}
