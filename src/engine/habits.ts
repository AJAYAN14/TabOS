import { getIntlLocale, isZhLang, type SupportedLang } from '../i18n/types';
import type { HabitItem, HabitReminder } from '../types';
import { getLocalDateKey } from './todo';

export type SchedulableHabit = Pick<
  HabitItem,
  'timeframe' | 'dayPeriod' | 'repeatFrom' | 'weekDays' | 'monthDays'
> & {
  createdAt?: number;
};

export interface RecentHabitDay {
  key: string;
  dayNum: number;
  weekLabel: string;
  isToday: boolean;
}

export interface HabitsSummaryStats {
  total: number;
  scheduledTotal: number;
  doneToday: number;
  todayPct: number;
  weekPct: number;
  bestStreak: number;
}

const WEEK_LABELS_ZH = ['一', '二', '三', '四', '五', '六', '日'];
const WEEK_LABELS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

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

export function getRecentHabitDays(
  count: number,
  now: Date = new Date(),
  lang: SupportedLang = 'zh-CN'
): RecentHabitDay[] {
  const safeCount = Math.max(1, Math.floor(count));
  const intl = getIntlLocale(lang);
  const days: RecentHabitDay[] = [];

  for (let i = safeCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const dow = (d.getDay() + 6) % 7;
    const weekLabel = isZhLang(lang)
      ? WEEK_LABELS_ZH[dow]
      : lang === 'en'
        ? WEEK_LABELS_EN[dow]
        : new Intl.DateTimeFormat(intl, { weekday: 'narrow' }).format(d);
    days.push({
      key: getLocalDateKey(d),
      dayNum: d.getDate(),
      weekLabel,
      isToday: i === 0,
    });
  }

  return days;
}

/**
 * Computes consecutive check-in days ending today (or yesterday if today is not checked yet).
 */
export function getHabitStreak(
  completedDates: readonly string[] | undefined,
  now: Date = new Date()
): number {
  if (!completedDates || completedDates.length === 0) return 0;
  const dateSet = new Set(completedDates);
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (!dateSet.has(getLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (dateSet.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getHabitCompletionRate(
  completedDates: readonly string[] | undefined,
  days: readonly RecentHabitDay[]
): number {
  if (days.length === 0 || !completedDates || completedDates.length === 0) return 0;
  const dateSet = new Set(completedDates);
  const doneCount = days.reduce((acc, d) => acc + (dateSet.has(d.key) ? 1 : 0), 0);
  return Math.round((doneCount / days.length) * 100);
}

export function getHabitsSummaryStats(
  habits: readonly HabitItem[],
  now: Date = new Date()
): HabitsSummaryStats {
  const total = habits.length;
  if (total === 0) {
    return {
      total: 0,
      scheduledTotal: 0,
      doneToday: 0,
      todayPct: 0,
      weekPct: 0,
      bestStreak: 0,
    };
  }

  const todayKey = getLocalDateKey(now);
  const scheduled = habits.filter((h) => isHabitScheduledToday(h, now));
  const targetList = scheduled.length > 0 ? scheduled : habits;
  const doneToday = targetList.filter((h) => h.completedDates?.includes(todayKey)).length;
  const todayPct = Math.round((doneToday / targetList.length) * 100);

  const weekDays = getRecentHabitDays(7, now);
  const weekDone = habits.reduce((acc, h) => {
    const set = new Set(h.completedDates ?? []);
    return acc + weekDays.reduce((s, d) => s + (set.has(d.key) ? 1 : 0), 0);
  }, 0);
  const weekPct = Math.round((weekDone / (total * 7)) * 100);
  const bestStreak = habits.reduce(
    (max, h) => Math.max(max, getHabitStreak(h.completedDates, now)),
    0
  );

  return {
    total,
    scheduledTotal: targetList.length,
    doneToday,
    todayPct,
    weekPct,
    bestStreak,
  };
}

export function formatHabitReminderTime(
  reminder: Pick<HabitReminder, 'hours' | 'minutes'>,
  timeFormat: 12 | 24 = 24
): string {
  const mm = String(reminder.minutes).padStart(2, '0');
  if (timeFormat === 12) {
    const period = reminder.hours >= 12 ? 'PM' : 'AM';
    const h12 = reminder.hours % 12 === 0 ? 12 : reminder.hours % 12;
    return `${h12}:${mm} ${period}`;
  }
  return `${String(reminder.hours).padStart(2, '0')}:${mm}`;
}

export function formatHabitScheduleLabel(
  habit: SchedulableHabit,
  lang: SupportedLang = 'zh-CN'
): string {
  const isZh = isZhLang(lang);
  if (habit.timeframe === 'day') {
    const period = Math.max(1, habit.dayPeriod || 1);
    if (period === 1) return isZh ? '每天' : 'Daily';
    return isZh ? `每 ${period} 天` : `Every ${period}d`;
  }

  if (habit.timeframe === 'week') {
    const days = [...habit.weekDays].sort((a, b) => a - b);
    if (days.length === 7) return isZh ? '每天' : 'Daily';
    if (days.length === 5 && days.every((d, i) => d === i)) {
      return isZh ? '工作日' : 'Weekdays';
    }
    if (days.length === 2 && days[0] === 5 && days[1] === 6) {
      return isZh ? '周末' : 'Weekends';
    }
    return isZh ? `每周 ${days.length} 次` : `${days.length}x / week`;
  }

  if (habit.timeframe === 'month') {
    return isZh ? `每月 ${habit.monthDays.length} 次` : `${habit.monthDays.length}x / month`;
  }

  return isZh ? '自定义' : 'Custom';
}

interface HabitAppearanceRule {
  keywords: readonly string[];
  iconIndex: number;
  color: string;
}

const HABIT_APPEARANCE_RULES: readonly HabitAppearanceRule[] = [
  { keywords: ['饮水', '喝水', '补水', '温水', '水杯', 'water', 'hydrate', 'drink'], iconIndex: 16, color: '#007aff' },
  { keywords: ['咖啡', '茶', 'coffee', 'tea'], iconIndex: 19, color: '#e88358' },
  { keywords: ['戒酒', '酒精', '微醺', 'alcohol', 'wine', 'beer'], iconIndex: 20, color: '#e75757' },
  { keywords: ['奶瓶', '育儿', '喂奶', 'baby'], iconIndex: 17, color: '#e88358' },
  { keywords: ['阅读', '读书', '看书', '书籍', '论文', 'read', 'book'], iconIndex: 23, color: '#34c759' },
  { keywords: ['英语', '外语', '英文', '翻译', '单词', '背词', '口语', '日语', '法语', 'english', 'language', 'vocab'], iconIndex: 25, color: '#2e86de' },
  { keywords: ['听力', '播客', '听书', '音乐', '音频', 'podcast', 'listen', 'music', 'audio'], iconIndex: 37, color: '#633fff' },
  { keywords: ['学习', '备考', '复习', '课程', '上课', '刷题', '网课', '考研', 'study', 'course', 'exam', 'learn'], iconIndex: 24, color: '#2e86de' },
  { keywords: ['冥想', '正念', '呼吸', '思考', '记忆', '专注', '脑力', 'meditat', 'breath', 'mindful', 'focus'], iconIndex: 22, color: '#633fff' },
  { keywords: ['睡觉', '早睡', '入睡', '午睡', '睡眠', '熄灯', 'sleep', 'bedtime', 'nap'], iconIndex: 31, color: '#5856d6' },
  { keywords: ['晚间', '睡前', '夜晚', '熬夜', 'night', 'evening'], iconIndex: 32, color: '#5856d6' },
  { keywords: ['休息', '放松', '沙发', 'rest', 'relax'], iconIndex: 30, color: '#8395a7' },
  { keywords: ['吃药', '服药', '药片', '维生素', '维他命', '保健品', '钙片', '益生菌', 'medicine', 'pill', 'vitamin'], iconIndex: 27, color: '#e75757' },
  { keywords: ['水果', '苹果', '蔬菜', '减脂', '轻食', '饮食', '戒糖', '早餐', 'fruit', 'apple', 'diet', 'eat', 'vegetable'], iconIndex: 29, color: '#34c759' },
  { keywords: ['运动', '跑步', '慢跑', '快走', '散步', '健身', '锻炼', '燃脂', '跳绳', '骑行', '游泳', '瑜伽', '拉伸', '力量', 'workout', 'run', 'walk', 'gym', 'fitness', 'yoga', 'exercise'], iconIndex: 12, color: '#ff9500' },
  { keywords: ['写作', '日记', '手账', '练字', '画画', '笔记', '随笔', '代码', '编程', 'write', 'journal', 'diary', 'draw', 'code'], iconIndex: 6, color: '#2e86de' },
  { keywords: ['整理', '收拾', '断舍离', '归档', '打扫', '清洁', 'clean', 'organize', 'tidy'], iconIndex: 26, color: '#8395a7' },
  { keywords: ['记账', '省钱', '存钱', '预算', '消费', '理财', '购物', 'budget', 'save', 'money', 'expense'], iconIndex: 42, color: '#10ac84' },
  { keywords: ['浇花', '绿植', '养花', '种花', 'plant', 'garden'], iconIndex: 41, color: '#10ac84' },
  { keywords: ['铲屎', '喂猫', '猫咪', 'cat'], iconIndex: 38, color: '#e88358' },
  { keywords: ['遛狗', '喂狗', '小狗', 'dog'], iconIndex: 39, color: '#e88358' },
  { keywords: ['宠物', 'pet'], iconIndex: 40, color: '#e88358' },
  { keywords: ['电话', '家人', '父母', '问候', 'call', 'phone', 'family'], iconIndex: 36, color: '#34c759' },
  { keywords: ['社交', '朋友', '联系', '沟通', 'social', 'friend'], iconIndex: 33, color: '#0abde3' },
  { keywords: ['视频', '拍摄', '剪辑', 'vlog', 'video', 'film'], iconIndex: 35, color: '#e75757' },
  { keywords: ['复盘', '总结', '统计', '周报', '计划', 'review', 'plan', 'report'], iconIndex: 7, color: '#2e86de' },
  { keywords: ['灵感', '想法', '创意', 'idea', 'creative'], iconIndex: 5, color: '#ff9500' },
  { keywords: ['冲刺', '项目', '推进', '突破', 'project', 'sprint', 'rocket'], iconIndex: 15, color: '#e75757' },
  { keywords: ['早起', '能量', '效率', '醒来', 'energy', 'wake', 'morning'], iconIndex: 10, color: '#ff9500' },
  { keywords: ['感恩', '爱心', '健康', '情绪', '关怀', 'heart', 'health', 'gratitude'], iconIndex: 4, color: '#ff2d55' },
];

/**
 * Matches a habit title/description to the most suitable built-in icon (1..63) and accent color.
 */
export function inferHabitAppearance(
  title: string,
  description = ''
): { icon: string; color: string } {
  const haystack = `${title} ${description}`.toLowerCase();
  for (const rule of HABIT_APPEARANCE_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return {
        icon: `./static/images/habit-icons/${rule.iconIndex}.png`,
        color: rule.color,
      };
    }
  }
  return {
    icon: './static/images/habit-icons/1.png',
    color: '#007aff',
  };
}

