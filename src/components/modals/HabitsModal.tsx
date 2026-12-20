import React, { useEffect, useState } from 'react';
import { Check, Minus, Pencil, Plus } from 'lucide-react';
import type { HabitItem, HabitReminder, HabitTimeframe } from '../../types';
import { HABIT_COLORS, HABIT_ICONS } from '../../data/presets';
import { useAppStore, uid } from '../../store/useAppStore';
import { requestNotificationPermission } from '../../platform/browser';
import { getLocalDateKey } from '../../engine/todo';
import { useT } from '../../i18n';
import { MacSegmentedControl, MacTrafficLights, macFieldClass } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getHabitModalRadius = () => getViewportVminPx(3);

const WEEKDAY_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_ZH = ['一', '二', '三', '四', '五', '六', '日'];

interface HabitFormDraft {
  mode: 'create' | 'edit';
  id?: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  timeframe: HabitTimeframe;
  dayPeriod: number;
  weekDays: number[];
  monthDays: number[];
  reminders: HabitReminder[];
}

const ReminderTimeRow: React.FC<{
  reminder: HabitReminder;
  timeFormat: 12 | 24;
  dark: boolean;
  onChange: (next: HabitReminder) => void;
}> = ({ reminder, timeFormat, dark, onChange }) => {
  const isPM = reminder.hours >= 12;
  const displayH =
    timeFormat === 12 ? (reminder.hours % 12 === 0 ? 12 : reminder.hours % 12) : reminder.hours;

  const [hourInput, setHourInput] = useState(() => String(displayH).padStart(2, '0'));
  const [minInput, setMinInput] = useState(() => String(reminder.minutes).padStart(2, '0'));

  useEffect(() => {
    setHourInput(String(displayH).padStart(2, '0'));
  }, [displayH]);

  useEffect(() => {
    setMinInput(String(reminder.minutes).padStart(2, '0'));
  }, [reminder.minutes]);

  const commitHour = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const val = Number.isNaN(parsed) ? displayH : parsed;
    if (timeFormat === 12) {
      const clamped = Math.max(1, Math.min(12, val));
      const h24 = isPM ? (clamped === 12 ? 12 : clamped + 12) : clamped === 12 ? 0 : clamped;
      onChange({ ...reminder, hours: h24 });
      setHourInput(String(clamped).padStart(2, '0'));
    } else {
      const clamped = Math.max(0, Math.min(23, val));
      onChange({ ...reminder, hours: clamped });
      setHourInput(String(clamped).padStart(2, '0'));
    }
  };

  const commitMinute = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const clamped = Math.max(0, Math.min(59, Number.isNaN(parsed) ? reminder.minutes : parsed));
    onChange({ ...reminder, minutes: clamped });
    setMinInput(String(clamped).padStart(2, '0'));
  };

  const toggleAmPm = (pm: boolean) => {
    const base12 = reminder.hours % 12;
    onChange({ ...reminder, hours: pm ? base12 + 12 : base12 });
  };

  return (
    <div
      className={`flex items-center gap-2 rounded-xl px-3 py-2 ${
        dark ? 'bg-white/[0.07]' : 'bg-black/[0.05]'
      }`}
    >
      <input
        type="text"
        inputMode="numeric"
        maxLength={2}
        value={hourInput}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
          setHourInput(digits);
          if (digits.length === 2) commitHour(digits);
        }}
        onBlur={() => commitHour(hourInput)}
        className={`w-12 py-1 text-center text-[13px] tabular-nums ${macFieldClass(dark)}`}
      />
      <span className={`font-bold ${dark ? 'text-white/50' : 'text-[#8e8e93]'}`}>:</span>
      <input
        type="text"
        inputMode="numeric"
        maxLength={2}
        value={minInput}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
          setMinInput(digits);
          if (digits.length === 2) commitMinute(digits);
        }}
        onBlur={() => commitMinute(minInput)}
        className={`w-12 py-1 text-center text-[13px] tabular-nums ${macFieldClass(dark)}`}
      />
      {timeFormat === 12 && (
        <div
          className={`ml-2 flex rounded-lg p-0.5 text-xs ${
            dark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
          }`}
        >
          <button
            type="button"
            onClick={() => toggleAmPm(false)}
            className={`rounded-md px-2 py-1 cursor-pointer transition ${
              !isPM
                ? dark
                  ? 'bg-[#636366] text-white shadow-xs'
                  : 'bg-white text-[#1d1d1f] shadow-xs'
                : dark
                ? 'text-white/50'
                : 'text-[#6e6e73]'
            }`}
          >
            AM
          </button>
          <button
            type="button"
            onClick={() => toggleAmPm(true)}
            className={`rounded-md px-2 py-1 cursor-pointer transition ${
              isPM
                ? dark
                  ? 'bg-[#636366] text-white shadow-xs'
                  : 'bg-white text-[#1d1d1f] shadow-xs'
                : dark
                ? 'text-white/50'
                : 'text-[#6e6e73]'
            }`}
          >
            PM
          </button>
        </div>
      )}
    </div>
  );
};

interface HabitsModalProps {
  open: boolean;
  onClose: () => void;
}

export const HabitsModal: React.FC<HabitsModalProps> = ({ open, onClose }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const habits = useAppStore((s) => s.habits);
  const addHabit = useAppStore((s) => s.addHabit);
  const editHabit = useAppStore((s) => s.editHabit);
  const removeHabit = useAppStore((s) => s.removeHabit);
  const reorderHabits = useAppStore((s) => s.reorderHabits);
  const toggleHabitCheckIn = useAppStore((s) => s.toggleHabitCheckIn);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const todayKey = getLocalDateKey();

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<HabitFormDraft | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; schedule?: string }>({});
  const [notifDenied, setNotifDenied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getHabitModalRadius,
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
    if (!open) return;
    registerModal();
    setFullscreen(false);
    setDraft(null);
    setIconPickerOpen(false);
    setErrors({});
    setNotifDenied(false);
    return () => unregisterModal();
  }, [open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (iconPickerOpen) setIconPickerOpen(false);
      else if (draft) setDraft(null);
      else requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, iconPickerOpen, draft, requestClose]);

  if (!open) return null;

  const openCreate = () => {
    requestNotificationPermission().then((granted) => {
      setNotifDenied(!granted);
    });
    setErrors({});
    setDraft({
      mode: 'create',
      title: '',
      description: '',
      icon: HABIT_ICONS[0],
      color: HABIT_COLORS[0],
      timeframe: 'day',
      dayPeriod: 1,
      weekDays: [0, 1, 2, 3, 4],
      monthDays: [1],
      reminders: [{ id: uid('rem'), hours: 9, minutes: 0 }],
    });
  };

  const openEdit = (h: HabitItem) => {
    setErrors({});
    setDraft({
      mode: 'edit',
      id: h.id,
      title: h.title,
      description: h.description,
      icon: h.icon,
      color: h.color,
      timeframe: h.timeframe,
      dayPeriod: h.dayPeriod || 1,
      weekDays: [...h.weekDays],
      monthDays: [...h.monthDays],
      reminders: h.reminders.map((r) => ({ ...r })),
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const nextErr: { title?: string; schedule?: string } = {};
    if (!draft.title.trim()) {
      nextErr.title = lang === 'zh-CN' ? '请输入习惯名称' : 'Please enter habit name';
    }
    if (draft.timeframe === 'week' && draft.weekDays.length === 0) {
      nextErr.schedule = lang === 'zh-CN' ? '请至少选择一天' : 'Select at least one weekday';
    }
    if (draft.timeframe === 'month' && draft.monthDays.length === 0) {
      nextErr.schedule = lang === 'zh-CN' ? '请至少选择一个日期' : 'Select at least one day of month';
    }
    if (nextErr.title || nextErr.schedule) {
      setErrors(nextErr);
      return;
    }
    if (draft.reminders.length === 0) return;

    const payload = {
      title: draft.title.trim().slice(0, 25),
      description: draft.description.trim(),
      icon: draft.icon,
      color: draft.color,
      timeframe: draft.timeframe,
      dayPeriod: draft.dayPeriod,
      weekDays: draft.weekDays,
      monthDays: draft.monthDays,
      reminders: draft.reminders,
    };

    if (draft.mode === 'create') {
      addHabit(payload);
    } else if (draft.id) {
      editHabit(draft.id, payload);
    }
    setDraft(null);
  };

  const setReminderCount = (delta: number) => {
    if (!draft) return;
    const nextCount = Math.max(1, Math.min(10, draft.reminders.length + delta));
    if (nextCount > draft.reminders.length) {
      setDraft({
        ...draft,
        reminders: [...draft.reminders, { id: uid('rem'), hours: 9, minutes: 0 }],
      });
    } else if (nextCount < draft.reminders.length) {
      setDraft({
        ...draft,
        reminders: draft.reminders.slice(0, nextCount),
      });
    }
  };

  const weekdays = lang === 'zh-CN' ? WEEKDAY_ZH : WEEKDAY_EN;

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`relative flex flex-col will-change-transform ${
          fullscreen
            ? 'h-screen w-screen'
            : 'w-[min(126vmin,94vw)] h-[min(80vmin,86vh)] min-w-[min(680px,94vw)] min-h-[min(480px,86vh)] max-w-[94vw] max-h-[86vh] drop-shadow-[0_24px_64px_rgba(0,0,0,0.4)]'
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mac-modal-glass relative flex min-h-0 flex-1 flex-col backdrop-blur-2xl overflow-hidden ${
            systemDark
              ? 'bg-[#1e1e22]/92 text-white ring-1 ring-inset ring-white/[0.12]'
              : 'bg-[#f5f5f7]/92 text-[#1d1d1f] ring-1 ring-inset ring-black/[0.07]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
        <header
          className={`grid grid-cols-[1fr_auto_1fr] items-center px-6 py-3.5 shrink-0 border-b ${
            systemDark
              ? 'border-white/[0.08] bg-[#28282c]/75'
              : 'border-black/[0.07] bg-white/75'
          }`}
        >
          <div className="flex items-center justify-start">
            <MacTrafficLights
              variant={systemDark ? 'dark' : 'light'}
              onClose={requestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>

          <h2 className="text-[14px] font-semibold text-center">
            {lang === 'zh-CN' ? '我的习惯' : 'My Habits'}
          </h2>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={openCreate}
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-white transition active:scale-95 cursor-pointer ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
              aria-label="Add habit"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-8 py-6">
          {habits.length === 0 ? (
            <div
              className={`flex h-full items-center justify-center text-sm ${
                systemDark ? 'text-white/38' : 'text-[#8e8e93]'
              }`}
            >
              {lang === 'zh-CN' ? '暂无习惯' : 'No habits yet'}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-5">
              {habits.map((h) => {
                const checked = Boolean(h.completedDates?.includes(todayKey));
                return (
                  <div
                    key={h.id}
                    draggable
                    onDragStart={() => setDraggingId(h.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (draggingId && draggingId !== h.id) {
                        reorderHabits(draggingId, h.id);
                      }
                    }}
                    onDragEnd={() => setDraggingId(null)}
                    onClick={() => openEdit(h)}
                    className={`relative flex flex-col items-center gap-3 rounded-[18px] border p-5 transition cursor-pointer ${
                      systemDark
                        ? 'border-white/[0.08] bg-white/[0.06] hover:bg-white/[0.11]'
                        : 'border-black/[0.06] bg-white hover:bg-white/95 shadow-2xs'
                    } ${draggingId === h.id ? 'opacity-45' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleHabitCheckIn(h.id, todayKey);
                      }}
                      aria-label={checked ? t.habitCheckedToday : t.habitCheckIn}
                      className={`absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border transition active:scale-95 cursor-pointer ${
                        checked
                          ? 'text-white border-transparent'
                          : systemDark
                          ? 'border-white/25 text-transparent hover:border-white/60'
                          : 'border-black/20 text-transparent hover:border-black/45'
                      }`}
                      style={checked ? { backgroundColor: h.color } : undefined}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[2.6]" />
                    </button>
                    <div
                      className="flex h-14 w-14 items-center justify-center rounded-[15px]"
                      style={{ backgroundColor: h.color }}
                    >
                      <img src={h.icon} alt={h.title} className="w-1/2 h-1/2 object-contain brightness-0 invert" />
                    </div>
                    <span className="w-full truncate text-center text-[13px] font-medium">
                      {h.title}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {draft && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-6"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setDraft(null);
            }}
          >
            <form
              onSubmit={handleSave}
              className={`animate-fade flex max-h-full w-full max-w-[540px] flex-col rounded-[20px] border p-6 shadow-2xl overflow-hidden ${
                systemDark
                  ? 'border-white/12 bg-[#242428] text-white'
                  : 'border-black/[0.08] bg-[#f5f5f7] text-[#1d1d1f]'
              }`}
            >
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setIconPickerOpen(true)}
                    className="group relative flex h-15 w-15 shrink-0 items-center justify-center rounded-[16px] cursor-pointer overflow-hidden"
                    style={{ backgroundColor: draft.color }}
                  >
                    <img src={draft.icon} alt="" className="w-1/2 h-1/2 object-contain brightness-0 invert opacity-90" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition">
                      <Pencil className="h-5 w-5 text-white" />
                    </div>
                  </button>

                  <div className="flex-1 space-y-1">
                    <input
                      type="text"
                      maxLength={25}
                      value={draft.title}
                      onChange={(e) => {
                        setDraft({ ...draft, title: e.target.value });
                        setErrors((er) => ({ ...er, title: undefined }));
                      }}
                      placeholder={lang === 'zh-CN' ? '习惯名称（最多 25 字）' : 'Habit name (max 25 chars)'}
                      className={`w-full px-3.5 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                    />
                    {errors.title && (
                      <p className={`text-xs ${systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'}`}>
                        {errors.title}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    placeholder={lang === 'zh-CN' ? '习惯描述 / 提醒文案（选填）' : 'Description / notification message (optional)'}
                    className={`w-full resize-none px-3.5 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                  />
                </div>
                {notifDenied && (
                  <p className="rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs text-amber-500">
                    {lang === 'zh-CN'
                      ? '浏览器通知权限未开启，提醒将无法弹出系统通知，请在浏览器设置中允许通知。'
                      : 'Browser notification permission is denied. Enable notifications in browser settings to receive reminders.'}
                  </p>
                )}

                <div className="space-y-3">
                  <MacSegmentedControl<HabitTimeframe>
                    dark={systemDark}
                    value={draft.timeframe}
                    onChange={(timeframe) => setDraft({ ...draft, timeframe })}
                    options={[
                      { id: 'day', label: lang === 'zh-CN' ? '按天' : 'Day' },
                      { id: 'week', label: lang === 'zh-CN' ? '按周' : 'Week' },
                      { id: 'month', label: lang === 'zh-CN' ? '按月' : 'Month' },
                    ]}
                  />

                  {draft.timeframe === 'day' && (
                    <div
                      className={`flex items-center justify-between rounded-[12px] px-4 py-2.5 ${
                        systemDark ? 'bg-white/[0.06]' : 'bg-white border border-black/[0.06]'
                      }`}
                    >
                      <span className={`text-xs ${systemDark ? 'text-white/75' : 'text-[#6e6e73]'}`}>
                        {lang === 'zh-CN' ? '每 N 天重复' : 'Repeat every N days'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({ ...draft, dayPeriod: Math.max(1, draft.dayPeriod - 1) })
                          }
                          className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                            systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1d1d1f]'
                          }`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-8 text-center text-sm font-semibold tabular-nums">
                          {draft.dayPeriod}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({ ...draft, dayPeriod: Math.min(365, draft.dayPeriod + 1) })
                          }
                          className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                            systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1d1d1f]'
                          }`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {draft.timeframe === 'week' && (
                    <div className="grid grid-cols-7 gap-1.5">
                      {weekdays.map((lbl, idx) => {
                        const active = draft.weekDays.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? draft.weekDays.filter((d) => d !== idx)
                                : [...draft.weekDays, idx].sort((a, b) => a - b);
                              setDraft({ ...draft, weekDays: next });
                            }}
                            className={`h-9 rounded-[10px] text-xs font-medium transition active:scale-95 cursor-pointer ${
                              active
                                ? systemDark
                                  ? 'bg-[#0a84ff] text-white'
                                  : 'bg-[#007aff] text-white'
                                : systemDark
                                ? 'bg-white/[0.07] text-white/65'
                                : 'bg-white border border-black/[0.07] text-[#3a3a3c]'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {draft.timeframe === 'month' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-7 gap-1.5">
                        {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
                          const active = draft.monthDays.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => {
                                const next = active
                                  ? draft.monthDays.filter((d) => d !== day)
                                  : [...draft.monthDays, day].sort((a, b) => a - b);
                                setDraft({ ...draft, monthDays: next });
                              }}
                              className={`h-8 rounded-lg text-xs tabular-nums transition active:scale-95 cursor-pointer ${
                                active
                                  ? systemDark
                                    ? 'bg-[#0a84ff] text-white'
                                    : 'bg-[#007aff] text-white'
                                  : systemDark
                                  ? 'bg-white/[0.07] text-white/65'
                                  : 'bg-white border border-black/[0.07] text-[#3a3a3c]'
                              }`}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>
                      <p className={`text-[11px] ${systemDark ? 'text-white/45' : 'text-[#8e8e93]'}`}>
                        {lang === 'zh-CN'
                          ? '提示：如果选择 31 日，提醒将在每个月的最后一天触发。'
                          : 'Note: If you select the 31st, your reminder will appear on the last day of each month.'}
                      </p>
                    </div>
                  )}
                  {errors.schedule && (
                    <p className={`text-xs ${systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'}`}>
                      {errors.schedule}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs ${systemDark ? 'text-white/75' : 'text-[#6e6e73]'}`}>
                      {lang === 'zh-CN'
                        ? `每日提醒次数 (${draft.reminders.length})`
                        : `Reminders per day (${draft.reminders.length})`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setReminderCount(-1)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                          systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1d1d1f]'
                        }`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReminderCount(1)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                          systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1d1d1f]'
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {draft.reminders.map((rem) => (
                      <ReminderTimeRow
                        key={rem.id}
                        reminder={rem}
                        timeFormat={timeFormat}
                        dark={systemDark}
                        onChange={(updated) =>
                          setDraft({
                            ...draft,
                            reminders: draft.reminders.map((r) => (r.id === rem.id ? updated : r)),
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div
                className={`mt-5 flex items-center justify-between border-t pt-4 shrink-0 ${
                  systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
                }`}
              >
                <div>
                  {draft.mode === 'edit' && draft.id && (
                    <button
                      type="button"
                      onClick={() => {
                        removeHabit(draft.id!);
                        setDraft(null);
                      }}
                      className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                        systemDark
                          ? 'bg-[#ff453a]/16 text-[#ff453a] hover:bg-[#ff453a]/25'
                          : 'bg-[#ff3b30]/10 text-[#ff3b30] hover:bg-[#ff3b30]/18'
                      }`}
                    >
                      {t.delete}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDraft(null)}
                    className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                      systemDark
                        ? 'bg-white/[0.1] text-white/85 hover:bg-white/[0.16]'
                        : 'bg-black/[0.06] text-[#1d1d1f] hover:bg-black/[0.1]'
                    }`}
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={draft.reminders.length === 0}
                    className={`rounded-[9px] disabled:opacity-40 px-5 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                      systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
                    }`}
                  >
                    {draft.mode === 'create'
                      ? lang === 'zh-CN' ? '添加新习惯' : 'Add New Habit'
                      : t.save}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {draft && iconPickerOpen && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-6"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setIconPickerOpen(false);
            }}
          >
            <div
              className={`animate-fade flex max-h-full w-full max-w-[500px] flex-col rounded-[20px] border p-6 space-y-4 shadow-2xl ${
                systemDark
                  ? 'border-white/12 bg-[#242428] text-white'
                  : 'border-black/[0.08] bg-white text-[#1d1d1f]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                {HABIT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDraft({ ...draft, color: c })}
                    style={{ backgroundColor: c }}
                    className={`h-7 w-7 rounded-full transition active:scale-95 cursor-pointer ${
                      draft.color === c
                        ? systemDark
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#242428]'
                          : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white'
                        : ''
                    }`}
                  />
                ))}
              </div>
              <div className="grid max-h-[42vh] grid-cols-7 gap-2 overflow-y-auto pr-1">
                {HABIT_ICONS.map((iconPath) => (
                  <button
                    key={iconPath}
                    type="button"
                    onClick={() => {
                      setDraft({ ...draft, icon: iconPath });
                      setIconPickerOpen(false);
                    }}
                    style={{
                      backgroundColor:
                        draft.icon === iconPath
                          ? draft.color
                          : systemDark
                          ? 'rgba(255,255,255,0.08)'
                          : 'rgba(0,0,0,0.05)',
                    }}
                    className="flex aspect-square items-center justify-center rounded-xl transition hover:opacity-90 active:scale-95 cursor-pointer"
                  >
                    <img
                      src={iconPath}
                      alt=""
                      className={`w-1/2 h-1/2 object-contain ${
                        draft.icon === iconPath || systemDark ? 'brightness-0 invert opacity-90' : 'opacity-70'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
