import { useCallback, useMemo } from 'react';
import type {
  CalendarEvent,
  CalendarGroup,
  CalendarPrefs,
  CalendarWidgetData,
  TodoItem,
} from '../../../types';
import {
  DEFAULT_CALENDAR_ID,
  addDaysToDate,
  buildMonthGrid,
  buildWeekCells,
  collectHolidaySpansForCells,
  getCalendarColorHex,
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
import type { LocaleMessages } from '../../../i18n';
import {
  ZH_MONTH_NAMES,
  type CalendarViewMode,
  type ProjectedReminder,
} from './calendarModalUtils';
import type { CalendarInboxUpcomingItem } from './CalendarInboxPopover';
import type { CalendarSearchResultItem } from './CalendarToolbar';
import type { CalendarYearMonthItem } from './CalendarYearView';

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
  lang: 'zh-CN' | 'en';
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

  const monthHolidaySpans = useMemo(
    () =>
      calendarPrefs.showHolidays && lang === 'zh-CN'
        ? collectHolidaySpansForCells(monthCells)
        : [],
    [calendarPrefs.showHolidays, lang, monthCells]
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
    const hols =
      calendarPrefs.showHolidays && lang === 'zh-CN'
        ? collectHolidaySpansForCells(activeTimeColumns)
        : [];
    return layoutWeekAllDaySpans(activeTimeColumns, hols, calendarEvents, calendars);
  }, [activeTimeColumns, calendarEvents, calendarPrefs.showHolidays, calendars, lang]);

  const miniCells = useMemo(
    () => buildMonthGrid(miniYear, miniMonth, nowTick, weekStartsOn),
    [miniYear, miniMonth, nowTick, weekStartsOn]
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

  const inboxUpcomingItems = useMemo(() => {
    const out: CalendarInboxUpcomingItem[] = [];

    for (let offset = 0; offset < 14 && out.length < 10; offset += 1) {
      const d = addDaysToDate(nowTick, offset);
      const dk = toDateKey(d);
      const occs = getOccurrencesForDate(dk, calendarEvents, calendars);
      for (const occ of occs) {
        out.push({
          key: `inb-${occ.occurrenceKey}`,
          title: occ.event.title,
          dateKey: dk,
          subText: occ.allDay ? t.calendarAllDay : occ.event.startTime ?? '',
          colorHex: getCalendarColorHex(occ.color, systemDark),
          event: occ.event,
        });
      }
      if (calendarPrefs.showReminders) {
        for (const td of todos) {
          if (td.dueDate === dk) {
            out.push({
              key: `inb-td-${td.id}`,
              title: td.title,
              dateKey: dk,
              subText: td.dueTime ?? t.calendarLayerReminders,
              colorHex: systemDark ? '#0a84ff' : '#007aff',
            });
          }
        }
      }
    }
    return out.slice(0, 10);
  }, [
    calendarEvents,
    calendarPrefs.showReminders,
    calendars,
    nowTick,
    systemDark,
    t.calendarAllDay,
    t.calendarLayerReminders,
    todos,
  ]);

  const yearMonths = useMemo<CalendarYearMonthItem[]>(() => {
    return Array.from({ length: 12 }, (_, mIdx) => {
      const cells = buildMonthGrid(viewYear, mIdx, nowTick, weekStartsOn);
      const weeks = Array.from({ length: 6 }, (_, rIdx) => cells.slice(rIdx * 7, rIdx * 7 + 7));
      const label =
        lang === 'zh-CN'
          ? ZH_MONTH_NAMES[mIdx]
          : new Date(viewYear, mIdx, 1).toLocaleDateString('en-US', { month: 'long' });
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
    weekStartsOn,
    viewYear,
    viewMonth,
    monthWeeks,
    monthWeekAllDayLayouts,
    weekCells,
    activeTimeColumns,
    timeViewAllDayLayout,
    miniCells,
    weekHeadersFull,
    weekHeadersCompact,
    remindersByDate,
    getCellOccurrences,
    dateHasActivity,
    inboxUpcomingItems,
    yearMonths,
    searchResults,
    selectedKey,
  };
}
