import type { SupportedLang } from '../../i18n/types';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudRain,
  Droplets,
  Eye,
  Gauge,
  MoreHorizontal,
  Navigation,
  PanelLeft,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Trash2,
  TrendingUp,
  Wind,
  X,
} from 'lucide-react';
import type { SavedWeatherCity, WeatherSnapshot, WeatherWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { GlassSurface } from '../ui/GlassSurface';
import {
  buildHourlyTimeline,
  computePressureTrend,
  fetchWeatherSnapshot,
  formatCityLocalClock,
  getAppleTempBarStyle,
  getSunCycleState,
  getWeatherIconKind,
  getWeatherTheme,
  isWeatherCacheFresh,
  resolveWindDirectionDeg,
  searchWeatherCities,
  type WeatherCityOption,
} from '../../platform/weather';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  AppleLocationArrow,
  formatDailyLabel,
  formatHourlyLabel,
  WeatherBackdropEffects,
  WeatherIcon,
} from '../widgets/WeatherWidget';
import {
  BentoSunEventIcon,
  HeroHighLowStack,
  PressureDial,
  SunArcMiniGraphic,
  WindCompassDial,
} from './weather/WeatherVisualDials';
import {
  WeatherMetricPopover,
  type WeatherMetricPopoverKind,
} from './weather/WeatherMetricPopover';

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

type SidebarCityContextMenuState = {
  x: number;
  y: number;
  target: ActivePlaceTarget;
  city?: SavedWeatherCity;
  isSaved: boolean;
};

type WeatherCityMenuItem = {
  key: string;
  label?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  onClick?: () => void;
};

interface WeatherModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  pendingTargetNonce?: number;
  onConsumePendingTarget?: () => void;
  data: WeatherWidgetData | null;
  onUpdate: (patch: Partial<WeatherWidgetData>) => void;
  onClose: () => void;
}

function formatModalHourlyLabel(fxTime: string, lang: SupportedLang): string {
  if (lang === 'zh-CN') {
    const match = fxTime.match(/T(\d{2}):/);
    const hour = match ? Number(match[1]) : new Date(fxTime).getHours();
    if (!Number.isFinite(hour)) return '--';
    return `${hour}时`;
  }
  return formatHourlyLabel(fxTime, lang);
}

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

export const WeatherModal: React.FC<WeatherModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  pendingTargetNonce = 0,
  onConsumePendingTarget,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const weatherCities = useAppStore((s) => s.weatherCities);
  const addWeatherCity = useAppStore((s) => s.addWeatherCity);
  const removeWeatherCity = useAppStore((s) => s.removeWeatherCity);
  const updateWeatherCityCache = useAppStore((s) => s.updateWeatherCityCache);
  const reorderWeatherCities = useAppStore((s) => s.reorderWeatherCities);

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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [cityContextMenu, setCityContextMenu] = useState<SidebarCityContextMenuState | null>(null);
  const [activePopover, setActivePopover] = useState<{
    kind: WeatherMetricPopoverKind;
    anchorRect: DOMRect;
  } | null>(null);
  const [hostDraft, setHostDraft] = useState('');
  const [keyDraft, setKeyDraft] = useState('');
  const [stageScrolled, setStageScrolled] = useState(false);
  const [clockTick, setClockTick] = useState(0);

  const apiPopoverRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const hourlyScrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const apiHostInputRef = useRef<HTMLInputElement | null>(null);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const savedStageScrollTopRef = useRef<number | null>(null);
  const climateAttemptedKeysRef = useRef<Set<string>>(new Set());
  const lastAttemptByKeyRef = useRef<Map<string, number>>(new Map());
  const searchSeqRef = useRef(0);
  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);

  const isVisible = open && Boolean(data);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getWeatherModalRadius,
    enabled: isVisible && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open: isVisible,
    onClose,
    fullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateBackdropOpacity: false,
  });

  const {
    isDormantMinimized,
    hiddenForGenieRef,
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
  } = useGenieWindowBinding({
    open: isVisible,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onBeforeMinimize: () => {
      if (stageScrollRef.current) {
        savedStageScrollTopRef.current = stageScrollRef.current.scrollTop;
      }
      searchSeqRef.current += 1;
      setApiPopoverOpen(false);
      setMoreMenuOpen(false);
      setCityContextMenu(null);
      setActivePopover(null);
      setCityQuery('');
      setCityResults([]);
      setSearchError(null);
      setSearching(false);
    },
    onClose,
  });

  useEffect(() => {
    if (!isVisible || !data) {
      wasMinimizedRef.current = Boolean(minimizedRef.current);
      prevOpenRef.current = false;
      return;
    }
    registerModal();
    if (!prevOpenRef.current) {
      prevOpenRef.current = true;
      const isRestoring =
        wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
      if (!isRestoring) {
        savedStageScrollTopRef.current = null;
        setFullscreen(false);
        setSidebarOpen(typeof window !== 'undefined' ? window.innerWidth >= 700 : true);
        setCityQuery('');
        setCityResults([]);
        setSearchError(null);
        setErrorMsg(null);
        setApiPopoverOpen(false);
        setMoreMenuOpen(false);
        setCityContextMenu(null);
        setActivePopover(null);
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
      }
    }

    return () => {
      unregisterModal();
    };
  }, [isVisible, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useLayoutEffect(() => {
    if (!isVisible || !data || !pendingTargetNonce) return;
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
    setStageScrolled(false);
    savedStageScrollTopRef.current = 0;
    if (stageScrollRef.current) {
      stageScrollRef.current.scrollTop = 0;
    }
    onConsumePendingTarget?.();
  }, [isVisible, data, pendingTargetNonce, onConsumePendingTarget]);

  useLayoutEffect(() => {
    if (!isVisible || !stageScrollRef.current || savedStageScrollTopRef.current === null) return;
    stageScrollRef.current.scrollTop = savedStageScrollTopRef.current;
    savedStageScrollTopRef.current = null;
  }, [isVisible]);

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
    if (!isVisible) return;
    const id = window.setInterval(() => setClockTick((v) => v + 1), 60_000);
    return () => window.clearInterval(id);
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (hiddenForGenieRef.current) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }
      if (e.key !== 'Escape') return;
      if (cityContextMenu) {
        setCityContextMenu(null);
      } else if (activePopover) {
        setActivePopover(null);
      } else if (apiPopoverOpen) {
        setApiPopoverOpen(false);
      } else if (moreMenuOpen) {
        setMoreMenuOpen(false);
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
  }, [
    isVisible,
    cityContextMenu,
    activePopover,
    apiPopoverOpen,
    moreMenuOpen,
    cityQuery,
    cityResults.length,
    requestClose,
    hiddenForGenieRef,
  ]);

  useEffect(() => {
    if (!apiPopoverOpen && !moreMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (apiPopoverOpen && apiPopoverRef.current && !apiPopoverRef.current.contains(e.target as Node)) {
        setApiPopoverOpen(false);
      }
      if (moreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [apiPopoverOpen, moreMenuOpen]);

  useEffect(() => {
    setActivePopover(null);
  }, [activeTarget]);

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

  const activeTargetKey = getTargetKey(activeTarget);
  const activeTargetRef = useRef(activeTarget);
  activeTargetRef.current = activeTarget;
  const dataRef = useRef(data);
  dataRef.current = data;
  const weatherCitiesRef = useRef(weatherCities);
  weatherCitiesRef.current = weatherCities;
  const isTargetBoundToWidgetRef = useRef(isTargetBoundToWidget);
  isTargetBoundToWidgetRef.current = isTargetBoundToWidget;
  const resolveSnapshotForTargetRef = useRef(resolveSnapshotForTarget);
  resolveSnapshotForTargetRef.current = resolveSnapshotForTarget;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const updateWeatherCityCacheRef = useRef(updateWeatherCityCache);
  updateWeatherCityCacheRef.current = updateWeatherCityCache;

  const fetchTargetWeather = useCallback(
    async (
      target: ActivePlaceTarget,
      options?: {
        force?: boolean;
        silent?: boolean;
        overrideCreds?: { apiHost?: string; apiKey?: string };
      }
    ): Promise<WeatherSnapshot | null> => {
      const curData = dataRef.current;
      if (!curData) return null;
      const existing = resolveSnapshotForTargetRef.current(target);
      if (!options?.force && isWeatherCacheFresh(existing)) {
        return existing;
      }

      const key = getTargetKey(target);
      const nowMs = Date.now();
      if (!options?.force && !options?.overrideCreds) {
        const lastAttempt = lastAttemptByKeyRef.current.get(key) ?? 0;
        if (nowMs - lastAttempt < 60_000) {
          return existing;
        }
      }
      lastAttemptByKeyRef.current.set(key, nowMs);

      if (!options?.silent) {
        setRefreshingKey(key);
        setErrorMsg(null);
      }

      const apiHost =
        options?.overrideCreds && 'apiHost' in options.overrideCreds
          ? options.overrideCreds.apiHost
          : curData.apiHost;
      const apiKey =
        options?.overrideCreds && 'apiKey' in options.overrideCreds
          ? options.overrideCreds.apiKey
          : curData.apiKey;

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
          existingClimate: existing?.climateAverages,
        });

        if (target.kind === 'auto') {
          setAutoSnapshotCache(fresh);
        } else {
          setEphemeralSnapshots((prev) => ({ ...prev, [target.locationId]: fresh }));
          updateWeatherCityCacheRef.current(target.locationId, fresh, fresh.coord ?? target.coord);
        }

        if (isTargetBoundToWidgetRef.current(target)) {
          onUpdateRef.current({
            ...(options?.overrideCreds ? options.overrideCreds : {}),
            cached: fresh,
          });
        } else if (options?.overrideCreds) {
          onUpdateRef.current(options.overrideCreds);
        }

        return fresh;
      } catch (err) {
        if (!options?.silent) {
          const msg = err instanceof Error ? err.message : String(err);
          setErrorMsg(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
          if (options?.overrideCreds) {
            onUpdateRef.current(options.overrideCreds);
          }
        }
        return null;
      } finally {
        if (!options?.silent) {
          setRefreshingKey((cur) => (cur === key ? null : cur));
        }
      }
    },
    [t.weatherLoadFailed, t.weatherMissingConfig]
  );

  useEffect(() => {
    if (!open || !dataRef.current) return;
    void fetchTargetWeather(activeTargetRef.current, { force: false, silent: false });
  }, [open, activeTargetKey, fetchTargetWeather]);

  useEffect(() => {
    if (!open || !dataRef.current) return;
    const target = activeTargetRef.current;
    const existing = resolveSnapshotForTargetRef.current(target);
    const key = getTargetKey(target);
    if (existing && !existing.climateAverages && existing.coord && !climateAttemptedKeysRef.current.has(key)) {
      climateAttemptedKeysRef.current.add(key);
      void fetchTargetWeather(target, { force: true, silent: true });
    }
  }, [open, activeTargetKey, fetchTargetWeather]);

  useEffect(() => {
    if (!open || !dataRef.current) return;
    void fetchTargetWeather({ kind: 'auto' }, { force: false, silent: true });
    for (const city of weatherCitiesRef.current) {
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
  }, [open, weatherCities.length, fetchTargetWeather]);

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

  if ((!open && !minimized) || !data) return null;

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

  const handleApplyTargetToWidget = (target: ActivePlaceTarget) => {
    const targetSnap = resolveSnapshotForTarget(target);
    if (target.kind === 'auto') {
      onUpdate({
        locationMode: 'auto',
        customLocationId: undefined,
        customLocationName: undefined,
        ...(targetSnap ? { cached: targetSnap } : {}),
      });
      if (!targetSnap) {
        void fetchTargetWeather({ kind: 'auto' }, { force: true });
      }
      return;
    }

    const alreadySaved = weatherCities.some((c) => c.locationId === target.locationId);
    if (!alreadySaved) {
      addWeatherCity({
        locationId: target.locationId,
        name: target.name,
        adm1: target.adm1,
        adm2: target.adm2,
        coord: targetSnap?.coord ?? target.coord,
        cached: targetSnap,
      });
    }

    onUpdate({
      locationMode: 'custom',
      customLocationId: target.locationId,
      customLocationName: target.name,
      ...(targetSnap ? { cached: targetSnap } : {}),
    });
  };

  const handleApplyToWidget = () => {
    handleApplyTargetToWidget(activeTarget);
  };

  const removeSavedCityItem = (item: SavedWeatherCity) => {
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

  const handleRemoveSavedCity = (e: React.MouseEvent, item: SavedWeatherCity) => {
    e.stopPropagation();
    removeSavedCityItem(item);
  };

  const handleRefreshAllCities = () => {
    void fetchTargetWeather(
      { kind: 'auto' },
      { force: true, silent: activeKey !== 'auto' }
    );
    for (const { city } of sidebarCities) {
      const target: ActivePlaceTarget = {
        kind: 'city',
        locationId: city.locationId,
        name: city.name,
        adm1: city.adm1,
        adm2: city.adm2,
        coord: city.coord,
      };
      void fetchTargetWeather(target, {
        force: true,
        silent: activeKey !== getTargetKey(target),
      });
    }
  };

  const handleOpenCityContextMenu = (
    e: React.MouseEvent,
    target: ActivePlaceTarget,
    city?: SavedWeatherCity,
    isSaved = false
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setApiPopoverOpen(false);
    setMoreMenuOpen(false);
    setActivePopover(null);
    setCityContextMenu({
      x: e.clientX,
      y: e.clientY,
      target,
      city,
      isSaved,
    });
  };

  const cityContextMenuEntries: WeatherCityMenuItem[] = cityContextMenu
    ? (() => {
        const { target, city, isSaved } = cityContextMenu;
        const bound = isTargetBoundToWidget(target);
        const targetKey = getTargetKey(target);
        const isRefreshingTarget = refreshingKey === targetKey;
        const entries: WeatherCityMenuItem[] = [
          {
            key: 'bind-widget',
            label: bound ? t.weatherWidgetBound : t.weatherApplyToWidget,
            icon: bound ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-[#64d2ff]" />
            ) : (
              <Navigation className="h-3.5 w-3.5 shrink-0 opacity-85" />
            ),
            disabled: bound,
            onClick: () => handleApplyTargetToWidget(target),
          },
          {
            key: 'refresh-one',
            label: t.weatherRefresh,
            icon: (
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 opacity-85 ${
                  isRefreshingTarget ? 'animate-spin' : ''
                }`}
              />
            ),
            disabled: isRefreshingTarget,
            onClick: () => {
              void fetchTargetWeather(target, { force: true });
            },
          },
          {
            key: 'refresh-all',
            label: t.weatherRefreshAll,
            icon: <RotateCw className="h-3.5 w-3.5 shrink-0 opacity-85" />,
            onClick: handleRefreshAllCities,
          },
        ];

        if (target.kind === 'city' && !isSaved) {
          entries.push({
            key: 'add-city',
            label: t.weatherAddCity,
            icon: <Plus className="h-3.5 w-3.5 shrink-0 opacity-85" />,
            onClick: () => {
              const targetSnap = resolveSnapshotForTarget(target);
              addWeatherCity({
                locationId: target.locationId,
                name: target.name,
                adm1: target.adm1,
                adm2: target.adm2,
                coord: targetSnap?.coord ?? target.coord,
                cached: targetSnap,
              });
            },
          });
        }

        if (city && isSaved) {
          const savedIdx = weatherCities.findIndex((c) => c.id === city.id);
          const prevCity = savedIdx > 0 ? weatherCities[savedIdx - 1] : null;
          const nextCity =
            savedIdx >= 0 && savedIdx < weatherCities.length - 1
              ? weatherCities[savedIdx + 1]
              : null;
          entries.push(
            { key: 'sep-move', separator: true },
            {
              key: 'move-up',
              label: t.weatherMoveUp,
              icon: <ArrowUp className="h-3.5 w-3.5 shrink-0 opacity-85" />,
              disabled: !prevCity,
              onClick: () => {
                if (prevCity) reorderWeatherCities(city.id, prevCity.id);
              },
            },
            {
              key: 'move-down',
              label: t.weatherMoveDown,
              icon: <ArrowDown className="h-3.5 w-3.5 shrink-0 opacity-85" />,
              disabled: !nextCity,
              onClick: () => {
                if (nextCity) reorderWeatherCities(city.id, nextCity.id);
              },
            },
            { key: 'sep-remove', separator: true },
            {
              key: 'remove',
              label: t.weatherRemoveCity,
              icon: <Trash2 className="h-3.5 w-3.5 shrink-0" />,
              danger: true,
              onClick: () => removeSavedCityItem(city),
            }
          );
        }

        return entries;
      })()
    : [];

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

  const windSpeedNum = snapshot?.windSpeed ? Number(snapshot.windSpeed) : NaN;
  const feelsNote =
    Number.isFinite(feelsNum) && Number.isFinite(currentTempNum)
      ? feelsNum > currentTempNum + 1
        ? t.weatherFeelsWarmer
        : feelsNum < currentTempNum - 1
        ? Number.isFinite(windSpeedNum) && windSpeedNum >= 12
          ? t.weatherFeelsCooler
          : t.weatherFeelsSlightlyCooler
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
  const isPastTodaySunset = useMemo(() => {
    if (!snapshot?.sunset) return false;
    const m = snapshot.sunset.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return false;
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
  }, [snapshot?.sunset, clockTick, open]);
  const displaySunriseTime =
    (isPastTodaySunset ? snapshot?.daily?.[1]?.sunrise : snapshot?.sunrise) ||
    snapshot?.sunrise ||
    '--:--';
  const displaySunsetAfterSunrise =
    (isPastTodaySunset ? snapshot?.daily?.[1]?.sunset : snapshot?.sunset) || snapshot?.sunset;
  const alerts = snapshot?.alerts ?? [];
  const hasAlerts = alerts.length > 0;
  const pressureTrend = computePressureTrend(snapshot?.hourly);
  const nowClockMs = useMemo(() => Date.now(), [clockTick, open]);

  const climateAvg = snapshot?.climateAverages;
  const hasClimateAvg = Boolean(climateAvg);
  const avgHighDiff =
    climateAvg && Number.isFinite(Number(snapshot?.tempMax))
      ? Math.round(Number(snapshot?.tempMax) - climateAvg.todayAvgHigh)
      : null;
  const avgDiffLabel =
    avgHighDiff === null
      ? ''
      : avgHighDiff > 0
      ? t.weatherAvgAboveHigh
      : avgHighDiff < 0
      ? t.weatherAvgBelowHigh
      : t.weatherAvgEqualHigh;
  const bottomCardCount = (hasAqi ? 1 : 0) + 3 + (hasClimateAvg ? 1 : 0);

  const openMetricPopover = (kind: WeatherMetricPopoverKind, el: HTMLElement | null) => {
    if (!el || !snapshot) return;
    const rect = el.getBoundingClientRect();
    const isToggleOff = activePopover?.kind === kind;
    setActivePopover(isToggleOff ? null : { kind, anchorRect: rect });
    if (
      !isToggleOff &&
      (kind === 'wind' || kind === 'humidity' || kind === 'pressure' || kind === 'precip') &&
      (!snapshot.hourly ||
        snapshot.hourly.length === 0 ||
        (snapshot.hourly[0].windSpeed === undefined &&
          snapshot.hourly[0].humidity === undefined &&
          snapshot.hourly[0].pressure === undefined))
    ) {
      void fetchTargetWeather(activeTarget, { force: true });
    }
    if (!isToggleOff && kind === 'aqi' && snapshot.aqi && !snapshot.aqiPollutants) {
      void fetchTargetWeather(activeTarget, { force: true });
    }
  };

  const scrollHourly = (delta: number) => {
    hourlyScrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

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

  const windowSurfaceBg = snapshot
    ? theme.gradient
    : 'linear-gradient(180deg, #1b7ff7 0%, #2492ff 56%, #45b6ff 100%)';

  const bentoCardClass =
    'relative flex flex-col rounded-[15px] bg-[#0c1422]/28 px-3.5 py-3 ring-1 ring-inset ring-white/[0.11] backdrop-blur-md';
  const bentoInteractiveClass =
    'cursor-pointer transition-colors hover:bg-[#0c1422]/38 hover:ring-white/[0.20]';
  const bentoHeaderClass =
    'flex items-center gap-1.5 text-[11px] font-medium leading-none text-white/60 select-none';
  const stageGlassBtnClass =
    'inline-flex items-center justify-center rounded-full bg-white/[0.12] text-white/90 ring-1 ring-inset ring-white/[0.14] backdrop-blur-md transition hover:bg-white/[0.22] active:scale-[0.96] cursor-pointer';

  const sidebarWidthExpanded = fullscreen ? 'w-[258px]' : 'w-[238px]';
  const sidebarInnerWidth = fullscreen ? 'w-[258px]' : 'w-[238px]';

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#10141d]/38 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        data-theme="dark"
        className={`flex will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_28px_68px_rgba(0,0,0,0.44)]`
        }`}
      >
        <div
          ref={surfaceRef}
          style={{ background: windowSurfaceBg, fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden text-white ring-1 ring-inset ring-white/[0.16] ${
            fullscreen ? 'rounded-none' : 'rounded-[3vmin]'
          }`}
        >
          {snapshot && (
            <WeatherBackdropEffects
              glowColor={theme.glowColor}
              isNight={theme.isNight}
              kind={theme.kind}
            />
          )}

          <MacWindowCornerControls
            positionClass="left-4 top-[19px]"
            zIndexClass="z-40"
            variant="dark"
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            fullscreen={fullscreen}
          />

          <CollapsibleSidebar
            open={sidebarOpen}
            widthClass={sidebarWidthExpanded}
            innerWidthClass={sidebarInnerWidth}
            className={`relative z-20 ${
              sidebarOpen
                ? theme.isNight
                  ? 'border-white/[0.12]'
                  : 'border-white/[0.20]'
                : 'border-transparent'
            }`}
            innerClassName={`relative ${
              theme.isNight
                ? 'bg-[#0a1426]/20 backdrop-brightness-[0.98] shadow-[inset_-1px_0_0_rgba(255,255,255,0.14),inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'bg-white/[0.10] backdrop-brightness-[1.06] shadow-[inset_-1px_0_0_rgba(255,255,255,0.26),inset_0_1px_0_rgba(255,255,255,0.22)]'
            } backdrop-blur-2xl backdrop-saturate-[180%] select-none`}
          >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.045] mix-blend-overlay"
                style={{
                  backgroundImage:
                    "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 160 160' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")",
                }}
              />
              <header className="relative z-10 flex h-[50px] shrink-0 items-center justify-end px-3">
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
              <div className="relative z-10 px-3 pb-2.5">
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
              <div
                onScroll={() => {
                  if (cityContextMenu) setCityContextMenu(null);
                }}
                className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3 pt-1 pb-3 space-y-2"
              >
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
                    {/* 我的位置卡片（对齐真机排版：左列 名称/时刻/状况，右列 气温/最高最低） */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveTarget({ kind: 'auto' })}
                      onContextMenu={(e) =>
                        handleOpenCityContextMenu(e, { kind: 'auto' })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveTarget({ kind: 'auto' });
                        }
                      }}
                      style={{
                        background: autoSnap
                          ? autoTheme.gradient
                          : 'linear-gradient(180deg, #1b7ff7 0%, #3aa8ff 100%)',
                      }}
                      className={`group relative flex min-h-[80px] w-full flex-col justify-between overflow-hidden rounded-[13px] px-3 py-2 text-left transition cursor-pointer ${
                        activeTarget.kind === 'auto'
                          ? 'opacity-100 shadow-[0_6px_18px_rgba(0,0,0,0.24)]'
                          : 'opacity-86 hover:opacity-100'
                      }`}
                    >
                      <div
                        className={`pointer-events-none absolute inset-0 ${
                          autoTheme.isNight ? 'bg-black/[0.10]' : 'bg-black/[0.04]'
                        }`}
                      />
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 z-20 rounded-[13px] transition-opacity ${
                          activeTarget.kind === 'auto'
                            ? 'ring-2 ring-inset ring-white/82'
                            : 'ring-1 ring-inset ring-white/[0.14]'
                        }`}
                      />
                      <div className="relative z-10 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[13.5px] font-semibold leading-tight text-white">
                            <span className="truncate">
                              {autoSnap?.location || t.weatherMyLocation}
                            </span>
                            {!autoSnap?.isFallbackLocation && (
                              <AppleLocationArrow className="h-2.5 w-2.5 shrink-0 opacity-90" />
                            )}
                          </div>
                          <div className="mt-0.5 text-[10.5px] font-medium text-white/70 tabular-nums">
                            {formatCityLocalClock(autoSnap?.utcOffset, nowClockMs)}
                          </div>
                        </div>
                        <span className="shrink-0 text-[29px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">
                          {autoSnap ? `${autoSnap.temp}°` : '--'}
                        </span>
                      </div>

                      <div className="relative z-10 mt-2 flex items-center justify-between gap-2 text-[10.5px] font-medium text-white/84">
                        <span className="flex min-w-0 items-center gap-1 truncate">
                          {autoSnap?.alerts?.[0] && (
                            <AlertTriangle className="h-3 w-3 shrink-0 text-[#ffd60a]" />
                          )}
                          <span className="truncate">
                            {autoSnap?.alerts?.[0]?.typeName || autoSnap?.text || ''}
                          </span>
                        </span>
                        {autoSnap && (
                          <span className="shrink-0 tabular-nums text-white/80">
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
                          onContextMenu={(e) =>
                            handleOpenCityContextMenu(
                              e,
                              {
                                kind: 'city',
                                locationId: city.locationId,
                                name: city.name,
                                adm1: city.adm1,
                                adm2: city.adm2,
                                coord: city.coord,
                              },
                              city,
                              isSaved
                            )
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
                              : 'rgba(255,255,255,0.10)',
                          }}
                          className={`group relative flex min-h-[78px] w-full flex-col justify-between overflow-hidden rounded-[13px] px-3 py-2 text-left transition cursor-pointer ${
                            isSelected
                              ? 'opacity-100 shadow-[0_6px_18px_rgba(0,0,0,0.24)]'
                              : 'opacity-86 hover:opacity-100'
                          }`}
                        >
                          <div
                            className={`pointer-events-none absolute inset-0 ${
                              cityTheme.isNight ? 'bg-black/[0.10]' : 'bg-black/[0.04]'
                            }`}
                          />
                          <div
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 z-20 rounded-[13px] transition-opacity ${
                              isSelected
                                ? 'ring-2 ring-inset ring-white/82'
                                : 'ring-1 ring-inset ring-white/[0.14]'
                            }`}
                          />
                          <div className="relative z-10 flex items-start justify-between gap-2">
                            <div className="min-w-0 pr-1">
                              <div className="truncate text-[13.5px] font-semibold leading-tight text-white">
                                {city.name}
                              </div>
                              <div className="mt-0.5 text-[10.5px] font-medium text-white/70 tabular-nums">
                                {formatCityLocalClock(citySnap?.utcOffset, nowClockMs)}
                              </div>
                            </div>
                            <span className="shrink-0 text-[29px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">
                              {citySnap ? `${citySnap.temp}°` : '--'}
                            </span>
                          </div>

                          <div className="relative z-10 mt-2 flex items-center justify-between gap-2 text-[10.5px] font-medium text-white/84">
                            <span className="flex min-w-0 items-center gap-1 truncate">
                              {citySnap?.alerts?.[0] && (
                                <AlertTriangle className="h-3 w-3 shrink-0 text-[#ffd60a]" />
                              )}
                              <span className="truncate">
                                {citySnap?.alerts?.[0]?.typeName || citySnap?.text || ''}
                              </span>
                            </span>
                            {citySnap && (
                              <span className="shrink-0 tabular-nums text-white/80">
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
                              className="absolute right-1.5 top-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full bg-black/48 text-white/85 opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:bg-black/68 hover:text-white cursor-pointer"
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
          </CollapsibleSidebar>

          {/* 右侧全铺满天空主舞台 */}
          <main className="relative z-10 flex min-w-0 flex-1 flex-col">
            {/* 顶部极简工具栏（对齐真机：左侧仅保留收起态侧边栏按钮，中部吸顶折叠 Hero，右侧仅留 1 枚毛玻璃更多菜单） */}
            <header
              className={`relative z-30 flex h-[50px] shrink-0 items-center justify-between gap-2 px-4 transition-colors select-none ${
                stageScrolled
                  ? 'bg-[#0b121e]/42 backdrop-blur-xl border-b border-white/[0.10]'
                  : ''
              }`}
            >
              <div className="flex min-w-[40px] items-center gap-2">
                <div
                  className={`flex items-center overflow-hidden transition-[width,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    sidebarOpen
                      ? 'w-0 opacity-0 pointer-events-none'
                      : 'w-[96px] pl-[62px] opacity-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-label={t.weatherToggleSidebar}
                    title={t.weatherToggleSidebar}
                    className={`h-7 w-7 shrink-0 ${stageGlassBtnClass}`}
                  >
                    <PanelLeft className="h-3.5 w-3.5" />
                  </button>
                </div>

                {activeTarget.kind === 'city' && !isSavedCity && (
                  <button
                    type="button"
                    onClick={handleAddActiveCity}
                    className={`h-7 gap-1 px-2.5 text-[12px] font-medium ${stageGlassBtnClass}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.weatherAddCity}</span>
                  </button>
                )}
              </div>

              {/* 滚动折叠吸顶 Hero */}
              {snapshot && (
                <div
                  aria-hidden={!stageScrolled}
                  className={`pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap transition-all duration-200 ${
                    stageScrolled
                      ? '-translate-y-1/2 opacity-100'
                      : '-translate-y-[32%] opacity-0'
                  }`}
                >
                  <span className="text-[14.5px] font-semibold text-white">{heroTitle}</span>
                  <span className="text-[13.5px] font-normal text-white/88 tabular-nums">
                    {snapshot.temp}° · {snapshot.text}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen((v) => !v);
                      setApiPopoverOpen(false);
                    }}
                    aria-label={t.weatherMoreActions}
                    title={t.weatherMoreActions}
                    className={`h-7 w-7 ${stageGlassBtnClass} ${
                      moreMenuOpen ? 'bg-white/[0.24]' : ''
                    }`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {moreMenuOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[196px] rounded-[14px] bg-[#161e2b]/88 p-1.5 text-[12.5px] text-white ring-1 ring-inset ring-white/[0.15] backdrop-blur-2xl shadow-[0_18px_44px_rgba(0,0,0,0.48)]">
                      {isBoundToWidget ? (
                        <div className="flex items-center gap-2 rounded-[9px] px-2.5 py-2 text-white/56">
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t.weatherWidgetBound}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            handleApplyToWidget();
                            setMoreMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-white/90 transition hover:bg-white/[0.12] cursor-pointer"
                        >
                          <Navigation className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t.weatherApplyToWidget}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          if (!sidebarOpen) setSidebarOpen(true);
                          window.setTimeout(() => searchInputRef.current?.focus(), 200);
                        }}
                        className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-white/90 transition hover:bg-white/[0.12] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{t.weatherSetCity}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRefreshingActive}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          void fetchTargetWeather(activeTarget, { force: true });
                        }}
                        className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-white/90 transition hover:bg-white/[0.12] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 shrink-0 ${isRefreshingActive ? 'animate-spin' : ''}`}
                        />
                        <span className="truncate">{t.weatherRefresh}</span>
                      </button>

                      <div className="my-1 border-t border-white/[0.10]" />

                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setApiPopoverOpen(true);
                          window.setTimeout(() => apiHostInputRef.current?.focus(), 40);
                        }}
                        className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-white/90 transition hover:bg-white/[0.12] cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{t.weatherOpenApiSettings}</span>
                      </button>
                    </div>
                  )}
                </div>

                {apiPopoverOpen && (
                  <div
                    ref={apiPopoverRef}
                    className="absolute right-4 top-[46px] z-50 w-[288px] rounded-[16px] bg-[#161e2b]/90 p-3.5 text-white ring-1 ring-inset ring-white/[0.16] backdrop-blur-2xl shadow-[0_20px_48px_rgba(0,0,0,0.48)]"
                  >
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
                          className="rounded-[8px] bg-[#0a84ff] px-3.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#0a84ff] active:scale-[0.97] cursor-pointer"
                        >
                          {t.save}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </header>

            {/* 可滚动天气主内容区 */}
            <div
              ref={stageScrollRef}
              onScroll={(e) => {
                setStageScrolled(e.currentTarget.scrollTop > 88);
                if (activePopover) setActivePopover(null);
              }}
              className="flex-1 min-h-0 overflow-y-auto px-5 pb-6 pt-1 sm:px-7"
            >
              {snapshot ? (
                <div className="mx-auto max-w-[780px] space-y-2.5">
                  {/* 居中 Hero 概览（对齐真实 macOS 中文顺序：城市 -> 气温 -> 竖排最高/最低 -> 天气状况） */}
                  <section className="flex flex-col items-center pb-2.5 pt-0.5 text-center select-none">
                    {activeTarget.kind === 'auto' && showAutoBadge && (
                      <div className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-white/74">
                        <AppleLocationArrow className="h-2.5 w-2.5" />
                        <span>{t.weatherMyLocation}</span>
                      </div>
                    )}
                    <h1 className="text-[28px] font-medium leading-tight tracking-[-0.015em] text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.18)]">
                      {heroTitle}
                    </h1>
                    <div className="mt-0.5 pl-[0.14em] text-[70px] font-light leading-[0.92] tracking-[-0.035em] text-white tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.16)]">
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

                  {/* 顶排：真实极端天气预警卡（有预警时显示） + 每小时天气预报（无预警时通栏） */}
                  <div className="grid grid-cols-12 gap-2.5">
                    {hasAlerts && (
                      <section
                        role="button"
                        tabIndex={0}
                        onClick={(e) => openMetricPopover('alert', e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openMetricPopover('alert', e.currentTarget);
                          }
                        }}
                        className={`${bentoCardClass} ${bentoInteractiveClass} col-span-12 lg:col-span-4 min-h-[112px]`}
                      >
                        <div>
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-white" />
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold leading-tight text-white">
                                {t.weatherExtremeAlert}
                              </div>
                              <div className="mt-0.5 truncate text-[10.5px] text-white/62">
                                {alerts[0].sender || t.weatherAlertPublisherFallback}
                              </div>
                            </div>
                          </div>
                          <p className="mt-2 line-clamp-2 text-[11.5px] leading-snug text-white/88">
                            {t.weatherAlertActive}：{alerts[0].typeName || alerts[0].title}。
                          </p>
                        </div>
                        <div className="mt-auto pt-1.5 text-[10.5px] text-white/56 tabular-nums">
                          {alerts.length}
                          {t.weatherAlertCountSuffix}
                        </div>
                      </section>
                    )}

                    <section
                      role="button"
                      tabIndex={0}
                      onClick={(e) => openMetricPopover('conditions', e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openMetricPopover('conditions', e.currentTarget);
                        }
                      }}
                      className={`group/hourly ${bentoCardClass} ${bentoInteractiveClass} col-span-12 min-h-[112px] ${
                        hasAlerts ? 'lg:col-span-8' : 'lg:col-span-12'
                      }`}
                    >
                      <div className={bentoHeaderClass}>
                        <Clock className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherHourlyForecastTitle}</span>
                      </div>

                      {hourlyTimeline.length > 0 ? (
                        <div className="relative mt-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              scrollHourly(-220);
                            }}
                            aria-label={t.weatherScrollLeft}
                            className="absolute -left-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#0e1522]/78 text-white/90 opacity-0 ring-1 ring-inset ring-white/[0.16] backdrop-blur-md transition group-hover/hourly:opacity-100 hover:bg-[#0e1522]/94 cursor-pointer"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>

                          <div
                            ref={hourlyScrollRef}
                            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                            className="flex items-center gap-3 overflow-x-auto pb-0.5 pr-2 scroll-smooth [&::-webkit-scrollbar]:hidden"
                          >
                            {hourlyTimeline.map((entry, idx) => {
                              if (entry.kind === 'sun') {
                                return (
                                  <div
                                    key={`sun-${entry.event}-${entry.timeLabel}-${idx}`}
                                    className="flex min-w-[38px] shrink-0 flex-col items-center gap-2"
                                  >
                                    <span className="whitespace-nowrap text-[11.5px] font-semibold text-white/88 tabular-nums">
                                      {entry.timeLabel}
                                    </span>
                                    <div className="flex h-6 items-center justify-center">
                                      <BentoSunEventIcon event={entry.event} className="h-5 w-5" />
                                    </div>
                                    <span className="whitespace-nowrap text-[12px] font-semibold text-white/95">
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
                                  className="flex min-w-[34px] shrink-0 flex-col items-center gap-2"
                                >
                                  <span className="whitespace-nowrap text-[11.5px] font-medium text-white/82 tabular-nums">
                                    {isNow ? t.weatherNow : formatModalHourlyLabel(hour.fxTime, lang)}
                                  </span>
                                  <div className="flex h-6 flex-col items-center justify-center">
                                    <WeatherIcon kind={hourKind} className="h-5 w-5" />
                                    {popVal >= 30 && (
                                      <span className="-mt-0.5 text-[9.5px] font-semibold leading-none text-[#78CFFF] tabular-nums">
                                        {popVal}%
                                      </span>
                                    )}
                                  </div>
                                  <span className="pl-[0.14em] text-[14px] font-semibold text-white tabular-nums">
                                    {hourTemp}°
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              scrollHourly(220);
                            }}
                            aria-label={t.weatherScrollRight}
                            className="absolute -right-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#0e1522]/78 text-white/90 opacity-0 ring-1 ring-inset ring-white/[0.16] backdrop-blur-md transition group-hover/hourly:opacity-100 hover:bg-[#0e1522]/94 cursor-pointer"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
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

                  {/* 中排主网格：左列 N日预报纵长卡 | 右列 风宽卡 + 能见度/紫外线 + 日出/体感（左右严格等高齐平） */}
                  <div className="grid grid-cols-12 items-stretch gap-2.5">
                    {/* 左侧 N日天气预报 */}
                    <section
                      role="button"
                      tabIndex={0}
                      onClick={(e) => openMetricPopover('conditions', e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openMetricPopover('conditions', e.currentTarget);
                        }
                      }}
                      className={`${bentoCardClass} ${bentoInteractiveClass} col-span-12 h-full lg:col-span-5`}
                    >
                      <div className={bentoHeaderClass}>
                        <Calendar className="h-3.5 w-3.5 opacity-80" />
                        <span>
                          {dailyList.length > 0
                            ? `${dailyList.length}${t.weatherDailyForecastSuffix}`
                            : t.weatherDailyTitle}
                        </span>
                      </div>

                      {dailyList.length > 0 ? (
                        <div className="mt-2 flex flex-1 flex-col justify-between divide-y divide-white/[0.09]">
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
                                className="grid flex-1 grid-cols-[44px_30px_30px_1fr_30px] items-center gap-2 py-2 text-[13.5px]"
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
                                <div className="relative h-[4.5px] w-full rounded-full bg-black/24">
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
                    <div className="col-span-12 flex flex-col gap-2.5 lg:col-span-7">
                      {/* 宽版「风」卡：左列表 + 右罗盘（点击弹出风力曲线 Popover） */}
                      <section
                        role="button"
                        tabIndex={0}
                        onClick={(e) => openMetricPopover('wind', e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openMetricPopover('wind', e.currentTarget);
                          }
                        }}
                        className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[126px] justify-center`}
                      >
                        <div className="flex items-center gap-4">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <div className={`${bentoHeaderClass} mb-2`}>
                              <Wind className="h-3.5 w-3.5 opacity-80" />
                              <span>{t.weatherCardWind}</span>
                            </div>
                            <div className="divide-y divide-white/[0.10] text-[13px]">
                              <div className="flex items-center justify-between py-1.5">
                                <span className="font-medium text-white/90">
                                  {t.weatherWindForceLabel}
                                </span>
                                <span className="font-medium text-white/76 tabular-nums">
                                  {windScaleText}
                                </span>
                              </div>
                              <div className="flex items-center justify-between py-1.5">
                                <span className="font-medium text-white/90">
                                  {t.weatherWindSpeedLabel}
                                </span>
                                <span className="font-medium text-white/76 tabular-nums">
                                  {windSpeedText}
                                </span>
                              </div>
                              <div className="flex items-center justify-between py-1.5">
                                <span className="font-medium text-white/90">
                                  {t.weatherWindDirectionLabel}
                                </span>
                                <span className="truncate pl-2 font-medium text-white/76 tabular-nums">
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
                      <div className="grid grid-cols-2 gap-2.5">
                        <section
                          role="button"
                          tabIndex={0}
                          onClick={(e) => openMetricPopover('visibility', e.currentTarget)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openMetricPopover('visibility', e.currentTarget);
                            }
                          }}
                          className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                        >
                          <div className={bentoHeaderClass}>
                            <Eye className="h-3.5 w-3.5 opacity-80" />
                            <span>{t.weatherVisibility}</span>
                          </div>
                          <div className="mt-2 text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                            {snapshot.vis ? (
                              <>
                                {snapshot.vis}{' '}
                                <span className="text-[17px] font-medium text-white/90">
                                  {t.weatherVisibilityUnit}
                                </span>
                              </>
                            ) : (
                              '--'
                            )}
                          </div>
                          <p className="mt-auto pt-2 text-[11.5px] leading-snug text-white/82">
                            {visibilityNote}
                          </p>
                        </section>

                        <section
                          role="button"
                          tabIndex={0}
                          onClick={(e) => openMetricPopover('uv', e.currentTarget)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openMetricPopover('uv', e.currentTarget);
                            }
                          }}
                          className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                        >
                          <div className={bentoHeaderClass}>
                            <Sun className="h-3.5 w-3.5 opacity-80" />
                            <span>{t.weatherCardUv}</span>
                          </div>
                          <div className="mt-2">
                            <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                              {snapshot.uvIndex ?? '--'}
                            </div>
                            {uvInfo && (
                              <div className="mt-1 text-[13.5px] font-semibold leading-none text-white/94">
                                {uvInfo.level}
                              </div>
                            )}
                          </div>
                          {uvInfo ? (
                            <div className="mt-auto pt-2">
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
                            <p className="mt-auto pt-2 text-[12px] text-white/62">--</p>
                          )}
                        </section>
                      </div>

                      {/* 智能单卡日出/日落 + 体感温度 并排双卡 */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <section
                          role="button"
                          tabIndex={0}
                          onClick={(e) => openMetricPopover('sun', e.currentTarget)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openMetricPopover('sun', e.currentTarget);
                            }
                          }}
                          className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                        >
                          <div className={bentoHeaderClass}>
                            {showSunriseCard ? (
                              <Sunrise className="h-3.5 w-3.5 opacity-80" />
                            ) : (
                              <Sunset className="h-3.5 w-3.5 opacity-80" />
                            )}
                            <span>{showSunriseCard ? t.weatherSunrise : t.weatherSunset}</span>
                          </div>
                          <div className="mt-2 text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                            {showSunriseCard
                              ? displaySunriseTime
                              : snapshot.sunset || '--:--'}
                          </div>
                          <div className="my-1">
                            <SunArcMiniGraphic
                              curveU={sunCycle ? sunCycle.curveU : null}
                              isDaytime={sunCycle ? sunCycle.isDaytime : !theme.isNight}
                            />
                          </div>
                          <div className="mt-auto truncate text-[11.5px] text-white/82 tabular-nums">
                            {showSunriseCard
                              ? displaySunsetAfterSunrise
                                ? `${t.weatherSunsetColonPrefix}${displaySunsetAfterSunrise}`
                                : '\u00A0'
                              : snapshot.daily?.[1]?.sunrise || snapshot.sunrise
                              ? `${t.weatherSunriseColonPrefix}${
                                  snapshot.daily?.[1]?.sunrise || snapshot.sunrise
                                }`
                              : '\u00A0'}
                          </div>
                        </section>

                        <section
                          role="button"
                          tabIndex={0}
                          onClick={(e) => openMetricPopover('feels', e.currentTarget)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openMetricPopover('feels', e.currentTarget);
                            }
                          }}
                          className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                        >
                          <div className={bentoHeaderClass}>
                            <Thermometer className="h-3.5 w-3.5 opacity-80" />
                            <span>{t.weatherCardFeels}</span>
                          </div>
                          <div className="mt-2 text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                            {snapshot.feelsLike}°
                          </div>
                          <p className="mt-auto pt-2 text-[11.5px] leading-snug text-white/82">
                            {feelsNote}
                          </p>
                        </section>
                      </div>
                    </div>
                  </div>

                  {/* 底排指标卡（移除月球/地图，保留真实空气质量、湿度、降水、气压、平均） */}
                  <div
                    className={`grid grid-cols-2 gap-2.5 ${
                      bottomCardCount >= 5
                        ? 'lg:grid-cols-5'
                        : bottomCardCount === 4
                        ? 'lg:grid-cols-4'
                        : 'lg:grid-cols-3'
                    }`}
                  >
                    {hasAqi && (
                      <section
                        role="button"
                        tabIndex={0}
                        onClick={(e) => openMetricPopover('aqi', e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openMetricPopover('aqi', e.currentTarget);
                          }
                        }}
                        className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                      >
                        <div className={bentoHeaderClass}>
                          <Sun className="h-3.5 w-3.5 opacity-80" />
                          <span>{t.weatherAqiTitle}</span>
                        </div>
                        <div className="mt-2">
                          <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                            {snapshot.aqi}
                          </div>
                          {snapshot.aqiCategory && (
                            <div className="mt-1 text-[13.5px] font-semibold leading-none text-white/94">
                              {snapshot.aqiCategory}
                            </div>
                          )}
                        </div>
                        <div className="mt-auto pt-2">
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
                          <p className="mt-1.5 text-[11.5px] leading-snug text-white/82">
                            {t.weatherAqiDescPrefix}
                            {snapshot.aqi}
                            {snapshot.aqiPrimary ? ` · ${snapshot.aqiPrimary}` : ''}
                            {lang === 'zh-CN' ? '。' : '.'}
                          </p>
                        </div>
                      </section>
                    )}

                    {/* 湿度卡（真实露点文案，点击弹出湿度曲线 Popover） */}
                    <section
                      role="button"
                      tabIndex={0}
                      onClick={(e) => openMetricPopover('humidity', e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openMetricPopover('humidity', e.currentTarget);
                        }
                      }}
                      className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                    >
                      <div className={bentoHeaderClass}>
                        <Droplets className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherHumidity}</span>
                      </div>
                      <div className="mt-2 text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                        {snapshot.humidity}%
                      </div>
                      <p className="mt-auto pt-2 text-[11.5px] leading-snug text-white/82">
                        {humidityNote}
                      </p>
                    </section>

                    {/* 降水卡（点击弹出24h降水量与概率 Popover） */}
                    <section
                      role="button"
                      tabIndex={0}
                      onClick={(e) => openMetricPopover('precip', e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openMetricPopover('precip', e.currentTarget);
                        }
                      }}
                      className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                    >
                      <div className={bentoHeaderClass}>
                        <CloudRain className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherPrecipTitleShort}</span>
                      </div>
                      <div className="mt-2">
                        <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                          {todayPrecipDisplay}{' '}
                          <span className="text-[16px] font-medium text-white/90">
                            {t.weatherPrecipUnit}
                          </span>
                        </div>
                        <div className="mt-1 text-[12.5px] font-semibold leading-none text-white/90">
                          {t.weatherToday}
                        </div>
                      </div>
                      <p className="mt-auto pt-2 text-[11.5px] leading-snug text-white/82">
                        {nextRainNote}
                      </p>
                    </section>

                    {/* 气压表盘卡（点击弹出气压曲线 Popover） */}
                    <section
                      role="button"
                      tabIndex={0}
                      onClick={(e) => openMetricPopover('pressure', e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openMetricPopover('pressure', e.currentTarget);
                        }
                      }}
                      className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                    >
                      <div className={bentoHeaderClass}>
                        <Gauge className="h-3.5 w-3.5 opacity-80" />
                        <span>{t.weatherPressure}</span>
                      </div>
                      {snapshot.pressure ? (
                        <div className="mt-0.5 flex flex-1 items-center justify-center">
                          <PressureDial
                            pressure={snapshot.pressure}
                            unitLabel={t.weatherPressureHpaUnit}
                            lowLabel={t.weatherPressureLow}
                            highLabel={t.weatherPressureHigh}
                            trend={pressureTrend}
                          />
                        </div>
                      ) : (
                        <div className="py-4 text-[12px] text-white/62">--</div>
                      )}
                    </section>

                    {/* 平均卡（Open-Meteo 近十年历史真实均值，点击弹出气温/降水切换 Popover） */}
                    {hasClimateAvg && climateAvg && avgHighDiff !== null && (
                      <section
                        role="button"
                        tabIndex={0}
                        onClick={(e) => openMetricPopover('averages', e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openMetricPopover('averages', e.currentTarget);
                          }
                        }}
                        className={`${bentoCardClass} ${bentoInteractiveClass} min-h-[120px]`}
                      >
                        <div className={bentoHeaderClass}>
                          <TrendingUp className="h-3.5 w-3.5 opacity-80" />
                          <span>{t.weatherAvgTitle}</span>
                        </div>
                        <div className="mt-2">
                          <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
                            {avgHighDiff > 0 ? `+${avgHighDiff}°` : `${avgHighDiff}°`}
                          </div>
                          <div className="mt-1 text-[12px] font-semibold leading-snug text-white/92">
                            {avgDiffLabel}
                          </div>
                        </div>
                        <div className="mt-auto space-y-0.5 pt-2 text-[11px] tabular-nums">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-white/62">{t.weatherToday}</span>
                            <span className="font-semibold text-white/92">
                              {t.weatherHighShort} {snapshot.tempMax}°
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-white/62">{t.weatherAvgValueLabel}</span>
                            <span className="font-semibold text-white/92">
                              {t.weatherHighShort} {climateAvg.todayAvgHigh}°
                            </span>
                          </div>
                        </div>
                      </section>
                    )}
                  </div>

                  {/* 底部城市天气收尾标注 */}
                  <div className="pt-1 text-center text-[11px] font-medium text-white/58 select-none">
                    {heroTitle}
                    {t.weatherCityFooterSuffix}
                  </div>
                </div>
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center pt-10 text-center select-none">
                  <div className="text-[36px] font-normal tracking-[0.04em] text-white/95">
                    --
                  </div>
                  {!isRefreshingActive && errorMsg && (
                    <div className="mt-8 max-w-[340px] rounded-[18px] bg-[#0c1422]/32 px-6 py-5 ring-1 ring-inset ring-white/[0.16] backdrop-blur-xl">
                      <div className="text-[13.5px] font-medium leading-relaxed text-white/92">
                        {errorMsg}
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {errorMsg === t.weatherMissingConfig ? (
                          <button
                            type="button"
                            onClick={() => {
                              setApiPopoverOpen(true);
                              window.setTimeout(() => apiHostInputRef.current?.focus(), 40);
                            }}
                            className="rounded-full bg-white/22 px-4 py-1.5 text-[12.5px] font-medium text-white ring-1 ring-inset ring-white/24 transition hover:bg-white/30 active:scale-95 cursor-pointer"
                          >
                            {t.weatherConfigureNow}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void fetchTargetWeather(activeTarget, { force: true })}
                            className="rounded-full bg-white/20 px-4 py-1.5 text-[12.5px] font-medium text-white ring-1 ring-inset ring-white/24 transition hover:bg-white/28 active:scale-95 cursor-pointer"
                          >
                            {t.weatherRetry}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {snapshot && activePopover && (
        <WeatherMetricPopover
          kind={activePopover.kind}
          anchorRect={activePopover.anchorRect}
          snapshot={snapshot}
          lang={lang}
          loading={isRefreshingActive}
          onClose={() => setActivePopover(null)}
        />
      )}

      {cityContextMenu &&
        createPortal(
          (() => {
            const menuWidth = 176;
            const estHeight = Math.min(360, cityContextMenuEntries.length * 31 + 14);
            const left =
              typeof window !== 'undefined'
                ? Math.max(8, Math.min(cityContextMenu.x, window.innerWidth - menuWidth - 8))
                : cityContextMenu.x;
            const top =
              typeof window !== 'undefined'
                ? Math.max(8, Math.min(cityContextMenu.y, window.innerHeight - estHeight - 8))
                : cityContextMenu.y;

            return (
              <div
                className="fixed inset-0 z-[10040]"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setCityContextMenu(null);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setCityContextMenu(null);
                }}
              >
                <div
                  className="fixed"
                  style={{ left, top, width: menuWidth, fontFamily: MAC_SYSTEM_FONT }}
                >
                  <GlassSurface
                    theme="light"
                    radius={14}
                    squircle
                    blurPx={32}
                    saturate={200}
                    surfaceBackground="rgba(255, 255, 255, 0.16)"
                    borderColor="rgba(255, 255, 255, 0.28)"
                    innerHighlight="inset 0 1px 0 rgba(255, 255, 255, 0.34)"
                    shadow="0 16px 40px rgba(0, 0, 0, 0.22)"
                    contentClassName="p-1.5 text-[12.5px] text-white"
                  >
                    <div role="menu" className="space-y-0.5">
                      {cityContextMenuEntries.map((entry) =>
                        entry.separator ? (
                          <div
                            key={entry.key}
                            role="separator"
                            className="my-1 mx-1.5 h-px bg-white/[0.20]"
                          />
                        ) : (
                          <button
                            key={entry.key}
                            type="button"
                            role="menuitem"
                            disabled={entry.disabled}
                            onClick={() => {
                              if (entry.disabled) return;
                              entry.onClick?.();
                              setCityContextMenu(null);
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-[7px] text-left font-medium transition-colors ${
                              entry.disabled
                                ? 'text-white/45 cursor-default'
                                : entry.danger
                                ? 'text-[#ff7b72] hover:bg-[#ff453a]/22 cursor-pointer'
                                : 'text-white hover:bg-white/[0.22] cursor-pointer'
                            }`}
                          >
                            {entry.icon}
                            <span className="truncate">{entry.label}</span>
                          </button>
                        )
                      )}
                    </div>
                  </GlassSurface>
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </div>
  );
};
