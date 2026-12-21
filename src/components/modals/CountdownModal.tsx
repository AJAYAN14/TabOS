import React, { useEffect, useState } from 'react';
import { CalendarDays, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { CountdownMode, CountdownWidgetData } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MacSegmentedControl, Modal, macFieldClass } from '../ui/Modal';
import { MacDatePicker } from '../ui/MacPickers';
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
  const systemDark = useSystemDark();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customMinutes, setCustomMinutes] = useState('');

  const effectiveMode: 'date' | 'timer' = data?.mode === 'date' ? 'date' : 'timer';
  const isRunning =
    open &&
    effectiveMode === 'timer' &&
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

  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

  const switchMode = (nextMode: CountdownMode) => {
    if (nextMode === effectiveMode) return;
    if (nextMode === 'date') {
      onUpdate({
        mode: 'date',
        title:
          data.title === t.countdownDefaultTimerTitle ||
          data.title === t.countdownDefaultStopwatchTitle
            ? t.countdownDefaultDateTitle
            : data.title,
        targetDate: data.targetDate || getOffsetDateString(30),
        status: 'idle',
        endTime: null,
        stopwatchStartMs: null,
      });
    } else {
      const dur = data.durationSec ?? 1500;
      onUpdate({
        mode: 'timer',
        title:
          data.title === t.countdownDefaultDateTitle ||
          data.title === t.countdownDefaultStopwatchTitle
            ? t.countdownDefaultTimerTitle
            : data.title,
        durationSec: dur,
        remainingSec: dur,
        status: 'idle',
        endTime: null,
        stopwatchStartMs: null,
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
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[480px]"
      bodyClassName="p-0"
      headerCenter={
        <MacSegmentedControl<CountdownMode>
          dark={systemDark}
          value={effectiveMode}
          onChange={switchMode}
          className="min-w-[200px]"
          options={[
            { id: 'date', label: t.countdownDateMode, icon: <CalendarDays className="h-3.5 w-3.5" /> },
            { id: 'timer', label: t.countdownTimerMode, icon: <Timer className="h-3.5 w-3.5" /> },
          ]}
        />
      }
    >
      <div className="mx-auto flex w-full flex-col pt-4">
        <div className="px-5 pb-4">
          <div
            className="relative flex flex-col items-center justify-center rounded-[18px] px-6 py-6 text-white shadow-md"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, color-mix(in srgb, ${accent} 76%, #111827) 100%)`,
            }}
          >
            {effectiveMode === 'date' ? (
              <>
                <span className="text-xs font-medium opacity-85">
                  {data.title || t.countdownDefaultDateTitle}
                </span>
                <div className="mt-2 flex items-baseline gap-2">
                  {diffDays === 0 ? (
                    <span className="text-4xl font-semibold">{t.countdownToday}</span>
                  ) : (
                    <>
                      <span className="text-6xl font-semibold leading-none tabular-nums">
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
                  <span className="absolute text-3xl font-semibold tabular-nums tracking-tight">
                    {formatMMSS(remainingSec)}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleTimer}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#1f2937] shadow hover:bg-white/95 active:scale-[0.97] transition cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-4 py-2 text-xs font-medium text-white hover:bg-white/28 active:scale-[0.97] transition cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t.countdownReset}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="space-y-4 px-5 pb-5">
          <div>
            <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>{t.title}</label>
            <input
              type="text"
              value={data.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              placeholder={
                effectiveMode === 'date' ? t.countdownDefaultDateTitle : t.countdownDefaultTimerTitle
              }
              className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
            />
          </div>

          {effectiveMode === 'date' ? (
            <div className="space-y-2.5">
              <label className={`block text-[11.5px] font-medium ${labelClass}`}>
                {t.countdownTargetDate}
              </label>
              <MacDatePicker
                value={targetStr}
                onChange={(next) => {
                  if (next) onUpdate({ targetDate: next });
                }}
                dark={systemDark}
                size="md"
                variant="bordered"
                className="w-full !justify-start"
                ariaLabel={t.countdownTargetDate}
              />
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className={`text-[11.5px] ${labelClass}`}>{t.countdownQuickDates}:</span>
                {[
                  { label: t.countdownIn7Days, value: getOffsetDateString(7) },
                  { label: t.countdownIn30Days, value: getOffsetDateString(30) },
                  { label: t.countdownYearEnd, value: getYearEndDateString() },
                ].map((preset) => {
                  const active = targetStr === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onUpdate({ targetDate: preset.value })}
                      className={`rounded-full px-3 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
                        active
                          ? systemDark
                            ? 'bg-[#0a84ff] text-white'
                            : 'bg-[#007aff] text-white'
                          : systemDark
                          ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                          : 'bg-black/[0.06] text-[#3a3a3c] hover:bg-black/[0.1]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label className={`block text-[11.5px] font-medium ${labelClass}`}>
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
                      className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
                        active
                          ? systemDark
                            ? 'bg-[#0a84ff] text-white'
                            : 'bg-[#007aff] text-white'
                          : systemDark
                          ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                          : 'bg-black/[0.06] text-[#3a3a3c] hover:bg-black/[0.1]'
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
                    className={`w-24 rounded-full px-3 py-1 text-[12px] ${macFieldClass(systemDark)}`}
                  />
                </form>
              </div>
            </div>
          )}

          <div>
            <label className={`mb-2 block text-[11.5px] font-medium ${labelClass}`}>
              {t.countdownAccentColor}
            </label>
            <div className="flex items-center gap-2.5">
              {COUNTDOWN_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => onUpdate({ accentColor: color })}
                  aria-label={color}
                  className={`h-6 w-6 rounded-full transition active:scale-95 cursor-pointer ${
                    accent === color
                      ? systemDark
                        ? 'ring-2 ring-offset-2 ring-offset-[#1e1e22] ring-[#0a84ff] scale-110'
                        : 'ring-2 ring-offset-2 ring-offset-[#f5f5f7] ring-[#007aff] scale-110'
                      : 'hover:scale-105'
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
