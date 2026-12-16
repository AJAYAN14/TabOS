import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { WeatherDailyItem, WeatherSnapshot, WeatherWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  fetchWeatherSnapshot,
  getAppleTempBarStyle,
  getWeatherIconKind,
  getWeatherTheme,
  isWeatherCacheFresh,
  WEATHER_CACHE_TTL_MS,
  type WeatherIconKind,
} from '../../platform/weather';

const APPLE_WEATHER_FONT =
  '"SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif';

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
  updatedAt: 0,
};

export const AppleLocationArrow: React.FC<{ className?: string }> = ({
  className = 'h-[1.15vmin] w-[1.15vmin]',
}) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <path d="M14.2 1.8a.6.6 0 0 0-.65-.13L1.7 6.82a.6.6 0 0 0 .06 1.12l5.26 1.62 1.62 5.26a.6.6 0 0 0 1.12.06L14.33 2.45a.6.6 0 0 0-.13-.65Z" />
  </svg>
);

export const WeatherIcon: React.FC<{ kind: WeatherIconKind; className?: string }> = ({
  kind,
  className = 'h-[3vmin] w-[3vmin]',
}) => {
  const uid = useId().replace(/:/g, '');
  const sunId = `sun-${uid}`;
  const moonId = `moon-${uid}`;
  const cloudId = `cloud-${uid}`;
  const cloudDarkId = `cloud-dark-${uid}`;
  const boltId = `bolt-${uid}`;

  const sunGrad = (
    <linearGradient id={sunId} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#FFE869" />
      <stop offset="55%" stopColor="#FFCB2E" />
      <stop offset="100%" stopColor="#FF9F0A" />
    </linearGradient>
  );

  const cloudGrad = (
    <linearGradient id={cloudId} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
      <stop offset="100%" stopColor="#DCE8F5" stopOpacity="0.92" />
    </linearGradient>
  );

  const cloudDarkGrad = (
    <linearGradient id={cloudDarkId} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#F2F6FA" stopOpacity="0.96" />
      <stop offset="100%" stopColor="#B8C7D9" stopOpacity="0.9" />
    </linearGradient>
  );

  switch (kind) {
    case 'sun':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>{sunGrad}</defs>
          <circle cx="18" cy="18" r="12" fill="#FFD60A" opacity="0.2" />
          <circle cx="18" cy="18" r="8.2" fill={`url(#${sunId})`} />
          <g stroke="#FFD60A" strokeWidth="2.1" strokeLinecap="round" opacity="0.92">
            <line x1="18" y1="3.4" x2="18" y2="6.2" />
            <line x1="18" y1="29.8" x2="18" y2="32.6" />
            <line x1="3.4" y1="18" x2="6.2" y2="18" />
            <line x1="29.8" y1="18" x2="32.6" y2="18" />
            <line x1="7.7" y1="7.7" x2="9.7" y2="9.7" />
            <line x1="26.3" y1="26.3" x2="28.3" y2="28.3" />
            <line x1="28.3" y1="7.7" x2="26.3" y2="9.7" />
            <line x1="9.7" y1="26.3" x2="7.7" y2="28.3" />
          </g>
        </svg>
      );
    case 'moon':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={moonId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF5B8" />
              <stop offset="100%" stopColor="#F5C451" />
            </linearGradient>
          </defs>
          <path
            d="M22.2 6.8a10.8 10.8 0 1 0 7.6 18.2 9.4 9.4 0 0 1-11.2-14.5c.9-1.5 2.2-2.7 3.6-3.7Z"
            fill={`url(#${moonId})`}
          />
          <circle cx="27.5" cy="9.5" r="1.2" fill="#FFF7CC" opacity="0.9" />
          <circle cx="30.2" cy="14.2" r="0.85" fill="#FFF7CC" opacity="0.7" />
        </svg>
      );
    case 'partly-cloudy':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>
            {sunGrad}
            {cloudGrad}
          </defs>
          <circle cx="23.5" cy="12.5" r="6.6" fill={`url(#${sunId})`} />
          <path
            d="M11.8 27.6h13.8a5.2 5.2 0 0 0 .5-10.37 7.1 7.1 0 0 0-13.7-1.6A5.6 5.6 0 0 0 11.8 27.6Z"
            fill={`url(#${cloudId})`}
          />
        </svg>
      );
    case 'partly-cloudy-night':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={moonId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF3B0" />
              <stop offset="100%" stopColor="#F5C451" />
            </linearGradient>
            {cloudGrad}
          </defs>
          <path
            d="M24.8 6.4a6.4 6.4 0 1 0 4.6 10.6 5.6 5.6 0 0 1-6.7-8.6 6.2 6.2 0 0 1 2.1-2Z"
            fill={`url(#${moonId})`}
          />
          <path
            d="M11.4 28h14a5.1 5.1 0 0 0 .48-10.17 7 7 0 0 0-13.5-1.56A5.55 5.55 0 0 0 11.4 28Z"
            fill={`url(#${cloudId})`}
          />
        </svg>
      );
    case 'cloud':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>
            {cloudGrad}
            {cloudDarkGrad}
          </defs>
          <path
            d="M13 21.5h13.2a4.3 4.3 0 0 0 .4-8.58 5.8 5.8 0 0 0-11.2-1.3A4.6 4.6 0 0 0 13 21.5Z"
            fill={`url(#${cloudDarkId})`}
            opacity="0.72"
          />
          <path
            d="M10.4 27.2h15.2a5.2 5.2 0 0 0 .5-10.37 7.1 7.1 0 0 0-13.7-1.6A5.6 5.6 0 0 0 10.4 27.2Z"
            fill={`url(#${cloudId})`}
          />
        </svg>
      );
    case 'rain':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>{cloudDarkGrad}</defs>
          <path
            d="M10.4 22.8h15.2a5 5 0 0 0 .48-9.98 6.9 6.9 0 0 0-13.3-1.55 5.45 5.45 0 0 0-2.38 11.53Z"
            fill={`url(#${cloudDarkId})`}
          />
          <g stroke="#5BC8FF" strokeWidth="2.2" strokeLinecap="round">
            <line x1="12.6" y1="26" x2="11" y2="30.5" />
            <line x1="18.6" y1="26" x2="17" y2="30.5" />
            <line x1="24.6" y1="26" x2="23" y2="30.5" />
          </g>
        </svg>
      );
    case 'storm':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>
            {cloudDarkGrad}
            <linearGradient id={boltId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFE869" />
              <stop offset="100%" stopColor="#FFAA00" />
            </linearGradient>
          </defs>
          <path
            d="M10.2 21.8h15.6a4.9 4.9 0 0 0 .46-9.78 6.75 6.75 0 0 0-13.05-1.52 5.35 5.35 0 0 0-3.01 11.3Z"
            fill={`url(#${cloudDarkId})`}
          />
          <path
            d="M18.8 19.6h3.8l-3.1 5h3.2l-6.4 7.8 1.5-5.6h-3.1l4.1-7.2Z"
            fill={`url(#${boltId})`}
          />
          <g stroke="#5BC8FF" strokeWidth="2" strokeLinecap="round">
            <line x1="11.5" y1="24.8" x2="10.2" y2="28.6" />
            <line x1="25.2" y1="24.8" x2="23.9" y2="28.6" />
          </g>
        </svg>
      );
    case 'snow':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>{cloudGrad}</defs>
          <path
            d="M10.4 22.8h15.2a5 5 0 0 0 .48-9.98 6.9 6.9 0 0 0-13.3-1.55 5.45 5.45 0 0 0-2.38 11.53Z"
            fill={`url(#${cloudId})`}
          />
          <g fill="#FFFFFF">
            <circle cx="12.2" cy="27.2" r="1.5" opacity="0.95" />
            <circle cx="18.2" cy="29.6" r="1.65" opacity="0.98" />
            <circle cx="24.2" cy="27.2" r="1.5" opacity="0.95" />
          </g>
        </svg>
      );
    case 'fog':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>{cloudDarkGrad}</defs>
          <path
            d="M11.2 21h13.6a4.4 4.4 0 0 0 .42-8.78 6.1 6.1 0 0 0-11.8-1.38A4.85 4.85 0 0 0 11.2 21Z"
            fill={`url(#${cloudDarkId})`}
          />
          <g stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" opacity="0.78">
            <line x1="9" y1="24.8" x2="27" y2="24.8" />
            <line x1="11.5" y1="28.8" x2="24.5" y2="28.8" />
          </g>
        </svg>
      );
  }
};

export function formatHourlyLabel(fxTime: string, lang: 'zh-CN' | 'en'): string {
  const match = fxTime.match(/T(\d{2}):/);
  const hour = match ? Number(match[1]) : new Date(fxTime).getHours();
  if (!Number.isFinite(hour)) return '--';
  if (lang === 'zh-CN') return `${hour}时`;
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

export const WeatherBackdropEffects: React.FC<{
  glowColor: string;
  isNight: boolean;
}> = ({ glowColor, isNight }) => (
  <>
    <div
      className="pointer-events-none absolute -top-1/3 -right-1/4 h-[110%] w-[90%] rounded-full blur-2xl"
      style={{
        background: `radial-gradient(circle, ${glowColor} 0%, transparent 70%)`,
      }}
    />
    {isNight && (
      <div className="pointer-events-none absolute inset-0 opacity-45">
        <span className="absolute left-[18%] top-[18%] h-[1.5px] w-[1.5px] rounded-full bg-white/80" />
        <span className="absolute left-[68%] top-[14%] h-[2px] w-[2px] rounded-full bg-white/70" />
        <span className="absolute left-[84%] top-[28%] h-[1.5px] w-[1.5px] rounded-full bg-white/60" />
        <span className="absolute left-[46%] top-[10%] h-[1.5px] w-[1.5px] rounded-full bg-white/75" />
      </div>
    )}
  </>
);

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
  const isAutoLocation = data.locationMode === 'auto';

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

  const hourlyList = useMemo(() => (snapshot?.hourly ?? []).slice(0, 6), [snapshot?.hourly]);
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

  if (!snapshot) {
    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full flex-col items-center justify-center gap-[1vmin] rounded-[3vmin] p-[2vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22)] overflow-hidden"
        style={{ background: theme.gradient, fontFamily: APPLE_WEATHER_FONT }}
      >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} />
        <WeatherIcon
          kind="partly-cloudy"
          className={`relative z-10 h-[3.8vmin] w-[3.8vmin] ${loading ? 'animate-pulse' : ''}`}
        />
        <span className="relative z-10 text-center text-[1.35vmin] font-medium text-white/90 line-clamp-2">
          {loading ? t.weatherLoading : errorMsg || t.weatherLoadFailed}
        </span>
        {!loading && errorMsg && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              void loadWeather(true);
            }}
            className="relative z-10 rounded-full bg-white/20 px-[1.4vmin] py-[0.35vmin] text-[1.2vmin] font-medium hover:bg-white/30 transition cursor-pointer"
          >
            {t.weatherRetry}
          </button>
        )}
      </div>
    );
  }

  const highLowLabel =
    lang === 'zh-CN'
      ? `${t.weatherHighShort}${snapshot.tempMax}° ${t.weatherLowShort}${snapshot.tempMin}°`
      : `${t.weatherHighShort}${snapshot.tempMax}° ${t.weatherLowShort}${snapshot.tempMin}°`;

  if (is2x2) {
    const currentNum = Number(snapshot.temp);
    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full flex-col justify-between rounded-[3vmin] px-[2.3vmin] py-[2vmin] text-white cursor-pointer select-none shadow-[0_16px_38px_rgba(0,0,0,0.24)] overflow-hidden"
        style={{ background: theme.gradient, fontFamily: APPLE_WEATHER_FONT }}
      >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} />

        {/* 顶部概览 */}
        <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-[0.45vmin]">
              <span className="truncate text-[1.6vmin] font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]">
                {snapshot.location}
              </span>
              {isAutoLocation && <AppleLocationArrow className="h-[1.15vmin] w-[1.15vmin] shrink-0" />}
            </div>
            <div className="mt-[0.15vmin] text-[4.8vmin] font-light leading-[0.94] tracking-[-0.04em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="h-[2.7vmin] w-[2.7vmin]" />
            <span className="mt-[0.2vmin] text-[1.25vmin] font-semibold leading-tight">
              {snapshot.text}
            </span>
            <span className="mt-[0.1vmin] text-[1.15vmin] font-medium text-white/90 tabular-nums">
              {highLowLabel}
            </span>
          </div>
        </div>

        {/* 6 小时逐小时预报 */}
        {hourlyList.length > 0 && (
          <>
            <div className="relative z-10 h-px w-full bg-white/16 shrink-0" />
            <div className="relative z-10 grid grid-cols-6 gap-[0.4vmin] py-[0.2vmin] shrink-0">
              {hourlyList.map((hour) => {
                const hourKind = getWeatherIconKind(hour.icon);
                const popVal = Number(hour.pop ?? 0);
                return (
                  <div
                    key={hour.fxTime}
                    className="flex flex-col items-center justify-between gap-[0.35vmin]"
                  >
                    <span className="text-[1.08vmin] font-medium text-white/75 leading-none tabular-nums">
                      {formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <div className="flex flex-col items-center">
                      <WeatherIcon kind={hourKind} className="h-[2.15vmin] w-[2.15vmin]" />
                      {popVal >= 30 && (
                        <span className="text-[0.88vmin] font-semibold leading-none text-[#7dd3fc] tabular-nums">
                          {popVal}%
                        </span>
                      )}
                    </div>
                    <span className="text-[1.32vmin] font-semibold leading-none tabular-nums">
                      {hour.temp}°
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
            <div className="relative z-10 h-px w-full bg-white/16 shrink-0" />
            <div className="relative z-10 flex flex-1 min-h-0 flex-col justify-between pt-[0.2vmin]">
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
                    className="grid grid-cols-[2.8em_2.1vmin_2.3em_1fr_2.3em] items-center gap-[0.7vmin] text-[1.24vmin]"
                  >
                    <span className="truncate font-semibold text-white/95">
                      {formatDailyLabel(day.fxDate, idx, lang, t.weatherToday)}
                    </span>
                    <div className="flex items-center justify-center">
                      <WeatherIcon kind={dayKind} className="h-[1.9vmin] w-[1.9vmin]" />
                    </div>
                    <span className="text-right font-medium text-white/65 tabular-nums">
                      {day.tempMin}°
                    </span>
                    <div className="relative h-[0.46vmin] w-full rounded-full bg-black/22 overflow-visible">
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
                          className="absolute top-1/2 h-[0.82vmin] w-[0.82vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
                          style={{ left: `${bar.dotPct}%` }}
                        />
                      )}
                    </div>
                    <span className="text-right font-semibold text-white tabular-nums">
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
    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full flex-col justify-between rounded-[3vmin] px-[2.2vmin] py-[1.45vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22)] overflow-hidden"
        style={{ background: theme.gradient, fontFamily: APPLE_WEATHER_FONT }}
      >
        <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} />

        {/* 上半区：左城市温度，右天气图标概况 */}
        <div className="relative z-10 flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-[0.4vmin]">
              <span className="truncate text-[1.42vmin] font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]">
                {snapshot.location}
              </span>
              {isAutoLocation && <AppleLocationArrow className="h-[1.05vmin] w-[1.05vmin] shrink-0" />}
            </div>
            <div className="text-[3.95vmin] font-light leading-[0.92] tracking-[-0.04em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="h-[2.3vmin] w-[2.3vmin]" />
            <span className="mt-[0.1vmin] text-[1.16vmin] font-semibold leading-tight">
              {snapshot.text}
            </span>
            <span className="text-[1.08vmin] font-medium text-white/90 tabular-nums">
              {highLowLabel}
            </span>
          </div>
        </div>

        {/* 下半区：6 列逐小时预报条，缺失时降级展示体感/湿度/风力 */}
        {hourlyList.length > 0 ? (
          <div className="relative z-10 grid grid-cols-6 gap-[0.35vmin] pt-[0.2vmin]">
            {hourlyList.map((hour) => {
              const hourKind = getWeatherIconKind(hour.icon);
              return (
                <div
                  key={hour.fxTime}
                  className="flex flex-col items-center justify-end gap-[0.25vmin]"
                >
                  <span className="text-[0.98vmin] font-medium text-white/75 leading-none tabular-nums">
                    {formatHourlyLabel(hour.fxTime, lang)}
                  </span>
                  <WeatherIcon kind={hourKind} className="h-[1.85vmin] w-[1.85vmin]" />
                  <span className="text-[1.22vmin] font-semibold leading-none tabular-nums">
                    {hour.temp}°
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="relative z-10 flex items-center justify-between text-[1.15vmin] text-white/85 pt-[0.3vmin]">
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

  return (
    <div
      onClick={onOpenModal}
      className="relative flex h-full w-full flex-col justify-between rounded-[3vmin] px-[1.9vmin] py-[1.65vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22)] overflow-hidden"
      style={{ background: theme.gradient, fontFamily: APPLE_WEATHER_FONT }}
    >
      <WeatherBackdropEffects glowColor={theme.glowColor} isNight={theme.isNight} />

      <div className="relative z-10 flex flex-col">
        <div className="flex items-center gap-[0.4vmin]">
          <span className="truncate text-[1.45vmin] font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]">
            {snapshot.location}
          </span>
          {isAutoLocation && <AppleLocationArrow className="h-[1.08vmin] w-[1.08vmin] shrink-0" />}
        </div>

        <div className="mt-[0.15vmin] text-[4.7vmin] font-light leading-[0.94] tracking-[-0.04em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
          {snapshot.temp}°
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-start gap-[0.15vmin]">
        <WeatherIcon kind={theme.kind} className="h-[2.4vmin] w-[2.4vmin]" />
        <span className="truncate max-w-full text-[1.24vmin] font-semibold leading-tight">
          {snapshot.text}
        </span>
        <span className="truncate max-w-full text-[1.12vmin] font-medium text-white/90 tabular-nums">
          {highLowLabel}
        </span>
      </div>
    </div>
  );
};
