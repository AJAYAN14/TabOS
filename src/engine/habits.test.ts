import { describe, expect, it } from 'vitest';
import {
  formatHabitReminderTime,
  formatHabitScheduleLabel,
  getHabitCompletionRate,
  getHabitsSummaryStats,
  getHabitStreak,
  getRecentHabitDays,
  inferHabitAppearance,
  isHabitScheduledToday,
  type SchedulableHabit,
} from './habits';
import type { HabitItem } from '../types';

function makeHabit(overrides: Partial<SchedulableHabit>): SchedulableHabit {
  return {
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
    ...overrides,
  };
}

function makeFullHabit(overrides: Partial<HabitItem>): HabitItem {
  return {
    id: 'h1',
    title: '晨间饮水',
    description: '',
    icon: './static/images/habit-icons/1.png',
    color: '#007aff',
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
    reminders: [{ id: 'r1', hours: 8, minutes: 0 }],
    completedDates: [],
    createdAt: 0,
    ...overrides,
  };
}

describe('isHabitScheduledToday', () => {
  it('triggers every day when timeframe is day and dayPeriod is 1', () => {
    const habit = makeHabit({ timeframe: 'day', dayPeriod: 1 });
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 15, 9, 0))).toBe(true);
  });

  it('triggers on exact dayPeriod multiples from repeatFrom anchor', () => {
    const anchor = new Date(2026, 2, 10, 14, 30).getTime();
    const habit = makeHabit({ timeframe: 'day', dayPeriod: 3, repeatFrom: anchor });

    expect(isHabitScheduledToday(habit, new Date(2026, 2, 9, 8, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 10, 8, 0))).toBe(true);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 11, 8, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 13, 8, 0))).toBe(true);
  });

  it('falls back to createdAt when repeatFrom is absent', () => {
    const createdAt = new Date(2026, 2, 10, 20, 0).getTime();
    const habit = makeHabit({ timeframe: 'day', dayPeriod: 2, createdAt });

    expect(isHabitScheduledToday(habit, new Date(2026, 2, 11, 9, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 12, 9, 0))).toBe(true);
  });

  it('matches Monday-based weekday indexing (0 = Mon .. 6 = Sun)', () => {
    const habit = makeHabit({ timeframe: 'week', weekDays: [0, 6] });

    expect(isHabitScheduledToday(habit, new Date(2026, 2, 16, 9, 0))).toBe(true);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 17, 9, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 22, 9, 0))).toBe(true);
  });

  it('handles monthly schedules including 31st fallback on shorter months', () => {
    const habit = makeHabit({ timeframe: 'month', monthDays: [15, 31] });

    expect(isHabitScheduledToday(habit, new Date(2026, 1, 15, 9, 0))).toBe(true);
    expect(isHabitScheduledToday(habit, new Date(2026, 1, 27, 9, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2026, 1, 28, 9, 0))).toBe(true);
    expect(isHabitScheduledToday(habit, new Date(2028, 1, 28, 9, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2028, 1, 29, 9, 0))).toBe(true);
  });
});

describe('habit stats helpers', () => {
  it('computes recent days with today as the last element', () => {
    const now = new Date(2026, 2, 20, 10, 0);
    const days = getRecentHabitDays(7, now, 'zh-CN');
    expect(days).toHaveLength(7);
    expect(days[6].isToday).toBe(true);
    expect(days[6].dayNum).toBe(20);
    expect(days[0].dayNum).toBe(14);
  });

  it('computes streaks including preserving yesterday streak before today check-in', () => {
    const now = new Date(2026, 2, 20, 8, 0);
    expect(getHabitStreak([], now)).toBe(0);
    expect(getHabitStreak(['2026-03-18', '2026-03-19'], now)).toBe(2);
    expect(getHabitStreak(['2026-03-18', '2026-03-19', '2026-03-20'], now)).toBe(3);
    expect(getHabitStreak(['2026-03-17', '2026-03-19'], now)).toBe(1);
  });

  it('computes completion rate and summary stats accurately', () => {
    const now = new Date(2026, 2, 20, 10, 0);
    const days = getRecentHabitDays(7, now);
    expect(getHabitCompletionRate(['2026-03-19', '2026-03-20'], days)).toBe(29);

    const h1 = makeFullHabit({
      id: 'h1',
      completedDates: ['2026-03-18', '2026-03-19', '2026-03-20'],
    });
    const h2 = makeFullHabit({
      id: 'h2',
      completedDates: ['2026-03-19'],
    });
    const stats = getHabitsSummaryStats([h1, h2], now);
    expect(stats.total).toBe(2);
    expect(stats.doneToday).toBe(1);
    expect(stats.todayPct).toBe(50);
    expect(stats.bestStreak).toBe(3);
    expect(stats.weekPct).toBe(29);
  });

  it('formats reminder time and schedule labels', () => {
    expect(formatHabitReminderTime({ hours: 8, minutes: 5 }, 24)).toBe('08:05');
    expect(formatHabitReminderTime({ hours: 0, minutes: 30 }, 12)).toBe('12:30 AM');
    expect(formatHabitReminderTime({ hours: 15, minutes: 0 }, 12)).toBe('3:00 PM');

    expect(formatHabitScheduleLabel(makeHabit({ timeframe: 'day', dayPeriod: 1 }), 'zh-CN')).toBe('每天');
    expect(formatHabitScheduleLabel(makeHabit({ timeframe: 'day', dayPeriod: 3 }), 'zh-CN')).toBe('每 3 天');
    expect(formatHabitScheduleLabel(makeHabit({ timeframe: 'week', weekDays: [0, 1, 2, 3, 4] }), 'zh-CN')).toBe('工作日');
    expect(formatHabitScheduleLabel(makeHabit({ timeframe: 'week', weekDays: [5, 6] }), 'zh-CN')).toBe('周末');
    expect(formatHabitScheduleLabel(makeHabit({ timeframe: 'month', monthDays: [1, 15] }), 'zh-CN')).toBe('每月 2 次');
  });

  it('infers matching icon and color from habit title and description', () => {
    expect(inferHabitAppearance('晨间饮水').icon).toBe('./static/images/habit-icons/16.png');
    expect(inferHabitAppearance('阅读 30 分钟').icon).toBe('./static/images/habit-icons/23.png');
    expect(inferHabitAppearance('户外慢跑').icon).toBe('./static/images/habit-icons/12.png');
    expect(inferHabitAppearance('早睡休息').icon).toBe('./static/images/habit-icons/31.png');
    expect(inferHabitAppearance('午间正念呼吸').icon).toBe('./static/images/habit-icons/22.png');
    expect(inferHabitAppearance('英文播客听力').icon).toBe('./static/images/habit-icons/25.png');
    expect(inferHabitAppearance('自定义未知事项')).toEqual({
      icon: './static/images/habit-icons/1.png',
      color: '#007aff',
    });
  });
});
