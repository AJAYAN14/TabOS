import { getIntlLocale, isZhLang, type SupportedLang } from '../i18n/types';
import type {
  CalendarColorId,
  CalendarEvent,
  CalendarGroup,
  CalendarNotification,
  CalendarNotificationKind,
  CalendarNotificationStatus,
  CalendarPrefs,
  CalendarRepeat,
  CnHolidayDayEntry,
  CnHolidayYearCache,
  HolidayRegion,
} from '../types';

export interface LunarDateInfo {
  lunarYear: number;
  lunarMonth: number;
  lunarDay: number;
  isLeap: boolean;
  monthLabel: string;
  dayLabel: string;
  ganZhiYear: string;
  zodiac: string;
  solarTerm: string | null;
  solarFestival: string | null;
  lunarFestival: string | null;
  badgeText: string;
  isHighlight: boolean;
}

export interface CalendarCell {
  date: Date;
  dateKey: string;
  year: number;
  month: number;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  lunar: LunarDateInfo;
}

export interface CalendarEventOccurrence {
  occurrenceKey: string;
  event: CalendarEvent;
  dateKey: string;
  color: CalendarColorId;
  allDay: boolean;
  startMinutes: number;
  endMinutes: number;
  isMultiDay: boolean;
  isContinuation: boolean;
}

export interface PositionedTimedOccurrence extends CalendarEventOccurrence {
  column: number;
  totalColumns: number;
}

export interface AllDaySpanInput {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  kind: 'holiday' | 'event';
  holidayKind?: 'off' | 'work' | 'festival';
  color?: CalendarColorId;
  event?: CalendarEvent;
}

export interface WeekAllDaySpanSegment {
  key: string;
  source: AllDaySpanInput;
  startCol: number;
  endCol: number;
  lane: number;
  continuedFromPrev: boolean;
  continuesAfter: boolean;
}

export const DEFAULT_CALENDAR_ID = 'cal-personal';

export const CALENDAR_COLORS: readonly {
  id: CalendarColorId;
  lightHex: string;
  darkHex: string;
}[] = [
  { id: 'blue', lightHex: '#007aff', darkHex: '#0a84ff' },
  { id: 'red', lightHex: '#ff3b30', darkHex: '#ff453a' },
  { id: 'orange', lightHex: '#ff9500', darkHex: '#ff9f0a' },
  { id: 'green', lightHex: '#34c759', darkHex: '#30d158' },
  { id: 'purple', lightHex: '#af52de', darkHex: '#bf5af2' },
  { id: 'yellow', lightHex: '#d99b00', darkHex: '#ffd60a' },
  { id: 'brown', lightHex: '#a2845e', darkHex: '#ac8e68' },
] as const;

const VALID_COLOR_IDS = new Set<CalendarColorId>(CALENDAR_COLORS.map((c) => c.id));
const VALID_REPEATS = new Set<CalendarRepeat>([
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]);

export function getCalendarColorHex(color: CalendarColorId, isDark: boolean): string {
  const found = CALENDAR_COLORS.find((c) => c.id === color) ?? CALENDAR_COLORS[0];
  return isDark ? found.darkHex : found.lightHex;
}

export function resolveCalendarColorHex(
  group: Pick<CalendarGroup, 'color' | 'customColorHex'> | undefined,
  isDark: boolean
): string {
  if (!group) return getCalendarColorHex('blue', isDark);
  if (
    typeof group.customColorHex === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(group.customColorHex)
  ) {
    return group.customColorHex;
  }
  return getCalendarColorHex(group.color, isDark);
}

export function normalizeSubscriptionUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/^webcal:\/\//i, 'https://');
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function createDefaultCalendars(lang: SupportedLang = 'zh-CN'): CalendarGroup[] {
  const isZh = isZhLang(lang);
  return [
    {
      id: DEFAULT_CALENDAR_ID,
      name: isZh ? '个人' : 'Personal',
      color: 'blue',
      visible: true,
      createdAt: 0,
    },
    {
      id: 'cal-work',
      name: isZh ? '工作' : 'Work',
      color: 'orange',
      visible: true,
      createdAt: 1,
    },
    {
      id: 'cal-family',
      name: isZh ? '家庭' : 'Family',
      color: 'green',
      visible: true,
      createdAt: 2,
    },
  ];
}

export function normalizeCalendars(
  raw: unknown,
  lang: SupportedLang = 'zh-CN'
): CalendarGroup[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultCalendars(lang);
  }
  const seen = new Set<string>();
  const valid: CalendarGroup[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CalendarGroup>;
    if (typeof obj.id !== 'string' || !obj.id.trim() || seen.has(obj.id)) continue;
    if (typeof obj.name !== 'string') continue;
    seen.add(obj.id);
    const color: CalendarColorId =
      obj.color && VALID_COLOR_IDS.has(obj.color) ? obj.color : 'blue';
    const customColorHex =
      typeof obj.customColorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.customColorHex)
        ? obj.customColorHex
        : undefined;
    const subscriptionUrl =
      typeof obj.subscriptionUrl === 'string'
        ? normalizeSubscriptionUrl(obj.subscriptionUrl) ?? undefined
        : undefined;

    valid.push({
      id: obj.id,
      name: obj.name.trim() || (isZhLang(lang) ? '日历' : 'Calendar'),
      color,
      visible: typeof obj.visible === 'boolean' ? obj.visible : true,
      ...(typeof obj.groupName === 'string' && obj.groupName.trim()
        ? { groupName: obj.groupName.trim() }
        : {}),
      ...(customColorHex ? { customColorHex } : {}),
      ...(typeof obj.description === 'string' && obj.description.trim()
        ? { description: obj.description.trim() }
        : {}),
      ...(typeof obj.ignoreAlerts === 'boolean' ? { ignoreAlerts: obj.ignoreAlerts } : {}),
      ...(obj.isSubscription === true ? { isSubscription: true } : {}),
      ...(subscriptionUrl ? { subscriptionUrl } : {}),
      ...(typeof obj.lastSyncedAt === 'number' ? { lastSyncedAt: obj.lastSyncedAt } : {}),
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : 0,
    });
  }
  return valid.length > 0 ? valid : createDefaultCalendars(lang);
}

export function normalizeCalendarPrefs(raw: unknown): CalendarPrefs {
  if (!raw || typeof raw !== 'object') {
    return {
      showHolidays: true,
      showReminders: true,
      showAllDayEvents: true,
      showCompletedReminders: true,
      showTravelTime: true,
      defaultDurationMinutes: 60,
      dayStartHour: 8,
      dayEndHour: 18,
    };
  }
  const obj = raw as Partial<CalendarPrefs>;
  const duration =
    typeof obj.defaultDurationMinutes === 'number' &&
    obj.defaultDurationMinutes >= 15 &&
    obj.defaultDurationMinutes <= 480
      ? Math.round(obj.defaultDurationMinutes)
      : 60;
  const dayStartHour =
    typeof obj.dayStartHour === 'number' && obj.dayStartHour >= 0 && obj.dayStartHour <= 22
      ? Math.floor(obj.dayStartHour)
      : 8;
  const dayEndHour =
    typeof obj.dayEndHour === 'number' &&
    obj.dayEndHour > dayStartHour &&
    obj.dayEndHour <= 24
      ? Math.floor(obj.dayEndHour)
      : Math.min(24, Math.max(dayStartHour + 1, 18));
  const calendarGroups = Array.isArray(obj.calendarGroups)
    ? Array.from(
        new Set(
          obj.calendarGroups
            .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
            .map((g) => g.trim())
        )
      )
    : undefined;
  const VALID_NOTIFICATION_KINDS = new Set<CalendarNotificationKind>([
    'invitation',
    'update',
    'reminder',
  ]);
  const VALID_NOTIFICATION_STATUSES = new Set<CalendarNotificationStatus>([
    'pending',
    'accepted',
    'tentative',
    'declined',
    'acknowledged',
  ]);
  const notifications = Array.isArray(obj.notifications)
    ? obj.notifications.filter((item): item is CalendarNotification => {
        if (!item || typeof item !== 'object') return false;
        const n = item as Partial<CalendarNotification>;
        return (
          typeof n.id === 'string' &&
          n.id.length > 0 &&
          typeof n.title === 'string' &&
          typeof n.dateKey === 'string' &&
          typeof n.createdAt === 'number' &&
          VALID_NOTIFICATION_KINDS.has(n.kind as CalendarNotificationKind) &&
          VALID_NOTIFICATION_STATUSES.has(n.status as CalendarNotificationStatus)
        );
      })
    : undefined;
  const VALID_REGIONS = new Set<HolidayRegion>(['auto', 'cn', 'us', 'uk', 'global']);
  const holidayRegion =
    typeof obj.holidayRegion === 'string' && VALID_REGIONS.has(obj.holidayRegion as HolidayRegion)
      ? (obj.holidayRegion as HolidayRegion)
      : undefined;

  let cachedCnHolidays: Record<string, CnHolidayYearCache> | undefined;
  if (obj.cachedCnHolidays && typeof obj.cachedCnHolidays === 'object') {
    const out: Record<string, CnHolidayYearCache> = {};
    for (const [yearKey, val] of Object.entries(obj.cachedCnHolidays)) {
      if (!/^\d{4}$/.test(yearKey) || !val || typeof val !== 'object') continue;
      const entry = val as Partial<CnHolidayYearCache>;
      if (typeof entry.fetchedAt !== 'number' || !Array.isArray(entry.days)) continue;
      const validDays = entry.days.filter(
        (d): d is CnHolidayDayEntry =>
          Boolean(d) &&
          typeof d === 'object' &&
          typeof d.name === 'string' &&
          typeof d.date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
          typeof d.isOffDay === 'boolean'
      );
      if (validDays.length > 0) {
        out[yearKey] = { days: validDays, fetchedAt: entry.fetchedAt };
      }
    }
    if (Object.keys(out).length > 0) {
      cachedCnHolidays = out;
    }
  }

  return {
    showHolidays: typeof obj.showHolidays === 'boolean' ? obj.showHolidays : true,
    showReminders: typeof obj.showReminders === 'boolean' ? obj.showReminders : true,
    showAllDayEvents:
      typeof obj.showAllDayEvents === 'boolean' ? obj.showAllDayEvents : true,
    showCompletedReminders:
      typeof obj.showCompletedReminders === 'boolean' ? obj.showCompletedReminders : true,
    showTravelTime: typeof obj.showTravelTime === 'boolean' ? obj.showTravelTime : true,
    defaultDurationMinutes: duration,
    dayStartHour,
    dayEndHour,
    ...(calendarGroups && calendarGroups.length > 0 ? { calendarGroups } : {}),
    ...(notifications && notifications.length > 0 ? { notifications } : {}),
    ...(holidayRegion ? { holidayRegion } : {}),
    ...(cachedCnHolidays ? { cachedCnHolidays } : {}),
  };
}

/**
 * 1900-2100 年农历压缩编码表：
 * bit0-3: 闰月月份（0 表示无闰月）
 * bit4-15: 1~12 月大小（1 为 30 天，0 为 29 天）
 * bit16: 闰月大小（1 为 30 天，0 为 29 天）
 */
const LUNAR_INFO: readonly number[] = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
];

const SOLAR_TERMS: readonly string[] = [
  '小寒', '大寒', '立春', '雨水', '惊蛰', '春分',
  '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分',
  '寒露', '霜降', '立冬', '小雪', '大雪', '冬至',
];

const SOLAR_TERM_OFFSETS: readonly number[] = [
  0, 21208, 42467, 63836, 85337, 107014,
  128867, 150921, 173149, 195551, 218072, 240693,
  263343, 285989, 308563, 331033, 353350, 375494,
  397447, 419210, 440795, 462224, 483532, 504758,
];

const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
const ZODIAC_ANIMALS = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'] as const;

const LUNAR_MONTH_NAMES = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'] as const;
const CHINESE_DIGITS = ['日', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'] as const;

const SOLAR_FESTIVALS: Record<string, string> = {
  '01-01': '元旦',
  '02-14': '情人节',
  '03-08': '妇女节',
  '03-12': '植树节',
  '04-01': '愚人节',
  '05-01': '劳动节',
  '05-04': '青年节',
  '06-01': '儿童节',
  '07-01': '建党节',
  '08-01': '建军节',
  '09-10': '教师节',
  '10-01': '国庆节',
  '12-24': '平安夜',
  '12-25': '圣诞节',
};

const LUNAR_FESTIVALS: Record<string, string> = {
  '01-01': '春节',
  '01-15': '元宵节',
  '02-02': '龙抬头',
  '05-05': '端午节',
  '07-07': '七夕节',
  '07-15': '中元节',
  '08-15': '中秋节',
  '09-09': '重阳节',
  '12-08': '腊八节',
  '12-23': '小年',
};

const CN_OFFICIAL_HOLIDAY_SPANS: readonly {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
}[] = [
  { id: 'cn-2026-ny', title: '元旦 (休)', startDate: '2026-01-01', endDate: '2026-01-03' },
  { id: 'cn-2026-sf', title: '春节 (休)', startDate: '2026-02-15', endDate: '2026-02-23' },
  { id: 'cn-2026-qm', title: '清明节 (休)', startDate: '2026-04-04', endDate: '2026-04-06' },
  { id: 'cn-2026-ld', title: '劳动节 (休)', startDate: '2026-05-01', endDate: '2026-05-05' },
  { id: 'cn-2026-dw', title: '端午节 (休)', startDate: '2026-06-19', endDate: '2026-06-21' },
  { id: 'cn-2026-zq', title: '中秋节 (休)', startDate: '2026-09-25', endDate: '2026-09-27' },
  { id: 'cn-2026-gq', title: '国庆节 (休)', startDate: '2026-10-01', endDate: '2026-10-07' },
  { id: 'cn-2027-ny', title: '元旦 (休)', startDate: '2027-01-01', endDate: '2027-01-03' },
  { id: 'cn-2027-sf', title: '春节 (休)', startDate: '2027-02-05', endDate: '2027-02-11' },
  { id: 'cn-2027-qm', title: '清明节 (休)', startDate: '2027-04-03', endDate: '2027-04-05' },
  { id: 'cn-2027-ld', title: '劳动节 (休)', startDate: '2027-05-01', endDate: '2027-05-05' },
  { id: 'cn-2027-dw', title: '端午节 (休)', startDate: '2027-06-09', endDate: '2027-06-11' },
  { id: 'cn-2027-zq', title: '中秋节 (休)', startDate: '2027-09-15', endDate: '2027-09-17' },
  { id: 'cn-2027-gq', title: '国庆节 (休)', startDate: '2027-10-01', endDate: '2027-10-07' },
];

const LUNAR_BASE_UTC = Date.UTC(1900, 0, 31);
const SOLAR_TERM_BASE_UTC = Date.UTC(1900, 0, 6, 2, 5);
const TROPICAL_YEAR_MS = 31556925974.7;
const MS_PER_DAY = 86_400_000;

function getLeapMonth(year: number): number {
  return LUNAR_INFO[year - 1900] & 0xf;
}

function getLeapMonthDays(year: number): number {
  if (getLeapMonth(year) === 0) return 0;
  return (LUNAR_INFO[year - 1900] & 0x10000) !== 0 ? 30 : 29;
}

function getLunarMonthDays(year: number, month: number): number {
  return (LUNAR_INFO[year - 1900] & (0x10000 >> month)) !== 0 ? 30 : 29;
}

function getLunarYearDays(year: number): number {
  let total = 348;
  const info = LUNAR_INFO[year - 1900];
  for (let bit = 0x8000; bit > 0x8; bit >>= 1) {
    if ((info & bit) !== 0) total += 1;
  }
  return total + getLeapMonthDays(year);
}

export function formatLunarDayLabel(day: number): string {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  const tens = Math.floor(day / 10);
  const ones = day % 10;
  const prefix = tens === 0 ? '初' : tens === 1 ? '十' : '廿';
  return `${prefix}${CHINESE_DIGITS[ones]}`;
}

export function formatLunarMonthLabel(month: number, isLeap: boolean): string {
  return `${isLeap ? '闰' : ''}${LUNAR_MONTH_NAMES[month - 1]}月`;
}

export function getSolarTermForDate(year: number, monthIndex: number, day: number): string | null {
  if (year < 1900 || year > 2100) return null;
  const firstTermIdx = monthIndex * 2;
  const secondTermIdx = monthIndex * 2 + 1;

  for (const idx of [firstTermIdx, secondTermIdx]) {
    const utcMs =
      SOLAR_TERM_BASE_UTC +
      TROPICAL_YEAR_MS * (year - 1900) +
      SOLAR_TERM_OFFSETS[idx] * 60_000;
    const termDate = new Date(utcMs + 8 * 3600_000);
    if (termDate.getUTCDate() === day) {
      return SOLAR_TERMS[idx];
    }
  }
  return null;
}

export function getGanZhiYear(lunarYear: number): string {
  const offset = lunarYear - 1900;
  const stem = HEAVENLY_STEMS[(offset + 6) % 10];
  const branch = EARTHLY_BRANCHES[offset % 12];
  return `${stem}${branch}`;
}

export function getZodiacForLunarYear(lunarYear: number): string {
  return ZODIAC_ANIMALS[(lunarYear - 1900) % 12];
}

export function getLunarDateInfo(date: Date): LunarDateInfo {
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const day = date.getDate();

  const mmdd = `${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const solarFestival = SOLAR_FESTIVALS[mmdd] ?? null;
  const solarTerm = getSolarTermForDate(year, monthIndex, day);

  if (year < 1900 || year > 2100) {
    const ganZhiYear = getGanZhiYear(year);
    const zodiac = getZodiacForLunarYear(year);
    const badgeText = solarFestival ?? solarTerm ?? `${monthIndex + 1}/${day}`;
    return {
      lunarYear: year,
      lunarMonth: monthIndex + 1,
      lunarDay: day,
      isLeap: false,
      monthLabel: '',
      dayLabel: '',
      ganZhiYear,
      zodiac,
      solarTerm,
      solarFestival,
      lunarFestival: null,
      badgeText,
      isHighlight: Boolean(solarFestival || solarTerm),
    };
  }

  let offsetDays = Math.floor((Date.UTC(year, monthIndex, day) - LUNAR_BASE_UTC) / MS_PER_DAY);

  let lunarYear = 1900;
  for (; lunarYear < 2100 && offsetDays > 0; lunarYear += 1) {
    const daysInYear = getLunarYearDays(lunarYear);
    if (offsetDays < daysInYear) break;
    offsetDays -= daysInYear;
  }

  const leapMonth = getLeapMonth(lunarYear);
  let isLeap = false;
  let leapHandled = false;
  let lunarMonth = 1;

  for (; lunarMonth <= 12 && offsetDays >= 0; lunarMonth += 1) {
    let monthDays = 0;
    if (leapMonth > 0 && lunarMonth === leapMonth + 1 && !leapHandled) {
      lunarMonth -= 1;
      isLeap = true;
      leapHandled = true;
      monthDays = getLeapMonthDays(lunarYear);
    } else {
      isLeap = false;
      monthDays = getLunarMonthDays(lunarYear, lunarMonth);
    }

    if (offsetDays < monthDays) break;
    offsetDays -= monthDays;
  }

  const lunarDay = offsetDays + 1;
  const monthLabel = formatLunarMonthLabel(lunarMonth, isLeap);
  const dayLabel = formatLunarDayLabel(lunarDay);
  const ganZhiYear = getGanZhiYear(lunarYear);
  const zodiac = getZodiacForLunarYear(lunarYear);

  let lunarFestival: string | null = null;
  if (!isLeap) {
    const lunarMmDd = `${String(lunarMonth).padStart(2, '0')}-${String(lunarDay).padStart(2, '0')}`;
    lunarFestival = LUNAR_FESTIVALS[lunarMmDd] ?? null;
    if (!lunarFestival && lunarMonth === 12) {
      const lastDay = getLunarMonthDays(lunarYear, 12);
      if (lunarDay === lastDay) {
        lunarFestival = '除夕';
      }
    }
  }

  const badgeText =
    lunarFestival ??
    solarFestival ??
    solarTerm ??
    (lunarDay === 1 ? monthLabel : dayLabel);

  return {
    lunarYear,
    lunarMonth,
    lunarDay,
    isLeap,
    monthLabel,
    dayLabel,
    ganZhiYear,
    zodiac,
    solarTerm,
    solarFestival,
    lunarFestival,
    badgeText,
    isHighlight: Boolean(lunarFestival || solarFestival || solarTerm),
  };
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getSolarDaysInMonth(year: number, month1Based: number): number {
  if (month1Based === 2) {
    const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return isLeap ? 29 : 28;
  }
  if (month1Based === 4 || month1Based === 6 || month1Based === 9 || month1Based === 11) {
    return 30;
  }
  return 31;
}

export function parseCalendarDateKey(dateKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (
    !Number.isInteger(year) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > getSolarDaysInMonth(year, month)
  ) {
    return null;
  }
  return new Date(year, month - 1, day);
}

export function addDaysToDate(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

export function addDaysToDateKey(dateKey: string, delta: number): string {
  const parsed = parseCalendarDateKey(dateKey);
  if (!parsed) return dateKey;
  return toDateKey(addDaysToDate(parsed, delta));
}

export function getStartOfWeek(date: Date, weekStartsOn: 0 | 1 = 1): Date {
  const weekday = date.getDay();
  const offset = (weekday - weekStartsOn + 7) % 7;
  return addDaysToDate(date, -offset);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function buildCalendarCell(
  cellDate: Date,
  refYear: number,
  refMonthIndex: number,
  today: Date
): CalendarCell {
  const weekday = cellDate.getDay();
  return {
    date: cellDate,
    dateKey: toDateKey(cellDate),
    year: cellDate.getFullYear(),
    month: cellDate.getMonth(),
    day: cellDate.getDate(),
    isCurrentMonth: cellDate.getFullYear() === refYear && cellDate.getMonth() === refMonthIndex,
    isToday: isSameDay(cellDate, today),
    isWeekend: weekday === 0 || weekday === 6,
    lunar: getLunarDateInfo(cellDate),
  };
}

/**
 * 构建指定年月的 42 格（6×7）日历网格，支持周日（0）或周一（1）作为每周起始。
 */
export function buildMonthGrid(
  year: number,
  monthIndex: number,
  today: Date,
  weekStartsOn: 0 | 1 = 1
): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const firstWeekday = firstDay.getDay();
  const leadingDays = (firstWeekday - weekStartsOn + 7) % 7;
  const gridStart = new Date(year, monthIndex, 1 - leadingDays);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    cells.push(buildCalendarCell(cellDate, year, monthIndex, today));
  }
  return cells;
}

export function buildWeekCells(
  anchorDate: Date,
  today: Date,
  weekStartsOn: 0 | 1 = 1
): CalendarCell[] {
  const start = getStartOfWeek(anchorDate, weekStartsOn);
  const refYear = anchorDate.getFullYear();
  const refMonth = anchorDate.getMonth();
  return Array.from({ length: 7 }, (_, i) =>
    buildCalendarCell(addDaysToDate(start, i), refYear, refMonth, today)
  );
}

export function getWeekdayHeaders(
  lang: SupportedLang,
  weekStartsOn: 0 | 1 = 1,
  compact = false
): string[] {
  const zhCompact = ['日', '一', '二', '三', '四', '五', '六'];
  const zhFull = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const enCompact = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const enShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let base: string[];
  if (isZhLang(lang)) {
    base = compact ? zhCompact : zhFull;
  } else if (lang === 'en') {
    base = compact ? enCompact : enShort;
  } else {
    const fmt = new Intl.DateTimeFormat(getIntlLocale(lang), {
      weekday: compact ? 'narrow' : 'short',
    });
    base = Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 7 + i)));
  }
  return weekStartsOn === 1 ? [...base.slice(1), base[0]] : base;
}

export function getAppleShortWeekday(date: Date, lang: SupportedLang): string {
  const idx = date.getDay();
  if (isZhLang(lang)) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][idx];
  }
  if (lang === 'en') {
    return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][idx];
  }
  return new Intl.DateTimeFormat(getIntlLocale(lang), { weekday: 'short' })
    .format(date)
    .toUpperCase();
}

export function getAppleMonthLabel(date: Date, lang: SupportedLang): string {
  const month = date.getMonth() + 1;
  if (isZhLang(lang)) {
    return `${month}月`;
  }
  return new Intl.DateTimeFormat(getIntlLocale(lang), { month: 'long' })
    .format(date)
    .toUpperCase();
}

export function formatCalendarTitleParts(
  year: number,
  monthIndex: number,
  lang: SupportedLang,
  day?: number
): { boldText: string; lightText: string } {
  if (typeof day === 'number') {
    if (isZhLang(lang)) {
      return {
        boldText: `${year}年${monthIndex + 1}月${day}日`,
        lightText: '',
      };
    }
    const monthName = new Date(year, monthIndex, day).toLocaleDateString(getIntlLocale(lang), {
      month: 'long',
    });
    return {
      boldText: `${monthName} ${day},`,
      lightText: String(year),
    };
  }

  if (isZhLang(lang)) {
    return {
      boldText: `${year}年`,
      lightText: `${monthIndex + 1}月`,
    };
  }
  const monthName = new Date(year, monthIndex, 1).toLocaleDateString(getIntlLocale(lang), {
    month: 'long',
  });
  return {
    boldText: monthName,
    lightText: String(year),
  };
}

export function getDaysOffsetFromToday(target: Date, today: Date): number {
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((targetUtc - todayUtc) / MS_PER_DAY);
}

export function parseTimeMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeCalendarEvents(
  raw: unknown,
  calendars: CalendarGroup[]
): CalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  const fallbackCalId = calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
  const calIds = new Set(calendars.map((c) => c.id));
  const seenIds = new Set<string>();
  const result: CalendarEvent[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CalendarEvent>;
    if (typeof obj.id !== 'string' || !obj.id.trim() || seenIds.has(obj.id)) continue;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    if (typeof obj.startDate !== 'string' || !parseCalendarDateKey(obj.startDate)) continue;
    seenIds.add(obj.id);

    const endDate =
      typeof obj.endDate === 'string' &&
      parseCalendarDateKey(obj.endDate) &&
      obj.endDate >= obj.startDate
        ? obj.endDate
        : obj.startDate;

    const allDay = Boolean(obj.allDay);
    const startMin = parseTimeMinutes(obj.startTime);
    const endMin = parseTimeMinutes(obj.endTime);
    const resolvedStartMin = startMin ?? 9 * 60;
    const resolvedEndMin =
      endMin !== null && (endDate > obj.startDate || endMin > resolvedStartMin)
        ? endMin
        : Math.min(23 * 60 + 59, resolvedStartMin + 60);

    const repeat: CalendarRepeat =
      obj.repeat && VALID_REPEATS.has(obj.repeat) ? obj.repeat : 'none';
    const repeatUntil =
      repeat !== 'none' &&
      typeof obj.repeatUntil === 'string' &&
      parseCalendarDateKey(obj.repeatUntil) &&
      obj.repeatUntil >= obj.startDate
        ? obj.repeatUntil
        : undefined;
    const excludedDates =
      repeat !== 'none' && Array.isArray(obj.excludedDates)
        ? Array.from(
            new Set(
              obj.excludedDates.filter(
                (d): d is string =>
                  typeof d === 'string' && Boolean(parseCalendarDateKey(d))
              )
            )
          ).sort()
        : [];
    const sourceTodoId =
      typeof obj.sourceTodoId === 'string' && obj.sourceTodoId.trim()
        ? obj.sourceTodoId.trim()
        : undefined;

    result.push({
      id: obj.id,
      calendarId:
        typeof obj.calendarId === 'string' && calIds.has(obj.calendarId)
          ? obj.calendarId
          : fallbackCalId,
      title: obj.title.trim(),
      startDate: obj.startDate,
      endDate,
      allDay,
      startTime: allDay ? undefined : formatMinutesToHHMM(resolvedStartMin),
      endTime: allDay ? undefined : formatMinutesToHHMM(resolvedEndMin),
      repeat,
      ...(repeatUntil ? { repeatUntil } : {}),
      ...(excludedDates.length > 0 ? { excludedDates } : {}),
      ...(sourceTodoId ? { sourceTodoId } : {}),
      ...(typeof obj.location === 'string' && obj.location.trim()
        ? { location: obj.location.trim() }
        : {}),
      ...(typeof obj.url === 'string' && obj.url.trim() ? { url: obj.url.trim() } : {}),
      ...(Array.isArray(obj.attachments) && obj.attachments.length > 0
        ? {
            attachments: obj.attachments
              .filter(
                (att): att is NonNullable<CalendarEvent['attachments']>[number] =>
                  Boolean(att) &&
                  typeof att === 'object' &&
                  typeof att.id === 'string' &&
                  typeof att.name === 'string' &&
                  typeof att.size === 'number' &&
                  typeof att.type === 'string'
              )
              .map((att) => ({
                id: att.id,
                name: att.name,
                size: att.size,
                type: att.type,
                ...(typeof att.dataUrl === 'string' ? { dataUrl: att.dataUrl } : {}),
              })),
          }
        : {}),
      ...(typeof obj.travelTimeMinutes === 'number' && obj.travelTimeMinutes > 0
        ? { travelTimeMinutes: Math.round(obj.travelTimeMinutes) }
        : {}),
      ...(typeof obj.alertMinutes === 'number' || obj.alertMinutes === null
        ? { alertMinutes: obj.alertMinutes }
        : {}),
      ...(obj.status === 'busy' || obj.status === 'free' ? { status: obj.status } : {}),
      notes: typeof obj.notes === 'string' ? obj.notes : '',
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : 0,
    });
  }

  return result;
}

/**
 * 判断单条日程（含跨天及按锚定月末夹紧的重复规则）是否命中目标日期。
 * 返回命中时距离该实例起始日的偏移天数（未命中返回 -1）。
 */
export function getEventOccurrenceSpanOffset(
  event: CalendarEvent,
  targetDateKey: string
): number {
  if (targetDateKey < event.startDate) return -1;
  const start = parseCalendarDateKey(event.startDate);
  const end = parseCalendarDateKey(event.endDate);
  const target = parseCalendarDateKey(targetDateKey);
  if (!start || !end || !target) return -1;

  const spanDays = Math.max(0, getDaysOffsetFromToday(end, start));
  const repeat = event.repeat ?? 'none';

  if (repeat === 'none') {
    if (targetDateKey >= event.startDate && targetDateKey <= event.endDate) {
      return getDaysOffsetFromToday(target, start);
    }
    return -1;
  }

  const diffDays = getDaysOffsetFromToday(target, start);
  if (diffDays < 0) return -1;

  const isValidOccurrence = (occStartKey: string): boolean => {
    if (event.repeatUntil && occStartKey > event.repeatUntil) return false;
    if (event.excludedDates?.includes(occStartKey)) return false;
    return true;
  };

  if (repeat === 'daily') {
    return isValidOccurrence(targetDateKey) ? 0 : -1;
  }

  if (repeat === 'weekdays') {
    const wd = target.getDay();
    if (wd < 1 || wd > 5) return -1;
    return isValidOccurrence(targetDateKey) ? 0 : -1;
  }

  if (repeat === 'weekly') {
    const rem = diffDays % 7;
    if (rem > spanDays) return -1;
    const occStartKey = toDateKey(addDaysToDate(target, -rem));
    return isValidOccurrence(occStartKey) ? rem : -1;
  }

  if (repeat === 'monthly') {
    const anchorDay = start.getDate();
    for (let backMonth = 0; backMonth <= 1; backMonth += 1) {
      const probe = new Date(target.getFullYear(), target.getMonth() - backMonth, 1);
      const y = probe.getFullYear();
      const m1 = probe.getMonth() + 1;
      const occDay = Math.min(anchorDay, getSolarDaysInMonth(y, m1));
      const occStart = new Date(y, m1 - 1, occDay);
      if (occStart < start) continue;
      const offset = getDaysOffsetFromToday(target, occStart);
      if (offset >= 0 && offset <= spanDays) {
        return isValidOccurrence(toDateKey(occStart)) ? offset : -1;
      }
    }
    return -1;
  }

  if (repeat === 'yearly') {
    const anchorMonth1 = start.getMonth() + 1;
    const anchorDay = start.getDate();
    for (let backYear = 0; backYear <= 1; backYear += 1) {
      const y = target.getFullYear() - backYear;
      if (y < start.getFullYear()) continue;
      const occDay = Math.min(anchorDay, getSolarDaysInMonth(y, anchorMonth1));
      const occStart = new Date(y, anchorMonth1 - 1, occDay);
      if (occStart < start) continue;
      const offset = getDaysOffsetFromToday(target, occStart);
      if (offset >= 0 && offset <= spanDays) {
        return isValidOccurrence(toDateKey(occStart)) ? offset : -1;
      }
    }
    return -1;
  }

  return -1;
}

export function doesEventOccurOnDate(event: CalendarEvent, targetDateKey: string): boolean {
  return getEventOccurrenceSpanOffset(event, targetDateKey) >= 0;
}

export function getOccurrencesForDate(
  dateKey: string,
  events: CalendarEvent[],
  calendars: CalendarGroup[],
  options?: { includeHiddenCalendars?: boolean }
): CalendarEventOccurrence[] {
  const calMap = new Map<string, CalendarGroup>(calendars.map((c) => [c.id, c]));
  const fallbackColor: CalendarColorId = calendars[0]?.color ?? 'blue';
  const list: CalendarEventOccurrence[] = [];

  for (const ev of events) {
    const cal = calMap.get(ev.calendarId);
    if (!options?.includeHiddenCalendars && cal && !cal.visible) {
      continue;
    }
    const spanOffset = getEventOccurrenceSpanOffset(ev, dateKey);
    if (spanOffset < 0) continue;

    const isMultiDay = ev.endDate > ev.startDate;
    const allDay = ev.allDay || isMultiDay;
    const rawStart = allDay ? 0 : parseTimeMinutes(ev.startTime) ?? 9 * 60;
    const rawEnd = allDay
      ? 24 * 60
      : Math.max(rawStart + 15, parseTimeMinutes(ev.endTime) ?? rawStart + 60);

    list.push({
      occurrenceKey: `${ev.id}@${dateKey}`,
      event: ev,
      dateKey,
      color: cal?.color ?? fallbackColor,
      allDay,
      startMinutes: rawStart,
      endMinutes: Math.min(24 * 60, rawEnd),
      isMultiDay,
      isContinuation: spanOffset > 0,
    });
  }

  list.sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    const durA = a.endMinutes - a.startMinutes;
    const durB = b.endMinutes - b.startMinutes;
    if (durA !== durB) return durB - durA;
    return a.event.title.localeCompare(b.event.title);
  });

  return list;
}

/**
 * 将单日内的非全天时段日程按重叠连通簇分配并排列槽，避免日/周时间轴重叠遮挡。
 */
export function layoutTimedOccurrences(
  occurrences: CalendarEventOccurrence[]
): PositionedTimedOccurrence[] {
  const timed = occurrences
    .filter((o) => !o.allDay)
    .slice()
    .sort((a, b) => {
      if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
      return b.endMinutes - a.endMinutes;
    });

  if (timed.length === 0) return [];

  const result: PositionedTimedOccurrence[] = [];
  let cluster: CalendarEventOccurrence[] = [];
  let clusterMaxEnd = -1;

  const flushCluster = (items: CalendarEventOccurrence[]) => {
    if (items.length === 0) return;
    const colEnds: number[] = [];
    const assignedCols: number[] = [];

    for (const item of items) {
      const visualEnd = Math.max(item.startMinutes + 20, item.endMinutes);
      let placedCol = -1;
      for (let col = 0; col < colEnds.length; col += 1) {
        if (colEnds[col] <= item.startMinutes) {
          placedCol = col;
          colEnds[col] = visualEnd;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(visualEnd);
      }
      assignedCols.push(placedCol);
    }

    const totalColumns = Math.max(1, colEnds.length);
    for (let i = 0; i < items.length; i += 1) {
      result.push({
        ...items[i],
        column: assignedCols[i],
        totalColumns,
      });
    }
  };

  for (const occ of timed) {
    const visualEnd = Math.max(occ.startMinutes + 20, occ.endMinutes);
    if (cluster.length > 0 && occ.startMinutes >= clusterMaxEnd) {
      flushCluster(cluster);
      cluster = [];
      clusterMaxEnd = -1;
    }
    cluster.push(occ);
    clusterMaxEnd = Math.max(clusterMaxEnd, visualEnd);
  }
  flushCluster(cluster);

  return result;
}

/**
 * 收集一组日期网格内的中国大陆法定节假日跨天区间及二十四节气、传统/公历节日全天事项。
 */
export function collectHolidaySpansForCells(cells: readonly CalendarCell[]): AllDaySpanInput[] {
  if (cells.length === 0) return [];
  const minKey = cells[0].dateKey;
  const maxKey = cells[cells.length - 1].dateKey;
  const spans: AllDaySpanInput[] = [];

  for (const off of CN_OFFICIAL_HOLIDAY_SPANS) {
    if (off.endDate >= minKey && off.startDate <= maxKey) {
      spans.push({
        id: off.id,
        title: off.title,
        startDate: off.startDate,
        endDate: off.endDate,
        kind: 'holiday',
      });
    }
  }

  for (const cell of cells) {
    const names = [
      cell.lunar.lunarFestival,
      cell.lunar.solarFestival,
      cell.lunar.solarTerm,
    ].filter((v): v is string => Boolean(v));
    const uniqueNames = Array.from(new Set(names));
    for (const name of uniqueNames) {
      spans.push({
        id: `fest-${cell.dateKey}-${name}`,
        title: name,
        startDate: cell.dateKey,
        endDate: cell.dateKey,
        kind: 'holiday',
      });
    }
  }

  return spans;
}

/**
 * 将可见周（1~7 列）内的跨天与单日全天事项切分为连续横条片段，并按贪心轨道分配无冲突行号。
 */
export function layoutWeekAllDaySpans(
  weekCells: readonly CalendarCell[],
  holidaySpans: readonly AllDaySpanInput[],
  events: readonly CalendarEvent[],
  calendars: readonly CalendarGroup[]
): { segments: WeekAllDaySpanSegment[]; laneCount: number; perColCount: number[] } {
  const colCount = weekCells.length;
  if (colCount === 0) {
    return { segments: [], laneCount: 0, perColCount: [] };
  }

  const weekStartKey = weekCells[0].dateKey;
  const weekEndKey = weekCells[colCount - 1].dateKey;
  const calMap = new Map<string, CalendarGroup>(calendars.map((c) => [c.id, c]));
  const fallbackColor: CalendarColorId = calendars[0]?.color ?? 'blue';

  const candidates: AllDaySpanInput[] = [...holidaySpans];

  for (const ev of events) {
    const cal = calMap.get(ev.calendarId);
    if (cal && !cal.visible) continue;
    const isMultiDay = ev.endDate > ev.startDate;
    if (!ev.allDay && !isMultiDay) continue;
    const repeat = ev.repeat ?? 'none';

    if (repeat === 'none') {
      if (ev.endDate >= weekStartKey && ev.startDate <= weekEndKey) {
        candidates.push({
          id: ev.id,
          title: ev.title,
          startDate: ev.startDate,
          endDate: ev.endDate,
          kind: 'event',
          color: cal?.color ?? fallbackColor,
          event: ev,
        });
      }
    } else {
      for (const cell of weekCells) {
        const offset = getEventOccurrenceSpanOffset(ev, cell.dateKey);
        if (offset === 0) {
          const startObj = parseCalendarDateKey(ev.startDate);
          const endObj = parseCalendarDateKey(ev.endDate);
          const spanDays =
            startObj && endObj ? Math.max(0, getDaysOffsetFromToday(endObj, startObj)) : 0;
          candidates.push({
            id: `${ev.id}@${cell.dateKey}`,
            title: ev.title,
            startDate: cell.dateKey,
            endDate: addDaysToDateKey(cell.dateKey, spanDays),
            kind: 'event',
            color: cal?.color ?? fallbackColor,
            event: ev,
          });
        }
      }
    }
  }

  const rawSegments: Omit<WeekAllDaySpanSegment, 'lane'>[] = [];
  for (const item of candidates) {
    if (item.endDate < weekStartKey || item.startDate > weekEndKey) continue;
    let startCol = 0;
    for (let i = 0; i < colCount; i += 1) {
      if (weekCells[i].dateKey >= item.startDate) {
        startCol = i;
        break;
      }
    }
    let endCol = colCount - 1;
    for (let i = colCount - 1; i >= 0; i -= 1) {
      if (weekCells[i].dateKey <= item.endDate) {
        endCol = i;
        break;
      }
    }
    if (endCol < startCol) continue;

    rawSegments.push({
      key: `${item.id}:${weekStartKey}:${startCol}-${endCol}`,
      source: item,
      startCol,
      endCol,
      continuedFromPrev: item.startDate < weekStartKey,
      continuesAfter: item.endDate > weekEndKey,
    });
  }

  rawSegments.sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    const spanA = a.endCol - a.startCol;
    const spanB = b.endCol - b.startCol;
    if (spanA !== spanB) return spanB - spanA;
    if (a.source.kind !== b.source.kind) return a.source.kind === 'holiday' ? -1 : 1;
    return a.source.title.localeCompare(b.source.title);
  });

  const laneEndCols: number[] = [];
  const perColCount = Array.from({ length: colCount }, () => 0);
  const segments: WeekAllDaySpanSegment[] = [];

  for (const seg of rawSegments) {
    let assignedLane = -1;
    for (let l = 0; l < laneEndCols.length; l += 1) {
      if (laneEndCols[l] < seg.startCol) {
        assignedLane = l;
        laneEndCols[l] = seg.endCol;
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = laneEndCols.length;
      laneEndCols.push(seg.endCol);
    }
    for (let c = seg.startCol; c <= seg.endCol; c += 1) {
      perColCount[c] += 1;
    }
    segments.push({ ...seg, lane: assignedLane });
  }

  return {
    segments,
    laneCount: laneEndCols.length,
    perColCount,
  };
}

function unescapeICSText(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n' || next === 'N') {
        out += '\n';
      } else {
        out += next;
      }
      i += 1;
    } else {
      out += ch;
    }
  }
  return out.trim();
}

function escapeICSText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function parseICSDateTime(
  propParams: string,
  rawVal: string
): { date: Date; allDay: boolean } | null {
  const val = rawVal.trim();
  const isDateOnly = propParams.toUpperCase().includes('VALUE=DATE') || /^\d{8}$/.test(val);
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(val);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  if (isDateOnly || !m[4]) {
    return { date: new Date(year, month - 1, day), allDay: true };
  }

  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;
  const isUtc = Boolean(m[7]);
  const date = isUtc
    ? new Date(Date.UTC(year, month - 1, day, hour, minute, second))
    : new Date(year, month - 1, day, hour, minute, second);

  return { date, allDay: false };
}

function parseICSDurationMinutes(rawVal: string): { days: number; minutes: number } | null {
  const clean = rawVal.trim().replace(/^\+/, '');
  if (!clean.startsWith('P')) return null;
  let rest = clean.slice(1);
  let inTime = false;
  let days = 0;
  let seconds = 0;

  while (rest.length > 0) {
    if (!inTime && rest.startsWith('T')) {
      inTime = true;
      rest = rest.slice(1);
      continue;
    }
    const m = /^(\d+)([WDHMS])/i.exec(rest);
    if (!m) return null;
    const num = Number(m[1]);
    const unit = m[2].toUpperCase();
    if (!inTime && unit === 'W') days += num * 7;
    else if (!inTime && unit === 'D') days += num;
    else if (inTime && unit === 'H') seconds += num * 3600;
    else if (inTime && unit === 'M') seconds += num * 60;
    else if (inTime && unit === 'S') seconds += num;
    else return null;
    rest = rest.slice(m[0].length);
  }

  return { days, minutes: Math.round(seconds / 60) };
}

function parseICSRRule(rawVal: string): { repeat: CalendarRepeat; until?: string } {
  const upper = rawVal.toUpperCase();
  let repeat: CalendarRepeat = 'none';
  if (upper.includes('FREQ=DAILY')) repeat = 'daily';
  else if (upper.includes('FREQ=WEEKLY')) {
    repeat = /BYDAY=MO,TU,WE,TH,FR(?![,A-Z])/.test(upper) ? 'weekdays' : 'weekly';
  } else if (upper.includes('FREQ=MONTHLY')) repeat = 'monthly';
  else if (upper.includes('FREQ=YEARLY')) repeat = 'yearly';

  const untilMatch = /UNTIL=(\d{4})(\d{2})(\d{2})/.exec(upper);
  const until = untilMatch ? `${untilMatch[1]}-${untilMatch[2]}-${untilMatch[3]}` : undefined;
  return { repeat, until };
}

/**
 * 纯前端离线解析 RFC 5545 (.ics) 文件，处理续行折叠与全天事件排他性 DTEND 减一天换算。
 */
export function parseICSContent(
  raw: string,
  defaultCalendarId: string = DEFAULT_CALENDAR_ID
): Omit<CalendarEvent, 'id' | 'createdAt'>[] {
  const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }

  const events: Omit<CalendarEvent, 'id' | 'createdAt'>[] = [];
  let inEvent = false;
  let summary = '';
  let description = '';
  let dtStart: { date: Date; allDay: boolean } | null = null;
  let dtEnd: { date: Date; allDay: boolean } | null = null;
  let duration: { days: number; minutes: number } | null = null;
  let repeat: CalendarRepeat = 'none';
  let repeatUntil: string | undefined;
  let excludedDates: string[] = [];

  for (const line of unfolded) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true;
      summary = '';
      description = '';
      dtStart = null;
      dtEnd = null;
      duration = null;
      repeat = 'none';
      repeatUntil = undefined;
      excludedDates = [];
      continue;
    }

    if (trimmed === 'END:VEVENT') {
      if (inEvent && dtStart) {
        const allDay = dtStart.allDay;
        const startDateKey = toDateKey(dtStart.date);
        let endDateObj: Date;

        if (dtEnd) {
          // RFC 5545 全天事件的 DTEND 为排他性次日，需减 1 天转为包含性结束日
          endDateObj = allDay ? addDaysToDate(dtEnd.date, -1) : dtEnd.date;
        } else if (duration) {
          endDateObj = new Date(
            dtStart.date.getFullYear(),
            dtStart.date.getMonth(),
            dtStart.date.getDate() + (allDay ? Math.max(0, duration.days - 1) : duration.days),
            dtStart.date.getHours(),
            dtStart.date.getMinutes() + duration.minutes
          );
        } else {
          endDateObj = allDay
            ? dtStart.date
            : new Date(dtStart.date.getTime() + 60 * 60_000);
        }

        let endDateKey = toDateKey(endDateObj);
        if (endDateKey < startDateKey) {
          endDateKey = startDateKey;
        }

        const startHHMM = formatMinutesToHHMM(
          dtStart.date.getHours() * 60 + dtStart.date.getMinutes()
        );
        let endMinutes = endDateObj.getHours() * 60 + endDateObj.getMinutes();
        const startMinutes = dtStart.date.getHours() * 60 + dtStart.date.getMinutes();
        if (!allDay && endDateKey === startDateKey && endMinutes <= startMinutes) {
          endMinutes = Math.min(23 * 60 + 59, startMinutes + 60);
        }

        events.push({
          calendarId: defaultCalendarId,
          title: summary || '未命名日程',
          startDate: startDateKey,
          endDate: endDateKey,
          allDay,
          startTime: allDay ? undefined : startHHMM,
          endTime: allDay ? undefined : formatMinutesToHHMM(endMinutes),
          repeat,
          ...(repeat !== 'none' && repeatUntil && repeatUntil >= startDateKey
            ? { repeatUntil }
            : {}),
          ...(repeat !== 'none' && excludedDates.length > 0
            ? { excludedDates: Array.from(new Set(excludedDates)).sort() }
            : {}),
          notes: description,
        });
      }
      inEvent = false;
      continue;
    }

    if (!inEvent) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const rawKey = line.slice(0, colonIdx);
    const val = line.slice(colonIdx + 1);
    const semiIdx = rawKey.indexOf(';');
    const keyName = (semiIdx === -1 ? rawKey : rawKey.slice(0, semiIdx)).toUpperCase();
    const params = semiIdx === -1 ? '' : rawKey.slice(semiIdx + 1);

    if (keyName === 'SUMMARY') {
      summary = unescapeICSText(val);
    } else if (keyName === 'DESCRIPTION') {
      description = unescapeICSText(val);
    } else if (keyName === 'DTSTART') {
      dtStart = parseICSDateTime(params, val);
    } else if (keyName === 'DTEND') {
      dtEnd = parseICSDateTime(params, val);
    } else if (keyName === 'DURATION') {
      duration = parseICSDurationMinutes(val);
    } else if (keyName === 'RRULE') {
      const parsedRule = parseICSRRule(val);
      repeat = parsedRule.repeat;
      repeatUntil = parsedRule.until;
    } else if (keyName === 'EXDATE') {
      for (const token of val.split(',')) {
        const parsedEx = parseICSDateTime(params, token.trim());
        if (parsedEx) {
          excludedDates.push(toDateKey(parsedEx.date));
        }
      }
    }
  }

  return events;
}

/**
 * 解析 .ics 文件中携带 ORGANIZER 或 ATTENDEE 的日程邀请，转为待处理收件箱通知。
 */
export function parseICSInvitations(
  raw: string
): Omit<CalendarNotification, 'id' | 'createdAt' | 'status'>[] {
  const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }

  const invitations: Omit<CalendarNotification, 'id' | 'createdAt' | 'status'>[] = [];
  let inEvent = false;
  let hasInviteField = false;
  let summary = '';
  let organizer = '';
  let dtStart: { date: Date; allDay: boolean } | null = null;

  const extractDisplayName = (params: string, val: string): string => {
    const cnMatch = /CN=(?:"([^"]+)"|([^;:]+))/i.exec(params);
    if (cnMatch) return unescapeICSText((cnMatch[1] || cnMatch[2] || '').trim());
    return val.replace(/^mailto:/i, '').trim();
  };

  for (const line of unfolded) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true;
      hasInviteField = false;
      summary = '';
      organizer = '';
      dtStart = null;
      continue;
    }
    if (trimmed === 'END:VEVENT') {
      if (inEvent && hasInviteField && dtStart) {
        invitations.push({
          kind: 'invitation',
          title: summary || 'Untitled Event',
          dateKey: toDateKey(dtStart.date),
          timeText: dtStart.allDay
            ? undefined
            : `${String(dtStart.date.getHours()).padStart(2, '0')}:${String(dtStart.date.getMinutes()).padStart(2, '0')}`,
          organizer: organizer || undefined,
        });
      }
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const rawKey = line.slice(0, colonIdx);
    const val = line.slice(colonIdx + 1);
    const semiIdx = rawKey.indexOf(';');
    const keyName = (semiIdx === -1 ? rawKey : rawKey.slice(0, semiIdx)).toUpperCase();
    const params = semiIdx === -1 ? '' : rawKey.slice(semiIdx + 1);

    if (keyName === 'SUMMARY') {
      summary = unescapeICSText(val);
    } else if (keyName === 'DTSTART') {
      dtStart = parseICSDateTime(params, val);
    } else if (keyName === 'ORGANIZER') {
      hasInviteField = true;
      organizer = extractDisplayName(params, val);
    } else if (keyName === 'ATTENDEE') {
      hasInviteField = true;
    }
  }

  return invitations;
}

function formatDateKeyCompact(dateKey: string): string {
  return dateKey.replace(/-/g, '');
}

function formatTimeCompact(hhmm: string | undefined, fallback: string): string {
  const clean = (hhmm ?? fallback).replace(':', '');
  return `${clean.padEnd(4, '0').slice(0, 4)}00`;
}

export function serializeEventsToICS(
  events: CalendarEvent[],
  calendars: CalendarGroup[] = []
): string {
  const calMap = new Map(calendars.map((c) => [c.id, c.name]));
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TabOS//macOS Calendar//CN',
    'CALSCALE:GREGORIAN',
  ];

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@tabos.local`);
    lines.push(`DTSTAMP:${stamp}`);
    if (ev.allDay) {
      const exclusiveEnd = addDaysToDateKey(ev.endDate, 1);
      lines.push(`DTSTART;VALUE=DATE:${formatDateKeyCompact(ev.startDate)}`);
      lines.push(`DTEND;VALUE=DATE:${formatDateKeyCompact(exclusiveEnd)}`);
    } else {
      lines.push(
        `DTSTART:${formatDateKeyCompact(ev.startDate)}T${formatTimeCompact(ev.startTime, '0900')}`
      );
      lines.push(
        `DTEND:${formatDateKeyCompact(ev.endDate)}T${formatTimeCompact(ev.endTime, '1000')}`
      );
    }
    if (ev.repeat && ev.repeat !== 'none') {
      const baseRrule =
        ev.repeat === 'daily'
          ? 'FREQ=DAILY'
          : ev.repeat === 'weekdays'
          ? 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'
          : ev.repeat === 'weekly'
          ? 'FREQ=WEEKLY'
          : ev.repeat === 'monthly'
          ? 'FREQ=MONTHLY'
          : 'FREQ=YEARLY';
      const untilSuffix = ev.repeatUntil
        ? `;UNTIL=${formatDateKeyCompact(ev.repeatUntil)}T235959Z`
        : '';
      lines.push(`RRULE:${baseRrule}${untilSuffix}`);
      if (ev.excludedDates && ev.excludedDates.length > 0) {
        const formatted = ev.excludedDates
          .filter((d) => Boolean(parseCalendarDateKey(d)))
          .map((d) => formatDateKeyCompact(d));
        if (formatted.length > 0) {
          lines.push(`EXDATE;VALUE=DATE:${formatted.join(',')}`);
        }
      }
    }
    lines.push(`SUMMARY:${escapeICSText(ev.title)}`);
    if (ev.notes?.trim()) {
      lines.push(`DESCRIPTION:${escapeICSText(ev.notes)}`);
    }
    const calName = calMap.get(ev.calendarId);
    if (calName) {
      lines.push(`CATEGORIES:${escapeICSText(calName)}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export interface ParsedQuickEvent {
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime?: string;
  endTime?: string;
}

const ZH_NUM_MAP: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
};

function parseZhHour(raw: string): number | null {
  if (/^\d{1,2}$/.test(raw)) return Number(raw);
  if (raw in ZH_NUM_MAP) return ZH_NUM_MAP[raw];
  return null;
}

export function parseQuickEventInput(
  rawInput: string,
  baseDate: Date = new Date(),
  defaultDurationMinutes = 60
): ParsedQuickEvent | null {
  const input = rawInput.trim();
  if (!input) return null;

  let text = input;
  let targetDate = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate()
  );
  let matchedDate = false;

  const dateMatch = text.match(/(\d{1,2})月(\d{1,2})[日号]?/);
  if (dateMatch) {
    const month = Number(dateMatch[1]);
    const day = Number(dateMatch[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      let y = baseDate.getFullYear();
      const candidate = new Date(y, month - 1, day);
      if (candidate.getTime() < targetDate.getTime() - 86_400_000 * 30) {
        y += 1;
      }
      targetDate = new Date(y, month - 1, day);
      text = text.replace(dateMatch[0], ' ');
      matchedDate = true;
    }
  }

  if (!matchedDate) {
    if (/大后天/.test(text)) {
      targetDate = addDaysToDate(targetDate, 3);
      text = text.replace(/大后天/, ' ');
      matchedDate = true;
    } else if (/后天/.test(text)) {
      targetDate = addDaysToDate(targetDate, 2);
      text = text.replace(/后天/, ' ');
      matchedDate = true;
    } else if (/明天|明日|\btomorrow\b/i.test(text)) {
      targetDate = addDaysToDate(targetDate, 1);
      text = text.replace(/明天|明日|\btomorrow\b/i, ' ');
      matchedDate = true;
    } else if (/今天|今日|\btoday\b/i.test(text)) {
      text = text.replace(/今天|今日|\btoday\b/i, ' ');
      matchedDate = true;
    } else {
        const wdMatch = text.match(/(下周|这周|本周|周|星期)([一二三四五六日天])/);
        if (wdMatch) {
          const prefix = wdMatch[1];
          const ch = wdMatch[2];
          const targetWd = ch === '日' || ch === '天' ? 0 : ZH_NUM_MAP[ch];
          const currWd = targetDate.getDay();
          if (prefix === '下周') {
            const nextWeekStart = addDaysToDate(getStartOfWeek(targetDate, 1), 7);
            targetDate = addDaysToDate(nextWeekStart, (targetWd + 6) % 7);
          } else if (prefix === '这周' || prefix === '本周') {
            const thisWeekStart = getStartOfWeek(targetDate, 1);
            targetDate = addDaysToDate(thisWeekStart, (targetWd + 6) % 7);
          } else {
            const diff = (targetWd - currWd + 7) % 7;
            targetDate = addDaysToDate(targetDate, diff);
          }
          text = text.replace(wdMatch[0], ' ');
          matchedDate = true;
        }
    }
  }

  let period: 'am' | 'pm' | null = null;
  if (/凌晨|早上|上午|清晨/.test(text)) {
    period = 'am';
    text = text.replace(/凌晨|早上|上午|清晨/g, ' ');
  } else if (/中午|下午|傍晚|晚上|今晚|明晚|晚/.test(text)) {
    period = 'pm';
    text = text.replace(/中午|下午|傍晚|晚上|今晚|明晚|晚/g, ' ');
  }

  let startMinutes: number | null = null;
  const colonTime = text.match(/\b(\d{1,2}):(\d{2})(?:\s*(am|pm))?\b/i);
  if (colonTime) {
    let h = Number(colonTime[1]);
    const m = Number(colonTime[2]);
    const suffix = colonTime[3]?.toLowerCase();
    if (suffix === 'pm' && h < 12) h += 12;
    else if (suffix === 'am' && h === 12) h = 0;
    else if (!suffix && period === 'pm' && h < 12) h += 12;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      startMinutes = h * 60 + m;
      text = text.replace(colonTime[0], ' ');
    }
  }

  if (startMinutes === null) {
    const zhTime = text.match(/(\d{1,2}|十[一二]?|[一二两三四五六七八九])[点时](半|(\d{1,2})分?)?/);
    if (zhTime) {
      const hRaw = parseZhHour(zhTime[1]);
      if (hRaw !== null) {
        let h = hRaw;
        if (period === 'pm' && h < 12) h += 12;
        if (period === 'am' && h === 12) h = 0;
        let m = 0;
        if (zhTime[2] === '半') m = 30;
        else if (zhTime[3]) m = Number(zhTime[3]);
        if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
          startMinutes = h * 60 + m;
          text = text.replace(zhTime[0], ' ');
        }
      }
    }
  }

  const title = text.replace(/\s+/g, ' ').trim() || input;
  const dateKey = toDateKey(targetDate);

  if (startMinutes === null) {
    return {
      title,
      startDate: dateKey,
      endDate: dateKey,
      allDay: true,
    };
  }

  const endMinutes = Math.min(23 * 60 + 59, startMinutes + Math.max(15, defaultDurationMinutes));
  return {
    title,
    startDate: dateKey,
    endDate: dateKey,
    allDay: false,
    startTime: formatMinutesToHHMM(startMinutes),
    endTime: formatMinutesToHHMM(endMinutes),
  };
}
