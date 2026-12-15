import type { HabitItem } from '../types';

export type SchedulableHabit = Pick<
  HabitItem,
  'timeframe' | 'dayPeriod' | 'repeatFrom' | 'weekDays' | 'monthDays'
> & {
  createdAt?: number;
};

/**
 * Determines whether a habit should trigger reminders on the calendar date of `now`.
 * Weekday indexing follows 0 = Monday .. 6 = Sunday; month day 31 falls back to the last day of shorter months.
 */
export function isHabitScheduledToday(habit: SchedulableHabit, now: Date): boolean {
  if (habit.timeframe === 'day') {
    const period = Math.max(1, habit.dayPeriod || 1);
    if (period === 1) return true;
    const anchor = new Date(habit.repeatFrom ?? habit.createdAt ?? now.getTime());
    anchor.setHours(0, 0, 0, 0);
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today.getTime() - anchor.getTime()) / 86_400_000);
    return diffDays >= 0 && diffDays % period === 0;
  }

  if (habit.timeframe === 'week') {
    const mondayBasedDow = (now.getDay() + 6) % 7;
    return habit.weekDays.includes(mondayBasedDow);
  }

  if (habit.timeframe === 'month') {
    const dom = now.getDate();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return habit.monthDays.includes(dom) || (dom === lastDay && habit.monthDays.includes(31));
  }

  return false;
}
