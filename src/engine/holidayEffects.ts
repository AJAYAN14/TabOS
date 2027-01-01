import { getCnOfficialHolidayDaysForYear } from './holidays';

export type HolidayEffectId =
  | 'spring'
  | 'lantern'
  | 'dragon'
  | 'midautumn'
  | 'christmas'
  | 'halloween'
  | 'valentine'
  | 'newyear';

export type HolidayEffectRegion = 'cn' | 'intl';

export interface HolidayEffectMeta {
  id: HolidayEffectId;
  region: HolidayEffectRegion;
  label: string;
  dateHint: string;
  summary: string;
}

export const HOLIDAY_EFFECT_DEV_EMAILS = new Set<string>([
  'a.jian0629@gmail.com',
]);

export function isHolidayEffectDeveloper(email: string | null | undefined): boolean {
  if (!email) return false;
  return HOLIDAY_EFFECT_DEV_EMAILS.has(email.trim().toLowerCase());
}

export const HOLIDAY_EFFECT_OPTIONS: readonly HolidayEffectMeta[] = [
  {
    id: 'spring',
    region: 'cn',
    label: '春节 · 烟花与灯笼',
    dateHint: '农历除夕至正月',
    summary: '红灯笼飘摇与多层烟花绽放',
  },
  {
    id: 'lantern',
    region: 'cn',
    label: '元宵节 · 孔明灯',
    dateHint: '农历正月十五',
    summary: '暖光天灯缓缓升空',
  },
  {
    id: 'dragon',
    region: 'cn',
    label: '端午节 · 龙舟竞渡',
    dateHint: '农历五月初五',
    summary: '底部碧波龙舟与翠绿竹叶',
  },
  {
    id: 'midautumn',
    region: 'cn',
    label: '中秋节 · 满月桂花雨',
    dateHint: '农历八月十五',
    summary: '柔和满月光晕与金桂花瓣',
  },
  {
    id: 'christmas',
    region: 'intl',
    label: '圣诞节 · 飘雪与彩灯',
    dateHint: '公历 12 月 25 日',
    summary: '顶部闪烁彩灯串与分层飘雪',
  },
  {
    id: 'halloween',
    region: 'intl',
    label: '万圣节 · 南瓜与蝙蝠',
    dateHint: '公历 10 月 31 日',
    summary: '橙月蝙蝠掠影与眨眼南瓜灯',
  },
  {
    id: 'valentine',
    region: 'intl',
    label: '情人节 · 心形气泡雨',
    dateHint: '公历 2 月 14 日',
    summary: '柔粉漂浮爱心粒子',
  },
  {
    id: 'newyear',
    region: 'intl',
    label: '元旦跨年 · 礼花彩纸',
    dateHint: '公历 1 月 1 日',
    summary: '双侧礼花炮与旋转彩纸瀑布',
  },
];

export const HOLIDAY_EFFECT_DEBUG_EVENT = 'tabos:holiday-effect-debug';

export interface HolidayEffectDebugState {
  overrideId: HolidayEffectId | null;
  burstNonce: number;
}

let currentDebugState: HolidayEffectDebugState = {
  overrideId: null,
  burstNonce: 0,
};

export function getHolidayEffectDebugState(): HolidayEffectDebugState {
  return currentDebugState;
}

export function setHolidayEffectDebugOverride(overrideId: HolidayEffectId | null): void {
  currentDebugState = {
    overrideId,
    burstNonce: currentDebugState.burstNonce + 1,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<HolidayEffectDebugState>(HOLIDAY_EFFECT_DEBUG_EVENT, {
        detail: currentDebugState,
      })
    );
  }
}

export function triggerHolidayEffectDebugBurst(): void {
  currentDebugState = {
    ...currentDebugState,
    burstNonce: currentDebugState.burstNonce + 1,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<HolidayEffectDebugState>(HOLIDAY_EFFECT_DEBUG_EVENT, {
        detail: currentDebugState,
      })
    );
  }
}

const KNOWN_LANTERN_DATES: Readonly<Record<string, string>> = {
  '2026': '2026-03-03',
  '2027': '2027-02-20',
  '2028': '2028-02-09',
};

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function detectTodayHolidayEffect(date = new Date()): HolidayEffectId | null {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const dateKey = toLocalDateKey(date);

  if (month === 1 && day <= 2) return 'newyear';
  if (month === 2 && day === 14) return 'valentine';
  if (month === 10 && day === 31) return 'halloween';
  if (month === 12 && day >= 24 && day <= 26) return 'christmas';
  if (KNOWN_LANTERN_DATES[String(year)] === dateKey) return 'lantern';

  const official = getCnOfficialHolidayDaysForYear(year);
  const hit = official.days.find((entry) => entry.isOffDay && entry.date === dateKey);
  if (hit) {
    if (hit.name.includes('春节')) return 'spring';
    if (hit.name.includes('端午')) return 'dragon';
    if (hit.name.includes('中秋')) return 'midautumn';
    if (hit.name.includes('元旦')) return 'newyear';
  }

  return null;
}
