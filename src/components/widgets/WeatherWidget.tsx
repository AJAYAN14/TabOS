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
      <stop offset="55%" stopColor="#FFD60A" />
      <stop offset="100%" stopColor="#FF9F0A" />
    </linearGradient>
  );

  const cloudGrad = (
    <linearGradient id={cloudId} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.99" />
      <stop offset="100%" stopColor="#EFF5FC" stopOpacity="0.96" />
    </linearGradient>
  );

  const cloudDarkGrad = (
    <linearGradient id={cloudDarkId} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.97" />
      <stop offset="100%" stopColor="#D7E4F2" stopOpacity="0.93" />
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
          <g stroke="#8AD4FF" strokeWidth="2.5" strokeLinecap="round">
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
          <g stroke="#8AD4FF" strokeWidth="2.3" strokeLinecap="round">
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
            <circle cx="12.2" cy="27.2" r="1.8" opacity="0.95" />
            <circle cx="18.2" cy="29.6" r="1.95" opacity="0.98" />
            <circle cx="24.2" cy="27.2" r="1.8" opacity="0.95" />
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
          <g stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.82">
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

function getCompactCityTextClass(name: string): string {
  const len = name.trim().length;
  if (len > 10) return 'text-[1.5vmin]';
  if (len > 6) return 'text-[1.72vmin]';
  return 'text-[1.95vmin]';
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
            className={`flex flex-col items-center justify-center font-medium text-white/80 ${stackClass}`}
          >
            {Array.from(item.label).map((ch, idx) => (
              <span key={`${ch}-${idx}`}>{ch}</span>
            ))}
          </div>
          <span className={`${numClass} font-normal leading-none tracking-tight`}>
            {item.val}°
          </span>
        </div>
      ))}
    </div>
  );
};

const RAIN_DROPS = [
  { left: '16%', top: '4%', height: '14px', duration: '1.9s', delay: '-0.4s', opacity: 0.46 },
  { left: '31%', top: '0%', height: '18px', duration: '1.6s', delay: '-1.1s', opacity: 0.52 },
  { left: '46%', top: '8%', height: '15px', duration: '2.1s', delay: '-0.7s', opacity: 0.4 },
  { left: '59%', top: '2%', height: '19px', duration: '1.75s', delay: '-1.4s', opacity: 0.5 },
  { left: '72%', top: '10%', height: '14px', duration: '2.25s', delay: '-0.2s', opacity: 0.38 },
  { left: '84%', top: '3%', height: '17px', duration: '1.85s', delay: '-0.9s', opacity: 0.48 },
  { left: '93%', top: '12%', height: '13px', duration: '2.05s', delay: '-1.6s', opacity: 0.35 },
] as const;

const GLASS_DROPLETS = [
  { left: '40%', top: '24%', size: '3px', opacity: 0.34 },
  { left: '66%', top: '36%', size: '2.5px', opacity: 0.28 },
  { left: '78%', top: '22%', size: '3.5px', opacity: 0.26 },
] as const;

const SNOW_FLAKES = [
  { left: '12%', top: '4%', size: '2.5px', duration: '5.4s', delay: '-1.2s' },
  { left: '24%', top: '10%', size: '3.2px', duration: '6.2s', delay: '-3.1s' },
  { left: '38%', top: '2%', size: '2.2px', duration: '4.9s', delay: '-2.4s' },
  { left: '51%', top: '8%', size: '3px', duration: '5.9s', delay: '-0.5s' },
  { left: '63%', top: '1%', size: '2.4px', duration: '5.1s', delay: '-4.2s' },
  { left: '75%', top: '12%', size: '3.4px', duration: '6.5s', delay: '-1.9s' },
  { left: '86%', top: '5%', size: '2.2px', duration: '5.3s', delay: '-2.9s' },
  { left: '92%', top: '14%', size: '2.8px', duration: '6.1s', delay: '-0.8s' },
] as const;

interface SkyLayerSpec {
  src: string;
  opacity: number;
  objectPosition?: string;
  durationSec?: number;
  delaySec?: number;
  reverse?: boolean;
  blendClassName?: string;
  imgClassName?: string;
  maskImage?: string;
}

const SKY_PHOTO_PATHS = {
  clear: './static/sky/clear.jpg',
  partlyCloudy: './static/sky/partly-cloudy.jpg',
  overcast: './static/sky/overcast.jpg',
  rain: './static/sky/rain.jpg',
  snow: './static/sky/snow.jpg',
  night: './static/sky/night.jpg',
} as const;

const UPPER_CLOUD_VEIL_MASK =
  'linear-gradient(180deg, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.78) 52%, rgba(0,0,0,0.25) 84%, transparent 100%)';

function resolveSkyPhotoLayers(kind: WeatherIconKind | undefined, isNight: boolean): SkyLayerSpec[] {
  const effectiveKind: WeatherIconKind = kind ?? (isNight ? 'partly-cloudy-night' : 'partly-cloudy');

  switch (effectiveKind) {
    case 'sun':
      return [
        {
          src: SKY_PHOTO_PATHS.clear,
          opacity: 0.76,
          objectPosition: '64% 36%',
        },
        {
          src: SKY_PHOTO_PATHS.partlyCloudy,
          opacity: 0.52,
          objectPosition: '48% 26%',
          durationSec: 56,
          delaySec: -14,
          blendClassName: 'mix-blend-screen',
          imgClassName: 'contrast-125 brightness-90',
          maskImage: UPPER_CLOUD_VEIL_MASK,
        },
      ];
    case 'moon':
      return [
        {
          src: SKY_PHOTO_PATHS.night,
          opacity: 0.88,
          objectPosition: '60% 34%',
          durationSec: 72,
          delaySec: -10,
        },
        {
          src: SKY_PHOTO_PATHS.partlyCloudy,
          opacity: 0.28,
          objectPosition: '46% 28%',
          durationSec: 60,
          delaySec: -24,
          reverse: true,
          blendClassName: 'mix-blend-screen',
          imgClassName: 'saturate-50 contrast-125 brightness-75',
          maskImage: UPPER_CLOUD_VEIL_MASK,
        },
      ];
    case 'partly-cloudy':
      return [
        {
          src: SKY_PHOTO_PATHS.partlyCloudy,
          opacity: 0.92,
          objectPosition: '50% 42%',
          durationSec: 48,
          delaySec: -9,
        },
        {
          src: SKY_PHOTO_PATHS.partlyCloudy,
          opacity: 0.34,
          objectPosition: '34% 20%',
          durationSec: 62,
          delaySec: -28,
          reverse: true,
          blendClassName: 'mix-blend-screen',
          imgClassName: 'scale-x-[-1] contrast-125 brightness-90',
          maskImage: UPPER_CLOUD_VEIL_MASK,
        },
      ];
    case 'partly-cloudy-night':
      return [
        {
          src: SKY_PHOTO_PATHS.night,
          opacity: 0.78,
          objectPosition: '58% 36%',
          durationSec: 68,
          delaySec: -12,
        },
        {
          src: SKY_PHOTO_PATHS.partlyCloudy,
          opacity: 0.46,
          objectPosition: '50% 38%',
          durationSec: 50,
          delaySec: -19,
          reverse: true,
          blendClassName: 'mix-blend-screen',
          imgClassName: 'saturate-50 contrast-125 brightness-75',
        },
      ];
    case 'cloud':
      return isNight
        ? [
            {
              src: SKY_PHOTO_PATHS.overcast,
              opacity: 0.44,
              objectPosition: '50% 42%',
              durationSec: 52,
              delaySec: -11,
            },
            {
              src: SKY_PHOTO_PATHS.partlyCloudy,
              opacity: 0.24,
              objectPosition: '48% 28%',
              durationSec: 64,
              delaySec: -26,
              reverse: true,
              blendClassName: 'mix-blend-screen',
              imgClassName: 'saturate-50 contrast-125 brightness-75',
            },
          ]
        : [
            {
              src: SKY_PHOTO_PATHS.overcast,
              opacity: 0.9,
              objectPosition: '50% 42%',
              durationSec: 46,
              delaySec: -8,
            },
            {
              src: SKY_PHOTO_PATHS.partlyCloudy,
              opacity: 0.3,
              objectPosition: '44% 26%',
              durationSec: 58,
              delaySec: -22,
              reverse: true,
              blendClassName: 'mix-blend-screen',
              imgClassName: 'saturate-75 contrast-125 brightness-90',
              maskImage: UPPER_CLOUD_VEIL_MASK,
            },
          ];
    case 'rain':
    case 'storm':
      return [
        {
          src: SKY_PHOTO_PATHS.rain,
          opacity: effectiveKind === 'storm' ? 0.64 : isNight ? 0.58 : 0.92,
          objectPosition: '48% 36%',
          durationSec: effectiveKind === 'storm' ? 38 : 44,
          delaySec: -15,
        },
        {
          src: SKY_PHOTO_PATHS.overcast,
          opacity: isNight ? 0.2 : 0.28,
          objectPosition: '52% 28%',
          durationSec: 54,
          delaySec: -27,
          reverse: true,
          maskImage: UPPER_CLOUD_VEIL_MASK,
        },
      ];
    case 'snow':
      return [
        {
          src: SKY_PHOTO_PATHS.snow,
          opacity: isNight ? 0.44 : 0.9,
          objectPosition: '50% 24%',
          durationSec: 56,
          delaySec: -13,
          maskImage:
            'linear-gradient(180deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.94) 76%, rgba(0,0,0,0.35) 100%)',
        },
      ];
    case 'fog':
      return [
        {
          src: SKY_PHOTO_PATHS.overcast,
          opacity: isNight ? 0.3 : 0.56,
          objectPosition: '50% 45%',
          durationSec: 60,
          delaySec: -16,
        },
      ];
  }
}

const WeatherSkyBackdrop: React.FC<{
  isNight: boolean;
  kind?: WeatherIconKind;
}> = ({ isNight, kind }) => {
  const layers = resolveSkyPhotoLayers(kind, isNight);
  const isBrightDaySky = !isNight && (kind === 'sun' || kind === 'partly-cloudy');

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {layers.map((layer, idx) => {
        const animClass = layer.durationSec
          ? layer.reverse
            ? 'weather-sky-pan-reverse'
            : 'weather-sky-pan'
          : '';
        return (
          <div
            key={`${layer.src}-${idx}`}
            className={`absolute -left-[13%] -top-[9%] h-[118%] w-[126%] ${animClass} ${layer.blendClassName ?? ''}`}
            style={{
              opacity: layer.opacity,
              animationDuration: layer.durationSec ? `${layer.durationSec}s` : undefined,
              animationDelay: layer.delaySec ? `${layer.delaySec}s` : undefined,
              WebkitMaskImage: layer.maskImage,
              maskImage: layer.maskImage,
            }}
          >
            <img
              src={layer.src}
              alt=""
              draggable={false}
              decoding="async"
              className={`h-full w-full max-w-none select-none object-cover ${layer.imgClassName ?? ''}`}
              style={{ objectPosition: layer.objectPosition ?? '50% 40%' }}
            />
          </div>
        );
      })}

      {kind === 'storm' && (
        <div
          className="weather-storm-flash absolute right-[4%] top-[2%] h-[58%] w-[62%] rounded-full blur-2xl"
          style={{
            background:
              'radial-gradient(circle, rgba(196, 208, 255, 0.85) 0%, rgba(167, 184, 245, 0.28) 48%, transparent 74%)',
          }}
        />
      )}

      {kind === 'fog' && (
        <div
          className="weather-sky-pan absolute -left-[12%] top-[18%] h-[68%] w-[124%] blur-xl"
          style={{
            animationDuration: '46s',
            background: isNight
              ? 'radial-gradient(ellipse at 36% 48%, rgba(168, 192, 206, 0.24) 0%, transparent 66%), radial-gradient(ellipse at 72% 62%, rgba(154, 180, 196, 0.22) 0%, transparent 68%)'
              : 'radial-gradient(ellipse at 36% 48%, rgba(226, 238, 244, 0.36) 0%, transparent 66%), radial-gradient(ellipse at 72% 62%, rgba(214, 230, 238, 0.32) 0%, transparent 68%)',
          }}
        />
      )}

      <div
        className="absolute inset-0"
        style={{
          background: isBrightDaySky
            ? 'linear-gradient(180deg, rgba(10, 32, 72, 0.06) 0%, rgba(12, 36, 78, 0.16) 36%, rgba(10, 28, 62, 0.24) 100%)'
            : 'linear-gradient(180deg, rgba(8, 18, 34, 0.08) 0%, rgba(8, 18, 34, 0.2) 34%, rgba(8, 18, 34, 0.3) 100%)',
        }}
      />
    </div>
  );
};

export const WeatherBackdropEffects: React.FC<{
  glowColor: string;
  isNight: boolean;
  kind?: WeatherIconKind;
}> = ({ glowColor, isNight, kind }) => {
  const isRainy = kind === 'rain' || kind === 'storm';

  return (
    <>
      <WeatherSkyBackdrop isNight={isNight} kind={kind} />

      <div
        className="pointer-events-none absolute -top-1/3 -right-1/4 h-[85%] w-[75%] rounded-full blur-2xl opacity-75"
        style={{
          background: `radial-gradient(circle, ${glowColor} 0%, transparent 72%)`,
        }}
      />

      {kind === 'sun' && (
        <div
          className="pointer-events-none absolute -top-1/4 -right-1/6 h-[90%] w-[70%] rounded-full blur-2xl opacity-55"
          style={{
            background:
              'radial-gradient(circle, rgba(255, 232, 150, 0.3) 0%, rgba(255, 200, 96, 0.08) 42%, transparent 72%)',
          }}
        />
      )}

      {isRainy && (
        <>
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-[58%]"
            style={{
              background:
                'linear-gradient(180deg, rgba(16, 26, 40, 0.26) 0%, rgba(16, 26, 40, 0.06) 56%, transparent 100%)',
            }}
          />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {RAIN_DROPS.map((drop, idx) => (
              <span
                key={`rain-${idx}`}
                className="weather-rain-drop absolute w-[1.2px] rounded-full"
                style={{
                  left: drop.left,
                  top: drop.top,
                  height: drop.height,
                  opacity: drop.opacity,
                  animationDuration: drop.duration,
                  animationDelay: drop.delay,
                  background:
                    'linear-gradient(180deg, rgba(255, 255, 255, 0) 0%, rgba(214, 236, 255, 0.72) 100%)',
                }}
              />
            ))}
            {kind === 'rain' &&
              GLASS_DROPLETS.map((dot, idx) => (
                <span
                  key={`droplet-${idx}`}
                  className="absolute rounded-full bg-white/70"
                  style={{
                    left: dot.left,
                    top: dot.top,
                    width: dot.size,
                    height: dot.size,
                    opacity: dot.opacity,
                    boxShadow: '0 0 4px rgba(214, 236, 255, 0.55)',
                  }}
                />
              ))}
          </div>
        </>
      )}

      {kind === 'snow' && (
        <>
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-[50%]"
            style={{
              background:
                'linear-gradient(180deg, rgba(226, 238, 252, 0.14) 0%, transparent 100%)',
            }}
          />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {SNOW_FLAKES.map((flake, idx) => (
              <span
                key={`snow-${idx}`}
                className="weather-snow-flake absolute rounded-full bg-white/85"
                style={{
                  left: flake.left,
                  top: flake.top,
                  width: flake.size,
                  height: flake.size,
                  animationDuration: flake.duration,
                  animationDelay: flake.delay,
                  boxShadow: '0 0 4px rgba(255, 255, 255, 0.45)',
                }}
              />
            ))}
          </div>
        </>
      )}

      {kind === 'fog' && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%]"
          style={{
            background:
              'linear-gradient(0deg, rgba(236, 242, 248, 0.22) 0%, rgba(236, 242, 248, 0.06) 52%, transparent 100%)',
          }}
        />
      )}

      {isNight && (
        <div className="pointer-events-none absolute inset-0 opacity-45">
          <span className="absolute left-[18%] top-[18%] h-[1.5px] w-[1.5px] rounded-full bg-white/80" />
          <span className="absolute left-[34%] top-[28%] h-[1px] w-[1px] rounded-full bg-white/60" />
          <span className="absolute left-[68%] top-[14%] h-[2px] w-[2px] rounded-full bg-white/75" />
          <span className="absolute left-[84%] top-[28%] h-[1.5px] w-[1.5px] rounded-full bg-white/65" />
          <span className="absolute left-[46%] top-[10%] h-[1.5px] w-[1.5px] rounded-full bg-white/75" />
          <span className="absolute left-[56%] top-[24%] h-[1px] w-[1px] rounded-full bg-white/55" />
        </div>
      )}
    </>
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

  const padClass = is2x2
    ? 'px-[2.8vmin] py-[2.3vmin]'
    : is2x1
    ? 'px-[2.4vmin] py-[1.6vmin]'
    : 'px-[2.1vmin] py-[1.6vmin]';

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
        className="pointer-events-none absolute inset-x-0 bottom-0 top-[66%] border-t border-white/45"
        style={{
          background: isDaytime ? 'rgba(0, 0, 0, 0.14)' : 'rgba(0, 0, 0, 0.22)',
        }}
      />

      {/* 太阳运行正弦弧线与当前位置圆点（容器 50% 严格对齐卡片 66% 地平线） */}
      <div className="pointer-events-none absolute inset-x-0 top-[44%] h-[44%]">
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

  const padClass = is2x2
    ? 'px-[2.8vmin] py-[2.3vmin]'
    : is2x1
    ? 'px-[2.4vmin] py-[1.6vmin]'
    : 'px-[1.85vmin] py-[1.45vmin]';

  const barAreaClass = is2x2 ? 'h-[14vmin]' : is2x1 ? 'h-[5.4vmin]' : 'h-[6.0vmin]';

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
                  ? 'text-[1.75vmin]'
                  : getCompactCityTextClass(snapshot.location)
              } font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)]`}
            >
              {snapshot.location}
            </span>
            {isAutoLocation && (
              <AppleLocationArrow className="h-[1.2vmin] w-[1.2vmin] shrink-0" />
            )}
          </div>
          <div
            className={`${
              is2x2 ? 'text-[6.2vmin]' : is2x1 ? 'text-[5.0vmin]' : 'text-[5.4vmin]'
            } font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]`}
          >
            {snapshot.temp}°
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end text-right">
          <WeatherIcon
            kind={theme.kind}
            className={is2x2 ? 'h-[3.6vmin] w-[3.6vmin]' : 'h-[2.95vmin] w-[2.95vmin]'}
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

  const hourlyList = useMemo(() => (snapshot?.hourly ?? []).slice(0, 6), [snapshot?.hourly]);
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

  if (!snapshot) {
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[2.2vmin] py-[1.9vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.18)] overflow-hidden`}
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
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[2.8vmin] py-[2.3vmin] text-white cursor-pointer select-none shadow-[0_16px_38px_rgba(0,0,0,0.24),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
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
            <div className="mt-[0.15vmin] text-[6.4vmin] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="h-[3.8vmin] w-[3.8vmin]" />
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
                      className="flex flex-col items-center justify-between gap-[0.45vmin]"
                    >
                      <span className="text-[1.36vmin] font-semibold text-white/85 leading-none tabular-nums">
                        {entry.timeLabel}
                      </span>
                      <div className="flex flex-col items-center">
                        <SunEventIcon event={entry.event} className="h-[3.1vmin] w-[3.1vmin]" />
                      </div>
                      <span className="text-[1.52vmin] font-semibold leading-none text-white/95">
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
                    className="flex flex-col items-center justify-between gap-[0.45vmin]"
                  >
                    <span className="text-[1.42vmin] font-semibold text-white/80 leading-none tabular-nums">
                      {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <div className="flex flex-col items-center">
                      <WeatherIcon kind={hourKind} className="h-[3.1vmin] w-[3.1vmin]" />
                      {popVal >= 30 && (
                        <span className="text-[1.08vmin] font-semibold leading-none text-[#8AD4FF] tabular-nums">
                          {popVal}%
                        </span>
                      )}
                    </div>
                    <span className="pl-[0.22em] text-[1.72vmin] font-semibold leading-none tabular-nums">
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
                    className="grid grid-cols-[3em_3vmin_2.5em_1fr_2.5em] items-center gap-[1vmin] text-[1.62vmin]"
                  >
                    <span className="truncate font-semibold text-white/95">
                      {formatDailyLabel(day.fxDate, idx, lang, t.weatherToday)}
                    </span>
                    <div className="flex items-center justify-center">
                      <WeatherIcon kind={dayKind} className="h-[2.8vmin] w-[2.8vmin]" />
                    </div>
                    <span className="text-right font-medium text-white/70 tabular-nums">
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
    const hasHourlyPop = hourlyList.some((hour) => Number(hour.pop ?? 0) >= 30);
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[2.4vmin] py-[1.6vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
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
            <div className="text-[6.2vmin] font-normal leading-[0.92] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="h-[3.4vmin] w-[3.4vmin]" />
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
                    <span className="text-[1.5vmin] font-semibold text-white/85 leading-none tabular-nums">
                      {entry.timeLabel}
                    </span>
                    <div
                      className={`flex flex-col items-center justify-start ${
                        hasHourlyPop ? 'min-h-[4.35vmin]' : ''
                      }`}
                    >
                      <SunEventIcon event={entry.event} className="h-[3.0vmin] w-[3.0vmin]" />
                    </div>
                    <span className="text-[1.65vmin] font-semibold leading-none text-white/95">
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
                  <span className="text-[1.55vmin] font-semibold text-white/80 leading-none tabular-nums">
                    {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                  </span>
                  <div
                    className={`flex flex-col items-center justify-start ${
                      hasHourlyPop ? 'min-h-[4.35vmin]' : ''
                    }`}
                  >
                    <WeatherIcon kind={hourKind} className="h-[3.0vmin] w-[3.0vmin]" />
                    {popVal >= 30 && (
                      <span className="mt-[0.15vmin] text-[1.18vmin] font-semibold leading-none text-[#8AD4FF] tabular-nums">
                        {popVal}%
                      </span>
                    )}
                  </div>
                  <span className="pl-[0.22em] text-[1.85vmin] font-semibold leading-none tabular-nums">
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
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[1.8vmin] py-[1.45vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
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
                <AppleLocationArrow className="h-[1.25vmin] w-[1.25vmin] shrink-0" />
              )}
            </div>
            <div className="mt-[0.06vmin] text-[5.8vmin] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
              {snapshot.temp}°
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end text-right">
            <WeatherIcon kind={theme.kind} className="h-[3.0vmin] w-[3.0vmin]" />
            <span className="mt-[0.1vmin] text-[1.45vmin] font-semibold leading-tight text-white/95">
              {snapshot.text}
            </span>
            <span className="mt-[0.1vmin] text-[1.32vmin] font-medium text-white/82 tabular-nums">
              {snapshot.tempMax}°/{snapshot.tempMin}°
            </span>
          </div>
        </div>

        <div className="relative z-10 rounded-[1.6vmin] border border-white/14 bg-black/14 px-[1.25vmin] py-[1.05vmin]">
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
                      className="flex flex-col items-center gap-[0.25vmin]"
                    >
                      <span className="text-[1.12vmin] font-medium text-white/78 leading-none">
                        {entry.timeLabel}
                      </span>
                      <SunEventIcon event={entry.event} className="h-[2.5vmin] w-[2.5vmin]" />
                      <span className="text-[1.28vmin] font-semibold leading-none">
                        {entry.event === 'sunrise' ? t.weatherSunrise : t.weatherSunset}
                      </span>
                    </div>
                  );
                }
                const hour = entry.item;
                return (
                  <div
                    key={hour.fxTime}
                    className="flex flex-col items-center gap-[0.25vmin]"
                  >
                    <span className="text-[1.12vmin] font-medium text-white/78 leading-none">
                      {entry.isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                    </span>
                    <WeatherIcon
                      kind={entry.isNow ? theme.kind : getWeatherIconKind(hour.icon)}
                      className="h-[2.5vmin] w-[2.5vmin]"
                    />
                    <span className="pl-[0.15em] text-[1.48vmin] font-semibold leading-none">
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
                  className="flex items-center justify-between gap-[0.4vmin] text-[1.42vmin] font-medium"
                >
                  <span className="text-white/88">
                    {idx === 0 ? t.weatherTomorrow : t.weatherDayAfter}
                  </span>
                  <WeatherIcon
                    kind={getWeatherIconKind(day.iconDay, false)}
                    className="h-[2.45vmin] w-[2.45vmin]"
                  />
                  <span className="font-semibold text-white">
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
      className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[2.1vmin] py-[1.6vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.22),inset_0_0_0_1px_rgba(255,255,255,0.22)] overflow-hidden`}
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

        <div className="mt-[0.08vmin] text-[5.75vmin] font-normal leading-[0.94] tracking-[-0.03em] tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.14)]">
          {snapshot.temp}°
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-start">
        <WeatherIcon kind={theme.kind} className="h-[2.75vmin] w-[2.75vmin]" />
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
