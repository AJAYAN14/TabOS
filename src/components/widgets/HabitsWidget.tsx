import React, { useMemo } from 'react';
import { Check, ChevronRight, Plus } from 'lucide-react';
import type { HabitItem, HabitsWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { getLocalDateKey } from '../../engine/todo';
import {
  getHabitCompletionRate,
  getHabitsSummaryStats,
  getHabitStreak,
  getRecentHabitDays,
} from '../../engine/habits';
import {
  getWidgetSurfaceStyle,
  MAC_ROUNDED_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  normalizeHexColor,
  useWidgetSurface,
} from './widgetTheme';

interface HabitsWidgetProps {
  data: HabitsWidgetData;
  widthCells: number;
  heightCells: number;
  preview?: boolean;
  onOpenModal: () => void;
}

export const HABIT_RING_COLORS = {
  light: {
    done: '#ff2d55',
    doneText: '#d91f48',
    doneTrack: 'rgba(255, 45, 85, 0.14)',
    week: '#34c759',
    weekText: '#1c9b3c',
    weekTrack: 'rgba(52, 199, 89, 0.14)',
    streak: '#32ade6',
    streakText: '#0c7fb5',
    streakTrack: 'rgba(50, 173, 230, 0.16)',
  },
  dark: {
    done: '#ff375f',
    doneText: '#ff6e8a',
    doneTrack: 'rgba(255, 55, 95, 0.22)',
    week: '#30d158',
    weekText: '#56e679',
    weekTrack: 'rgba(48, 209, 88, 0.22)',
    streak: '#64d2ff',
    streakText: '#82dcff',
    streakTrack: 'rgba(100, 210, 255, 0.22)',
  },
} as const;

export function hexToRgba(hex: string, alpha: number): string {
  const safe = normalizeHexColor(hex, '#007aff').slice(1);
  const r = parseInt(safe.slice(0, 2), 16);
  const g = parseInt(safe.slice(2, 4), 16);
  const b = parseInt(safe.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const HabitTintedIcon: React.FC<{
  src: string;
  color: string;
  className?: string;
}> = ({ src, color, className = 'h-4 w-4' }) => {
  const style: React.CSSProperties = {
    backgroundColor: color,
    WebkitMaskImage: `url(${src})`,
    maskImage: `url(${src})`,
    WebkitMaskSize: 'contain',
    maskSize: 'contain',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
    maskPosition: 'center',
  };
  return <span aria-hidden="true" className={`inline-block shrink-0 ${className}`} style={style} />;
};

export const HabitProgressRing: React.FC<{
  percent: number;
  size?: number | string;
  strokeWidth?: number;
  color: string;
  trackColor: string;
  className?: string;
}> = ({ percent, size = 44, strokeWidth = 4, color, trackColor, className = '' }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const vb = 100;
  const sw = typeof size === 'number' ? (strokeWidth / size) * vb : strokeWidth;
  const r = (vb - sw) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);
  const dimStyle =
    typeof size === 'number' ? { width: size, height: size } : { width: size, height: size };

  return (
    <svg
      viewBox={`0 0 ${vb} ${vb}`}
      style={dimStyle}
      className={`-rotate-90 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <circle
        cx={vb / 2}
        cy={vb / 2}
        r={r}
        fill="none"
        stroke={trackColor}
        strokeWidth={sw}
      />
      <circle
        cx={vb / 2}
        cy={vb / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        className="transition-[stroke-dashoffset] duration-500 ease-out"
      />
    </svg>
  );
};

export const HabitTripleRings: React.FC<{
  todayPct: number;
  weekPct: number;
  streakPct: number;
  isDark: boolean;
  size?: number | string;
  className?: string;
}> = ({ todayPct, weekPct, streakPct, isDark, size = 104, className = '' }) => {
  const palette = isDark ? HABIT_RING_COLORS.dark : HABIT_RING_COLORS.light;
  const vb = 100;
  const sw = 10.2;
  const gap = sw * 1.24;
  const r1 = (vb - sw) / 2;
  const r2 = r1 - gap;
  const r3 = r2 - gap;

  const renderArc = (radius: number, pct: number, color: string, track: string) => {
    const clamped = Math.max(0, Math.min(100, pct));
    const c = 2 * Math.PI * radius;
    const offset = c * (1 - clamped / 100);
    return (
      <>
        <circle cx={vb / 2} cy={vb / 2} r={radius} fill="none" stroke={track} strokeWidth={sw} />
        <circle
          cx={vb / 2}
          cy={vb / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </>
    );
  };

  return (
    <svg
      viewBox={`0 0 ${vb} ${vb}`}
      style={{ width: size, height: size }}
      className={`-rotate-90 shrink-0 ${className}`}
      aria-hidden="true"
    >
      {renderArc(r1, todayPct, palette.done, palette.doneTrack)}
      {renderArc(r2, weekPct, palette.week, palette.weekTrack)}
      {renderArc(r3, streakPct, palette.streak, palette.streakTrack)}
    </svg>
  );
};

function buildPreviewHabits(): HabitItem[] {
  const days = getRecentHabitDays(7);
  const d = (offsets: number[]) => offsets.map((idx) => days[idx]?.key).filter(Boolean);
  return [
    {
      id: 'preview-h1',
      title: '晨间饮水',
      description: '起床后 500ml 温水',
      icon: './static/images/habit-icons/1.png',
      color: '#007aff',
      timeframe: 'day',
      dayPeriod: 1,
      weekDays: [],
      monthDays: [],
      reminders: [{ id: 'r1', hours: 8, minutes: 0 }],
      completedDates: d([0, 1, 2, 3, 4, 5, 6]),
      createdAt: 0,
    },
    {
      id: 'preview-h2',
      title: '阅读 30 分钟',
      description: '睡前远离屏幕',
      icon: './static/images/habit-icons/2.png',
      color: '#34c759',
      timeframe: 'day',
      dayPeriod: 1,
      weekDays: [],
      monthDays: [],
      reminders: [{ id: 'r2', hours: 21, minutes: 30 }],
      completedDates: d([0, 1, 3, 4, 5]),
      createdAt: 0,
    },
    {
      id: 'preview-h3',
      title: '户外快走',
      description: '完成日照步行活动',
      icon: './static/images/habit-icons/3.png',
      color: '#ff9500',
      timeframe: 'day',
      dayPeriod: 1,
      weekDays: [],
      monthDays: [],
      reminders: [{ id: 'r3', hours: 18, minutes: 0 }],
      completedDates: d([0, 2, 4, 5, 6]),
      createdAt: 0,
    },
    {
      id: 'preview-h4',
      title: '早睡休息',
      description: '开启睡眠专注模式',
      icon: './static/images/habit-icons/4.png',
      color: '#5856d6',
      timeframe: 'day',
      dayPeriod: 1,
      weekDays: [],
      monthDays: [],
      reminders: [{ id: 'r4', hours: 23, minutes: 0 }],
      completedDates: d([1, 2, 4, 5]),
      createdAt: 0,
    },
  ];
}

export const HabitsWidget: React.FC<HabitsWidgetProps> = ({
  widthCells,
  heightCells,
  preview = false,
  onOpenModal,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const habits = useAppStore((s) => s.habits);
  const editMode = useAppStore((s) => s.editMode);
  const toggleHabitCheckIn = useAppStore((s) => s.toggleHabitCheckIn);
  const surface = useWidgetSurface();

  const isDark = surface.isDark;
  const isZh = lang === 'zh-CN';
  const palette = isDark ? HABIT_RING_COLORS.dark : HABIT_RING_COLORS.light;
  const todayKey = getLocalDateKey();

  const displayHabits = useMemo(
    () => (preview && habits.length === 0 ? buildPreviewHabits() : habits),
    [preview, habits]
  );
  const recent7 = useMemo(() => getRecentHabitDays(7, new Date(), lang), [lang]);
  const stats = useMemo(() => getHabitsSummaryStats(displayHabits), [displayHabits]);
  const streakPct = Math.min(100, Math.round((stats.bestStreak / 14) * 100));

  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const outerStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_ROUNDED_FONT,
    containerType: 'size',
  };

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1d1d1f]';
  const textSecondary = isDark ? 'text-white/60' : 'text-[#6e6e73]';
  const textTertiary = isDark ? 'text-white/40' : 'text-[#8e8e93]';
  const subCardBg = isDark ? 'bg-white/[0.07] hover:bg-white/[0.11]' : 'bg-black/[0.04] hover:bg-black/[0.065]';
  const dividerClass = isDark ? 'border-white/[0.09]' : 'border-black/[0.07]';
  const trackColor = isDark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.08)';

  const handleOpen = () => {
    if (!preview) onOpenModal();
  };

  const handleCheckIn = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (preview || editMode) return;
    toggleHabitCheckIn(id, todayKey);
  };

  const renderCheckCircle = (h: HabitItem, sizeStyle: React.CSSProperties) => {
    const checked = Boolean(h.completedDates?.includes(todayKey));
    const accent = normalizeHexColor(h.color, '#007aff');
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => handleCheckIn(e, h.id)}
        aria-label={checked ? t.habitCheckedToday : t.habitCheckIn}
        style={{
          ...sizeStyle,
          ...(checked
            ? { backgroundColor: accent, boxShadow: 'none' }
            : {
                boxShadow: isDark
                  ? 'inset 0 0 0 1.5px rgba(255,255,255,0.28)'
                  : 'inset 0 0 0 1.5px rgba(0,0,0,0.20)',
              }),
        }}
        className={`flex shrink-0 items-center justify-center rounded-full transition-transform duration-150 active:scale-90 cursor-pointer ${
          checked ? 'text-white' : ''
        }`}
      >
        {checked && <Check className="h-[62%] w-[62%] stroke-[3]" />}
      </button>
    );
  };

  if (displayHabits.length === 0) {
    return (
      <div
        onClick={handleOpen}
        style={outerStyle}
        className={`h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
      >
        <div
          className="flex h-full w-full flex-col items-center justify-center"
          style={{ padding: '10cqmin', gap: '6cqmin' }}
        >
          <div
            className={`flex items-center justify-center rounded-full ${
              isDark ? 'bg-white/12 text-white/80' : 'bg-black/[0.06] text-[#1d1d1f]/75'
            }`}
            style={{ width: '28cqmin', height: '28cqmin' }}
          >
            <Plus className="h-[48%] w-[48%] stroke-[2.2]" />
          </div>
          <span
            className={`font-medium ${textSecondary}`}
            style={{ fontSize: 'clamp(11px, 8.2cqmin, 14px)' }}
          >
            {t.newHabit}
          </span>
        </div>
      </div>
    );
  }

  if (is2x1) {
    return (
      <div
        onClick={handleOpen}
        style={outerStyle}
        className={`h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
      >
        <div
          className="flex h-full w-full items-center"
          style={{ padding: '8cqh 5cqw', gap: '4.5cqw' }}
        >
          <div className="flex shrink-0 flex-col items-center justify-center" style={{ gap: '4cqh' }}>
            <HabitTripleRings
              todayPct={stats.todayPct}
              weekPct={stats.weekPct}
              streakPct={streakPct}
              isDark={isDark}
              size="54cqh"
            />
            <div
              className="flex items-center font-semibold tabular-nums leading-none"
              style={{ fontSize: 'clamp(10px, 8.4cqh, 13px)', gap: '1.2cqw' }}
            >
              <span style={{ color: palette.doneText }}>
                {stats.doneToday}/{stats.scheduledTotal}
              </span>
              <span className={textTertiary}>·</span>
              <span style={{ color: palette.weekText }}>{stats.weekPct}%</span>
            </div>
          </div>

          <div
            className={`flex h-full min-w-0 flex-1 flex-col justify-center border-l ${dividerClass}`}
            style={{ paddingLeft: '4cqw' }}
          >
            {displayHabits.slice(0, 3).map((h, idx) => {
              const checked = Boolean(h.completedDates?.includes(todayKey));
              const accent = normalizeHexColor(h.color, '#007aff');
              return (
                <div
                  key={h.id}
                  className={`flex min-w-0 items-center justify-between ${
                    idx > 0 ? `border-t ${dividerClass}` : ''
                  }`}
                  style={{
                    paddingTop: idx > 0 ? '4.5cqh' : 0,
                    paddingBottom: idx < Math.min(2, displayHabits.length - 1) ? '4.5cqh' : 0,
                    gap: '2.5cqw',
                  }}
                >
                  <div className="flex min-w-0 items-center" style={{ gap: '2.4cqw' }}>
                    <span
                      className="flex shrink-0 items-center justify-center rounded-full"
                      style={{
                        width: '15.5cqh',
                        height: '15.5cqh',
                        backgroundColor: hexToRgba(accent, isDark ? 0.22 : 0.13),
                      }}
                    >
                      <HabitTintedIcon src={h.icon} color={accent} className="h-[54%] w-[54%]" />
                    </span>
                    <span
                      className={`truncate font-medium ${checked ? textTertiary : ''}`}
                      style={{ fontSize: 'clamp(11px, 9.2cqh, 14px)' }}
                    >
                      {h.title}
                    </span>
                  </div>
                  {renderCheckCircle(h, { width: '13cqh', height: '13cqh', minWidth: 16, minHeight: 16 })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (is2x2) {
    return (
      <div
        onClick={handleOpen}
        style={outerStyle}
        className={`h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
      >
        <div
          className="flex h-full w-full flex-col justify-between"
          style={{ padding: '5.5cqmin', gap: '4cqmin' }}
        >
          <div className="flex shrink-0 items-center justify-between">
            <div className="flex items-center" style={{ gap: '3.6cqmin' }}>
              <HabitTripleRings
                todayPct={stats.todayPct}
                weekPct={stats.weekPct}
                streakPct={streakPct}
                isDark={isDark}
                size="19cqmin"
              />
              <div className="min-w-0">
                <div
                  className="font-semibold tracking-[-0.015em] leading-tight"
                  style={{ fontSize: 'clamp(13px, 4.4cqmin, 17px)' }}
                >
                  {isZh ? '今日节律' : 'Daily Rhythm'}
                </div>
                <div
                  className="flex items-center font-medium tabular-nums"
                  style={{ fontSize: 'clamp(11px, 3.3cqmin, 13px)', gap: '2.4cqmin', marginTop: '1cqmin' }}
                >
                  <span style={{ color: palette.doneText }}>
                    {stats.doneToday}/{stats.scheduledTotal}
                  </span>
                  <span style={{ color: palette.weekText }}>{stats.weekPct}%</span>
                  <span style={{ color: palette.streakText }}>
                    {stats.bestStreak}
                    {isZh ? '天' : 'd'}
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight
              className={`shrink-0 ${textTertiary}`}
              style={{ width: '4.5cqmin', height: '4.5cqmin' }}
            />
          </div>

          <div
            className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2"
            style={{ gap: '3.2cqmin' }}
          >
            {displayHabits.slice(0, 4).map((h) => {
              const checked = Boolean(h.completedDates?.includes(todayKey));
              const accent = normalizeHexColor(h.color, '#007aff');
              const weekPct = getHabitCompletionRate(h.completedDates, recent7);
              const streak = getHabitStreak(h.completedDates);
              const dateSet = new Set(h.completedDates ?? []);

              return (
                <div
                  key={h.id}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => handleCheckIn(e, h.id)}
                  className={`flex min-h-0 flex-col justify-between transition-all duration-150 active:scale-[0.97] ${subCardBg}`}
                  style={{
                    borderRadius: '5.5cqmin',
                    padding: '3.4cqmin',
                  }}
                >
                  <div className="flex items-start justify-between" style={{ gap: '2cqmin' }}>
                    <div className="relative flex shrink-0 items-center justify-center">
                      <HabitProgressRing
                        percent={weekPct}
                        size="11cqmin"
                        strokeWidth={9.5}
                        color={accent}
                        trackColor={trackColor}
                      />
                      <span className="pointer-events-none absolute flex items-center justify-center">
                        <HabitTintedIcon src={h.icon} color={accent} className="h-[4.2cqmin] w-[4.2cqmin]" />
                      </span>
                    </div>
                    {renderCheckCircle(h, {
                      width: '5.8cqmin',
                      height: '5.8cqmin',
                      minWidth: 18,
                      minHeight: 18,
                    })}
                  </div>

                  <div className="min-w-0">
                    <div
                      className={`truncate font-semibold leading-snug ${checked ? 'opacity-70' : ''}`}
                      style={{ fontSize: 'clamp(11px, 3.6cqmin, 14px)' }}
                    >
                      {h.title}
                    </div>
                    <div
                      className="flex items-center justify-between"
                      style={{ marginTop: '1.6cqmin', gap: '1.5cqmin' }}
                    >
                      <div className="flex items-center" style={{ gap: '0.9cqmin' }}>
                        {recent7.map((d) => (
                          <span
                            key={d.key}
                            className="rounded-full"
                            style={{
                              width: '1.55cqmin',
                              height: '1.55cqmin',
                              minWidth: 4,
                              minHeight: 4,
                              backgroundColor: dateSet.has(d.key) ? accent : trackColor,
                            }}
                          />
                        ))}
                      </div>
                      <span
                        className={`shrink-0 font-medium tabular-nums ${textTertiary}`}
                        style={{ fontSize: 'clamp(10px, 2.9cqmin, 12px)' }}
                      >
                        {streak}
                        {isZh ? '天' : 'd'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={handleOpen}
      style={outerStyle}
      className={`h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
    >
      <div
        className="flex h-full w-full flex-col items-center justify-between"
        style={{ padding: '9cqmin' }}
      >
        <div className="flex w-full items-center justify-between">
          <span
            className={`font-semibold ${textSecondary}`}
            style={{ fontSize: 'clamp(10px, 7.6cqmin, 13px)' }}
          >
            {isZh ? '节律' : 'Rhythm'}
          </span>
          <span
            className="font-semibold tabular-nums"
            style={{ fontSize: 'clamp(10px, 7.6cqmin, 13px)', color: palette.doneText }}
          >
            {stats.todayPct}%
          </span>
        </div>

        <HabitTripleRings
          todayPct={stats.todayPct}
          weekPct={stats.weekPct}
          streakPct={streakPct}
          isDark={isDark}
          size="56cqmin"
        />

        <div
          className={`font-medium tabular-nums leading-none ${textSecondary}`}
          style={{ fontSize: 'clamp(10px, 7.2cqmin, 12px)' }}
        >
          {stats.doneToday}/{stats.scheduledTotal} · {stats.bestStreak}
          {isZh ? '天' : 'd'}
        </div>
      </div>
    </div>
  );
};
