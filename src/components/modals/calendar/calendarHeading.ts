import {
  formatCalendarTitleParts,
  getAppleShortWeekday,
  getGanZhiYear,
  getLunarDateInfo,
  getZodiacForLunarYear,
  type CalendarCell,
} from '../../../engine/calendar';
import { getIntlLocale, isZhLang, type LocaleMessages, type SupportedLang } from '../../../i18n';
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
  lang: SupportedLang;
  yearSuffix: string;
}): CalendarHeadingDisplay {
  const { viewMode, viewYear, viewMonth, anchorDate, weekCells, lang, yearSuffix } = params;

  if (viewMode === 'year') {
    return {
      boldText: `${viewYear}${isZhLang(lang) ? yearSuffix : ''}`,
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
  if (isZhLang(lang)) {
    return {
      boldText: `${viewYear}年${viewMonth + 1}月`,
      lightText: '',
    };
  }
  return formatCalendarTitleParts(viewYear, viewMonth, lang);
}

export function getDayViewWeekdayText(
  anchorDate: Date,
  lang: SupportedLang
): string {
  return (
    anchorDate.toLocaleDateString(getIntlLocale(lang), { weekday: 'long' }) ||
    getAppleShortWeekday(anchorDate, lang)
  );
}

export function getDayViewLunarSubtitle(
  anchorDate: Date,
  showHolidays: boolean,
  lang: SupportedLang
): string {
  if (!showHolidays || !isZhLang(lang)) {
    return '';
  }
  const info = getLunarDateInfo(anchorDate);
  return `${getGanZhiYear(anchorDate.getFullYear())}${info.monthLabel}${info.dayLabel}`;
}

export function getYearLegendText(viewYear: number): string {
  return `${getGanZhiYear(viewYear)}${getZodiacForLunarYear(viewYear)}年`;
}

export function getMiniMonthHeading(
  miniYear: number,
  miniMonth: number,
  lang: SupportedLang
): string {
  return isZhLang(lang)
    ? `${miniYear}年${miniMonth + 1}月`
    : new Date(miniYear, miniMonth, 1).toLocaleDateString(getIntlLocale(lang), {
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
