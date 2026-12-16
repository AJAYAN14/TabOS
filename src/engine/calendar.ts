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
    const termDate = new Date(utcMs);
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
  for (; lunarYear < 2101 && offsetDays > 0; lunarYear += 1) {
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

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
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
    const weekday = cellDate.getDay();
    cells.push({
      date: cellDate,
      dateKey: toDateKey(cellDate),
      year: cellDate.getFullYear(),
      month: cellDate.getMonth(),
      day: cellDate.getDate(),
      isCurrentMonth: cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex,
      isToday: isSameDay(cellDate, today),
      isWeekend: weekday === 0 || weekday === 6,
      lunar: getLunarDateInfo(cellDate),
    });
  }
  return cells;
}

export function getWeekdayHeaders(
  lang: 'zh-CN' | 'en',
  weekStartsOn: 0 | 1 = 1,
  compact = false
): string[] {
  const zhCompact = ['日', '一', '二', '三', '四', '五', '六'];
  const zhFull = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const enCompact = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const enShort = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  const base = lang === 'zh-CN' ? (compact ? zhCompact : zhFull) : compact ? enCompact : enShort;
  return weekStartsOn === 1 ? [...base.slice(1), base[0]] : base;
}

export function getAppleShortWeekday(date: Date, lang: 'zh-CN' | 'en'): string {
  const idx = date.getDay();
  if (lang === 'zh-CN') {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][idx];
  }
  return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][idx];
}

export function getAppleMonthLabel(date: Date, lang: 'zh-CN' | 'en'): string {
  const month = date.getMonth() + 1;
  if (lang === 'zh-CN') {
    return `${month}月`;
  }
  return date.toLocaleDateString('en-US', { month: 'long' }).toUpperCase();
}

export function getDaysOffsetFromToday(target: Date, today: Date): number {
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((targetUtc - todayUtc) / MS_PER_DAY);
}
