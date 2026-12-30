import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ClockData, ClockViewType, WorldClockSlot } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  APPLE_SQUIRCLE_SMOOTHING,
  getMacWidgetRadiusPx,
  useSquircle,
} from '../../hooks/useSquircle';
import {
  MAC_ROUNDED_FONT,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

export type CanonicalClockViewType =
  | 'digital'
  | 'clock-1'
  | 'clock-2'
  | 'clock-3'
  | 'city-digital'
  | 'city-1'
  | 'city-2'
  | 'city-3'
  | 'world-clock';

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

export function getDefaultWorldClockCities(lang: 'zh-CN' | 'en'): WorldClockSlot[] {
  return DEFAULT_WORLD_CLOCK_IDS.map((id) => {
    const city = WORLD_CLOCK_CITIES.find((c) => c.id === id) ?? WORLD_CLOCK_CITIES[0];
    return {
      cityId: city.id,
      timeZone: city.timeZone,
      cityLabel: lang === 'zh-CN' ? city.zhName : city.enName,
    };
  });
}

export function resolveWorldClockSlots(
  data: Pick<ClockData, 'cities'>,
  lang: 'zh-CN' | 'en'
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
        (matched ? (lang === 'zh-CN' ? matched.zhName : matched.enName) : fallback.cityLabel),
    };
  });
}

export function resolveSingleCitySlot(
  data: Pick<ClockData, 'cityLabel' | 'timeZone'>,
  lang: 'zh-CN' | 'en'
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
      (lang === 'zh-CN' ? '库比提诺' : 'Cupertino');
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

export function normalizeClockViewType(viewType?: ClockViewType): CanonicalClockViewType {
  switch (viewType) {
    case 'digital':
    case 'digital-1':
    case 'digital-ticks':
    case 'flip':
      return 'digital';
    case 'clock-1':
    case 'analog':
      return 'clock-1';
    case 'clock-2':
    case 'analog-1':
      return 'clock-2';
    case 'clock-3':
    case 'analog-2':
      return 'clock-3';
    case 'city-digital':
    case 'city-1':
    case 'city-2':
    case 'city-3':
    case 'world-clock':
      return viewType;
    default:
      return 'clock-1';
  }
}

export function isLocalClockView(viewType?: ClockViewType): boolean {
  const mode = normalizeClockViewType(viewType);
  return mode === 'digital' || mode === 'clock-1' || mode === 'clock-2' || mode === 'clock-3';
}

export function isCityClockView(viewType?: ClockViewType): boolean {
  const mode = normalizeClockViewType(viewType);
  return (
    mode === 'city-digital' ||
    mode === 'city-1' ||
    mode === 'city-2' ||
    mode === 'city-3'
  );
}

export function isWorldClockView(viewType?: ClockViewType): boolean {
  return normalizeClockViewType(viewType) === 'world-clock';
}

export function isValidTimeZone(timeZone?: string): timeZone is string {
  if (!timeZone || !timeZone.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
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

function extractWallClock(date: Date, timeZone?: string) {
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
  lang: 'zh-CN' | 'en'
): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (lang === 'zh-CN') {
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

function getHandAngles(parts: ZonedClockParts) {
  const sec = parts.second + parts.ms / 1000;
  const min = parts.minute + sec / 60;
  const hr = (parts.hour24 % 12) + min / 60;
  return {
    hrDeg: hr * 30,
    minDeg: min * 6,
    secDeg: sec * 6,
  };
}

function useSmoothZonedHands(timeZone: string | undefined, center: number) {
  const hourRef = useRef<SVGGElement>(null);
  const minRef = useRef<SVGGElement>(null);
  const secRef = useRef<SVGGElement>(null);

  useEffect(() => {
    let rafId: number | null = null;
    let active = true;

    const applyHands = () => {
      const { hrDeg, minDeg, secDeg } = getHandAngles(
        getZonedClockParts(new Date(), timeZone)
      );
      hourRef.current?.setAttribute('transform', `rotate(${hrDeg} ${center} ${center})`);
      minRef.current?.setAttribute('transform', `rotate(${minDeg} ${center} ${center})`);
      secRef.current?.setAttribute('transform', `rotate(${secDeg} ${center} ${center})`);
    };

    const tick = () => {
      if (!active || document.hidden) {
        rafId = null;
        return;
      }
      applyHands();
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!active || document.hidden || rafId !== null) return;
      applyHands();
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    startLoop();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [timeZone, center]);

  const initialAngles = useMemo(
    () => getHandAngles(getZonedClockParts(new Date(), timeZone)),
    [timeZone]
  );

  return { hourRef, minRef, secRef, initialAngles };
}

/**
 * 沿圆角正方形四边按 60 格角度分布投影刻度线端点，还原 macOS 数字时钟与时钟 III 的四边刻度环。
 */
function buildSquircleTickPoints(
  size: number,
  inset: number,
  cornerRadius: number,
  majorLen: number,
  minorLen: number
) {
  const half = size / 2;
  const maxCoord = half - inset;
  const innerLimit = maxCoord - cornerRadius;

  return Array.from({ length: 60 }, (_, i) => {
    const isMajor = i % 5 === 0;
    const rad = ((i * 6 - 90) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);

    // 射线 (t*dx, t*dy) 与圆角正方形边界求交
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    let t = Math.min(
      absDx > 1e-6 ? maxCoord / absDx : Infinity,
      absDy > 1e-6 ? maxCoord / absDy : Infinity
    );
    let px = dx * t;
    let py = dy * t;

    if (Math.abs(px) > innerLimit && Math.abs(py) > innerLimit) {
      const cx = Math.sign(px) * innerLimit;
      const cy = Math.sign(py) * innerLimit;
      const b = -2 * (dx * cx + dy * cy);
      const c = cx * cx + cy * cy - cornerRadius * cornerRadius;
      const disc = b * b - 4 * c;
      if (disc >= 0) {
        t = (-b + Math.sqrt(disc)) / 2;
        px = dx * t;
        py = dy * t;
      }
    }

    const len = isMajor ? majorLen : minorLen;
    return {
      i,
      isMajor,
      x1: half + px,
      y1: half + py,
      x2: half + px - dx * len,
      y2: half + py - dy * len,
    };
  });
}

const SQUIRCLE_TICKS = buildSquircleTickPoints(200, 6, 36, 15, 7.5);
const SQUIRCLE_TICKS_DIGITAL = buildSquircleTickPoints(200, 8, 36, 9.5, 9.5);

const SquircleTickRing: React.FC<{
  dark: boolean;
  variant: 'digital' | 'square';
  activeSecond?: number;
}> = React.memo(({ dark, variant, activeSecond }) => {
  const ticks = variant === 'digital' ? SQUIRCLE_TICKS_DIGITAL : SQUIRCLE_TICKS;
  const hasSecondProgress = typeof activeSecond === 'number';
  return (
    <svg
      viewBox="0 0 200 200"
      className="pointer-events-none absolute inset-0 h-full w-full block"
    >
      {ticks.map(({ i, isMajor, x1, y1, x2, y2 }) => {
        let stroke: string;
        let strokeOpacity = 1;
        let strokeWidth: number;
        if (hasSecondProgress) {
          const age = (activeSecond - i + 60) % 60;
          const progress = 1 - age / 59;
          stroke = dark ? '#ffffff' : '#1c1c1e';
          strokeOpacity = 0.14 + 0.86 * progress;
          strokeWidth = 2.2;
        } else {
          stroke = dark
            ? isMajor
              ? '#f5f5f7'
              : 'rgba(255,255,255,0.48)'
            : isMajor
            ? '#1c1c1e'
            : 'rgba(28,28,30,0.42)';
          strokeWidth = isMajor ? 2.9 : 1.4;
        }
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
});

const MacPillHands: React.FC<{
  hourRef: React.RefObject<SVGGElement | null>;
  minRef: React.RefObject<SVGGElement | null>;
  secRef: React.RefObject<SVGGElement | null>;
  initialAngles: { hrDeg: number; minDeg: number; secDeg: number };
  dark: boolean;
  center?: number;
  hourTip?: number;
  minTip?: number;
  secTip?: number;
  secTail?: number;
  compact?: boolean;
}> = ({
  hourRef,
  minRef,
  secRef,
  initialAngles,
  dark,
  center = 100,
  hourTip = 46,
  minTip = 22,
  secTip = 14,
  secTail = 114,
  compact = false,
}) => {
  const handColor = dark ? '#ffffff' : '#1c1c1e';
  const secondColor = '#ff9500';
  const hubHole = dark ? '#2c2c2e' : '#ffffff';
  const stemWidth = compact ? 3.2 : 2.8;
  const pillWidth = compact ? 9.5 : 8;
  const secWidth = compact ? 2.8 : 2.2;
  const stemEnd = center - (compact ? 14 : 18);

  return (
    <>
      <g ref={hourRef} transform={`rotate(${initialAngles.hrDeg} ${center} ${center})`}>
        <line
          x1={center}
          y1={center}
          x2={center}
          y2={stemEnd}
          stroke={handColor}
          strokeWidth={stemWidth}
          strokeLinecap="round"
        />
        <line
          x1={center}
          y1={stemEnd + 2}
          x2={center}
          y2={hourTip}
          stroke={handColor}
          strokeWidth={pillWidth}
          strokeLinecap="round"
        />
      </g>

      <g ref={minRef} transform={`rotate(${initialAngles.minDeg} ${center} ${center})`}>
        <line
          x1={center}
          y1={center}
          x2={center}
          y2={stemEnd}
          stroke={handColor}
          strokeWidth={stemWidth}
          strokeLinecap="round"
        />
        <line
          x1={center}
          y1={stemEnd + 2}
          x2={center}
          y2={minTip}
          stroke={handColor}
          strokeWidth={pillWidth}
          strokeLinecap="round"
        />
      </g>

      <g ref={secRef} transform={`rotate(${initialAngles.secDeg} ${center} ${center})`}>
        <line
          x1={center}
          y1={secTail}
          x2={center}
          y2={secTip}
          stroke={secondColor}
          strokeWidth={secWidth}
          strokeLinecap="round"
        />
      </g>

      <circle cx={center} cy={center} r={compact ? 6.5 : 5.4} fill={handColor} />
      <circle cx={center} cy={center} r={compact ? 4.4 : 3.6} fill={secondColor} />
      <circle cx={center} cy={center} r={compact ? 2.0 : 1.7} fill={hubHole} />
    </>
  );
};

/**
 * 经典圆形数字表盘（用于 时钟 I、城市 I、世界时钟 4×1 / 2×2）
 */
export const MacClassicDial: React.FC<{
  dark?: boolean;
  timeZone?: string;
  cityCode?: string;
  showDots?: boolean;
  bgColor?: string;
  compact?: boolean;
}> = ({
  dark = false,
  timeZone,
  cityCode,
  showDots = false,
  bgColor,
  compact = false,
}) => {
  const { hourRef, minRef, secRef, initialAngles } = useSmoothZonedHands(timeZone, 100);
  const faceFill = bgColor ?? (dark ? '#2c2c2e' : '#ffffff');
  const numColor = dark ? '#f5f5f7' : '#1c1c1e';
  const numRadius = compact ? 74 : 76;
  const fontSize = compact ? 22 : 20;

  return (
    <svg viewBox="0 0 200 200" className="h-full w-full block">
      <circle cx="100" cy="100" r="99" fill={faceFill} />
      {showDots &&
        Array.from({ length: 12 }, (_, idx) => {
          const angle = (idx * 30 - 90) * (Math.PI / 180);
          return (
            <circle
              key={`dot-${idx}`}
              cx={100 + Math.cos(angle) * 91}
              cy={100 + Math.sin(angle) * 91}
              r="1.8"
              fill={dark ? 'rgba(255,255,255,0.42)' : 'rgba(28,28,30,0.3)'}
            />
          );
        })}

      {Array.from({ length: 12 }, (_, idx) => {
        const num = idx === 0 ? 12 : idx;
        const angle = (idx * 30 - 90) * (Math.PI / 180);
        return (
          <text
            key={num}
            x={100 + Math.cos(angle) * numRadius}
            y={100 + Math.sin(angle) * numRadius}
            fill={numColor}
            fontSize={fontSize}
            fontWeight="600"
            fontFamily={MAC_SYSTEM_FONT}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {num}
          </text>
        );
      })}

      {cityCode && (
        <text
          x="100"
          y={compact ? 62 : 66}
          fill={dark ? 'rgba(255,255,255,0.58)' : 'rgba(28,28,30,0.52)'}
          fontSize={compact ? 22 : 17}
          fontWeight="600"
          fontFamily={MAC_SYSTEM_FONT}
          letterSpacing="0.04em"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {cityCode}
        </text>
      )}

      <MacPillHands
        hourRef={hourRef}
        minRef={minRef}
        secRef={secRef}
        initialAngles={initialAngles}
        dark={dark}
        hourTip={50}
        minTip={24}
        secTip={14}
        secTail={114}
        compact={compact}
      />
    </svg>
  );
};

/**
 * 极简 12 刻度圆形表盘（用于 时钟 II、城市 II）
 */
export const MacMinimalTickDial: React.FC<{
  dark?: boolean;
  timeZone?: string;
  cityCode?: string;
}> = ({ dark = false, timeZone, cityCode }) => {
  const { hourRef, minRef, secRef, initialAngles } = useSmoothZonedHands(timeZone, 100);
  const faceFill = dark ? '#2c2c2e' : '#ffffff';
  const tickColor = dark ? '#8e8e93' : '#98989d';

  return (
    <svg viewBox="0 0 200 200" className="h-full w-full block">
      <circle cx="100" cy="100" r="99" fill={faceFill} />
      {Array.from({ length: 12 }, (_, idx) => {
        const angle = (idx * 30 - 90) * (Math.PI / 180);
        return (
          <line
            key={idx}
            x1={100 + Math.cos(angle) * 69}
            y1={100 + Math.sin(angle) * 69}
            x2={100 + Math.cos(angle) * 86}
            y2={100 + Math.sin(angle) * 86}
            stroke={tickColor}
            strokeWidth="5.2"
            strokeLinecap="round"
          />
        );
      })}

      {cityCode && (
        <text
          x="100"
          y="64"
          fill={dark ? 'rgba(255,255,255,0.60)' : 'rgba(28,28,30,0.52)'}
          fontSize="16"
          fontWeight="600"
          fontFamily={MAC_SYSTEM_FONT}
          letterSpacing="0.04em"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {cityCode}
        </text>
      )}

      <MacPillHands
        hourRef={hourRef}
        minRef={minRef}
        secRef={secRef}
        initialAngles={initialAngles}
        dark={dark}
        hourTip={50}
        minTip={24}
        secTip={14}
        secTail={114}
      />
    </svg>
  );
};

/**
 * 方形大数字表盘（用于 时钟 III、城市 III）
 */
export const MacSquareCardinalDial: React.FC<{
  dark?: boolean;
  timeZone?: string;
  cityCode?: string;
}> = ({ dark = false, timeZone, cityCode }) => {
  const { hourRef, minRef, secRef, initialAngles } = useSmoothZonedHands(timeZone, 100);
  const numColor = dark ? '#ffffff' : '#1c1c1e';

  return (
    <div className="relative h-full w-full">
      <SquircleTickRing dark={dark} variant="square" />
      <svg viewBox="0 0 200 200" className="relative h-full w-full block">
        {[
          { label: '12', x: 100, y: 40 },
          { label: '3', x: 162, y: 100 },
          { label: '6', x: 100, y: 162 },
          { label: '9', x: 38, y: 100 },
        ].map((item) => (
          <text
            key={item.label}
            x={item.x}
            y={item.y}
            fill={numColor}
            fontSize="26"
            fontWeight="600"
            fontFamily={MAC_ROUNDED_FONT}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {item.label}
          </text>
        ))}

        {cityCode && (
          <text
            x="100"
            y="68"
            fill={dark ? 'rgba(255,255,255,0.62)' : 'rgba(28,28,30,0.52)'}
            fontSize="16"
            fontWeight="600"
            fontFamily={MAC_SYSTEM_FONT}
            letterSpacing="0.04em"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {cityCode}
          </text>
        )}

        <MacPillHands
          hourRef={hourRef}
          minRef={minRef}
          secRef={secRef}
          initialAngles={initialAngles}
          dark={dark}
          hourTip={48}
          minTip={22}
          secTip={14}
          secTail={114}
        />
      </svg>
    </div>
  );
};

interface ClockWidgetProps {
  data: ClockData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
}

export const ClockWidget: React.FC<ClockWidgetProps> = ({
  data,
  widthCells = 1,
  heightCells = 1,
  preview = false,
  onOpenModal,
}) => {
  const t = useT();
  const { isDark } = useWidgetSurface();
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const lang = useAppStore((s) => s.settings.lang);
  const [now, setNow] = useState(() => new Date());

  const mode = normalizeClockViewType(data.viewType);
  const isWide = widthCells >= 2;
  const needsTick = !preview && (mode === 'digital' || mode === 'city-digital' || mode === 'world-clock');

  useEffect(() => {
    if (!needsTick) return;
    setNow(new Date());
    const id = setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, [needsTick]);

  const singleCity = resolveSingleCitySlot(data, lang);
  const activeTimeZone =
    mode === 'city-digital' || mode === 'city-1' || mode === 'city-2' || mode === 'city-3'
      ? singleCity.timeZone
      : undefined;
  const cityCode =
    mode === 'city-digital' || mode === 'city-1' || mode === 'city-2' || mode === 'city-3'
      ? singleCity.code
      : undefined;

  const isTransparentShell = mode === 'clock-1';

  const surfaceBackground = (() => {
    switch (mode) {
      case 'digital':
      case 'clock-3':
        return '#ffffff';
      case 'clock-2':
        return '#18181a';
      case 'city-digital':
      case 'city-3':
        return '#000000';
      case 'city-1':
      case 'city-2':
        return '#1c1c1e';
      case 'world-clock':
        return isWide ? '#1c1c1e' : '#242426';
      default:
        return 'transparent';
    }
  })();

  const isDarkSurface = mode !== 'digital' && mode !== 'clock-3' && mode !== 'clock-1';

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    syncKey: `${mode}-${widthCells}x${heightCells}`,
  });

  const zoned = getZonedClockParts(now, activeTimeZone);
  const h = timeFormat === 12 ? zoned.hour24 % 12 || 12 : zoned.hour24;
  const hh = String(h).padStart(2, '0');
  const mm = String(zoned.minute).padStart(2, '0');

  if (isTransparentShell) {
    const glassStyle: React.CSSProperties = isDark
      ? {
          backgroundColor: 'rgba(28, 28, 30, 0.52)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          boxShadow:
            '0 14px 36px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 0 0 1px rgba(255, 255, 255, 0.12)',
        }
      : {
          backgroundColor: 'rgba(255, 255, 255, 0.62)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          boxShadow:
            '0 12px 32px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 0 0 1px rgba(255, 255, 255, 0.45)',
        };

    return (
      <div
        ref={surfaceRef}
        onClick={onOpenModal}
        className={`relative flex h-full w-full cursor-pointer select-none items-center justify-center ${MAC_WIDGET_RADIUS_CLASS}`}
        style={{
          fontFamily: MAC_SYSTEM_FONT,
          ...glassStyle,
        }}
      >
        <div
          className="aspect-square h-[88%] max-h-full max-w-full rounded-full"
          style={{
            boxShadow: '0 10px 26px rgba(0, 0, 0, 0.22)',
          }}
        >
          <MacClassicDial dark={false} bgColor="#ffffff" />
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className="relative h-full w-full cursor-pointer select-none rounded-[clamp(20px,2.75vmin,28px)]"
      style={{
        boxShadow: isDarkSurface
          ? '0 14px 32px rgba(0, 0, 0, 0.36)'
          : '0 10px 26px rgba(15, 23, 42, 0.12)',
        fontFamily: MAC_SYSTEM_FONT,
      }}
    >
      <div
        ref={surfaceRef}
        className="pointer-events-none absolute inset-0"
        style={{ backgroundColor: surfaceBackground }}
      />

      <div
        className="pointer-events-none absolute inset-0 rounded-[clamp(20px,2.75vmin,28px)]"
        style={{
          boxShadow: isDarkSurface
            ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
            : 'inset 0 0 0 1px rgba(0, 0, 0, 0.06)',
        }}
      />

      <div
        className="relative h-full w-full overflow-hidden rounded-[clamp(20px,2.75vmin,28px)]"
        style={{ containerType: 'size' }}
      >
        {mode === 'digital' || mode === 'city-digital' ? (
          <div className="relative flex h-full w-full items-center justify-center">
            <SquircleTickRing
              dark={mode === 'city-digital'}
              variant="digital"
              activeSecond={zoned.second}
            />
            {mode === 'city-digital' && cityCode && (
              <div
                className="pointer-events-none absolute left-0 right-0 text-center font-semibold tracking-[0.06em] text-[#a1a1a6]"
                style={{
                  top: '15cqh',
                  fontSize: '10.5cqh',
                  lineHeight: 1,
                }}
              >
                {cityCode}
              </div>
            )}
            <div
              className={`font-bold leading-none tabular-nums ${
                mode === 'city-digital' ? 'text-white' : 'text-[#1c1c1e]'
              }`}
              style={{
                fontSize: '30cqw',
                letterSpacing: '-0.055em',
                transform: mode === 'city-digital' ? 'translateY(4cqh) scaleY(1.22)' : 'scaleY(1.22)',
              }}
            >
              {hh}:{mm}
            </div>
          </div>
        ) : mode === 'clock-2' ? (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ padding: '7cqmin' }}
          >
            <div className="aspect-square h-full max-h-full max-w-full">
              <MacMinimalTickDial dark={false} />
            </div>
          </div>
        ) : mode === 'clock-3' ? (
          <MacSquareCardinalDial dark={false} />
        ) : mode === 'city-1' ? (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ padding: '6cqmin' }}
          >
            <div className="aspect-square h-full max-h-full max-w-full">
              <MacClassicDial
                dark
                timeZone={activeTimeZone}
                cityCode={cityCode}
                showDots
                bgColor="#2c2c2e"
              />
            </div>
          </div>
        ) : mode === 'city-2' ? (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ padding: '6cqmin' }}
          >
            <div className="aspect-square h-full max-h-full max-w-full">
              <MacMinimalTickDial dark timeZone={activeTimeZone} cityCode={cityCode} />
            </div>
          </div>
        ) : mode === 'city-3' ? (
          <MacSquareCardinalDial dark timeZone={activeTimeZone} cityCode={cityCode} />
        ) : mode === 'world-clock' ? (
          (() => {
            const slots = resolveWorldClockSlots(data, lang);
            if (isWide) {
              return (
                <div
                  className="grid h-full w-full grid-cols-4 items-center"
                  style={{ padding: '10cqh 3.2cqw', gap: '1.8cqw' }}
                >
                  {slots.map((slot, idx) => {
                    const parts = getZonedClockParts(now, slot.timeZone);
                    const matched = findWorldClockCity(slot);
                    const name = matched
                      ? lang === 'zh-CN'
                        ? matched.zhName
                        : matched.enName
                      : slot.cityLabel;
                    const dayText = formatRelativeDayText(parts.dayDiff, {
                      today: t.clockToday,
                      tomorrow: t.clockTomorrow,
                      yesterday: t.clockYesterday,
                    });
                    const diffText = formatHourDiffText(parts.offsetMinutes, lang);
                    return (
                      <div
                        key={`${slot.cityId}-${idx}`}
                        className="flex h-full min-w-0 flex-col items-center justify-between"
                      >
                        <div className="flex w-full items-center justify-center" style={{ height: '48cqh' }}>
                          <div className="aspect-square h-full max-w-full">
                            <MacClassicDial
                              dark={parts.isNight}
                              timeZone={slot.timeZone}
                              bgColor={parts.isNight ? '#2c2c2e' : '#ffffff'}
                              compact
                            />
                          </div>
                        </div>
                        <div className="flex w-full flex-col items-center text-center leading-tight">
                          <span
                            className="w-full truncate font-semibold text-white"
                            style={{ fontSize: '8.2cqh' }}
                          >
                            {name}
                          </span>
                          <span
                            className="w-full truncate text-white/60"
                            style={{ fontSize: '6.8cqh', marginTop: '0.8cqh' }}
                          >
                            {dayText}
                          </span>
                          <span
                            className="w-full truncate text-white/55 tabular-nums"
                            style={{ fontSize: '6.8cqh', marginTop: '0.4cqh' }}
                          >
                            {diffText}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            return (
              <div
                className="grid h-full w-full grid-cols-2 grid-rows-2 items-center justify-items-center"
                style={{ padding: '7cqmin', gap: '5cqmin' }}
              >
                {slots.map((slot, idx) => {
                  const parts = getZonedClockParts(now, slot.timeZone);
                  const matched = findWorldClockCity(slot);
                  const code = matched?.code || getCityCode(slot.cityLabel, slot.timeZone);
                  return (
                    <div
                      key={`${slot.cityId}-${idx}`}
                      className="flex h-full w-full items-center justify-center"
                    >
                      <div className="aspect-square h-full max-h-full max-w-full">
                        <MacClassicDial
                          dark={parts.isNight}
                          timeZone={slot.timeZone}
                          cityCode={code}
                          bgColor={parts.isNight ? '#343436' : '#ffffff'}
                          compact
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()
        ) : null}
      </div>
    </div>
  );
};
