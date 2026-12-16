import { describe, expect, it } from 'vitest';
import {
  buildMonthGrid,
  getAppleMonthLabel,
  getAppleShortWeekday,
  getDaysOffsetFromToday,
  getLunarDateInfo,
  getWeekdayHeaders,
} from './calendar';

describe('calendar engine', () => {
  it('computes known Chinese lunar dates and festivals accurately', () => {
    // 2026-02-17 为 2026 年春节（丙午年正月初一）
    const spring2026 = getLunarDateInfo(new Date(2026, 1, 17));
    expect(spring2026.lunarYear).toBe(2026);
    expect(spring2026.lunarMonth).toBe(1);
    expect(spring2026.lunarDay).toBe(1);
    expect(spring2026.isLeap).toBe(false);
    expect(spring2026.ganZhiYear).toBe('丙午');
    expect(spring2026.zodiac).toBe('马');
    expect(spring2026.lunarFestival).toBe('春节');
    expect(spring2026.badgeText).toBe('春节');

    // 2026-02-16 为丙午年前除夕（乙巳年腊月廿九）
    const eve2026 = getLunarDateInfo(new Date(2026, 1, 16));
    expect(eve2026.lunarYear).toBe(2025);
    expect(eve2026.lunarMonth).toBe(12);
    expect(eve2026.lunarDay).toBe(29);
    expect(eve2026.lunarFestival).toBe('除夕');

    // 2026-12-16 为丙午年冬月初八
    const dec16 = getLunarDateInfo(new Date(2026, 11, 16));
    expect(dec16.lunarYear).toBe(2026);
    expect(dec16.lunarMonth).toBe(11);
    expect(dec16.lunarDay).toBe(8);
    expect(dec16.monthLabel).toBe('冬月');
    expect(dec16.dayLabel).toBe('初八');

    // 2025 年有闰六月：2025-07-25 为闰六月初一
    const leap2025 = getLunarDateInfo(new Date(2025, 6, 25));
    expect(leap2025.lunarYear).toBe(2025);
    expect(leap2025.lunarMonth).toBe(6);
    expect(leap2025.lunarDay).toBe(1);
    expect(leap2025.isLeap).toBe(true);
    expect(leap2025.monthLabel).toBe('闰六月');
    expect(leap2025.badgeText).toBe('闰六月');
  });

  it('detects solar terms and solar festivals', () => {
    const qingming2026 = getLunarDateInfo(new Date(2026, 3, 5));
    expect(qingming2026.solarTerm).toBe('清明');
    expect(qingming2026.isHighlight).toBe(true);

    const winterSolstice2026 = getLunarDateInfo(new Date(2026, 11, 22));
    expect(winterSolstice2026.solarTerm).toBe('冬至');

    const nationalDay = getLunarDateInfo(new Date(2026, 9, 1));
    expect(nationalDay.solarFestival).toBe('国庆节');
    expect(nationalDay.isHighlight).toBe(true);
  });

  it('builds a 42-cell month grid respecting weekStartsOn', () => {
    const today = new Date(2026, 11, 16);
    // 2026-12-01 是周二
    const monFirst = buildMonthGrid(2026, 11, today, 1);
    expect(monFirst).toHaveLength(42);
    expect(monFirst[0].dateKey).toBe('2026-11-30');
    expect(monFirst[1].dateKey).toBe('2026-12-01');
    expect(monFirst.filter((c) => c.isToday)).toHaveLength(1);
    expect(monFirst.find((c) => c.isToday)?.day).toBe(16);

    const sunFirst = buildMonthGrid(2026, 11, today, 0);
    expect(sunFirst).toHaveLength(42);
    expect(sunFirst[0].dateKey).toBe('2026-11-29');
    expect(sunFirst[2].dateKey).toBe('2026-12-01');
  });

  it('formats Apple-style headers and day offsets', () => {
    const wed = new Date(2026, 11, 16);
    expect(getAppleShortWeekday(wed, 'zh-CN')).toBe('周三');
    expect(getAppleShortWeekday(wed, 'en')).toBe('WED');
    expect(getAppleMonthLabel(wed, 'zh-CN')).toBe('12月');
    expect(getAppleMonthLabel(wed, 'en')).toBe('DECEMBER');
    expect(getWeekdayHeaders('zh-CN', 1, true)[0]).toBe('一');
    expect(getWeekdayHeaders('zh-CN', 0, true)[0]).toBe('日');
    expect(getDaysOffsetFromToday(new Date(2026, 11, 20), wed)).toBe(4);
  });

  it('matches Chinese lunar calendar across 2024-2026 and handles 2027 Spring Festival boundary', () => {
    const fmt = new Intl.DateTimeFormat('en-u-ca-chinese', {
      month: 'numeric',
      day: 'numeric',
    });
    const start = new Date(2024, 0, 1);
    // 2024-01-01 ~ 2027-02-05（共 1132 天）与国际版中文农历逐日一致
    for (let offset = 0; offset < 1132; offset += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
      const parts = fmt.formatToParts(d);
      const intlMonthRaw = parts.find((p) => p.type === 'month')?.value ?? '';
      const intlDay = Number(parts.find((p) => p.type === 'day')?.value ?? '0');
      const intlLeap = intlMonthRaw.endsWith('bis');
      const intlMonth = Number(intlMonthRaw.replace('bis', ''));

      const lunar = getLunarDateInfo(d);
      const tag = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      expect({ tag, m: lunar.lunarMonth, d: lunar.lunarDay, l: lunar.isLeap }).toEqual({
        tag,
        m: intlMonth,
        d: intlDay,
        l: intlLeap,
      });
    }

    // 2027-02-05 为丙午年腊月廿九（除夕），2027-02-06 为丁未年正月初一（春节）
    const eve2027 = getLunarDateInfo(new Date(2027, 1, 5));
    expect(eve2027.lunarMonth).toBe(12);
    expect(eve2027.lunarDay).toBe(29);
    expect(eve2027.lunarFestival).toBe('除夕');

    const spring2027 = getLunarDateInfo(new Date(2027, 1, 6));
    expect(spring2027.lunarYear).toBe(2027);
    expect(spring2027.lunarMonth).toBe(1);
    expect(spring2027.lunarDay).toBe(1);
    expect(spring2027.ganZhiYear).toBe('丁未');
    expect(spring2027.zodiac).toBe('羊');
    expect(spring2027.lunarFestival).toBe('春节');
  });
});
