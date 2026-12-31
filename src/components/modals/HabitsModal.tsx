import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  JellyActivity,
  JellyCloud,
  JellyKnowledge,
  JellyMemory,
  JellyMoon,
  JellySparkles,
  type JellyHandle,
  type JellyIcon,
} from 'madeofjelly';
import { prefersReducedMotion } from '../../utils/spring';
import type { HabitItem, HabitReminder, HabitTimeframe } from '../../types';
import { HABIT_COLORS, HABIT_ICONS } from '../../data/presets';
import { useAppStore, uid } from '../../store/useAppStore';
import { requestNotificationPermission } from '../../platform/browser';
import { getLocalDateKey } from '../../engine/todo';
import {
  formatHabitReminderTime,
  formatHabitScheduleLabel,
  getHabitCompletionRate,
  getHabitsSummaryStats,
  getHabitStreak,
  getRecentHabitDays,
  inferHabitAppearance,
} from '../../engine/habits';
import { useT } from '../../i18n';
import {
  MAC_APP_WINDOW_SIZE_CLASS,
  MacSegmentedControl,
  MacTrafficLights,
  macFieldClass,
} from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../hooks/motion/useGenieWindowManager';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT, normalizeHexColor } from '../widgets/widgetTheme';
import {
  HABIT_RING_COLORS,
  HabitProgressRing,
  HabitTintedIcon,
  HabitTripleRings,
  hexToRgba,
} from '../widgets/HabitsWidget';

const getHabitModalRadius = () => getViewportVminPx(3);

interface HabitTemplatePreset {
  id: string;
  titleZh: string;
  titleEn: string;
  timeframe: HabitTimeframe;
  dayPeriod: number;
  weekDays: number[];
  monthDays: number[];
  hours: number;
  minutes: number;
  jellyIcon: JellyIcon;
  jellyColor: string;
}

const EMPTY_HABIT_TEMPLATES: readonly HabitTemplatePreset[] = [
  { id: 'water', titleZh: '喝水 8 杯', titleEn: 'Drink 8 glasses', timeframe: 'day', dayPeriod: 1, weekDays: [0, 1, 2, 3, 4], monthDays: [1], hours: 9, minutes: 0, jellyIcon: JellyCloud, jellyColor: '#32ADE6' },
  { id: 'read', titleZh: '阅读 30 分钟', titleEn: 'Read 30 mins', timeframe: 'day', dayPeriod: 1, weekDays: [0, 1, 2, 3, 4], monthDays: [1], hours: 21, minutes: 0, jellyIcon: JellyKnowledge, jellyColor: '#34C759' },
  { id: 'run', titleZh: '运动 / 拉伸', titleEn: 'Workout / Stretch', timeframe: 'week', dayPeriod: 1, weekDays: [0, 2, 4, 6], monthDays: [1], hours: 19, minutes: 30, jellyIcon: JellyActivity, jellyColor: '#FF9500' },
  { id: 'meditate', titleZh: '冥想呼吸', titleEn: 'Meditation', timeframe: 'day', dayPeriod: 1, weekDays: [0, 1, 2, 3, 4], monthDays: [1], hours: 8, minutes: 0, jellyIcon: JellySparkles, jellyColor: '#AF52DE' },
  { id: 'sleep', titleZh: '23:30 前早睡', titleEn: 'Sleep by 23:30', timeframe: 'day', dayPeriod: 1, weekDays: [0, 1, 2, 3, 4], monthDays: [1], hours: 23, minutes: 0, jellyIcon: JellyMoon, jellyColor: '#5856D6' },
  { id: 'vocab', titleZh: '背单词 20 个', titleEn: 'Learn 20 words', timeframe: 'week', dayPeriod: 1, weekDays: [0, 1, 2, 3, 4], monthDays: [1], hours: 12, minutes: 30, jellyIcon: JellyMemory, jellyColor: '#007AFF' },
];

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
                  : 'bg-white text-[#1c1c1e] shadow-xs'
                : dark
                ? 'text-white/50'
                : 'text-[#6c6c70]'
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
                  : 'bg-white text-[#1c1c1e] shadow-xs'
                : dark
                ? 'text-white/50'
                : 'text-[#6c6c70]'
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
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  onClose: () => void;
}

export const HabitsModal: React.FC<HabitsModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  onClose,
}) => {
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

  const isZh = lang === 'zh-CN';
  const todayKey = getLocalDateKey();
  const palette = systemDark ? HABIT_RING_COLORS.dark : HABIT_RING_COLORS.light;

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    habitId: string;
    x: number;
    y: number;
  } | null>(null);
  const [draft, setDraft] = useState<HabitFormDraft | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; schedule?: string }>({});
  const [notifDenied, setNotifDenied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [emptyView, setEmptyView] = useState<'hero' | 'templates'>('hero');
  const templateJellyRefs = useRef<Partial<Record<string, JellyHandle | null>>>({});
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number | null>(null);
  const suppressDraftFadeRef = useRef(false);
  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getHabitModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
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
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onBeforeMinimize: () => {
      if (bodyScrollRef.current) {
        savedScrollTopRef.current = bodyScrollRef.current.scrollTop;
      }
      suppressDraftFadeRef.current = Boolean(draft);
      setContextMenu(null);
      setIconPickerOpen(false);
    },
    onClose,
  });

  useEffect(() => {
    if (!open) {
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
        suppressDraftFadeRef.current = false;
        savedScrollTopRef.current = null;
        setFullscreen(false);
        setContextMenu(null);
        setDraft(null);
        setIconPickerOpen(false);
        setErrors({});
        setNotifDenied(false);
        setEmptyView('hero');
      }
    }
    return () => unregisterModal();
  }, [open, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useLayoutEffect(() => {
    if (!open || !bodyScrollRef.current || savedScrollTopRef.current === null) return;
    bodyScrollRef.current.scrollTop = savedScrollTopRef.current;
    savedScrollTopRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (habits.length === 0) {
      setSelectedId(null);
    } else if (!selectedId || !habits.some((h) => h.id === selectedId)) {
      setSelectedId(habits[0].id);
    }
  }, [open, habits, selectedId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || hiddenForGenieRef.current) return;
      if (contextMenu) setContextMenu(null);
      else if (iconPickerOpen) setIconPickerOpen(false);
      else if (draft) setDraft(null);
      else requestClose();
    };
    const onDismissMenu = () => setContextMenu(null);
    const onDismissTransients = () => {
      setContextMenu(null);
      setIconPickerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDismissMenu);
    window.addEventListener('scroll', onDismissMenu, true);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDismissMenu);
      window.removeEventListener('scroll', onDismissMenu, true);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    };
  }, [open, contextMenu, iconPickerOpen, draft, requestClose, hiddenForGenieRef]);

  useEffect(() => {
    if (!open || habits.length > 0 || emptyView !== 'templates' || prefersReducedMotion()) {
      return;
    }
    const timers = EMPTY_HABIT_TEMPLATES.map((tpl, idx) =>
      window.setTimeout(() => {
        templateJellyRefs.current[tpl.id]?.play();
      }, 100 + idx * 75)
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [open, habits.length, emptyView]);

  const recent14 = useMemo(() => getRecentHabitDays(14, new Date(), lang), [lang]);
  const recent7 = useMemo(() => recent14.slice(7), [recent14]);
  const stats = useMemo(() => getHabitsSummaryStats(habits), [habits]);
  const streakPct = Math.min(100, Math.round((stats.bestStreak / 14) * 100));

  if (!open && !minimized) return null;

  const activeHabit = habits.find((h) => h.id === selectedId) ?? habits[0] ?? null;
  const activeColor = activeHabit ? normalizeHexColor(activeHabit.color, '#007aff') : '#007aff';
  const activeRate14 = activeHabit ? getHabitCompletionRate(activeHabit.completedDates, recent14) : 0;
  const activeStreak = activeHabit ? getHabitStreak(activeHabit.completedDates) : 0;
  const activeDateSet = new Set(activeHabit?.completedDates ?? []);
  const activeDone14 = activeHabit
    ? recent14.reduce((acc, d) => acc + (activeDateSet.has(d.key) ? 1 : 0), 0)
    : 0;

  const textSecondary = systemDark ? 'text-white/60' : 'text-[#6c6c70]';
  const textTertiary = systemDark ? 'text-white/40' : 'text-[#8e8e93]';
  const fillSoft = systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.045]';
  const fillSoftHover = systemDark ? 'hover:bg-white/[0.13]' : 'hover:bg-black/[0.075]';
  const borderCls = systemDark ? 'border-white/[0.09]' : 'border-black/[0.07]';
  const cardSurfaceCls = systemDark ? 'bg-[#1c1c1e]' : 'bg-white';
  const cardShadow = systemDark
    ? '0 1px 0 rgba(255,255,255,0.04), 0 0 0 0.5px rgba(255,255,255,0.08)'
    : '0 2px 10px rgba(0,0,0,0.03), 0 0 0 0.5px rgba(0,0,0,0.055)';
  const trackColor = systemDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.075)';

  const openCreate = () => {
    suppressDraftFadeRef.current = false;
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

  const openCreateFromTemplate = (tpl: HabitTemplatePreset) => {
    suppressDraftFadeRef.current = false;
    requestNotificationPermission().then((granted) => {
      setNotifDenied(!granted);
    });
    const title = isZh ? tpl.titleZh : tpl.titleEn;
    const appearance = inferHabitAppearance(tpl.titleZh);
    setErrors({});
    setDraft({
      mode: 'create',
      title,
      description: '',
      icon: appearance.icon,
      color: appearance.color,
      timeframe: tpl.timeframe,
      dayPeriod: tpl.dayPeriod,
      weekDays: [...tpl.weekDays],
      monthDays: [...tpl.monthDays],
      reminders: [{ id: uid('rem'), hours: tpl.hours, minutes: tpl.minutes }],
    });
  };

  const openEdit = (h: HabitItem) => {
    suppressDraftFadeRef.current = false;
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
      nextErr.title = t.habitValidationTitleRequired;
    }
    if (draft.timeframe === 'week' && draft.weekDays.length === 0) {
      nextErr.schedule = t.habitValidationWeekdayRequired;
    }
    if (draft.timeframe === 'month' && draft.monthDays.length === 0) {
      nextErr.schedule = t.habitValidationMonthdayRequired;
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

  const weekdays = t.habitEmptyWeekdays.split(',');

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c1e]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`relative flex flex-col will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_24px_64px_rgba(0,0,0,0.38)]`
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${
            systemDark
              ? 'bg-[#1e1e1e] text-white/92 ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <header className="grid grid-cols-[1fr_auto_1fr] items-center h-[52px] px-5 shrink-0 bg-transparent border-b-0">
            <div className="flex items-center justify-start">
              <MacTrafficLights
                variant={systemDark ? 'dark' : 'light'}
                onClose={requestClose}
                onMinimize={handleMinimizeClick}
                onToggleFullscreen={() => setFullscreen((v) => !v)}
                fullscreen={fullscreen}
              />
            </div>

            <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-center">
              {t.habitsTitle}
            </h2>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={openCreate}
                className={`flex h-9 w-9 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  systemDark
                    ? 'bg-[#2c2c2e] text-white/92 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)] hover:bg-[#3a3a3c]'
                    : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)] hover:bg-[#f5f5f5]'
                }`}
                aria-label={t.newHabit}
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div
            ref={bodyScrollRef}
            className={`flex-1 min-h-0 overflow-y-auto ${
              habits.length === 0 ? 'flex flex-col p-0' : 'p-6'
            }`}
          >
            {habits.length === 0 ? (
              emptyView === 'hero' ? (
                <div className="relative flex flex-1 flex-col justify-between overflow-hidden px-7 pb-9 pt-4 sm:px-14 sm:pb-11 sm:pt-6">
                  <div
                    className={`pointer-events-none select-none absolute -right-14 top-1/2 -translate-y-1/2 ${
                      systemDark ? 'opacity-35' : 'opacity-30'
                    }`}
                  >
                    <HabitTripleRings
                      todayPct={22}
                      weekPct={24}
                      streakPct={23}
                      isDark={systemDark}
                      size={fullscreen ? 380 : 340}
                    />
                  </div>

                  <div className="relative z-10 my-auto max-w-[420px]">
                    <h3 className="text-[28px] sm:text-[30px] font-semibold tracking-[-0.028em] leading-[1.32]">
                      {isZh ? (
                        <>
                          好习惯不靠意志力，
                          <br />
                          靠每天一点点可见的节奏。
                        </>
                      ) : (
                        <>
                          Good habits aren’t willpower,
                          <br />
                          they’re a visible daily rhythm.
                        </>
                      )}
                    </h3>

                    <p
                      className={`mt-3.5 max-w-[360px] text-[13px] leading-[1.7] ${textSecondary}`}
                    >
                      {isZh
                        ? '现在还没有正在追踪的习惯。先创建一个极小的目标，或从常用模板里挑一个开始。'
                        : 'No habits yet. Start with a tiny goal, or pick one from common templates.'}
                    </p>

                    <div className="mt-8 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={openCreate}
                        className={`rounded-full px-5 py-2.5 text-[13px] font-medium text-white transition active:scale-95 cursor-pointer ${
                          systemDark
                            ? 'bg-[#0a84ff] hover:bg-[#1a8dff]'
                            : 'bg-[#007aff] hover:bg-[#0070ea]'
                        }`}
                      >
                        {t.habitEmptyCreateFirst}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmptyView('templates')}
                        className={`rounded-full px-4 py-2.5 text-[13px] font-medium transition active:scale-95 cursor-pointer ${fillSoft} ${fillSoftHover}`}
                      >
                        {isZh ? '浏览常用模板' : 'Browse templates'}
                      </button>
                    </div>
                  </div>

                  <div
                    className={`relative z-10 mt-8 grid max-w-[460px] grid-cols-3 gap-6 border-t pt-6 ${borderCls}`}
                  >
                    <div>
                      <div className="text-[12px] font-semibold">
                        {isZh ? '每日三环' : 'Triple rings'}
                      </div>
                      <div className={`mt-0.5 text-[12px] ${textTertiary}`}>
                        {isZh ? '一眼看清今日进度' : 'Daily progress at a glance'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-semibold">
                        {isZh ? '14 天热力' : '14-day grid'}
                      </div>
                      <div className={`mt-0.5 text-[12px] ${textTertiary}`}>
                        {isZh ? '连续打卡不中断' : 'Keep your streak alive'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-semibold">
                        {isZh ? '多时段提醒' : 'Reminders'}
                      </div>
                      <div className={`mt-0.5 text-[12px] ${textTertiary}`}>
                        {isZh ? '按天 / 周 / 月调度' : 'Daily, weekly or monthly'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col justify-between px-7 pb-8 pt-2 sm:px-10 sm:pb-9">
                  <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                    <div>
                      <button
                        type="button"
                        onClick={() => setEmptyView('hero')}
                        className={`mb-2 inline-flex cursor-pointer items-center gap-1 text-xs font-medium hover:underline ${textSecondary}`}
                      >
                        {isZh ? '← 返回' : '← Back'}
                      </button>
                      <h3 className="text-[20px] font-semibold tracking-tight">
                        {isZh ? '选一个常见习惯开始' : 'Pick a habit template'}
                      </h3>
                      <p className={`mt-1 text-xs ${textSecondary}`}>
                        {isZh
                          ? '点击任意模板即可带入默认频率与提醒时间，随时可微调。'
                          : 'Click any preset to prefill schedule and reminder time.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openCreate}
                      className={`shrink-0 self-start rounded-full px-4 py-2 text-xs font-medium text-white transition active:scale-95 cursor-pointer sm:self-auto ${
                        systemDark
                          ? 'bg-[#0a84ff] hover:bg-[#1a8dff]'
                          : 'bg-[#007aff] hover:bg-[#0070ea]'
                      }`}
                    >
                      {isZh ? '+ 自定义新建' : '+ Custom habit'}
                    </button>
                  </div>

                  <div className="my-auto grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3">
                    {EMPTY_HABIT_TEMPLATES.map((tpl) => {
                      const tplTitle = isZh ? tpl.titleZh : tpl.titleEn;
                      const JellyComp = tpl.jellyIcon;
                      const scheduleText = `${formatHabitScheduleLabel(
                        {
                          timeframe: tpl.timeframe,
                          dayPeriod: tpl.dayPeriod,
                          weekDays: tpl.weekDays,
                          monthDays: tpl.monthDays,
                        },
                        lang
                      )} · ${formatHabitReminderTime(
                        { hours: tpl.hours, minutes: tpl.minutes },
                        timeFormat
                      )}`;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => openCreateFromTemplate(tpl)}
                          onMouseEnter={() => {
                            if (!prefersReducedMotion()) {
                              templateJellyRefs.current[tpl.id]?.play();
                            }
                          }}
                          className={`flex cursor-pointer flex-col gap-3 rounded-[18px] p-4 text-left transition active:scale-[0.98] ${
                            systemDark
                              ? 'bg-white/[0.06] hover:bg-white/[0.10]'
                              : 'bg-[#f5f5f7] hover:bg-[#ededf0]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className="flex h-10 w-10 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: hexToRgba(
                                  tpl.jellyColor,
                                  systemDark ? 0.2 : 0.12
                                ),
                              }}
                            >
                              <JellyComp
                                ref={(el) => {
                                  templateJellyRefs.current[tpl.id] = el;
                                }}
                                size={22}
                                color={tpl.jellyColor}
                                trigger="manual"
                                sound="off"
                              />
                            </span>
                            <span
                              className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium text-white shadow-xs ${
                                systemDark ? 'bg-[#0A84FF]' : 'bg-[#007AFF]'
                              }`}
                            >
                              {isZh ? '+ 使用' : '+ Use'}
                            </span>
                          </div>
                          <div>
                            <div className="text-[14px] font-semibold">{tplTitle}</div>
                            <div className={`mt-0.5 text-xs tabular-nums ${textTertiary}`}>
                              {scheduleText}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className={`mt-6 border-t pt-5 text-xs ${borderCls} ${textTertiary}`}>
                    {isZh
                      ? '点击模板后将打开预填好的新建表单，确认保存即刻生成第一张习惯卡片。'
                      : 'Selecting a template opens the prefilled form for quick review.'}
                  </div>
                </div>
              )
            ) : (
              <div
                className={`grid gap-6 items-stretch ${
                  fullscreen
                    ? 'grid-cols-1 lg:grid-cols-[340px_1fr]'
                    : 'grid-cols-1 md:grid-cols-[300px_1fr]'
                }`}
              >
                <div className="flex flex-col gap-4">
                  <section
                    className={`rounded-[22px] p-5 shrink-0 ${cardSurfaceCls}`}
                    style={{ boxShadow: cardShadow }}
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-[15px] font-semibold tracking-[-0.015em]">
                        {t.habitDailyRhythm}
                      </h3>
                      <span className={`text-xs font-medium tabular-nums ${textTertiary}`}>
                        {t.habitWindow14Days}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <HabitTripleRings
                        todayPct={stats.todayPct}
                        weekPct={stats.weekPct}
                        streakPct={streakPct}
                        isDark={systemDark}
                        size={fullscreen ? 124 : 114}
                      />
                      <div className="flex flex-col items-end space-y-2.5 text-right">
                        <div>
                          <div className={`text-xs ${textSecondary}`}>{t.habitStatDone}</div>
                          <div
                            className="text-xl font-semibold leading-tight tabular-nums"
                            style={{ color: palette.doneText }}
                          >
                            {stats.doneToday}
                            <span className="text-sm font-normal opacity-60">
                              /{stats.scheduledTotal}
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className={`text-xs ${textSecondary}`}>{t.habitStatWeek}</div>
                          <div
                            className="text-xl font-semibold leading-tight tabular-nums"
                            style={{ color: palette.weekText }}
                          >
                            {stats.weekPct}%
                          </div>
                        </div>
                        <div>
                          <div className={`text-xs ${textSecondary}`}>
                            {t.habitStatStreak}
                          </div>
                          <div
                            className="text-xl font-semibold leading-tight tabular-nums"
                            style={{ color: palette.streakText }}
                          >
                            {stats.bestStreak}{' '}
                            <span className="text-xs font-normal opacity-75">
                              {t.habitUnitDayShort}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  {activeHabit && (
                    <section
                      className={`flex-1 rounded-[22px] p-5 flex flex-col gap-4 ${cardSurfaceCls}`}
                      style={{ boxShadow: cardShadow }}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: hexToRgba(activeColor, systemDark ? 0.22 : 0.13),
                              }}
                            >
                              <HabitTintedIcon
                                src={activeHabit.icon}
                                color={activeColor}
                                className="h-[18px] w-[18px]"
                              />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[15px] font-semibold">
                                {activeHabit.title}
                              </div>
                              <div className={`mt-0.5 truncate text-xs tabular-nums ${textTertiary}`}>
                                {formatHabitScheduleLabel(activeHabit, lang)}
                                {activeHabit.reminders.length > 0 &&
                                  ` · ${formatHabitReminderTime(activeHabit.reminders[0], timeFormat)}`}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEdit(activeHabit)}
                            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-95 cursor-pointer ${fillSoft} ${fillSoftHover}`}
                          >
                            {t.edit}
                          </button>
                        </div>

                        {activeHabit.description && (
                          <p className={`text-xs leading-relaxed ${textSecondary}`}>
                            {activeHabit.description}
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <div className={`rounded-2xl p-3 ${fillSoft}`}>
                            <div className={`text-xs ${textSecondary}`}>
                              {t.habitRate14Days}
                            </div>
                            <div
                              className="mt-1 text-xl font-semibold tabular-nums"
                              style={{ color: activeColor }}
                            >
                              {activeRate14}%
                            </div>
                          </div>
                          <div className={`rounded-2xl p-3 ${fillSoft}`}>
                            <div className={`text-xs ${textSecondary}`}>
                              {t.habitCurrentStreak}
                            </div>
                            <div className="mt-1 text-xl font-semibold tabular-nums">
                              {activeStreak}{' '}
                              <span className={`text-xs font-normal ${textSecondary}`}>
                                {t.habitUnitDayShort}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-auto space-y-3">
                        <div className="space-y-2">
                          <div className={`flex items-center justify-between text-xs ${textSecondary}`}>
                            <span>{t.habitLast14Days}</span>
                            <span className={`tabular-nums ${textTertiary}`}>{activeDone14}/14</span>
                          </div>
                          <div className="grid grid-cols-7 gap-2">
                            {recent14.map((day) => {
                              const done = activeDateSet.has(day.key);
                              return (
                                <button
                                  key={day.key}
                                  type="button"
                                  onClick={() => toggleHabitCheckIn(activeHabit.id, day.key)}
                                  aria-label={day.key}
                                  style={{
                                    backgroundColor: done
                                      ? hexToRgba(activeColor, systemDark ? 0.85 : 0.14)
                                      : trackColor,
                                    color: done
                                      ? systemDark
                                        ? '#ffffff'
                                        : activeColor
                                      : systemDark
                                      ? 'rgba(255,255,255,0.45)'
                                      : '#8e8e93',
                                    boxShadow: day.isToday
                                      ? `inset 0 0 0 1.5px ${activeColor}`
                                      : 'none',
                                  }}
                                  className="aspect-square rounded-lg text-xs font-medium tabular-nums transition active:scale-90 cursor-pointer"
                                >
                                  {day.dayNum}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div
                          className={`flex items-center justify-between gap-3 border-t pt-3 ${borderCls}`}
                        >
                          <span className={`shrink-0 text-xs ${textSecondary}`}>
                            {t.reminder}
                          </span>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {activeHabit.reminders.map((rem) => (
                              <span
                                key={rem.id}
                                className={`rounded-full px-2.5 py-1 text-xs font-medium tabular-nums ${fillSoft}`}
                              >
                                {formatHabitReminderTime(rem, timeFormat)}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </section>
                  )}
                </div>

                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-[17px] font-semibold tracking-[-0.015em]">
                      {t.habitAllHabits}
                    </h3>
                    <span className={`text-xs tabular-nums ${textTertiary}`}>
                      {t.habitCountItems.replace('{count}', String(habits.length))}
                    </span>
                  </div>

                  <div
                    className={`grid content-start gap-4 ${
                      fullscreen
                        ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                        : 'grid-cols-1 sm:grid-cols-2'
                    }`}
                  >
                    {habits.map((h) => {
                      const checked = Boolean(h.completedDates?.includes(todayKey));
                      const accent = normalizeHexColor(h.color, '#007aff');
                      const weekPct = getHabitCompletionRate(h.completedDates, recent7);
                      const streak = getHabitStreak(h.completedDates);
                      const dateSet = new Set(h.completedDates ?? []);
                      const isSelected = activeHabit?.id === h.id;
                      const cardRing = isSelected
                        ? `0 0 0 2px ${hexToRgba(accent, systemDark ? 0.72 : 0.52)}, 0 6px 20px ${hexToRgba(accent, systemDark ? 0.18 : 0.10)}`
                        : cardShadow;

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
                          onClick={() => setSelectedId(h.id)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setSelectedId(h.id);
                            const menuW = 168;
                            const menuH = 132;
                            const x = Math.min(e.clientX, window.innerWidth - menuW - 8);
                            const y = Math.min(e.clientY, window.innerHeight - menuH - 8);
                            setContextMenu({ habitId: h.id, x, y });
                          }}
                          style={{ boxShadow: cardRing }}
                          className={`flex flex-col justify-between gap-4 rounded-[22px] p-5 transition duration-150 active:scale-[0.985] cursor-pointer ${cardSurfaceCls} ${
                            draggingId === h.id ? 'opacity-45' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="relative flex shrink-0 items-center justify-center">
                              <HabitProgressRing
                                percent={weekPct}
                                size={44}
                                strokeWidth={4}
                                color={accent}
                                trackColor={trackColor}
                              />
                              <span className="pointer-events-none absolute flex items-center justify-center">
                                <HabitTintedIcon src={h.icon} color={accent} className="h-4 w-4" />
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleHabitCheckIn(h.id, todayKey);
                              }}
                              aria-label={checked ? t.habitCheckedToday : t.habitCheckIn}
                              style={
                                checked
                                  ? { backgroundColor: accent }
                                  : {
                                      boxShadow: systemDark
                                        ? 'inset 0 0 0 1.5px rgba(255,255,255,0.28)'
                                        : 'inset 0 0 0 1.5px rgba(0,0,0,0.20)',
                                    }
                              }
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition active:scale-90 cursor-pointer ${
                                checked ? 'text-white' : ''
                              }`}
                            >
                              {checked && <Check className="h-3.5 w-3.5 stroke-[2.8]" />}
                            </button>
                          </div>

                          <div className="min-w-0">
                            <div className="truncate text-[15px] font-semibold tracking-[-0.015em]">
                              {h.title}
                            </div>
                            <div className={`mt-1 truncate text-xs tabular-nums ${textTertiary}`}>
                              {h.reminders[0]
                                ? `${formatHabitReminderTime(h.reminders[0], timeFormat)} · `
                                : ''}
                              {t.habitStreakBadge.replace('{count}', String(streak))}
                            </div>
                          </div>

                          <div className={`flex items-center gap-1.5 border-t pt-3 ${borderCls}`}>
                            {recent7.map((day) => (
                              <button
                                key={day.key}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleHabitCheckIn(h.id, day.key);
                                }}
                                aria-label={day.key}
                                className="h-2 flex-1 rounded-full transition-opacity hover:opacity-80 cursor-pointer"
                                style={{
                                  backgroundColor: dateSet.has(day.key) ? accent : trackColor,
                                }}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {draft && (
            <div
              className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 backdrop-blur-[3px] p-6"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setDraft(null);
              }}
            >
              <form
                onSubmit={handleSave}
                className={`${suppressDraftFadeRef.current ? '' : 'animate-fade '}flex max-h-full w-full max-w-[540px] flex-col rounded-[22px] border p-6 shadow-2xl overflow-hidden ${
                  systemDark
                    ? 'border-white/12 bg-[#242426] text-white'
                    : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e]'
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
                      <img
                        src={draft.icon}
                        alt=""
                        className="w-1/2 h-1/2 object-contain brightness-0 invert opacity-90"
                      />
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
                        placeholder={t.habitNamePlaceholder}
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
                      placeholder={
                        isZh
                          ? '习惯描述 / 提醒文案（选填）'
                          : 'Description / notification message (optional)'
                      }
                      className={`w-full resize-none px-3.5 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                    />
                  </div>
                  {notifDenied && (
                    <p className="rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs text-amber-500">
                      {isZh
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
                        { id: 'day', label: t.freqDaily },
                        { id: 'week', label: t.freqWeekly },
                        { id: 'month', label: t.freqMonthly },
                      ]}
                    />

                    {draft.timeframe === 'day' && (
                      <div
                        className={`flex items-center justify-between rounded-[12px] px-4 py-2.5 ${
                          systemDark ? 'bg-white/[0.06]' : 'bg-white border border-black/[0.06]'
                        }`}
                      >
                        <span className={`text-xs ${systemDark ? 'text-white/75' : 'text-[#6c6c70]'}`}>
                          {t.habitRepeatEveryNDays}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, dayPeriod: Math.max(1, draft.dayPeriod - 1) })
                            }
                            className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                              systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1c1c1e]'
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
                              systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1c1c1e]'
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
                        <p className={`text-xs ${systemDark ? 'text-white/45' : 'text-[#8e8e93]'}`}>
                          {isZh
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
                      <span className={`text-xs ${systemDark ? 'text-white/75' : 'text-[#6c6c70]'}`}>
                        {isZh
                          ? `每日提醒次数 (${draft.reminders.length})`
                          : `Reminders per day (${draft.reminders.length})`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReminderCount(-1)}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                            systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1c1c1e]'
                          }`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setReminderCount(1)}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 cursor-pointer ${
                            systemDark ? 'bg-white/10 text-white' : 'bg-black/[0.06] text-[#1c1c1e]'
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
                          : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.1]'
                      }`}
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={draft.reminders.length === 0}
                      className={`rounded-[9px] disabled:opacity-40 px-5 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                        systemDark
                          ? 'bg-[#0a84ff] hover:bg-[#0a84ff]'
                          : 'bg-[#007aff] hover:bg-[#007aff]'
                      }`}
                    >
                      {draft.mode === 'create'
                        ? isZh
                          ? '添加新习惯'
                          : 'Add New Habit'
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
                className={`${suppressDraftFadeRef.current ? '' : 'animate-fade '}flex max-h-full w-full max-w-[500px] flex-col rounded-[20px] border p-6 space-y-4 shadow-2xl ${
                  systemDark
                    ? 'border-white/12 bg-[#242426] text-white'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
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
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#242426]'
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
                          draft.icon === iconPath || systemDark
                            ? 'brightness-0 invert opacity-95'
                            : 'brightness-0 opacity-75'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {contextMenu && (() => {
            const target = habits.find((item) => item.id === contextMenu.habitId);
            if (!target) return null;
            const targetChecked = Boolean(target.completedDates?.includes(todayKey));
            return createPortal(
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                style={{ left: contextMenu.x, top: contextMenu.y }}
                className={`fixed z-[10050] w-[168px] rounded-[14px] p-1.5 backdrop-blur-2xl shadow-2xl border ${
                  systemDark
                    ? 'border-white/12 bg-[#2c2c2e]/95 text-white'
                    : 'border-black/[0.08] bg-white/95 text-[#1c1c1e]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    toggleHabitCheckIn(target.id, todayKey);
                    setContextMenu(null);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] transition cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 opacity-75" />
                  <span>
                    {targetChecked
                      ? isZh
                        ? '取消今日打卡'
                        : 'Undo Check-in'
                      : isZh
                      ? '今日打卡'
                      : 'Check In Today'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openEdit(target);
                    setContextMenu(null);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] transition cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5 opacity-75" />
                  <span>{t.editHabit}</span>
                </button>
                <div
                  className={`my-1 h-px ${systemDark ? 'bg-white/[0.10]' : 'bg-black/[0.07]'}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    removeHabit(target.id);
                    setContextMenu(null);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] transition cursor-pointer ${
                    systemDark
                      ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                      : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.habitDeleteHabit}</span>
                </button>
              </div>,
              document.body
            );
          })()}
        </div>
      </div>
    </div>
  );
};
