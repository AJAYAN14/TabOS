import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { WeatherDailyItem, WeatherSnapshot, WeatherWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT, type LocaleMessages, type SupportedLang } from '../../i18n';
import { getIntlLocale, isZhLang } from '../../i18n/types';
import {
  buildHourlyTimeline,
  canFetchAutoWeatherSilently,
  fetchWeatherSnapshot,
  formatSunCountdown,
  getAppleTempBarStyle,
  getSunCycleState,
  getWeatherIconKind,
  getWeatherTheme,
  isWeatherCacheFresh,
  WEATHER_CACHE_TTL_MS,
  type HourlyTimelineEntry,
  type WeatherIconKind,
  type WeatherVisualTheme,
} from '../../platform/weather';
import { MAC_SYSTEM_FONT, MAC_WIDGET_RADIUS_CLASS } from './widgetTheme';
import { AppleLocationArrow, WeatherIcon } from './weather/WeatherIcons';
import { WeatherBackdropEffects } from './weather/WeatherBackdropEffects';

export { AppleLocationArrow, WeatherIcon, WeatherBackdropEffects };

function buildPreviewSnapshot(t: LocaleMessages): WeatherSnapshot {
  return {
    location: t.widgetPreviewWeatherCity,
    temp: '22',
    tempMax: '26',
    tempMin: '14',
    text: t.widgetPreviewWeatherSunny,
    icon: '100',
    feelsLike: '21',
    humidity: '38',
    windDir: t.widgetPreviewWeatherSouthWind,
    windScale: '2',
    uvIndex: '6',
    vis: '24',
    pressure: '1016',
    sunrise: '06:32',
    sunset: '18:24',
    hourly: [
      { fxTime: '2026-05-01T14:00+08:00', temp: '22', icon: '100', text: t.widgetPreviewWeatherSunny },
      { fxTime: '2026-05-01T15:00+08:00', temp: '24', icon: '100', text: t.widgetPreviewWeatherSunny },
      { fxTime: '2026-05-01T16:00+08:00', temp: '25', icon: '101', text: t.widgetPreviewWeatherCloudy },
      { fxTime: '2026-05-01T17:00+08:00', temp: '24', icon: '101', text: t.widgetPreviewWeatherCloudy },
      { fxTime: '2026-05-01T18:00+08:00', temp: '21', icon: '101', text: t.widgetPreviewWeatherCloudy },
      { fxTime: '2026-05-01T19:00+08:00', temp: '19', icon: '150', text: t.widgetPreviewWeatherSunny },
    ],
    daily: [
      { fxDate: '2026-05-01', tempMax: '26', tempMin: '14', iconDay: '100', textDay: t.widgetPreviewWeatherSunny },
      { fxDate: '2026-05-02', tempMax: '28', tempMin: '16', iconDay: '101', textDay: t.widgetPreviewWeatherCloudy },
      { fxDate: '2026-05-03', tempMax: '21', tempMin: '12', iconDay: '305', textDay: t.widgetPreviewWeatherLightRain, precip: '4.2' },
      { fxDate: '2026-05-04', tempMax: '24', tempMin: '11', iconDay: '100', textDay: t.widgetPreviewWeatherSunny },
      { fxDate: '2026-05-05', tempMax: '27', tempMin: '15', iconDay: '100', textDay: t.widgetPreviewWeatherSunny },
    ],
    minutely: {
      summary: t.widgetPreviewWeatherSummary,
      items: [
        '0.12', '0.16', '0.20', '0.25', '0.32', '0.38', '0.44', '0.50',
        '0.56', '0.62', '0.66', '0.60', '0.54', '0.48', '0.42', '0.36',
        '0.30', '0.26', '0.22', '0.18', '0.14', '0.10', '0.08', '0.06',
      ].map((precip, idx) => {
        const totalMin = 16 * 60 + 45 + idx * 5;
        const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
        const mm = String(totalMin % 60).padStart(2, '0');
        return { fxTime: `2026-05-01T${hh}:${mm}+08:00`, precip, type: 'rain' };
      }),
    },
    updatedAt: 0,
  };
}

export function formatHourlyLabel(fxTime: string, lang: SupportedLang): string {
  const match = fxTime.match(/T(\d{2}):/);
  const hour = match ? Number(match[1]) : new Date(fxTime).getHours();
  if (!Number.isFinite(hour)) return '--';
  if (isZhLang(lang)) return `${String(hour).padStart(2, '0')}:00`;
  if (hour === 0) return '12AM';
  if (hour === 12) return '12PM';
  return hour > 12 ? `${hour - 12}PM` : `${hour}AM`;
}

export function formatDailyLabel(
  fxDate: string,
  index: number,
  lang: SupportedLang,
  todayLabel: string
): string {
  if (index === 0) return todayLabel;
  const parsed = new Date(`${fxDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return fxDate;
  if (isZhLang(lang)) {
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return names[parsed.getDay()] ?? fxDate;
  }
  return parsed.toLocaleDateString(getIntlLocale(lang), { weekday: 'short' });
}

function wu(n: number): string {
  return `calc(var(--wu) * ${n})`;
}

function getWeatherInnerUnitStyle(heightCells: number): React.CSSProperties {
  return {
    '--wu': heightCells >= 2 ? '2.45cqh' : '4.8cqh',
  } as React.CSSProperties;
}

function getCompactCityTextStyle(name: string): React.CSSProperties {
  const len = name.trim().length;
  const n = len > 10 ? 1.5 : len > 6 ? 1.72 : 1.95;
  return { fontSize: wu(n) };
}

function getWeatherCardPaddingStyle(widthCells: number, heightCells: number): React.CSSProperties {
  if (widthCells >= 2 && heightCells >= 2) {
    return { padding: `${wu(2.3)} ${wu(2.8)}` };
  }
  if (widthCells >= 2 && heightCells === 1) {
    return { padding: `${wu(1.6)} ${wu(2.4)}` };
  }
  return { padding: `${wu(1.55)} ${wu(2.0)}` };
}

const AppleHighLowLabel: React.FC<{
  high: string;
  low: string;
  lang: SupportedLang;
  highLabel: string;
  lowLabel: string;
  size?: 'compact' | 'wide' | 'default';
}> = ({ high, low, lang, highLabel, lowLabel, size = 'default' }) => {
  if (lang !== 'zh-CN') {
    const fontScale = size === 'wide' ? 1.6 : size === 'compact' ? 1.35 : 1.48;
    return (
      <span
        style={{ fontSize: wu(fontScale) }}
        className="truncate max-w-full font-medium text-white/90 tabular-nums"
      >
        {`${highLabel}${high}° ${lowLabel}${low}°`}
      </span>
    );
  }

  const stackScale = size === 'wide' ? 1.02 : size === 'compact' ? 0.86 : 0.88;
  const numScale = size === 'wide' ? 2.2 : size === 'compact' ? 1.88 : 2.15;
  const gapScale = size === 'wide' ? 0.85 : size === 'compact' ? 0.7 : 0.95;

  return (
    <div style={{ gap: wu(gapScale) }} className="flex items-center text-white tabular-nums">
      {[
        { label: highLabel, val: high },
        { label: lowLabel, val: low },
      ].map((item) => (
        <div key={item.label} style={{ gap: wu(0.22) }} className="flex items-center">
          <div
            style={{
              fontSize: wu(stackScale),
              lineHeight: 1.02,
              gap: wu(0.04),
              transform: `translateY(${wu(0.03)})`,
            }}
            className="flex flex-col items-center justify-center font-medium text-white/80"
          >
            {Array.from(item.label).map((ch, idx) => (
              <span key={`${ch}-${idx}`}>{ch}</span>
            ))}
          </div>
          <span
            style={{ fontSize: wu(numScale) }}
            className="font-normal leading-[0.95] tracking-tight"
          >
            {item.val}°
          </span>
        </div>
      ))}
    </div>
  );
};

const SUN_CURVE_VIEW_W = 200;
const SUN_CURVE_VIEW_H = 80;
const SUN_CURVE_HORIZON_Y = 40;
const SUN_CURVE_AMP = 34;

function buildSunCurvePath(): string {
  const steps = 80;
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = (u * SUN_CURVE_VIEW_W).toFixed(2);
    const y = (
      SUN_CURVE_HORIZON_Y -
      SUN_CURVE_AMP * Math.sin((u - 0.25) * 2 * Math.PI)
    ).toFixed(2);
    parts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return parts.join(' ');
}

const SUN_CURVE_PATH = buildSunCurvePath();

function parsePreviewSunsetTime(sunrise?: string, sunset?: string): Date {
  const base = new Date(2026, 4, 1, 17, 24, 0);
  if (!sunrise || !sunset) return base;
  const parts = sunset.split(':');
  if (parts.length !== 2) return base;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return base;
  const targetMin = Math.max(0, h * 60 + m - 60);
  return new Date(2026, 4, 1, Math.floor(targetMin / 60), targetMin % 60, 0);
}

const SunsetWeatherView: React.FC<{
  snapshot: WeatherSnapshot;
  theme: WeatherVisualTheme;
  widthCells: number;
  heightCells: number;
  preview: boolean;
  onOpenModal?: () => void;
}> = ({ snapshot, theme, widthCells, heightCells, preview, onOpenModal }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const uid = useId().replace(/:/g, '');
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (preview) return;
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 60_000);
    return () => window.clearInterval(id);
  }, [preview]);

  const refNow = useMemo(
    () =>
      preview
        ? parsePreviewSunsetTime(snapshot.sunrise, snapshot.sunset)
        : new Date(nowTick),
    [preview, snapshot.sunrise, snapshot.sunset, nowTick]
  );

  const cycle = useMemo(
    () =>
      getSunCycleState(
        snapshot.sunrise,
        snapshot.sunset,
        snapshot.daily?.[1]?.sunrise,
        refNow
      ),
    [snapshot.sunrise, snapshot.sunset, snapshot.daily, refNow]
  );

  const isDaytime = cycle ? cycle.isDaytime : true;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  const eventLabel = cycle
    ? cycle.nextEvent === 'sunset'
      ? t.weatherSunset
      : t.weatherSunrise
    : t.weatherSunset;

  const countdownLabel = cycle
    ? formatSunCountdown(cycle.minutesUntil, lang, {
        soon: t.weatherSunSoon,
        min: t.weatherSunInMinutes,
        hr: t.weatherSunInHours,
      })
    : t.weatherSunUnavailable;

  const curveU = cycle ? cycle.curveU : 0.68;
  const sunTopPct =
    ((SUN_CURVE_HORIZON_Y - SUN_CURVE_AMP * Math.sin((curveU - 0.25) * 2 * Math.PI)) /
      SUN_CURVE_VIEW_H) *
    100;

  const dayClipId = `sun-day-clip-${uid}`;
  const nightClipId = `sun-night-clip-${uid}`;
  const fadeGradId = `sun-night-fade-${uid}`;

  const padStyle = getWeatherCardPaddingStyle(widthCells, heightCells);
  const innerStyle: React.CSSProperties = {
    ...getWeatherInnerUnitStyle(heightCells),
    ...padStyle,
  };
  const horizonTopClass = is2x2 ? 'top-[66%]' : 'top-[68%]';
  const curveBoxClass = is2x2 ? 'top-[44%] h-[44%]' : 'top-[50%] h-[36%]';

  const titleScale = is2x2 ? 2.1 : 1.75;
  const valueScale = is2x2 ? 4.1 : 2.85;
  const timeScale = is2x2 ? 2.05 : 1.58;
  const dotScale = is2x2 ? 1.85 : is2x1 ? 1.35 : 1.42;

  const strokeWidth = is2x2 ? 5.2 : 4.2;

  return (
    <div
      onClick={onOpenModal}
      className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
      style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
    >
      <div
        className="relative flex h-full w-full flex-col justify-between overflow-hidden"
        style={innerStyle}
      >
      <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

      {/* 地平线下方中性轻暗分区与细白地平线 */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 ${horizonTopClass} border-t border-white/45`}
        style={{
          background: isDaytime ? 'rgba(0, 0, 0, 0.14)' : 'rgba(0, 0, 0, 0.22)',
        }}
      />

      {/* 太阳运行正弦弧线与当前位置圆点（容器 50% 严格对齐地平线） */}
      <div className={`pointer-events-none absolute inset-x-0 ${curveBoxClass}`}>
        <svg
          viewBox={`0 0 ${SUN_CURVE_VIEW_W} ${SUN_CURVE_VIEW_H}`}
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <clipPath id={dayClipId}>
              <rect x="0" y="0" width={SUN_CURVE_VIEW_W} height={SUN_CURVE_HORIZON_Y} />
            </clipPath>
            <clipPath id={nightClipId}>
              <rect
                x="0"
                y={SUN_CURVE_HORIZON_Y}
                width={SUN_CURVE_VIEW_W}
                height={SUN_CURVE_VIEW_H - SUN_CURVE_HORIZON_Y}
              />
            </clipPath>
            <linearGradient id={fadeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="16%" stopColor="#FFFFFF" stopOpacity="0.2" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.2" />
              <stop offset="84%" stopColor="#FFFFFF" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={SUN_CURVE_PATH}
            fill="none"
            stroke={`url(#${fadeGradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            clipPath={`url(#${nightClipId})`}
          />
          <path
            d={SUN_CURVE_PATH}
            fill="none"
            stroke="rgba(255,255,255,0.82)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            clipPath={`url(#${dayClipId})`}
          />
        </svg>

        {cycle && (
          <span
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
              isDaytime
                ? 'bg-white shadow-[0_0_10px_2px_rgba(255,255,255,0.92),0_0_22px_5px_rgba(255,250,225,0.45)]'
                : 'bg-white/75 shadow-[0_0_8px_1px_rgba(255,255,255,0.42)]'
            }`}
            style={{
              width: wu(dotScale),
              height: wu(dotScale),
              left: `${curveU * 100}%`,
              top: `${sunTopPct}%`,
            }}
          />
        )}
      </div>

      {/* 左上角事件与倒计时 */}
      <div className="relative z-10 flex flex-col items-start">
        <span
          style={{ fontSize: wu(titleScale) }}
          className="font-semibold leading-tight tracking-tight text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
        >
          {eventLabel}
        </span>
        <span
          style={{ marginTop: wu(0.15), fontSize: wu(valueScale) }}
          className="truncate max-w-full font-semibold leading-tight tracking-[-0.02em] text-white tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]"
        >
          {countdownLabel}
        </span>
      </div>

      {/* 底部日出与日落时刻 */}
      <div
        style={{ fontSize: wu(timeScale) }}
        className="relative z-10 flex items-center justify-between font-semibold leading-none tracking-tight text-white/92 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
      >
        <span>{cycle?.sunrise || snapshot.sunrise || '--:--'}</span>
        <span>{cycle?.sunset || snapshot.sunset || '--:--'}</span>
      </div>
      </div>
    </div>
  );
};

const SunEventIcon: React.FC<{
  event: 'sunrise' | 'sunset';
  className?: string;
  style?: React.CSSProperties;
}> = ({ event, className = 'h-6 w-6', style }) => (
  <svg viewBox="0 0 28 28" className={className} style={style} fill="none" aria-hidden="true">
    <path
      d="M5 19.5h18"
      stroke="rgba(255,255,255,0.85)"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M8.5 19.5a5.5 5.5 0 0 1 11 0"
      fill="#FFD60A"
      stroke="#FFD60A"
      strokeWidth="1.2"
    />
    {event === 'sunrise' ? (
      <path
        d="M14 11V5.5m0 0-2.6 2.6M14 5.5l2.6 2.6"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <path
        d="M14 5.5V11m0 0-2.6-2.6M14 11l2.6-2.6"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

function formatMinutelyClock(fxTime?: string): string {
  if (!fxTime) return '';
  const match = fxTime.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

const PrecipWeatherView: React.FC<{
  snapshot: WeatherSnapshot;
  theme: WeatherVisualTheme;
  isAutoLocation: boolean;
  widthCells: number;
  heightCells: number;
  onOpenModal?: () => void;
}> = ({ snapshot, theme, isAutoLocation, widthCells, heightCells, onOpenModal }) => {
  const t = useT();
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  const minutely = snapshot.minutely;
  const rawItems = minutely?.items?.slice(0, 24) ?? [];
  const barCount = 24;
  const hasMinutely = rawItems.length > 0;
  const values = Array.from({ length: barCount }, (_, idx) => {
    const val = Number(rawItems[idx]?.precip ?? 0);
    return Number.isFinite(val) ? Math.max(0, val) : 0;
  });
  const maxVal = Math.max(0.5, ...values);
  const hasRain = values.some((v) => v > 0.01);

  const summaryText = hasMinutely
    ? minutely?.summary || (hasRain ? snapshot.text : t.weatherPrecipNoRain)
    : t.weatherPrecipUnavailable;

  const midTime = formatMinutelyClock(rawItems[Math.floor(rawItems.length / 2)]?.fxTime) || '+1h';
  const endTime =
    formatMinutelyClock(rawItems[rawItems.length - 1]?.fxTime) || t.weatherPrecipLater;

  const padStyle = getWeatherCardPaddingStyle(widthCells, heightCells);
  const innerStyle: React.CSSProperties = {
    ...getWeatherInnerUnitStyle(heightCells),
    ...padStyle,
  };
  const barAreaHeight = is2x2 ? 14 : is2x1 ? 4.8 : 5.6;

  return (
    <div
      onClick={onOpenModal}
      className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
      style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
    >
      <div
        className="relative flex h-full w-full flex-col justify-between overflow-hidden"
        style={innerStyle}
      >
      <WeatherBackdropEffects
        glowColor={theme.glowColor}
        isNight={theme.isNight}
        kind={theme.kind}
      />

      <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0 flex flex-col">
          <div style={{ gap: wu(0.4) }} className="flex items-center">
            <span
              style={
                is2x2
                  ? { fontSize: wu(2.1) }
                  : is2x1
                  ? { fontSize: wu(2.05) }
                  : getCompactCityTextStyle(snapshot.location)
              }
              className="truncate font-semibold leading-tight tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
            >
              {snapshot.location}
            </span>
            {isAutoLocation && (
              <span
                style={{ width: wu(is2x2 || is2x1 ? 1.4 : 1.28), height: wu(is2x2 || is2x1 ? 1.4 : 1.28) }}
                className="flex shrink-0 items-center justify-center"
              >
                <AppleLocationArrow className="h-full w-full" />
              </span>
            )}
          </div>
          <div
            style={{ fontSize: wu(is2x2 ? 6.2 : is2x1 ? 5.4 : 5.45) }}
            className="-ml-[0.04em] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]"
          >
            {snapshot.temp}°
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end text-right">
          <span
            style={{
              marginRight: wu(is2x2 ? -0.34 : -0.28),
              width: wu(is2x2 ? 3.6 : 2.95),
              height: wu(is2x2 ? 3.6 : 2.95),
            }}
            className="flex items-center justify-center"
          >
            <WeatherIcon kind={theme.kind} className="h-full w-full" />
          </span>
          <span
            style={{ marginTop: wu(0.1), fontSize: wu(is2x2 ? 1.6 : 1.4) }}
            className="font-semibold leading-tight text-white/95"
          >
            {snapshot.text}
          </span>
          <span
            style={{ marginTop: wu(0.12), fontSize: wu(is2x2 ? 1.4 : 1.26) }}
            className="font-medium text-white/80 tabular-nums"
          >
            {snapshot.tempMax}°/{snapshot.tempMin}°
          </span>
        </div>
      </div>

      <div style={{ gap: wu(0.5) }} className="relative z-10 flex flex-col">
        <span
          style={{ fontSize: wu(is2x2 ? 1.58 : is2x1 ? 1.32 : 1.28) }}
          className="truncate font-medium text-white/90"
        >
          {summaryText}
        </span>

        <div
          style={{ gap: wu(0.3), height: wu(barAreaHeight) }}
          className="flex w-full items-end"
        >
          {values.map((val, idx) => {
            const isActive = hasMinutely && val > 0.01;
            const heightPct = isActive
              ? Math.max(22, Math.min(100, Math.round((val / maxVal) * 100)))
              : 12;
            return (
              <span
                key={`precip-${idx}`}
                className={`flex-1 rounded-full transition-all duration-300 ${
                  isActive ? 'bg-white/88' : 'bg-white/26'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>

        <div
          style={{ fontSize: wu(is2x2 ? 1.25 : 1.14) }}
          className="flex items-center justify-between font-medium leading-none text-white/75 tabular-nums"
        >
          <span>{t.weatherNow}</span>
          {hasMinutely && <span>{midTime}</span>}
          <span>{endTime}</span>
        </div>
      </div>
      </div>
    </div>
  );
};

interface WeatherWidgetProps {
  data: WeatherWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<WeatherWidgetData>) => void;
  onOpenModal?: () => void;
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({
  data,
  widthCells = 1,
  heightCells = 1,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const failedAtRef = useRef(0);

  const snapshot = preview ? buildPreviewSnapshot(t) : data.cached ?? null;
  const theme = getWeatherTheme(snapshot?.icon, snapshot?.sunrise, snapshot?.sunset);
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const isAutoLocation = data.locationMode === 'auto' && !snapshot?.isFallbackLocation;

  const loadWeather = useCallback(
    async (force = false) => {
      if (preview || !onUpdate) return;
      if (inFlightRef.current) return;
      if (!force && isWeatherCacheFresh(data.cached)) return;
      if (!force && Date.now() - failedAtRef.current < 60_000) return;
      if (!force && data.locationMode === 'auto') {
        const hasRealCoord = Boolean(data.cached?.coord && !data.cached.isFallbackLocation);
        const allowed = await canFetchAutoWeatherSilently(hasRealCoord);
        if (!allowed) return;
      }
      inFlightRef.current = true;
      setLoading(true);
      setErrorMsg(null);
      try {
        const fresh = await fetchWeatherSnapshot({
          locationMode: data.locationMode,
          customLocationId: data.customLocationId,
          customLocationName: data.customLocationName,
          apiHost: data.apiHost,
          apiKey: data.apiKey,
          coord: data.cached?.coord,
          existingClimate: data.cached?.climateAverages,
        });
        failedAtRef.current = 0;
        onUpdate({ cached: fresh });
      } catch (err) {
        failedAtRef.current = Date.now();
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
      } finally {
        inFlightRef.current = false;
        setLoading(false);
      }
    },
    [
      preview,
      onUpdate,
      data.cached,
      data.locationMode,
      data.customLocationId,
      data.customLocationName,
      data.apiHost,
      data.apiKey,
      t.weatherMissingConfig,
      t.weatherLoadFailed,
    ]
  );

  useEffect(() => {
    if (preview) return;
    void loadWeather(false);
    const id = window.setInterval(() => {
      void loadWeather(false);
    }, WEATHER_CACHE_TTL_MS);
    return () => window.clearInterval(id);
  }, [preview, loadWeather]);

  const hourlyTimeline: HourlyTimelineEntry[] = useMemo(
    () =>
      buildHourlyTimeline(
        snapshot?.hourly ?? [],
        snapshot?.sunrise,
        snapshot?.sunset,
        snapshot?.daily?.[1]?.sunrise,
        6
      ),
    [snapshot?.hourly, snapshot?.sunrise, snapshot?.sunset, snapshot?.daily]
  );
  const compactHourlyTimeline: HourlyTimelineEntry[] = useMemo(
    () =>
      buildHourlyTimeline(
        snapshot?.hourly ?? [],
        snapshot?.sunrise,
        snapshot?.sunset,
        snapshot?.daily?.[1]?.sunrise,
        3
      ),
    [snapshot?.hourly, snapshot?.sunrise, snapshot?.sunset, snapshot?.daily]
  );
  const dailyList: WeatherDailyItem[] = useMemo(
    () => (snapshot?.daily ?? []).slice(0, 5),
    [snapshot?.daily]
  );

  const weekTempBounds = useMemo(() => {
    if (dailyList.length === 0) return { min: 0, max: 30 };
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const d of dailyList) {
      const dMin = Number(d.tempMin);
      const dMax = Number(d.tempMax);
      if (Number.isFinite(dMin) && dMin < min) min = dMin;
      if (Number.isFinite(dMax) && dMax > max) max = dMax;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 30 };
    return { min, max };
  }, [dailyList]);

  const cardPadStyle = getWeatherCardPaddingStyle(widthCells, heightCells);
  const innerUnitStyle: React.CSSProperties = {
    ...getWeatherInnerUnitStyle(heightCells),
    ...cardPadStyle,
  };

  if (!snapshot) {
    return (
      <div
        onClick={onOpenModal}
        className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.18)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
      >
        <div
          className="relative flex h-full w-full flex-col justify-between overflow-hidden"
          style={innerUnitStyle}
        >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />
        <span
          style={{ width: wu(4.6), height: wu(4.6) }}
          className={`relative z-10 flex shrink-0 items-center justify-center ${loading ? 'animate-pulse' : ''}`}
        >
          <WeatherIcon kind="partly-cloudy" className="h-full w-full" />
        </span>
        <div style={{ gap: wu(0.7) }} className="relative z-10 flex flex-col items-start">
          <span
            style={{ fontSize: wu(1.52) }}
            className="font-semibold leading-snug text-white/92 line-clamp-2"
          >
            {loading
              ? t.weatherLoading
              : errorMsg === t.weatherMissingConfig
              ? t.weatherSetupPrompt
              : errorMsg || t.weatherLoadFailed}
          </span>
          {!loading && errorMsg && errorMsg !== t.weatherMissingConfig && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                void loadWeather(true);
              }}
              style={{ padding: `${wu(0.42)} ${wu(1.6)}`, fontSize: wu(1.32) }}
              className="rounded-full bg-white/18 font-medium hover:bg-white/28 transition cursor-pointer"
            >
              {t.weatherRetry}
            </button>
          )}
        </div>
        </div>
      </div>
    );
  }

  if (!is2x2 && data.viewMode === 'sunset') {
    return (
      <SunsetWeatherView
        snapshot={snapshot}
        theme={theme}
        widthCells={widthCells}
        heightCells={heightCells}
        preview={preview}
        onOpenModal={onOpenModal}
      />
    );
  }

  if (!is2x2 && data.viewMode === 'precip') {
    return (
      <PrecipWeatherView
        snapshot={snapshot}
        theme={theme}
        isAutoLocation={isAutoLocation}
        widthCells={widthCells}
        heightCells={heightCells}
        onOpenModal={onOpenModal}
      />
    );
  }

  if (is2x2) {
    const currentNum = Number(snapshot.temp);
    const hasHourlyPop = hourlyTimeline.some(
      (entry) => entry.kind === 'hour' && Number(entry.item.pop ?? 0) >= 30
    );
    const dailyGridTemplate =
      lang === 'zh-CN'
        ? `2.6em ${wu(3)} 2.8em 1fr 2.8em`
        : `3.4em ${wu(3)} 2.8em 1fr 2.8em`;
    return (
      <div
        onClick={onOpenModal}
        className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_16px_38px_rgba(0,0,0,0.24),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
      >
        <div
          className="relative flex h-full w-full flex-col justify-between overflow-hidden"
          style={innerUnitStyle}
        >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

        {/* 顶部概览 */}
        <div style={{ paddingBottom: wu(0.55) }} className="relative z-10 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex flex-col">
            <div style={{ gap: wu(0.55) }} className="flex items-center">
              <span
                style={{ fontSize: wu(2.1) }}
                className="truncate font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
              >
                {snapshot.location}
              </span>
              {isAutoLocation && (
                <span
                  style={{ width: wu(1.45), height: wu(1.45) }}
                  className="flex shrink-0 items-center justify-center"
                >
                  <AppleLocationArrow className="h-full w-full" />
                </span>
              )}
            </div>
            <div
              style={{ marginTop: wu(0.15), fontSize: wu(6.4) }}
              className="-ml-[0.04em] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]"
            >
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <span
              style={{ marginRight: wu(-0.34), width: wu(3.8), height: wu(3.8) }}
              className="flex items-center justify-center"
            >
              <WeatherIcon kind={theme.kind} className="h-full w-full" />
            </span>
            <span style={{ marginTop: wu(0.2), fontSize: wu(1.68) }} className="font-semibold leading-tight">
              {snapshot.text}
            </span>
            <div style={{ marginTop: wu(0.25) }}>
              <AppleHighLowLabel
                high={snapshot.tempMax}
                low={snapshot.tempMin}
                lang={lang}
                highLabel={t.weatherHighShort}
                lowLabel={t.weatherLowShort}
                size="compact"
              />
            </div>
          </div>
        </div>

        {/* 6 小时逐小时预报（穿插日出/日落） */}
        {hourlyTimeline.length > 0 && (
          <>
            <div className="relative z-10 h-px w-full bg-white/20 shrink-0" />
            <div
              style={{ gap: wu(0.5), paddingTop: wu(0.5), paddingBottom: wu(0.5) }}
              className="relative z-10 grid grid-cols-6 shrink-0"
            >
              {hourlyTimeline.map((entry, idx) => {
                if (entry.kind === 'sun') {
                  return (
                    <div
                      key={`sun-2x2-${entry.event}-${entry.timeLabel}-${idx}`}
                      style={{ gap: wu(0.42) }}
                      className="flex flex-col items-center justify-between"
                    >
                      <span
                        style={{ fontSize: wu(1.42) }}
                        className="whitespace-nowrap font-semibold text-white/85 leading-none tabular-nums"
                      >
                        {entry.timeLabel}
                      </span>
                      <div
                        style={hasHourlyPop ? { minHeight: wu(4.35) } : { height: wu(3.1) }}
                        className={`flex flex-col items-center ${
                          hasHourlyPop ? 'justify-start' : 'justify-center'
                        }`}
                      >
                        <SunEventIcon
                          event={entry.event}
                          style={{ width: wu(3.1), height: wu(3.1) }}
                          className="shrink-0"
                        />
                      </div>
                      <span
                        style={{ height: wu(1.8), fontSize: wu(1.52) }}
                        className="flex items-center justify-center font-semibold leading-none text-white/95"
                      >
                        {entry.event === 'sunrise' ? t.weatherSunrise : t.weatherSunset}
                      </span>
                    </div>
                  );
                }

                const hour = entry.item;
                const isNow = entry.isNow;
                const hourKind = isNow ? theme.kind : getWeatherIconKind(hour.icon);
                const hourTemp = isNow ? snapshot.temp : hour.temp;
                const popVal = Number(hour.pop ?? 0);
                return (
                  <div
                    key={hour.fxTime}
                    style={{ gap: wu(0.42) }}
                    className="flex flex-col items-center justify-between"
                  >
                    <span
                      style={{ fontSize: wu(1.42) }}
                      className="whitespace-nowrap font-semibold text-white/80 leading-none tabular-nums"
                    >
                      {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <div
                      style={hasHourlyPop ? { minHeight: wu(4.35) } : { height: wu(3.1) }}
                      className={`flex flex-col items-center ${
                        hasHourlyPop ? 'justify-start' : 'justify-center'
                      }`}
                    >
                      <span
                        style={{ width: wu(3.1), height: wu(3.1) }}
                        className="flex shrink-0 items-center justify-center"
                      >
                        <WeatherIcon kind={hourKind} className="h-full w-full" />
                      </span>
                      {popVal >= 30 && (
                        <span
                          style={{ marginTop: wu(0.15), fontSize: wu(1.08) }}
                          className="font-semibold leading-none text-[#8AD4FF] tabular-nums"
                        >
                          {popVal}%
                        </span>
                      )}
                    </div>
                    <span
                      style={{ height: wu(1.8), fontSize: wu(1.72) }}
                      className="flex items-center justify-center pl-[0.22em] font-semibold leading-none tabular-nums"
                    >
                      {hourTemp}°
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* 5 日预报及苹果温标范围条 */}
        {dailyList.length > 0 && (
          <>
            <div className="relative z-10 h-px w-full bg-white/22 shrink-0" />
            <div
              style={{ paddingTop: wu(0.55) }}
              className="relative z-10 flex flex-1 min-h-0 flex-col justify-between"
            >
              {dailyList.map((day, idx) => {
                const dayMin = Number(day.tempMin);
                const dayMax = Number(day.tempMax);
                const bar = getAppleTempBarStyle(
                  dayMin,
                  dayMax,
                  weekTempBounds.min,
                  weekTempBounds.max,
                  idx === 0 && Number.isFinite(currentNum) ? currentNum : undefined
                );
                const dayKind = getWeatherIconKind(day.iconDay, false);

                return (
                  <div
                    key={day.fxDate || idx}
                    style={{
                      gridTemplateColumns: dailyGridTemplate,
                      gap: wu(1),
                      fontSize: wu(1.62),
                    }}
                    className="grid items-center"
                  >
                    <span className="truncate font-semibold text-white/95">
                      {formatDailyLabel(day.fxDate, idx, lang, t.weatherToday)}
                    </span>
                    <div className="flex items-center justify-center">
                      <span
                        style={{ width: wu(2.8), height: wu(2.8) }}
                        className="flex items-center justify-center"
                      >
                        <WeatherIcon kind={dayKind} className="h-full w-full" />
                      </span>
                    </div>
                    <span className="whitespace-nowrap text-right font-medium text-white/70 tabular-nums">
                      {day.tempMin}°
                    </span>
                    <div
                      style={{ height: wu(0.62) }}
                      className="relative w-full rounded-full bg-black/22 overflow-visible"
                    >
                      <div
                        className="absolute top-0 bottom-0 rounded-full"
                        style={{
                          left: `${bar.leftPct}%`,
                          width: `${bar.widthPct}%`,
                          background: bar.gradient,
                        }}
                      />
                      {bar.dotPct !== null && (
                        <span
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
                          style={{
                            width: wu(1.08),
                            height: wu(1.08),
                            left: `${bar.dotPct}%`,
                          }}
                        />
                      )}
                    </div>
                    <span className="whitespace-nowrap text-right font-semibold text-white tabular-nums">
                      {day.tempMax}°
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
        </div>
      </div>
    );
  }

  if (is2x1) {
    const hasHourlyPop = hourlyTimeline.some(
      (entry) => entry.kind === 'hour' && Number(entry.item.pop ?? 0) >= 30
    );
    return (
      <div
        onClick={onOpenModal}
        className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
      >
        <div
          className="relative flex h-full w-full flex-col justify-between overflow-hidden"
          style={innerUnitStyle}
        >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

        {/* 上半区：左城市温度，右天气图标概况 */}
        <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex flex-col">
            <div style={{ gap: wu(0.45) }} className="flex items-center">
              <span
                style={{ fontSize: wu(2.15) }}
                className="truncate font-semibold leading-tight tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
              >
                {snapshot.location}
              </span>
              {isAutoLocation && (
                <span
                  style={{ width: wu(1.45), height: wu(1.45) }}
                  className="flex shrink-0 items-center justify-center"
                >
                  <AppleLocationArrow className="h-full w-full" />
                </span>
              )}
            </div>
            <div
              style={{ fontSize: wu(6.2) }}
              className="-ml-[0.04em] font-normal leading-[0.92] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]"
            >
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <span
              style={{ marginRight: wu(-0.3), width: wu(3.4), height: wu(3.4) }}
              className="flex items-center justify-center"
            >
              <WeatherIcon kind={theme.kind} className="h-full w-full" />
            </span>
            <span style={{ marginTop: wu(0.1), fontSize: wu(1.75) }} className="font-semibold leading-tight">
              {snapshot.text}
            </span>
            <div style={{ marginTop: wu(0.18) }}>
              <AppleHighLowLabel
                high={snapshot.tempMax}
                low={snapshot.tempMin}
                lang={lang}
                highLabel={t.weatherHighShort}
                lowLabel={t.weatherLowShort}
                size="wide"
              />
            </div>
          </div>
        </div>

        {/* 下半区：6 列逐小时预报条（穿插日出/日落），缺失时降级展示体感/湿度/风力 */}
        {hourlyTimeline.length > 0 ? (
          <div
            style={{ gap: wu(0.45), paddingTop: wu(0.2) }}
            className="relative z-10 grid grid-cols-6"
          >
            {hourlyTimeline.map((entry, idx) => {
              if (entry.kind === 'sun') {
                return (
                  <div
                    key={`sun-2x1-${entry.event}-${entry.timeLabel}-${idx}`}
                    style={{ gap: wu(0.3) }}
                    className="flex flex-col items-center justify-end"
                  >
                    <span
                      style={{ fontSize: wu(1.52) }}
                      className="whitespace-nowrap font-semibold text-white/85 leading-none tabular-nums"
                    >
                      {entry.timeLabel}
                    </span>
                    <div
                      style={hasHourlyPop ? { minHeight: wu(4.35) } : { height: wu(3) }}
                      className={`flex flex-col items-center ${
                        hasHourlyPop ? 'justify-start' : 'justify-center'
                      }`}
                    >
                      <SunEventIcon
                        event={entry.event}
                        style={{ width: wu(3), height: wu(3) }}
                        className="shrink-0"
                      />
                    </div>
                    <span
                      style={{ height: wu(1.9), fontSize: wu(1.6) }}
                      className="flex items-center justify-center font-semibold leading-none text-white/95"
                    >
                      {entry.event === 'sunrise' ? t.weatherSunrise : t.weatherSunset}
                    </span>
                  </div>
                );
              }

              const hour = entry.item;
              const isNow = entry.isNow;
              const hourKind = isNow ? theme.kind : getWeatherIconKind(hour.icon);
              const hourTemp = isNow ? snapshot.temp : hour.temp;
              const popVal = Number(hour.pop ?? 0);
              return (
                <div
                  key={hour.fxTime}
                  style={{ gap: wu(0.3) }}
                  className="flex flex-col items-center justify-end"
                >
                  <span
                    style={{ fontSize: wu(1.52) }}
                    className="whitespace-nowrap font-semibold text-white/80 leading-none tabular-nums"
                  >
                    {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                  </span>
                  <div
                    style={hasHourlyPop ? { minHeight: wu(4.35) } : { height: wu(3) }}
                    className={`flex flex-col items-center ${
                      hasHourlyPop ? 'justify-start' : 'justify-center'
                    }`}
                  >
                    <span
                      style={{ width: wu(3), height: wu(3) }}
                      className="flex shrink-0 items-center justify-center"
                    >
                      <WeatherIcon kind={hourKind} className="h-full w-full" />
                    </span>
                    {popVal >= 30 && (
                      <span
                        style={{ marginTop: wu(0.15), fontSize: wu(1.18) }}
                        className="font-semibold leading-none text-[#8AD4FF] tabular-nums"
                      >
                        {popVal}%
                      </span>
                    )}
                  </div>
                  <span
                    style={{ height: wu(1.9), fontSize: wu(1.82) }}
                    className="flex items-center justify-center pl-[0.22em] font-semibold leading-none tabular-nums"
                  >
                    {hourTemp}°
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{ fontSize: wu(1.65), paddingTop: wu(0.3) }}
            className="relative z-10 flex items-center justify-between text-white/85"
          >
            <span>
              {t.weatherFeelsLike} {snapshot.feelsLike}°
            </span>
            <span>
              {t.weatherHumidity} {snapshot.humidity}%
            </span>
            {snapshot.windDir && (
              <span>
                {snapshot.windDir} {snapshot.windScale ?? ''}
              </span>
            )}
          </div>
        )}
        </div>
      </div>
    );
  }

  const detailSlot = data.detailSlot ?? 'overview';

  if (detailSlot !== 'overview') {
    const nextTwoDays = dailyList.slice(1, 3);
    const windLabel = snapshot.windScale
      ? `${snapshot.windScale}${t.weatherWindScaleUnit}`
      : '--';

    return (
      <div
        onClick={onOpenModal}
        className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
      >
        <div
          className="relative flex h-full w-full flex-col justify-between overflow-hidden"
          style={innerUnitStyle}
        >
        <WeatherBackdropEffects
          glowColor={theme.glowColor}
          isNight={theme.isNight}
          kind={theme.kind}
        />

        <div style={{ gap: wu(0.5) }} className="relative z-10 flex items-start justify-between">
          <div className="min-w-0 flex flex-col">
            <div style={{ gap: wu(0.35) }} className="flex items-center">
              <span
                style={getCompactCityTextStyle(snapshot.location)}
                className="truncate font-semibold leading-tight tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
              >
                {snapshot.location}
              </span>
              {isAutoLocation && (
                <span
                  style={{ width: wu(1.28), height: wu(1.28) }}
                  className="flex shrink-0 items-center justify-center"
                >
                  <AppleLocationArrow className="h-full w-full" />
                </span>
              )}
            </div>
            <div
              style={{ marginTop: wu(0.06), fontSize: wu(5.6) }}
              className="-ml-[0.04em] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]"
            >
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <span
              style={{ marginRight: wu(-0.28), width: wu(3), height: wu(3) }}
              className="flex items-center justify-center"
            >
              <WeatherIcon kind={theme.kind} className="h-full w-full" />
            </span>
            <span
              style={{ marginTop: wu(0.1), fontSize: wu(1.45) }}
              className="font-semibold leading-tight text-white/95"
            >
              {snapshot.text}
            </span>
            <span
              style={{ marginTop: wu(0.1), fontSize: wu(1.32) }}
              className="font-medium text-white/82 tabular-nums"
            >
              {snapshot.tempMax}°/{snapshot.tempMin}°
            </span>
          </div>
        </div>

        <div
          style={{ borderRadius: wu(1.6), padding: `${wu(1)} ${wu(1.2)}` }}
          className="relative z-10 border border-white/14 bg-black/14"
        >
          {detailSlot === 'metrics' && (
            <div style={{ gap: wu(0.4) }} className="grid grid-cols-3 text-center tabular-nums">
              <div className="flex flex-col items-center">
                <span style={{ fontSize: wu(1.18) }} className="font-medium text-white/70">
                  {t.weatherFeelsLike}
                </span>
                <span style={{ marginTop: wu(0.18), fontSize: wu(1.85) }} className="font-semibold leading-none">
                  {snapshot.feelsLike}°
                </span>
              </div>
              <div className="flex flex-col items-center">
                <span style={{ fontSize: wu(1.18) }} className="font-medium text-white/70">
                  {t.weatherHumidity}
                </span>
                <span style={{ marginTop: wu(0.18), fontSize: wu(1.85) }} className="font-semibold leading-none">
                  {snapshot.humidity}%
                </span>
              </div>
              <div className="flex flex-col items-center">
                <span style={{ fontSize: wu(1.18) }} className="font-medium text-white/70">
                  {snapshot.windDir ? snapshot.windDir.slice(0, 2) : t.weatherWind}
                </span>
                <span style={{ marginTop: wu(0.18), fontSize: wu(1.85) }} className="font-semibold leading-none">
                  {windLabel}
                </span>
              </div>
            </div>
          )}

          {detailSlot === 'hourly' && (
            <div style={{ gap: wu(0.35) }} className="grid grid-cols-3 text-center tabular-nums">
              {compactHourlyTimeline.map((entry, idx) => {
                if (entry.kind === 'sun') {
                  return (
                    <div
                      key={`sun-1x1-${entry.event}-${idx}`}
                      style={{ gap: wu(0.25) }}
                      className="flex flex-col items-center justify-between"
                    >
                      <span
                        style={{ fontSize: wu(1.12) }}
                        className="whitespace-nowrap font-medium text-white/78 leading-none"
                      >
                        {entry.timeLabel}
                      </span>
                      <SunEventIcon
                        event={entry.event}
                        style={{ width: wu(2.5), height: wu(2.5) }}
                        className="shrink-0"
                      />
                      <span
                        style={{ height: wu(1.55), fontSize: wu(1.28) }}
                        className="flex items-center justify-center font-semibold leading-none"
                      >
                        {entry.event === 'sunrise' ? t.weatherSunrise : t.weatherSunset}
                      </span>
                    </div>
                  );
                }
                const hour = entry.item;
                return (
                  <div
                    key={hour.fxTime}
                    style={{ gap: wu(0.25) }}
                    className="flex flex-col items-center justify-between"
                  >
                    <span
                      style={{ fontSize: wu(1.12) }}
                      className="whitespace-nowrap font-medium text-white/78 leading-none"
                    >
                      {entry.isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <span
                      style={{ width: wu(2.5), height: wu(2.5) }}
                      className="flex shrink-0 items-center justify-center"
                    >
                      <WeatherIcon
                        kind={entry.isNow ? theme.kind : getWeatherIconKind(hour.icon)}
                        className="h-full w-full"
                      />
                    </span>
                    <span
                      style={{ height: wu(1.55), fontSize: wu(1.48) }}
                      className="flex items-center justify-center pl-[0.15em] font-semibold leading-none"
                    >
                      {entry.isNow ? snapshot.temp : hour.temp}°
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {detailSlot === 'daily' && (
            <div style={{ gap: wu(0.58) }} className="flex flex-col tabular-nums">
              {nextTwoDays.map((day, idx) => (
                <div
                  key={day.fxDate || idx}
                  style={{ gap: wu(0.4), fontSize: wu(1.42) }}
                  className="grid grid-cols-[1fr_auto_1fr] items-center font-medium"
                >
                  <span className="truncate text-left text-white/88">
                    {idx === 0 ? t.weatherTomorrow : t.weatherDayAfter}
                  </span>
                  <div className="flex items-center justify-center">
                    <span
                      style={{ width: wu(2.45), height: wu(2.45) }}
                      className="flex items-center justify-center"
                    >
                      <WeatherIcon
                        kind={getWeatherIconKind(day.iconDay, false)}
                        className="h-full w-full"
                      />
                    </span>
                  </div>
                  <span className="whitespace-nowrap text-right font-semibold text-white">
                    {day.tempMax}°/{day.tempMin}°
                  </span>
                </div>
              ))}
            </div>
          )}

          {detailSlot === 'sun' && (
            <div style={{ gap: wu(0.62) }} className="flex flex-col tabular-nums">
              <div style={{ fontSize: wu(1.48) }} className="flex items-center justify-between">
                <span style={{ gap: wu(0.48) }} className="flex items-center text-white/85">
                  <SunEventIcon
                    event="sunrise"
                    style={{ width: wu(2.3), height: wu(2.3) }}
                    className="shrink-0"
                  />
                  {t.weatherSunrise}
                </span>
                <span className="font-semibold text-white">{snapshot.sunrise || '--:--'}</span>
              </div>
              <div style={{ fontSize: wu(1.48) }} className="flex items-center justify-between">
                <span style={{ gap: wu(0.48) }} className="flex items-center text-white/85">
                  <SunEventIcon
                    event="sunset"
                    style={{ width: wu(2.3), height: wu(2.3) }}
                    className="shrink-0"
                  />
                  {t.weatherSunset}
                </span>
                <span className="font-semibold text-white">{snapshot.sunset || '--:--'}</span>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
      style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT, containerType: 'size' }}
    >
      <div
        className="relative flex h-full w-full flex-col justify-between overflow-hidden"
        style={innerUnitStyle}
      >
      <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

      <div className="relative z-10 flex flex-col">
        <div style={{ gap: wu(0.45) }} className="flex items-center">
          <span
            style={getCompactCityTextStyle(snapshot.location)}
            className="truncate font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
          >
            {snapshot.location}
          </span>
          {isAutoLocation && (
            <span
              style={{ width: wu(1.28), height: wu(1.28) }}
              className="flex shrink-0 items-center justify-center"
            >
              <AppleLocationArrow className="h-full w-full" />
            </span>
          )}
        </div>

        <div
          style={{ marginTop: wu(0.08), fontSize: wu(5.75) }}
          className="-ml-[0.04em] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]"
        >
          {snapshot.temp}°
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-start">
        <span
          style={{ marginLeft: wu(-0.26), width: wu(2.75), height: wu(2.75) }}
          className="flex items-center justify-center"
        >
          <WeatherIcon kind={theme.kind} className="h-full w-full" />
        </span>
        <span
          style={{ marginTop: wu(0.15), fontSize: wu(1.58) }}
          className="truncate max-w-full font-semibold leading-tight"
        >
          {snapshot.text}
        </span>
        <div style={{ marginTop: wu(0.35) }}>
          <AppleHighLowLabel
            high={snapshot.tempMax}
            low={snapshot.tempMin}
            lang={lang}
            highLabel={t.weatherHighShort}
            lowLabel={t.weatherLowShort}
            size="default"
          />
        </div>
      </div>
      </div>
    </div>
  );
};
