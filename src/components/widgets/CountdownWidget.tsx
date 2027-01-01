import React, { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import type { CountdownDateItem, CountdownWidgetData } from '../../types';
import { useT, type SupportedLang } from '../../i18n';
import { getIntlLocale, isZhLang } from '../../i18n/types';
import { useAppStore } from '../../store/useAppStore';
import { notifyWeb } from '../../platform/browser';
import { resolveEffectiveCountdownDate } from '../../engine/smartRotate';
import {
  getWidgetSurfaceStyle,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_ROUNDED_FONT,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

export const COUNTDOWN_COLORS = [
  '#007aff',
  '#34c759',
  '#ff9500',
  '#ff3b30',
  '#af52de',
  '#ff2d55',
];

export const COUNTDOWN_CAROUSEL_INTERVALS = [3, 5, 8, 12] as const;
export const DEFAULT_COUNTDOWN_CAROUSEL_INTERVAL_SEC = 5;

export function resolveCountdownCarouselIntervalSec(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_COUNTDOWN_CAROUSEL_INTERVAL_SEC;
  }
  return Math.max(2, Math.min(60, Math.round(raw)));
}

export function computeCountdownWideVisibleSlice(
  total: number,
  activeIndex: number,
  maxVisible = 3
): { start: number; indices: number[]; hiddenCount: number } {
  if (total <= 0) {
    return { start: 0, indices: [], hiddenCount: 0 };
  }
  const safeMax = Math.max(1, Math.floor(maxVisible));
  const clampedActive = Math.max(0, Math.min(total - 1, Math.floor(activeIndex)));
  if (total <= safeMax) {
    return {
      start: 0,
      indices: Array.from({ length: total }, (_, i) => i),
      hiddenCount: 0,
    };
  }
  const start = Math.max(0, Math.min(clampedActive - Math.floor(safeMax / 2), total - safeMax));
  return {
    start,
    indices: Array.from({ length: safeMax }, (_, i) => start + i),
    hiddenCount: total - safeMax,
  };
}

export function formatDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateString(daysFromToday: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysFromToday);
  return formatDateInput(d);
}

export function getYearEndDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-12-31`;
}

export function createCountdownDateId(): string {
  return `cd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export { resolveEffectiveCountdownDate };

export function getCountdownDateItems(
  data: CountdownWidgetData,
  defaultTitle: string
): CountdownDateItem[] {
  if (data.dates && data.dates.length > 0) {
    return data.dates.map((item, idx) => ({
      id: item.id || `cd_legacy_${idx}`,
      title: item.title,
      targetDate: item.targetDate || getOffsetDateString(30),
      accentColor: item.accentColor || data.accentColor || MAC_BLUE,
      repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
    }));
  }
  return [
    {
      id: 'cd_primary',
      title: data.title || defaultTitle,
      targetDate: data.targetDate || getOffsetDateString(30),
      accentColor: data.accentColor || MAC_BLUE,
      repeat: data.repeat === 'yearly' ? 'yearly' : 'none',
    },
  ];
}

export function syncCountdownDatesPatch(dates: CountdownDateItem[]): Partial<CountdownWidgetData> {
  const primary = dates[0];
  if (!primary) return { dates };
  return {
    dates,
    title: primary.title,
    targetDate: primary.targetDate,
    accentColor: primary.accentColor || MAC_BLUE,
    repeat: primary.repeat === 'yearly' ? 'yearly' : 'none',
  };
}

const ZH_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const;

function formatHumanTargetDate(
  targetDateStr: string,
  lang: SupportedLang,
  compact = false
): string {
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return targetDateStr;
  const [y, m, d] = parts;
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return targetDateStr;

  if (isZhLang(lang)) {
    if (compact) return `${m}月${d}日`;
    return `${y}年${m}月${d}日 周${ZH_WEEKDAYS[date.getDay()]}`;
  }
  const intl = getIntlLocale(lang);
  if (compact) {
    return date.toLocaleDateString(intl, { month: 'short', day: 'numeric' });
  }
  const datePart = date.toLocaleDateString(intl, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const weekdayPart = date.toLocaleDateString(intl, { weekday: 'short' });
  return `${datePart} · ${weekdayPart}`;
}

export function computeDaysDiff(targetDateStr: string | undefined, now: Date): number {
  if (!targetDateStr) return 0;
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function getEffectiveRemainingSec(data: CountdownWidgetData, nowMs: number): number {
  const total = Math.max(60, data.durationSec ?? 1500);
  if (data.status === 'running' && typeof data.endTime === 'number') {
    return Math.max(0, Math.ceil((data.endTime - nowMs) / 1000));
  }
  if (data.status === 'done') return 0;
  if (typeof data.remainingSec === 'number') {
    return Math.max(0, Math.min(total, data.remainingSec));
  }
  return total;
}

export function formatMMSS(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const UNLOCK_TIMER_FONT = "'Unlock', Georgia, 'Times New Roman', serif";

function buildHourglassPath(pinch: number): string {
  const indent = pinch * 56;
  const leftWaistX = indent;
  const rightWaistX = 245 - indent;
  const topXLeft = 70 - pinch * 30;
  const topXRight = 175 + pinch * 30;
  return [
    `M ${topXLeft} 0`,
    `L ${topXRight} 0`,
    `C 225 0, 245 20, ${rightWaistX} 70`,
    `C 245 120, 225 140, ${topXRight} 140`,
    `L ${topXLeft} 140`,
    `C 20 140, 0 120, ${leftWaistX} 70`,
    `C 0 20, 20 0, ${topXLeft} 0`,
    'Z',
  ].join(' ');
}

interface HourglassGraphicProps {
  elapsedProgress: number;
  accentColor: string;
  trackColor: string;
  cutoutColor?: string;
  centerLabel?: string;
  centerTrackTextColor?: string;
  morphToReset?: boolean;
  resetLabel?: string;
  className?: string;
}

export const HourglassGraphic: React.FC<HourglassGraphicProps> = ({
  elapsedProgress,
  accentColor,
  trackColor,
  centerLabel,
  centerTrackTextColor = '#1c1c1e',
  morphToReset = false,
  resetLabel = '重置',
  className = 'w-full h-auto block overflow-visible',
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `hourglass-clip-${safeId}`;
  const fillClipId = `hourglass-fill-clip-${safeId}`;

  const bgPathRef = useRef<SVGPathElement | null>(null);
  const clipPathRef = useRef<SVGPathElement | null>(null);
  const fillRectRef = useRef<SVGRectElement | null>(null);
  const fillClipRectRef = useRef<SVGRectElement | null>(null);
  const centerTrackTextRef = useRef<SVGTextElement | null>(null);
  const centerFillTextRef = useRef<SVGTextElement | null>(null);
  const textGroupRef = useRef<SVGGElement | null>(null);

  const morphRef = useRef(morphToReset ? 1 : 0);
  const targetRef = useRef(morphToReset ? 1 : 0);
  const progressRef = useRef(Math.max(0, Math.min(1, elapsedProgress)));
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  const paint = (p: number, m: number) => {
    const clampedP = Math.max(0, Math.min(1, p));
    const clampedM = Math.max(0, Math.min(1, m));
    const pinchRatio = Math.min(1, clampedP / 0.45);
    const basePinch = 1 - Math.pow(1 - pinchRatio, 2.2);

    const effectivePinch = basePinch * (1 - clampedM);
    const pathData = buildHourglassPath(effectivePinch);
    const fillY = 140 * clampedP * (1 - clampedM);
    const fillH = Math.max(0, 140 - fillY);

    bgPathRef.current?.setAttribute('d', pathData);
    clipPathRef.current?.setAttribute('d', pathData);
    fillRectRef.current?.setAttribute('y', fillY.toFixed(2));
    fillRectRef.current?.setAttribute('height', fillH.toFixed(2));
    fillClipRectRef.current?.setAttribute('y', fillY.toFixed(2));
    fillClipRectRef.current?.setAttribute('height', fillH.toFixed(2));

    const centerOpacity = Math.max(0, 1 - clampedM * 2.6).toFixed(3);
    centerTrackTextRef.current?.setAttribute('opacity', centerOpacity);
    centerFillTextRef.current?.setAttribute('opacity', centerOpacity);

    const textEl = textGroupRef.current;
    if (textEl) {
      const textOpacity = Math.max(0, Math.min(1, (clampedM - 0.12) / 0.6));
      const textScale = 0.9 + 0.1 * clampedM;
      textEl.setAttribute('opacity', textOpacity.toFixed(3));
      textEl.setAttribute(
        'transform',
        `translate(122.5 70) scale(${textScale.toFixed(3)}) translate(-122.5 -70)`
      );
    }
  };

  progressRef.current = Math.max(0, Math.min(1, elapsedProgress));
  targetRef.current = morphToReset ? 1 : 0;

  useEffect(() => {
    paint(progressRef.current, morphRef.current);
  }, [elapsedProgress]);

  useEffect(() => {
    const target = morphToReset ? 1 : 0;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      morphRef.current = target;
      paint(progressRef.current, target);
      return;
    }

    if (rafRef.current !== null) return;
    lastTimeRef.current = null;

    const step = (now: number) => {
      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      const cur = morphRef.current;
      const goal = targetRef.current;
      const speed = 24;
      const next = cur + (goal - cur) * (1 - Math.exp(-speed * dt));

      if (Math.abs(goal - next) < 0.004) {
        morphRef.current = goal;
        paint(progressRef.current, goal);
        rafRef.current = null;
        lastTimeRef.current = null;
        return;
      }

      morphRef.current = next;
      paint(progressRef.current, next);
      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [morphToReset]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const initialP = Math.max(0, Math.min(1, elapsedProgress));
  const initialM = morphToReset ? 1 : 0;
  const initialPinchRatio = Math.min(1, initialP / 0.45);
  const initialBasePinch = 1 - Math.pow(1 - initialPinchRatio, 2.2);
  const initialEffectivePinch = initialBasePinch * (1 - initialM);
  const initialPath = buildHourglassPath(initialEffectivePinch);
  const initialFillY = 140 * initialP * (1 - initialM);
  const initialFillH = Math.max(0, 140 - initialFillY);
  const initialCenterOpacity = Math.max(0, 1 - initialM * 2.6);

  return (
    <svg viewBox="0 0 245 140" className={className} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <path ref={clipPathRef} d={initialPath} />
        </clipPath>
        <clipPath id={fillClipId}>
          <rect
            ref={fillClipRectRef}
            x="0"
            y={initialFillY}
            width="245"
            height={initialFillH}
          />
        </clipPath>
      </defs>
      <path ref={bgPathRef} d={initialPath} fill={trackColor} />
      {centerLabel && (
        <text
          ref={centerTrackTextRef}
          x="122.5"
          y="71"
          textAnchor="middle"
          dominantBaseline="central"
          fill={centerTrackTextColor}
          fontSize="32"
          fontWeight="700"
          letterSpacing="2"
          opacity={initialCenterOpacity}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
        >
          {centerLabel}
        </text>
      )}
      <g clipPath={`url(#${clipId})`}>
        <rect
          ref={fillRectRef}
          x="0"
          y={initialFillY}
          width="245"
          height={initialFillH}
          fill={accentColor}
        />
        {centerLabel && (
          <g clipPath={`url(#${fillClipId})`}>
            <text
              ref={centerFillTextRef}
              x="122.5"
              y="71"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              fontSize="32"
              fontWeight="700"
              letterSpacing="2"
              opacity={initialCenterOpacity}
              style={{ fontFamily: MAC_SYSTEM_FONT }}
            >
              {centerLabel}
            </text>
          </g>
        )}
      </g>
      <g
        ref={textGroupRef}
        transform={`translate(122.5 70) scale(${(0.88 + 0.12 * initialM).toFixed(3)}) translate(-122.5 -70)`}
        opacity={Math.max(0, (initialM - 0.3) / 0.7)}
      >
        <text
          x="122.5"
          y="71"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize="38"
          fontWeight="700"
          letterSpacing="2"
          style={{ fontFamily: MAC_SYSTEM_FONT }}
        >
          {resetLabel}
        </text>
      </g>
    </svg>
  );
};

interface CountdownWidgetProps {
  data: CountdownWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<CountdownWidgetData>) => void;
  onOpenModal?: () => void;
}

export const CountdownWidget: React.FC<CountdownWidgetProps> = ({
  data,
  widthCells = 1,
  heightCells = 1,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const globalCountdownItems = useAppStore((s) => s.countdownItems);
  const surface = useWidgetSurface();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeDateIndex, setActiveDateIndex] = useState(0);
  const [stepCount, setStepCount] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isHourglassHovered, setIsHourglassHovered] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);
  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const [carouselResetNonce, setCarouselResetNonce] = useState(0);
  const notifiedEndRef = useRef<number | null>(null);

  const effectiveMode = data.mode === 'date' ? 'date' : 'timer';
  const excludedSet =
    !preview && !data.pinnedDateId && Array.isArray(data.excludedDateIds) && data.excludedDateIds.length > 0
      ? new Set(data.excludedDateIds)
      : null;
  const resolvedDateItems =
    effectiveMode === 'date'
      ? preview
        ? getCountdownDateItems(data, t.countdownDefaultDateTitle)
        : data.pinnedDateId
        ? (globalCountdownItems ?? []).filter((item) => item.id === data.pinnedDateId)
        : excludedSet
        ? (globalCountdownItems ?? []).filter((item) => !excludedSet.has(item.id))
        : globalCountdownItems ?? []
      : [];
  const dateCount = resolvedDateItems.length;
  useEffect(() => {
    if (dateCount > 0 && activeDateIndex >= dateCount) {
      setActiveDateIndex(0);
    }
  }, [dateCount, activeDateIndex]);
  const carouselEnabled =
    !preview && effectiveMode === 'date' && Boolean(data.autoCarousel) && dateCount > 1;
  const carouselIntervalMs =
    resolveCountdownCarouselIntervalSec(data.carouselIntervalSec) * 1000;
  const isRunning = effectiveMode === 'timer' && data.status === 'running' && typeof data.endTime === 'number';
  const totalSec = Math.max(60, data.durationSec ?? 1500);
  const remainingSec = getEffectiveRemainingSec(data, nowMs);
  const canResetHover = effectiveMode === 'timer' && remainingSec < totalSec && !isRunning;

  useEffect(() => {
    if (!canResetHover) {
      clearHoverTimer();
      setIsHourglassHovered(false);
    }
  }, [canResetHover]);

  useEffect(() => {
    return () => {
      clearHoverTimer();
    };
  }, []);
  const accent = data.accentColor || MAC_BLUE;
  const isWide = widthCells >= 2 && heightCells === 1;
  const isDarkSurface = surface.isDark;

  useEffect(() => {
    if (!carouselEnabled || typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsPageVisible(document.visibilityState !== 'hidden');
    };
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [carouselEnabled]);

  useEffect(() => {
    if (!carouselEnabled || isHovered || !isPageVisible) return;
    const id = window.setInterval(() => {
      setActiveDateIndex((prev) => ((prev < dateCount ? prev : 0) + 1) % dateCount);
      setStepCount((c) => c + 1);
    }, carouselIntervalMs);
    return () => window.clearInterval(id);
  }, [
    carouselEnabled,
    isHovered,
    isPageVisible,
    dateCount,
    carouselIntervalMs,
    carouselResetNonce,
  ]);

  useEffect(() => {
    if (preview) return;
    if (isRunning) {
      setNowMs(Date.now());
      const id = window.setInterval(() => setNowMs(Date.now()), 250);
      return () => window.clearInterval(id);
    }
    if (effectiveMode === 'date') {
      const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
      return () => window.clearInterval(id);
    }
  }, [isRunning, effectiveMode, preview]);

  useEffect(() => {
    if (preview || !isRunning || typeof data.endTime !== 'number') return;
    if (remainingSec <= 0 && notifiedEndRef.current !== data.endTime) {
      notifiedEndRef.current = data.endTime;
      onUpdate?.({ status: 'done', remainingSec: 0, endTime: null });
      notifyWeb(data.title || t.countdownWidget, t.countdownFinished);
    }
  }, [preview, isRunning, remainingSec, data.endTime, data.title, onUpdate, t]);

  const handleToggleTimer = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || !onUpdate) return;
    if (isRunning) {
      onUpdate({
        status: 'paused',
        remainingSec,
        endTime: null,
      });
    } else {
      const baseSec = remainingSec > 0 ? remainingSec : totalSec;
      onUpdate({
        status: 'running',
        remainingSec: baseSec,
        endTime: Date.now() + baseSec * 1000,
      });
    }
  };

  const handleResetTimer = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || !onUpdate) return;
    onUpdate({
      status: 'idle',
      remainingSec: totalSec,
      endTime: null,
    });
  };

  const cardStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const primaryTextClass = isDarkSurface ? 'text-white' : 'text-[#1c1c1e]';
  const mutedTextClass = isDarkSurface ? 'text-white/55' : 'text-[#8e8e93]';
  const accentForeground =
    isDarkSurface && accent.toLowerCase() === MAC_BLUE ? MAC_BLUE_DARK : accent;

  if (effectiveMode === 'date') {
    const nowDate = new Date(nowMs);
    const dateItems = resolvedDateItems;
    if (dateItems.length === 0) {
      return (
        <div
          onClick={onOpenModal}
          className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="flex h-full w-full flex-col items-center justify-center gap-[5cqh] px-[10cqh] text-center">
            <CalendarDays
              className="h-[18cqh] w-[18cqh] opacity-45"
              style={{ color: accentForeground }}
            />
            <div className={`text-[9cqh] font-semibold leading-tight ${mutedTextClass}`}>
              {t.countdownAddDate}
            </div>
          </div>
        </div>
      );
    }
    const hasMultiple = dateItems.length > 1;
    const safeActiveIndex = activeDateIndex < dateItems.length ? activeDateIndex : 0;
    const activeItem = dateItems[safeActiveIndex];
    const targetStr =
      resolveEffectiveCountdownDate(activeItem.targetDate, activeItem.repeat, nowDate) ||
      activeItem.targetDate ||
      getOffsetDateString(30);
    const itemAccent = activeItem.accentColor || accent;
    const itemAccentForeground =
      isDarkSurface && itemAccent.toLowerCase() === MAC_BLUE ? MAC_BLUE_DARK : itemAccent;
    const diffDays = computeDaysDiff(targetStr, nowDate);
    const displayNum = Math.abs(diffDays);
    const digits = String(displayNum).length;
    const statusLabel =
      diffDays > 0 ? t.countdownDaysLeft : diffDays === 0 ? t.countdownToday : t.countdownDaysPassed;
    const dividerColor = isDarkSurface ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';
    const fullHumanDate = formatHumanTargetDate(targetStr, lang, false);
    const compactHumanDate = formatHumanTargetDate(targetStr, lang, true);
    const shortUnit = t.widgetCountdownUnitDay;

    const handleStepDate = (e: React.MouseEvent, delta: number) => {
      e.stopPropagation();
      setActiveDateIndex((prev) => {
        const current = prev < dateItems.length ? prev : 0;
        return (current + delta + dateItems.length) % dateItems.length;
      });
      setStepCount((c) => c + 1);
      setCarouselResetNonce((n) => n + 1);
    };

    const hoverHandlers = hasMultiple
      ? {
          onPointerEnter: () => setIsHovered(true),
          onPointerLeave: () => setIsHovered(false),
        }
      : undefined;

    if (isWide) {
      if (hasMultiple) {
        const isCarouselMode = Boolean(data.autoCarousel);
        const focusIndex = isCarouselMode ? safeActiveIndex : 0;
        const primaryItem = dateItems[focusIndex];
        const primaryEffectiveDate =
          resolveEffectiveCountdownDate(primaryItem.targetDate, primaryItem.repeat, nowDate) ||
          primaryItem.targetDate;
        const primaryDiff = computeDaysDiff(primaryEffectiveDate, nowDate);
        const primaryAbs = Math.abs(primaryDiff);
        const primaryDigits = String(primaryAbs).length;
        const primaryAccent = primaryItem.accentColor || accent;
        const primaryAccentFg =
          isDarkSurface && primaryAccent.toLowerCase() === MAC_BLUE ? MAC_BLUE_DARK : primaryAccent;
        const primaryNumSize =
          primaryDigits >= 4 ? 'text-[27cqh]' : primaryDigits === 3 ? 'text-[33cqh]' : 'text-[40cqh]';
        const visibleSlice = computeCountdownWideVisibleSlice(
          dateItems.length,
          focusIndex,
          3
        );
        const animateFocus = isCarouselMode && stepCount > 0;

        return (
          <div
            onClick={onOpenModal}
            {...hoverHandlers}
            className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
            style={cardStyle}
          >
            <div className="flex h-full w-full items-center gap-[11cqh] px-[13cqh] py-[8cqh]">
            <div
              key={animateFocus ? `${primaryItem.id}-${stepCount}` : 'primary-static'}
              className={`w-[34%] shrink-0 flex flex-col items-center justify-center text-center ${
                animateFocus ? 'animate-fade motion-reduce:animate-none' : ''
              }`}
            >
              <div className="flex items-baseline justify-center gap-[2cqh]">
                {primaryDiff === 0 ? (
                  <span
                    className="text-[14cqh] font-bold leading-none tracking-tight"
                    style={{ fontFamily: MAC_ROUNDED_FONT, color: primaryAccentFg }}
                  >
                    {t.countdownToday}
                  </span>
                ) : (
                  <>
                    <span
                      className={`${primaryNumSize} font-bold leading-[0.86] tabular-nums tracking-[-0.05em]`}
                      style={{ fontFamily: MAC_ROUNDED_FONT, color: primaryAccentFg }}
                    >
                      {primaryAbs}
                    </span>
                    <span className={`text-[9cqh] font-semibold ${mutedTextClass}`}>
                      {shortUnit}
                    </span>
                  </>
                )}
              </div>
              <div className="mt-[2.8cqh] w-full truncate text-[7.8cqh] font-semibold leading-tight tracking-tight">
                {primaryItem.title || t.countdownDefaultDateTitle}
              </div>
            </div>

            <div
              aria-hidden="true"
              className="h-[66%] w-px shrink-0 rounded-full"
              style={{ backgroundColor: dividerColor }}
            />

            <div className="min-w-0 flex-1 flex flex-col justify-center gap-[3cqh]">
              {visibleSlice.indices.map((entryIdx) => {
                const entry = dateItems[entryIdx];
                const isFocusedRow = isCarouselMode && entryIdx === focusIndex;
                const entryEffectiveDate =
                  resolveEffectiveCountdownDate(entry.targetDate, entry.repeat, nowDate) ||
                  entry.targetDate;
                const entryDiff = computeDaysDiff(entryEffectiveDate, nowDate);
                const entryDot = entry.accentColor || accent;
                const entryBadge =
                  entryDiff === 0
                    ? t.countdownToday
                    : entryDiff > 0
                    ? `${entryDiff}${shortUnit}`
                    : `${t.countdownDaysPassed}${Math.abs(entryDiff)}${shortUnit}`;
                const rowHighlightClass = isFocusedRow
                  ? isDarkSurface
                    ? 'bg-white/[0.09]'
                    : 'bg-black/[0.05]'
                  : isCarouselMode
                  ? 'opacity-78'
                  : '';
                return (
                  <div
                    key={entry.id}
                    className={`flex min-w-0 items-center justify-between gap-[5cqh] rounded-[3.5cqh] px-[3.5cqh] py-[1cqh] -mx-[3.5cqh] transition-colors duration-200 ${rowHighlightClass}`}
                  >
                    <div className="flex min-w-0 items-center gap-[4cqh]">
                      <span
                        className="h-[4.5cqh] w-[4.5cqh] shrink-0 rounded-full"
                        style={{ backgroundColor: entryDot }}
                      />
                      <span
                        className={`truncate text-[8.2cqh] leading-tight ${
                          isFocusedRow ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {entry.title || t.countdownDefaultDateTitle}
                      </span>
                      {entry.repeat === 'yearly' && (
                        <Repeat className={`h-[6.4cqh] w-[6.4cqh] shrink-0 ${mutedTextClass}`} />
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-[7.5cqh] font-semibold tabular-nums ${
                        entryDiff === 0 || isFocusedRow ? '' : mutedTextClass
                      }`}
                      style={
                        entryDiff === 0
                          ? {
                              color:
                                isDarkSurface && entryDot.toLowerCase() === MAC_BLUE
                                  ? MAC_BLUE_DARK
                                  : entryDot,
                            }
                          : undefined
                      }
                    >
                      {entryBadge}
                    </span>
                  </div>
                );
              })}
              {visibleSlice.hiddenCount > 0 && (
                <div className={`text-right text-[6.2cqh] font-medium leading-none tabular-nums ${mutedTextClass}`}>
                  {isCarouselMode
                    ? `${focusIndex + 1}/${dateItems.length}`
                    : `+${visibleSlice.hiddenCount}`}
                </div>
              )}
            </div>
            </div>
          </div>
        );
      }

      const wideNumSize =
        digits >= 4 ? 'text-[31cqh]' : digits === 3 ? 'text-[38cqh]' : 'text-[46cqh]';
      const rightHeaderLabel =
        diffDays === 0 ? t.countdownDateMode : `${t.countdownDateMode} · ${statusLabel}`;
      return (
        <div
          onClick={onOpenModal}
          className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="flex h-full w-full items-center gap-[13cqh] px-[15cqh] py-[10cqh]">
          <div className="min-w-[38%] shrink-0 flex items-baseline justify-center gap-[3cqh]">
            {diffDays === 0 ? (
              <span
                className="text-[18cqh] font-bold leading-none tracking-tight"
                style={{ fontFamily: MAC_ROUNDED_FONT, color: itemAccentForeground }}
              >
                {t.countdownToday}
              </span>
            ) : (
              <>
                <span
                  className={`${wideNumSize} font-bold leading-[0.84] tabular-nums tracking-[-0.05em]`}
                  style={{ fontFamily: MAC_ROUNDED_FONT, color: itemAccentForeground }}
                >
                  {displayNum}
                </span>
                <span className={`text-[10.5cqh] font-semibold ${mutedTextClass}`}>
                  {shortUnit}
                </span>
              </>
            )}
          </div>

          <div
            aria-hidden="true"
            className="h-[58%] w-px shrink-0 rounded-full"
            style={{ backgroundColor: dividerColor }}
          />

          <div className="min-w-0 flex-1 flex flex-col justify-center gap-[4cqh]">
            <div
              className="inline-flex w-fit max-w-full items-center gap-[3cqh] text-[9cqh] font-semibold"
              style={{ color: itemAccentForeground }}
            >
              <CalendarDays className="h-[9.8cqh] w-[9.8cqh] shrink-0" />
              <span className="truncate">{rightHeaderLabel}</span>
            </div>
            <div className="truncate text-[14.5cqh] font-semibold leading-tight tracking-tight">
              {activeItem.title || t.countdownDefaultDateTitle}
            </div>
            <div className={`flex items-center gap-[2.4cqh] truncate text-[9cqh] font-medium tabular-nums ${mutedTextClass}`}>
              <span className="truncate">{fullHumanDate}</span>
              {activeItem.repeat === 'yearly' && (
                <Repeat className="h-[7.5cqh] w-[7.5cqh] shrink-0" />
              )}
            </div>
          </div>
          </div>
        </div>
      );
    }

    const smallNumSize =
      digits >= 4 ? 'text-[22cqh]' : digits === 3 ? 'text-[28cqh]' : 'text-[36cqh]';
    const navBtnClass = isDarkSurface
      ? 'text-white/55 hover:text-white hover:bg-white/12'
      : 'text-black/45 hover:text-black/80 hover:bg-black/8';
    const animateSmall = hasMultiple && stepCount > 0;
    return (
      <div
        onClick={onOpenModal}
        {...hoverHandlers}
        className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="relative flex h-full w-full flex-col items-center justify-between text-center px-[8cqh] py-[8.5cqh]">
        <div
          key={animateSmall ? `title-${activeItem.id}-${stepCount}` : 'title-static'}
          className={`w-full truncate text-[8.2cqh] font-semibold leading-tight tracking-tight ${
            animateSmall ? 'animate-fade motion-reduce:animate-none' : ''
          }`}
        >
          {activeItem.title || t.countdownDefaultDateTitle}
        </div>

        <div
          key={animateSmall ? `num-${activeItem.id}-${stepCount}` : 'num-static'}
          className={`flex flex-col items-center justify-center ${
            animateSmall ? 'animate-fade motion-reduce:animate-none' : ''
          }`}
        >
          {diffDays === 0 ? (
            <span
              className="text-[13cqh] font-bold leading-none tracking-tight"
              style={{ fontFamily: MAC_ROUNDED_FONT, color: itemAccentForeground }}
            >
              {t.countdownToday}
            </span>
          ) : (
            <>
              <span
                className={`${smallNumSize} font-bold leading-[0.86] tabular-nums tracking-[-0.05em]`}
                style={{ fontFamily: MAC_ROUNDED_FONT, color: itemAccentForeground }}
              >
                {displayNum}
              </span>
              <span className={`mt-[2.8cqh] text-[7.2cqh] font-semibold ${mutedTextClass}`}>
                {statusLabel}
              </span>
            </>
          )}
        </div>

        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={(e) => handleStepDate(e, -1)}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Previous date"
              className={`absolute left-[2.5cqh] top-1/2 -translate-y-1/2 z-10 flex h-[12.5cqh] w-[12.5cqh] items-center justify-center rounded-full backdrop-blur-sm transition-all duration-200 cursor-pointer ${navBtnClass} ${
                isHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
            >
              <ChevronLeft className="h-[8cqh] w-[8cqh]" />
            </button>
            <button
              type="button"
              onClick={(e) => handleStepDate(e, 1)}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Next date"
              className={`absolute right-[2.5cqh] top-1/2 -translate-y-1/2 z-10 flex h-[12.5cqh] w-[12.5cqh] items-center justify-center rounded-full backdrop-blur-sm transition-all duration-200 cursor-pointer ${navBtnClass} ${
                isHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
            >
              <ChevronRight className="h-[8cqh] w-[8cqh]" />
            </button>
          </>
        )}

        <div className="flex flex-col items-center justify-center gap-[2.4cqh]">
          <div className={`flex items-center justify-center gap-[2cqh] text-[6.8cqh] font-medium tabular-nums ${mutedTextClass}`}>
            <span>{compactHumanDate}</span>
            {activeItem.repeat === 'yearly' && (
              <Repeat className="h-[6.2cqh] w-[6.2cqh] shrink-0" />
            )}
          </div>
          {hasMultiple && (
            dateItems.length <= 5 ? (
              <div className="flex items-center justify-center gap-[2.4cqh]">
                {dateItems.map((item, idx) => {
                  const isActive = idx === safeActiveIndex;
                  return (
                    <span
                      key={item.id}
                      className="h-[2.4cqh] rounded-full transition-all duration-200"
                      style={{
                        width: isActive ? '5.8cqh' : '2.4cqh',
                        backgroundColor: isActive
                          ? itemAccentForeground
                          : isDarkSurface
                          ? 'rgba(255, 255, 255, 0.22)'
                          : 'rgba(0, 0, 0, 0.16)',
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              <span className={`text-[5.8cqh] font-medium leading-none tabular-nums ${mutedTextClass}`}>
                {safeActiveIndex + 1}/{dateItems.length}
              </span>
            )
          )}
        </div>
        </div>
      </div>
    );
  }

  const elapsedProgress =
    totalSec > 0
      ? isRunning && typeof data.endTime === 'number'
        ? Math.max(0, Math.min(1, 1 - (data.endTime - nowMs) / (totalSec * 1000)))
        : Math.max(0, Math.min(1, 1 - remainingSec / totalSec))
      : 1;
  const isDirty = remainingSec < totalSec;
  const formattedTimer = formatMMSS(remainingSec);
  const timerHasHours = formattedTimer.split(':').length >= 3;
  const trackFill = isDarkSurface ? '#2c2c2e' : '#f0f1f4';
  const centerTrackTextColor = isDarkSurface ? '#f2f2f7' : '#1c1c1e';
  const canMorphReset = isDirty && !isRunning;
  const timerCenterLabel = isRunning
    ? t.countdownPause
    : isDirty && remainingSec > 0
    ? t.countdownResume
    : t.countdownStart;
  const secondaryPillClass = isDarkSurface
    ? 'bg-white/12 text-white hover:bg-white/20'
    : 'bg-black/6 text-[#1c1c1e] hover:bg-black/10';
  const ringStroke = accentForeground;

  if (isWide) {
    const wideTimerSize = timerHasHours ? 'text-[22cqh]' : 'text-[31cqh]';
    const progressPercent = Math.round(elapsedProgress * 100);
    const wideStatusLabel = isRunning
      ? t.widgetCountdownRunning
      : isDirty
      ? t.countdownPause
      : t.countdownStart;
    return (
      <div
        onClick={onOpenModal}
        className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="flex h-full w-full items-center gap-[13cqh] px-[14cqh] py-[11cqh]">
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleTimer}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleToggleTimer(e as unknown as React.MouseEvent);
              }
            }}
            aria-label={timerCenterLabel}
            className="w-[38%] shrink-0 flex items-center justify-center rounded-xl transition-transform duration-150 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-current/30 cursor-pointer"
          >
            <HourglassGraphic
              elapsedProgress={elapsedProgress}
              accentColor={ringStroke}
              trackColor={trackFill}
              centerLabel={timerCenterLabel}
              centerTrackTextColor={centerTrackTextColor}
            />
          </div>

          <div className="min-w-0 flex-1 h-full flex flex-col justify-between py-[1.5cqh]">
            <div className="flex items-center justify-between gap-[4cqh] min-w-0">
              <div className="flex min-w-0 items-center gap-[3.5cqh]">
                <span
                  className={`h-[4.4cqh] w-[4.4cqh] shrink-0 rounded-full ${
                    isRunning ? 'animate-pulse opacity-75' : ''
                  }`}
                  style={{ backgroundColor: ringStroke }}
                />
                <span className={`truncate text-[7.6cqh] font-medium leading-none ${mutedTextClass}`}>
                  {`${data.title || t.countdownDefaultTimerTitle} · ${wideStatusLabel}`}
                </span>
              </div>
              <span
                className={`shrink-0 text-[7.6cqh] font-semibold leading-none tabular-nums ${
                  isDarkSurface ? 'text-white/68' : 'text-[#55555c]'
                }`}
              >
                {progressPercent}%
              </span>
            </div>

            <div
              className={`${wideTimerSize} font-normal leading-none tabular-nums tracking-[0.01em]`}
              style={{ fontFamily: UNLOCK_TIMER_FONT }}
            >
              {formattedTimer}
            </div>

            <div className="flex items-center gap-[4.5cqh]">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleToggleTimer}
                style={{ backgroundColor: accent, color: '#ffffff' }}
                className="inline-flex h-[19cqh] items-center justify-center gap-[2.8cqh] rounded-full px-[12cqh] text-[7.8cqh] font-semibold shadow-sm transition active:scale-95 hover:opacity-92 cursor-pointer"
              >
                {isRunning ? (
                  <>
                    <Pause className="h-[7.6cqh] w-[7.6cqh] fill-current" />
                    <span>{t.countdownPause}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-[7.6cqh] w-[7.6cqh] fill-current" />
                    <span>{isDirty ? t.countdownResume : t.countdownStart}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleResetTimer}
                className={`inline-flex h-[19cqh] items-center justify-center gap-[2.8cqh] rounded-full px-[9.5cqh] text-[7.8cqh] font-medium transition active:scale-95 cursor-pointer ${secondaryPillClass}`}
              >
                <RotateCcw className="h-[7.6cqh] w-[7.6cqh] stroke-[2.2]" />
                <span>{t.countdownReset}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const smallTimerSize = timerHasHours ? 'text-[15.5cqh]' : 'text-[23cqh]';
  const showResetMorph = canMorphReset && isHourglassHovered;
  return (
    <div
      onClick={onOpenModal}
      className={`relative h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
      style={cardStyle}
    >
      <div className="relative flex h-full w-full flex-col items-center justify-between px-[11cqh] py-[11cqh]">
        <div
          onPointerEnter={() => {
            if (!canMorphReset) return;
            clearHoverTimer();
            hoverTimerRef.current = window.setTimeout(() => {
              hoverTimerRef.current = null;
              setIsHourglassHovered(true);
            }, 600);
          }}
          onPointerLeave={() => {
            clearHoverTimer();
            setIsHourglassHovered(false);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={showResetMorph ? handleResetTimer : handleToggleTimer}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (showResetMorph) {
                handleResetTimer(e as unknown as React.MouseEvent);
              } else {
                handleToggleTimer(e as unknown as React.MouseEvent);
              }
            }
          }}
          aria-label={showResetMorph ? t.countdownReset : timerCenterLabel}
          data-tooltip={canMorphReset ? t.countdownReset : undefined}
          data-tooltip-side="top"
          data-tooltip-dwell-ms={canMorphReset ? '600' : undefined}
          className="w-[96%] pt-[1cqh] rounded-xl transition-transform duration-150 active:scale-[0.96] focus:outline-none focus-visible:ring-2 focus-visible:ring-current/30 cursor-pointer"
        >
          <HourglassGraphic
            elapsedProgress={elapsedProgress}
            accentColor={ringStroke}
            trackColor={trackFill}
            centerLabel={timerCenterLabel}
            centerTrackTextColor={centerTrackTextColor}
            morphToReset={showResetMorph}
            resetLabel={t.countdownReset}
          />
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleToggleTimer}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleToggleTimer(e as unknown as React.MouseEvent);
            }
          }}
          aria-label={timerCenterLabel}
          className={`${smallTimerSize} font-normal leading-none tabular-nums tracking-[0.01em] text-center rounded-md transition-transform duration-150 active:scale-[0.96] focus:outline-none focus-visible:ring-2 focus-visible:ring-current/30 cursor-pointer`}
          style={{ fontFamily: UNLOCK_TIMER_FONT }}
        >
          {formattedTimer}
        </div>
      </div>
    </div>
  );
};
