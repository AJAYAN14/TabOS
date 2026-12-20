import React from 'react';
import { Check, Plus } from 'lucide-react';
import type { HabitItem, HabitsWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getLocalDateKey } from '../../engine/todo';
import { isHabitScheduledToday } from '../../engine/habits';
import {
  getMacWidgetSurfaceStyle,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_ROUNDED_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface HabitsWidgetProps {
  data: HabitsWidgetData;
  widthCells: number;
  heightCells: number;
  preview?: boolean;
  onOpenModal: () => void;
}

const PREVIEW_HABITS: HabitItem[] = [
  {
    id: 'preview-h1',
    title: '晨间饮水',
    description: '',
    icon: './static/images/habit-icons/1.png',
    color: '#007aff',
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
    reminders: [{ id: 'r1', hours: 8, minutes: 30 }],
    completedDates: [getLocalDateKey()],
    createdAt: 0,
  },
  {
    id: 'preview-h2',
    title: '阅读 30 分钟',
    description: '',
    icon: './static/images/habit-icons/2.png',
    color: '#34c759',
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
    reminders: [{ id: 'r2', hours: 21, minutes: 0 }],
    completedDates: [],
    createdAt: 0,
  },
  {
    id: 'preview-h3',
    title: '户外散步',
    description: '',
    icon: './static/images/habit-icons/3.png',
    color: '#ff9500',
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
    reminders: [{ id: 'r3', hours: 18, minutes: 0 }],
    completedDates: [],
    createdAt: 0,
  },
  {
    id: 'preview-h4',
    title: '早睡休息',
    description: '',
    icon: './static/images/habit-icons/4.png',
    color: '#af52de',
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
    reminders: [{ id: 'r4', hours: 23, minutes: 0 }],
    completedDates: [],
    createdAt: 0,
  },
];

export const HabitsWidget: React.FC<HabitsWidgetProps> = ({
  data,
  widthCells,
  heightCells,
  preview = false,
  onOpenModal,
}) => {
  const t = useT();
  const habits = useAppStore((s) => s.habits);
  const editMode = useAppStore((s) => s.editMode);
  const toggleHabitCheckIn = useAppStore((s) => s.toggleHabitCheckIn);
  const systemDark = useSystemDark();

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const accentBlue = isDark ? MAC_BLUE_DARK : MAC_BLUE;
  const todayKey = getLocalDateKey();

  const displayHabits = preview && habits.length === 0 ? PREVIEW_HABITS : habits;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_ROUNDED_FONT,
  };

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1d1d1f]';
  const textMuted = isDark ? 'text-white/50' : 'text-[#8e8e93]';
  const subCardBg = isDark ? 'bg-white/[0.07]' : 'bg-black/[0.04]';
  const dividerClass = isDark ? 'border-white/[0.08]' : 'border-black/[0.06]';

  const today = new Date();
  const scheduledToday = displayHabits.filter((h) => isHabitScheduledToday(h, today));
  const doneCount = scheduledToday.filter((h) => h.completedDates?.includes(todayKey)).length;

  const handleCheckIn = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (preview || editMode) return;
    toggleHabitCheckIn(id, todayKey);
  };

  if (displayHabits.length === 0) {
    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col items-center justify-center gap-[0.9vmin] ${MAC_WIDGET_RADIUS_CLASS} p-[1.8vmin] cursor-pointer select-none overflow-hidden ${textPrimary}`}
      >
        <div
          className={`flex h-[4.4vmin] w-[4.4vmin] items-center justify-center rounded-full ${
            isDark ? 'bg-white/12 text-white/80' : 'bg-black/6 text-[#1d1d1f]/75'
          }`}
        >
          <Plus className="h-[2.2vmin] w-[2.2vmin] stroke-[2.2]" />
        </div>
        <span className={`text-[1.25vmin] font-medium ${textMuted}`}>{t.newHabit}</span>
      </div>
    );
  }

  const renderCheckButton = (h: HabitItem, sizeClass: string) => {
    const checked = Boolean(h.completedDates?.includes(todayKey));
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => handleCheckIn(e, h.id)}
        aria-label={checked ? t.habitCheckedToday : t.habitCheckIn}
        className={`flex shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all cursor-pointer ${sizeClass} ${
          checked
            ? 'text-white scale-95'
            : isDark
            ? 'border-white/28 hover:border-white/55'
            : 'border-[#c7c7cc] hover:border-[#8e8e93]'
        }`}
        style={checked ? { backgroundColor: h.color, borderColor: h.color } : undefined}
      >
        {checked && <Check className="h-[68%] w-[68%] stroke-[3]" />}
      </button>
    );
  };

  if (is2x1) {
    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} px-[1.9vmin] py-[1.4vmin] cursor-pointer select-none overflow-hidden ${textPrimary}`}
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="text-[1.35vmin] font-bold tracking-tight" style={{ color: accentBlue }}>
            {t.habitsTitle}
          </span>
          <span className={`text-[1.15vmin] font-semibold tabular-nums ${textMuted}`}>
            {doneCount}/{scheduledToday.length || displayHabits.length}
          </span>
        </div>

        <div className="grid flex-1 min-h-0 grid-cols-2 grid-rows-2 gap-[0.8vmin] pt-[0.6vmin]">
          {displayHabits.slice(0, 4).map((h) => {
            const checked = Boolean(h.completedDates?.includes(todayKey));
            return (
              <div
                key={h.id}
                className={`flex items-center justify-between gap-[0.75vmin] rounded-[1.3vmin] px-[0.8vmin] py-[0.45vmin] overflow-hidden ${subCardBg}`}
              >
                <div className="flex min-w-0 items-center gap-[0.7vmin]">
                  <div
                    className="flex h-[2.5vmin] w-[2.5vmin] shrink-0 items-center justify-center rounded-[0.75vmin]"
                    style={{ backgroundColor: h.color }}
                  >
                    <img
                      src={h.icon}
                      alt=""
                      className="h-[62%] w-[62%] object-contain brightness-0 invert"
                    />
                  </div>
                  <span
                    className={`truncate text-[1.2vmin] font-medium ${
                      checked ? 'line-through opacity-55' : ''
                    }`}
                  >
                    {h.title}
                  </span>
                </div>
                {renderCheckButton(h, 'h-[1.7vmin] w-[1.7vmin]')}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (is2x2) {
    const targetTotal = scheduledToday.length || displayHabits.length;
    const pct = targetTotal > 0 ? Math.round((doneCount / targetTotal) * 100) : 0;

    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[2.1vmin] cursor-pointer select-none overflow-hidden ${textPrimary}`}
      >
        <div className="shrink-0 space-y-[0.75vmin]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[1.85vmin] font-bold tracking-tight" style={{ color: accentBlue }}>
              {t.habitsTitle}
            </span>
            <span className={`text-[1.3vmin] font-semibold tabular-nums ${textMuted}`}>
              {doneCount}/{targetTotal}
            </span>
          </div>
          <div
            className={`h-[0.45vmin] w-full overflow-hidden rounded-full ${
              isDark ? 'bg-white/10' : 'bg-black/[0.07]'
            }`}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${pct}%`, backgroundColor: accentBlue }}
            />
          </div>
        </div>

        <div className="mt-[1.2vmin] grid flex-1 min-h-0 grid-cols-2 grid-rows-2 gap-[1.2vmin]">
          {displayHabits.slice(0, 4).map((h) => {
            const checked = Boolean(h.completedDates?.includes(todayKey));
            return (
              <div
                key={h.id}
                className={`flex flex-col justify-between rounded-[1.8vmin] p-[1.3vmin] overflow-hidden ${subCardBg}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className="flex h-[3.8vmin] w-[3.8vmin] items-center justify-center rounded-[1.1vmin]"
                    style={{ backgroundColor: h.color }}
                  >
                    <img
                      src={h.icon}
                      alt=""
                      className="h-[60%] w-[60%] object-contain brightness-0 invert"
                    />
                  </div>
                  {renderCheckButton(h, 'h-[2.1vmin] w-[2.1vmin]')}
                </div>
                <div className="min-w-0">
                  <div
                    className={`truncate text-[1.38vmin] font-semibold ${
                      checked ? 'line-through opacity-55' : ''
                    }`}
                  >
                    {h.title}
                  </div>
                  <div className={`truncate text-[1.08vmin] ${textMuted}`}>
                    {checked ? t.habitCheckedToday : t.habitCheckIn}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => {
        if (!preview) onOpenModal();
      }}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[1.6vmin] cursor-pointer select-none overflow-hidden ${textPrimary}`}
    >
      <div className="flex items-center justify-between gap-1 shrink-0">
        <span className="truncate text-[1.38vmin] font-bold" style={{ color: accentBlue }}>
          {t.habitsTitle}
        </span>
        <span className={`text-[1.25vmin] font-bold tabular-nums ${textMuted}`}>
          {doneCount}/{scheduledToday.length || displayHabits.length}
        </span>
      </div>

      <div className="mt-[0.6vmin] flex-1 min-h-0 space-y-[0.55vmin] overflow-hidden">
        {displayHabits.slice(0, 3).map((h, idx) => {
          const checked = Boolean(h.completedDates?.includes(todayKey));
          return (
            <div
              key={h.id}
              className={`flex items-center justify-between gap-[0.65vmin] ${
                idx > 0 ? `border-t pt-[0.5vmin] ${dividerClass}` : ''
              }`}
            >
              <div className="flex min-w-0 items-center gap-[0.6vmin]">
                <span
                  className="flex h-[2vmin] w-[2vmin] shrink-0 items-center justify-center rounded-[0.55vmin]"
                  style={{ backgroundColor: h.color }}
                >
                  <img
                    src={h.icon}
                    alt=""
                    className="h-[64%] w-[64%] object-contain brightness-0 invert"
                  />
                </span>
                <span
                  className={`truncate text-[1.15vmin] font-medium ${
                    checked ? 'line-through opacity-50' : ''
                  }`}
                >
                  {h.title}
                </span>
              </div>
              {renderCheckButton(h, 'h-[1.5vmin] w-[1.5vmin]')}
            </div>
          );
        })}
      </div>
    </div>
  );
};
