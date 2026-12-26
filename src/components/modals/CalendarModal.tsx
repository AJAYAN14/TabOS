import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  CalendarWidgetData,
  TodoItem,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  addDaysToDate,
  buildMonthGrid,
  buildWeekCells,
  collectHolidaySpansForCells,
  DEFAULT_CALENDAR_ID,
  formatCalendarTitleParts,
  formatMinutesToHHMM,
  getAppleShortWeekday,
  getCalendarColorHex,
  getGanZhiYear,
  getLunarDateInfo,
  getOccurrencesForDate,
  getWeekdayHeaders,
  getZodiacForLunarYear,
  layoutTimedOccurrences,
  layoutWeekAllDaySpans,
  parseCalendarDateKey,
  parseICSContent,
  parseTimeMinutes,
  serializeEventsToICS,
  toDateKey,
  type CalendarCell,
  type CalendarEventOccurrence,
  type WeekAllDaySpanSegment,
} from '../../engine/calendar';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSquircle } from '../../hooks/useSquircle';
import { MacTrafficLights } from '../ui/Modal';
import { isInsideMacPickerLayer } from '../ui/MacPickers';
import { MAC_RED, MAC_RED_DARK, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  HOURS_24,
  HOUR_ROW_PX,
  MONTH_ALLDAY_LANE_H,
  MONTH_ALLDAY_MAX_LANES,
  PurpleStarIcon,
  ZH_MONTH_NAMES,
  computeAnchoredPosition,
  diffCalendarDateKeys,
  formatEnDayLabel,
  getWindowSquircleRadius,
  hexWithAlpha,
  type CalendarContextMenuState,
  type CalendarViewMode,
  type ClipboardEventPayload,
  type EventDraftState,
  type ProjectedReminder,
  type ReminderDraftState,
} from './calendar/calendarModalUtils';
import { CalendarEventPopover } from './calendar/CalendarEventPopover';
import { CalendarReminderPopover } from './calendar/CalendarReminderPopover';
import { CalendarContextMenu } from './calendar/CalendarContextMenu';
import { CalendarSidebar } from './calendar/CalendarSidebar';
import { CalendarYearView } from './calendar/CalendarYearView';

interface CalendarModalProps {
  open: boolean;
  data: CalendarWidgetData | null;
  onUpdate: (patch: Partial<CalendarWidgetData>) => void;
  onClose: () => void;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const calendarPrefs = useAppStore((s) => s.calendarPrefs);
  const addCalendar = useAppStore((s) => s.addCalendar);
  const updateCalendar = useAppStore((s) => s.updateCalendar);
  const removeCalendar = useAppStore((s) => s.removeCalendar);
  const addCalendarEvent = useAppStore((s) => s.addCalendarEvent);
  const updateCalendarEvent = useAppStore((s) => s.updateCalendarEvent);
  const removeCalendarEvent = useAppStore((s) => s.removeCalendarEvent);
  const importCalendarEvents = useAppStore((s) => s.importCalendarEvents);
  const updateCalendarPrefs = useAppStore((s) => s.updateCalendarPrefs);

  const todos = useAppStore((s) => s.todos);
  const todosHistory = useAppStore((s) => s.todosHistory);
  const todoLists = useAppStore((s) => s.todoLists);
  const addTodo = useAppStore((s) => s.addTodo);
  const completeTodo = useAppStore((s) => s.completeTodo);
  const uncompleteTodo = useAppStore((s) => s.uncompleteTodo);

  const systemDark = useSystemDark();

  const [nowTick, setNowTick] = useState(() => new Date());
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [miniYear, setMiniYear] = useState(() => new Date().getFullYear());
  const [miniMonth, setMiniMonth] = useState(() => new Date().getMonth());
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const [renamingCalId, setRenamingCalId] = useState<string | null>(null);
  const [renamingCalValue, setRenamingCalValue] = useState('');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [eventDraft, setEventDraft] = useState<EventDraftState | null>(null);
  const [reminderDraft, setReminderDraft] = useState<ReminderDraftState | null>(null);
  const [copiedEvent, setCopiedEvent] = useState<ClipboardEventPayload | null>(null);
  const [contextMenu, setContextMenu] = useState<CalendarContextMenuState | null>(null);
  const [icsNotice, setIcsNotice] = useState('');

  const plusBtnRef = useRef<HTMLButtonElement | null>(null);
  const inboxWrapRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const draftTitleRef = useRef<HTMLInputElement | null>(null);
  const reminderPopoverRef = useRef<HTMLDivElement | null>(null);
  const reminderTitleRef = useRef<HTMLInputElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const timeGridScrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelCooldownRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.27,
    dampingRatio: 1.0,
    exitDurationMs: 185,
    animateBackdropOpacity: false,
  });

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getWindowSquircleRadius,
    enabled: open && !fullscreen,
  });

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    setNowTick(now);
    setAnchorDate(now);
    setSelectedDate(now);
    setMiniYear(now.getFullYear());
    setMiniMonth(now.getMonth());
    setSelectedEventId(null);
    setViewMode('month');
    setFullscreen(false);
    setSidebarOpen(true);
    setInboxOpen(false);
    setEventDraft(null);
    setReminderDraft(null);
    setContextMenu(null);
    setSearchOpen(false);
    setSearchQuery('');
    setRenamingCalId(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setNowTick(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    registerModal();
    return () => {
      unregisterModal();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [open, registerModal, unregisterModal]);

  useLayoutEffect(() => {
    if (!open) return;
    if (viewMode === 'day' || viewMode === 'week') {
      const el = timeGridScrollRef.current;
      if (el) {
        el.scrollTop = Math.max(0, 8 * HOUR_ROW_PX - 24);
      }
    }
  }, [open, viewMode]);

  useEffect(() => {
    if (eventDraft) {
      requestAnimationFrame(() => {
        draftTitleRef.current?.focus();
        if (eventDraft.mode === 'create') {
          draftTitleRef.current?.select();
        }
      });
    }
  }, [eventDraft?.mode, eventDraft?.eventId]);

  useEffect(() => {
    if (reminderDraft) {
      requestAnimationFrame(() => {
        reminderTitleRef.current?.focus();
      });
    }
  }, [reminderDraft !== null]);

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }, [searchOpen]);

  const defaultWritableCalendarId = useMemo(() => {
    const visibleCal = calendars.find((c) => c.visible);
    return visibleCal?.id ?? calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
  }, [calendars]);

  const commitDraftIfNeeded = useCallback(
    (draft: EventDraftState | null) => {
      if (!draft) return;
      const trimmed = draft.title.trim();
      const safeEnd = draft.endDate >= draft.startDate ? draft.endDate : draft.startDate;
      if (draft.mode === 'create') {
        if (!trimmed) return;
        const newId = addCalendarEvent({
          calendarId: draft.calendarId,
          title: trimmed,
          startDate: draft.startDate,
          endDate: safeEnd,
          allDay: draft.allDay,
          startTime: draft.allDay ? undefined : draft.startTime,
          endTime: draft.allDay ? undefined : draft.endTime,
          repeat: draft.repeat,
          notes: draft.notes,
        });
        if (newId) setSelectedEventId(newId);
      } else if (draft.eventId) {
        if (!trimmed) {
          removeCalendarEvent(draft.eventId);
          setSelectedEventId(null);
        } else {
          updateCalendarEvent(draft.eventId, {
            calendarId: draft.calendarId,
            title: trimmed,
            startDate: draft.startDate,
            endDate: safeEnd,
            allDay: draft.allDay,
            startTime: draft.allDay ? undefined : draft.startTime,
            endTime: draft.allDay ? undefined : draft.endTime,
            repeat: draft.repeat,
            notes: draft.notes,
          });
        }
      }
    },
    [addCalendarEvent, removeCalendarEvent, updateCalendarEvent]
  );

  const draftRef = useRef<EventDraftState | null>(null);
  draftRef.current = eventDraft;

  const reminderDraftRef = useRef<ReminderDraftState | null>(null);
  reminderDraftRef.current = reminderDraft;

  const commitReminderDraftIfNeeded = useCallback(
    (draft: ReminderDraftState | null) => {
      if (!draft) return;
      const trimmed = draft.title.trim();
      if (!trimmed) return;
      addTodo(trimmed, draft.notes.trim(), {
        listId: draft.listId || todoLists[0]?.id,
        dueDate: draft.dueDate,
        dueTime: draft.hasTime ? draft.dueTime : undefined,
      });
      if (!calendarPrefs.showReminders) {
        updateCalendarPrefs({ showReminders: true });
      }
    },
    [addTodo, calendarPrefs.showReminders, todoLists, updateCalendarPrefs]
  );

  const closeAndCommitReminderDraft = useCallback(() => {
    if (reminderDraftRef.current) {
      commitReminderDraftIfNeeded(reminderDraftRef.current);
      setReminderDraft(null);
    }
  }, [commitReminderDraftIfNeeded]);

  const discardReminderDraft = useCallback(() => {
    setReminderDraft(null);
  }, []);

  const closeAndCommitDraft = useCallback(() => {
    if (draftRef.current) {
      commitDraftIfNeeded(draftRef.current);
      setEventDraft(null);
    }
    if (reminderDraftRef.current) {
      commitReminderDraftIfNeeded(reminderDraftRef.current);
      setReminderDraft(null);
    }
  }, [commitDraftIfNeeded, commitReminderDraftIfNeeded]);

  const discardDraft = useCallback(() => {
    setEventDraft(null);
  }, []);

  const copyEventToClipboard = useCallback((ev: CalendarEvent) => {
    const spanDays = diffCalendarDateKeys(ev.startDate, ev.endDate);
    const startMin = parseTimeMinutes(ev.startTime);
    const endMin = parseTimeMinutes(ev.endTime);
    const durationMinutes =
      startMin !== null && endMin !== null && endMin > startMin ? endMin - startMin : 60;
    setCopiedEvent({
      title: ev.title,
      calendarId: ev.calendarId,
      allDay: ev.allDay,
      spanDays,
      startTime: ev.startTime,
      endTime: ev.endTime,
      durationMinutes,
      repeat: ev.repeat,
      notes: ev.notes,
    });
  }, []);

  const cutEventToClipboard = useCallback(
    (ev: CalendarEvent) => {
      copyEventToClipboard(ev);
      removeCalendarEvent(ev.id);
      setSelectedEventId((curr) => (curr === ev.id ? null : curr));
    },
    [copyEventToClipboard, removeCalendarEvent]
  );

  const pasteEventAt = useCallback(
    (targetDate: Date, preferTimed: boolean, startMinutes: number) => {
      if (!copiedEvent) return;
      const targetCalendarId = calendars.some((c) => c.id === copiedEvent.calendarId)
        ? copiedEvent.calendarId
        : defaultWritableCalendarId;
      const startDate = toDateKey(targetDate);
      const endDate = toDateKey(addDaysToDate(targetDate, copiedEvent.spanDays));
      const allDay = copiedEvent.allDay;
      let startTime = copiedEvent.startTime;
      let endTime = copiedEvent.endTime;

      if (!allDay) {
        if (preferTimed) {
          const clampedStart = Math.max(0, Math.min(23 * 60 + 30, startMinutes));
          const clampedEnd = Math.min(
            23 * 60 + 59,
            clampedStart + Math.max(15, copiedEvent.durationMinutes)
          );
          startTime = formatMinutesToHHMM(clampedStart);
          endTime = formatMinutesToHHMM(clampedEnd);
        } else {
          startTime = startTime ?? '09:00';
          endTime = endTime ?? '10:00';
        }
      }

      const newId = addCalendarEvent({
        calendarId: targetCalendarId,
        title: copiedEvent.title,
        startDate,
        endDate,
        allDay,
        startTime: allDay ? undefined : startTime,
        endTime: allDay ? undefined : endTime,
        repeat: copiedEvent.repeat ?? 'none',
        notes: copiedEvent.notes ?? '',
      });
      setSelectedDate(targetDate);
      if (newId) setSelectedEventId(newId);
    },
    [addCalendarEvent, calendars, copiedEvent, defaultWritableCalendarId]
  );

  const openCreateReminderDraft = useCallback(
    (
      targetDate: Date,
      hasTime: boolean,
      startMinutes: number,
      anchorRect: { left: number; top: number; right: number; bottom: number } | null
    ) => {
      closeAndCommitDraft();
      const clampedStart = Math.max(0, Math.min(23 * 60 + 30, startMinutes));
      setSelectedDate(targetDate);
      setReminderDraft({
        title: '',
        notes: '',
        listId: todoLists[0]?.id ?? '',
        dueDate: toDateKey(targetDate),
        hasTime,
        dueTime: formatMinutesToHHMM(clampedStart),
        anchorRect,
      });
    },
    [closeAndCommitDraft, todoLists]
  );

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
    [viewMode]
  );

  const handleJumpToday = useCallback(() => {
    const now = new Date();
    setNowTick(now);
    setAnchorDate(now);
    setSelectedDate(now);
    setMiniYear(now.getFullYear());
    setMiniMonth(now.getMonth());
  }, []);

  const openCreateDraft = useCallback(
    (
      targetDate: Date,
      allDay: boolean,
      startMinutes: number,
      anchorElOrRect:
        | HTMLElement
        | { left: number; top: number; right: number; bottom: number }
        | null
    ) => {
      closeAndCommitDraft();
      const dateKey = toDateKey(targetDate);
      const rect =
        anchorElOrRect && 'getBoundingClientRect' in anchorElOrRect
          ? anchorElOrRect.getBoundingClientRect()
          : anchorElOrRect;
      const clampedStart = Math.max(0, Math.min(23 * 60, startMinutes));
      const clampedEnd = Math.min(23 * 60 + 59, clampedStart + 60);
      setSelectedDate(targetDate);
      setEventDraft({
        mode: 'create',
        title: '',
        calendarId: defaultWritableCalendarId,
        allDay,
        startDate: dateKey,
        endDate: dateKey,
        startTime: formatMinutesToHHMM(clampedStart),
        endTime: formatMinutesToHHMM(clampedEnd),
        repeat: 'none',
        notes: '',
        anchorRect: rect
          ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
          : null,
      });
    },
    [closeAndCommitDraft, defaultWritableCalendarId]
  );

  const openEditDraft = useCallback(
    (ev: CalendarEvent, anchorEl: HTMLElement | null) => {
      closeAndCommitDraft();
      const rect = anchorEl ? anchorEl.getBoundingClientRect() : null;
      setSelectedEventId(ev.id);
      setEventDraft({
        mode: 'edit',
        eventId: ev.id,
        title: ev.title,
        calendarId: ev.calendarId,
        allDay: ev.allDay,
        startDate: ev.startDate,
        endDate: ev.endDate,
        startTime: ev.startTime ?? '09:00',
        endTime: ev.endTime ?? '10:00',
        repeat: ev.repeat ?? 'none',
        notes: ev.notes ?? '',
        anchorRect: rect
          ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
          : null,
      });
    },
    [closeAndCommitDraft]
  );

  const shiftMainRef = useRef(shiftMain);
  shiftMainRef.current = shiftMain;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (eventDraft) {
          discardDraft();
          return;
        }
        if (reminderDraft) {
          discardReminderDraft();
          return;
        }
        if (inboxOpen) {
          setInboxOpen(false);
          return;
        }
        if (renamingCalId) {
          setRenamingCalId(null);
          return;
        }
        if (searchOpen) {
          setSearchQuery('');
          setSearchOpen(false);
          return;
        }
        requestClose();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey) {
        if (e.key === '1') {
          e.preventDefault();
          setViewMode('day');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          setViewMode('week');
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          setViewMode('month');
          return;
        }
        if (e.key === '4') {
          e.preventDefault();
          setViewMode('year');
          return;
        }
        if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          handleJumpToday();
          return;
        }
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          openCreateDraft(
            selectedDate,
            viewMode === 'month' || viewMode === 'year',
            9 * 60,
            plusBtnRef.current
          );
          return;
        }
        if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          setSearchOpen(true);
          return;
        }
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && !eventDraft && !reminderDraft) {
        const lower = e.key.toLowerCase();
        if (lower === 'c' && selectedEventId) {
          const found = calendarEvents.find((ev) => ev.id === selectedEventId);
          if (found) {
            e.preventDefault();
            copyEventToClipboard(found);
            return;
          }
        }
        if (lower === 'x' && selectedEventId) {
          const found = calendarEvents.find((ev) => ev.id === selectedEventId);
          if (found) {
            e.preventDefault();
            cutEventToClipboard(found);
            return;
          }
        }
        if (lower === 'v' && copiedEvent) {
          e.preventDefault();
          pasteEventAt(selectedDate, false, 9 * 60);
          return;
        }
      }

      if (e.key === 'ArrowLeft') {
        shiftMainRef.current(-1);
      } else if (e.key === 'ArrowRight') {
        shiftMainRef.current(1);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedEventId &&
        !eventDraft &&
        !reminderDraft
      ) {
        e.preventDefault();
        removeCalendarEvent(selectedEventId);
        setSelectedEventId(null);
      } else if (e.key === 'Enter' && selectedEventId && !eventDraft && !reminderDraft) {
        const found = calendarEvents.find((ev) => ev.id === selectedEventId);
        if (found) {
          e.preventDefault();
          openEditDraft(found, plusBtnRef.current);
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    calendarEvents,
    contextMenu,
    copiedEvent,
    copyEventToClipboard,
    cutEventToClipboard,
    discardDraft,
    discardReminderDraft,
    eventDraft,
    handleJumpToday,
    inboxOpen,
    open,
    openCreateDraft,
    openEditDraft,
    pasteEventAt,
    reminderDraft,
    removeCalendarEvent,
    renamingCalId,
    requestClose,
    searchOpen,
    selectedDate,
    selectedEventId,
    viewMode,
  ]);

  useEffect(() => {
    if (!contextMenu && !eventDraft && !reminderDraft && !searchOpen && !inboxOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (isInsideMacPickerLayer(e.target)) return;
      const target = e.target as Node | null;
      if (contextMenu && contextMenuRef.current && target && !contextMenuRef.current.contains(target)) {
        setContextMenu(null);
      }
      if (eventDraft && popoverRef.current && target && !popoverRef.current.contains(target)) {
        closeAndCommitDraft();
      }
      if (
        reminderDraft &&
        reminderPopoverRef.current &&
        target &&
        !reminderPopoverRef.current.contains(target)
      ) {
        closeAndCommitReminderDraft();
      }
      if (inboxOpen && inboxWrapRef.current && target && !inboxWrapRef.current.contains(target)) {
        setInboxOpen(false);
      }
      if (
        searchOpen &&
        !searchQuery.trim() &&
        searchBoxRef.current &&
        target &&
        !searchBoxRef.current.contains(target)
      ) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    return () => window.removeEventListener('mousedown', onPointerDown, true);
  }, [
    closeAndCommitDraft,
    closeAndCommitReminderDraft,
    contextMenu,
    eventDraft,
    inboxOpen,
    reminderDraft,
    searchOpen,
    searchQuery,
  ]);

  const weekStartsOn: 0 | 1 = data?.weekStartsOn ?? 1;
  const accentRed = systemDark ? MAC_RED_DARK : MAC_RED;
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
    for (const item of todosHistory.slice(0, 60)) {
      pushItem(item, true);
    }

    for (const arr of map.values()) {
      arr.sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.minutes ?? -1) - (b.minutes ?? -1);
      });
    }
    return map;
  }, [calendarPrefs.showReminders, todos, todosHistory]);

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
    const out: Array<{
      key: string;
      title: string;
      dateKey: string;
      subText: string;
      colorHex: string;
      event?: CalendarEvent;
    }> = [];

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

  const yearMonths = useMemo(() => {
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
    const results: Array<{
      key: string;
      kind: 'event' | 'reminder';
      title: string;
      dateKey: string;
      timeText: string;
      colorHex: string;
      event?: CalendarEvent;
    }> = [];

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
          colorHex: getCalendarColorHex(cal?.color ?? 'blue', systemDark),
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

  if (!open || !data) return null;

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

  const headingDisplay = (() => {
    if (viewMode === 'year') {
      return {
        boldText: `${viewYear}${lang === 'zh-CN' ? t.calendarYearSuffix : ''}`,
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
  })();

  const dayViewLunarSubtitle = useMemo(() => {
    const weekdayLabel = getAppleShortWeekday(anchorDate, lang);
    if (!calendarPrefs.showHolidays || lang !== 'zh-CN') {
      return weekdayLabel;
    }
    const info = getLunarDateInfo(anchorDate);
    const fest = info.lunarFestival ?? info.solarFestival ?? info.solarTerm;
    return [weekdayLabel, `${info.monthLabel}${info.dayLabel}`, fest]
      .filter(Boolean)
      .join(' · ');
  }, [anchorDate, calendarPrefs.showHolidays, lang]);

  const yearLegendText = `${getGanZhiYear(viewYear)}${getZodiacForLunarYear(viewYear)}年`;

  const miniMonthHeading =
    lang === 'zh-CN'
      ? `${miniYear}年${miniMonth + 1}月`
      : new Date(miniYear, miniMonth, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        });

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

  const shellClass = systemDark
    ? 'bg-[#1e1e20] text-[#f5f5f7] ring-1 ring-inset ring-white/[0.12]'
    : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08]';

  const floatingSidebarClass = systemDark
    ? 'bg-[#2a2a2d]/96 ring-1 ring-inset ring-white/[0.1] shadow-[0_6px_18px_rgba(0,0,0,0.34)]'
    : 'bg-[#ebebed] ring-1 ring-inset ring-black/[0.06] shadow-[0_2px_10px_rgba(0,0,0,0.055)]';

  const flatControlPillClass = systemDark
    ? 'bg-white/[0.09] hover:bg-white/[0.15] text-white/90'
    : 'bg-[#f0f0f2] hover:bg-[#e5e5ea] text-[#1d1d1f]';

  const flatGroupTrackClass = systemDark
    ? 'bg-white/[0.08] text-white/90'
    : 'bg-[#f0f0f2] text-[#1d1d1f]';

  const gridLineClass = systemDark ? 'border-white/[0.08]' : 'border-[#e6e6ea]';
  const sidebarMotionClass =
    'transition-all duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

  const nowMinutesOfDay = nowTick.getHours() * 60 + nowTick.getMinutes();

  const popoverPos = eventDraft
    ? computeAnchoredPosition(eventDraft.anchorRect, 304, eventDraft.allDay ? 336 : 382)
    : null;

  const reminderPopoverPos = reminderDraft
    ? computeAnchoredPosition(reminderDraft.anchorRect, 296, reminderDraft.hasTime ? 316 : 278)
    : null;

  const renderAllDaySpanBar = (seg: WeekAllDaySpanSegment, compact = false) => {
    const isHoliday = seg.source.kind === 'holiday';
    const ev = seg.source.event;
    const isSel = Boolean(ev && selectedEventId === ev.id);

    const leftRoundClass = seg.continuedFromPrev ? 'ml-0 rounded-l-none pl-2' : 'ml-1 rounded-l-full pl-1';
    const rightRoundClass = seg.continuesAfter ? 'mr-0 rounded-r-none pr-1.5' : 'mr-1 rounded-r-full pr-2';
    const heightClass = compact ? 'h-[17.5px] text-[10.5px]' : 'h-[19px] text-[11px]';

    if (isHoliday) {
      return (
        <div
          key={seg.key}
          style={{
            gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
            gridRow: seg.lane + 1,
            backgroundColor: systemDark ? 'rgba(191, 90, 242, 0.24)' : '#f3e6fc',
            color: systemDark ? '#efd4ff' : '#58198e',
          }}
          className={`pointer-events-auto flex items-center gap-1 truncate font-semibold leading-none select-none ${heightClass} ${leftRoundClass} ${rightRoundClass}`}
        >
          {!seg.continuedFromPrev && <PurpleStarIcon isDark={systemDark} />}
          <span className="truncate">{seg.source.title}</span>
        </div>
      );
    }

    const hex = getCalendarColorHex(seg.source.color ?? 'blue', systemDark);
    return (
      <div
        key={seg.key}
        onClick={(e) => {
          e.stopPropagation();
          if (ev) setSelectedEventId(ev.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (ev) openEditDraft(ev, e.currentTarget);
        }}
        onContextMenu={(e) => {
          if (ev) openEventContextMenu(e, ev);
        }}
        style={{
          gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
          gridRow: seg.lane + 1,
          backgroundColor: isSel ? hex : hexWithAlpha(hex, systemDark ? 0.28 : 0.16),
        }}
        className={`pointer-events-auto flex items-center gap-1.5 truncate font-semibold leading-none cursor-pointer transition-colors ${heightClass} ${leftRoundClass} ${rightRoundClass} ${
          isSel ? 'text-white' : systemDark ? 'text-white/94' : 'text-[#1d1d1f]'
        }`}
      >
        {!seg.continuedFromPrev && (
          <span
            aria-hidden="true"
            className="h-[7px] w-[7px] shrink-0 rounded-full"
            style={{ backgroundColor: isSel ? '#ffffff' : hex }}
          />
        )}
        <span className="truncate">{seg.source.title}</span>
      </div>
    );
  };

  const renderTimeAxisView = () => {
    const colCount = activeTimeColumns.length;
    const visibleTimeLanes = timeViewAllDayLayout.segments.filter((s) => s.lane < 4);
    const timeLaneCount = Math.min(4, timeViewAllDayLayout.laneCount);

    return (
      <div className="flex flex-1 min-h-0 flex-col select-none">
        {/* 星期与日期头 */}
        <div
          onContextMenu={openHeaderContextMenu}
          className={`grid shrink-0 border-t border-b ${gridLineClass}`}
          style={{ gridTemplateColumns: `56px repeat(${colCount}, minmax(0, 1fr))` }}
        >
          <div className={`border-r ${gridLineClass}`} />
          {activeTimeColumns.map((cell, idx) => {
            const isSelected = cell.dateKey === selectedKey;
            return (
              <div
                key={cell.dateKey}
                onClick={() => selectDateAndSync(cell.date)}
                onDoubleClick={() =>
                  selectDateAndSync(cell.date, viewMode === 'week' ? 'day' : 'week')
                }
                className={`flex items-center justify-center gap-1.5 py-2 px-1 cursor-pointer transition-colors ${
                  idx < colCount - 1 ? `border-r ${gridLineClass}` : ''
                } ${systemDark ? 'hover:bg-white/[0.03]' : 'hover:bg-black/[0.02]'}`}
              >
                <span
                  className={`text-[11.5px] font-medium ${
                    cell.isToday
                      ? 'font-semibold'
                      : systemDark
                      ? 'text-white/60'
                      : 'text-[#6e6e73]'
                  }`}
                  style={cell.isToday ? { color: accentRed } : undefined}
                >
                  {getAppleShortWeekday(cell.date, lang)}
                </span>
                <span
                  className={`inline-flex h-[24px] min-w-[24px] items-center justify-center rounded-full px-1 text-[13px] tabular-nums ${
                    cell.isToday
                      ? 'text-white font-semibold'
                      : isSelected
                      ? systemDark
                        ? 'bg-[#0a84ff]/28 text-[#64b5ff] font-semibold'
                        : 'bg-[#007aff]/14 text-[#007aff] font-semibold'
                      : systemDark
                      ? 'text-white/90 font-medium'
                      : 'text-[#1d1d1f] font-medium'
                  }`}
                  style={cell.isToday ? { backgroundColor: accentRed } : undefined}
                >
                  {cell.day}
                </span>
                {lang === 'zh-CN' && colCount <= 7 && (
                  <span
                    className={`hidden md:inline truncate max-w-[54px] text-[10.5px] ${
                      systemDark ? 'text-white/42' : 'text-[#8e8e93]'
                    }`}
                  >
                    {cell.lunar.lunarDay === 1 ? cell.lunar.monthLabel : cell.lunar.dayLabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* 跨列连续全天通栏区 */}
        <div
          className={`grid shrink-0 border-b ${gridLineClass}`}
          style={{ gridTemplateColumns: `56px minmax(0, 1fr)` }}
        >
          <div
            className={`flex items-center justify-end pr-2 py-1.5 text-[10.5px] border-r ${gridLineClass} ${
              systemDark ? 'text-white/45' : 'text-[#8e8e93]'
            }`}
          >
            {t.calendarAllDay}
          </div>

          <div className="relative min-h-[28px]">
            {/* 列分割底格与全天提醒事项 */}
            <div
              className="grid h-full"
              style={{
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                paddingTop: timeLaneCount > 0 ? `${timeLaneCount * 21 + 4}px` : undefined,
              }}
            >
              {activeTimeColumns.map((cell, idx) => {
                const allDayRems = (remindersByDate.get(cell.dateKey) ?? []).filter(
                  (r) => r.minutes === null
                );
                return (
                  <div
                    key={`allday-bg-${cell.dateKey}`}
                    onDoubleClick={(e) =>
                      openCreateDraft(cell.date, true, 9 * 60, e.currentTarget)
                    }
                    onContextMenu={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      openDateCellContextMenu(e, cell.date, true, 9 * 60, {
                        left: r.left,
                        top: r.top,
                        right: r.right,
                        bottom: r.bottom,
                      });
                    }}
                    className={`min-h-[26px] px-1 py-0.5 space-y-0.5 ${
                      idx < colCount - 1 ? `border-r ${gridLineClass}` : ''
                    }`}
                  >
                    {allDayRems.map((rem) => (
                      <div
                        key={`rem-ad-${rem.item.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className={`flex items-center gap-1 truncate rounded-[4px] px-1 py-[1px] text-[10.5px] ${
                          rem.completed ? 'opacity-50 line-through' : ''
                        } ${systemDark ? 'text-white/75' : 'text-[#3c3c43]'}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            rem.completed
                              ? uncompleteTodo(rem.item.id)
                              : completeTodo(rem.item.id)
                          }
                          className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                            rem.completed
                              ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                              : systemDark
                              ? 'border-white/45 hover:border-white/80'
                              : 'border-black/35 hover:border-black/70'
                          }`}
                        >
                          {rem.completed && <Check className="h-2 w-2 stroke-[3]" />}
                        </button>
                        <span className="truncate">{rem.item.title}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>

            {visibleTimeLanes.length > 0 && (
              <div
                style={{
                  gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                  gridAutoRows: '19px',
                }}
                className="pointer-events-none absolute inset-x-0 top-1 grid gap-y-[2px]"
              >
                {visibleTimeLanes.map((seg) => renderAllDaySpanBar(seg, false))}
              </div>
            )}
          </div>
        </div>

        {/* 24 小时滚动时间轴 */}
        <div ref={timeGridScrollRef} className="flex-1 min-h-0 overflow-y-auto">
          <div
            className="relative grid"
            style={{
              height: `${24 * HOUR_ROW_PX}px`,
              gridTemplateColumns: `56px repeat(${colCount}, minmax(0, 1fr))`,
            }}
          >
            <div className={`relative border-r ${gridLineClass}`}>
              {HOURS_24.map((hr) => (
                <div
                  key={hr}
                  style={{ top: `${hr * HOUR_ROW_PX}px`, height: `${HOUR_ROW_PX}px` }}
                  className="absolute inset-x-0"
                >
                  {hr > 0 && (
                    <span
                      className={`absolute -top-[8px] right-2 text-[10.5px] tabular-nums ${
                        systemDark ? 'text-white/42' : 'text-[#8e8e93]'
                      }`}
                    >
                      {`${String(hr).padStart(2, '0')}:00`}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {activeTimeColumns.map((cell, colIdx) => {
              const timedOccs = layoutTimedOccurrences(getCellOccurrences(cell.dateKey));
              const timedRems = (remindersByDate.get(cell.dateKey) ?? []).filter(
                (r): r is ProjectedReminder & { minutes: number } => r.minutes !== null
              );

              return (
                <div
                  key={`col-${cell.dateKey}`}
                  onClick={() => {
                    setSelectedDate(cell.date);
                    setSelectedEventId(null);
                  }}
                  onDoubleClick={(e) => {
                    const colRect = e.currentTarget.getBoundingClientRect();
                    const offsetY = Math.max(0, e.clientY - colRect.top);
                    const snappedMin =
                      Math.floor(((offsetY / HOUR_ROW_PX) * 60) / 30) * 30;
                    const anchorSlot = {
                      left: colRect.left + 8,
                      right: colRect.right - 8,
                      top: colRect.top + (snappedMin / 60) * HOUR_ROW_PX,
                      bottom: colRect.top + ((snappedMin + 60) / 60) * HOUR_ROW_PX,
                    };
                    openCreateDraft(cell.date, false, snappedMin, anchorSlot);
                  }}
                  onContextMenu={(e) => {
                    const colRect = e.currentTarget.getBoundingClientRect();
                    const offsetY = Math.max(0, e.clientY - colRect.top);
                    const snappedMin =
                      Math.floor(((offsetY / HOUR_ROW_PX) * 60) / 30) * 30;
                    const anchorSlot = {
                      left: colRect.left + 8,
                      right: colRect.right - 8,
                      top: colRect.top + (snappedMin / 60) * HOUR_ROW_PX,
                      bottom: colRect.top + ((snappedMin + 60) / 60) * HOUR_ROW_PX,
                    };
                    openDateCellContextMenu(e, cell.date, false, snappedMin, anchorSlot);
                  }}
                  className={`relative ${
                    colIdx < colCount - 1 ? `border-r ${gridLineClass}` : ''
                  }`}
                >
                  {HOURS_24.map((hr) => (
                    <div
                      key={hr}
                      style={{ top: `${hr * HOUR_ROW_PX}px` }}
                      className={`pointer-events-none absolute inset-x-0 border-t ${gridLineClass}`}
                    />
                  ))}

                  {timedOccs.map((occ) => {
                    const hex = getCalendarColorHex(occ.color, systemDark);
                    const isSel = selectedEventId === occ.event.id;
                    const topPx = (occ.startMinutes / 60) * HOUR_ROW_PX + 1;
                    const heightPx = Math.max(
                      20,
                      ((occ.endMinutes - occ.startMinutes) / 60) * HOUR_ROW_PX - 2
                    );
                    const colWidthPct = 100 / occ.totalColumns;
                    const leftPct = occ.column * colWidthPct;

                    return (
                      <div
                        key={occ.occurrenceKey}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEventId(occ.event.id);
                          setSelectedDate(cell.date);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          openEditDraft(occ.event, e.currentTarget);
                        }}
                        onContextMenu={(e) => {
                          setSelectedDate(cell.date);
                          openEventContextMenu(e, occ.event);
                        }}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${colWidthPct}% - 4px)`,
                          backgroundColor: isSel
                            ? hex
                            : hexWithAlpha(hex, systemDark ? 0.28 : 0.16),
                          borderLeft: `3px solid ${hex}`,
                        }}
                        className={`absolute z-10 overflow-hidden rounded-[5px] px-1.5 py-0.5 cursor-pointer transition-shadow ${
                          isSel
                            ? 'text-white shadow-sm'
                            : systemDark
                            ? 'text-white/95'
                            : 'text-[#1d1d1f]'
                        }`}
                      >
                        <div className="truncate text-[11.5px] font-semibold leading-tight">
                          {occ.event.title}
                        </div>
                        {heightPx >= 34 && (
                          <div
                            className={`truncate text-[10px] tabular-nums leading-tight ${
                              isSel
                                ? 'text-white/85'
                                : systemDark
                                ? 'text-white/62'
                                : 'text-[#5c5c60]'
                            }`}
                          >
                            {`${occ.event.startTime ?? ''} – ${occ.event.endTime ?? ''}`}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {timedRems.map((rem) => {
                    const topPx = (rem.minutes / 60) * HOUR_ROW_PX + 1;
                    return (
                      <div
                        key={`rem-tm-${rem.item.id}`}
                        onClick={(e) => e.stopPropagation()}
                        style={{ top: `${topPx}px` }}
                        className={`absolute inset-x-1.5 z-10 flex items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 text-[11px] backdrop-blur-sm ${
                          rem.completed ? 'opacity-50 line-through' : ''
                        } ${
                          systemDark
                            ? 'bg-white/[0.1] text-white/88'
                            : 'bg-black/[0.06] text-[#1d1d1f]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            rem.completed
                              ? uncompleteTodo(rem.item.id)
                              : completeTodo(rem.item.id)
                          }
                          className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                            rem.completed
                              ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                              : systemDark
                              ? 'border-white/50 hover:border-white/85'
                              : 'border-black/35 hover:border-black/70'
                          }`}
                        >
                          {rem.completed && <Check className="h-2 w-2 stroke-[3]" />}
                        </button>
                        <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                          {rem.item.dueTime}
                        </span>
                        <span className="truncate font-medium">{rem.item.title}</span>
                      </div>
                    );
                  })}

                  {cell.isToday && (
                    <div
                      aria-hidden="true"
                      style={{ top: `${(nowMinutesOfDay / 60) * HOUR_ROW_PX}px` }}
                      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    >
                      <span
                        className="-ml-[3.5px] h-[7px] w-[7px] shrink-0 rounded-full"
                        style={{ backgroundColor: accentRed }}
                      />
                      <span
                        className="h-[1.5px] flex-1"
                        style={{ backgroundColor: accentRed }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          closeAndCommitDraft();
          requestClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className={`flex flex-col will-change-transform ${
          fullscreen
            ? 'h-screen w-screen max-w-none max-h-none'
            : 'w-[min(124vmin,95vw)] h-[min(82vmin,89vh)] min-w-[min(740px,95vw)] min-h-[min(520px,89vh)] max-w-[95vw] max-h-[89vh] drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]'
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mac-modal-glass relative flex min-h-0 flex-1 flex-col sm:flex-row overflow-hidden ${shellClass} ${
            fullscreen ? 'rounded-none' : 'rounded-[2.4vmin]'
          }`}
        >
          {/* 窗口左上角常驻控制灯 */}
          <div className="absolute left-[22px] top-[24px] z-30 flex items-center">
            <MacTrafficLights
              variant={systemDark ? 'dark' : 'light'}
              onClose={() => {
                closeAndCommitDraft();
                requestClose();
              }}
              onMinimize={() => {
                closeAndCommitDraft();
                requestClose();
              }}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>

          {/* 边栏切换 + 收件箱 双图标合并胶囊（随侧边栏收起/展开同步滑移） */}
          <div
            ref={inboxWrapRef}
            className={`absolute left-[88px] top-[16px] z-30 transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              sidebarOpen ? 'translate-x-0 sm:translate-x-[68px]' : 'translate-x-0'
            }`}
          >
            <div
              className={`inline-flex h-[28px] items-center rounded-full p-[2px] ${
                sidebarOpen
                  ? systemDark
                    ? 'bg-white/[0.08]'
                    : 'bg-black/[0.055]'
                  : flatControlPillClass
              }`}
            >
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                aria-label={t.calendarToggleSidebar}
                aria-expanded={sidebarOpen}
                title={t.calendarToggleSidebar}
                className={`flex h-6 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.07]'
                }`}
              >
                <CalendarDays className="h-[14px] w-[14px] opacity-80" />
              </button>
              <button
                type="button"
                onClick={() => setInboxOpen((v) => !v)}
                aria-label={t.calendarInboxTitle}
                title={t.calendarInboxTitle}
                className={`relative flex h-6 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                  inboxOpen
                    ? systemDark
                      ? 'bg-white/[0.18]'
                      : 'bg-black/[0.1]'
                    : systemDark
                    ? 'hover:bg-white/[0.12]'
                    : 'hover:bg-black/[0.07]'
                }`}
              >
                <Inbox className="h-[14px] w-[14px] opacity-80" />
                {inboxUpcomingItems.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-[5px] top-[5px] h-1.5 w-1.5 rounded-full bg-[#007aff]"
                  />
                )}
              </button>
            </div>

            {inboxOpen && (
              <div
                className={`absolute left-0 top-9 z-50 w-[256px] max-h-[290px] overflow-y-auto rounded-[14px] border p-2 backdrop-blur-2xl select-none ${
                  systemDark
                    ? 'bg-[#28282c]/96 border-white/[0.14] shadow-[0_18px_40px_rgba(0,0,0,0.52)]'
                    : 'bg-white/98 border-black/[0.08] shadow-[0_16px_38px_rgba(15,23,42,0.16)]'
                }`}
              >
                <div
                  className={`px-2 pb-1.5 text-[11.5px] font-semibold ${
                    systemDark ? 'text-white/55' : 'text-[#6e6e73]'
                  }`}
                >
                  {t.calendarInboxTitle}
                </div>
                {inboxUpcomingItems.length === 0 ? (
                  <div
                    className={`px-2 py-5 text-center text-[12px] ${
                      systemDark ? 'text-white/42' : 'text-[#8e8e93]'
                    }`}
                  >
                    {t.calendarInboxEmpty}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {inboxUpcomingItems.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          const d = parseCalendarDateKey(item.dateKey);
                          if (d) {
                            selectDateAndSync(
                              d,
                              viewMode === 'year' ? 'month' : undefined
                            );
                          }
                          if (item.event) {
                            setSelectedEventId(item.event.id);
                          }
                          setInboxOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left transition-colors cursor-pointer ${
                          systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.045]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: item.colorHex }}
                          />
                          <span className="truncate text-[12px] font-medium">
                            {item.title}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 text-[10.5px] tabular-nums ${
                            systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                          }`}
                        >
                          {item.dateKey.slice(5)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <CalendarSidebar
            sidebarOpen={sidebarOpen}
            sidebarMotionClass={sidebarMotionClass}
            floatingSidebarClass={floatingSidebarClass}
            systemDark={systemDark}
            lang={lang}
            accentRed={accentRed}
            viewMode={viewMode}
            calendars={calendars}
            calendarEventsCount={calendarEvents.length}
            calendarPrefs={calendarPrefs}
            renamingCalId={renamingCalId}
            renamingCalValue={renamingCalValue}
            icsNotice={icsNotice}
            fileInputRef={fileInputRef}
            miniMonthHeading={miniMonthHeading}
            weekHeadersFull={weekHeadersFull}
            weekHeadersCompact={weekHeadersCompact}
            miniCells={miniCells}
            selectedKey={selectedKey}
            t={t}
            dateHasActivity={dateHasActivity}
            onSetContextMenu={setContextMenu}
            onToggleCalendarVisible={(id, visible) => updateCalendar(id, { visible })}
            onStartRenameCalendar={(id, name) => {
              setRenamingCalId(id);
              setRenamingCalValue(name);
            }}
            onChangeRenameValue={setRenamingCalValue}
            onCommitCalendarRename={commitCalendarRename}
            onCancelRenameCalendar={() => setRenamingCalId(null)}
            onCreateNewCalendar={handleCreateNewCalendar}
            onToggleRemindersLayer={() =>
              updateCalendarPrefs({ showReminders: !calendarPrefs.showReminders })
            }
            onToggleHolidaysLayer={() =>
              updateCalendarPrefs({ showHolidays: !calendarPrefs.showHolidays })
            }
            onImportICSFile={handleImportICSFile}
            onExportICS={handleExportICS}
            onShiftMini={shiftMini}
            onSelectMiniDate={(date) =>
              selectDateAndSync(date, viewMode === 'year' ? 'month' : undefined)
            }
          />

          {/* 右侧纯白/暗夜主视图 */}
          <main className="flex flex-1 min-w-0 min-h-0 flex-col">
            {/* 第一行：扁平磨砂工具栏 */}
            <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3.5 pt-[14px] pb-1 shrink-0 select-none">
              <div className="flex items-center">
                <div
                  aria-hidden="true"
                  className={`shrink-0 transition-[width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    sidebarOpen ? 'w-0' : 'w-[146px]'
                  }`}
                />
                <button
                  ref={plusBtnRef}
                  type="button"
                  onClick={() =>
                    openCreateDraft(
                      selectedDate,
                      viewMode === 'month' || viewMode === 'year',
                      9 * 60,
                      plusBtnRef.current
                    )
                  }
                  aria-label={t.calendarNewEvent}
                  title={t.calendarNewEvent}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
                >
                  <Plus className="h-4 w-4 stroke-[1.9]" />
                </button>
              </div>

              {/* 四段视图扁平胶囊切换器 */}
              <div
                role="tablist"
                className={`inline-flex items-center gap-0.5 rounded-full p-[3px] ${flatGroupTrackClass}`}
              >
                {(
                  [
                    { id: 'day', label: t.calendarViewDay },
                    { id: 'week', label: t.calendarViewWeek },
                    { id: 'month', label: t.calendarViewMonth },
                    { id: 'year', label: t.calendarViewYear },
                  ] as const
                ).map((tab) => {
                  const active = viewMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setViewMode(tab.id)}
                      className={`min-w-[46px] sm:min-w-[52px] rounded-full px-3 py-[3px] text-[12px] transition cursor-pointer ${
                        active
                          ? systemDark
                            ? 'bg-white/[0.18] text-white font-semibold'
                            : 'bg-[#dcdce0] text-[#1d1d1f] font-semibold'
                          : systemDark
                          ? 'text-white/65 hover:text-white font-medium'
                          : 'text-[#3c3c43] hover:text-[#1d1d1f] font-medium'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* 右侧搜索按钮与展开胶囊 */}
              <div ref={searchBoxRef} className="relative flex justify-end">
                {searchOpen ? (
                  <div
                    className={`flex h-7 w-[180px] sm:w-[214px] items-center gap-1.5 rounded-full px-2.5 ${flatControlPillClass}`}
                  >
                    <Search className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.calendarSearchPlaceholder}
                      className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchOpen(false);
                      }}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label={t.calendarSearchPlaceholder}
                    title={t.calendarSearchPlaceholder}
                    className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
                  >
                    <Search className="h-3.5 w-3.5 stroke-[2]" />
                  </button>
                )}

                {searchOpen && searchQuery.trim() && (
                  <div
                    className={`absolute right-0 top-9 z-40 w-[264px] max-h-[280px] overflow-y-auto rounded-[14px] p-1.5 border backdrop-blur-2xl ${
                      systemDark
                        ? 'bg-[#28282c]/96 border-white/[0.14] shadow-[0_18px_40px_rgba(0,0,0,0.5)]'
                        : 'bg-white/98 border-black/[0.08] shadow-[0_16px_36px_rgba(15,23,42,0.16)]'
                    }`}
                  >
                    {searchResults.length === 0 ? (
                      <div
                        className={`px-3 py-4 text-center text-[12px] ${
                          systemDark ? 'text-white/45' : 'text-[#8e8e93]'
                        }`}
                      >
                        {t.calendarSearchEmpty}
                      </div>
                    ) : (
                      searchResults.map((res) => (
                        <button
                          key={res.key}
                          type="button"
                          onClick={() => {
                            const parsed = parseCalendarDateKey(res.dateKey);
                            if (parsed) {
                              selectDateAndSync(
                                parsed,
                                viewMode === 'year' ? 'month' : undefined
                              );
                            }
                            if (res.event) {
                              setSelectedEventId(res.event.id);
                            }
                            setSearchOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                            systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: res.colorHex }}
                            />
                            <span className="truncate text-[12px] font-medium">
                              {res.title}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 text-[10.5px] tabular-nums ${
                              systemDark ? 'text-white/48' : 'text-[#8e8e93]'
                            }`}
                          >
                            {res.dateKey.slice(5)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </header>

            {/* 第二行：无空格一体粗黑大标题与翻页胶囊 */}
            <div className="flex items-center justify-between gap-3 px-3.5 pt-1.5 pb-2 shrink-0 select-none">
              <div className="flex flex-wrap items-baseline gap-2 min-w-0 leading-none">
                <h2 className="text-[26px] sm:text-[28px] font-bold tracking-[-0.015em] tabular-nums">
                  {headingDisplay.boldText}
                </h2>
                {headingDisplay.lightText && (
                  <span
                    className={`text-[26px] sm:text-[28px] font-light tracking-[-0.015em] tabular-nums ${
                      systemDark ? 'text-white/58' : 'text-[#6e6e73]'
                    }`}
                  >
                    {headingDisplay.lightText}
                  </span>
                )}
                {viewMode === 'day' && (
                  <span
                    className={`ml-1 text-[13px] font-medium ${
                      systemDark ? 'text-white/55' : 'text-[#6e6e73]'
                    }`}
                  >
                    {dayViewLunarSubtitle}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {viewMode === 'year' && lang === 'zh-CN' && calendarPrefs.showHolidays && (
                  <div
                    className={`hidden sm:flex items-center gap-3 text-[11.5px] ${
                      systemDark ? 'text-white/60' : 'text-[#3c3c43]'
                    }`}
                  >
                    <span>{yearLegendText}</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-[1.5px] w-2.5 rounded-full"
                        style={{ backgroundColor: accentRed }}
                      />
                      <span>农历初一</span>
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => shiftMain(-1)}
                    aria-label={prevAriaLabel}
                    className={`flex h-[24px] w-[24px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className={`h-[24px] rounded-full px-3 text-[11.5px] font-semibold transition active:scale-[0.97] cursor-pointer ${flatControlPillClass}`}
                  >
                    {t.calendarToday}
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMain(1)}
                    aria-label={nextAriaLabel}
                    className={`flex h-[24px] w-[24px] items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${flatControlPillClass}`}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* 主视图内容区 */}
            {viewMode === 'day' || viewMode === 'week' ? (
              renderTimeAxisView()
            ) : viewMode === 'month' ? (
              <div
                onWheel={handleMonthWheel}
                className="flex flex-1 min-h-0 flex-col select-none"
              >
                <div
                  onContextMenu={openHeaderContextMenu}
                  className="grid grid-cols-7 shrink-0 px-0 pb-1.5"
                >
                  {weekHeadersFull.map((label, idx) => {
                    const isWeekendHeader =
                      weekStartsOn === 1 ? idx >= 5 : idx === 0 || idx === 6;
                    return (
                      <div
                        key={`${label}-${idx}`}
                        className={`pr-2.5 text-right text-[12px] font-medium ${
                          isWeekendHeader
                            ? systemDark
                              ? 'text-white/44'
                              : 'text-[#8e8e93]'
                            : systemDark
                            ? 'text-white/70'
                            : 'text-[#3c3c43]'
                        }`}
                      >
                        {label}
                      </div>
                    );
                  })}
                </div>

                {/* 6 周分层网格：支持跨格连续全天横条与单日事项共存 */}
                <div
                  className={`grid flex-1 min-h-0 grid-rows-6 border-t ${gridLineClass}`}
                >
                  {monthWeeks.map((weekRow, weekIdx) => {
                    const weekLayout = monthWeekAllDayLayouts[weekIdx];
                    const visibleSpans = weekLayout.segments.filter(
                      (s) => s.lane < MONTH_ALLDAY_MAX_LANES
                    );
                    const displayedLaneCount = Math.min(
                      MONTH_ALLDAY_MAX_LANES,
                      weekLayout.laneCount
                    );
                    const isLastWeek = weekIdx === 5;

                    return (
                      <div
                        key={`wk-${weekRow[0].dateKey}`}
                        className={`relative min-h-0 ${
                          isLastWeek ? '' : `border-b ${gridLineClass}`
                        }`}
                      >
                        {/* 7 列日期底格 */}
                        <div className="grid h-full grid-cols-7">
                          {weekRow.map((cell, colIdx) => {
                            const isSelected = cell.dateKey === selectedKey;
                            const isLastCol = colIdx === 6;
                            const isLunarFirst = cell.lunar.lunarDay === 1;
                            const pureLunarLabel = isLunarFirst
                              ? cell.lunar.monthLabel
                              : cell.lunar.dayLabel;

                            const timedOccs = getCellOccurrences(cell.dateKey).filter(
                              (o) => !o.allDay
                            );
                            const cellRems = remindersByDate.get(cell.dateKey) ?? [];
                            const colAllDayTotal = weekLayout.perColCount[colIdx] ?? 0;
                            const hiddenAllDay = Math.max(
                              0,
                              colAllDayTotal - MONTH_ALLDAY_MAX_LANES
                            );

                            const remainingSlots = Math.max(
                              0,
                              3 - Math.min(colAllDayTotal, MONTH_ALLDAY_MAX_LANES)
                            );
                            const totalBelow = timedOccs.length + cellRems.length;
                            const maxBelow =
                              hiddenAllDay > 0
                                ? Math.max(0, remainingSlots - 1)
                                : totalBelow > remainingSlots
                                ? Math.max(0, remainingSlots - 1)
                                : remainingSlots;

                            const visibleTimed = timedOccs.slice(0, maxBelow);
                            const remSlots = Math.max(0, maxBelow - visibleTimed.length);
                            const visibleRems = cellRems.slice(0, remSlots);
                            const hiddenCount =
                              hiddenAllDay +
                              (totalBelow - visibleTimed.length - visibleRems.length);

                            const lunarTextColor = !cell.isCurrentMonth
                              ? systemDark
                                ? 'text-white/24'
                                : 'text-[#c7c7cc]'
                              : cell.isWeekend
                              ? systemDark
                                ? 'text-white/44'
                                : 'text-[#8e8e93]'
                              : systemDark
                              ? 'text-white/75'
                              : 'text-[#3c3c43]';

                            const solarTextColor = !cell.isCurrentMonth
                              ? systemDark
                                ? 'text-white/28 font-normal'
                                : 'text-[#b0b0b5] font-normal'
                              : cell.isWeekend
                              ? systemDark
                                ? 'text-white/50 font-normal'
                                : 'text-[#8e8e93] font-normal'
                              : systemDark
                              ? 'text-white/92 font-medium'
                              : 'text-[#1d1d1f] font-medium';

                            return (
                              <div
                                key={cell.dateKey}
                                onClick={() => {
                                  setSelectedDate(cell.date);
                                  setSelectedEventId(null);
                                }}
                                onDoubleClick={(e) =>
                                  openCreateDraft(cell.date, true, 9 * 60, e.currentTarget)
                                }
                                onContextMenu={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect();
                                  openDateCellContextMenu(e, cell.date, true, 9 * 60, {
                                    left: r.left,
                                    top: r.top,
                                    right: r.right,
                                    bottom: r.bottom,
                                  });
                                }}
                                className={`flex min-h-0 flex-col px-1.5 pt-1 pb-1 overflow-hidden cursor-pointer transition-colors ${
                                  isLastCol ? '' : `border-r ${gridLineClass}`
                                } ${
                                  isSelected
                                    ? systemDark
                                      ? 'bg-[#0a84ff]/[0.12]'
                                      : 'bg-[#007aff]/[0.055]'
                                    : systemDark
                                    ? 'hover:bg-white/[0.025]'
                                    : 'hover:bg-black/[0.014]'
                                }`}
                              >
                                {/* 顶部行：左常驻纯农历（初一红下划线），右 X日（今天 [红圈20]日） */}
                                <div className="flex h-[23px] w-full items-center justify-between gap-1 shrink-0">
                                  {lang === 'zh-CN' ? (
                                    <span
                                      className={`relative inline-flex flex-col items-start text-[11.5px] leading-none ${lunarTextColor}`}
                                    >
                                      <span>{pureLunarLabel}</span>
                                      {isLunarFirst && (
                                        <span
                                          aria-hidden="true"
                                          className="mt-[2px] h-[1.5px] w-full rounded-full"
                                          style={{
                                            backgroundColor: accentRed,
                                            opacity: cell.isCurrentMonth ? 1 : 0.55,
                                          }}
                                        />
                                      )}
                                    </span>
                                  ) : (
                                    <span />
                                  )}

                                  {cell.isToday ? (
                                    lang === 'zh-CN' ? (
                                      <span className="inline-flex items-center leading-none tabular-nums">
                                        {cell.day === 1 && (
                                          <span
                                            style={{ color: accentRed }}
                                            className="mr-[1px] text-[12px] font-semibold"
                                          >
                                            {`${cell.month + 1}月`}
                                          </span>
                                        )}
                                        <span
                                          style={{ backgroundColor: accentRed }}
                                          className="inline-flex h-[21px] min-w-[21px] items-center justify-center rounded-full px-1 text-[12px] font-bold text-white"
                                        >
                                          {cell.day}
                                        </span>
                                        <span
                                          style={{ color: accentRed }}
                                          className="ml-[1.5px] text-[12px] font-semibold"
                                        >
                                          日
                                        </span>
                                      </span>
                                    ) : (
                                      <span
                                        style={{ backgroundColor: accentRed }}
                                        className="inline-flex h-[21px] min-w-[21px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold text-white tabular-nums leading-none"
                                      >
                                        {formatEnDayLabel(cell)}
                                      </span>
                                    )
                                  ) : (
                                    <span
                                      className={`text-[12.5px] tabular-nums leading-none ${solarTextColor}`}
                                    >
                                      {lang === 'zh-CN'
                                        ? cell.day === 1
                                          ? `${cell.month + 1}月1日`
                                          : `${cell.day}日`
                                        : formatEnDayLabel(cell)}
                                    </span>
                                  )}
                                </div>

                                {/* 全天跨列轨道占位之后的定时日程与提醒事项 */}
                                <div
                                  style={{
                                    paddingTop:
                                      displayedLaneCount > 0
                                        ? `${displayedLaneCount * MONTH_ALLDAY_LANE_H + 2}px`
                                        : '2px',
                                  }}
                                  className="flex-1 min-h-0 space-y-[2px] overflow-hidden"
                                >
                                  {visibleTimed.map((occ) => {
                                    const hex = getCalendarColorHex(occ.color, systemDark);
                                    const isSel = selectedEventId === occ.event.id;
                                    return (
                                      <div
                                        key={occ.occurrenceKey}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedDate(cell.date);
                                          setSelectedEventId(occ.event.id);
                                        }}
                                        onDoubleClick={(e) => {
                                          e.stopPropagation();
                                          openEditDraft(occ.event, e.currentTarget);
                                        }}
                                        onContextMenu={(e) => {
                                          setSelectedDate(cell.date);
                                          openEventContextMenu(e, occ.event);
                                        }}
                                        style={isSel ? { backgroundColor: hex } : undefined}
                                        className={`flex items-center gap-1 truncate rounded-[4px] px-1 py-[1px] text-[10.5px] leading-[1.3] ${
                                          isSel
                                            ? 'text-white font-medium'
                                            : systemDark
                                            ? 'text-white/88 hover:bg-white/[0.06]'
                                            : 'text-[#1d1d1f] hover:bg-black/[0.04]'
                                        }`}
                                      >
                                        <span
                                          className="h-[5.5px] w-[5.5px] shrink-0 rounded-full"
                                          style={{ backgroundColor: isSel ? '#ffffff' : hex }}
                                        />
                                        {occ.event.startTime && (
                                          <span
                                            className={`shrink-0 tabular-nums text-[9.5px] ${
                                              isSel
                                                ? 'text-white/85'
                                                : systemDark
                                                ? 'text-white/48'
                                                : 'text-[#6e6e73]'
                                            }`}
                                          >
                                            {occ.event.startTime}
                                          </span>
                                        )}
                                        <span className="truncate">{occ.event.title}</span>
                                      </div>
                                    );
                                  })}

                                  {visibleRems.map((rem) => (
                                    <div
                                      key={`m-rem-${rem.item.id}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className={`flex items-center gap-1 truncate rounded-[4px] px-1 py-[1px] text-[10.5px] leading-[1.3] ${
                                        rem.completed ? 'opacity-45 line-through' : ''
                                      } ${systemDark ? 'text-white/75' : 'text-[#3c3c43]'}`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          rem.completed
                                            ? uncompleteTodo(rem.item.id)
                                            : completeTodo(rem.item.id)
                                        }
                                        className={`flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                                          rem.completed
                                            ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                                            : systemDark
                                            ? 'border-white/45 hover:border-white/80'
                                            : 'border-black/35 hover:border-black/70'
                                        }`}
                                      >
                                        {rem.completed && (
                                          <Check className="h-2 w-2 stroke-[3]" />
                                        )}
                                      </button>
                                      <span className="truncate">{rem.item.title}</span>
                                    </div>
                                  ))}

                                  {hiddenCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        selectDateAndSync(cell.date, 'day');
                                      }}
                                      className={`px-1 text-[10px] font-medium leading-none hover:underline cursor-pointer ${
                                        systemDark ? 'text-white/52' : 'text-[#6e6e73]'
                                      }`}
                                    >
                                      {`${t.calendarMoreCountPrefix}${hiddenCount}${t.calendarMoreCountSuffix}`}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* 跨列连续全天事项通栏叠加层 */}
                        {visibleSpans.length > 0 && (
                          <div
                            style={{ gridAutoRows: '17.5px' }}
                            className="pointer-events-none absolute inset-x-0 top-[28px] grid grid-cols-7 gap-y-[1.5px]"
                          >
                            {visibleSpans.map((seg) => renderAllDaySpanBar(seg, true))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <CalendarYearView
                yearMonths={yearMonths}
                weekHeadersCompact={weekHeadersCompact}
                selectedKey={selectedKey}
                lang={lang}
                showHolidays={calendarPrefs.showHolidays}
                systemDark={systemDark}
                accentRed={accentRed}
                dateHasActivity={dateHasActivity}
                onSelectMonth={(monthIndex) => {
                  const target = new Date(viewYear, monthIndex, 1);
                  setAnchorDate(target);
                  setMiniYear(viewYear);
                  setMiniMonth(monthIndex);
                  setViewMode('month');
                }}
                onSelectDate={(date) => selectDateAndSync(date)}
                onOpenDay={(date) => selectDateAndSync(date, 'day')}
              />
            )}
          </main>
        </div>
      </div>

      {eventDraft && popoverPos && (
        <CalendarEventPopover
          popoverRef={popoverRef}
          draftTitleRef={draftTitleRef}
          eventDraft={eventDraft}
          popoverPos={popoverPos}
          systemDark={systemDark}
          weekStartsOn={weekStartsOn}
          calendars={calendars}
          t={t}
          onChangeDraft={setEventDraft}
          onSubmit={closeAndCommitDraft}
          onDiscard={discardDraft}
          onDeleteEvent={(eventId) => {
            removeCalendarEvent(eventId);
            setSelectedEventId(null);
            setEventDraft(null);
          }}
        />
      )}

      {reminderDraft && reminderPopoverPos && (
        <CalendarReminderPopover
          reminderPopoverRef={reminderPopoverRef}
          reminderTitleRef={reminderTitleRef}
          reminderDraft={reminderDraft}
          reminderPopoverPos={reminderPopoverPos}
          systemDark={systemDark}
          weekStartsOn={weekStartsOn}
          todoLists={todoLists}
          t={t}
          onChangeDraft={setReminderDraft}
          onSubmit={closeAndCommitReminderDraft}
          onDiscard={discardReminderDraft}
        />
      )}

      {contextMenu && (
        <CalendarContextMenu
          contextMenuRef={contextMenuRef}
          contextMenu={contextMenu}
          systemDark={systemDark}
          lang={lang}
          weekStartsOn={weekStartsOn}
          calendars={calendars}
          calendarPrefs={calendarPrefs}
          copiedEvent={copiedEvent}
          t={t}
          onCloseMenu={() => setContextMenu(null)}
          onCreateEvent={openCreateDraft}
          onCreateReminder={openCreateReminderDraft}
          onPasteEvent={pasteEventAt}
          onEditEvent={(event, anchorRect) => {
            closeAndCommitDraft();
            setSelectedEventId(event.id);
            setEventDraft({
              mode: 'edit',
              eventId: event.id,
              title: event.title,
              calendarId: event.calendarId,
              allDay: event.allDay,
              startDate: event.startDate,
              endDate: event.endDate,
              startTime: event.startTime ?? '09:00',
              endTime: event.endTime ?? '10:00',
              repeat: event.repeat ?? 'none',
              notes: event.notes ?? '',
              anchorRect,
            });
          }}
          onCopyEvent={copyEventToClipboard}
          onCutEvent={cutEventToClipboard}
          onDeleteEvent={(eventId) => {
            removeCalendarEvent(eventId);
            setSelectedEventId((curr) => (curr === eventId ? null : curr));
          }}
          onStartRenameCalendar={(calendarId, name) => {
            setRenamingCalId(calendarId);
            setRenamingCalValue(name);
          }}
          onUpdateCalendarColor={(calendarId, color) => {
            updateCalendar(calendarId, { color });
          }}
          onRemoveCalendar={removeCalendar}
          onChangeWeekStartsOn={(nextStart) => onUpdate({ weekStartsOn: nextStart })}
          onToggleRemindersLayer={() =>
            updateCalendarPrefs({ showReminders: !calendarPrefs.showReminders })
          }
          onToggleHolidaysLayer={() =>
            updateCalendarPrefs({ showHolidays: !calendarPrefs.showHolidays })
          }
        />
      )}
    </div>
  );
};
