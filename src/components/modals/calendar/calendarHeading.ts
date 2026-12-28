import {
  formatCalendarTitleParts,
  getAppleShortWeekday,
  getGanZhiYear,
  getLunarDateInfo,
  getZodiacForLunarYear,
  type CalendarCell,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import type { CalendarViewMode } from './calendarModalUtils';

export interface CalendarHeadingDisplay {
  boldText: string;
  lightText: string;
}

export function getCalendarHeadingDisplay(params: {
  viewMode: CalendarViewMode;
  viewYear: number;
  viewMonth: number;
  anchorDate: Date;
  weekCells: readonly CalendarCell[];
  lang: 'zh-CN' | 'en';
  yearSuffix: string;
}): CalendarHeadingDisplay {
  const { viewMode, viewYear, viewMonth, anchorDate, weekCells, lang, yearSuffix } = params;

  if (viewMode === 'year') {
    return {
      boldText: `${viewYear}${lang === 'zh-CN' ? yearSuffix : ''}`,
      lightText: '',
    };
  }
  if (viewMode === 'day') {
    return formatCalendarTitleParts(
      anchorDate.getFullYear(),
      anchorDate.getMonth(),
      lang,
      anchorDate.getDate()
    );
  }
  if (viewMode === 'week' && weekCells.length === 7) {
    const first = weekCells[0];
    const last = weekCells[6];
    if (first.month !== last.month) {
      if (lang === 'zh-CN') {
        return {
          boldText: `${first.year}年${first.month + 1}月 – ${last.month + 1}月`,
          lightText: '',
        };
      }
      const m1 = first.date.toLocaleDateString('en-US', { month: 'short' });
      const m2 = last.date.toLocaleDateString('en-US', { month: 'short' });
      return {
        boldText: `${m1} – ${m2}`,
        lightText: String(last.year),
      };
    }
  }
  if (lang === 'zh-CN') {
    return {
      boldText: `${viewYear}年${viewMonth + 1}月`,
      lightText: '',
    };
  }
  return formatCalendarTitleParts(viewYear, viewMonth, lang);
}

export function getDayViewLunarSubtitle(
  anchorDate: Date,
  showHolidays: boolean,
  lang: 'zh-CN' | 'en'
): string {
  const weekdayLabel = getAppleShortWeekday(anchorDate, lang);
  if (!showHolidays || lang !== 'zh-CN') {
    return weekdayLabel;
  }
  const info = getLunarDateInfo(anchorDate);
  const fest = info.lunarFestival ?? info.solarFestival ?? info.solarTerm;
  return [weekdayLabel, `${info.monthLabel}${info.dayLabel}`, fest]
    .filter(Boolean)
    .join(' · ');
}

export function getYearLegendText(viewYear: number): string {
  return `${getGanZhiYear(viewYear)}${getZodiacForLunarYear(viewYear)}年`;
}

export function getMiniMonthHeading(
  miniYear: number,
  miniMonth: number,
  lang: 'zh-CN' | 'en'
): string {
  return lang === 'zh-CN'
    ? `${miniYear}年${miniMonth + 1}月`
    : new Date(miniYear, miniMonth, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      });
}

export function getShiftAriaLabels(
  viewMode: CalendarViewMode,
  t: LocaleMessages
): { prevAriaLabel: string; nextAriaLabel: string } {
  const prevAriaLabel =
    viewMode === 'year'
      ? t.calendarPrevYear
      : viewMode === 'month'
      ? t.calendarPrevMonth
      : viewMode === 'week'
      ? t.calendarPrevWeek
      : t.calendarPrevDay;

  const nextAriaLabel =
    viewMode === 'year'
      ? t.calendarNextYear
      : viewMode === 'month'
      ? t.calendarNextMonth
      : viewMode === 'week'
      ? t.calendarNextWeek
      : t.calendarNextDay;

  return { prevAriaLabel, nextAriaLabel };
}
