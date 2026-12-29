import type React from 'react';
import { useCallback } from 'react';
import type {
  CalendarEvent,
  CalendarGroup,
  CalendarNotification,
} from '../../../types';
import {
  addDaysToDate,
  parseCalendarDateKey,
  parseICSContent,
  parseICSInvitations,
  serializeEventsToICS,
  toDateKey,
} from '../../../engine/calendar';
import type { LocaleMessages } from '../../../i18n';
import type {
  CalendarContextMenuState,
  CalendarViewMode,
  ProjectedReminder,
} from './calendarModalUtils';

interface UseCalendarActionsParams {
  viewMode: CalendarViewMode;
  miniYear: number;
  miniMonth: number;
  nowTick: Date;
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  defaultWritableCalendarId: string;
  renamingCalId: string | null;
  renamingCalValue: string;
  t: LocaleMessages;
  noticeTimerRef: React.RefObject<number | null>;
  wheelCooldownRef: React.RefObject<number>;
  setNowTick: React.Dispatch<React.SetStateAction<Date>>;
  setAnchorDate: React.Dispatch<React.SetStateAction<Date>>;
  setSelectedDate: React.Dispatch<React.SetStateAction<Date>>;
  setMiniYear: React.Dispatch<React.SetStateAction<number>>;
  setMiniMonth: React.Dispatch<React.SetStateAction<number>>;
  setViewMode: React.Dispatch<React.SetStateAction<CalendarViewMode>>;
  setSelectedEventId: React.Dispatch<React.SetStateAction<string | null>>;
  setRenamingCalId: React.Dispatch<React.SetStateAction<string | null>>;
  setRenamingCalValue: React.Dispatch<React.SetStateAction<string>>;
  setContextMenu: React.Dispatch<React.SetStateAction<CalendarContextMenuState | null>>;
  setIcsNotice: React.Dispatch<React.SetStateAction<string>>;
  addCalendar: (name: string) => string;
  updateCalendar: (
    id: string,
    patch: Partial<
      Pick<
        CalendarGroup,
        | 'name'
        | 'color'
        | 'visible'
        | 'groupName'
        | 'customColorHex'
        | 'description'
        | 'ignoreAlerts'
        | 'isSubscription'
        | 'subscriptionUrl'
        | 'lastSyncedAt'
        | 'updatedAt'
      >
    >
  ) => void;
  importCalendarEvents: (
    inputs: Omit<CalendarEvent, 'id' | 'createdAt'>[]
  ) => number;
  onAddNotifications?: (
    items: Omit<CalendarNotification, 'id' | 'createdAt' | 'status'>[]
  ) => void;
}

export function useCalendarActions({
  viewMode,
  miniYear,
  miniMonth,
  nowTick,
  calendars,
  calendarEvents,
  defaultWritableCalendarId,
  renamingCalId,
  renamingCalValue,
  t,
  noticeTimerRef,
  wheelCooldownRef,
  setNowTick,
  setAnchorDate,
  setSelectedDate,
  setMiniYear,
  setMiniMonth,
  setViewMode,
  setSelectedEventId,
  setRenamingCalId,
  setRenamingCalValue,
  setContextMenu,
  setIcsNotice,
  addCalendar,
  updateCalendar,
  importCalendarEvents,
  onAddNotifications,
}: UseCalendarActionsParams) {
  const shiftMain = useCallback(
    (delta: number) => {
      setAnchorDate((prev) => {
        let next: Date;
        if (viewMode === 'year') {
          next = new Date(prev.getFullYear() + delta, prev.getMonth(), 1);
        } else if (viewMode === 'month') {
          next = new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
        } else if (viewMode === 'week') {
          next = addDaysToDate(prev, delta * 7);
        } else {
          next = addDaysToDate(prev, delta);
        }
        setMiniYear(next.getFullYear());
        setMiniMonth(next.getMonth());
        if (viewMode === 'day') {
          setSelectedDate(next);
        }
        return next;
      });
    },
    [setAnchorDate, setMiniMonth, setMiniYear, setSelectedDate, viewMode]
  );

  const handleJumpToday = useCallback(() => {
    const now = new Date();
    setNowTick(now);
    setAnchorDate(now);
    setSelectedDate(now);
    setMiniYear(now.getFullYear());
    setMiniMonth(now.getMonth());
  }, [setAnchorDate, setMiniMonth, setMiniYear, setNowTick, setSelectedDate]);

  const showNotice = (msg: string) => {
    setIcsNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => setIcsNotice(''), 2600);
  };

  const handleImportICSFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseICSContent(raw, defaultWritableCalendarId);
      if (parsed.length === 0) {
        showNotice(t.calendarImportEmpty);
        return;
      }
      const count = importCalendarEvents(parsed);
      const invitations = parseICSInvitations(raw);
      if (invitations.length > 0 && onAddNotifications) {
        onAddNotifications(invitations);
      }
      showNotice(`${count}${t.calendarImportedCountSuffix}`);
      const firstDate = parseCalendarDateKey(parsed[0].startDate);
      if (firstDate) {
        setAnchorDate(firstDate);
        setSelectedDate(firstDate);
        setMiniYear(firstDate.getFullYear());
        setMiniMonth(firstDate.getMonth());
      }
    };
    reader.readAsText(file);
  };

  const handleExportICS = () => {
    const content = serializeEventsToICS(calendarEvents, calendars);
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tabos-calendar-${toDateKey(nowTick)}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCreateNewCalendar = () => {
    const id = addCalendar(t.calendarNewCalendar);
    if (id) {
      setRenamingCalId(id);
      setRenamingCalValue(t.calendarNewCalendar);
    }
  };

  const commitCalendarRename = () => {
    if (renamingCalId && renamingCalValue.trim()) {
      updateCalendar(renamingCalId, { name: renamingCalValue.trim() });
    }
    setRenamingCalId(null);
  };

  const selectDateAndSync = (date: Date, targetView?: CalendarViewMode) => {
    setSelectedDate(date);
    setAnchorDate(date);
    setMiniYear(date.getFullYear());
    setMiniMonth(date.getMonth());
    if (targetView) {
      setViewMode(targetView);
    }
  };

  const shiftMini = (delta: number) => {
    const next = new Date(miniYear, miniMonth + delta, 1);
    setMiniYear(next.getFullYear());
    setMiniMonth(next.getMonth());
  };

  const handleMonthWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 18) return;
    const now = performance.now();
    if (now - wheelCooldownRef.current < 240) return;
    wheelCooldownRef.current = now;
    shiftMain(e.deltaY > 0 ? 1 : -1);
  };

  const openHeaderContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      kind: 'week-header',
      x: e.clientX,
      y: e.clientY,
    });
  };

  const openDateCellContextMenu = (
    e: React.MouseEvent,
    date: Date,
    allDay: boolean,
    startMinutes: number,
    anchorRect: { left: number; top: number; right: number; bottom: number }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedDate(date);
    setSelectedEventId(null);
    setContextMenu({
      kind: 'date-cell',
      date,
      allDay,
      startMinutes,
      anchorRect,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const openEventContextMenu = (e: React.MouseEvent, ev: CalendarEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setSelectedEventId(ev.id);
    setContextMenu({
      kind: 'event-item',
      event: ev,
      anchorRect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      },
      x: e.clientX,
      y: e.clientY,
    });
  };

  const openReminderContextMenu = (e: React.MouseEvent, rem: ProjectedReminder) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setContextMenu({
      kind: 'reminder-item',
      reminder: rem,
      anchorRect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      },
      x: e.clientX,
      y: e.clientY,
    });
  };

  return {
    shiftMain,
    handleJumpToday,
    handleImportICSFile,
    handleExportICS,
    handleCreateNewCalendar,
    commitCalendarRename,
    selectDateAndSync,
    shiftMini,
    handleMonthWheel,
    openHeaderContextMenu,
    openDateCellContextMenu,
    openEventContextMenu,
    openReminderContextMenu,
    showNotice,
  };
}
