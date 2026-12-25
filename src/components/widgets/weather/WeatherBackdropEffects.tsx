import React from 'react';
import type { WeatherIconKind } from '../../../platform/weather';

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
    case 'haze':
      return [
        {
          src: SKY_PHOTO_PATHS.overcast,
          opacity: isNight ? 0.24 : 0.34,
          objectPosition: '50% 45%',
          durationSec: 64,
          delaySec: -18,
          imgClassName: isNight
            ? 'sepia-[0.85] saturate-150 brightness-75 contrast-110'
            : 'sepia-[0.85] saturate-[1.35] brightness-95 contrast-105',
        },
      ];
    case 'dust':
      return [
        {
          src: SKY_PHOTO_PATHS.overcast,
          opacity: isNight ? 0.22 : 0.28,
          objectPosition: '50% 45%',
          durationSec: 42,
          delaySec: -12,
          imgClassName: isNight
            ? 'sepia saturate-[1.8] brightness-75 contrast-115'
            : 'sepia saturate-[1.7] brightness-90 contrast-110',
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
  const isWarmTurbidSky = kind === 'haze' || kind === 'dust';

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

      {kind === 'haze' && (
        <div
          className="weather-sky-pan absolute -left-[12%] top-[16%] h-[70%] w-[124%] blur-xl"
          style={{
            animationDuration: '50s',
            background: isNight
              ? 'radial-gradient(ellipse at 36% 48%, rgba(188, 160, 102, 0.22) 0%, transparent 66%), radial-gradient(ellipse at 72% 62%, rgba(170, 142, 88, 0.18) 0%, transparent 68%)'
              : 'radial-gradient(ellipse at 36% 48%, rgba(232, 208, 144, 0.34) 0%, transparent 66%), radial-gradient(ellipse at 72% 62%, rgba(214, 186, 120, 0.28) 0%, transparent 68%)',
          }}
        />
      )}

      {kind === 'dust' && (
        <div
          className="weather-sky-pan absolute -left-[12%] top-[14%] h-[72%] w-[124%] blur-xl"
          style={{
            animationDuration: '36s',
            background: isNight
              ? 'radial-gradient(ellipse at 32% 46%, rgba(186, 128, 68, 0.22) 0%, transparent 66%), radial-gradient(ellipse at 74% 62%, rgba(166, 112, 56, 0.18) 0%, transparent 68%)'
              : 'radial-gradient(ellipse at 32% 46%, rgba(236, 178, 110, 0.34) 0%, transparent 66%), radial-gradient(ellipse at 74% 62%, rgba(220, 156, 88, 0.28) 0%, transparent 68%)',
          }}
        />
      )}

      <div
        className="absolute inset-0"
        style={{
          background: isBrightDaySky
            ? 'linear-gradient(180deg, rgba(10, 32, 72, 0.06) 0%, rgba(12, 36, 78, 0.16) 36%, rgba(10, 28, 62, 0.24) 100%)'
            : isWarmTurbidSky
            ? 'linear-gradient(180deg, rgba(36, 26, 10, 0.08) 0%, rgba(36, 26, 10, 0.18) 34%, rgba(36, 26, 10, 0.26) 100%)'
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

      {kind === 'haze' && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%]"
          style={{
            background: isNight
              ? 'linear-gradient(0deg, rgba(178, 148, 86, 0.18) 0%, rgba(178, 148, 86, 0.04) 54%, transparent 100%)'
              : 'linear-gradient(0deg, rgba(224, 198, 132, 0.26) 0%, rgba(224, 198, 132, 0.08) 54%, transparent 100%)',
          }}
        />
      )}

      {kind === 'dust' && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%]"
          style={{
            background: isNight
              ? 'linear-gradient(0deg, rgba(176, 118, 62, 0.18) 0%, rgba(176, 118, 62, 0.04) 54%, transparent 100%)'
              : 'linear-gradient(0deg, rgba(224, 162, 92, 0.28) 0%, rgba(224, 162, 92, 0.08) 54%, transparent 100%)',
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
