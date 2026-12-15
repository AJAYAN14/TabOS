import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { CountdownWidgetData } from '../../types';
import { useT } from '../../i18n';
import { notifyWeb } from '../../platform/browser';

export const COUNTDOWN_COLORS = [
  '#6946ff',
  '#4C89E5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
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

interface CountdownWidgetProps {
  data: CountdownWidgetData;
  widthCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<CountdownWidgetData>) => void;
  onOpenModal?: () => void;
}

export const CountdownWidget: React.FC<CountdownWidgetProps> = ({
  data,
  widthCells = 1,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const notifiedEndRef = useRef<number | null>(null);

  const isRunning = data.mode === 'timer' && data.status === 'running' && typeof data.endTime === 'number';
  const totalSec = Math.max(60, data.durationSec ?? 1500);
  const remainingSec = getEffectiveRemainingSec(data, nowMs);
  const accent = data.accentColor || COUNTDOWN_COLORS[0];
  const isWide = widthCells >= 2;

  useEffect(() => {
    if (preview) return;
    if (isRunning) {
      setNowMs(Date.now());
      const id = window.setInterval(() => setNowMs(Date.now()), 500);
      return () => window.clearInterval(id);
    }
    if (data.mode === 'date') {
      const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
      return () => window.clearInterval(id);
    }
  }, [isRunning, data.mode, preview]);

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

  if (data.mode === 'date') {
    const targetStr = data.targetDate || getOffsetDateString(30);
    const diffDays = computeDaysDiff(targetStr, new Date(nowMs));
    const displayNum = Math.abs(diffDays);
    const statusLabel =
      diffDays > 0 ? t.countdownDaysLeft : diffDays === 0 ? t.countdownToday : t.countdownDaysPassed;

    if (isWide) {
      return (
        <div
          onClick={onOpenModal}
          className="relative flex h-full w-full items-center justify-between gap-[2vmin] rounded-[3vmin] px-[2.8vmin] py-[2vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)] overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${accent} 0%, color-mix(in srgb, ${accent} 78%, #111827) 100%)`,
          }}
        >
          <div className="min-w-0 flex-1 flex flex-col justify-center gap-[0.8vmin]">
            <div className="inline-flex w-fit items-center gap-[0.6vmin] rounded-full bg-white/18 px-[1.2vmin] py-[0.35vmin] text-[1.35vmin] font-medium">
              <CalendarDays className="h-[1.5vmin] w-[1.5vmin]" />
              <span>{t.countdownDateMode}</span>
            </div>
            <div className="truncate text-[2.2vmin] font-semibold leading-tight">
              {data.title || t.countdownDefaultDateTitle}
            </div>
            <div className="text-[1.45vmin] opacity-80">{targetStr}</div>
          </div>

          <div className="shrink-0 flex flex-col items-end justify-center">
            {diffDays === 0 ? (
              <span className="text-[3.2vmin] font-semibold tracking-tight">{t.countdownToday}</span>
            ) : (
              <>
                <span
                  className="text-[6.2vmin] font-light leading-none tabular-nums"
                  style={{ fontFamily: '"Barlow", sans-serif' }}
                >
                  {displayNum}
                </span>
                <span className="mt-[0.5vmin] text-[1.45vmin] font-medium opacity-85">
                  {statusLabel}
                </span>
              </>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full flex-col items-center justify-between rounded-[3vmin] px-[1.8vmin] py-[1.8vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)] overflow-hidden"
        style={{
          background: `linear-gradient(145deg, ${accent} 0%, color-mix(in srgb, ${accent} 76%, #111827) 100%)`,
        }}
      >
        <div className="w-full truncate text-center text-[1.55vmin] font-medium opacity-95">
          {data.title || t.countdownDefaultDateTitle}
        </div>

        <div className="flex flex-col items-center justify-center">
          {diffDays === 0 ? (
            <span className="text-[2.4vmin] font-semibold">{t.countdownToday}</span>
          ) : (
            <div className="flex items-baseline gap-[0.5vmin]">
              <span
                className="text-[5.2vmin] font-light leading-none tabular-nums"
                style={{ fontFamily: '"Barlow", sans-serif' }}
              >
                {displayNum}
              </span>
              <span className="text-[1.4vmin] font-medium opacity-85">{statusLabel}</span>
            </div>
          )}
        </div>

        <div className="text-[1.25vmin] opacity-75">{targetStr}</div>
      </div>
    );
  }

  const progress = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - progress);

  if (isWide) {
    return (
      <div
        onClick={onOpenModal}
        className="relative flex h-full w-full items-center justify-between gap-[2vmin] rounded-[3vmin] px-[2.8vmin] py-[2vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)] overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${accent} 0%, color-mix(in srgb, ${accent} 78%, #111827) 100%)`,
        }}
      >
        <div className="min-w-0 flex-1 flex flex-col justify-center gap-[0.7vmin]">
          <div className="flex items-center gap-[0.8vmin]">
            <Timer className="h-[1.7vmin] w-[1.7vmin] shrink-0 opacity-85" />
            <span className="truncate text-[1.75vmin] font-medium opacity-95">
              {data.title || t.countdownDefaultTimerTitle}
            </span>
          </div>
          <div
            className="text-[5.2vmin] font-light leading-none tabular-nums tracking-tight"
            style={{ fontFamily: '"Barlow", sans-serif' }}
          >
            {formatMMSS(remainingSec)}
          </div>
          <div className="h-[0.55vmin] w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-300"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-[1vmin]">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleTimer}
            aria-label={isRunning ? t.countdownPause : t.countdownStart}
            className="flex h-[5.2vmin] w-[5.2vmin] min-h-[34px] min-w-[34px] items-center justify-center rounded-full bg-white text-[#1f2937] shadow hover:scale-105 transition cursor-pointer"
          >
            {isRunning ? (
              <Pause className="h-[2.2vmin] w-[2.2vmin]" />
            ) : (
              <Play className="h-[2.2vmin] w-[2.2vmin] translate-x-[1px]" />
            )}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleResetTimer}
            aria-label={t.countdownReset}
            className="flex h-[4.2vmin] w-[4.2vmin] min-h-[28px] min-w-[28px] items-center justify-center rounded-full bg-white/18 text-white hover:bg-white/28 transition cursor-pointer"
          >
            <RotateCcw className="h-[1.8vmin] w-[1.8vmin]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className="relative flex h-full w-full flex-col items-center justify-center rounded-[3vmin] p-[1.4vmin] text-white cursor-pointer select-none shadow-[0_14px_34px_rgba(0,0,0,0.2)] overflow-hidden"
      style={{
        background: `linear-gradient(145deg, ${accent} 0%, color-mix(in srgb, ${accent} 76%, #111827) 100%)`,
      }}
    >
      <div className="relative flex h-[78%] w-[78%] items-center justify-center">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={ringRadius}
            fill="none"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="6"
          />
          <circle
            cx="50"
            cy="50"
            r={ringRadius}
            fill="none"
            stroke="#ffffff"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-[2.7vmin] font-light leading-none tabular-nums"
            style={{ fontFamily: '"Barlow", sans-serif' }}
          >
            {formatMMSS(remainingSec)}
          </span>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleTimer}
            aria-label={isRunning ? t.countdownPause : t.countdownStart}
            className="mt-[0.8vmin] flex h-[3.2vmin] w-[3.2vmin] min-h-[22px] min-w-[22px] items-center justify-center rounded-full bg-white/22 hover:bg-white/35 transition cursor-pointer"
          >
            {isRunning ? (
              <Pause className="h-[1.5vmin] w-[1.5vmin]" />
            ) : (
              <Play className="h-[1.5vmin] w-[1.5vmin] translate-x-[0.5px]" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
