import { describe, expect, it } from 'vitest';
import { isHabitScheduledToday, type SchedulableHabit } from './habits';

function makeHabit(overrides: Partial<SchedulableHabit>): SchedulableHabit {
  return {
    timeframe: 'day',
    dayPeriod: 1,
    weekDays: [],
    monthDays: [],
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

    // 2026-03-16 is Monday, 2026-03-17 is Tuesday, 2026-03-22 is Sunday
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 16, 9, 0))).toBe(true);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 17, 9, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2026, 2, 22, 9, 0))).toBe(true);
  });

  it('handles monthly schedules including 31st fallback on shorter months', () => {
    const habit = makeHabit({ timeframe: 'month', monthDays: [15, 31] });

    expect(isHabitScheduledToday(habit, new Date(2026, 1, 15, 9, 0))).toBe(true);
    expect(isHabitScheduledToday(habit, new Date(2026, 1, 27, 9, 0))).toBe(false);
    // Feb 28 in non-leap year 2026 triggers monthDay 31
    expect(isHabitScheduledToday(habit, new Date(2026, 1, 28, 9, 0))).toBe(true);
    // Feb 28 in leap year 2028 does not trigger 31; Feb 29 does
    expect(isHabitScheduledToday(habit, new Date(2028, 1, 28, 9, 0))).toBe(false);
    expect(isHabitScheduledToday(habit, new Date(2028, 1, 29, 9, 0))).toBe(true);
  });
});
