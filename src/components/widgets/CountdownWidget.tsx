import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, Pause, Play, Timer } from 'lucide-react';
import type { CountdownWidgetData } from '../../types';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { notifyWeb } from '../../platform/browser';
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

const TIMER_PRESETS_MIN = [5, 15, 25, 45] as const;

function countApproxWeekdays(fromDate: Date, diffDays: number): number {
  const absDays = Math.abs(diffDays);
  if (absDays === 0) return 0;
  const fullWeeks = Math.floor(absDays / 7);
  let weekdays = fullWeeks * 5;
  const rem = absDays % 7;
  const step = diffDays >= 0 ? 1 : -1;
  for (let i = 1; i <= rem; i += 1) {
    const d = new Date(fromDate);
    d.setDate(d.getDate() + i * step);
    const day = d.getDay();
    if (day !== 0 && day !== 6) weekdays += 1;
  }
  return weekdays;
}

function formatEstimatedEndTime(nowMs: number, remainingSec: number): string {
  const end = new Date(nowMs + Math.max(0, remainingSec) * 1000);
  return `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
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
  const surface = useWidgetSurface();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const notifiedEndRef = useRef<number | null>(null);

  const effectiveMode = data.mode === 'date' ? 'date' : 'timer';
  const isRunning = effectiveMode === 'timer' && data.status === 'running' && typeof data.endTime === 'number';
  const totalSec = Math.max(60, data.durationSec ?? 1500);
  const remainingSec = getEffectiveRemainingSec(data, nowMs);
  const accent = data.accentColor || MAC_BLUE;
  const isWide = widthCells >= 2 && heightCells === 1;
  const isLarge = widthCells >= 2 && heightCells >= 2;
  const isDarkSurface = surface.isDark;

  useEffect(() => {
    if (preview) return;
    if (isRunning) {
      setNowMs(Date.now());
      const id = window.setInterval(() => setNowMs(Date.now()), 500);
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

  const handleSelectPreset = (e: React.MouseEvent, minutes: number) => {
    e.stopPropagation();
    if (preview || !onUpdate) return;
    const sec = minutes * 60;
    onUpdate({
      durationSec: sec,
      remainingSec: sec,
      status: 'idle',
      endTime: null,
    });
  };

  const cardStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  const primaryTextClass = isDarkSurface ? 'text-white' : 'text-[#1d1d1f]';
  const mutedTextClass = isDarkSurface ? 'text-white/55' : 'text-[#8e8e93]';
  const accentForeground =
    isDarkSurface && accent.toLowerCase() === MAC_BLUE ? MAC_BLUE_DARK : accent;

  if (effectiveMode === 'date') {
    const targetStr = data.targetDate || getOffsetDateString(30);
    const diffDays = computeDaysDiff(targetStr, new Date(nowMs));
    const displayNum = Math.abs(diffDays);
    const digits = String(displayNum).length;
    const statusLabel =
      diffDays > 0 ? t.countdownDaysLeft : diffDays === 0 ? t.countdownToday : t.countdownDaysPassed;
    const dividerColor = isDarkSurface ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';
    const fullHumanDate = formatHumanTargetDate(targetStr, lang, false);
    const compactHumanDate = formatHumanTargetDate(targetStr, lang, true);
    const shortUnit = lang === 'zh-CN' ? '天' : 'd';

    if (isLarge) {
      const largeNumSize =
        digits >= 4 ? 'text-[6.8vmin]' : digits === 3 ? 'text-[8.4vmin]' : 'text-[10.4vmin]';
      const weeks = Math.floor(displayNum / 7);
      const remDays = displayNum % 7;
      const weeksLabel =
        lang === 'zh-CN'
          ? weeks > 0
            ? `${weeks} 周 ${remDays} 天`
            : `${remDays} 天`
          : weeks > 0
          ? `${weeks}w ${remDays}d`
          : `${remDays}d`;
      const approxWeekdays = countApproxWeekdays(new Date(nowMs), diffDays);
      const remainingHours = displayNum * 24;
      const trackBg = isDarkSurface ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.07)';
      const progressPct =
        diffDays <= 0 ? 100 : Math.max(8, Math.min(96, Math.round((1 - Math.min(displayNum, 90) / 90) * 100)));
      const targetWeekday = fullHumanDate.split(' ').pop() || '';

      return (
        <div
          onClick={onOpenModal}
          className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[2.4vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
          style={cardStyle}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="inline-flex min-w-0 items-center gap-[0.6vmin] text-[1.5vmin] font-semibold"
              style={{ color: accentForeground }}
            >
              <CalendarDays className="h-[1.65vmin] w-[1.65vmin] shrink-0" />
              <span className="truncate">{data.title || t.countdownDefaultDateTitle}</span>
            </div>
            <span className={`shrink-0 text-[1.35vmin] font-medium tabular-nums ${mutedTextClass}`}>
              {compactHumanDate}
            </span>
          </div>

          <div className="flex items-center justify-between gap-[1.5vmin] my-auto">
            {diffDays === 0 ? (
              <span
                className="text-[4.8vmin] font-bold tracking-tight"
                style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
              >
                {t.countdownToday}
              </span>
            ) : (
              <>
                <div className="flex items-baseline gap-[0.6vmin]">
                  <span
                    className={`${largeNumSize} font-bold leading-[0.85] tabular-nums tracking-[-0.05em]`}
                    style={{ fontFamily: MAC_ROUNDED_FONT, color: accentForeground }}
                  >
                    {displayNum}
                  </span>
                  <span className={`text-[2.1vmin] font-semibold ${mutedTextClass}`}>{shortUnit}</span>
                </div>
                <div className={`flex flex-col items-end text-right gap-[0.35vmin] text-[1.35vmin] ${mutedTextClass}`}>
                  <span className={`font-semibold text-[1.45vmin] ${primaryTextClass}`}>
                    {statusLabel}
                  </span>
                  <span className="tabular-nums">{weeksLabel}</span>
                  <span className="tabular-nums">
                    {lang === 'zh-CN' ? `约 ${approxWeekdays} 工作日` : `~${approxWeekdays} workdays`}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="space-y-[1.1vmin]">
            <div className="h-[0.55vmin] w-full overflow-hidden rounded-full" style={{ backgroundColor: trackBg }}>
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${progressPct}%`, backgroundColor: accentForeground }}
              />
            </div>
            <div
              className="grid grid-cols-3 gap-1 pt-[0.9vmin] text-center"
              style={{ borderTop: `1px solid ${dividerColor}` }}
            >
              <div>
                <div className={`text-[1.15vmin] ${mutedTextClass}`}>
                  {lang === 'zh-CN' ? '剩余小时' : 'Hours'}
                </div>
                <div className="text-[1.45vmin] font-semibold tabular-nums mt-[0.15vmin]">
                  {remainingHours}h
                </div>
              </div>
              <div>
                <div className={`text-[1.15vmin] ${mutedTextClass}`}>
                  {lang === 'zh-CN' ? '折合周数' : 'Weeks'}
                </div>
                <div
                  className="text-[1.45vmin] font-semibold tabular-nums mt-[0.15vmin]"
                  style={{ color: accentForeground }}
                >
                  {weeksLabel}
                </div>
              </div>
              <div>
                <div className={`text-[1.15vmin] ${mutedTextClass}`}>
                  {lang === 'zh-CN' ? '目标星期' : 'Weekday'}
                </div>
                <div className="text-[1.45vmin] font-semibold tabular-nums mt-[0.15vmin]">
                  {targetWeekday}
                </div>
              </div>
            </div>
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

  const progress = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const isDirty = remainingSec < totalSec;
  const formattedTimer = formatMMSS(remainingSec);
  const timerHasHours = formattedTimer.split(':').length >= 3;
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - progress);
  const trackStroke = isDarkSurface ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
  const dividerColor = isDarkSurface ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';
  const secondaryPillClass = isDarkSurface
    ? 'bg-white/12 text-white hover:bg-white/20'
    : 'bg-black/6 text-[#1d1d1f] hover:bg-black/10';
  const presetInactiveClass = isDarkSurface
    ? 'bg-white/8 text-white/65 hover:bg-white/14'
    : 'bg-black/[0.045] text-[#6e6e73] hover:bg-black/[0.08]';
  const ringStroke = accentForeground;
  const estimatedEnd = formatEstimatedEndTime(nowMs, remainingSec);

  if (isLarge) {
    const largeTimerSize = timerHasHours ? 'text-[2.6vmin]' : 'text-[3.3vmin]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[2.4vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-[0.65vmin]">
            <Timer className="h-[1.7vmin] w-[1.7vmin] shrink-0" style={{ color: ringStroke }} />
            <span className="truncate text-[1.55vmin] font-semibold tracking-tight">
              {data.title || t.countdownDefaultTimerTitle}
            </span>
          </div>
          <span className={`shrink-0 text-[1.3vmin] font-medium tabular-nums ${mutedTextClass}`}>
            {Math.round(totalSec / 60)} {t.countdownMinutes}
          </span>
        </div>

        <div className="my-auto flex w-full items-center justify-between gap-[1.8vmin]">
          <div className="relative flex h-[15.5vmin] w-[15.5vmin] shrink-0 items-center justify-center">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle cx="50" cy="50" r={ringRadius} fill="none" stroke={trackStroke} strokeWidth="5.2" />
              <circle
                cx="50"
                cy="50"
                r={ringRadius}
                fill="none"
                stroke={ringStroke}
                strokeWidth="5.2"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <div className="absolute flex flex-col items-center text-center">
              <span
                className={`${largeTimerSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
                style={{ fontFamily: MAC_ROUNDED_FONT }}
              >
                {formattedTimer}
              </span>
              <span className={`mt-[0.45vmin] text-[1.15vmin] font-medium ${mutedTextClass}`}>
                {isRunning ? (lang === 'zh-CN' ? '专注中' : 'Running') : (lang === 'zh-CN' ? '准备就绪' : 'Ready')}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-[0.9vmin]">
            <div className={`text-[1.2vmin] font-medium ${mutedTextClass}`}>
              {lang === 'zh-CN' ? '快捷时长' : 'Quick Presets'}
            </div>
            <div className="grid grid-cols-2 gap-[0.7vmin]">
              {TIMER_PRESETS_MIN.map((min) => {
                const active = totalSec === min * 60;
                return (
                  <button
                    key={min}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => handleSelectPreset(e, min)}
                    style={active ? { backgroundColor: accent, color: '#ffffff' } : undefined}
                    className={`rounded-[1.1vmin] py-[0.65vmin] text-[1.35vmin] font-semibold tabular-nums transition active:scale-95 cursor-pointer ${
                      active ? 'shadow-sm' : presetInactiveClass
                    }`}
                  >
                    {min}m
                  </button>
                );
              })}
            </div>
            <div className={`text-[1.2vmin] font-medium tabular-nums ${mutedTextClass}`}>
              {lang === 'zh-CN' ? `预计 ${estimatedEnd} 结束` : `Ends at ${estimatedEnd}`}
            </div>
          </div>
        </div>

        <div className="flex w-full items-center gap-[1vmin]">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleTimer}
            aria-label={isRunning ? t.countdownPause : t.countdownStart}
            style={{ backgroundColor: accent, color: '#ffffff' }}
            className="flex-1 inline-flex items-center justify-center gap-[0.6vmin] rounded-full py-[0.95vmin] text-[1.45vmin] font-semibold shadow-sm transition active:scale-95 hover:opacity-92 cursor-pointer"
          >
            {isRunning ? (
              <>
                <Pause className="h-[1.55vmin] w-[1.55vmin]" />
                <span>{t.countdownPause}</span>
              </>
            ) : (
              <>
                <Play className="h-[1.55vmin] w-[1.55vmin]" />
                <span>{isDirty ? t.countdownResume : t.countdownStart}</span>
              </>
            )}
          </button>
          {isDirty && !isRunning && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleResetTimer}
              className={`rounded-full px-[1.8vmin] py-[0.95vmin] text-[1.4vmin] font-medium transition active:scale-95 cursor-pointer ${secondaryPillClass}`}
            >
              {t.countdownReset}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isWide) {
    const wideTimerSize = timerHasHours ? 'text-[3.9vmin]' : 'text-[5.2vmin]';
    return (
      <div
        onClick={onOpenModal}
        className={`relative flex h-full w-full items-center gap-[2.6vmin] ${MAC_WIDGET_RADIUS_CLASS} px-[3vmin] py-[2vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
        style={cardStyle}
      >
        <div className="min-w-[38%] shrink-0 flex flex-col items-center justify-center gap-[0.9vmin]">
          <div
            className={`${wideTimerSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
            style={{ fontFamily: MAC_ROUNDED_FONT, color: ringStroke }}
          >
            {formattedTimer}
          </div>
          <div
            className="h-[0.5vmin] w-[82%] overflow-hidden rounded-full"
            style={{ backgroundColor: trackStroke }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: ringStroke }}
            />
          </div>
        </div>

        <div
          aria-hidden="true"
          className="h-[58%] w-px shrink-0 rounded-full"
          style={{ backgroundColor: dividerColor }}
        />

        <div className="min-w-0 flex-1 flex flex-col justify-center gap-[1vmin]">
          <div className="min-w-0">
            <div
              className="text-[1.45vmin] font-semibold leading-tight"
              style={{ color: ringStroke }}
            >
              {isRunning ? (lang === 'zh-CN' ? '专注中' : 'Running') : t.countdownTimerMode}
            </div>
            <div className="mt-[0.2vmin] truncate text-[2.2vmin] font-semibold leading-tight tracking-tight">
              {data.title || t.countdownDefaultTimerTitle}
            </div>
          </div>

          <div className="flex items-center gap-[0.8vmin]">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleToggleTimer}
              style={{ backgroundColor: accent, color: '#ffffff' }}
              className="inline-flex items-center gap-[0.5vmin] rounded-full px-[1.9vmin] py-[0.7vmin] text-[1.4vmin] font-semibold shadow-sm transition active:scale-95 hover:opacity-92 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Pause className="h-[1.45vmin] w-[1.45vmin]" />
                  <span>{t.countdownPause}</span>
                </>
              ) : (
                <>
                  <Play className="h-[1.45vmin] w-[1.45vmin]" />
                  <span>{isDirty ? t.countdownResume : t.countdownStart}</span>
                </>
              )}
            </button>
            {isDirty && !isRunning && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleResetTimer}
                className={`rounded-full px-[1.5vmin] py-[0.7vmin] text-[1.35vmin] font-medium transition active:scale-95 cursor-pointer ${secondaryPillClass}`}
              >
                {t.countdownReset}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const smallTimerSize = timerHasHours ? 'text-[1.95vmin]' : 'text-[2.45vmin]';
  return (
    <div
      onClick={onOpenModal}
      className={`relative flex h-full w-full flex-col items-center justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[1.5vmin] py-[1.4vmin] cursor-pointer select-none overflow-hidden ${primaryTextClass}`}
      style={cardStyle}
    >
      <div className="flex w-full items-center justify-between gap-1 px-[0.2vmin]">
        <span className="truncate text-[1.45vmin] font-semibold tracking-tight">
          {data.title || t.countdownDefaultTimerTitle}
        </span>
        {isDirty && !isRunning ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleResetTimer}
            className="shrink-0 text-[1.2vmin] font-semibold transition hover:opacity-75 cursor-pointer"
            style={{ color: ringStroke }}
          >
            {t.countdownReset}
          </button>
        ) : (
          <span
            className="h-[0.75vmin] w-[0.75vmin] shrink-0 rounded-full"
            style={{ backgroundColor: ringStroke }}
          />
        )}
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleToggleTimer}
        role="button"
        tabIndex={0}
        aria-label={isRunning ? t.countdownPause : t.countdownStart}
        className="relative my-auto flex h-[74%] aspect-square items-center justify-center rounded-full transition active:scale-95 cursor-pointer"
      >
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={ringRadius} fill="none" stroke={trackStroke} strokeWidth="5.5" />
          <circle
            cx="50"
            cy="50"
            r={ringRadius}
            fill="none"
            stroke={ringStroke}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <div className="absolute flex flex-col items-center text-center">
          <span
            className={`${smallTimerSize} font-bold leading-none tabular-nums tracking-[-0.04em]`}
            style={{ fontFamily: MAC_ROUNDED_FONT }}
          >
            {formattedTimer}
          </span>
          <span className={`mt-[0.4vmin] text-[1.1vmin] font-medium ${mutedTextClass}`}>
            {isRunning ? (lang === 'zh-CN' ? '点击暂停' : 'Pause') : (lang === 'zh-CN' ? '轻触开始' : 'Tap')}
          </span>
        </div>
      </div>

      <div className="h-[0.2vmin]" />
    </div>
  );
};
