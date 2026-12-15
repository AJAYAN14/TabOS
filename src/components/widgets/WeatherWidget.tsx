import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  MapPin,
  Moon,
  Sun,
} from 'lucide-react';
import type { WeatherSnapshot, WeatherWidgetData } from '../../types';
import { useT } from '../../i18n';
import {
  fetchWeatherSnapshot,
  getWeatherTheme,
  isWeatherCacheFresh,
  WEATHER_CACHE_TTL_MS,
  type WeatherIconKind,
} from '../../platform/weather';

const PREVIEW_SNAPSHOT: WeatherSnapshot = {
  location: '北京',
  temp: '22',
  tempMax: '26',
  tempMin: '15',
  text: '晴',
  icon: '100',
  feelsLike: '21',
  humidity: '42',
  updatedAt: 0,
};

export const WeatherIcon: React.FC<{ kind: WeatherIconKind; className?: string }> = ({
  kind,
  className = 'h-[3.2vmin] w-[3.2vmin]',
}) => {
  switch (kind) {
    case 'sun':
      return <Sun className={className} />;
    case 'moon':
      return <Moon className={className} />;
    case 'partly-cloudy':
      return <CloudSun className={className} />;
    case 'cloud':
      return <Cloud className={className} />;
    case 'rain':
      return <CloudRain className={className} />;
    case 'storm':
      return <CloudLightning className={className} />;
    case 'snow':
      return <CloudSnow className={className} />;
    case 'fog':
      return <CloudFog className={className} />;
  }
};

interface WeatherWidgetProps {
  data: WeatherWidgetData;
  widthCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<WeatherWidgetData>) => void;
  onOpenModal?: () => void;
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({
  data,
  widthCells = 1,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const snapshot = preview ? PREVIEW_SNAPSHOT : data.cached ?? null;
  const theme = getWeatherTheme(snapshot?.icon);
  const isWide = widthCells >= 2;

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

  if (!snapshot) {
    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full flex-col items-center justify-center gap-[1vmin] rounded-[3vmin] p-[2vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)]"
        style={{ background: theme.gradient }}
      >
        <WeatherIcon
          kind="partly-cloudy"
          className={`h-[3.6vmin] w-[3.6vmin] opacity-90 ${loading ? 'animate-pulse' : ''}`}
        />
        <span className="text-center text-[1.45vmin] font-medium opacity-90 line-clamp-2">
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
            className="rounded-full bg-white/20 px-[1.4vmin] py-[0.4vmin] text-[1.25vmin] font-medium hover:bg-white/30 transition cursor-pointer"
          >
            {t.weatherRetry}
          </button>
        )}
      </div>
    );
  }

  if (isWide) {
    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full items-center justify-between gap-[2vmin] rounded-[3vmin] px-[2.8vmin] py-[2vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)] overflow-hidden"
        style={{ background: theme.gradient }}
      >
        <div className="min-w-0 flex-1 flex flex-col justify-between h-full">
          <div className="flex items-center gap-[0.6vmin] text-[1.5vmin] font-medium opacity-90">
            <MapPin className="h-[1.5vmin] w-[1.5vmin] shrink-0" />
            <span className="truncate">{snapshot.location}</span>
          </div>

          <div className="flex items-baseline gap-[1.2vmin]">
            <span
              className="text-[6vmin] font-light leading-none tabular-nums"
              style={{ fontFamily: '"Barlow", sans-serif' }}
            >
              {snapshot.temp}°
            </span>
            <span className="truncate text-[1.7vmin] font-medium opacity-95">{snapshot.text}</span>
          </div>

          <div className="flex items-center gap-[1.4vmin] text-[1.3vmin] opacity-80">
            <span>
              H:{snapshot.tempMax}° L:{snapshot.tempMin}°
            </span>
            <span>
              {t.weatherHumidity} {snapshot.humidity}%
            </span>
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-end justify-between h-full">
          <div className="flex h-[5.6vmin] w-[5.6vmin] items-center justify-center rounded-2xl bg-white/15">
            <WeatherIcon kind={theme.kind} className="h-[3.4vmin] w-[3.4vmin]" />
          </div>
          <div className="text-[1.3vmin] opacity-85">
            {t.weatherFeelsLike} {snapshot.feelsLike}°
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className="relative flex h-full w-full flex-col items-center justify-between rounded-[3vmin] px-[1.8vmin] py-[1.7vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)] overflow-hidden"
      style={{ background: theme.gradient }}
    >
      <div className="flex w-full items-center justify-between gap-1 text-[1.4vmin] font-medium opacity-90">
        <span className="truncate">{snapshot.location}</span>
        <WeatherIcon kind={theme.kind} className="h-[2.2vmin] w-[2.2vmin] shrink-0" />
      </div>

      <div
        className="text-[5.2vmin] font-light leading-none tabular-nums"
        style={{ fontFamily: '"Barlow", sans-serif' }}
      >
        {snapshot.temp}°
      </div>

      <div className="flex w-full items-center justify-between text-[1.25vmin] opacity-85">
        <span className="truncate">{snapshot.text}</span>
        <span className="shrink-0">
          {snapshot.tempMin}°/{snapshot.tempMax}°
        </span>
      </div>
    </div>
  );
};
