import React, { useId } from 'react';
import type { WeatherIconKind } from '../../../platform/weather';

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
    case 'haze':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>{cloudDarkGrad}</defs>
          <path
            d="M11.2 21h13.6a4.4 4.4 0 0 0 .42-8.78 6.1 6.1 0 0 0-11.8-1.38A4.85 4.85 0 0 0 11.2 21Z"
            fill={`url(#${cloudDarkId})`}
          />
          <g stroke="#F2DDA2" strokeWidth="2.4" strokeLinecap="round" opacity="0.92">
            <line x1="9" y1="24.8" x2="27" y2="24.8" />
            <line x1="11.5" y1="28.8" x2="24.5" y2="28.8" />
          </g>
        </svg>
      );
    case 'dust':
      return (
        <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
          <defs>{cloudDarkGrad}</defs>
          <path
            d="M11.2 21h13.6a4.4 4.4 0 0 0 .42-8.78 6.1 6.1 0 0 0-11.8-1.38A4.85 4.85 0 0 0 11.2 21Z"
            fill={`url(#${cloudDarkId})`}
          />
          <g stroke="#F5CCA0" strokeWidth="2.3" strokeLinecap="round" opacity="0.92">
            <line x1="8.8" y1="24.8" x2="22.8" y2="24.8" />
            <line x1="10.8" y1="28.8" x2="21.4" y2="28.8" />
          </g>
          <g fill="#F5CCA0" opacity="0.92">
            <circle cx="26.8" cy="24.8" r="1.2" />
            <circle cx="25.2" cy="28.8" r="1.05" />
            <circle cx="28.6" cy="27.4" r="0.9" />
          </g>
        </svg>
      );
  }
};
