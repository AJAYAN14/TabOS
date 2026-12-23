import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { WeatherDailyItem, WeatherSnapshot, WeatherWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  buildHourlyTimeline,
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

const PREVIEW_SNAPSHOT: WeatherSnapshot = {
  location: '北京',
  temp: '22',
  tempMax: '26',
  tempMin: '14',
  text: '晴',
  icon: '100',
  feelsLike: '21',
  humidity: '38',
  windDir: '南风',
  windScale: '2',
  uvIndex: '6',
  vis: '24',
  pressure: '1016',
  sunrise: '06:32',
  sunset: '18:24',
  hourly: [
    { fxTime: '2026-05-01T14:00+08:00', temp: '22', icon: '100', text: '晴' },
    { fxTime: '2026-05-01T15:00+08:00', temp: '24', icon: '100', text: '晴' },
    { fxTime: '2026-05-01T16:00+08:00', temp: '25', icon: '101', text: '多云' },
    { fxTime: '2026-05-01T17:00+08:00', temp: '24', icon: '101', text: '多云' },
    { fxTime: '2026-05-01T18:00+08:00', temp: '21', icon: '101', text: '多云' },
    { fxTime: '2026-05-01T19:00+08:00', temp: '19', icon: '150', text: '晴' },
  ],
  daily: [
    { fxDate: '2026-05-01', tempMax: '26', tempMin: '14', iconDay: '100', textDay: '晴' },
    { fxDate: '2026-05-02', tempMax: '28', tempMin: '16', iconDay: '101', textDay: '多云' },
    { fxDate: '2026-05-03', tempMax: '21', tempMin: '12', iconDay: '305', textDay: '小雨', precip: '4.2' },
    { fxDate: '2026-05-04', tempMax: '24', tempMin: '11', iconDay: '100', textDay: '晴' },
    { fxDate: '2026-05-05', tempMax: '27', tempMin: '15', iconDay: '100', textDay: '晴' },
  ],
  minutely: {
    summary: '未来2小时有小雨，雨势逐渐增强后转缓',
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

export function formatHourlyLabel(fxTime: string, lang: 'zh-CN' | 'en'): string {
  const match = fxTime.match(/T(\d{2}):/);
  const hour = match ? Number(match[1]) : new Date(fxTime).getHours();
  if (!Number.isFinite(hour)) return '--';
  if (lang === 'zh-CN') return `${String(hour).padStart(2, '0')}:00`;
  if (hour === 0) return '12AM';
  if (hour === 12) return '12PM';
  return hour > 12 ? `${hour - 12}PM` : `${hour}AM`;
}

export function formatDailyLabel(
  fxDate: string,
  index: number,
  lang: 'zh-CN' | 'en',
  todayLabel: string
): string {
  if (index === 0) return todayLabel;
  const parsed = new Date(`${fxDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return fxDate;
  if (lang === 'zh-CN') {
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return names[parsed.getDay()] ?? fxDate;
  }
  return parsed.toLocaleDateString('en-US', { weekday: 'short' });
}

function getCompactCityTextClass(name: string): string {
  const len = name.trim().length;
  if (len > 10) return 'text-[1.5vmin]';
  if (len > 6) return 'text-[1.72vmin]';
  return 'text-[1.95vmin]';
}

function getWeatherCardPaddingClass(widthCells: number, heightCells: number): string {
  if (widthCells >= 2 && heightCells >= 2) return 'px-[2.8vmin] py-[2.3vmin]';
  if (widthCells >= 2 && heightCells === 1) return 'px-[2.4vmin] py-[1.6vmin]';
  return 'px-[2.0vmin] py-[1.55vmin]';
}

const AppleHighLowLabel: React.FC<{
  high: string;
  low: string;
  lang: 'zh-CN' | 'en';
  highLabel: string;
  lowLabel: string;
  size?: 'compact' | 'wide' | 'default';
}> = ({ high, low, lang, highLabel, lowLabel, size = 'default' }) => {
  if (lang !== 'zh-CN') {
    const textClass =
      size === 'wide'
        ? 'text-[1.6vmin]'
        : size === 'compact'
        ? 'text-[1.35vmin]'
        : 'text-[1.48vmin]';
    return (
      <span className={`truncate max-w-full ${textClass} font-medium text-white/90 tabular-nums`}>
        {`${highLabel}${high}° ${lowLabel}${low}°`}
      </span>
    );
  }

  const stackClass =
    size === 'wide'
      ? 'text-[1.02vmin] leading-[1.02]'
      : size === 'compact'
      ? 'text-[0.86vmin] leading-[1.02]'
      : 'text-[0.88vmin] leading-[1.02]';
  const numClass =
    size === 'wide'
      ? 'text-[2.2vmin]'
      : size === 'compact'
      ? 'text-[1.88vmin]'
      : 'text-[2.15vmin]';
  const gapClass =
    size === 'wide'
      ? 'gap-[0.85vmin]'
      : size === 'compact'
      ? 'gap-[0.7vmin]'
      : 'gap-[0.95vmin]';

  return (
    <div className={`flex items-center ${gapClass} text-white tabular-nums`}>
      {[
        { label: highLabel, val: high },
        { label: lowLabel, val: low },
      ].map((item) => (
        <div key={item.label} className="flex items-center gap-[0.22vmin]">
          <div
            className={`flex flex-col items-center justify-center gap-[0.04vmin] translate-y-[0.03vmin] font-medium text-white/80 ${stackClass}`}
          >
            {Array.from(item.label).map((ch, idx) => (
              <span key={`${ch}-${idx}`}>{ch}</span>
            ))}
          </div>
          <span className={`${numClass} font-normal leading-[0.95] tracking-tight`}>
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

  const padClass = getWeatherCardPaddingClass(widthCells, heightCells);
  const horizonTopClass = is2x2 ? 'top-[66%]' : 'top-[68%]';
  const curveBoxClass = is2x2 ? 'top-[44%] h-[44%]' : 'top-[50%] h-[36%]';

  const titleClass = is2x2
    ? 'text-[2.1vmin]'
    : is2x1
    ? 'text-[1.75vmin]'
    : 'text-[1.75vmin]';

  const valueClass = is2x2
    ? 'text-[4.1vmin]'
    : is2x1
    ? 'text-[2.85vmin]'
    : 'text-[2.85vmin]';

  const timeClass = is2x2
    ? 'text-[2.05vmin]'
    : is2x1
    ? 'text-[1.58vmin]'
    : 'text-[1.58vmin]';

  const dotSizeClass = is2x2
    ? 'h-[1.85vmin] w-[1.85vmin]'
    : is2x1
    ? 'h-[1.35vmin] w-[1.35vmin]'
    : 'h-[1.42vmin] w-[1.42vmin]';

  const strokeWidth = is2x2 ? 5.2 : 4.2;

  return (
    <div
      onClick={onOpenModal}
      className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${padClass} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
      style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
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
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${dotSizeClass} ${
              isDaytime
                ? 'bg-white shadow-[0_0_10px_2px_rgba(255,255,255,0.92),0_0_22px_5px_rgba(255,250,225,0.45)]'
                : 'bg-white/75 shadow-[0_0_8px_1px_rgba(255,255,255,0.42)]'
            }`}
            style={{
              left: `${curveU * 100}%`,
              top: `${sunTopPct}%`,
            }}
          />
        )}
      </div>

      {/* 左上角事件与倒计时 */}
      <div className="relative z-10 flex flex-col items-start">
        <span
          className={`${titleClass} font-semibold leading-tight tracking-tight text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]`}
        >
          {eventLabel}
        </span>
        <span
          className={`mt-[0.15vmin] truncate max-w-full ${valueClass} font-semibold leading-tight tracking-[-0.02em] text-white tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]`}
        >
          {countdownLabel}
        </span>
      </div>

      {/* 底部日出与日落时刻 */}
      <div
        className={`relative z-10 flex items-center justify-between ${timeClass} font-semibold leading-none tracking-tight text-white/92 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.12)]`}
      >
        <span>{cycle?.sunrise || snapshot.sunrise || '--:--'}</span>
        <span>{cycle?.sunset || snapshot.sunset || '--:--'}</span>
      </div>
    </div>
  );
};

const SunEventIcon: React.FC<{ event: 'sunrise' | 'sunset'; className?: string }> = ({
  event,
  className = 'h-[2.6vmin] w-[2.6vmin]',
}) => (
  <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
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

  const padClass = getWeatherCardPaddingClass(widthCells, heightCells);

  const barAreaClass = is2x2 ? 'h-[14vmin]' : is2x1 ? 'h-[4.8vmin]' : 'h-[5.6vmin]';

  return (
    <div
      onClick={onOpenModal}
      className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${padClass} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
      style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
    >
      <WeatherBackdropEffects
        glowColor={theme.glowColor}
        isNight={theme.isNight}
        kind={theme.kind}
      />

      <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0 flex flex-col">
          <div className="flex items-center gap-[0.4vmin]">
            <span
              className={`truncate ${
                is2x2
                  ? 'text-[2.1vmin]'
                  : is2x1
                  ? 'text-[2.05vmin]'
                  : getCompactCityTextClass(snapshot.location)
              } font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]`}
            >
              {snapshot.location}
            </span>
            {isAutoLocation && (
              <AppleLocationArrow
                className={
                  is2x2 || is2x1
                    ? 'h-[1.4vmin] w-[1.4vmin] shrink-0'
                    : 'h-[1.28vmin] w-[1.28vmin] shrink-0'
                }
              />
            )}
          </div>
          <div
            className={`-ml-[0.04em] ${
              is2x2 ? 'text-[6.2vmin]' : is2x1 ? 'text-[5.4vmin]' : 'text-[5.45vmin]'
            } font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]`}
          >
            {snapshot.temp}°
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end text-right">
          <WeatherIcon
            kind={theme.kind}
            className={
              is2x2
                ? '-mr-[0.34vmin] h-[3.6vmin] w-[3.6vmin]'
                : '-mr-[0.28vmin] h-[2.95vmin] w-[2.95vmin]'
            }
          />
          <span
            className={`mt-[0.1vmin] ${
              is2x2 ? 'text-[1.6vmin]' : 'text-[1.4vmin]'
            } font-semibold leading-tight text-white/95`}
          >
            {snapshot.text}
          </span>
          <span
            className={`mt-[0.12vmin] ${
              is2x2 ? 'text-[1.4vmin]' : 'text-[1.26vmin]'
            } font-medium text-white/80 tabular-nums`}
          >
            {snapshot.tempMax}°/{snapshot.tempMin}°
          </span>
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-[0.5vmin]">
        <span
          className={`truncate ${
            is2x2 ? 'text-[1.58vmin]' : is2x1 ? 'text-[1.32vmin]' : 'text-[1.28vmin]'
          } font-medium text-white/90`}
        >
          {summaryText}
        </span>

        <div className={`flex w-full items-end gap-[0.3vmin] ${barAreaClass}`}>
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
          className={`flex items-center justify-between ${
            is2x2 ? 'text-[1.25vmin]' : 'text-[1.14vmin]'
          } font-medium leading-none text-white/75 tabular-nums`}
        >
          <span>{t.weatherNow}</span>
          {hasMinutely && <span>{midTime}</span>}
          <span>{endTime}</span>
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

  const snapshot = preview ? PREVIEW_SNAPSHOT : data.cached ?? null;
  const theme = getWeatherTheme(snapshot?.icon, snapshot?.sunrise, snapshot?.sunset);
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const isAutoLocation = data.locationMode === 'auto' && !snapshot?.isFallbackLocation;

  const loadWeather = useCallback(
    async (force = false) => {
      if (preview || !onUpdate) return;
      if (!force && isWeatherCacheFresh(data.cached)) return;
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
        });
        onUpdate({ cached: fresh });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
      } finally {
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

  const cardPadClass = getWeatherCardPaddingClass(widthCells, heightCells);

  if (!snapshot) {
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${cardPadClass} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.18)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
      >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />
        <WeatherIcon
          kind="partly-cloudy"
          className={`relative z-10 h-[4.6vmin] w-[4.6vmin] ${loading ? 'animate-pulse' : ''}`}
        />
        <div className="relative z-10 flex flex-col items-start gap-[0.7vmin]">
          <span className="text-[1.52vmin] font-semibold leading-snug text-white/92 line-clamp-2">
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
              className="rounded-full bg-white/18 px-[1.6vmin] py-[0.42vmin] text-[1.32vmin] font-medium hover:bg-white/28 transition cursor-pointer"
            >
              {t.weatherRetry}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (data.viewMode === 'sunset') {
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

  if (data.viewMode === 'precip') {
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
    const dailyGridColsClass =
      lang === 'zh-CN'
        ? 'grid-cols-[2.6em_3vmin_2.8em_1fr_2.8em]'
        : 'grid-cols-[3.4em_3vmin_2.8em_1fr_2.8em]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${cardPadClass} text-white cursor-pointer select-none shadow-[0_16px_38px_rgba(0,0,0,0.24),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
      >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

        {/* 顶部概览 */}
        <div className="relative z-10 flex items-start justify-between gap-2 pb-[0.55vmin] shrink-0">
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-[0.55vmin]">
              <span className="truncate text-[2.1vmin] font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]">
                {snapshot.location}
              </span>
              {isAutoLocation && <AppleLocationArrow className="h-[1.45vmin] w-[1.45vmin] shrink-0" />}
            </div>
            <div className="mt-[0.15vmin] -ml-[0.04em] text-[6.4vmin] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="-mr-[0.34vmin] h-[3.8vmin] w-[3.8vmin]" />
            <span className="mt-[0.2vmin] text-[1.68vmin] font-semibold leading-tight">
              {snapshot.text}
            </span>
            <div className="mt-[0.25vmin]">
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
            <div className="relative z-10 grid grid-cols-6 gap-[0.5vmin] py-[0.5vmin] shrink-0">
              {hourlyTimeline.map((entry, idx) => {
                if (entry.kind === 'sun') {
                  return (
                    <div
                      key={`sun-2x2-${entry.event}-${entry.timeLabel}-${idx}`}
                      className="flex flex-col items-center justify-between gap-[0.42vmin]"
                    >
                      <span className="whitespace-nowrap text-[1.42vmin] font-semibold text-white/85 leading-none tabular-nums">
                        {entry.timeLabel}
                      </span>
                      <div
                        className={`flex flex-col items-center ${
                          hasHourlyPop ? 'min-h-[4.35vmin] justify-start' : 'h-[3.1vmin] justify-center'
                        }`}
                      >
                        <SunEventIcon event={entry.event} className="h-[3.1vmin] w-[3.1vmin]" />
                      </div>
                      <span className="flex h-[1.8vmin] items-center justify-center text-[1.52vmin] font-semibold leading-none text-white/95">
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
                    className="flex flex-col items-center justify-between gap-[0.42vmin]"
                  >
                    <span className="whitespace-nowrap text-[1.42vmin] font-semibold text-white/80 leading-none tabular-nums">
                      {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <div
                      className={`flex flex-col items-center ${
                        hasHourlyPop ? 'min-h-[4.35vmin] justify-start' : 'h-[3.1vmin] justify-center'
                      }`}
                    >
                      <WeatherIcon kind={hourKind} className="h-[3.1vmin] w-[3.1vmin]" />
                      {popVal >= 30 && (
                        <span className="mt-[0.15vmin] text-[1.08vmin] font-semibold leading-none text-[#8AD4FF] tabular-nums">
                          {popVal}%
                        </span>
                      )}
                    </div>
                    <span className="flex h-[1.8vmin] items-center justify-center pl-[0.22em] text-[1.72vmin] font-semibold leading-none tabular-nums">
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
            <div className="relative z-10 flex flex-1 min-h-0 flex-col justify-between pt-[0.55vmin]">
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
                    className={`grid ${dailyGridColsClass} items-center gap-[1vmin] text-[1.62vmin]`}
                  >
                    <span className="truncate font-semibold text-white/95">
                      {formatDailyLabel(day.fxDate, idx, lang, t.weatherToday)}
                    </span>
                    <div className="flex items-center justify-center">
                      <WeatherIcon kind={dayKind} className="h-[2.8vmin] w-[2.8vmin]" />
                    </div>
                    <span className="whitespace-nowrap text-right font-medium text-white/70 tabular-nums">
                      {day.tempMin}°
                    </span>
                    <div className="relative h-[0.62vmin] w-full rounded-full bg-black/22 overflow-visible">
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
                          className="absolute top-1/2 h-[1.08vmin] w-[1.08vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
                          style={{ left: `${bar.dotPct}%` }}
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
    );
  }

  if (is2x1) {
    const hasHourlyPop = hourlyTimeline.some(
      (entry) => entry.kind === 'hour' && Number(entry.item.pop ?? 0) >= 30
    );
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${cardPadClass} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
      >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

        {/* 上半区：左城市温度，右天气图标概况 */}
        <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-[0.45vmin]">
              <span className="truncate text-[2.15vmin] font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]">
                {snapshot.location}
              </span>
              {isAutoLocation && <AppleLocationArrow className="h-[1.45vmin] w-[1.45vmin] shrink-0" />}
            </div>
            <div className="-ml-[0.04em] text-[6.2vmin] font-normal leading-[0.92] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="-mr-[0.3vmin] h-[3.4vmin] w-[3.4vmin]" />
            <span className="mt-[0.1vmin] text-[1.75vmin] font-semibold leading-tight">
              {snapshot.text}
            </span>
            <div className="mt-[0.18vmin]">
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
          <div className="relative z-10 grid grid-cols-6 gap-[0.45vmin] pt-[0.2vmin]">
            {hourlyTimeline.map((entry, idx) => {
              if (entry.kind === 'sun') {
                return (
                  <div
                    key={`sun-2x1-${entry.event}-${entry.timeLabel}-${idx}`}
                    className="flex flex-col items-center justify-end gap-[0.3vmin]"
                  >
                    <span className="whitespace-nowrap text-[1.52vmin] font-semibold text-white/85 leading-none tabular-nums">
                      {entry.timeLabel}
                    </span>
                    <div
                      className={`flex flex-col items-center ${
                        hasHourlyPop ? 'min-h-[4.35vmin] justify-start' : 'h-[3.0vmin] justify-center'
                      }`}
                    >
                      <SunEventIcon event={entry.event} className="h-[3.0vmin] w-[3.0vmin]" />
                    </div>
                    <span className="flex h-[1.9vmin] items-center justify-center text-[1.6vmin] font-semibold leading-none text-white/95">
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
                  className="flex flex-col items-center justify-end gap-[0.3vmin]"
                >
                  <span className="whitespace-nowrap text-[1.52vmin] font-semibold text-white/80 leading-none tabular-nums">
                    {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                  </span>
                  <div
                    className={`flex flex-col items-center ${
                      hasHourlyPop ? 'min-h-[4.35vmin] justify-start' : 'h-[3.0vmin] justify-center'
                    }`}
                  >
                    <WeatherIcon kind={hourKind} className="h-[3.0vmin] w-[3.0vmin]" />
                    {popVal >= 30 && (
                      <span className="mt-[0.15vmin] text-[1.18vmin] font-semibold leading-none text-[#8AD4FF] tabular-nums">
                        {popVal}%
                      </span>
                    )}
                  </div>
                  <span className="flex h-[1.9vmin] items-center justify-center pl-[0.22em] text-[1.82vmin] font-semibold leading-none tabular-nums">
                    {hourTemp}°
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="relative z-10 flex items-center justify-between text-[1.65vmin] text-white/85 pt-[0.3vmin]">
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
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${cardPadClass} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
        style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
      >
        <WeatherBackdropEffects
          glowColor={theme.glowColor}
          isNight={theme.isNight}
          kind={theme.kind}
        />

        <div className="relative z-10 flex items-start justify-between gap-[0.5vmin]">
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-[0.35vmin]">
              <span
                className={`truncate ${getCompactCityTextClass(snapshot.location)} font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]`}
              >
                {snapshot.location}
              </span>
              {isAutoLocation && (
                <AppleLocationArrow className="h-[1.28vmin] w-[1.28vmin] shrink-0" />
              )}
            </div>
            <div className="mt-[0.06vmin] -ml-[0.04em] text-[5.6vmin] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="-mr-[0.28vmin] h-[3.0vmin] w-[3.0vmin]" />
            <span className="mt-[0.1vmin] text-[1.45vmin] font-semibold leading-tight text-white/95">
              {snapshot.text}
            </span>
            <span className="mt-[0.1vmin] text-[1.32vmin] font-medium text-white/82 tabular-nums">
              {snapshot.tempMax}°/{snapshot.tempMin}°
            </span>
          </div>
        </div>

        <div className="relative z-10 rounded-[1.6vmin] border border-white/14 bg-black/14 px-[1.2vmin] py-[1.0vmin]">
          {detailSlot === 'metrics' && (
            <div className="grid grid-cols-3 gap-[0.4vmin] text-center tabular-nums">
              <div className="flex flex-col items-center">
                <span className="text-[1.18vmin] font-medium text-white/70">
                  {t.weatherFeelsLike}
                </span>
                <span className="mt-[0.18vmin] text-[1.85vmin] font-semibold leading-none">
                  {snapshot.feelsLike}°
                </span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[1.18vmin] font-medium text-white/70">
                  {t.weatherHumidity}
                </span>
                <span className="mt-[0.18vmin] text-[1.85vmin] font-semibold leading-none">
                  {snapshot.humidity}%
                </span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[1.18vmin] font-medium text-white/70">
                  {snapshot.windDir ? snapshot.windDir.slice(0, 2) : t.weatherWind}
                </span>
                <span className="mt-[0.18vmin] text-[1.85vmin] font-semibold leading-none">
                  {windLabel}
                </span>
              </div>
            </div>
          )}

          {detailSlot === 'hourly' && (
            <div className="grid grid-cols-3 gap-[0.35vmin] text-center tabular-nums">
              {compactHourlyTimeline.map((entry, idx) => {
                if (entry.kind === 'sun') {
                  return (
                    <div
                      key={`sun-1x1-${entry.event}-${idx}`}
                      className="flex flex-col items-center justify-between gap-[0.25vmin]"
                    >
                      <span className="whitespace-nowrap text-[1.12vmin] font-medium text-white/78 leading-none">
                        {entry.timeLabel}
                      </span>
                      <SunEventIcon event={entry.event} className="h-[2.5vmin] w-[2.5vmin]" />
                      <span className="flex h-[1.55vmin] items-center justify-center text-[1.28vmin] font-semibold leading-none">
                        {entry.event === 'sunrise' ? t.weatherSunrise : t.weatherSunset}
                      </span>
                    </div>
                  );
                }
                const hour = entry.item;
                return (
                  <div
                    key={hour.fxTime}
                    className="flex flex-col items-center justify-between gap-[0.25vmin]"
                  >
                    <span className="whitespace-nowrap text-[1.12vmin] font-medium text-white/78 leading-none">
                      {entry.isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <WeatherIcon
                      kind={entry.isNow ? theme.kind : getWeatherIconKind(hour.icon)}
                      className="h-[2.5vmin] w-[2.5vmin]"
                    />
                    <span className="flex h-[1.55vmin] items-center justify-center pl-[0.15em] text-[1.48vmin] font-semibold leading-none">
                      {entry.isNow ? snapshot.temp : hour.temp}°
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {detailSlot === 'daily' && (
            <div className="flex flex-col gap-[0.58vmin] tabular-nums">
              {nextTwoDays.map((day, idx) => (
                <div
                  key={day.fxDate || idx}
                  className="grid grid-cols-[1fr_auto_1fr] items-center gap-[0.4vmin] text-[1.42vmin] font-medium"
                >
                  <span className="truncate text-left text-white/88">
                    {idx === 0 ? t.weatherTomorrow : t.weatherDayAfter}
                  </span>
                  <div className="flex items-center justify-center">
                    <WeatherIcon
                      kind={getWeatherIconKind(day.iconDay, false)}
                      className="h-[2.45vmin] w-[2.45vmin]"
                    />
                  </div>
                  <span className="whitespace-nowrap text-right font-semibold text-white">
                    {day.tempMax}°/{day.tempMin}°
                  </span>
                </div>
              ))}
            </div>
          )}

          {detailSlot === 'sun' && (
            <div className="flex flex-col gap-[0.62vmin] tabular-nums">
              <div className="flex items-center justify-between text-[1.48vmin]">
                <span className="flex items-center gap-[0.48vmin] text-white/85">
                  <SunEventIcon event="sunrise" className="h-[2.3vmin] w-[2.3vmin]" />
                  {t.weatherSunrise}
                </span>
                <span className="font-semibold text-white">{snapshot.sunrise || '--:--'}</span>
              </div>
              <div className="flex items-center justify-between text-[1.48vmin]">
                <span className="flex items-center gap-[0.48vmin] text-white/85">
                  <SunEventIcon event="sunset" className="h-[2.3vmin] w-[2.3vmin]" />
                  {t.weatherSunset}
                </span>
                <span className="font-semibold text-white">{snapshot.sunset || '--:--'}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} ${cardPadClass} text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
      style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
    >
      <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} kind={theme.kind} />

      <div className="relative z-10 flex flex-col">
        <div className="flex items-center gap-[0.45vmin]">
          <span
            className={`truncate ${getCompactCityTextClass(snapshot.location)} font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]`}
          >
            {snapshot.location}
          </span>
          {isAutoLocation && <AppleLocationArrow className="h-[1.28vmin] w-[1.28vmin] shrink-0" />}
        </div>

        <div className="mt-[0.08vmin] -ml-[0.04em] text-[5.75vmin] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
          {snapshot.temp}°
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-start">
        <WeatherIcon kind={theme.kind} className="-ml-[0.26vmin] h-[2.75vmin] w-[2.75vmin]" />
        <span className="mt-[0.15vmin] truncate max-w-full text-[1.58vmin] font-semibold leading-tight">
          {snapshot.text}
        </span>
        <div className="mt-[0.35vmin]">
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
  );
};
