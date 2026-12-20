import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, Flag, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { CountdownWidgetData } from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { notifyWeb } from '../../platform/browser';
import {
  getMacWidgetSurfaceStyle,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_ROUNDED_FONT,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

export const COUNTDOWN_COLORS = [
  '#007aff',
  '#34c759',
  '#ff9500',
  '#ff3b30',
  '#af52de',
  '#ff2d55',
];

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

const ZH_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const;

function formatHumanTargetDate(
  targetDateStr: string,
  lang: 'zh-CN' | 'en',
  compact = false
): string {
  const parts = targetDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return targetDateStr;
  const [y, m, d] = parts;
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return targetDateStr;

  if (lang === 'zh-CN') {
    if (compact) return `${m}月${d}日`;
    return `${y}年${m}月${d}日 周${ZH_WEEKDAYS[date.getDay()]}`;
  }
  if (compact) {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  const datePart = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const weekdayPart = date.toLocaleDateString('en-US', { weekday: 'short' });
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

export function getEffectiveStopwatchMs(data: CountdownWidgetData, nowMs: number): number {
  const base = Math.max(0, data.stopwatchElapsedMs ?? 0);
  if (data.status === 'running' && typeof data.stopwatchStartMs === 'number') {
    return base + Math.max(0, nowMs - data.stopwatchStartMs);
  }
  return base;
}

export function formatStopwatchMs(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(safeMs / 1000);
  const centis = Math.floor((safeMs % 1000) / 10);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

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
  const systemDark = useSystemDark();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const notifiedEndRef = useRef<number | null>(null);

  const isRunning = data.mode === 'timer' && data.status === 'running' && typeof data.endTime === 'number';
  const isStopwatchRunning =
    data.mode === 'stopwatch' &&
    data.status === 'running' &&
    typeof data.stopwatchStartMs === 'number';
  const totalSec = Math.max(60, data.durationSec ?? 1500);
  const remainingSec = getEffectiveRemainingSec(data, nowMs);
  const stopwatchMs = getEffectiveStopwatchMs(data, nowMs);
  const accent = data.accentColor || MAC_BLUE;
  const isWide = widthCells >= 2 && heightCells === 1;
  const isLarge = widthCells >= 2 && heightCells >= 2;
  const isTinted = data.appearance === 'tinted';
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDarkSurface = isTinted || surface === 'dark' || surface === 'glass';

  useEffect(() => {
    if (preview) return;
    if (isStopwatchRunning) {
      setNowMs(Date.now());
      const id = window.setInterval(() => setNowMs(Date.now()), 80);
      return () => window.clearInterval(id);
    }
    if (isRunning) {
      setNowMs(Date.now());
      const id = window.setInterval(() => setNowMs(Date.now()), 500);
      return () => window.clearInterval(id);
    }
    if (data.mode === 'date') {
      const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
      return () => window.clearInterval(id);
    }
  }, [isRunning, isStopwatchRunning, data.mode, preview]);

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

  const handleToggleStopwatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || !onUpdate) return;
    const now = Date.now();
    if (isStopwatchRunning) {
      onUpdate({
        status: 'paused',
        stopwatchElapsedMs: getEffectiveStopwatchMs(data, now),
        stopwatchStartMs: null,
      });
    } else {
      onUpdate({
        status: 'running',
        stopwatchElapsedMs: data.stopwatchElapsedMs ?? 0,
        stopwatchStartMs: now,
      });
    }
  };

  const handleLapStopwatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || !onUpdate || !isStopwatchRunning) return;
    const current = getEffectiveStopwatchMs(data, Date.now());
    const prevLaps = Array.isArray(data.stopwatchLaps) ? data.stopwatchLaps : [];
    onUpdate({ stopwatchLaps: [current, ...prevLaps].slice(0, 12) });
  };

  const handleResetStopwatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (preview || !onUpdate) return;
    onUpdate({
      status: 'idle',
      stopwatchElapsedMs: 0,
      stopwatchStartMs: null,
      stopwatchLaps: [],
    });
  };

  const cardStyle: React.CSSProperties = isTinted
    ? {
        background: `linear-gradient(140deg, ${accent} 0%, color-mix(in srgb, ${accent} 76%, #111827) 100%)`,
        boxShadow: '0 14px 34px rgba(0, 0, 0, 0.22), inset 0 0 0 1px rgba(255, 255, 255, 0.16)',
        fontFamily: MAC_SYSTEM_FONT,
      }
    : {
        ...getMacWidgetSurfaceStyle(surface),
        fontFamily: MAC_SYSTEM_FONT,
      };

  const primaryTextClass = isDarkSurface ? 'text-white' : 'text-[#1d1d1f]';
  const mutedTextClass = isTinted
    ? 'text-white/75'
    : isDarkSurface
    ? 'text-white/55'
    : 'text-[#8e8e93]';
  const accentForeground = isTinted
    ? '#ffffff'
    : isDarkSurface && accent.toLowerCase() === MAC_BLUE
    ? MAC_BLUE_DARK
    : accent;

  if (data.mode === 'date') {
    const targetStr = data.targetDate || getOffsetDateString(30);
    const diffDays = computeDaysDiff(targetStr, new Date(nowMs));
    const displayNum = Math.abs(diffDays);
    const digits = String(displayNum).length;
    const statusLabel =
      diffDays > 0 ? t.countdownDaysLeft : diffDays === 0 ? t.countdownToday : t.countdownDaysPassed;
    const dividerColor = isTinted
      ? 'rgba(255, 255, 255, 0.24)'
      : isDarkSurface
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(0, 0, 0, 0.08)';
    const fullHumanDate = formatHumanTargetDate(targetStr, lang, false);
    const compactHumanDate = formatHumanTargetDate(targetStr, lang, true);
    const shortUnit = lang === 'zh-CN' ? '天' : 'd';

    if (isLarge) {
      const largeNumSize =
        digits >= 4 ? 'text-[7.2vmin]' : digits === 3 ? 'text-[8.8vmin]' : 'text-[10.8vmin]';
      return (
        <div
          onClick={onOpenModal}
          className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[2.6vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="inline-flex w-fit items-center gap-[0.6vmin] text-[1.45vmin] font-semibold"
              style={{ color: accentForeground }}
            >
              <CalendarDays className="h-[1.6vmin] w-[1.6vmin] shrink-0" />
              <span>{t.countdownDateMode}</span>
            </div>
            <span className={`truncate text-[1.35vmin] font-medium tabular-nums ${mutedTextClass}`}>
              {fullHumanDate}
            </span>
          </div>

          <div className="flex flex-col items-start justify-center">
            {diffDays === 0 ? (
              <span
                className="text-[4.8vmin] font-bold tracking-tight"
                style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
              >
                {t.countdownToday}
              </span>
            ) : (
              <div className="flex items-baseline gap-[0.8vmin]">
                <span
                  className={`${largeNumSize} font-bold leading-[0.86] tabular-nums tracking-[-0.04em]`}
                  style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
                >
                  {displayNum}
                </span>
                <span className={`text-[2.2vmin] font-semibold ${mutedTextClass}`}>{statusLabel}</span>
              </div>
            )}
          </div>

          <div className="truncate text-left text-[2.4vmin] font-semibold tracking-tight">
            {data.title || t.countdownDefaultDateTitle}
          </div>
        </div>
      );
    }

    if (isWide) {
      const wideNumSize =
        digits >= 4 ? 'text-[6.0vmin]' : digits === 3 ? 'text-[7.4vmin]' : 'text-[9.2vmin]';
      const rightHeaderLabel =
        diffDays === 0 ? t.countdownDateMode : `${t.countdownDateMode} · ${statusLabel}`;
      return (
        <div
          onClick={onOpenModal}
          className={`relative flex h-full w-full items-center gap-[2.6vmin] ${MAC_WIDGET_RADIUS_CLASS} px-[3vmin] py-[2vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="min-w-[38%] shrink-0 flex items-baseline justify-center gap-[0.55vmin]">
            {diffDays === 0 ? (
              <span
                className="text-[3.4vmin] font-bold leading-none tracking-tight"
                style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
              >
                {t.countdownToday}
              </span>
            ) : (
              <>
                <span
                  className={`${wideNumSize} font-bold leading-[0.84] tabular-nums tracking-[-0.05em]`}
                  style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
                >
                  {displayNum}
                </span>
                <span className={`text-[2.0vmin] font-semibold ${mutedTextClass}`}>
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

          <div className="min-w-0 flex-1 flex flex-col justify-center gap-[0.75vmin]">
            <div
              className="inline-flex w-fit max-w-full items-center gap-[0.55vmin] text-[1.7vmin] font-semibold"
              style={{ color: accentForeground }}
            >
              <CalendarDays className="h-[1.85vmin] w-[1.85vmin] shrink-0" />
              <span className="truncate">{rightHeaderLabel}</span>
            </div>
            <div className="truncate text-[2.85vmin] font-semibold leading-tight tracking-tight">
              {data.title || t.countdownDefaultDateTitle}
            </div>
            <div className={`truncate text-[1.75vmin] font-medium tabular-nums ${mutedTextClass}`}>
              {fullHumanDate}
            </div>
          </div>
        </div>
      );
    }

    const smallNumSize =
      digits >= 4 ? 'text-[4.2vmin]' : digits === 3 ? 'text-[5.2vmin]' : 'text-[6.8vmin]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col items-center justify-between text-center ${MAC_WIDGET_RADIUS_CLASS} px-[1.5vmin] py-[1.6vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="w-full truncate text-[1.55vmin] font-semibold leading-tight tracking-tight">
          {data.title || t.countdownDefaultDateTitle}
        </div>

        <div className="flex flex-col items-center justify-center">
          {diffDays === 0 ? (
            <span
              className="text-[2.4vmin] font-bold leading-none tracking-tight"
              style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
            >
              {t.countdownToday}
            </span>
          ) : (
            <>
              <span
                className={`${smallNumSize} font-bold leading-[0.86] tabular-nums tracking-[-0.05em]`}
                style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
              >
                {displayNum}
              </span>
              <span className={`mt-[0.55vmin] text-[1.35vmin] font-semibold ${mutedTextClass}`}>
                {statusLabel}
              </span>
            </>
          )}
        </div>

        <div className={`text-[1.25vmin] font-medium tabular-nums ${mutedTextClass}`}>
          {compactHumanDate}
        </div>
      </div>
    );
  }

  if (data.mode === 'stopwatch') {
    const laps = Array.isArray(data.stopwatchLaps) ? data.stopwatchLaps : [];
    const formattedSw = formatStopwatchMs(stopwatchMs);
    const hasHours = formattedSw.length >= 8 && formattedSw.split(':').length >= 3;

    if (isLarge) {
      const largeSwSize = hasHours ? 'text-[4.8vmin]' : 'text-[6.2vmin]';
      return (
        <div
          onClick={onOpenModal}
          className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[2.6vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="inline-flex w-fit items-center gap-[0.6vmin] text-[1.45vmin] font-semibold"
              style={{ color: accentForeground }}
            >
              <Timer className="h-[1.6vmin] w-[1.6vmin] shrink-0" />
              <span>{t.countdownStopwatchMode}</span>
            </div>
            <span className={`truncate text-[1.45vmin] font-medium ${mutedTextClass}`}>
              {data.title || t.countdownDefaultStopwatchTitle}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center py-[0.6vmin]">
            <div
              className={`${largeSwSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
              style={{ fontFamily: MAC_ROUNDED_FONT }}
            >
              {formattedSw}
            </div>
            {laps.length > 0 && (
              <div className={`mt-[1.2vmin] flex w-full flex-col gap-[0.35vmin] text-[1.45vmin] font-medium tabular-nums ${mutedTextClass}`}>
                {laps.slice(0, 2).map((lap, idx) => (
                  <div key={`${lap}-${idx}`} className="flex items-center justify-between px-[1vmin]">
                    <span>#{laps.length - idx}</span>
                    <span>{formatStopwatchMs(lap)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-[1.2vmin]">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleToggleStopwatch}
              style={isTinted ? undefined : { backgroundColor: accent, color: '#ffffff' }}
              className={`inline-flex items-center gap-[0.6vmin] rounded-full px-[2.2vmin] py-[0.85vmin] text-[1.45vmin] font-semibold shadow-sm hover:opacity-90 transition cursor-pointer ${
                isTinted ? 'bg-white text-[#1d1d1f]' : ''
              }`}
            >
              {isStopwatchRunning ? (
                <>
                  <Pause className="h-[1.55vmin] w-[1.55vmin]" />
                  <span>{t.countdownPause}</span>
                </>
              ) : (
                <>
                  <Play className="h-[1.55vmin] w-[1.55vmin]" />
                  <span>{t.countdownStart}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={isStopwatchRunning ? handleLapStopwatch : handleResetStopwatch}
              className={`flex h-[4.1vmin] w-[4.1vmin] items-center justify-center rounded-full transition cursor-pointer ${
                isTinted
                  ? 'bg-white/20 text-white hover:bg-white/30'
                  : isDarkSurface
                  ? 'bg-white/12 text-white hover:bg-white/20'
                  : 'bg-black/6 text-[#1d1d1f] hover:bg-black/12'
              }`}
              aria-label={isStopwatchRunning ? t.stopwatchLap : t.countdownReset}
            >
              {isStopwatchRunning ? (
                <Flag className="h-[1.65vmin] w-[1.65vmin]" />
              ) : (
                <RotateCcw className="h-[1.65vmin] w-[1.65vmin]" />
              )}
            </button>
          </div>
        </div>
      );
    }

    if (isWide) {
      const wideSwSize = hasHours ? 'text-[4.6vmin]' : 'text-[5.8vmin]';
      return (
        <div
          onClick={onOpenModal}
          className={`relative flex h-full w-full items-center justify-between gap-[2.4vmin] ${MAC_WIDGET_RADIUS_CLASS} px-[3vmin] py-[2vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="min-w-0 flex-1 flex flex-col justify-center gap-[0.7vmin]">
            <div className="flex items-center gap-[0.65vmin]">
              <Timer
                className="h-[1.8vmin] w-[1.8vmin] shrink-0"
                style={{ color: accentForeground }}
              />
              <span className="truncate text-[1.75vmin] font-semibold tracking-tight">
                {data.title || t.countdownDefaultStopwatchTitle}
              </span>
            </div>
            <div
              className={`${wideSwSize} font-bold leading-[0.9] tabular-nums tracking-[-0.04em]`}
              style={{ fontFamily: MAC_ROUNDED_FONT }}
            >
              {formattedSw}
            </div>
            {laps.length > 0 && (
              <div className={`text-[1.45vmin] font-medium tabular-nums ${mutedTextClass}`}>
                #{laps.length} · {formatStopwatchMs(laps[0])}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-[1.1vmin]">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleToggleStopwatch}
              style={isTinted ? undefined : { backgroundColor: accent, color: '#ffffff' }}
              className={`flex h-[6.2vmin] w-[6.2vmin] min-h-[36px] min-w-[36px] items-center justify-center rounded-full shadow-sm hover:scale-105 transition cursor-pointer ${
                isTinted ? 'bg-white text-[#1d1d1f]' : ''
              }`}
              aria-label={isStopwatchRunning ? t.countdownPause : t.countdownStart}
            >
              {isStopwatchRunning ? (
                <Pause className="h-[2.4vmin] w-[2.4vmin]" />
              ) : (
                <Play className="h-[2.4vmin] w-[2.4vmin] translate-x-[1px]" />
              )}
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={isStopwatchRunning ? handleLapStopwatch : handleResetStopwatch}
              aria-label={isStopwatchRunning ? t.stopwatchLap : t.countdownReset}
              className={`flex h-[4.8vmin] w-[4.8vmin] min-h-[30px] min-w-[30px] items-center justify-center rounded-full transition cursor-pointer ${
                isTinted
                  ? 'bg-white/18 text-white hover:bg-white/28'
                  : isDarkSurface
                  ? 'bg-white/12 text-white hover:bg-white/20'
                  : 'bg-black/6 text-[#1d1d1f] hover:bg-black/12'
              }`}
            >
              {isStopwatchRunning ? (
                <Flag className="h-[1.85vmin] w-[1.85vmin]" />
              ) : (
                <RotateCcw className="h-[1.85vmin] w-[1.85vmin]" />
              )}
            </button>
          </div>
        </div>
      );
    }

    const smallSwSize = hasHours ? 'text-[2.6vmin]' : 'text-[3.1vmin]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col items-center justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[1.5vmin] py-[1.6vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="w-full truncate text-center text-[1.5vmin] font-semibold tracking-tight">
          {data.title || t.countdownDefaultStopwatchTitle}
        </div>
        <div
          className={`${smallSwSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
          style={{ fontFamily: MAC_ROUNDED_FONT }}
        >
          {formattedSw}
        </div>
        <div className="flex items-center justify-center gap-[0.9vmin]">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleStopwatch}
            style={isTinted ? undefined : { backgroundColor: accent, color: '#ffffff' }}
            className={`flex h-[3.2vmin] w-[3.2vmin] min-h-[24px] min-w-[24px] items-center justify-center rounded-full transition hover:opacity-90 cursor-pointer ${
              isTinted ? 'bg-white/25 text-white hover:bg-white/35' : ''
            }`}
            aria-label={isStopwatchRunning ? t.countdownPause : t.countdownStart}
          >
            {isStopwatchRunning ? (
              <Pause className="h-[1.4vmin] w-[1.4vmin]" />
            ) : (
              <Play className="h-[1.4vmin] w-[1.4vmin] translate-x-[0.5px]" />
            )}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleResetStopwatch}
            aria-label={t.countdownReset}
            className={`flex h-[3.2vmin] w-[3.2vmin] min-h-[24px] min-w-[24px] items-center justify-center rounded-full transition cursor-pointer ${
              isTinted
                ? 'bg-white/18 text-white hover:bg-white/28'
                : isDarkSurface
                ? 'bg-white/12 text-white hover:bg-white/20'
                : 'bg-black/6 text-[#1d1d1f] hover:bg-black/12'
            }`}
          >
            <RotateCcw className="h-[1.35vmin] w-[1.35vmin]" />
          </button>
        </div>
      </div>
    );
  }

  const progress = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const formattedTimer = formatMMSS(remainingSec);
  const timerHasHours = formattedTimer.split(':').length >= 3;
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - progress);
  const trackStroke = isTinted
    ? 'rgba(255,255,255,0.22)'
    : isDarkSurface
    ? 'rgba(255,255,255,0.12)'
    : 'rgba(0,0,0,0.08)';
  const ringStroke = isTinted ? '#ffffff' : accent;

  if (isLarge) {
    const largeTimerSize = timerHasHours ? 'text-[3.5vmin]' : 'text-[4.5vmin]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col items-center justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[2.6vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-[0.7vmin]">
            <Timer className="h-[1.85vmin] w-[1.85vmin] shrink-0" style={{ color: ringStroke }} />
            <span className="truncate text-[1.9vmin] font-semibold tracking-tight">
              {data.title || t.countdownDefaultTimerTitle}
            </span>
          </div>
          <span className={`shrink-0 text-[1.45vmin] font-medium tabular-nums ${mutedTextClass}`}>
            {Math.round(totalSec / 60)} {t.countdownMinutes}
          </span>
        </div>

        <div className="relative flex h-[19vmin] w-[19vmin] items-center justify-center">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
            <circle cx="50" cy="50" r={ringRadius} fill="none" stroke={trackStroke} strokeWidth="6" />
            <circle
              cx="50"
              cy="50"
              r={ringRadius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-300"
            />
          </svg>
          <span
            className={`absolute ${largeTimerSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
            style={{ fontFamily: MAC_ROUNDED_FONT }}
          >
            {formattedTimer}
          </span>
        </div>

        <div className="flex items-center gap-[1.2vmin]">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleTimer}
            aria-label={isRunning ? t.countdownPause : t.countdownStart}
            style={isTinted ? undefined : { backgroundColor: accent, color: '#ffffff' }}
            className={`inline-flex items-center gap-[0.6vmin] rounded-full px-[2.2vmin] py-[0.85vmin] text-[1.45vmin] font-semibold shadow-sm transition hover:opacity-90 cursor-pointer ${
              isTinted ? 'bg-white text-[#1d1d1f]' : ''
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="h-[1.6vmin] w-[1.6vmin]" />
                <span>{t.countdownPause}</span>
              </>
            ) : (
              <>
                <Play className="h-[1.6vmin] w-[1.6vmin]" />
                <span>{t.countdownStart}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleResetTimer}
            aria-label={t.countdownReset}
            className={`flex h-[4.1vmin] w-[4.1vmin] items-center justify-center rounded-full transition cursor-pointer ${
              isTinted
                ? 'bg-white/20 text-white hover:bg-white/30'
                : isDarkSurface
                ? 'bg-white/12 text-white hover:bg-white/20'
                : 'bg-black/6 text-[#1d1d1f] hover:bg-black/12'
            }`}
          >
            <RotateCcw className="h-[1.7vmin] w-[1.7vmin]" />
          </button>
        </div>
      </div>
    );
  }

  if (isWide) {
    const wideTimerSize = timerHasHours ? 'text-[4.6vmin]' : 'text-[5.8vmin]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full items-center justify-between gap-[2.4vmin] ${MAC_WIDGET_RADIUS_CLASS} px-[3vmin] py-[2vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="min-w-0 flex-1 flex flex-col justify-center gap-[0.85vmin]">
          <div className="flex items-center gap-[0.7vmin]">
            <Timer className="h-[1.85vmin] w-[1.85vmin] shrink-0" style={{ color: ringStroke }} />
            <span className="truncate text-[1.8vmin] font-semibold tracking-tight">
              {data.title || t.countdownDefaultTimerTitle}
            </span>
          </div>
          <div
            className={`${wideTimerSize} font-bold leading-[0.9] tabular-nums tracking-[-0.04em]`}
            style={{ fontFamily: MAC_ROUNDED_FONT }}
          >
            {formattedTimer}
          </div>
          <div
            className="h-[0.65vmin] w-full overflow-hidden rounded-full"
            style={{ backgroundColor: trackStroke }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: ringStroke }}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-[1.1vmin]">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleTimer}
            aria-label={isRunning ? t.countdownPause : t.countdownStart}
            style={isTinted ? undefined : { backgroundColor: accent, color: '#ffffff' }}
            className={`flex h-[6.2vmin] w-[6.2vmin] min-h-[36px] min-w-[36px] items-center justify-center rounded-full shadow-sm hover:scale-105 transition cursor-pointer ${
              isTinted ? 'bg-white text-[#1d1d1f]' : ''
            }`}
          >
            {isRunning ? (
              <Pause className="h-[2.4vmin] w-[2.4vmin]" />
            ) : (
              <Play className="h-[2.4vmin] w-[2.4vmin] translate-x-[1px]" />
            )}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleResetTimer}
            aria-label={t.countdownReset}
            className={`flex h-[4.8vmin] w-[4.8vmin] min-h-[30px] min-w-[30px] items-center justify-center rounded-full transition cursor-pointer ${
              isTinted
                ? 'bg-white/18 text-white hover:bg-white/28'
                : isDarkSurface
                ? 'bg-white/12 text-white hover:bg-white/20'
                : 'bg-black/6 text-[#1d1d1f] hover:bg-black/12'
            }`}
          >
            <RotateCcw className="h-[1.9vmin] w-[1.9vmin]" />
          </button>
        </div>
      </div>
    );
  }

  const smallTimerSize = timerHasHours ? 'text-[2.05vmin]' : 'text-[2.55vmin]';
  return (
    <div
      onClick={onOpenModal}
      className={`relative flex h-full w-full flex-col items-center justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[1.4vmin] py-[1.4vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
      style={cardStyle}
    >
      <div className="w-full truncate text-center text-[1.45vmin] font-semibold tracking-tight">
        {data.title || t.countdownDefaultTimerTitle}
      </div>

      <div className="relative flex h-[64%] aspect-square items-center justify-center">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={ringRadius} fill="none" stroke={trackStroke} strokeWidth="6.5" />
          <circle
            cx="50"
            cy="50"
            r={ringRadius}
            fill="none"
            stroke={ringStroke}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <span
          className={`absolute ${smallTimerSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
          style={{ fontFamily: MAC_ROUNDED_FONT }}
        >
          {formattedTimer}
        </span>
      </div>

      <div className="flex items-center justify-center gap-[0.9vmin]">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleToggleTimer}
          aria-label={isRunning ? t.countdownPause : t.countdownStart}
          style={isTinted ? undefined : { backgroundColor: accent, color: '#ffffff' }}
          className={`flex h-[3.1vmin] w-[3.1vmin] min-h-[22px] min-w-[22px] items-center justify-center rounded-full transition hover:opacity-90 cursor-pointer ${
            isTinted ? 'bg-white/25 text-white hover:bg-white/35' : ''
          }`}
        >
          {isRunning ? (
            <Pause className="h-[1.35vmin] w-[1.35vmin]" />
          ) : (
            <Play className="h-[1.35vmin] w-[1.35vmin] translate-x-[0.5px]" />
          )}
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleResetTimer}
          aria-label={t.countdownReset}
          className={`flex h-[3.1vmin] w-[3.1vmin] min-h-[22px] min-w-[22px] items-center justify-center rounded-full transition cursor-pointer ${
            isTinted
              ? 'bg-white/18 text-white hover:bg-white/28'
              : isDarkSurface
              ? 'bg-white/12 text-white hover:bg-white/20'
              : 'bg-black/6 text-[#1d1d1f] hover:bg-black/12'
          }`}
        >
          <RotateCcw className="h-[1.3vmin] w-[1.3vmin]" />
        </button>
      </div>
    </div>
  );
};
