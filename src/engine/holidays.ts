import type {
  CnHolidayDayEntry,
  CnHolidayYearCache,
  HolidayRegion,
} from '../types';
import { isZhLang, type SupportedLang } from '../i18n/types';
import {
  addDaysToDateKey,
  collectHolidaySpansForCells,
  toDateKey,
  type AllDaySpanInput,
  type CalendarCell,
} from './calendar';

export type ResolvedHolidayRegion = 'cn' | 'us' | 'uk' | 'global';

export const HOLIDAY_CN_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master';

const BUILTIN_CN_OFFICIAL_DAYS: Record<number, readonly CnHolidayDayEntry[]> = {
  2026: [
    { name: '元旦', date: '2026-01-01', isOffDay: true },
    { name: '元旦', date: '2026-01-02', isOffDay: true },
    { name: '元旦', date: '2026-01-03', isOffDay: true },
    { name: '元旦', date: '2026-01-04', isOffDay: false },
    { name: '春节', date: '2026-02-14', isOffDay: false },
    { name: '春节', date: '2026-02-15', isOffDay: true },
    { name: '春节', date: '2026-02-16', isOffDay: true },
    { name: '春节', date: '2026-02-17', isOffDay: true },
    { name: '春节', date: '2026-02-18', isOffDay: true },
    { name: '春节', date: '2026-02-19', isOffDay: true },
    { name: '春节', date: '2026-02-20', isOffDay: true },
    { name: '春节', date: '2026-02-21', isOffDay: true },
    { name: '春节', date: '2026-02-22', isOffDay: true },
    { name: '春节', date: '2026-02-23', isOffDay: true },
    { name: '春节', date: '2026-02-28', isOffDay: false },
    { name: '清明节', date: '2026-04-04', isOffDay: true },
    { name: '清明节', date: '2026-04-05', isOffDay: true },
    { name: '清明节', date: '2026-04-06', isOffDay: true },
    { name: '劳动节', date: '2026-05-01', isOffDay: true },
    { name: '劳动节', date: '2026-05-02', isOffDay: true },
    { name: '劳动节', date: '2026-05-03', isOffDay: true },
    { name: '劳动节', date: '2026-05-04', isOffDay: true },
    { name: '劳动节', date: '2026-05-05', isOffDay: true },
    { name: '劳动节', date: '2026-05-09', isOffDay: false },
    { name: '端午节', date: '2026-06-19', isOffDay: true },
    { name: '端午节', date: '2026-06-20', isOffDay: true },
    { name: '端午节', date: '2026-06-21', isOffDay: true },
    { name: '中秋节', date: '2026-09-25', isOffDay: true },
    { name: '中秋节', date: '2026-09-26', isOffDay: true },
    { name: '中秋节', date: '2026-09-27', isOffDay: true },
    { name: '国庆节', date: '2026-09-20', isOffDay: false },
    { name: '国庆节', date: '2026-10-01', isOffDay: true },
    { name: '国庆节', date: '2026-10-02', isOffDay: true },
    { name: '国庆节', date: '2026-10-03', isOffDay: true },
    { name: '国庆节', date: '2026-10-04', isOffDay: true },
    { name: '国庆节', date: '2026-10-05', isOffDay: true },
    { name: '国庆节', date: '2026-10-06', isOffDay: true },
    { name: '国庆节', date: '2026-10-07', isOffDay: true },
    { name: '国庆节', date: '2026-10-10', isOffDay: false },
  ],
  2027: [
    { name: '元旦', date: '2027-01-01', isOffDay: true },
    { name: '元旦', date: '2027-01-02', isOffDay: true },
    { name: '元旦', date: '2027-01-03', isOffDay: true },
    { name: '春节', date: '2027-02-05', isOffDay: true },
    { name: '春节', date: '2027-02-06', isOffDay: true },
    { name: '春节', date: '2027-02-07', isOffDay: true },
    { name: '春节', date: '2027-02-08', isOffDay: true },
    { name: '春节', date: '2027-02-09', isOffDay: true },
    { name: '春节', date: '2027-02-10', isOffDay: true },
    { name: '春节', date: '2027-02-11', isOffDay: true },
    { name: '清明节', date: '2027-04-03', isOffDay: true },
    { name: '清明节', date: '2027-04-04', isOffDay: true },
    { name: '清明节', date: '2027-04-05', isOffDay: true },
    { name: '劳动节', date: '2027-05-01', isOffDay: true },
    { name: '劳动节', date: '2027-05-02', isOffDay: true },
    { name: '劳动节', date: '2027-05-03', isOffDay: true },
    { name: '劳动节', date: '2027-05-04', isOffDay: true },
    { name: '劳动节', date: '2027-05-05', isOffDay: true },
    { name: '端午节', date: '2027-06-09', isOffDay: true },
    { name: '端午节', date: '2027-06-10', isOffDay: true },
    { name: '端午节', date: '2027-06-11', isOffDay: true },
    { name: '中秋节', date: '2027-09-15', isOffDay: true },
    { name: '中秋节', date: '2027-09-16', isOffDay: true },
    { name: '中秋节', date: '2027-09-17', isOffDay: true },
    { name: '国庆节', date: '2027-10-01', isOffDay: true },
    { name: '国庆节', date: '2027-10-02', isOffDay: true },
    { name: '国庆节', date: '2027-10-03', isOffDay: true },
    { name: '国庆节', date: '2027-10-04', isOffDay: true },
    { name: '国庆节', date: '2027-10-05', isOffDay: true },
    { name: '国庆节', date: '2027-10-06', isOffDay: true },
    { name: '国庆节', date: '2027-10-07', isOffDay: true },
  ],
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const VALID_HOLIDAY_REGIONS = new Set<HolidayRegion>([
  'auto',
  'cn',
  'us',
  'uk',
  'global',
]);

export function resolveHolidayRegion(
  pref: HolidayRegion | undefined,
  lang: SupportedLang
): ResolvedHolidayRegion {
  if (pref === 'cn' || pref === 'us' || pref === 'uk' || pref === 'global') {
    return pref;
  }
  return isZhLang(lang) ? 'cn' : 'us';
}

export function normalizeCnHolidayDays(raw: unknown): CnHolidayDayEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CnHolidayDayEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CnHolidayDayEntry>;
    if (
      typeof obj.name !== 'string' ||
      !obj.name.trim() ||
      typeof obj.date !== 'string' ||
      !DATE_KEY_RE.test(obj.date) ||
      typeof obj.isOffDay !== 'boolean'
    ) {
      continue;
    }
    const key = `${obj.date}:${obj.isOffDay ? '1' : '0'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: obj.name.trim(),
      date: obj.date,
      isOffDay: obj.isOffDay,
    });
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/**
 * 解析 holiday-cn 仓库公开 JSON 格式（包含 days 数组与 isOffDay 调休标记）。
 */
export function parseHolidayCnJson(raw: unknown): CnHolidayDayEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const days = (raw as { days?: unknown }).days;
  return normalizeCnHolidayDays(days);
}

export async function fetchCnHolidaysForYear(
  year: number,
  timeoutMs = 6000
): Promise<CnHolidayDayEntry[] | null> {
  if (!Number.isInteger(year) || year < 2007 || year > 2100) return null;
  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;
  try {
    const resp = await fetch(`${HOLIDAY_CN_CDN_BASE}/${year}.json`, {
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as unknown;
    const days = parseHolidayCnJson(json);
    return days.length > 0 ? days : null;
  } catch {
    return null;
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}

export function mergeCnHolidayDaysToSpans(
  days: readonly CnHolidayDayEntry[]
): AllDaySpanInput[] {
  if (days.length === 0) return [];
  const sorted = days.slice().sort((a, b) => a.date.localeCompare(b.date));
  const spans: AllDaySpanInput[] = [];

  let currentStart = sorted[0].date;
  let currentEnd = sorted[0].date;
  let currentName = sorted[0].name;
  let currentOff = sorted[0].isOffDay;

  const flush = () => {
    const suffix = currentOff ? ' (休)' : ' (班)';
    spans.push({
      id: `cn-${currentOff ? 'off' : 'work'}-${currentStart}-${currentName}`,
      title: `${currentName}${suffix}`,
      startDate: currentStart,
      endDate: currentEnd,
      kind: 'holiday',
      holidayKind: currentOff ? 'off' : 'work',
    });
  };

  for (let i = 1; i < sorted.length; i += 1) {
    const entry = sorted[i];
    const isConsecutive =
      entry.name === currentName &&
      entry.isOffDay === currentOff &&
      entry.date === addDaysToDateKey(currentEnd, 1);

    if (isConsecutive) {
      currentEnd = entry.date;
    } else {
      flush();
      currentStart = entry.date;
      currentEnd = entry.date;
      currentName = entry.name;
      currentOff = entry.isOffDay;
    }
  }
  flush();
  return spans;
}

function getNthWeekdayOfMonth(
  year: number,
  monthIndex: number,
  weekday: number,
  nth: number
): Date {
  const first = new Date(year, monthIndex, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(year, monthIndex, 1 + offset + (nth - 1) * 7);
}

function getLastWeekdayOfMonth(
  year: number,
  monthIndex: number,
  weekday: number
): Date {
  const last = new Date(year, monthIndex + 1, 0);
  const offset = (last.getDay() - weekday + 7) % 7;
  return new Date(year, monthIndex, last.getDate() - offset);
}

function buildUsHolidayEntriesForYear(
  year: number,
  lang: SupportedLang
): AllDaySpanInput[] {
  const isZh = isZhLang(lang);
  const items: Array<{ id: string; title: string; date: Date }> = [
    { id: 'new-year', title: isZh ? '元旦' : "New Year's Day", date: new Date(year, 0, 1) },
    {
      id: 'mlk',
      title: isZh ? '马丁·路德·金纪念日' : 'Martin Luther King Jr. Day',
      date: getNthWeekdayOfMonth(year, 0, 1, 3),
    },
    {
      id: 'presidents',
      title: isZh ? '总统日' : "Presidents' Day",
      date: getNthWeekdayOfMonth(year, 1, 1, 3),
    },
    {
      id: 'memorial',
      title: isZh ? '阵亡将士纪念日' : 'Memorial Day',
      date: getLastWeekdayOfMonth(year, 4, 1),
    },
    { id: 'juneteenth', title: isZh ? '六月节' : 'Juneteenth', date: new Date(year, 5, 19) },
    { id: 'independence', title: isZh ? '美国独立日' : 'Independence Day', date: new Date(year, 6, 4) },
    {
      id: 'labor',
      title: isZh ? '美国劳工节' : 'Labor Day',
      date: getNthWeekdayOfMonth(year, 8, 1, 1),
    },
    {
      id: 'columbus',
      title: isZh ? '哥伦布日' : 'Columbus Day',
      date: getNthWeekdayOfMonth(year, 9, 1, 2),
    },
    { id: 'veterans', title: isZh ? '退伍军人节' : 'Veterans Day', date: new Date(year, 10, 11) },
    {
      id: 'thanksgiving',
      title: isZh ? '感恩节' : 'Thanksgiving Day',
      date: getNthWeekdayOfMonth(year, 10, 4, 4),
    },
    { id: 'christmas', title: isZh ? '圣诞节' : 'Christmas Day', date: new Date(year, 11, 25) },
  ];
  return items.map((item) => {
    const key = toDateKey(item.date);
    return {
      id: `us-${year}-${item.id}`,
      title: item.title,
      startDate: key,
      endDate: key,
      kind: 'holiday',
      holidayKind: 'off',
    };
  });
}

function buildUkHolidayEntriesForYear(
  year: number,
  lang: SupportedLang
): AllDaySpanInput[] {
  const isZh = isZhLang(lang);
  const items: Array<{ id: string; title: string; date: Date }> = [
    { id: 'new-year', title: isZh ? '元旦' : "New Year's Day", date: new Date(year, 0, 1) },
    {
      id: 'early-may',
      title: isZh ? '五月初银行假日' : 'Early May Bank Holiday',
      date: getNthWeekdayOfMonth(year, 4, 1, 1),
    },
    {
      id: 'spring-bank',
      title: isZh ? '春季银行假日' : 'Spring Bank Holiday',
      date: getLastWeekdayOfMonth(year, 4, 1),
    },
    {
      id: 'summer-bank',
      title: isZh ? '夏季银行假日' : 'Summer Bank Holiday',
      date: getLastWeekdayOfMonth(year, 7, 1),
    },
    { id: 'christmas', title: isZh ? '圣诞节' : 'Christmas Day', date: new Date(year, 11, 25) },
    { id: 'boxing', title: isZh ? '节礼日' : 'Boxing Day', date: new Date(year, 11, 26) },
  ];
  return items.map((item) => {
    const key = toDateKey(item.date);
    return {
      id: `uk-${year}-${item.id}`,
      title: item.title,
      startDate: key,
      endDate: key,
      kind: 'holiday',
      holidayKind: 'off',
    };
  });
}

function buildGlobalHolidayEntriesForYear(
  year: number,
  lang: SupportedLang
): AllDaySpanInput[] {
  const isZh = isZhLang(lang);
  const items: Array<{ id: string; title: string; date: Date }> = [
    { id: 'new-year', title: isZh ? '元旦' : "New Year's Day", date: new Date(year, 0, 1) },
    { id: 'valentines', title: isZh ? '情人节' : "Valentine's Day", date: new Date(year, 1, 14) },
    {
      id: 'womens',
      title: isZh ? '国际妇女节' : "International Women's Day",
      date: new Date(year, 2, 8),
    },
    { id: 'earth', title: isZh ? '世界地球日' : 'Earth Day', date: new Date(year, 3, 22) },
    { id: 'labor', title: isZh ? '国际劳动节' : 'International Workers Day', date: new Date(year, 4, 1) },
    { id: 'halloween', title: isZh ? '万圣节前夜' : 'Halloween', date: new Date(year, 9, 31) },
    { id: 'xmas-eve', title: isZh ? '平安夜' : 'Christmas Eve', date: new Date(year, 11, 24) },
    { id: 'christmas', title: isZh ? '圣诞节' : 'Christmas Day', date: new Date(year, 11, 25) },
  ];
  return items.map((item) => {
    const key = toDateKey(item.date);
    return {
      id: `global-${year}-${item.id}`,
      title: item.title,
      startDate: key,
      endDate: key,
      kind: 'holiday',
      holidayKind: 'festival',
    };
  });
}

export function getCnOfficialHolidayDaysForYear(
  year: number,
  cachedCnHolidays?: Record<string, CnHolidayYearCache>
): {
  source: 'synced' | 'builtin' | 'none';
  days: readonly CnHolidayDayEntry[];
  fetchedAt?: number;
} {
  const cached = cachedCnHolidays?.[String(year)];
  if (cached && cached.days.length > 0) {
    return { source: 'synced', days: cached.days, fetchedAt: cached.fetchedAt };
  }
  const builtin = BUILTIN_CN_OFFICIAL_DAYS[year];
  if (builtin && builtin.length > 0) {
    return { source: 'builtin', days: builtin };
  }
  return { source: 'none', days: [] };
}

export function getCnOfficialHolidaySpansForYear(
  year: number,
  cachedCnHolidays?: Record<string, CnHolidayYearCache>
): AllDaySpanInput[] {
  const resolved = getCnOfficialHolidayDaysForYear(year, cachedCnHolidays);
  if (resolved.days.length === 0) return [];
  return mergeCnHolidayDaysToSpans(resolved.days);
}

/**
 * 按指定地区收集一组日期网格内的节假日、调休补班及传统节日/节气区间。
 */
export function collectRegionalHolidaySpans(
  cells: readonly CalendarCell[],
  region: ResolvedHolidayRegion,
  lang: SupportedLang,
  cachedCnHolidays?: Record<string, CnHolidayYearCache>
): AllDaySpanInput[] {
  if (cells.length === 0) return [];
  const minKey = cells[0].dateKey;
  const maxKey = cells[cells.length - 1].dateKey;
  const years = Array.from(new Set(cells.map((c) => c.year)));

  if (region === 'cn') {
    const spans: AllDaySpanInput[] = [];
    for (const y of years) {
      const yearSpans = getCnOfficialHolidaySpansForYear(y, cachedCnHolidays);
      for (const sp of yearSpans) {
        if (sp.endDate >= minKey && sp.startDate <= maxKey) {
          spans.push(sp);
        }
      }
    }
    const baseSpans = collectHolidaySpansForCells(cells);
    for (const sp of baseSpans) {
      // 跳过 calendar.ts 内置的旧版静态 cn-* 区间，改用上方含调休补班与缓存的数据源
      if (sp.id.startsWith('cn-')) continue;
      spans.push({ ...sp, holidayKind: 'festival' });
    }
    return spans;
  }

  const out: AllDaySpanInput[] = [];
  for (const y of years) {
    const list =
      region === 'us'
        ? buildUsHolidayEntriesForYear(y, lang)
        : region === 'uk'
        ? buildUkHolidayEntriesForYear(y, lang)
        : buildGlobalHolidayEntriesForYear(y, lang);
    for (const item of list) {
      if (item.endDate >= minKey && item.startDate <= maxKey) {
        out.push(item);
      }
    }
  }
  return out;
}

export function shouldFetchCnHolidayYear(
  year: number,
  cachedCnHolidays: Record<string, CnHolidayYearCache> | undefined,
  nowMs = Date.now()
): boolean {
  if (year < 2007 || year > 2100) return false;
  const cached = cachedCnHolidays?.[String(year)];
  if (!cached || cached.days.length === 0) return true;
  const currentYear = new Date(nowMs).getFullYear();
  const maxAgeMs = year >= currentYear ? 7 * 86_400_000 : 180 * 86_400_000;
  return nowMs - cached.fetchedAt > maxAgeMs;
}
