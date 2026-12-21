import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  CloudRain,
  Droplets,
  Equal,
  Eye,
  Gauge,
  Moon,
  Navigation,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import type { SavedWeatherCity, WeatherSnapshot, WeatherWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  buildHourlyTimeline,
  fetchWeatherSnapshot,
  getAppleTempBarStyle,
  getSunCycleState,
  getWeatherIconKind,
  getWeatherTheme,
  isWeatherCacheFresh,
  resolveWindDirectionDeg,
  searchWeatherCities,
  type WeatherCityOption,
} from '../../platform/weather';
import { MacTrafficLights } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  AppleLocationArrow,
  formatDailyLabel,
  formatHourlyLabel,
  WeatherBackdropEffects,
  WeatherIcon,
} from '../widgets/WeatherWidget';

const getWeatherModalRadius = () => getViewportVminPx(3);

type ActivePlaceTarget =
  | { kind: 'auto' }
  | {
      kind: 'city';
      locationId: string;
      name: string;
      adm1?: string;
      adm2?: string;
      coord?: string;
    };

interface WeatherModalProps {
  open: boolean;
  data: WeatherWidgetData | null;
  onUpdate: (patch: Partial<WeatherWidgetData>) => void;
  onClose: () => void;
}

const SIDEBAR_MOTION_CLASS =
  'transition-[width,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
const SIDEBAR_INNER_MOTION_CLASS =
  'transition-[transform,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

const HeroHighLowStack: React.FC<{
  high: string;
  low: string;
  lang: 'zh-CN' | 'en';
  highLabel: string;
  lowLabel: string;
}> = ({ high, low, lang, highLabel, lowLabel }) => {
  if (lang !== 'zh-CN') {
    return (
      <div className="mt-1 flex items-center gap-2.5 text-[15px] font-medium text-white/92 tabular-nums">
        <span>{`${highLabel}${high}°`}</span>
        <span>{`${lowLabel}${low}°`}</span>
      </div>
    );
  }

  return (
    <div className="mt-1 flex items-center gap-3.5 text-white tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.18)]">
      {[
        { label: highLabel, value: high },
        { label: lowLabel, value: low },
      ].map((item) => (
        <div key={item.label} className="flex items-center gap-1">
          <div className="flex flex-col items-center justify-center text-[10.5px] font-semibold leading-[1.08] text-white/85">
            {Array.from(item.label).map((ch, idx) => (
              <span key={`${ch}-${idx}`}>{ch}</span>
            ))}
          </div>
          <span className="text-[24px] font-normal leading-none tracking-[-0.02em]">
            {item.value}°
          </span>
        </div>
      ))}
    </div>
  );
};

const BentoSunEventIcon: React.FC<{ event: 'sunrise' | 'sunset'; className?: string }> = ({
  event,
  className = 'h-5 w-5',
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

const WindCompassDial: React.FC<{
  scale?: string;
  speed?: string;
  dirLabel?: string;
  deg: number | null;
  labels: { n: string; e: string; s: string; w: string; speedUnit: string; scaleUnit: string };
}> = ({ scale, speed, dirLabel, deg, labels }) => {
  const ticks = useMemo(() => Array.from({ length: 72 }, (_, i) => i * 5), []);
  const hasScale = Boolean(scale && scale.trim());
  const numSpeed = speed !== undefined && speed !== '' ? Number(speed) : NaN;
  const centerValue = hasScale ? scale! : Number.isFinite(numSpeed) ? String(Math.round(numSpeed)) : '--';
  const centerUnit = hasScale ? labels.scaleUnit : Number.isFinite(numSpeed) ? labels.speedUnit : '';

  return (
    <div className="relative flex h-[108px] w-[108px] shrink-0 items-center justify-center select-none">
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="rgba(255,255,255,0.04)"
          stroke="rgba(255,255,255,0.10)"
          strokeWidth="0.6"
        />
        {ticks.map((angle) => {
          const isCardinal = angle % 90 === 0;
          const isMajor = angle % 30 === 0;
          const rad = (angle * Math.PI) / 180;
          const rOuter = 44.5;
          const rInner = isCardinal ? 38.5 : isMajor ? 40.5 : 42;
          const x1 = 50 + Math.sin(rad) * rInner;
          const y1 = 50 - Math.cos(rad) * rInner;
          const x2 = 50 + Math.sin(rad) * rOuter;
          const y2 = 50 - Math.cos(rad) * rOuter;
          return (
            <line
              key={angle}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                angle === 0
                  ? 'rgba(255,255,255,0.88)'
                  : isCardinal
                  ? 'rgba(255,255,255,0.58)'
                  : 'rgba(255,255,255,0.22)'
              }
              strokeWidth={isCardinal ? 1.25 : 0.75}
              strokeLinecap="round"
            />
          );
        })}

        <text
          x="50"
          y="21"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.9)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.n}
        </text>
        <text
          x="79"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.72)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.e}
        </text>
        <text
          x="50"
          y="79"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.72)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.s}
        </text>
        <text
          x="21"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.72)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.w}
        </text>

        {deg !== null && (
          <g transform={`rotate(${deg} 50 50)`}>
            <line
              x1="50"
              y1="14"
              x2="50"
              y2="31"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <line
              x1="50"
              y1="69"
              x2="50"
              y2="84"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.88"
            />
            <circle cx="50" cy="11" r="2.6" fill="#FFFFFF" />
            <path d="M50 87.5 L47.2 81.5 L52.8 81.5 Z" fill="#FFFFFF" />
          </g>
        )}
      </svg>

      <div
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
        title={dirLabel}
      >
        <span className="text-[18px] font-semibold leading-none tracking-tight text-white tabular-nums">
          {centerValue}
        </span>
        {centerUnit && (
          <span className="mt-0.5 text-[10px] font-medium leading-none text-white/75">
            {centerUnit}
          </span>
        )}
      </div>
    </div>
  );
};

const SunArcMiniGraphic: React.FC<{
  curveU: number | null;
  isDaytime: boolean;
}> = ({ curveU, isDaytime }) => {
  const uid = useId().replace(/:/g, '');
  const dayClipId = `modal-sun-day-${uid}`;
  const nightClipId = `modal-sun-night-${uid}`;

  const pathD = useMemo(() => {
    const w = 160;
    const horizonY = 28;
    const amp = 19;
    const steps = 48;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const x = (u * w).toFixed(2);
      const y = (horizonY - amp * Math.sin((u - 0.25) * 2 * Math.PI)).toFixed(2);
      pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
    }
    return pts.join(' ');
  }, []);

  const dotPos = useMemo(() => {
    if (curveU === null) return null;
    const xPct = curveU * 100;
    const y = 28 - 19 * Math.sin((curveU - 0.25) * 2 * Math.PI);
    const yPct = (y / 52) * 100;
    return { xPct, yPct };
  }, [curveU]);

  return (
    <div className="relative h-[44px] w-full select-none">
      <svg
        viewBox="0 0 160 52"
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={dayClipId}>
            <rect x="0" y="0" width="160" height="28" />
          </clipPath>
          <clipPath id={nightClipId}>
            <rect x="0" y="28" width="160" height="24" />
          </clipPath>
        </defs>
        <line
          x1="0"
          y1="28"
          x2="160"
          y2="28"
          stroke="rgba(255,255,255,0.38)"
          strokeWidth="1"
        />
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.20)"
          strokeWidth="2.1"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          clipPath={`url(#${nightClipId})`}
        />
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.82)"
          strokeWidth="2.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          clipPath={`url(#${dayClipId})`}
        />
      </svg>
      {dotPos && (
        <span
          className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
            isDaytime
              ? 'bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.92),0_0_14px_3px_rgba(255,235,160,0.45)]'
              : 'bg-white/75 shadow-[0_0_6px_1px_rgba(255,255,255,0.4)]'
          }`}
          style={{ left: `${dotPos.xPct}%`, top: `${dotPos.yPct}%` }}
        />
      )}
    </div>
  );
};

const PressureDial: React.FC<{
  pressure: string;
  unitLabel: string;
  lowLabel: string;
  highLabel: string;
}> = ({ pressure, unitLabel, lowLabel, highLabel }) => {
  const val = Number(pressure);
  const clamped = Number.isFinite(val) ? Math.max(970, Math.min(1050, val)) : 1013;
  const ratio = (clamped - 970) / 80;
  const startDeg = -132;
  const sweepDeg = 264;
  const pointerDeg = startDeg + ratio * sweepDeg;

  const ticks = useMemo(() => Array.from({ length: 33 }, (_, i) => startDeg + (i / 32) * sweepDeg), []);
  const formattedVal = Number.isFinite(val) ? Math.round(val).toLocaleString('en-US') : pressure;

  return (
    <div className="relative mx-auto flex h-[92px] w-[112px] flex-col items-center justify-center select-none">
      <svg viewBox="0 0 112 90" className="h-full w-full overflow-visible" aria-hidden="true">
        {ticks.map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const cx = 56;
          const cy = 50;
          const rOut = 41;
          const rIn = idx === 16 ? 32 : idx % 4 === 0 ? 34 : 36;
          const x1 = cx + Math.sin(rad) * rIn;
          const y1 = cy - Math.cos(rad) * rIn;
          const x2 = cx + Math.sin(rad) * rOut;
          const y2 = cy - Math.cos(rad) * rOut;
          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={idx === 16 ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.28)'}
              strokeWidth={idx === 16 ? 1.5 : 1.05}
              strokeLinecap="round"
            />
          );
        })}

        <g transform={`rotate(${pointerDeg} 56 50)`}>
          <line
            x1="56"
            y1="8"
            x2="56"
            y2="19.5"
            stroke="#FFFFFF"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-x-0 top-[25px] flex flex-col items-center">
        <Equal className="mb-0.5 h-3 w-3 text-white/78" />
        <span className="text-[16px] font-semibold leading-none tracking-tight text-white tabular-nums">
          {formattedVal}
        </span>
        <span className="mt-1 text-[10px] font-medium leading-none text-white/72">{unitLabel}</span>
      </div>
      <div className="pointer-events-none absolute inset-x-4 bottom-0.5 flex items-center justify-between text-[10px] font-medium text-white/65">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
};

function formatMinutelyClock(fxTime?: string): string {
  if (!fxTime) return '';
  const match = fxTime.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

function getTargetKey(target: ActivePlaceTarget): string {
  return target.kind === 'auto' ? 'auto' : `city:${target.locationId}`;
}

function getRealCachedCoord(snap: WeatherSnapshot | null | undefined): string | undefined {
  if (!snap || snap.isFallbackLocation) return undefined;
  return snap.coord;
}

export const WeatherModal: React.FC<WeatherModalProps> = ({ open, data, onUpdate, onClose }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const weatherCities = useAppStore((s) => s.weatherCities);
  const addWeatherCity = useAppStore((s) => s.addWeatherCity);
  const removeWeatherCity = useAppStore((s) => s.removeWeatherCity);
  const updateWeatherCityCache = useAppStore((s) => s.updateWeatherCityCache);

  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTarget, setActiveTarget] = useState<ActivePlaceTarget>({ kind: 'auto' });
  const [autoSnapshotCache, setAutoSnapshotCache] = useState<WeatherSnapshot | null>(null);
  const [ephemeralSnapshots, setEphemeralSnapshots] = useState<Record<string, WeatherSnapshot>>({});

  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<WeatherCityOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [apiPopoverOpen, setApiPopoverOpen] = useState(false);
  const [hostDraft, setHostDraft] = useState('');
  const [keyDraft, setKeyDraft] = useState('');
  const [stageScrolled, setStageScrolled] = useState(false);

  const apiPopoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const apiHostInputRef = useRef<HTMLInputElement | null>(null);
  const searchSeqRef = useRef(0);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getWeatherModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
  });

  useEffect(() => {
    if (!open || !data) return;
    registerModal();
    setFullscreen(false);
    setSidebarOpen(typeof window !== 'undefined' ? window.innerWidth >= 700 : true);
    setCityQuery('');
    setCityResults([]);
    setSearchError(null);
    setErrorMsg(null);
    setApiPopoverOpen(false);
    setStageScrolled(false);
    setHostDraft(data.apiHost ?? '');
    setKeyDraft(data.apiKey ?? '');

    if (data.locationMode === 'custom' && data.customLocationId && data.customLocationName) {
      setActiveTarget({
        kind: 'city',
        locationId: data.customLocationId,
        name: data.customLocationName,
        coord: data.cached?.coord,
      });
      if (data.cached) {
        setEphemeralSnapshots((prev) => ({
          ...prev,
          [data.customLocationId!]: data.cached!,
        }));
      }
    } else {
      setActiveTarget({ kind: 'auto' });
      if (data.cached) {
        setAutoSnapshotCache(data.cached);
      }
    }

    return () => {
      unregisterModal();
    };
  }, [open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open || !data) return;
    setHostDraft(data.apiHost ?? '');
    setKeyDraft(data.apiKey ?? '');
  }, [open, data?.apiHost, data?.apiKey]);

  useEffect(() => {
    if (!open || !data) return;
    if (data.locationMode === 'auto' && data.cached) {
      setAutoSnapshotCache(data.cached);
    } else if (data.locationMode === 'custom' && data.customLocationId && data.cached) {
      setEphemeralSnapshots((prev) => ({
        ...prev,
        [data.customLocationId!]: data.cached!,
      }));
    }
  }, [open, data?.locationMode, data?.customLocationId, data?.cached]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (apiPopoverOpen) {
        setApiPopoverOpen(false);
      } else if (cityQuery || cityResults.length > 0) {
        setCityQuery('');
        setCityResults([]);
        setSearchError(null);
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, apiPopoverOpen, cityQuery, cityResults.length, requestClose]);

  useEffect(() => {
    if (!apiPopoverOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (apiPopoverRef.current && !apiPopoverRef.current.contains(e.target as Node)) {
        setApiPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [apiPopoverOpen]);

  const isTargetBoundToWidget = useCallback(
    (target: ActivePlaceTarget): boolean => {
      if (!data) return false;
      if (target.kind === 'auto') {
        return data.locationMode === 'auto';
      }
      return data.locationMode === 'custom' && data.customLocationId === target.locationId;
    },
    [data]
  );

  const resolveSnapshotForTarget = useCallback(
    (target: ActivePlaceTarget): WeatherSnapshot | null => {
      if (target.kind === 'auto') {
        if (data?.locationMode === 'auto' && data.cached) return data.cached;
        return autoSnapshotCache;
      }
      const saved = weatherCities.find((c) => c.locationId === target.locationId);
      if (saved?.cached) return saved.cached;
      if (
        data?.locationMode === 'custom' &&
        data.customLocationId === target.locationId &&
        data.cached
      ) {
        return data.cached;
      }
      return ephemeralSnapshots[target.locationId] ?? null;
    },
    [autoSnapshotCache, data, ephemeralSnapshots, weatherCities]
  );

  const fetchTargetWeather = useCallback(
    async (
      target: ActivePlaceTarget,
      options?: {
        force?: boolean;
        silent?: boolean;
        overrideCreds?: { apiHost?: string; apiKey?: string };
      }
    ): Promise<WeatherSnapshot | null> => {
      if (!data) return null;
      const existing = resolveSnapshotForTarget(target);
      if (!options?.force && isWeatherCacheFresh(existing)) {
        return existing;
      }

      const key = getTargetKey(target);
      if (!options?.silent) {
        setRefreshingKey(key);
        setErrorMsg(null);
      }

      const apiHost =
        options?.overrideCreds && 'apiHost' in options.overrideCreds
          ? options.overrideCreds.apiHost
          : data.apiHost;
      const apiKey =
        options?.overrideCreds && 'apiKey' in options.overrideCreds
          ? options.overrideCreds.apiKey
          : data.apiKey;

      const safeCoord =
        target.kind === 'city'
          ? target.coord ?? existing?.coord
          : getRealCachedCoord(existing);

      try {
        const fresh = await fetchWeatherSnapshot({
          locationMode: target.kind === 'auto' ? 'auto' : 'custom',
          customLocationId: target.kind === 'city' ? target.locationId : undefined,
          customLocationName: target.kind === 'city' ? target.name : undefined,
          apiHost,
          apiKey,
          coord: safeCoord,
        });

        if (target.kind === 'auto') {
          setAutoSnapshotCache(fresh);
        } else {
          setEphemeralSnapshots((prev) => ({ ...prev, [target.locationId]: fresh }));
          updateWeatherCityCache(target.locationId, fresh, fresh.coord ?? target.coord);
        }

        if (isTargetBoundToWidget(target)) {
          onUpdate({
            ...(options?.overrideCreds ? options.overrideCreds : {}),
            cached: fresh,
          });
        } else if (options?.overrideCreds) {
          onUpdate(options.overrideCreds);
        }

        return fresh;
      } catch (err) {
        if (!options?.silent) {
          const msg = err instanceof Error ? err.message : String(err);
          setErrorMsg(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
          if (options?.overrideCreds) {
            onUpdate(options.overrideCreds);
          }
        }
        return null;
      } finally {
        if (!options?.silent) {
          setRefreshingKey((cur) => (cur === key ? null : cur));
        }
      }
    },
    [
      data,
      isTargetBoundToWidget,
      onUpdate,
      resolveSnapshotForTarget,
      t.weatherLoadFailed,
      t.weatherMissingConfig,
      updateWeatherCityCache,
    ]
  );

  useEffect(() => {
    if (!open || !data) return;
    void fetchTargetWeather(activeTarget, { force: false, silent: false });
  }, [open, activeTarget, fetchTargetWeather]);

  useEffect(() => {
    if (!open || !data) return;
    void fetchTargetWeather({ kind: 'auto' }, { force: false, silent: true });
    for (const city of weatherCities) {
      if (!isWeatherCacheFresh(city.cached)) {
        void fetchTargetWeather(
          {
            kind: 'city',
            locationId: city.locationId,
            name: city.name,
            adm1: city.adm1,
            adm2: city.adm2,
            coord: city.coord,
          },
          { force: false, silent: true }
        );
      }
    }
  }, [open, weatherCities.length]);

  const executeCitySearch = useCallback(
    async (rawQuery: string) => {
      if (!data) return;
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        setCityResults([]);
        setSearchError(null);
        setSearching(false);
        return;
      }
      const seq = ++searchSeqRef.current;
      setSearching(true);
      setSearchError(null);
      try {
        const list = await searchWeatherCities(trimmed, {
          apiHost: data.apiHost,
          apiKey: data.apiKey,
        });
        if (seq !== searchSeqRef.current) return;
        setCityResults(list);
        if (list.length === 0) {
          setSearchError(t.weatherNoCityFound);
        }
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        setSearchError(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
      } finally {
        if (seq === searchSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [data, t.weatherLoadFailed, t.weatherMissingConfig, t.weatherNoCityFound]
  );

  useEffect(() => {
    if (!open) return;
    const trimmed = cityQuery.trim();
    if (!trimmed) {
      searchSeqRef.current += 1;
      setCityResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void executeCitySearch(trimmed);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [cityQuery, executeCitySearch, open]);

  const snapshot = useMemo(
    () => resolveSnapshotForTarget(activeTarget),
    [activeTarget, resolveSnapshotForTarget]
  );

  const theme = useMemo(
    () => getWeatherTheme(snapshot?.icon, snapshot?.sunrise, snapshot?.sunset),
    [snapshot?.icon, snapshot?.sunrise, snapshot?.sunset]
  );

  const hourlyTimeline = useMemo(
    () =>
      buildHourlyTimeline(
        snapshot?.hourly ?? [],
        snapshot?.sunrise,
        snapshot?.sunset,
        snapshot?.daily?.[1]?.sunrise,
        24
      ),
    [snapshot?.hourly, snapshot?.sunrise, snapshot?.sunset, snapshot?.daily]
  );

  const dailyList = useMemo(() => snapshot?.daily ?? [], [snapshot?.daily]);

  const weekBounds = useMemo(() => {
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

  const sunCycle = useMemo(
    () =>
      getSunCycleState(
        snapshot?.sunrise,
        snapshot?.sunset,
        snapshot?.daily?.[1]?.sunrise
      ),
    [snapshot?.sunrise, snapshot?.sunset, snapshot?.daily]
  );

  if (!open || !data) return null;

  const activeKey = getTargetKey(activeTarget);
  const isRefreshingActive = refreshingKey === activeKey;
  const autoSnap = resolveSnapshotForTarget({ kind: 'auto' });
  const autoTheme = getWeatherTheme(autoSnap?.icon, autoSnap?.sunrise, autoSnap?.sunset);

  const isSavedCity =
    activeTarget.kind === 'city' &&
    weatherCities.some((c) => c.locationId === activeTarget.locationId);

  const isBoundToWidget = isTargetBoundToWidget(activeTarget);

  const unpinnedWidgetCity: SavedWeatherCity | null =
    data.locationMode === 'custom' &&
    data.customLocationId &&
    data.customLocationName &&
    !weatherCities.some((c) => c.locationId === data.customLocationId)
      ? {
          id: `widget-${data.customLocationId}`,
          locationId: data.customLocationId,
          name: data.customLocationName,
          coord: data.cached?.coord,
          cached: data.cached ?? ephemeralSnapshots[data.customLocationId] ?? null,
        }
      : null;

  const sidebarCities: Array<{ city: SavedWeatherCity; isSaved: boolean }> = [
    ...(unpinnedWidgetCity ? [{ city: unpinnedWidgetCity, isSaved: false }] : []),
    ...weatherCities.map((city) => ({ city, isSaved: true })),
  ];

  const handleSelectSearchCity = (option: WeatherCityOption) => {
    const lonNum = Number(option.lon);
    const latNum = Number(option.lat);
    const coord =
      Number.isFinite(lonNum) && Number.isFinite(latNum)
        ? `${lonNum.toFixed(2)},${latNum.toFixed(2)}`
        : undefined;
    setCityQuery('');
    setCityResults([]);
    setSearchError(null);
    setActiveTarget({
      kind: 'city',
      locationId: option.id,
      name: option.name,
      adm1: option.adm1,
      adm2: option.adm2,
      coord,
    });
  };

  const handleAddActiveCity = () => {
    if (activeTarget.kind !== 'city') return;
    addWeatherCity({
      locationId: activeTarget.locationId,
      name: activeTarget.name,
      adm1: activeTarget.adm1,
      adm2: activeTarget.adm2,
      coord: snapshot?.coord ?? activeTarget.coord,
      cached: snapshot,
    });
  };

  const handleApplyToWidget = () => {
    if (activeTarget.kind === 'auto') {
      onUpdate({
        locationMode: 'auto',
        customLocationId: undefined,
        customLocationName: undefined,
        ...(snapshot ? { cached: snapshot } : {}),
      });
      if (!snapshot) {
        void fetchTargetWeather({ kind: 'auto' }, { force: true });
      }
      return;
    }

    if (!isSavedCity) {
      addWeatherCity({
        locationId: activeTarget.locationId,
        name: activeTarget.name,
        adm1: activeTarget.adm1,
        adm2: activeTarget.adm2,
        coord: snapshot?.coord ?? activeTarget.coord,
        cached: snapshot,
      });
    }

    onUpdate({
      locationMode: 'custom',
      customLocationId: activeTarget.locationId,
      customLocationName: activeTarget.name,
      ...(snapshot ? { cached: snapshot } : {}),
    });
  };

  const handleRemoveSavedCity = (e: React.MouseEvent, item: SavedWeatherCity) => {
    e.stopPropagation();
    removeWeatherCity(item.id);
    if (activeTarget.kind === 'city' && activeTarget.locationId === item.locationId) {
      if (
        data.locationMode === 'custom' &&
        data.customLocationId &&
        data.customLocationId !== item.locationId
      ) {
        setActiveTarget({
          kind: 'city',
          locationId: data.customLocationId,
          name: data.customLocationName ?? '',
        });
      } else {
        setActiveTarget({ kind: 'auto' });
      }
    }
  };

  const handleSaveApiConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setApiPopoverOpen(false);
    void fetchTargetWeather(activeTarget, {
      force: true,
      overrideCreds: {
        apiHost: hostDraft.trim() || undefined,
        apiKey: keyDraft.trim() || undefined,
      },
    });
  };

  const currentTempNum = snapshot ? Number(snapshot.temp) : NaN;
  const feelsNum = snapshot ? Number(snapshot.feelsLike) : NaN;
  const humidityNum = snapshot ? Number(snapshot.humidity) : NaN;
  const uvNum = snapshot?.uvIndex ? Number(snapshot.uvIndex) : NaN;
  const visNum = snapshot?.vis ? Number(snapshot.vis) : NaN;
  const aqiNum = snapshot?.aqi ? Number(snapshot.aqi) : NaN;

  const feelsNote =
    Number.isFinite(feelsNum) && Number.isFinite(currentTempNum)
      ? feelsNum > currentTempNum + 1
        ? t.weatherFeelsWarmer
        : feelsNum < currentTempNum - 1
        ? t.weatherFeelsCooler
        : t.weatherFeelsSimilar
      : t.weatherFeelsSimilar;

  const humidityNote = snapshot?.dew
    ? `${t.weatherDewPointPrefix}${snapshot.dew}°${lang === 'zh-CN' ? '。' : '.'}`
    : Number.isFinite(humidityNum)
    ? humidityNum >= 70
      ? t.weatherHumidityHigh
      : humidityNum <= 35
      ? t.weatherHumidityLow
      : t.weatherHumidityComfort
    : t.weatherHumidityComfort;

  const uvInfo = (() => {
    if (!Number.isFinite(uvNum)) return null;
    const pct = Math.max(2, Math.min(98, (uvNum / 11) * 100));
    const level =
      uvNum <= 2
        ? t.weatherUvLow
        : uvNum <= 5
        ? t.weatherUvModerate
        : uvNum <= 7
        ? t.weatherUvHigh
        : uvNum <= 10
        ? t.weatherUvVeryHigh
        : t.weatherUvExtreme;
    const tip = uvNum <= 2 ? t.weatherUvStayLow : t.weatherUvProtectTip;
    return { pct, level, tip };
  })();

  const visibilityNote = Number.isFinite(visNum)
    ? visNum >= 16
      ? t.weatherVisibilityPerfect
      : visNum >= 8
      ? t.weatherVisibilityGood
      : t.weatherVisibilityPoor
    : t.weatherVisibilityGood;

  const hasAqi = Number.isFinite(aqiNum);
  const aqiPct = hasAqi ? Math.max(2, Math.min(98, (aqiNum / 300) * 100)) : 0;

  const windDeg = resolveWindDirectionDeg(snapshot?.wind360, snapshot?.windDir);
  const windDirectionDetail = snapshot?.windDir
    ? `${snapshot.windDir}${windDeg !== null ? ` ${Math.round(windDeg)}°` : ''}`
    : '--';
  const windSpeedText = snapshot?.windSpeed
    ? `${snapshot.windSpeed} ${t.weatherSpeedUnit}`
    : '--';
  const windScaleText = snapshot?.windScale
    ? `${snapshot.windScale} ${t.weatherWindScaleUnit}`
    : '--';

  const todayPrecipVal = snapshot?.precip !== undefined ? Number(snapshot.precip) : NaN;
  const todayPrecipDisplay = Number.isFinite(todayPrecipVal)
    ? `${todayPrecipVal % 1 === 0 ? todayPrecipVal.toFixed(0) : todayPrecipVal.toFixed(1)}`
    : '0';
  const nextRainDay = dailyList.slice(1).find((d) => Number(d.precip ?? 0) >= 0.2);
  const nextRainNote = nextRainDay
    ? `${t.weatherPrecipNextDayPrefix}${formatDailyLabel(
        nextRainDay.fxDate,
        dailyList.indexOf(nextRainDay),
        lang,
        t.weatherToday
      )}${t.weatherPrecipNextDayMid}${nextRainDay.precip}${t.weatherPrecipUnit}${
        lang === 'zh-CN' ? '。' : '.'
      }`
    : t.weatherPrecipNoneNextDays;

  const showSunriseCard = sunCycle ? sunCycle.nextEvent === 'sunrise' : !theme.isNight;
  const hasMoonData = Boolean(snapshot?.moonPhase || snapshot?.moonrise || snapshot?.moonset);

  const minutelyItems = snapshot?.minutely?.items?.slice(0, 24) ?? [];
  const minutelyValues = minutelyItems.map((m) => {
    const v = Number(m.precip ?? 0);
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  });
  const hasActiveRain = minutelyValues.some((v) => v > 0.01);
  const showMinutelyCard =
    minutelyItems.length > 0 && (hasActiveRain || theme.kind === 'rain' || theme.kind === 'storm');
  const maxPrecip = Math.max(0.5, ...minutelyValues);

  const heroTitle =
    activeTarget.kind === 'auto'
      ? snapshot?.location || t.weatherMyLocation
      : snapshot?.location || activeTarget.name;

  const showAutoBadge =
    activeTarget.kind === 'auto' && Boolean(snapshot) && !snapshot?.isFallbackLocation;

  const bentoCardClass =
    'relative flex flex-col justify-between rounded-[16px] bg-white/[0.11] p-3.5 ring-1 ring-inset ring-white/[0.12] backdrop-blur-md';
  const bentoHeaderClass =
    'flex items-center gap-1.5 text-[11.5px] font-medium text-white/62 select-none';
  const stageGlassBtnClass =
    'inline-flex items-center justify-center rounded-full bg-white/[0.14] text-white/92 ring-1 ring-inset ring-white/[0.16] backdrop-blur-md transition hover:bg-white/[0.24] active:scale-[0.96] cursor-pointer';

  const sidebarWidthExpanded = fullscreen ? 'w-[280px]' : 'w-[258px]';
  const sidebarInnerWidth = fullscreen ? 'w-[280px]' : 'w-[258px]';

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#10141d]/38 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${
          fullscreen
            ? 'h-screen w-screen'
            : 'w-[min(126vmin,94vw)] h-[min(84vmin,88vh)] min-w-[min(680px,94vw)] min-h-[min(500px,88vh)] max-w-[94vw] max-h-[88vh] drop-shadow-[0_28px_68px_rgba(0,0,0,0.44)]'
        }`}
      >
        <div
          ref={surfaceRef}
          style={{ background: theme.gradient, fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden text-white ring-1 ring-inset ring-white/[0.18] ${
            fullscreen ? 'rounded-none' : 'rounded-[3vmin]'
          }`}
        >
          <WeatherBackdropEffects
            glowColor={theme.glowColor}
            isNight={theme.isNight}
            kind={theme.kind}
          />

          {/* 固定左上角红黄绿窗口灯，避免随侧边栏收起/展开闪烁跳动 */}
          <div className="pointer-events-auto absolute left-4 top-[19px] z-40">
            <MacTrafficLights
              variant="dark"
              onClose={requestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>

          {/* 左侧常驻滑轨式毛玻璃城市侧边栏 */}
          <aside
            aria-hidden={!sidebarOpen}
            inert={!sidebarOpen}
            className={`relative z-20 shrink-0 overflow-hidden ${SIDEBAR_MOTION_CLASS} ${
              sidebarOpen
                ? `${sidebarWidthExpanded} opacity-100 border-r border-white/[0.12]`
                : 'w-0 opacity-0 pointer-events-none border-r border-transparent'
            }`}
          >
            <div
              className={`flex h-full flex-col bg-[#081220]/34 backdrop-blur-2xl select-none ${sidebarInnerWidth} ${SIDEBAR_INNER_MOTION_CLASS} ${
                sidebarOpen ? 'translate-x-0 opacity-100' : '-translate-x-5 opacity-0'
              }`}
            >
              <header className="flex h-[50px] shrink-0 items-center justify-end px-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label={t.weatherToggleSidebar}
                  title={t.weatherToggleSidebar}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-white/80 transition hover:bg-white/[0.14] hover:text-white active:scale-95 cursor-pointer"
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
              </header>

              {/* 胶囊搜索框 */}
              <div className="px-3 pb-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void executeCitySearch(cityQuery);
                  }}
                  className="relative flex items-center"
                >
                  <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-white/55" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder={t.weatherSidebarSearch}
                    className="h-[32px] w-full rounded-full bg-white/[0.13] pl-8 pr-7 text-[12.5px] text-white placeholder:text-white/50 ring-1 ring-inset ring-white/[0.14] outline-none transition focus:bg-white/[0.19] focus:ring-white/38"
                  />
                  {cityQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setCityQuery('');
                        setCityResults([]);
                        setSearchError(null);
                        searchInputRef.current?.focus();
                      }}
                      aria-label={t.close}
                      className="absolute right-2 flex h-4 w-4 items-center justify-center rounded-full bg-white/25 text-white/90 hover:bg-white/40 cursor-pointer"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </form>
              </div>

              {/* 搜索候选列表 或 已存城市卡片列表（顶部补足 pt-1，卡片使用独立内描边防裁切） */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3 pt-1 pb-3 space-y-2">
                {cityQuery.trim() ? (
                  <div className="space-y-1">
                    {searching && (
                      <div className="px-2.5 py-3 text-[12px] text-white/65">
                        {t.weatherSearching}
                      </div>
                    )}
                    {!searching && searchError && (
                      <div className="rounded-[12px] bg-white/[0.10] px-3 py-2.5 text-[12px] text-white/85">
                        <div>{searchError}</div>
                        {searchError === t.weatherMissingConfig && (
                          <button
                            type="button"
                            onClick={() => {
                              setApiPopoverOpen(true);
                              window.setTimeout(() => apiHostInputRef.current?.focus(), 40);
                            }}
                            className="mt-2 rounded-full bg-white/22 px-3 py-1 text-[11.5px] font-medium text-white hover:bg-white/30 cursor-pointer"
                          >
                            {t.weatherConfigureNow}
                          </button>
                        )}
                      </div>
                    )}
                    {cityResults.map((city) => {
                      const regionParts = [
                        city.adm2 && city.adm2 !== city.name ? city.adm2 : '',
                        city.adm1 || '',
                      ].filter(Boolean);
                      return (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => handleSelectSearchCity(city)}
                          className="flex w-full items-center justify-between gap-2 rounded-[11px] px-3 py-2 text-left transition hover:bg-white/[0.15] active:bg-white/[0.22] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-white">
                              {city.name}
                            </div>
                            {regionParts.length > 0 && (
                              <div className="truncate text-[11px] text-white/62">
                                {regionParts.join(', ')}
                              </div>
                            )}
                          </div>
                          <Plus className="h-3.5 w-3.5 shrink-0 text-white/65" />
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {/* 我的位置卡片 */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveTarget({ kind: 'auto' })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveTarget({ kind: 'auto' });
                        }
                      }}
                      style={{
                        background: autoSnap ? autoTheme.gradient : 'rgba(255,255,255,0.12)',
                      }}
                      className={`group relative flex min-h-[76px] w-full flex-col justify-between overflow-hidden rounded-[14px] px-3 py-2.5 text-left transition cursor-pointer ${
                        activeTarget.kind === 'auto'
                          ? 'opacity-100 shadow-[0_8px_20px_rgba(0,0,0,0.22)]'
                          : 'opacity-88 hover:opacity-100'
                      }`}
                    >
                      <div className="pointer-events-none absolute inset-0 bg-black/[0.12]" />
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 z-20 rounded-[14px] transition-opacity ${
                          activeTarget.kind === 'auto'
                            ? 'ring-2 ring-inset ring-white/85'
                            : 'ring-1 ring-inset ring-white/[0.16]'
                        }`}
                      />
                      <div className="relative z-10 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[13.5px] font-semibold leading-tight text-white">
                            <span className="truncate">{t.weatherMyLocation}</span>
                            {!autoSnap?.isFallbackLocation && (
                              <AppleLocationArrow className="h-2.5 w-2.5 shrink-0 opacity-90" />
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] font-medium text-white/78">
                            {autoSnap?.location || t.weatherLocal}
                          </div>
                        </div>
                        <span className="shrink-0 text-[28px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">
                          {autoSnap ? `${autoSnap.temp}°` : '--'}
                        </span>
                      </div>

                      <div className="relative z-10 mt-2 flex items-center justify-between gap-2 text-[11px] font-medium text-white/82">
                        <span className="truncate">{autoSnap?.text || '--'}</span>
                        {autoSnap && (
                          <span className="shrink-0 tabular-nums text-white/78">
                            {t.weatherHighShort}
                            {autoSnap.tempMax}° {t.weatherLowShort}
                            {autoSnap.tempMin}°
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 收藏城市卡片列表 */}
                    {sidebarCities.map(({ city, isSaved }) => {
                      const citySnap =
                        city.cached ?? ephemeralSnapshots[city.locationId] ?? null;
                      const cityTheme = getWeatherTheme(
                        citySnap?.icon,
                        citySnap?.sunrise,
                        citySnap?.sunset
                      );
                      const isSelected =
                        activeTarget.kind === 'city' &&
                        activeTarget.locationId === city.locationId;

                      return (
                        <div
                          key={city.id}
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setActiveTarget({
                              kind: 'city',
                              locationId: city.locationId,
                              name: city.name,
                              adm1: city.adm1,
                              adm2: city.adm2,
                              coord: city.coord,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setActiveTarget({
                                kind: 'city',
                                locationId: city.locationId,
                                name: city.name,
                                adm1: city.adm1,
                                adm2: city.adm2,
                                coord: city.coord,
                              });
                            }
                          }}
                          style={{
                            background: citySnap
                              ? cityTheme.gradient
                              : 'rgba(255,255,255,0.12)',
                          }}
                          className={`group relative flex min-h-[74px] w-full flex-col justify-between overflow-hidden rounded-[14px] px-3 py-2.5 text-left transition cursor-pointer ${
                            isSelected
                              ? 'opacity-100 shadow-[0_8px_20px_rgba(0,0,0,0.22)]'
                              : 'opacity-88 hover:opacity-100'
                          }`}
                        >
                          <div className="pointer-events-none absolute inset-0 bg-black/[0.12]" />
                          <div
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 z-20 rounded-[14px] transition-opacity ${
                              isSelected
                                ? 'ring-2 ring-inset ring-white/85'
                                : 'ring-1 ring-inset ring-white/[0.16]'
                            }`}
                          />
                          <div className="relative z-10 flex items-start justify-between gap-2">
                            <div className="min-w-0 pr-1">
                              <div className="truncate text-[14px] font-semibold leading-tight text-white">
                                {city.name}
                              </div>
                              {(city.adm1 || city.adm2) && (
                                <div className="mt-0.5 truncate text-[10.5px] font-medium text-white/70">
                                  {[
                                    city.adm2 && city.adm2 !== city.name ? city.adm2 : '',
                                    city.adm1 || '',
                                  ]
                                    .filter(Boolean)
                                    .join(', ')}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 text-[28px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">
                              {citySnap ? `${citySnap.temp}°` : '--'}
                            </span>
                          </div>

                          <div className="relative z-10 mt-2 flex items-center justify-between gap-2 text-[11px] font-medium text-white/82">
                            <span className="truncate">{citySnap?.text || '--'}</span>
                            {citySnap && (
                              <span className="shrink-0 tabular-nums text-white/78">
                                {t.weatherHighShort}
                                {citySnap.tempMax}° {t.weatherLowShort}
                                {citySnap.tempMin}°
                              </span>
                            )}
                          </div>

                          {isSaved && (
                            <button
                              type="button"
                              onClick={(e) => handleRemoveSavedCity(e, city)}
                              aria-label={t.weatherRemoveCity}
                              title={t.weatherRemoveCity}
                              className="absolute right-1.5 top-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full bg-black/42 text-white/85 opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:bg-black/62 hover:text-white cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </aside>

          {/* 右侧全铺满天空主舞台 */}
          <main className="relative z-10 flex min-w-0 flex-1 flex-col">
            {/* 顶部悬浮工具栏（平滑让位给固定左上角红黄绿窗口灯） */}
            <header
              className={`relative z-30 flex h-[50px] shrink-0 items-center justify-between gap-2 px-4 transition-colors select-none ${
                stageScrolled
                  ? 'bg-black/[0.18] backdrop-blur-xl border-b border-white/[0.10]'
                  : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`flex items-center gap-2 overflow-hidden transition-[width,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    sidebarOpen
                      ? 'w-0 opacity-0 pointer-events-none'
                      : 'w-[100px] pl-[62px] opacity-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-label={t.weatherToggleSidebar}
                    title={t.weatherToggleSidebar}
                    className={`h-8 w-8 shrink-0 ${stageGlassBtnClass}`}
                  >
                    <PanelLeft className="h-4 w-4" />
                  </button>
                </div>

                {activeTarget.kind === 'city' && !isSavedCity ? (
                  <button
                    type="button"
                    onClick={handleAddActiveCity}
                    className={`h-8 gap-1 px-3 text-[12.5px] font-medium ${stageGlassBtnClass}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.weatherAddCity}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!sidebarOpen) setSidebarOpen(true);
                      window.setTimeout(() => searchInputRef.current?.focus(), 200);
                    }}
                    aria-label={t.weatherSetCity}
                    title={t.weatherSetCity}
                    className={`h-8 w-8 ${stageGlassBtnClass}`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isBoundToWidget ? (
                  <span className="inline-flex h-8 items-center gap-1 rounded-full bg-white/[0.11] px-3 text-[11.5px] font-medium text-white/78 ring-1 ring-inset ring-white/[0.14]">
                    <Check className="h-3.5 w-3.5" />
                    <span>{t.weatherWidgetBound}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyToWidget}
                    className={`h-8 gap-1.5 px-3 text-[12px] font-medium ${stageGlassBtnClass}`}
                  >
                    <Navigation className="h-3 w-3" />
                    <span>{t.weatherApplyToWidget}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isRefreshingActive}
                  onClick={() => void fetchTargetWeather(activeTarget, { force: true })}
                  aria-label={t.weatherRefresh}
                  title={t.weatherRefresh}
                  className={`h-8 w-8 disabled:opacity-50 ${stageGlassBtnClass}`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingActive ? 'animate-spin' : ''}`} />
                </button>

                <div ref={apiPopoverRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setApiPopoverOpen((v) => !v)}
                    aria-label={t.weatherOpenApiSettings}
                    title={t.weatherOpenApiSettings}
                    className={`h-8 w-8 ${stageGlassBtnClass} ${
                      apiPopoverOpen ? 'bg-white/[0.26]' : ''
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                  </button>

                  {apiPopoverOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[288px] rounded-[16px] bg-[#161c28]/90 p-3.5 text-white ring-1 ring-inset ring-white/[0.18] backdrop-blur-2xl shadow-[0_20px_48px_rgba(0,0,0,0.48)]">
                      <div className="mb-2.5 text-[12px] font-semibold text-white/90">
                        {t.weatherApiConfig}
                      </div>
                      <form onSubmit={handleSaveApiConfig} className="space-y-2">
                        <input
                          ref={apiHostInputRef}
                          type="text"
                          value={hostDraft}
                          onChange={(e) => setHostDraft(e.target.value)}
                          placeholder={t.weatherApiHostPlaceholder}
                          className="w-full rounded-[9px] bg-white/[0.10] px-2.5 py-1.5 text-[12px] text-white placeholder:text-white/42 ring-1 ring-inset ring-white/[0.14] outline-none focus:ring-2 focus:ring-[#0a84ff]"
                        />
                        <input
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder={t.weatherApiKeyPlaceholder}
                          className="w-full rounded-[9px] bg-white/[0.10] px-2.5 py-1.5 text-[12px] text-white placeholder:text-white/42 ring-1 ring-inset ring-white/[0.14] outline-none focus:ring-2 focus:ring-[#0a84ff]"
                        />
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setApiPopoverOpen(false)}
                            className="rounded-[8px] px-2.5 py-1 text-[11.5px] font-medium text-white/70 hover:bg-white/[0.10] hover:text-white cursor-pointer"
                          >
                            {t.cancel}
                          </button>
                          <button
                            type="submit"
                            className="rounded-[8px] bg-[#0a84ff] px-3.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#0071e3] active:scale-[0.97] cursor-pointer"
                          >
                            {t.save}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* 可滚动天气主内容区 */}
            <div
              onScroll={(e) => setStageScrolled(e.currentTarget.scrollTop > 10)}
              className="flex-1 min-h-0 overflow-y-auto px-5 pb-6 pt-1 sm:px-7"
            >
              {snapshot ? (
                <div className="mx-auto max-w-[820px] space-y-3.5">
                  {/* 居中 Hero 概览（对齐真实 macOS 中文顺序：城市 -> 气温 -> 竖排最高/最低 -> 天气状况） */}
                  <section className="flex flex-col items-center pb-3 pt-1 text-center select-none">
                    {activeTarget.kind === 'auto' && showAutoBadge && (
                      <div className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-white/74">
                        <AppleLocationArrow className="h-2.5 w-2.5" />
                        <span>{t.weatherMyLocation}</span>
                      </div>
                    )}
                    <h1 className="text-[28px] font-normal leading-tight tracking-[-0.015em] text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.18)]">
                      {heroTitle}
                    </h1>
                    <div className="mt-0.5 pl-[0.16em] text-[68px] font-extralight leading-[0.92] tracking-[-0.04em] text-white tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.16)]">
                      {snapshot.temp}°
                    </div>
                    <HeroHighLowStack
                      high={snapshot.tempMax}
                      low={snapshot.tempMin}
                      lang={lang}
                      highLabel={t.weatherHighShort}
                      lowLabel={t.weatherLowShort}
                    />
                    <div className="mt-1 text-[15px] font-medium text-white/94 drop-shadow-[0_1px_3px_rgba(0,0,0,0.16)]">
                      {snapshot.text}
                    </div>
                    {activeTarget.kind === 'auto' && snapshot.isFallbackLocation && (
                      <div className="mt-1.5 rounded-full bg-black/22 px-3 py-0.5 text-[11px] text-white/78">
                        {t.weatherFallbackNotice}
                      </div>
                    )}
                    {errorMsg && (
                      <div className="mt-1.5 rounded-full bg-black/26 px-3 py-0.5 text-[11.5px] text-[#ffd3cf]">
                        {errorMsg}
                      </div>
                    )}
                  </section>

                  {/* 顶排：空气质量 + 每小时天气预报（无 AQI 数据时每小时自动通栏） */}
                  <div className="grid grid-cols-12 gap-3">
                    {hasAqi && (
                      <section className={`${bentoCardClass} col-span-12 lg:col-span-4 min-h-[132px]`}>
                        <div className={bentoHeaderClass}>
                          <Sun className="h-3.5 w-3.5 opacity-80" />
                          <span>{t.weatherAqiTitle}</span>
                        </div>
                        <div className="my-1">
                          <div className="text-[28px] font-normal leading-tight text-white tabular-nums">
                            {snapshot.aqi}
                          </div>
                          {snapshot.aqiCategory && (
                            <div className="text-[14px] font-semibold text-white/94">
                              {snapshot.aqiCategory}
                            </div>
                          )}
                        </div>
                        <div>
                          <div
                            className="relative h-[4.5px] w-full rounded-full"
                            style={{
                              background:
                                'linear-gradient(90deg, #5fd35f 0%, #ffd60a 24%, #ff9f0a 48%, #ff453a 70%, #bf5af2 88%, #8e243e 100%)',
                            }}
                          >
                            <span
                              className="absolute top-1/2 h-[8px] w-[8px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
                              style={{ left: `${aqiPct}%` }}
                            />
                          </div>
                          <p className="mt-2 text-[11.5px] leading-snug text-white/82">
                            {t.weatherAqiDescPrefix}
                            {snapshot.aqi}
                            {snapshot.aqiPrimary ? ` · ${snapshot.aqiPrimary}` : ''}
                            {lang === 'zh-CN' ? '。' : '.'}
                          </p>
                        </div>
                      </section>
                    )}

                    <section
                      className={`${bentoCardClass} col-span-12 min-h-[132px] ${
                        hasAqi ? 'lg:col-span-8' : 'lg:col-span-12'
                      }`}
                    >
                      <div className={bentoHeaderClass}>
                        <Clock className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherHourlyForecastTitle}</span>
                      </div>

                      {hourlyTimeline.length > 0 ? (
                        <div className="mt-2.5 flex items-center gap-4 overflow-x-auto pb-0.5">
                          {hourlyTimeline.map((entry, idx) => {
                            if (entry.kind === 'sun') {
                              return (
                                <div
                                  key={`sun-${entry.event}-${entry.timeLabel}-${idx}`}
                                  className="flex min-w-[44px] shrink-0 flex-col items-center justify-between gap-2"
                                >
                                  <span className="text-[12px] font-semibold text-white/90 tabular-nums">
                                    {entry.timeLabel}
                                  </span>
                                  <div className="flex h-7 items-center justify-center">
                                    <BentoSunEventIcon event={entry.event} className="h-5 w-5" />
                                  </div>
                                  <span className="text-[12px] font-semibold text-white/95">
                                    {entry.event === 'sunrise'
                                      ? t.weatherSunrise
                                      : t.weatherSunset}
                                  </span>
                                </div>
                              );
                            }

                            const { item: hour, isNow } = entry;
                            const hourKind = isNow ? theme.kind : getWeatherIconKind(hour.icon);
                            const hourTemp = isNow ? snapshot.temp : hour.temp;
                            const popVal = Number(hour.pop ?? 0);

                            return (
                              <div
                                key={`${hour.fxTime}-${idx}`}
                                className="flex min-w-[40px] shrink-0 flex-col items-center justify-between gap-2"
                              >
                                <span className="text-[12px] font-semibold text-white/88 tabular-nums">
                                  {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                                </span>
                                <div className="flex h-7 flex-col items-center justify-center">
                                  <WeatherIcon kind={hourKind} className="h-5 w-5" />
                                  {popVal >= 30 && (
                                    <span className="-mt-0.5 text-[9.5px] font-semibold leading-none text-[#78CFFF] tabular-nums">
                                      {popVal}%
                                    </span>
                                  )}
                                </div>
                                <span className="pl-[0.18em] text-[14px] font-semibold text-white tabular-nums">
                                  {hourTemp}°
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-4 text-[12px] text-white/62">--</div>
                      )}
                    </section>
                  </div>

                  {/* 分钟级降水通栏卡片（仅存在有效降雨数据时显示） */}
                  {showMinutelyCard && (
                    <section className={bentoCardClass}>
                      <div className={bentoHeaderClass}>
                        <CloudRain className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherPrecipTitle}</span>
                      </div>
                      <div className="mt-1.5 text-[13px] font-medium text-white/92">
                        {snapshot.minutely?.summary || t.weatherPrecipNoRain}
                      </div>
                      <div className="mt-3 flex h-[44px] w-full items-end gap-1">
                        {minutelyValues.map((val, idx) => {
                          const active = val > 0.01;
                          const hPct = active
                            ? Math.max(20, Math.min(100, Math.round((val / maxPrecip) * 100)))
                            : 10;
                          return (
                            <span
                              key={idx}
                              className={`flex-1 rounded-full ${
                                active ? 'bg-[#78CFFF]' : 'bg-white/20'
                              }`}
                              style={{ height: `${hPct}%` }}
                            />
                          );
                        })}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-white/65 tabular-nums">
                        <span>{t.weatherNow}</span>
                        <span>
                          {formatMinutelyClock(
                            minutelyItems[Math.floor(minutelyItems.length / 2)]?.fxTime
                          ) || '+1h'}
                        </span>
                        <span>
                          {formatMinutelyClock(minutelyItems[minutelyItems.length - 1]?.fxTime) ||
                            t.weatherPrecipLater}
                        </span>
                      </div>
                    </section>
                  )}

                  {/* 中排主网格：左列 N日预报纵长卡 | 右列 风宽卡 + 能见度/紫外线 + 日出/体感 */}
                  <div className="grid grid-cols-12 gap-3">
                    {/* 左侧 N日天气预报 */}
                    <section className={`${bentoCardClass} col-span-12 lg:col-span-5`}>
                      <div className={bentoHeaderClass}>
                        <Calendar className="h-3.5 w-3.5 opacity-80" />
                        <span>
                          {dailyList.length > 0
                            ? `${dailyList.length}${t.weatherDailyForecastSuffix}`
                            : t.weatherDailyTitle}
                        </span>
                      </div>

                      {dailyList.length > 0 ? (
                        <div className="mt-2 flex flex-1 flex-col justify-between divide-y divide-white/[0.10]">
                          {dailyList.map((day, idx) => {
                            const dayMin = Number(day.tempMin);
                            const dayMax = Number(day.tempMax);
                            const precipVal = Number(day.precip ?? 0);
                            const bar = getAppleTempBarStyle(
                              dayMin,
                              dayMax,
                              weekBounds.min,
                              weekBounds.max,
                              idx === 0 && Number.isFinite(currentTempNum)
                                ? currentTempNum
                                : undefined
                            );
                            return (
                              <div
                                key={day.fxDate || idx}
                                className="grid grid-cols-[44px_32px_32px_1fr_32px] items-center gap-2 py-2.5 text-[13.5px]"
                              >
                                <span className="truncate font-semibold text-white/95">
                                  {formatDailyLabel(day.fxDate, idx, lang, t.weatherToday)}
                                </span>
                                <div className="flex flex-col items-center justify-center">
                                  <WeatherIcon
                                    kind={getWeatherIconKind(day.iconDay, false)}
                                    className="h-5 w-5"
                                  />
                                  {precipVal >= 0.5 && (
                                    <span className="-mt-0.5 text-[9.5px] font-semibold leading-none text-[#78CFFF] tabular-nums">
                                      {precipVal >= 1 ? `${Math.round(precipVal)}mm` : `${precipVal}`}
                                    </span>
                                  )}
                                </div>
                                <span className="text-right font-medium text-white/62 tabular-nums">
                                  {day.tempMin}°
                                </span>
                                <div className="relative h-[4.5px] w-full rounded-full bg-black/22">
                                  <div
                                    className="absolute bottom-0 top-0 rounded-full"
                                    style={{
                                      left: `${bar.leftPct}%`,
                                      width: `${bar.widthPct}%`,
                                      background: bar.gradient,
                                    }}
                                  />
                                  {bar.dotPct !== null && (
                                    <span
                                      className="absolute top-1/2 h-[8.5px] w-[8.5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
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
                      ) : (
                        <div className="py-6 text-[12px] text-white/62">--</div>
                      )}
                    </section>

                    {/* 右侧指标组合 */}
                    <div className="col-span-12 flex flex-col gap-3 lg:col-span-7">
                      {/* 宽版「风」卡：左列表 + 右罗盘 */}
                      <section className={`${bentoCardClass} min-h-[146px]`}>
                        <div className="flex items-center gap-4">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <div className={`${bentoHeaderClass} mb-2`}>
                              <Wind className="h-3.5 w-3.5 opacity-80" />
                              <span>{t.weatherWind}</span>
                            </div>
                            <div className="divide-y divide-white/[0.11] text-[13px]">
                              <div className="flex items-center justify-between py-1.5">
                                <span className="font-medium text-white/88">
                                  {t.weatherWindForceLabel}
                                </span>
                                <span className="font-medium text-white/70 tabular-nums">
                                  {windScaleText}
                                </span>
                              </div>
                              <div className="flex items-center justify-between py-1.5">
                                <span className="font-medium text-white/88">
                                  {t.weatherWindSpeedLabel}
                                </span>
                                <span className="font-medium text-white/70 tabular-nums">
                                  {windSpeedText}
                                </span>
                              </div>
                              <div className="flex items-center justify-between py-1.5">
                                <span className="font-medium text-white/88">
                                  {t.weatherWindDirectionLabel}
                                </span>
                                <span className="truncate pl-2 font-medium text-white/70 tabular-nums">
                                  {windDirectionDetail}
                                </span>
                              </div>
                            </div>
                          </div>

                          <WindCompassDial
                            scale={snapshot.windScale}
                            speed={snapshot.windSpeed}
                            dirLabel={snapshot.windDir}
                            deg={windDeg}
                            labels={{
                              n: t.weatherCompassN,
                              e: t.weatherCompassE,
                              s: t.weatherCompassS,
                              w: t.weatherCompassW,
                              speedUnit: t.weatherSpeedUnit,
                              scaleUnit: t.weatherWindScaleUnit,
                            }}
                          />
                        </div>
                      </section>

                      {/* 能见度 + 紫外线指数 并排双卡 */}
                      <div className="grid flex-1 grid-cols-2 gap-3">
                        <section className={`${bentoCardClass} min-h-[138px]`}>
                          <div className={bentoHeaderClass}>
                            <Eye className="h-3.5 w-3.5 opacity-80" />
                            <span>{t.weatherVisibility}</span>
                          </div>
                          <div className="my-1 text-[28px] font-normal leading-tight text-white tabular-nums">
                            {snapshot.vis ? (
                              <>
                                {snapshot.vis}{' '}
                                <span className="text-[18px] font-normal text-white/90">
                                  {t.weatherVisibilityUnit}
                                </span>
                              </>
                            ) : (
                              '--'
                            )}
                          </div>
                          <p className="text-[12px] leading-snug text-white/82">
                            {visibilityNote}
                          </p>
                        </section>

                        <section className={`${bentoCardClass} min-h-[138px]`}>
                          <div className={bentoHeaderClass}>
                            <Sun className="h-3.5 w-3.5 opacity-80" />
                            <span>{t.weatherUv}</span>
                          </div>
                          <div className="my-0.5">
                            <div className="text-[28px] font-normal leading-none text-white tabular-nums">
                              {snapshot.uvIndex ?? '--'}
                            </div>
                            {uvInfo && (
                              <div className="mt-1 text-[13.5px] font-semibold text-white/94">
                                {uvInfo.level}
                              </div>
                            )}
                          </div>
                          {uvInfo ? (
                            <div>
                              <div
                                className="relative h-[4.5px] w-full rounded-full"
                                style={{
                                  background:
                                    'linear-gradient(90deg, #5fd35f 0%, #ffd60a 32%, #ff9f0a 58%, #ff453a 80%, #bf5af2 100%)',
                                }}
                              >
                                <span
                                  className="absolute top-1/2 h-[8px] w-[8px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
                                  style={{ left: `${uvInfo.pct}%` }}
                                />
                              </div>
                              <p className="mt-1.5 text-[11.5px] leading-snug text-white/82">
                                {uvInfo.tip}
                              </p>
                            </div>
                          ) : (
                            <p className="text-[12px] text-white/62">--</p>
                          )}
                        </section>
                      </div>

                      {/* 智能单卡日出/日落 + 体感温度 并排双卡 */}
                      <div className="grid flex-1 grid-cols-2 gap-3">
                        <section className={`${bentoCardClass} min-h-[138px]`}>
                          <div className={bentoHeaderClass}>
                            {showSunriseCard ? (
                              <Sunrise className="h-3.5 w-3.5 opacity-80" />
                            ) : (
                              <Sunset className="h-3.5 w-3.5 opacity-80" />
                            )}
                            <span>{showSunriseCard ? t.weatherSunrise : t.weatherSunset}</span>
                          </div>
                          <div className="mt-1 text-[28px] font-normal leading-tight text-white tabular-nums">
                            {showSunriseCard
                              ? snapshot.sunrise || '--:--'
                              : snapshot.sunset || '--:--'}
                          </div>
                          <div className="my-0.5">
                            <SunArcMiniGraphic
                              curveU={sunCycle ? sunCycle.curveU : null}
                              isDaytime={sunCycle ? sunCycle.isDaytime : !theme.isNight}
                            />
                          </div>
                          <div className="truncate text-[11.5px] text-white/80 tabular-nums">
                            {showSunriseCard
                              ? snapshot.sunset
                                ? `${t.weatherSunsetColonPrefix}${snapshot.sunset}`
                                : '\u00A0'
                              : snapshot.daily?.[1]?.sunrise || snapshot.sunrise
                              ? `${t.weatherSunriseColonPrefix}${
                                  snapshot.daily?.[1]?.sunrise || snapshot.sunrise
                                }`
                              : '\u00A0'}
                          </div>
                        </section>

                        <section className={`${bentoCardClass} min-h-[138px]`}>
                          <div className={bentoHeaderClass}>
                            <Thermometer className="h-3.5 w-3.5 opacity-80" />
                            <span>{t.weatherFeelsLike}</span>
                          </div>
                          <div className="my-1 text-[28px] font-normal leading-tight text-white tabular-nums">
                            {snapshot.feelsLike}°
                          </div>
                          <p className="text-[12px] leading-snug text-white/82">{feelsNote}</p>
                        </section>
                      </div>
                    </div>
                  </div>

                  {/* 底排 4 卡（无月相数据时其余 3 卡自动均分整行） */}
                  <div
                    className={`grid grid-cols-2 gap-3 ${
                      hasMoonData ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
                    }`}
                  >
                    {hasMoonData && (
                      <section className={`${bentoCardClass} min-h-[136px]`}>
                        <div className={bentoHeaderClass}>
                          <Moon className="h-3.5 w-3.5 opacity-80" />
                          <span>{snapshot.moonPhase || t.weatherMoonTitleFallback}</span>
                        </div>
                        <div className="mt-2 divide-y divide-white/[0.11] text-[12px]">
                          {snapshot.moonrise && (
                            <div className="flex items-center justify-between py-1.5">
                              <span className="text-white/86">{t.weatherMoonriseLabel}</span>
                              <span className="text-white/70 tabular-nums">
                                {snapshot.moonrise}
                              </span>
                            </div>
                          )}
                          {snapshot.moonset && (
                            <div className="flex items-center justify-between py-1.5">
                              <span className="text-white/86">{t.weatherMoonsetLabel}</span>
                              <span className="text-white/70 tabular-nums">{snapshot.moonset}</span>
                            </div>
                          )}
                          {!snapshot.moonrise && !snapshot.moonset && (
                            <div className="py-2 text-white/78">{snapshot.moonPhase}</div>
                          )}
                        </div>
                      </section>
                    )}

                    {/* 湿度卡（真实露点文案） */}
                    <section className={`${bentoCardClass} min-h-[136px]`}>
                      <div className={bentoHeaderClass}>
                        <Droplets className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherHumidity}</span>
                      </div>
                      <div className="my-1 text-[28px] font-normal leading-tight text-white tabular-nums">
                        {snapshot.humidity}%
                      </div>
                      <p className="text-[11.5px] leading-snug text-white/82">{humidityNote}</p>
                    </section>

                    {/* 降水卡 */}
                    <section className={`${bentoCardClass} min-h-[136px]`}>
                      <div className={bentoHeaderClass}>
                        <CloudRain className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherPrecipTitleShort}</span>
                      </div>
                      <div className="my-1">
                        <div className="text-[26px] font-normal leading-tight text-white tabular-nums">
                          {todayPrecipDisplay}{' '}
                          <span className="text-[16px] font-normal text-white/90">
                            {t.weatherPrecipUnit}
                          </span>
                        </div>
                        <div className="text-[12.5px] font-semibold text-white/90">
                          {t.weatherToday}
                        </div>
                      </div>
                      <p className="text-[11.5px] leading-snug text-white/82">{nextRainNote}</p>
                    </section>

                    {/* 气压表盘卡 */}
                    <section className={`${bentoCardClass} min-h-[136px]`}>
                      <div className={bentoHeaderClass}>
                        <Gauge className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherPressure}</span>
                      </div>
                      {snapshot.pressure ? (
                        <div className="mt-0.5 flex items-center justify-center">
                          <PressureDial
                            pressure={snapshot.pressure}
                            unitLabel={t.weatherPressureHpaUnit}
                            lowLabel={t.weatherPressureLow}
                            highLabel={t.weatherPressureHigh}
                          />
                        </div>
                      ) : (
                        <div className="py-4 text-[12px] text-white/62">--</div>
                      )}
                    </section>
                  </div>

                  {/* 底部城市天气收尾标注 */}
                  <div className="pt-1 text-center text-[11px] font-medium text-white/58 select-none">
                    {heroTitle}
                    {t.weatherCityFooterSuffix}
                  </div>
                </div>
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center">
                  <div className="max-w-[340px] rounded-[20px] bg-white/[0.12] px-6 py-6 ring-1 ring-inset ring-white/[0.16] backdrop-blur-xl">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center">
                      <WeatherIcon
                        kind="partly-cloudy"
                        className={`h-11 w-11 ${isRefreshingActive ? 'animate-pulse' : ''}`}
                      />
                    </div>
                    <div className="text-[14px] font-medium leading-relaxed text-white/95">
                      {isRefreshingActive ? t.weatherLoading : errorMsg || t.weatherLoadFailed}
                    </div>
                    {!isRefreshingActive && (
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {errorMsg === t.weatherMissingConfig ? (
                          <button
                            type="button"
                            onClick={() => {
                              setApiPopoverOpen(true);
                              window.setTimeout(() => apiHostInputRef.current?.focus(), 40);
                            }}
                            className="rounded-full bg-white/24 px-4 py-1.5 text-[12.5px] font-medium text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/32 active:scale-95 cursor-pointer"
                          >
                            {t.weatherConfigureNow}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void fetchTargetWeather(activeTarget, { force: true })}
                            className="rounded-full bg-white/22 px-4 py-1.5 text-[12.5px] font-medium text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/30 active:scale-95 cursor-pointer"
                          >
                            {t.weatherRetry}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};
