import { getIntlLocale, isZhLang, type SupportedLang } from '../../../i18n/types';
import { useCallback, useMemo } from 'react';
import type {
  CalendarEvent,
  CalendarGroup,
  CalendarNotification,
  CalendarPrefs,
  CalendarWidgetData,
  TodoItem,
} from '../../../types';
import {
  DEFAULT_CALENDAR_ID,
  addDaysToDate,
  buildMonthGrid,
  buildWeekCells,
  resolveCalendarColorHex,
  getLunarDateInfo,
  getOccurrencesForDate,
  getWeekdayHeaders,
  layoutWeekAllDaySpans,
  parseTimeMinutes,
  toDateKey,
  type CalendarCell,
  type CalendarEventOccurrence,
} from '../../../engine/calendar';
import {
  collectRegionalHolidaySpans,
  resolveHolidayRegion,
} from '../../../engine/holidays';
import type { LocaleMessages } from '../../../i18n';
import {
  ZH_MONTH_NAMES,
  type CalendarViewMode,
  type ProjectedReminder,
} from './calendarModalUtils';
import type { CalendarSearchResultItem } from './CalendarToolbar';
import type { CalendarYearMonthItem } from './CalendarYearView';

export interface CalendarAgendaItem {
  key: string;
  eventId: string;
  dateKey: string;
  title: string;
  allDay: boolean;
  timeText: string;
  colorHex: string;
  isToday: boolean;
  isTomorrow: boolean;
}

const AGENDA_WINDOW_DAYS = 14;

function formatAgendaMinutes(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface UseCalendarDerivedDataParams {
  data: CalendarWidgetData | null;
  viewMode: CalendarViewMode;
  anchorDate: Date;
  selectedDate: Date;
  nowTick: Date;
  miniYear: number;
  miniMonth: number;
  searchQuery: string;
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  calendarPrefs: CalendarPrefs;
  todos: TodoItem[];
  todosHistory: TodoItem[];
  lang: SupportedLang;
  systemDark: boolean;
  t: LocaleMessages;
}

export function useCalendarDerivedData({
  data,
  viewMode,
  anchorDate,
  selectedDate,
  nowTick,
  miniYear,
  miniMonth,
  searchQuery,
  calendars,
  calendarEvents,
  calendarPrefs,
  todos,
  todosHistory,
  lang,
  systemDark,
  t,
}: UseCalendarDerivedDataParams) {
  const defaultWritableCalendarId = useMemo(() => {
    const visibleWritable = calendars.find((c) => c.visible && !c.isSubscription);
    const anyWritable = calendars.find((c) => !c.isSubscription);
    return visibleWritable?.id ?? anyWritable?.id ?? calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
  }, [calendars]);

  const weekStartsOn: 0 | 1 = data?.weekStartsOn ?? 1;
  const viewYear = anchorDate.getFullYear();
  const viewMonth = anchorDate.getMonth();

  const monthCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, nowTick, weekStartsOn),
    [viewYear, viewMonth, nowTick, weekStartsOn]
  );

  const monthWeeks = useMemo(
    () => Array.from({ length: 6 }, (_, r) => monthCells.slice(r * 7, r * 7 + 7)),
    [monthCells]
  );

  const resolvedHolidayRegion = useMemo(
    () => resolveHolidayRegion(calendarPrefs.holidayRegion, lang),
    [calendarPrefs.holidayRegion, lang]
  );

  const monthHolidaySpans = useMemo(
    () =>
      calendarPrefs.showHolidays
        ? collectRegionalHolidaySpans(
            monthCells,
            resolvedHolidayRegion,
            lang,
            calendarPrefs.cachedCnHolidays
          )
        : [],
    [calendarPrefs.cachedCnHolidays, calendarPrefs.showHolidays, lang, monthCells, resolvedHolidayRegion]
  );

  const monthWeekAllDayLayouts = useMemo(
    () =>
      monthWeeks.map((wCells) =>
        layoutWeekAllDaySpans(wCells, monthHolidaySpans, calendarEvents, calendars)
      ),
    [calendarEvents, calendars, monthHolidaySpans, monthWeeks]
  );

  const weekCells = useMemo(
    () => buildWeekCells(anchorDate, nowTick, weekStartsOn),
    [anchorDate, nowTick, weekStartsOn]
  );

  const dayCells = useMemo(() => {
    const weekday = anchorDate.getDay();
    const cell: CalendarCell = {
      date: anchorDate,
      dateKey: toDateKey(anchorDate),
      year: anchorDate.getFullYear(),
      month: anchorDate.getMonth(),
      day: anchorDate.getDate(),
      isCurrentMonth: true,
      isToday: toDateKey(anchorDate) === toDateKey(nowTick),
      isWeekend: weekday === 0 || weekday === 6,
      lunar: getLunarDateInfo(anchorDate),
    };
    return [cell];
  }, [anchorDate, nowTick]);

  const activeTimeColumns = viewMode === 'day' ? dayCells : weekCells;

  const timeViewAllDayLayout = useMemo(() => {
    const hols = calendarPrefs.showHolidays
      ? collectRegionalHolidaySpans(
          activeTimeColumns,
          resolvedHolidayRegion,
          lang,
          calendarPrefs.cachedCnHolidays
        )
      : [];
    return layoutWeekAllDaySpans(activeTimeColumns, hols, calendarEvents, calendars);
  }, [
    activeTimeColumns,
    calendarEvents,
    calendarPrefs.cachedCnHolidays,
    calendarPrefs.showHolidays,
    calendars,
    lang,
    resolvedHolidayRegion,
  ]);

  const miniCells = useMemo(
    () => buildMonthGrid(miniYear, miniMonth, nowTick, weekStartsOn),
    [miniYear, miniMonth, nowTick, weekStartsOn]
  );

  const inspectorMiniCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, nowTick, weekStartsOn),
    [viewYear, viewMonth, nowTick, weekStartsOn]
  );

  const weekHeadersFull = useMemo(
    () => getWeekdayHeaders(lang, weekStartsOn, false),
    [lang, weekStartsOn]
  );

  const weekHeadersCompact = useMemo(
    () => getWeekdayHeaders(lang, weekStartsOn, true),
    [lang, weekStartsOn]
  );

  const remindersByDate = useMemo(() => {
    const map = new Map<string, ProjectedReminder[]>();
    if (!calendarPrefs.showReminders) return map;

    const pushItem = (item: TodoItem, completed: boolean) => {
      if (!item.dueDate) return;
      const entry: ProjectedReminder = {
        item,
        completed,
        dateKey: item.dueDate,
        minutes: parseTimeMinutes(item.dueTime),
      };
      const arr = map.get(item.dueDate);
      if (arr) arr.push(entry);
      else map.set(item.dueDate, [entry]);
    };

    for (const item of todos) {
      pushItem(item, false);
    }
    if (calendarPrefs.showCompletedReminders !== false) {
      for (const item of todosHistory.slice(0, 60)) {
        pushItem(item, true);
      }
    }

    for (const arr of map.values()) {
      arr.sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.minutes ?? -1) - (b.minutes ?? -1);
      });
    }
    return map;
  }, [calendarPrefs.showCompletedReminders, calendarPrefs.showReminders, todos, todosHistory]);

  const getCellOccurrences = useCallback(
    (dateKey: string): CalendarEventOccurrence[] =>
      getOccurrencesForDate(dateKey, calendarEvents, calendars),
    [calendarEvents, calendars]
  );

  const dateHasActivity = useCallback(
    (dateKey: string): boolean => {
      if (getOccurrencesForDate(dateKey, calendarEvents, calendars).length > 0) return true;
      return (remindersByDate.get(dateKey)?.length ?? 0) > 0;
    },
    [calendarEvents, calendars, remindersByDate]
  );

  const inboxPendingItems = useMemo<CalendarNotification[]>(() => {
    const list = calendarPrefs.notifications ?? [];
    return list
      .filter((n) => n.status === 'pending')
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [calendarPrefs.notifications]);

  const inboxRepliedItems = useMemo<CalendarNotification[]>(() => {
    const list = calendarPrefs.notifications ?? [];
    return list
      .filter((n) => n.status !== 'pending')
      .slice()
      .sort((a, b) => (b.respondedAt ?? b.createdAt) - (a.respondedAt ?? a.createdAt));
  }, [calendarPrefs.notifications]);

  const { agendaUpcomingItems, agendaPastItems } = useMemo<{
    agendaUpcomingItems: CalendarAgendaItem[];
    agendaPastItems: CalendarAgendaItem[];
  }>(() => {
    const calMap = new Map<string, CalendarGroup>(calendars.map((c) => [c.id, c]));
    const todayKey = toDateKey(nowTick);
    const tomorrowKey = toDateKey(addDaysToDate(nowTick, 1));
    const nowMinutes = nowTick.getHours() * 60 + nowTick.getMinutes();

    const upcoming: Array<{ item: CalendarAgendaItem; sortMinutes: number }> = [];
    const past: Array<{ item: CalendarAgendaItem; sortMinutes: number }> = [];

    for (let offset = -AGENDA_WINDOW_DAYS; offset <= AGENDA_WINDOW_DAYS; offset += 1) {
      const targetDate = addDaysToDate(nowTick, offset);
      const dateKey = toDateKey(targetDate);
      const occs = getOccurrencesForDate(dateKey, calendarEvents, calendars);

      for (const occ of occs) {
        const cal = calMap.get(occ.event.calendarId);
        const timeText = occ.allDay
          ? t.calendarAllDay
          : occ.endMinutes > occ.startMinutes
          ? `${formatAgendaMinutes(occ.startMinutes)}–${formatAgendaMinutes(occ.endMinutes)}`
          : formatAgendaMinutes(occ.startMinutes);

        const item: CalendarAgendaItem = {
          key: occ.occurrenceKey,
          eventId: occ.event.id,
          dateKey,
          title: occ.event.title,
          allDay: occ.allDay,
          timeText,
          colorHex: resolveCalendarColorHex(cal, systemDark),
          isToday: dateKey === todayKey,
          isTomorrow: dateKey === tomorrowKey,
        };

        const isPast = offset < 0 || (offset === 0 && !occ.allDay && occ.endMinutes <= nowMinutes);
        if (isPast) {
          past.push({ item, sortMinutes: occ.allDay ? -1 : occ.startMinutes });
        } else {
          upcoming.push({ item, sortMinutes: occ.allDay ? -1 : occ.startMinutes });
        }
      }
    }

    upcoming.sort((a, b) => {
      const d = a.item.dateKey.localeCompare(b.item.dateKey);
      if (d !== 0) return d;
      if (a.sortMinutes !== b.sortMinutes) return a.sortMinutes - b.sortMinutes;
      return a.item.title.localeCompare(b.item.title);
    });

    past.sort((a, b) => {
      const d = b.item.dateKey.localeCompare(a.item.dateKey);
      if (d !== 0) return d;
      if (a.sortMinutes !== b.sortMinutes) return b.sortMinutes - a.sortMinutes;
      return a.item.title.localeCompare(b.item.title);
    });

    return {
      agendaUpcomingItems: upcoming.map((x) => x.item),
      agendaPastItems: past.map((x) => x.item),
    };
  }, [calendarEvents, calendars, nowTick, systemDark, t.calendarAllDay]);

  const yearMonths = useMemo<CalendarYearMonthItem[]>(() => {
    return Array.from({ length: 12 }, (_, mIdx) => {
      const cells = buildMonthGrid(viewYear, mIdx, nowTick, weekStartsOn);
      const weeks = Array.from({ length: 6 }, (_, rIdx) => cells.slice(rIdx * 7, rIdx * 7 + 7));
      const label = new Date(viewYear, mIdx, 1).toLocaleDateString(getIntlLocale(lang), {
        month: 'long',
      });
      const isRealCurrentMonth =
        nowTick.getFullYear() === viewYear && nowTick.getMonth() === mIdx;
      return { monthIndex: mIdx, label, weeks, isRealCurrentMonth };
    });
  }, [viewYear, nowTick, weekStartsOn, lang]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: CalendarSearchResultItem[] = [];

    for (const ev of calendarEvents) {
      if (
        ev.title.toLowerCase().includes(q) ||
        (ev.notes && ev.notes.toLowerCase().includes(q))
      ) {
        const cal = calendars.find((c) => c.id === ev.calendarId);
        results.push({
          key: `ev-${ev.id}`,
          kind: 'event',
          title: ev.title,
          dateKey: ev.startDate,
          timeText: ev.allDay ? t.calendarAllDay : ev.startTime ?? '',
          colorHex: resolveCalendarColorHex(cal, systemDark),
          event: ev,
        });
      }
    }

    if (calendarPrefs.showReminders) {
      for (const td of todos) {
        if (td.dueDate && td.title.toLowerCase().includes(q)) {
          results.push({
            key: `td-${td.id}`,
            kind: 'reminder',
            title: td.title,
            dateKey: td.dueDate,
            timeText: td.dueTime ?? t.calendarLayerReminders,
            colorHex: systemDark ? '#0a84ff' : '#007aff',
          });
        }
      }
    }

    const anchorKey = toDateKey(selectedDate);
    results.sort((a, b) => {
      const aFuture = a.dateKey >= anchorKey;
      const bFuture = b.dateKey >= anchorKey;
      if (aFuture !== bFuture) return aFuture ? -1 : 1;
      return aFuture
        ? a.dateKey.localeCompare(b.dateKey)
        : b.dateKey.localeCompare(a.dateKey);
    });

    return results.slice(0, 12);
  }, [
    calendarEvents,
    calendarPrefs.showReminders,
    calendars,
    searchQuery,
    selectedDate,
    systemDark,
    t.calendarAllDay,
    t.calendarLayerReminders,
    todos,
  ]);

  const selectedKey = toDateKey(selectedDate);

  return {
    defaultWritableCalendarId,
    resolvedHolidayRegion,
    weekStartsOn,
    viewYear,
    viewMonth,
    monthWeeks,
    monthWeekAllDayLayouts,
    weekCells,
    activeTimeColumns,
    timeViewAllDayLayout,
    miniCells,
    inspectorMiniCells,
    weekHeadersFull,
    weekHeadersCompact,
    remindersByDate,
    getCellOccurrences,
    dateHasActivity,
    inboxPendingItems,
    inboxRepliedItems,
    agendaUpcomingItems,
    agendaPastItems,
    yearMonths,
    searchResults,
    selectedKey,
  };
}
