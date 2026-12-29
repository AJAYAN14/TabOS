import { useCallback, useRef, useState } from 'react';
import type { CalendarEvent, CalendarGroup, CalendarPrefs, TodoItem, TodoList } from '../../../types';
import type { TodoCreateOptions } from '../../../store/slices/types';
import {
  addDaysToDate,
  formatMinutesToHHMM,
  parseTimeMinutes,
  toDateKey,
} from '../../../engine/calendar';
import {
  diffCalendarDateKeys,
  type ClipboardEventPayload,
  type EventDraftState,
  type ReminderDraftState,
} from './calendarModalUtils';

interface UseCalendarDraftsParams {
  calendars: CalendarGroup[];
  calendarPrefs: CalendarPrefs;
  todoLists: TodoList[];
  defaultWritableCalendarId: string;
  addCalendarEvent: (input: Omit<CalendarEvent, 'id' | 'createdAt'>) => string;
  updateCalendarEvent: (
    id: string,
    patch: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>
  ) => void;
  removeCalendarEvent: (id: string) => void;
  addTodo: (title: string, text?: string, options?: TodoCreateOptions) => string;
  updateTodo?: (id: string, patch: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>) => void;
  updateCalendarPrefs: (patch: Partial<CalendarPrefs>) => void;
  setSelectedDate: React.Dispatch<React.SetStateAction<Date>>;
  setSelectedEventId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useCalendarDrafts({
  calendars,
  calendarPrefs,
  todoLists,
  defaultWritableCalendarId,
  addCalendarEvent,
  updateCalendarEvent,
  removeCalendarEvent,
  addTodo,
  updateTodo,
  updateCalendarPrefs,
  setSelectedDate,
  setSelectedEventId,
}: UseCalendarDraftsParams) {
  const [eventDraft, setEventDraft] = useState<EventDraftState | null>(null);
  const [reminderDraft, setReminderDraft] = useState<ReminderDraftState | null>(null);
  const [copiedEvent, setCopiedEvent] = useState<ClipboardEventPayload | null>(null);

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
          location: draft.location?.trim() || undefined,
          url: draft.url?.trim() || undefined,
          attachments:
            draft.attachments && draft.attachments.length > 0 ? draft.attachments : undefined,
          travelTimeMinutes:
            !draft.allDay && draft.travelTimeMinutes ? draft.travelTimeMinutes : undefined,
          alertMinutes: draft.alertMinutes ?? null,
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
            location: draft.location?.trim() || undefined,
            url: draft.url?.trim() || undefined,
            attachments:
              draft.attachments && draft.attachments.length > 0 ? draft.attachments : undefined,
            travelTimeMinutes:
              !draft.allDay && draft.travelTimeMinutes ? draft.travelTimeMinutes : undefined,
            alertMinutes: draft.alertMinutes ?? null,
            notes: draft.notes,
          });
        }
      }
    },
    [addCalendarEvent, removeCalendarEvent, setSelectedEventId, updateCalendarEvent]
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
      if (draft.mode === 'edit' && draft.todoId && updateTodo) {
        updateTodo(draft.todoId, {
          title: trimmed,
          text: draft.notes.trim() || undefined,
          listId: draft.listId || todoLists[0]?.id,
          dueDate: draft.hasDate === false ? undefined : draft.dueDate,
          dueTime: draft.hasDate === false || !draft.hasTime ? undefined : draft.dueTime,
          repeat: draft.repeat && draft.repeat !== 'none' ? draft.repeat : undefined,
          priority: draft.priority ?? 'none',
        });
        return;
      }
      addTodo(trimmed, draft.notes.trim(), {
        listId: draft.listId || todoLists[0]?.id,
        dueDate: draft.hasDate === false ? undefined : draft.dueDate,
        dueTime: draft.hasDate === false || !draft.hasTime ? undefined : draft.dueTime,
        repeat: draft.repeat && draft.repeat !== 'none' ? draft.repeat : undefined,
        priority: draft.priority ?? 'none',
      });
      if (!calendarPrefs.showReminders) {
        updateCalendarPrefs({ showReminders: true });
      }
    },
    [addTodo, calendarPrefs.showReminders, todoLists, updateCalendarPrefs, updateTodo]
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
    [copyEventToClipboard, removeCalendarEvent, setSelectedEventId]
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
    [
      addCalendarEvent,
      calendars,
      copiedEvent,
      defaultWritableCalendarId,
      setSelectedDate,
      setSelectedEventId,
    ]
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
    [closeAndCommitDraft, setSelectedDate, todoLists]
  );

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
        location: '',
        url: '',
        alertMinutes: null,
        timeExpanded: false,
        notes: '',
        anchorRect: rect
          ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
          : null,
      });
    },
    [closeAndCommitDraft, defaultWritableCalendarId, setSelectedDate]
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
        location: ev.location ?? '',
        url: ev.url ?? '',
        attachments: ev.attachments ?? [],
        travelTimeMinutes: ev.travelTimeMinutes,
        alertMinutes: ev.alertMinutes ?? null,
        timeExpanded: false,
        notesExpanded: Boolean(ev.url || (ev.attachments && ev.attachments.length > 0)),
        notes: ev.notes ?? '',
        anchorRect: rect
          ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
          : null,
      });
    },
    [closeAndCommitDraft, setSelectedEventId]
  );

  return {
    eventDraft,
    setEventDraft,
    reminderDraft,
    setReminderDraft,
    copiedEvent,
    closeAndCommitReminderDraft,
    discardReminderDraft,
    closeAndCommitDraft,
    discardDraft,
    copyEventToClipboard,
    cutEventToClipboard,
    pasteEventAt,
    openCreateReminderDraft,
    openCreateDraft,
    openEditDraft,
  };
}
