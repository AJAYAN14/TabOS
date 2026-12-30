import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '../types';
import {
  buildMonthGrid,
  buildWeekCells,
  collectHolidaySpansForCells,
  createDefaultCalendars,
  doesEventOccurOnDate,
  formatCalendarTitleParts,
  getAppleMonthLabel,
  getAppleShortWeekday,
  getDaysOffsetFromToday,
  getLunarDateInfo,
  getOccurrencesForDate,
  getWeekdayHeaders,
  layoutTimedOccurrences,
  layoutWeekAllDaySpans,
  parseICSContent,
  parseQuickEventInput,
  normalizeSubscriptionUrl,
  resolveCalendarColorHex,
  serializeEventsToICS,
} from './calendar';
import {
  collectRegionalHolidaySpans,
  mergeCnHolidayDaysToSpans,
  parseHolidayCnJson,
  resolveHolidayRegion,
} from './holidays';
import {
  extractCalendarNameFromICS,
  isValidICSContent,
} from '../platform/calendarFeed';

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

  it('builds month and week grids respecting weekStartsOn', () => {
    const today = new Date(2026, 11, 16);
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

    const weekMon = buildWeekCells(new Date(2026, 11, 21), today, 1);
    expect(weekMon).toHaveLength(7);
    expect(weekMon[0].dateKey).toBe('2026-12-21');
    expect(weekMon[6].dateKey).toBe('2026-12-27');
  });

  it('formats Apple-style headers, localized year-month order, and day offsets', () => {
    const wed = new Date(2026, 11, 16);
    expect(getAppleShortWeekday(wed, 'zh-CN')).toBe('周三');
    expect(getAppleShortWeekday(wed, 'en')).toBe('WED');
    expect(getAppleMonthLabel(wed, 'zh-CN')).toBe('12月');
    expect(getAppleMonthLabel(wed, 'en')).toBe('DECEMBER');
    expect(getWeekdayHeaders('zh-CN', 1, true)[0]).toBe('一');
    expect(getWeekdayHeaders('zh-CN', 0, true)[0]).toBe('日');
    expect(getDaysOffsetFromToday(new Date(2026, 11, 20), wed)).toBe(4);

    expect(formatCalendarTitleParts(2026, 11, 'zh-CN')).toEqual({
      boldText: '2026年',
      lightText: '12月',
    });
    expect(formatCalendarTitleParts(2026, 11, 'en')).toEqual({
      boldText: 'December',
      lightText: '2026',
    });
  });

  it('expands recurring events with month-end anchoring and filters hidden calendars', () => {
    const cals = createDefaultCalendars('zh-CN');
    cals[1] = { ...cals[1], visible: false };

    const monthEndEvent: CalendarEvent = {
      id: 'ev-1',
      calendarId: cals[0].id,
      title: '月度复盘',
      startDate: '2026-01-31',
      endDate: '2026-01-31',
      allDay: false,
      startTime: '14:00',
      endTime: '15:00',
      repeat: 'monthly',
      createdAt: 1,
    };

    const hiddenWorkEvent: CalendarEvent = {
      id: 'ev-2',
      calendarId: cals[1].id,
      title: '隐藏日程',
      startDate: '2026-02-28',
      endDate: '2026-02-28',
      allDay: true,
      createdAt: 2,
    };

    expect(doesEventOccurOnDate(monthEndEvent, '2026-02-28')).toBe(true);
    expect(doesEventOccurOnDate(monthEndEvent, '2026-03-31')).toBe(true);
    expect(doesEventOccurOnDate(monthEndEvent, '2026-03-28')).toBe(false);

    const febOccurrences = getOccurrencesForDate('2026-02-28', [monthEndEvent, hiddenWorkEvent], cals);
    expect(febOccurrences).toHaveLength(1);
    expect(febOccurrences[0].event.id).toBe('ev-1');
  });

  it('assigns non-overlapping columns for concurrent timed events', () => {
    const cals = createDefaultCalendars('zh-CN');
    const events: CalendarEvent[] = [
      {
        id: 'a',
        calendarId: cals[0].id,
        title: '产品评审',
        startDate: '2026-12-21',
        endDate: '2026-12-21',
        allDay: false,
        startTime: '09:00',
        endTime: '10:30',
        createdAt: 1,
      },
      {
        id: 'b',
        calendarId: cals[2].id,
        title: '设计对齐',
        startDate: '2026-12-21',
        endDate: '2026-12-21',
        allDay: false,
        startTime: '09:30',
        endTime: '11:00',
        createdAt: 2,
      },
      {
        id: 'c',
        calendarId: cals[0].id,
        title: '午后专注',
        startDate: '2026-12-21',
        endDate: '2026-12-21',
        allDay: false,
        startTime: '14:00',
        endTime: '15:00',
        createdAt: 3,
      },
    ];

    const occs = getOccurrencesForDate('2026-12-21', events, cals);
    const positioned = layoutTimedOccurrences(occs);
    expect(positioned).toHaveLength(3);
    expect(positioned[0].column).toBe(0);
    expect(positioned[0].totalColumns).toBe(2);
    expect(positioned[1].column).toBe(1);
    expect(positioned[1].totalColumns).toBe(2);
    expect(positioned[2].column).toBe(0);
    expect(positioned[2].totalColumns).toBe(1);
  });

  it('lays out multi-day official holiday spans continuously across week rows', () => {
    const today = new Date(2026, 11, 20);
    const cells = buildMonthGrid(2026, 11, today, 0);
    const holidays = collectHolidaySpansForCells(cells);
    const cals = createDefaultCalendars('zh-CN');

    // 第 5 行（2026-12-27 ~ 2027-01-02）：元旦(休) 占据列 5..6 且向右续行，元旦单日自动落入轨道 1
    const week5 = cells.slice(28, 35);
    const layout5 = layoutWeekAllDaySpans(week5, holidays, [], cals);
    const nyRest5 = layout5.segments.find((s) => s.source.title === '元旦 (休)');
    const nyDay5 = layout5.segments.find((s) => s.source.title === '元旦');
    expect(nyRest5).toBeDefined();
    expect(nyRest5?.startCol).toBe(5);
    expect(nyRest5?.endCol).toBe(6);
    expect(nyRest5?.lane).toBe(0);
    expect(nyRest5?.continuesAfter).toBe(true);
    expect(nyDay5?.lane).toBe(1);

    // 第 6 行（2027-01-03 ~ 2027-01-09）：元旦(休) 在第 0 列从上周延续收尾
    const week6 = cells.slice(35, 42);
    const layout6 = layoutWeekAllDaySpans(week6, holidays, [], cals);
    const nyRest6 = layout6.segments.find((s) => s.source.title === '元旦 (休)');
    expect(nyRest6?.startCol).toBe(0);
    expect(nyRest6?.endCol).toBe(0);
    expect(nyRest6?.continuedFromPrev).toBe(true);
    expect(nyRest6?.continuesAfter).toBe(false);
  });

  it('round-trips RFC 5545 .ics all-day and timed events cleanly', () => {
    const sampleEvents: CalendarEvent[] = [
      {
        id: 'ics-1',
        calendarId: 'cal-personal',
        title: '年度冲刺周',
        startDate: '2026-12-21',
        endDate: '2026-12-22',
        allDay: true,
        notes: '第一行\n第二行',
        createdAt: 1,
      },
      {
        id: 'ics-2',
        calendarId: 'cal-personal',
        title: '晨会同步',
        startDate: '2026-12-21',
        endDate: '2026-12-21',
        allDay: false,
        startTime: '09:30',
        endTime: '10:15',
        repeat: 'weekdays',
        createdAt: 2,
      },
    ];

    const icsText = serializeEventsToICS(sampleEvents);
    expect(icsText).toContain('DTEND;VALUE=DATE:20261223');

    const parsed = parseICSContent(icsText, 'cal-personal');
    expect(parsed).toHaveLength(2);
    expect(parsed[0].allDay).toBe(true);
    expect(parsed[0].startDate).toBe('2026-12-21');
    expect(parsed[0].endDate).toBe('2026-12-22');
    expect(parsed[0].notes).toBe('第一行\n第二行');
    expect(parsed[1].allDay).toBe(false);
    expect(parsed[1].startTime).toBe('09:30');
    expect(parsed[1].endTime).toBe('10:15');
    expect(parsed[1].repeat).toBe('weekdays');
  });

  it('matches Chinese lunar calendar across 2024-2026 and handles 2027 Spring Festival boundary', () => {
    const fmt = new Intl.DateTimeFormat('en-u-ca-chinese', {
      month: 'numeric',
      day: 'numeric',
    });
    const start = new Date(2024, 0, 1);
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

  it('parses natural language quick event inputs in Chinese and English', () => {
    const base = new Date(2026, 11, 29);
    const ev1 = parseQuickEventInput('明天下午3点开会', base, 60);
    expect(ev1).toEqual({
      title: '开会',
      startDate: '2026-12-30',
      endDate: '2026-12-30',
      allDay: false,
      startTime: '15:00',
      endTime: '16:00',
    });

    const ev2 = parseQuickEventInput('周五晚7点看电影', base, 90);
    expect(ev2).toEqual({
      title: '看电影',
      startDate: '2027-01-01',
      endDate: '2027-01-01',
      allDay: false,
      startTime: '19:00',
      endTime: '20:30',
    });

    const ev3 = parseQuickEventInput('1月15日 提交报告', base, 60);
    expect(ev3).toEqual({
      title: '提交报告',
      startDate: '2027-01-15',
      endDate: '2027-01-15',
      allDay: true,
    });
  });

  it('normalizes webcal subscription URLs and resolves custom colors', () => {
    expect(normalizeSubscriptionUrl('webcal://example.com/cal.ics')).toBe(
      'https://example.com/cal.ics'
    );
    expect(normalizeSubscriptionUrl('javascript:alert(1)')).toBeNull();
    expect(
      resolveCalendarColorHex({ color: 'blue', customColorHex: '#ff5500' }, false)
    ).toBe('#ff5500');
  });

  it('resolves holiday regions and merges CN off/work adjusted schedules', () => {
    expect(resolveHolidayRegion('auto', 'zh-CN')).toBe('cn');
    expect(resolveHolidayRegion('auto', 'en')).toBe('us');
    expect(resolveHolidayRegion('uk', 'zh-CN')).toBe('uk');

    const parsed = parseHolidayCnJson({
      days: [
        { name: '国庆节', date: '2028-10-01', isOffDay: true },
        { name: '国庆节', date: '2028-10-02', isOffDay: true },
        { name: '国庆节', date: '2028-10-08', isOffDay: false },
      ],
    });
    const spans = mergeCnHolidayDaysToSpans(parsed);
    expect(spans).toHaveLength(2);
    expect(spans[0]).toMatchObject({
      title: '国庆节 (休)',
      startDate: '2028-10-01',
      endDate: '2028-10-02',
      holidayKind: 'off',
    });
    expect(spans[1]).toMatchObject({
      title: '国庆节 (班)',
      startDate: '2028-10-08',
      endDate: '2028-10-08',
      holidayKind: 'work',
    });

    const feb2026 = buildMonthGrid(2026, 1, new Date(2026, 1, 1), 1);
    const cnSpans = collectRegionalHolidaySpans(feb2026, 'cn', 'zh-CN');
    expect(cnSpans.some((s) => s.title === '春节 (班)' && s.startDate === '2026-02-14')).toBe(true);
    expect(cnSpans.some((s) => s.title === '春节 (休)' && s.startDate === '2026-02-15')).toBe(true);

    const nov2026 = buildMonthGrid(2026, 10, new Date(2026, 10, 1), 0);
    const usSpans = collectRegionalHolidaySpans(nov2026, 'us', 'en');
    expect(usSpans.some((s) => s.title === 'Thanksgiving Day' && s.startDate === '2026-11-26')).toBe(true);
  });

  it('validates ICS headers and extracts X-WR-CALNAME', () => {
    expect(isValidICSContent('<html>error</html>')).toBe(false);
    const sample = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'X-WR-CALNAME:中国节假日\\,调休',
      'BEGIN:VEVENT',
      'SUMMARY:元旦',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    expect(isValidICSContent(sample)).toBe(true);
    expect(extractCalendarNameFromICS(sample)).toBe('中国节假日,调休');
  });
});
