import React, { useEffect, useState } from 'react';
import { CalendarDays, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import type { CountdownMode, CountdownWidgetData } from '../../types';
import { useT } from '../../i18n';
import { Modal } from '../ui/Modal';
import {
  COUNTDOWN_COLORS,
  computeDaysDiff,
  formatMMSS,
  getEffectiveRemainingSec,
  getOffsetDateString,
  getYearEndDateString,
} from '../widgets/CountdownWidget';

const TIMER_PRESETS_MIN = [5, 15, 25, 45];

interface CountdownModalProps {
  open: boolean;
  data: CountdownWidgetData | null;
  onUpdate: (patch: Partial<CountdownWidgetData>) => void;
  onClose: () => void;
}

export const CountdownModal: React.FC<CountdownModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customMinutes, setCustomMinutes] = useState('');

  const isRunning =
    open &&
    data?.mode === 'timer' &&
    data?.status === 'running' &&
    typeof data?.endTime === 'number';

  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    if (!isRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [open, isRunning]);

  if (!open || !data) return null;

  const accent = data.accentColor || COUNTDOWN_COLORS[0];
  const totalSec = Math.max(60, data.durationSec ?? 1500);
  const remainingSec = getEffectiveRemainingSec(data, nowMs);
  const targetStr = data.targetDate || getOffsetDateString(30);
  const diffDays = computeDaysDiff(targetStr, new Date(nowMs));
  const progress = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const ringR = 54;
  const ringC = 2 * Math.PI * ringR;

  const switchMode = (nextMode: CountdownMode) => {
    if (nextMode === data.mode) return;
    if (nextMode === 'date') {
      onUpdate({
        mode: 'date',
        title:
          data.title === t.countdownDefaultTimerTitle ? t.countdownDefaultDateTitle : data.title,
        targetDate: data.targetDate || getOffsetDateString(30),
        status: 'idle',
        endTime: null,
      });
    } else {
      const dur = data.durationSec ?? 1500;
      onUpdate({
        mode: 'timer',
        title:
          data.title === t.countdownDefaultDateTitle ? t.countdownDefaultTimerTitle : data.title,
        durationSec: dur,
        remainingSec: dur,
        status: 'idle',
        endTime: null,
      });
    }
  };

  const applyTimerMinutes = (minutes: number) => {
    const safeMin = Math.max(1, Math.min(180, Math.round(minutes)));
    const sec = safeMin * 60;
    onUpdate({
      durationSec: sec,
      remainingSec: sec,
      status: 'idle',
      endTime: null,
    });
  };

  const handleToggleTimer = () => {
    if (isRunning) {
      onUpdate({ status: 'paused', remainingSec, endTime: null });
    } else {
      const baseSec = remainingSec > 0 ? remainingSec : totalSec;
      onUpdate({
        status: 'running',
        remainingSec: baseSec,
        endTime: Date.now() + baseSec * 1000,
      });
    }
  };

  const handleResetTimer = () => {
    onUpdate({ status: 'idle', remainingSec: totalSec, endTime: null });
  };

  return (
    <Modal open={open} onClose={onClose} hideHeader maxWidthClass="max-w-[480px]" bodyClassName="p-0">
      <div className="flex flex-col bg-[#f9faff] text-[#363636]">
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <div className="inline-flex rounded-full bg-slate-200/75 p-1">
            {(
              [
                { id: 'date', label: t.countdownDateMode, icon: CalendarDays },
                { id: 'timer', label: t.countdownTimerMode, icon: Timer },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = data.mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
                    active ? 'bg-white text-[#6946ff] shadow-sm' : 'text-[#555b70] hover:text-[#363636]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 pb-4">
          <div
            className="relative flex flex-col items-center justify-center rounded-2xl px-6 py-6 text-white shadow-md"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, color-mix(in srgb, ${accent} 76%, #111827) 100%)`,
            }}
          >
            {data.mode === 'date' ? (
              <>
                <span className="text-xs font-medium opacity-85">
                  {data.title || t.countdownDefaultDateTitle}
                </span>
                <div className="mt-2 flex items-baseline gap-2">
                  {diffDays === 0 ? (
                    <span className="text-4xl font-semibold">{t.countdownToday}</span>
                  ) : (
                    <>
                      <span
                        className="text-6xl font-light leading-none tabular-nums"
                        style={{ fontFamily: '"Barlow", sans-serif' }}
                      >
                        {Math.abs(diffDays)}
                      </span>
                      <span className="text-sm font-medium opacity-90">
                        {diffDays > 0 ? t.countdownDaysLeft : t.countdownDaysPassed}
                      </span>
                    </>
                  )}
                </div>
                <span className="mt-2 text-xs opacity-75">{targetStr}</span>
              </>
            ) : (
              <>
                <div className="relative flex h-36 w-36 items-center justify-center">
                  <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
                    <circle
                      cx="64"
                      cy="64"
                      r={ringR}
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="7"
                    />
                    <circle
                      cx="64"
                      cy="64"
                      r={ringR}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={ringC}
                      strokeDashoffset={ringC * (1 - progress)}
                      className="transition-[stroke-dashoffset] duration-300"
                    />
                  </svg>
                  <span
                    className="absolute text-3xl font-light tabular-nums tracking-tight"
                    style={{ fontFamily: '"Barlow", sans-serif' }}
                  >
                    {formatMMSS(remainingSec)}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleTimer}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#1f2937] shadow hover:bg-white/95 transition cursor-pointer"
                  >
                    {isRunning ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>{t.countdownPause}</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>{data.status === 'paused' ? t.countdownResume : t.countdownStart}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetTimer}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-4 py-2 text-xs font-medium text-white hover:bg-white/28 transition cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t.countdownReset}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="space-y-4 px-6 pb-6">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#555b70]">{t.title}</label>
            <input
              type="text"
              value={data.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              placeholder={
                data.mode === 'date' ? t.countdownDefaultDateTitle : t.countdownDefaultTimerTitle
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
            />
          </div>

          {data.mode === 'date' ? (
            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-[#555b70]">
                {t.countdownTargetDate}
              </label>
              <input
                type="date"
                value={targetStr}
                onChange={(e) => {
                  if (e.target.value) onUpdate({ targetDate: e.target.value });
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
              />
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-xs text-slate-400">{t.countdownQuickDates}:</span>
                {[
                  { label: t.countdownIn7Days, value: getOffsetDateString(7) },
                  { label: t.countdownIn30Days, value: getOffsetDateString(30) },
                  { label: t.countdownYearEnd, value: getYearEndDateString() },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdate({ targetDate: preset.value })}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      targetStr === preset.value
                        ? 'bg-[#6946ff] text-white'
                        : 'bg-slate-200/70 text-[#555b70] hover:bg-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-[#555b70]">
                {t.countdownDuration}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {TIMER_PRESETS_MIN.map((min) => {
                  const active = totalSec === min * 60;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => applyTimerMinutes(min)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[#6946ff] text-white'
                          : 'bg-slate-200/70 text-[#555b70] hover:bg-slate-200'
                      }`}
                    >
                      {min} {t.countdownMinutes}
                    </button>
                  );
                })}
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(customMinutes);
                    if (!Number.isNaN(parsed) && parsed > 0) {
                      applyTimerMinutes(parsed);
                      setCustomMinutes('');
                    }
                  }}
                >
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                    placeholder={t.countdownCustomMinutes}
                    className="w-24 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-[#363636] outline-none focus:border-[#6946ff]"
                  />
                </form>
              </div>
            </div>
          )}

          <div>
            <label className="mb-2 block text-xs font-medium text-[#555b70]">
              {t.countdownAccentColor}
            </label>
            <div className="flex items-center gap-2.5">
              {COUNTDOWN_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => onUpdate({ accentColor: color })}
                  aria-label={color}
                  className={`h-7 w-7 rounded-full transition cursor-pointer ${
                    accent === color ? 'ring-2 ring-offset-2 ring-[#6946ff] scale-110' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
