import type {
  BookmarkData,
  CalculatorWidgetData,
  CalendarWidgetData,
  ClockData,
  CountdownWidgetData,
  FolderData,
  NotepadWidgetData,
  TodoWidgetData,
} from '../../types';
import { formatDisplayDomain, isSafeHttpLikeUrl, normalizeUrl } from '../../platform/browser';
import { addDaysToDateKey, serializeEventsToICS } from '../calendar';
import { dispatchCalendarUiCommand } from '../calendarCommands';
import { dispatchTodoUiCommand } from '../todoCommands';
import { getLocalDateKey, resolveItemListId } from '../todo';
import {
  appendContentToNote,
  buildNoteContentFromInput,
  toggleChecklistItemInNote,
} from '../noteMarkdown';
import type { AppStore } from '../../store/slices/types';
import type { AiActionUndoData, AiProposedAction } from './types';
import {
  DATE_RE,
  createCountdownDateItemId,
  getCountdownDateItemsFromWidget,
  normalizeHexColor,
  syncCountdownDateItemsPatch,
} from './shared';
import { collectCalculatorWidgets, collectCountdownWidgets } from './collectors';

export type AiActionStoreDeps = Pick<
  AppStore,
  | 'todos'
  | 'todosHistory'
  | 'notes'
  | 'habits'
  | 'calendarEvents'
  | 'addCalendarEvent'
  | 'removeCalendarEvent'
  | 'restoreCalendarEvents'
  | 'addTodo'
  | 'updateTodo'
  | 'completeTodo'
  | 'uncompleteTodo'
  | 'removeTodo'
  | 'removeTodoHistory'
  | 'restoreTodos'
  | 'restoreTodoHistoryItem'
  | 'addNote'
  | 'removeNote'
  | 'restoreNotes'
  | 'addHabit'
  | 'removeHabit'
  | 'restoreHabits'
  | 'toggleHabitCheckIn'
> &
  Partial<
    Pick<
      AppStore,
      | 'screens'
      | 'dock'
      | 'calendars'
      | 'calendarPrefs'
      | 'updateCalendarEvent'
      | 'addCalendar'
      | 'updateCalendar'
      | 'removeCalendar'
      | 'restoreCalendarSnapshot'
      | 'updateCalendarPrefs'
      | 'importCalendarEvents'
      | 'todoLists'
      | 'addTodoList'
      | 'editTodoList'
      | 'removeTodoList'
      | 'restoreTodoListSnapshot'
      | 'clearTodoHistory'
      | 'reorderTodos'
      | 'addItemToActiveScreen'
      | 'updateScreenItem'
      | 'removeScreenItem'
      | 'commitGridLayout'
      | 'addBookmarkToDock'
      | 'removeDockItem'
      | 'removeBookmarkFromFolder'
      | 'weatherCities'
      | 'addWeatherCity'
      | 'removeWeatherCity'
      | 'worldClockCities'
      | 'addWorldClockCity'
      | 'removeWorldClockCity'
      | 'removeWorldClockCities'
      | 'setWorldClockCities'
      | 'reorderWorldClockCities'
      | 'noteFolders'
      | 'editNote'
      | 'updateNote'
      | 'toggleNotePin'
      | 'duplicateNote'
      | 'moveNoteToFolder'
      | 'softDeleteNote'
      | 'restoreDeletedNote'
      | 'permanentlyDeleteNote'
      | 'emptyTrashNotes'
      | 'addNoteFolder'
      | 'renameNoteFolder'
      | 'removeNoteFolder'
      | 'restoreNoteFolderSnapshot'
      | 'countdownItems'
      | 'addCountdownItem'
      | 'updateCountdownItem'
      | 'removeCountdownItem'
      | 'restoreCountdownItem'
    >
  > & {
    standaloneCalculatorData?: CalculatorWidgetData;
    updateStandaloneCalculator?: (patch: Partial<CalculatorWidgetData>) => void;
  };

function applyCalculatorPatch(
  store: AiActionStoreDeps,
  targetKind: 'widget' | 'standalone',
  refId: string | undefined,
  patch: Partial<CalculatorWidgetData>
): {
  ok: boolean;
  error?: string;
  screenId?: string;
  itemId?: string;
  stackIndex?: number;
  previous?: CalculatorWidgetData;
} {
  if (targetKind === 'widget') {
    const widgets = collectCalculatorWidgets(store.screens ?? []);
    const target =
      (refId ? widgets.find((w) => w.refId === refId || w.itemId === refId) : undefined) ??
      widgets[0];
    if (!target) {
      return { ok: false, error: '目标计算器小组件不存在' };
    }
    const screen = (store.screens ?? []).find((sc) => sc.id === target.screenId);
    const item = screen?.layout.find((it) => it.id === target.itemId);
    if (!screen || !item) {
      return { ok: false, error: '目标计算器小组件不存在' };
    }
    if (typeof target.stackIndex === 'number') {
      if (item.data.type !== 'stack' || !store.commitGridLayout) {
        return { ok: false, error: '无法更新堆叠中的计算器小组件' };
      }
      const nextItems = item.data.items.map((child, idx) =>
        idx === target.stackIndex && child.type === 'calculator'
          ? { ...child, ...patch }
          : child
      );
      const nextLayout = screen.layout.map((it) =>
        it.id === item.id && it.data.type === 'stack'
          ? { ...it, data: { ...it.data, items: nextItems } }
          : it
      );
      store.commitGridLayout(screen.id, nextLayout);
    } else {
      if (item.data.type !== 'calculator' || !store.updateScreenItem) {
        return { ok: false, error: '无法更新计算器小组件' };
      }
      store.updateScreenItem(screen.id, item.id, patch);
    }
    return {
      ok: true,
      screenId: target.screenId,
      itemId: target.itemId,
      stackIndex: target.stackIndex,
      previous: target.data,
    };
  }
  if (!store.updateStandaloneCalculator) {
    return { ok: false, error: '当前环境不支持更新独立计算器' };
  }
  const previous = store.standaloneCalculatorData
    ? {
        ...store.standaloneCalculatorData,
        history: store.standaloneCalculatorData.history
          ? store.standaloneCalculatorData.history.map((h) => ({ ...h }))
          : undefined,
      }
    : { type: 'calculator' as const };
  store.updateStandaloneCalculator(patch);
  return { ok: true, previous };
}

function readCalculatorData(
  store: AiActionStoreDeps,
  targetKind: 'widget' | 'standalone',
  refId: string | undefined
): {
  data: CalculatorWidgetData;
  screenId?: string;
  itemId?: string;
  stackIndex?: number;
} | null {
  if (targetKind === 'widget') {
    const widgets = collectCalculatorWidgets(store.screens ?? []);
    const target =
      (refId ? widgets.find((w) => w.refId === refId || w.itemId === refId) : undefined) ??
      widgets[0];
    if (!target) return null;
    return {
      data: target.data,
      screenId: target.screenId,
      itemId: target.itemId,
      stackIndex: target.stackIndex,
    };
  }
  if (!store.standaloneCalculatorData) {
    return { data: { type: 'calculator', mode: 'calc' } };
  }
  return { data: store.standaloneCalculatorData };
}

export function executeProposedAction(
  action: AiProposedAction,
  store: AiActionStoreDeps,
  getLatestStore?: () => AiActionStoreDeps
): { ok: boolean; error?: string; undoData?: AiActionUndoData } {
  switch (action.kind) {
    case 'add_calendar_event': {
      const p = action.payload;
      if (!p.title.trim() || !DATE_RE.test(p.startDate)) {
        return { ok: false, error: '日程标题或开始日期无效' };
      }
      const id = store.addCalendarEvent({
        calendarId: p.calendarId,
        title: p.title.trim(),
        startDate: p.startDate,
        endDate: p.endDate >= p.startDate ? p.endDate : p.startDate,
        allDay: p.allDay,
        startTime: p.allDay ? undefined : p.startTime || '09:00',
        endTime: p.allDay ? undefined : p.endTime || '10:00',
        repeat: p.repeat,
        ...(p.location ? { location: p.location } : {}),
        ...(p.url ? { url: p.url } : {}),
        ...(p.travelTimeMinutes !== undefined ? { travelTimeMinutes: p.travelTimeMinutes } : {}),
        ...(p.alertMinutes !== undefined ? { alertMinutes: p.alertMinutes } : {}),
        ...(p.status ? { status: p.status } : {}),
        notes: p.notes,
      });
      return id
        ? { ok: true, undoData: { type: 'remove_created_calendar_event', id } }
        : { ok: false, error: '日程创建失败' };
    }

    case 'update_calendar_event': {
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持修改日程' };
      }
      const p = action.payload;
      const target = store.calendarEvents.find((ev) => ev.id === p.eventId);
      if (!target) {
        return { ok: false, error: '目标日程不存在' };
      }
      const previous = {
        title: target.title,
        calendarId: target.calendarId,
        startDate: target.startDate,
        endDate: target.endDate,
        allDay: target.allDay,
        startTime: target.startTime,
        endTime: target.endTime,
        repeat: target.repeat ?? 'none',
        repeatUntil: target.repeatUntil,
        excludedDates: target.excludedDates ? [...target.excludedDates] : undefined,
        location: target.location,
        url: target.url,
        travelTimeMinutes: target.travelTimeMinutes,
        alertMinutes: target.alertMinutes,
        status: target.status,
        notes: target.notes,
      };
      const storePatch: Record<string, unknown> = {};
      if (p.patch.title !== undefined) storePatch.title = p.patch.title.trim() || target.title;
      if (p.patch.calendarId !== undefined) storePatch.calendarId = p.patch.calendarId;
      if (p.patch.startDate !== undefined) storePatch.startDate = p.patch.startDate;
      if (p.patch.endDate !== undefined) storePatch.endDate = p.patch.endDate;
      if (p.patch.allDay !== undefined) storePatch.allDay = p.patch.allDay;
      if ('startTime' in p.patch) storePatch.startTime = p.patch.startTime ?? undefined;
      if ('endTime' in p.patch) storePatch.endTime = p.patch.endTime ?? undefined;
      if (p.patch.repeat !== undefined) storePatch.repeat = p.patch.repeat;
      if ('repeatUntil' in (p.patch as Record<string, unknown>)) {
        const rawRu = (p.patch as Record<string, unknown>).repeatUntil;
        storePatch.repeatUntil = typeof rawRu === 'string' ? rawRu : undefined;
      }
      if ('location' in p.patch) storePatch.location = p.patch.location ?? undefined;
      if ('url' in p.patch) storePatch.url = p.patch.url ?? undefined;
      if ('travelTimeMinutes' in p.patch) {
        storePatch.travelTimeMinutes = p.patch.travelTimeMinutes ?? undefined;
      }
      if ('alertMinutes' in p.patch) storePatch.alertMinutes = p.patch.alertMinutes;
      if (p.patch.status !== undefined) storePatch.status = p.patch.status;
      if (p.patch.notes !== undefined) storePatch.notes = p.patch.notes;

      if (
        (p.scope === 'single' || p.scope === 'future') &&
        p.occurrenceDate &&
        (target.repeat ?? 'none') !== 'none'
      ) {
        const occDate = p.occurrenceDate;
        const nextAllDay = p.patch.allDay ?? target.allDay;
        const nextStartDate =
          typeof p.patch.startDate === 'string' ? p.patch.startDate : occDate;
        const nextEndDate =
          typeof p.patch.endDate === 'string' && p.patch.endDate >= nextStartDate
            ? p.patch.endDate
            : nextStartDate;
        const nextStartTime = nextAllDay
          ? undefined
          : 'startTime' in p.patch
          ? p.patch.startTime ?? undefined
          : target.startTime ?? '09:00';
        const nextEndTime = nextAllDay
          ? undefined
          : 'endTime' in p.patch
          ? p.patch.endTime ?? undefined
          : target.endTime ?? '10:00';

        if (p.scope === 'single') {
          const nextExcluded = Array.from(
            new Set([...(target.excludedDates ?? []), occDate])
          ).sort();
          store.updateCalendarEvent(target.id, { excludedDates: nextExcluded });
          const createdId = store.addCalendarEvent({
            calendarId: p.patch.calendarId ?? target.calendarId,
            title: p.patch.title?.trim() || target.title,
            startDate: nextStartDate,
            endDate: nextEndDate,
            allDay: nextAllDay,
            startTime: nextStartTime,
            endTime: nextEndTime,
            repeat: 'none',
            location: 'location' in p.patch ? p.patch.location ?? undefined : target.location,
            url: 'url' in p.patch ? p.patch.url ?? undefined : target.url,
            travelTimeMinutes:
              'travelTimeMinutes' in p.patch
                ? p.patch.travelTimeMinutes ?? undefined
                : target.travelTimeMinutes,
            alertMinutes:
              'alertMinutes' in p.patch ? p.patch.alertMinutes : target.alertMinutes,
            status: p.patch.status ?? target.status,
            notes: p.patch.notes ?? target.notes ?? '',
          });
          return {
            ok: true,
            undoData: {
              type: 'revert_scoped_calendar_event',
              originalEventId: target.id,
              previous,
              createdEventIds: createdId ? [createdId] : [],
            },
          };
        }

        const prevUntil = addDaysToDateKey(occDate, -1);
        if (prevUntil < target.startDate) {
          store.updateCalendarEvent(target.id, storePatch);
          return {
            ok: true,
            undoData: { type: 'revert_update_calendar_event', id: target.id, previous },
          };
        }
        store.updateCalendarEvent(target.id, { repeatUntil: prevUntil });
        const createdId = store.addCalendarEvent({
          calendarId: p.patch.calendarId ?? target.calendarId,
          title: p.patch.title?.trim() || target.title,
          startDate: nextStartDate,
          endDate: nextEndDate,
          allDay: nextAllDay,
          startTime: nextStartTime,
          endTime: nextEndTime,
          repeat: p.patch.repeat ?? target.repeat ?? 'none',
          repeatUntil: target.repeatUntil,
          location: 'location' in p.patch ? p.patch.location ?? undefined : target.location,
          url: 'url' in p.patch ? p.patch.url ?? undefined : target.url,
          travelTimeMinutes:
            'travelTimeMinutes' in p.patch
              ? p.patch.travelTimeMinutes ?? undefined
              : target.travelTimeMinutes,
          alertMinutes:
            'alertMinutes' in p.patch ? p.patch.alertMinutes : target.alertMinutes,
          status: p.patch.status ?? target.status,
          notes: p.patch.notes ?? target.notes ?? '',
        });
        return {
          ok: true,
          undoData: {
            type: 'revert_scoped_calendar_event',
            originalEventId: target.id,
            previous,
            createdEventIds: createdId ? [createdId] : [],
          },
        };
      }

      store.updateCalendarEvent(target.id, storePatch);
      return {
        ok: true,
        undoData: { type: 'revert_update_calendar_event', id: target.id, previous },
      };
    }

    case 'batch_update_calendar_events': {
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持批量修改日程' };
      }
      const p = action.payload;
      const selected = p.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条日程' };
      }
      const revertItems: Array<{ id: string; previous: Record<string, unknown> }> = [];
      for (const it of selected) {
        const target = store.calendarEvents.find((ev) => ev.id === it.eventId);
        if (!target) continue;
        revertItems.push({
          id: target.id,
          previous: {
            calendarId: target.calendarId,
            startDate: target.startDate,
            endDate: target.endDate,
            allDay: target.allDay,
            startTime: target.startTime,
            endTime: target.endTime,
            repeat: target.repeat ?? 'none',
            travelTimeMinutes: target.travelTimeMinutes,
            alertMinutes: target.alertMinutes,
            status: target.status,
          },
        });
        const storePatch: Record<string, unknown> = {};
        if (p.dateShiftDays) {
          storePatch.startDate = addDaysToDateKey(target.startDate, p.dateShiftDays);
          storePatch.endDate = addDaysToDateKey(target.endDate, p.dateShiftDays);
        }
        if (p.patch.calendarId !== undefined) storePatch.calendarId = p.patch.calendarId;
        if (p.patch.allDay !== undefined) storePatch.allDay = p.patch.allDay;
        if (p.patch.repeat !== undefined) storePatch.repeat = p.patch.repeat;
        if (p.patch.status !== undefined) storePatch.status = p.patch.status;
        if ('travelTimeMinutes' in p.patch) {
          storePatch.travelTimeMinutes = p.patch.travelTimeMinutes ?? undefined;
        }
        if ('alertMinutes' in p.patch) storePatch.alertMinutes = p.patch.alertMinutes;
        store.updateCalendarEvent(target.id, storePatch);
      }
      if (revertItems.length === 0) {
        return { ok: false, error: '所选日程均不存在' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_batch_update_calendar_events', items: revertItems },
      };
    }

    case 'batch_delete_calendar_events': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条日程' };
      }
      const removed = [];
      for (const it of selected) {
        const target = store.calendarEvents.find((ev) => ev.id === it.eventId);
        if (!target) continue;
        removed.push(structuredClone(target));
        store.removeCalendarEvent(target.id);
      }
      if (removed.length === 0) {
        return { ok: false, error: '所选日程均不存在' };
      }
      return {
        ok: true,
        undoData: { type: 'restore_calendar_events', items: removed },
      };
    }

    case 'add_calendar': {
      if (!store.addCalendar) {
        return { ok: false, error: '当前环境不支持新建日历分组' };
      }
      const p = action.payload;
      if (!p.name.trim()) {
        return { ok: false, error: '日历名称不能为空' };
      }
      const id = store.addCalendar(p.name.trim(), p.color);
      if (!id) {
        return { ok: false, error: '新建日历分组失败' };
      }
      if (
        store.updateCalendar &&
        (p.customColorHex ||
          p.groupName ||
          p.description ||
          p.ignoreAlerts !== undefined ||
          p.visible !== undefined)
      ) {
        store.updateCalendar(id, {
          ...(p.customColorHex ? { customColorHex: p.customColorHex } : {}),
          ...(p.groupName ? { groupName: p.groupName } : {}),
          ...(p.description ? { description: p.description } : {}),
          ...(p.ignoreAlerts !== undefined ? { ignoreAlerts: p.ignoreAlerts } : {}),
          ...(p.visible !== undefined ? { visible: p.visible } : {}),
        });
      }
      return { ok: true, undoData: { type: 'remove_created_calendar', id } };
    }

    case 'update_calendar': {
      if (!store.updateCalendar || !store.calendars) {
        return { ok: false, error: '当前环境不支持修改日历分组' };
      }
      const p = action.payload;
      const target = store.calendars.find((c) => c.id === p.calendarId);
      if (!target) {
        return { ok: false, error: '目标日历分组不存在' };
      }
      const previous = {
        name: target.name,
        color: target.color,
        visible: target.visible,
        groupName: target.groupName,
        description: target.description,
        ignoreAlerts: target.ignoreAlerts,
        customColorHex: target.customColorHex,
      };
      store.updateCalendar(target.id, {
        ...(p.patch.name !== undefined ? { name: p.patch.name } : {}),
        ...(p.patch.color !== undefined ? { color: p.patch.color } : {}),
        ...(p.patch.visible !== undefined ? { visible: p.patch.visible } : {}),
        ...('groupName' in p.patch ? { groupName: p.patch.groupName ?? undefined } : {}),
        ...('description' in p.patch ? { description: p.patch.description ?? undefined } : {}),
        ...(p.patch.ignoreAlerts !== undefined ? { ignoreAlerts: p.patch.ignoreAlerts } : {}),
        ...('customColorHex' in p.patch
          ? { customColorHex: p.patch.customColorHex ?? undefined }
          : {}),
      });
      return { ok: true, undoData: { type: 'revert_update_calendar', id: target.id, previous } };
    }

    case 'delete_calendar': {
      if (!store.removeCalendar || !store.calendars) {
        return { ok: false, error: '当前环境不支持删除日历分组' };
      }
      if (store.calendars.length <= 1) {
        return { ok: false, error: '至少需要保留 1 个日历分组' };
      }
      const idx = store.calendars.findIndex((c) => c.id === action.payload.calendarId);
      if (idx === -1) {
        return { ok: false, error: '目标日历分组不存在' };
      }
      const target = store.calendars[idx];
      const relatedEvents = store.calendarEvents
        .filter((ev) => ev.calendarId === target.id)
        .map((ev) => structuredClone(ev));
      store.removeCalendar(target.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_calendar',
          calendar: structuredClone(target),
          originalIndex: idx,
          events: relatedEvents,
        },
      };
    }

    case 'update_calendar_prefs': {
      if (!store.updateCalendarPrefs || !store.calendarPrefs) {
        return { ok: false, error: '当前环境不支持修改日历偏好' };
      }
      const p = action.payload.patch;
      const previous: Record<string, unknown> = {};
      for (const key of Object.keys(p) as Array<keyof typeof p>) {
        previous[key] = store.calendarPrefs[key];
      }
      store.updateCalendarPrefs(p);
      return { ok: true, undoData: { type: 'revert_update_calendar_prefs', previous } };
    }

    case 'refresh_calendar_subscriptions':
      return { ok: false, error: '订阅刷新需在确认卡片中异步拉取执行' };

    case 'reschedule_calendar_events': {
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持批量重排日程' };
      }
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条日程' };
      }
      const revertItems: Array<{ id: string; previous: Record<string, unknown> }> = [];
      for (const it of selected) {
        const target = store.calendarEvents.find((ev) => ev.id === it.eventId);
        if (!target) continue;
        revertItems.push({
          id: target.id,
          previous: {
            calendarId: target.calendarId,
            startDate: target.startDate,
            endDate: target.endDate,
            allDay: target.allDay,
            startTime: target.startTime,
            endTime: target.endTime,
          },
        });
        const nextAllDay = it.allDay ?? target.allDay;
        store.updateCalendarEvent(target.id, {
          startDate: it.startDate,
          endDate: it.endDate >= it.startDate ? it.endDate : it.startDate,
          allDay: nextAllDay,
          startTime: nextAllDay ? undefined : it.startTime ?? target.startTime ?? '09:00',
          endTime: nextAllDay ? undefined : it.endTime ?? target.endTime ?? '10:00',
          ...(it.calendarId ? { calendarId: it.calendarId } : {}),
        });
      }
      if (revertItems.length === 0) {
        return { ok: false, error: '所选日程均不存在' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_batch_update_calendar_events', items: revertItems },
      };
    }

    case 'plan_time_blocks': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 个时间块' };
      }
      const createdEventIds: string[] = [];
      const previousTodos: Array<{ id: string; dueDate?: string; dueTime?: string }> = [];
      for (const it of selected) {
        const id = store.addCalendarEvent({
          calendarId: it.calendarId,
          title: it.title.trim(),
          startDate: it.date,
          endDate: it.date,
          allDay: false,
          startTime: it.startTime,
          endTime: it.endTime,
          repeat: 'none',
          status: 'busy',
          notes: it.notes ?? '',
          ...(it.sourceType === 'todo' && it.sourceId ? { sourceTodoId: it.sourceId } : {}),
        });
        if (id) createdEventIds.push(id);
        if (it.sourceType === 'todo' && it.sourceId && it.syncTodoDue) {
          const todo = store.todos.find((td) => td.id === it.sourceId);
          if (todo) {
            previousTodos.push({ id: todo.id, dueDate: todo.dueDate, dueTime: todo.dueTime });
            store.updateTodo(todo.id, { dueDate: it.date, dueTime: it.startTime });
          }
        }
      }
      if (createdEventIds.length === 0) {
        return { ok: false, error: '时间块写入失败' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_plan_time_blocks', createdEventIds, previousTodos },
      };
    }

    case 'respond_calendar_notification': {
      if (!store.updateCalendarPrefs || !store.calendarPrefs) {
        return { ok: false, error: '当前环境不支持处理日历通知' };
      }
      const prevNotifs = structuredClone(store.calendarPrefs.notifications ?? []);
      const selectedIds = new Set(
        action.payload.items.filter((it) => it.selected).map((it) => it.notificationId)
      );
      if (selectedIds.size === 0) {
        return { ok: false, error: '请至少勾选 1 条通知' };
      }
      const nextNotifs =
        action.payload.action === 'clear_processed'
          ? prevNotifs.filter((n) => !selectedIds.has(n.id))
          : prevNotifs.map((n) =>
              selectedIds.has(n.id)
                ? {
                    ...n,
                    status: action.payload.action as Exclude<
                      typeof action.payload.action,
                      'clear_processed'
                    >,
                    respondedAt: Date.now(),
                  }
                : n
            );
      store.updateCalendarPrefs({ notifications: nextNotifs });
      return {
        ok: true,
        undoData: { type: 'revert_calendar_notifications', previous: prevNotifs },
      };
    }

    case 'manage_calendar_groups': {
      if (!store.updateCalendarPrefs || !store.calendarPrefs) {
        return { ok: false, error: '当前环境不支持管理日历分组' };
      }
      const prevGroups = [...(store.calendarPrefs.calendarGroups ?? [])];
      const prevCalNames = (store.calendars ?? []).map((c) => ({
        id: c.id,
        groupName: c.groupName,
      }));
      const { operation, name, newName } = action.payload;
      if (operation === 'add') {
        const nextGroups = Array.from(new Set([...prevGroups, name]));
        store.updateCalendarPrefs({ calendarGroups: nextGroups });
      } else if (operation === 'rename' && newName) {
        const nextGroups = prevGroups.map((g) => (g === name ? newName : g));
        if (!nextGroups.includes(newName)) nextGroups.push(newName);
        store.updateCalendarPrefs({ calendarGroups: nextGroups });
        if (store.updateCalendar) {
          for (const c of store.calendars ?? []) {
            if (c.groupName === name) {
              store.updateCalendar(c.id, { groupName: newName });
            }
          }
        }
      } else if (operation === 'delete') {
        const nextGroups = prevGroups.filter((g) => g !== name);
        store.updateCalendarPrefs({ calendarGroups: nextGroups });
        if (store.updateCalendar) {
          for (const c of store.calendars ?? []) {
            if (c.groupName === name) {
              store.updateCalendar(c.id, { groupName: undefined });
            }
          }
        }
      }
      return {
        ok: true,
        undoData: {
          type: 'revert_manage_calendar_groups',
          previousGroups: prevGroups,
          previousCalendarGroupNames: prevCalNames,
        },
      };
    }

    case 'focus_calendar': {
      if (typeof window !== 'undefined') {
        dispatchCalendarUiCommand({
          viewMode: action.payload.viewMode,
          dateKey: action.payload.dateKey,
          eventId: action.payload.eventId,
        });
        window.dispatchEvent(new CustomEvent('tabos:open-calendar'));
      }
      return { ok: true };
    }

    case 'update_calendar_widget': {
      const p = action.payload;
      const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标日历小组件不存在' };
      }
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的日历小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'calendar') {
          return { ok: false, error: '目标日历小组件不存在' };
        }
        const previous = {
          weekStartsOn: prevChild.weekStartsOn,
          viewType: prevChild.viewType,
        };
        const nextChild: CalendarWidgetData = {
          ...prevChild,
          ...(p.weekStartsOn !== undefined ? { weekStartsOn: p.weekStartsOn } : {}),
          ...(p.viewType !== undefined ? { viewType: p.viewType } : {}),
        };
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex ? nextChild : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'revert_update_calendar_widget',
            screenId: screen.id,
            itemId: item.id,
            stackIndex: p.stackIndex,
            previous,
          },
        };
      }
      if (item.data.type !== 'calendar' || !store.updateScreenItem) {
        return { ok: false, error: '目标日历小组件不存在' };
      }
      const previous = {
        weekStartsOn: item.data.weekStartsOn,
        viewType: item.data.viewType,
      };
      store.updateScreenItem(screen.id, item.id, {
        ...(p.weekStartsOn !== undefined ? { weekStartsOn: p.weekStartsOn } : {}),
        ...(p.viewType !== undefined ? { viewType: p.viewType } : {}),
      });
      return {
        ok: true,
        undoData: {
          type: 'revert_update_calendar_widget',
          screenId: screen.id,
          itemId: item.id,
          previous,
        },
      };
    }

    case 'export_calendar_ics': {
      const p = action.payload;
      const filtered = store.calendarEvents.filter((ev) => {
        if (p.calendarId && ev.calendarId !== p.calendarId) return false;
        if (p.startDate && ev.endDate < p.startDate) return false;
        if (p.endDate && ev.startDate > p.endDate) return false;
        return true;
      });
      if (filtered.length === 0) {
        return { ok: false, error: '当前筛选范围内没有可导出的日程' };
      }
      const icsContent = serializeEventsToICS(filtered, store.calendars ?? []);
      if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = p.filename || 'tabos-calendar.ics';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return { ok: true };
    }

    case 'remove_calendar_event_attachment': {
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持移除附件' };
      }
      const target = store.calendarEvents.find((ev) => ev.id === action.payload.eventId);
      if (!target || !target.attachments || target.attachments.length === 0) {
        return { ok: false, error: '目标日程或附件不存在' };
      }
      const previousAttachments = structuredClone(target.attachments);
      const nextAttachments = target.attachments.filter(
        (att) => att.id !== action.payload.attachmentId
      );
      if (nextAttachments.length === previousAttachments.length) {
        return { ok: false, error: '目标附件不存在' };
      }
      store.updateCalendarEvent(target.id, {
        attachments: nextAttachments.length > 0 ? nextAttachments : undefined,
      });
      return {
        ok: true,
        undoData: {
          type: 'restore_calendar_event_attachment',
          eventId: target.id,
          previousAttachments,
        },
      };
    }

    case 'subscribe_calendar':
      return { ok: false, error: '日历订阅需在确认卡片中异步拉取执行' };

    case 'add_todo': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '待办标题不能为空' };
      }
      const id = store.addTodo(p.title.trim(), p.text, {
        listId: p.listId,
        parentId: p.parentId,
        icon: p.icon,
        color: p.color,
        dueDate: p.dueDate || undefined,
        dueTime: p.dueDate && p.dueTime ? p.dueTime : undefined,
        priority: p.priority,
        flagged: p.flagged,
        repeat: p.repeat,
      });
      return id
        ? { ok: true, undoData: { type: 'remove_created_todo', id } }
        : { ok: false, error: '待办创建失败' };
    }

    case 'update_todo': {
      const p = action.payload;
      const target = store.todos.find((t) => t.id === p.todoId);
      if (!target) {
        return { ok: false, error: '目标待办不存在或已完成' };
      }
      const storePatch: Record<string, unknown> = {};
      if (p.patch.title !== undefined) storePatch.title = p.patch.title.trim() || target.title;
      if (p.patch.text !== undefined) storePatch.text = p.patch.text;
      if (p.patch.listId !== undefined) storePatch.listId = p.patch.listId;
      if ('parentId' in p.patch) storePatch.parentId = p.patch.parentId ?? undefined;
      if ('icon' in p.patch) storePatch.icon = p.patch.icon ?? undefined;
      if ('color' in p.patch) storePatch.color = p.patch.color ?? undefined;
      if ('dueDate' in p.patch) storePatch.dueDate = p.patch.dueDate ?? undefined;
      if ('dueTime' in p.patch) storePatch.dueTime = p.patch.dueTime ?? undefined;
      if (p.patch.priority !== undefined) storePatch.priority = p.patch.priority;
      if (p.patch.flagged !== undefined) storePatch.flagged = p.patch.flagged;
      if (p.patch.repeat !== undefined) storePatch.repeat = p.patch.repeat;
      store.updateTodo(target.id, storePatch);
      return {
        ok: true,
        undoData: {
          type: 'revert_update_todo',
          id: target.id,
          previous: {
            title: target.title,
            text: target.text,
            listId: target.listId,
            parentId: target.parentId,
            icon: target.icon,
            color: target.color,
            dueDate: target.dueDate,
            dueTime: target.dueTime,
            priority: target.priority ?? 'none',
            flagged: Boolean(target.flagged),
            repeat: target.repeat ?? 'none',
            repeatAnchorDay: target.repeatAnchorDay,
          },
        },
      };
    }

    case 'batch_update_todos': {
      const p = action.payload;
      const selected = p.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条待办' };
      }
      const storePatch: Record<string, unknown> = {};
      if (p.patch.listId !== undefined) storePatch.listId = p.patch.listId;
      if ('icon' in p.patch) storePatch.icon = p.patch.icon ?? undefined;
      if ('color' in p.patch) storePatch.color = p.patch.color ?? undefined;
      if ('dueDate' in p.patch) storePatch.dueDate = p.patch.dueDate ?? undefined;
      if ('dueTime' in p.patch) storePatch.dueTime = p.patch.dueTime ?? undefined;
      if (p.patch.priority !== undefined) storePatch.priority = p.patch.priority;
      if (p.patch.flagged !== undefined) storePatch.flagged = p.patch.flagged;
      if (p.patch.repeat !== undefined) storePatch.repeat = p.patch.repeat;

      const revertItems: Array<{
        id: string;
        previous: Record<string, unknown>;
      }> = [];
      const todayKey = getLocalDateKey();
      for (const it of selected) {
        const target = store.todos.find((t) => t.id === it.todoId);
        if (!target) continue;
        revertItems.push({
          id: target.id,
          previous: {
            listId: target.listId,
            icon: target.icon,
            color: target.color,
            dueDate: target.dueDate,
            dueTime: target.dueTime,
            priority: target.priority ?? 'none',
            flagged: Boolean(target.flagged),
            repeat: target.repeat ?? 'none',
            repeatAnchorDay: target.repeatAnchorDay,
          },
        });
        const itemPatch: Record<string, unknown> = { ...storePatch };
        if (p.dateShiftDays && !('dueDate' in p.patch)) {
          if (target.dueDate && DATE_RE.test(target.dueDate)) {
            itemPatch.dueDate = addDaysToDateKey(target.dueDate, p.dateShiftDays);
          } else {
            itemPatch.dueDate = addDaysToDateKey(todayKey, p.dateShiftDays);
          }
        }
        const effectiveDueDate =
          'dueDate' in itemPatch ? (itemPatch.dueDate as string | undefined) : target.dueDate;
        if (
          'dueTime' in p.patch &&
          p.patch.dueTime &&
          !effectiveDueDate
        ) {
          itemPatch.dueDate = todayKey;
        }
        store.updateTodo(target.id, itemPatch);
      }
      if (revertItems.length === 0) {
        return { ok: false, error: '所选待办均不存在或已完成' };
      }
      return {
        ok: true,
        undoData: {
          type: 'revert_batch_update_todos',
          items: revertItems,
        },
      };
    }

    case 'batch_delete_todos': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条待办' };
      }
      const removedMap = new Map<string, typeof store.todos[number]>();
      for (const it of selected) {
        const target = store.todos.find((t) => t.id === it.todoId);
        if (!target) continue;
        removedMap.set(target.id, structuredClone(target));
        for (const child of store.todos) {
          if (child.parentId === target.id) {
            removedMap.set(child.id, structuredClone(child));
          }
        }
      }
      if (removedMap.size === 0) {
        return { ok: false, error: '所选待办均不存在或已完成' };
      }
      for (const it of selected) {
        if (removedMap.has(it.todoId)) {
          store.removeTodo(it.todoId);
        }
      }
      return {
        ok: true,
        undoData: { type: 'restore_todos', items: Array.from(removedMap.values()) },
      };
    }

    case 'reschedule_todos': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条待办' };
      }
      const todayKey = getLocalDateKey();
      const revertItems: Array<{ id: string; previous: Record<string, unknown> }> = [];
      for (const it of selected) {
        const target = store.todos.find((t) => t.id === it.todoId);
        if (!target) continue;
        revertItems.push({
          id: target.id,
          previous: {
            listId: target.listId,
            dueDate: target.dueDate,
            dueTime: target.dueTime,
            priority: target.priority ?? 'none',
            flagged: Boolean(target.flagged),
            repeat: target.repeat ?? 'none',
            repeatAnchorDay: target.repeatAnchorDay,
          },
        });
        const patch: Record<string, unknown> = {};
        if ('dueDate' in it) patch.dueDate = it.dueDate ?? undefined;
        if ('dueTime' in it) patch.dueTime = it.dueTime ?? undefined;
        if (it.listId !== undefined) patch.listId = it.listId;
        if (it.priority !== undefined) patch.priority = it.priority;
        if (it.flagged !== undefined) patch.flagged = it.flagged;
        const effectiveDueDate =
          'dueDate' in patch ? (patch.dueDate as string | undefined) : target.dueDate;
        if ('dueTime' in it && it.dueTime && !effectiveDueDate) {
          patch.dueDate = todayKey;
        }
        store.updateTodo(target.id, patch);
      }
      if (revertItems.length === 0) {
        return { ok: false, error: '所选待办均不存在或已完成' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_batch_update_todos', items: revertItems },
      };
    }

    case 'duplicate_todo': {
      const p = action.payload;
      const source = store.todos.find((t) => t.id === p.sourceTodoId);
      if (!source) {
        return { ok: false, error: '源待办不存在或已完成' };
      }
      const createdIds: string[] = [];
      const newDueDate = p.dueDate ?? source.dueDate;
      const newId = store.addTodo(p.title.trim() || `${source.title} 副本`, source.text ?? '', {
        listId: p.listId ?? source.listId,
        icon: source.icon,
        color: source.color,
        dueDate: newDueDate,
        dueTime: newDueDate ? p.dueTime ?? source.dueTime : undefined,
        priority: source.priority ?? 'none',
        flagged: Boolean(source.flagged),
        repeat: source.repeat ?? 'none',
      });
      if (!newId) {
        return { ok: false, error: '复制待办失败' };
      }
      createdIds.push(newId);
      if (p.includeSubtasks !== false) {
        const children = store.todos.filter((c) => c.parentId === source.id);
        for (const child of children) {
          const childId = store.addTodo(child.title, child.text ?? '', {
            listId: p.listId ?? source.listId,
            parentId: newId,
            icon: child.icon,
            color: child.color,
            dueDate: child.dueDate,
            dueTime: child.dueDate ? child.dueTime : undefined,
            priority: child.priority ?? 'none',
            flagged: Boolean(child.flagged),
            repeat: child.repeat ?? 'none',
          });
          if (childId) createdIds.push(childId);
        }
      }
      return {
        ok: true,
        undoData:
          createdIds.length === 1
            ? { type: 'remove_created_todo', id: createdIds[0] }
            : { type: 'remove_created_todos', ids: createdIds },
      };
    }

    case 'reorder_todos': {
      if (!store.reorderTodos) {
        return { ok: false, error: '当前环境不支持调整待办排序' };
      }
      const p = action.payload;
      const fromIdx = store.todos.findIndex((t) => t.id === p.fromId);
      const toIdx = store.todos.findIndex((t) => t.id === p.toId);
      if (fromIdx === -1 || toIdx === -1) {
        return { ok: false, error: '目标待办不存在或已完成' };
      }
      const previousTodos = store.todos.map((t) => ({ ...t }));
      store.reorderTodos(p.fromId, p.toId);
      return {
        ok: true,
        undoData: { type: 'revert_reorder_todos', previousTodos },
      };
    }

    case 'focus_todo': {
      if (typeof window !== 'undefined') {
        const p = action.payload;
        dispatchTodoUiCommand({
          nav:
            p.navKind === 'completed'
              ? { kind: 'completed' }
              : p.navKind === 'list' && p.listId
              ? { kind: 'list', listId: p.listId }
              : p.navKind === 'smart' && p.smartView
              ? { kind: 'smart', smartView: p.smartView }
              : undefined,
          todoId: p.todoId,
          searchQuery: p.searchQuery,
        });
        window.dispatchEvent(new CustomEvent('tabos:open-reminders'));
      }
      return { ok: true };
    }

    case 'update_todo_widget': {
      const p = action.payload;
      const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标提醒事项小组件不存在' };
      }
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的提醒事项小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'todo') {
          return { ok: false, error: '目标提醒事项小组件不存在' };
        }
        const previous = {
          filterMode: prevChild.filterMode,
          smartView: prevChild.smartView,
          listId: prevChild.listId,
        };
        const nextChild: TodoWidgetData =
          p.filterMode === 'list'
            ? { ...prevChild, filterMode: 'list', listId: p.listId }
            : { ...prevChild, filterMode: 'smart', smartView: p.smartView ?? 'all', listId: undefined };
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex ? nextChild : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'revert_update_todo_widget',
            screenId: screen.id,
            itemId: item.id,
            stackIndex: p.stackIndex,
            previous,
          },
        };
      }
      if (item.data.type !== 'todo' || !store.updateScreenItem) {
        return { ok: false, error: '目标提醒事项小组件不存在' };
      }
      const previous = {
        filterMode: item.data.filterMode,
        smartView: item.data.smartView,
        listId: item.data.listId,
      };
      store.updateScreenItem(
        screen.id,
        item.id,
        p.filterMode === 'list'
          ? { filterMode: 'list', listId: p.listId }
          : { filterMode: 'smart', smartView: p.smartView ?? 'all', listId: undefined }
      );
      return {
        ok: true,
        undoData: {
          type: 'revert_update_todo_widget',
          screenId: screen.id,
          itemId: item.id,
          previous,
        },
      };
    }

    case 'batch_complete_todos': {
      const p = action.payload;
      const selected = p.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 条待办' };
      }
      const entries: Array<{
        originalTodo: typeof store.todos[number];
        childTodos: typeof store.todos;
        isRepeat: boolean;
        historyIds: string[];
      }> = [];
      for (const it of selected) {
        const currentStore = getLatestStore ? getLatestStore() : store;
        const target = currentStore.todos.find((t) => t.id === it.todoId);
        if (!target) continue;
        const childTodos = !target.parentId
          ? currentStore.todos.filter((t) => t.parentId === target.id).map((c) => ({ ...c }))
          : [];
        const isRepeat = Boolean(target.repeat && target.repeat !== 'none' && target.dueDate);
        const prevHistoryIds = new Set(currentStore.todosHistory.map((h) => h.id));
        const originalTodo = { ...target };
        store.completeTodo(target.id);
        const latestHistory = (getLatestStore ? getLatestStore() : store).todosHistory ?? [];
        const createdHistoryIds = latestHistory
          .filter((h) => !prevHistoryIds.has(h.id))
          .map((h) => h.id);
        entries.push({ originalTodo, childTodos, isRepeat, historyIds: createdHistoryIds });
      }
      if (entries.length === 0) {
        return { ok: false, error: '所选待办均不存在或已完成' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_batch_complete_todos', entries },
      };
    }

    case 'add_todo_list': {
      if (!store.addTodoList) {
        return { ok: false, error: '当前环境不支持新建待办清单' };
      }
      const p = action.payload;
      if (!p.name.trim()) {
        return { ok: false, error: '清单名称不能为空' };
      }
      const id = store.addTodoList(p.name.trim(), p.color, p.icon);
      return id
        ? { ok: true, undoData: { type: 'remove_created_todo_list', id } }
        : { ok: false, error: '新建清单失败' };
    }

    case 'update_todo_list': {
      if (!store.editTodoList) {
        return { ok: false, error: '当前环境不支持修改待办清单' };
      }
      const p = action.payload;
      const target = (store.todoLists ?? []).find((l) => l.id === p.listId);
      if (!target) {
        return { ok: false, error: '目标清单不存在' };
      }
      const previous = { name: target.name, color: target.color, icon: target.icon };
      store.editTodoList(target.id, {
        ...(p.name !== undefined ? { name: p.name } : {}),
        ...(p.color !== undefined ? { color: p.color } : {}),
        ...(p.icon !== undefined ? { icon: p.icon } : {}),
      });
      return {
        ok: true,
        undoData: { type: 'revert_update_todo_list', id: target.id, previous },
      };
    }

    case 'delete_todo_list': {
      if (!store.removeTodoList || !store.todoLists) {
        return { ok: false, error: '当前环境不支持删除待办清单' };
      }
      if (store.todoLists.length <= 1) {
        return { ok: false, error: '至少需要保留 1 个待办清单' };
      }
      const idx = store.todoLists.findIndex((l) => l.id === action.payload.listId);
      if (idx === -1) {
        return { ok: false, error: '目标清单不存在' };
      }
      const target = store.todoLists[idx];
      const todoListIds = store.todos
        .filter((t) => t.listId === target.id)
        .map((t) => ({ id: t.id, listId: t.listId }));
      const historyListIds = store.todosHistory
        .filter((t) => t.listId === target.id)
        .map((t) => ({ id: t.id, listId: t.listId }));
      const screenWidgets: Array<{
        screenId: string;
        itemId: string;
        stackIndex?: number;
        filterMode?: 'smart' | 'list';
        smartView?: 'today' | 'scheduled' | 'all' | 'flagged';
        listId?: string;
      }> = [];
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          if (
            it.data.type === 'todo' &&
            it.data.filterMode === 'list' &&
            it.data.listId === target.id
          ) {
            screenWidgets.push({
              screenId: sc.id,
              itemId: it.id,
              filterMode: it.data.filterMode,
              smartView: it.data.smartView,
              listId: it.data.listId,
            });
          } else if (it.data.type === 'stack') {
            it.data.items.forEach((sub, stackIndex) => {
              if (
                sub.type === 'todo' &&
                sub.filterMode === 'list' &&
                sub.listId === target.id
              ) {
                screenWidgets.push({
                  screenId: sc.id,
                  itemId: it.id,
                  stackIndex,
                  filterMode: sub.filterMode,
                  smartView: sub.smartView,
                  listId: sub.listId,
                });
              }
            });
          }
        }
      }
      store.removeTodoList(target.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_todo_list',
          list: { ...target },
          originalIndex: idx,
          todoListIds,
          historyListIds,
          screenWidgets,
        },
      };
    }

    case 'delete_todo_history': {
      const target = store.todosHistory.find((h) => h.id === action.payload.historyId);
      if (!target) {
        return { ok: false, error: '目标已完成记录不存在' };
      }
      store.removeTodoHistory(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_todo_history_items', items: [{ ...target }] },
      };
    }

    case 'clear_todo_history': {
      if (!store.clearTodoHistory) {
        return { ok: false, error: '当前环境不支持清空已完成历史' };
      }
      const listId = action.payload.listId;
      const lists = store.todoLists ?? [];
      const removed = listId
        ? store.todosHistory.filter((t) => resolveItemListId(t, lists) === listId)
        : store.todosHistory.slice();
      if (removed.length === 0) {
        return { ok: false, error: '没有可清空的已完成记录' };
      }
      store.clearTodoHistory(listId);
      return {
        ok: true,
        undoData: {
          type: 'restore_todo_history_items',
          items: removed.map((r) => ({ ...r })),
        },
      };
    }

    case 'complete_todo': {
      const target = store.todos.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '该待办已完成或不存在' };
      }
      const childTodos = !target.parentId
        ? store.todos.filter((t) => t.parentId === target.id).map((c) => ({ ...c }))
        : [];
      const isRepeat = Boolean(target.repeat && target.repeat !== 'none' && target.dueDate);
      const prevHistoryIds = new Set(store.todosHistory.map((h) => h.id));
      const originalTodo = { ...target };
      store.completeTodo(action.payload.todoId);
      const latestHistory = (getLatestStore ? getLatestStore() : store).todosHistory ?? [];
      const createdHistoryIds = latestHistory
        .filter((h) => !prevHistoryIds.has(h.id))
        .map((h) => h.id);
      return {
        ok: true,
        undoData: {
          type: 'revert_complete_todo',
          originalTodo,
          childTodos,
          isRepeat,
          historyIds: createdHistoryIds,
        },
      };
    }

    case 'uncomplete_todo': {
      const target = store.todosHistory.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '该已完成待办不存在' };
      }
      const historyItem = { ...target };
      store.uncompleteTodo(target.id);
      return {
        ok: true,
        undoData: { type: 'revert_uncomplete_todo', historyItem },
      };
    }

    case 'add_note': {
      const p = action.payload;
      if (!p.text.trim()) {
        return { ok: false, error: '备忘录内容不能为空' };
      }
      const built = buildNoteContentFromInput(p.text.trim(), p.format ?? 'auto');
      const id = store.addNote(built.text, {
        ...(p.folderId ? { folderId: p.folderId } : {}),
        bodyHtml: built.bodyHtml,
      });
      if (!id) return { ok: false, error: '备忘录创建失败' };
      if (p.pinned && store.updateNote) {
        store.updateNote(id, { pinned: true });
      }
      return { ok: true, undoData: { type: 'remove_created_note', id } };
    }

    case 'update_note': {
      if (!store.updateNote) {
        return { ok: false, error: '当前环境不支持修改备忘录' };
      }
      const p = action.payload;
      const target = store.notes.find((n) => n.id === p.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const previous = {
        text: target.text,
        bodyHtml: target.bodyHtml,
        folderId: target.folderId,
        pinned: target.pinned,
        deletedAt: target.deletedAt,
      };
      const patch: Record<string, unknown> = {};
      if (p.text !== undefined && p.text.trim()) {
        const built = buildNoteContentFromInput(p.text.trim(), p.format ?? 'auto');
        patch.text = built.text;
        patch.bodyHtml = built.bodyHtml;
      }
      if (p.folderId !== undefined) patch.folderId = p.folderId;
      if (p.pinned !== undefined) patch.pinned = p.pinned;
      store.updateNote(target.id, patch);
      return {
        ok: true,
        undoData: { type: 'revert_update_note', id: target.id, previous },
      };
    }

    case 'append_note': {
      if (!store.editNote && !store.updateNote) {
        return { ok: false, error: '当前环境不支持追加备忘录内容' };
      }
      const p = action.payload;
      const target = store.notes.find((n) => n.id === p.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const previous = {
        text: target.text,
        bodyHtml: target.bodyHtml,
        folderId: target.folderId,
        pinned: target.pinned,
        deletedAt: target.deletedAt,
      };
      const appended = appendContentToNote(target, p.content, p.format ?? 'auto');
      if (store.editNote) {
        store.editNote(target.id, appended.text, appended.bodyHtml);
      } else {
        store.updateNote!(target.id, { text: appended.text, bodyHtml: appended.bodyHtml });
      }
      return {
        ok: true,
        undoData: { type: 'revert_update_note', id: target.id, previous },
      };
    }

    case 'toggle_checklist_item': {
      if (!store.editNote && !store.updateNote) {
        return { ok: false, error: '当前环境不支持更新清单项' };
      }
      const p = action.payload;
      const target = store.notes.find((n) => n.id === p.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const toggled = toggleChecklistItemInNote(target, {
        index: p.itemIndex,
        text: p.itemText,
        checked: p.nextChecked,
      });
      if (!toggled) {
        return { ok: false, error: '未找到对应的清单项' };
      }
      const previous = {
        text: target.text,
        bodyHtml: target.bodyHtml,
        folderId: target.folderId,
        pinned: target.pinned,
        deletedAt: target.deletedAt,
      };
      if (store.editNote) {
        store.editNote(target.id, toggled.text, toggled.bodyHtml);
      } else {
        store.updateNote!(target.id, { text: toggled.text, bodyHtml: toggled.bodyHtml });
      }
      return {
        ok: true,
        undoData: { type: 'revert_update_note', id: target.id, previous },
      };
    }

    case 'move_note': {
      const p = action.payload;
      const target = store.notes.find((n) => n.id === p.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const previous = {
        text: target.text,
        bodyHtml: target.bodyHtml,
        folderId: target.folderId,
        pinned: target.pinned,
        deletedAt: target.deletedAt,
      };
      if (store.moveNoteToFolder) {
        store.moveNoteToFolder(target.id, p.targetFolderId);
      } else if (store.updateNote) {
        store.updateNote(target.id, { folderId: p.targetFolderId, deletedAt: null });
      } else {
        return { ok: false, error: '当前环境不支持移动备忘录' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_update_note', id: target.id, previous },
      };
    }

    case 'pin_note': {
      const p = action.payload;
      const target = store.notes.find((n) => n.id === p.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const previous = {
        text: target.text,
        bodyHtml: target.bodyHtml,
        folderId: target.folderId,
        pinned: target.pinned,
        deletedAt: target.deletedAt,
      };
      if (store.updateNote) {
        store.updateNote(target.id, { pinned: p.pinned });
      } else if (store.toggleNotePin) {
        if (Boolean(target.pinned) !== p.pinned) {
          store.toggleNotePin(target.id);
        }
      } else {
        return { ok: false, error: '当前环境不支持置顶备忘录' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_update_note', id: target.id, previous },
      };
    }

    case 'duplicate_note': {
      if (!store.duplicateNote) {
        return { ok: false, error: '当前环境不支持复制备忘录' };
      }
      const target = store.notes.find((n) => n.id === action.payload.sourceNoteId);
      if (!target) {
        return { ok: false, error: '源备忘录不存在' };
      }
      const newId = store.duplicateNote(target.id);
      return newId
        ? { ok: true, undoData: { type: 'remove_created_note', id: newId } }
        : { ok: false, error: '复制备忘录失败' };
    }

    case 'restore_note': {
      const target = store.notes.find((n) => n.id === action.payload.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const previous = {
        text: target.text,
        bodyHtml: target.bodyHtml,
        folderId: target.folderId,
        pinned: target.pinned,
        deletedAt: target.deletedAt,
      };
      if (store.restoreDeletedNote) {
        store.restoreDeletedNote(target.id);
      } else if (store.updateNote) {
        store.updateNote(target.id, { deletedAt: null });
      } else {
        return { ok: false, error: '当前环境不支持恢复备忘录' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_update_note', id: target.id, previous },
      };
    }

    case 'permanently_delete_note': {
      const target = store.notes.find((n) => n.id === action.payload.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      const snapshotItem = structuredClone(target);
      if (store.permanentlyDeleteNote) {
        store.permanentlyDeleteNote(target.id);
      } else {
        store.removeNote(target.id);
      }
      return {
        ok: true,
        undoData: { type: 'restore_notes', items: [snapshotItem] },
      };
    }

    case 'empty_notes_trash': {
      const trashed = store.notes.filter((n) => Boolean(n.deletedAt)).map((n) => structuredClone(n));
      if (trashed.length === 0) {
        return { ok: false, error: '回收站已经是空的' };
      }
      if (store.emptyTrashNotes) {
        store.emptyTrashNotes();
      } else {
        for (const item of trashed) store.removeNote(item.id);
      }
      return {
        ok: true,
        undoData: { type: 'restore_notes', items: trashed },
      };
    }

    case 'add_note_folder': {
      if (!store.addNoteFolder) {
        return { ok: false, error: '当前环境不支持新建备忘录文件夹' };
      }
      const id = store.addNoteFolder(action.payload.name.trim());
      return id
        ? { ok: true, undoData: { type: 'remove_created_note_folder', id } }
        : { ok: false, error: '新建文件夹失败' };
    }

    case 'rename_note_folder': {
      if (!store.renameNoteFolder) {
        return { ok: false, error: '当前环境不支持重命名文件夹' };
      }
      const target = (store.noteFolders ?? []).find((f) => f.id === action.payload.folderId);
      if (!target) {
        return { ok: false, error: '目标文件夹不存在' };
      }
      store.renameNoteFolder(target.id, action.payload.newName.trim());
      return {
        ok: true,
        undoData: {
          type: 'revert_rename_note_folder',
          id: target.id,
          previousName: target.name,
        },
      };
    }

    case 'delete_note_folder': {
      if (!store.removeNoteFolder || !store.noteFolders) {
        return { ok: false, error: '当前环境不支持删除文件夹' };
      }
      const idx = store.noteFolders.findIndex((f) => f.id === action.payload.folderId);
      if (idx === -1) {
        return { ok: false, error: '目标文件夹不存在' };
      }
      const target = store.noteFolders[idx];
      const affectedNotes = store.notes
        .filter((n) => n.folderId === target.id)
        .map((n) => ({
          id: n.id,
          folderId: n.folderId,
          deletedAt: n.deletedAt,
          pinned: n.pinned,
        }));
      store.removeNoteFolder(target.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_note_folder',
          folder: { ...target },
          originalIndex: idx,
          affectedNotes,
        },
      };
    }

    case 'batch_move_notes': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 篇备忘录' };
      }
      const revertItems: Array<{
        id: string;
        previous: Pick<typeof store.notes[number], 'folderId' | 'pinned' | 'deletedAt'>;
      }> = [];
      for (const it of selected) {
        const target = store.notes.find((n) => n.id === it.noteId);
        if (!target) continue;
        revertItems.push({
          id: target.id,
          previous: {
            folderId: target.folderId,
            pinned: target.pinned,
            deletedAt: target.deletedAt,
          },
        });
        if (store.moveNoteToFolder) {
          store.moveNoteToFolder(target.id, action.payload.targetFolderId);
        } else if (store.updateNote) {
          store.updateNote(target.id, {
            folderId: action.payload.targetFolderId,
            deletedAt: null,
          });
        }
      }
      if (revertItems.length === 0) {
        return { ok: false, error: '所选备忘录均不存在' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_batch_update_notes', items: revertItems },
      };
    }

    case 'batch_delete_notes': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 篇备忘录' };
      }
      const revertItems: Array<{
        id: string;
        previous: Pick<typeof store.notes[number], 'folderId' | 'pinned' | 'deletedAt'>;
      }> = [];
      const fallbackRemoved = [];
      for (const it of selected) {
        const target = store.notes.find((n) => n.id === it.noteId);
        if (!target) continue;
        if (store.softDeleteNote) {
          revertItems.push({
            id: target.id,
            previous: {
              folderId: target.folderId,
              pinned: target.pinned,
              deletedAt: target.deletedAt,
            },
          });
          store.softDeleteNote(target.id);
        } else if (store.updateNote) {
          revertItems.push({
            id: target.id,
            previous: {
              folderId: target.folderId,
              pinned: target.pinned,
              deletedAt: target.deletedAt,
            },
          });
          store.updateNote(target.id, { deletedAt: Date.now(), pinned: false });
        } else {
          fallbackRemoved.push(structuredClone(target));
          store.removeNote(target.id);
        }
      }
      if (revertItems.length === 0 && fallbackRemoved.length === 0) {
        return { ok: false, error: '所选备忘录均不存在' };
      }
      return {
        ok: true,
        undoData:
          fallbackRemoved.length > 0
            ? { type: 'restore_notes', items: fallbackRemoved }
            : { type: 'revert_batch_update_notes', items: revertItems },
      };
    }

    case 'batch_pin_notes': {
      const selected = action.payload.items.filter((it) => it.selected);
      if (selected.length === 0) {
        return { ok: false, error: '请至少勾选 1 篇备忘录' };
      }
      const revertItems: Array<{
        id: string;
        previous: Pick<typeof store.notes[number], 'folderId' | 'pinned' | 'deletedAt'>;
      }> = [];
      for (const it of selected) {
        const target = store.notes.find((n) => n.id === it.noteId);
        if (!target) continue;
        revertItems.push({
          id: target.id,
          previous: {
            folderId: target.folderId,
            pinned: target.pinned,
            deletedAt: target.deletedAt,
          },
        });
        if (store.updateNote) {
          store.updateNote(target.id, { pinned: action.payload.pinned });
        } else if (store.toggleNotePin && Boolean(target.pinned) !== action.payload.pinned) {
          store.toggleNotePin(target.id);
        }
      }
      if (revertItems.length === 0) {
        return { ok: false, error: '所选备忘录均不存在' };
      }
      return {
        ok: true,
        undoData: { type: 'revert_batch_update_notes', items: revertItems },
      };
    }

    case 'pin_note_to_widget': {
      const p = action.payload;
      if (!p.screenId || !p.itemId) {
        return { ok: false, error: '未找到桌面备忘录小组件' };
      }
      const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标备忘录小组件不存在' };
      }
      const nextPatch: Partial<NotepadWidgetData> = p.unpin
        ? { pinnedNoteId: undefined, viewType: 'open' }
        : { pinnedNoteId: p.noteId, viewType: 'closed' };

      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的备忘录小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'notepad') {
          return { ok: false, error: '目标备忘录小组件不存在' };
        }
        const undoData: AiActionUndoData = {
          type: 'revert_pin_note_to_widget',
          screenId: screen.id,
          itemId: item.id,
          stackIndex: p.stackIndex,
          previousPinnedNoteId: prevChild.pinnedNoteId,
          previousViewType: prevChild.viewType,
        };
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex && child.type === 'notepad'
            ? { ...child, ...nextPatch }
            : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true, undoData };
      }

      if (item.data.type !== 'notepad' || !store.updateScreenItem) {
        return { ok: false, error: '目标备忘录小组件不存在' };
      }
      const undoData: AiActionUndoData = {
        type: 'revert_pin_note_to_widget',
        screenId: screen.id,
        itemId: item.id,
        previousPinnedNoteId: item.data.pinnedNoteId,
        previousViewType: item.data.viewType,
      };
      store.updateScreenItem(screen.id, item.id, nextPatch);
      return { ok: true, undoData };
    }

    case 'add_habit': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '习惯名称不能为空' };
      }
      const id = store.addHabit({
        title: p.title.trim(),
        description: p.description.trim(),
        icon: p.icon || './static/images/habit-icons/1.png',
        color: p.color || '#007aff',
        timeframe: p.timeframe,
        dayPeriod: p.dayPeriod,
        weekDays: p.weekDays,
        monthDays: p.monthDays,
        reminders: [],
        completedDates: [],
      });
      return {
        ok: true,
        undoData: id ? { type: 'remove_created_habit', id } : undefined,
      };
    }

    case 'checkin_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const alreadyDone = (target.completedDates ?? []).includes(action.payload.dateKey);
      if (!alreadyDone) {
        store.toggleHabitCheckIn(target.id, action.payload.dateKey);
      }
      return {
        ok: true,
        undoData: {
          type: 'toggle_habit_checkin',
          habitId: target.id,
          dateKey: action.payload.dateKey,
          changed: !alreadyDone,
        },
      };
    }

    case 'uncheckin_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const alreadyDone = (target.completedDates ?? []).includes(action.payload.dateKey);
      if (alreadyDone) {
        store.toggleHabitCheckIn(target.id, action.payload.dateKey);
      }
      return {
        ok: true,
        undoData: {
          type: 'toggle_habit_checkin',
          habitId: target.id,
          dateKey: action.payload.dateKey,
          changed: alreadyDone,
        },
      };
    }

    case 'delete_todo': {
      const target = store.todos.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '目标待办不存在' };
      }
      const snapshotItems = store.todos
        .filter((t) => t.id === target.id || t.parentId === target.id)
        .map((t) => ({ ...t }));
      store.removeTodo(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_todos', items: snapshotItems },
      };
    }

    case 'delete_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const snapshotHabit = {
        ...target,
        completedDates: [...(target.completedDates ?? [])],
        weekDays: [...(target.weekDays ?? [])],
        monthDays: [...(target.monthDays ?? [])],
        reminders: [...(target.reminders ?? [])],
      };
      store.removeHabit(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_habits', items: [snapshotHabit] },
      };
    }

    case 'delete_note': {
      const target = store.notes.find((n) => n.id === action.payload.noteId);
      if (!target) {
        return { ok: false, error: '目标备忘录不存在' };
      }
      if (action.payload.permanent) {
        const snapshotItem = structuredClone(target);
        if (store.permanentlyDeleteNote) store.permanentlyDeleteNote(target.id);
        else store.removeNote(target.id);
        return {
          ok: true,
          undoData: { type: 'restore_notes', items: [snapshotItem] },
        };
      }
      if (store.softDeleteNote) {
        const previous = {
          text: target.text,
          bodyHtml: target.bodyHtml,
          folderId: target.folderId,
          pinned: target.pinned,
          deletedAt: target.deletedAt,
        };
        store.softDeleteNote(target.id);
        return {
          ok: true,
          undoData: { type: 'revert_update_note', id: target.id, previous },
        };
      }
      const snapshotItem = structuredClone(target);
      store.removeNote(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_notes', items: [snapshotItem] },
      };
    }

    case 'delete_calendar_event': {
      const target = store.calendarEvents.find((ev) => ev.id === action.payload.eventId);
      if (!target) {
        return { ok: false, error: '目标日程不存在' };
      }
      const { scope, occurrenceDate } = action.payload;
      if (
        store.updateCalendarEvent &&
        (scope === 'single' || scope === 'future') &&
        occurrenceDate &&
        (target.repeat ?? 'none') !== 'none'
      ) {
        const previous = {
          repeatUntil: target.repeatUntil,
          excludedDates: target.excludedDates ? [...target.excludedDates] : undefined,
        };
        if (scope === 'single') {
          const nextExcluded = Array.from(
            new Set([...(target.excludedDates ?? []), occurrenceDate])
          ).sort();
          store.updateCalendarEvent(target.id, { excludedDates: nextExcluded });
          return {
            ok: true,
            undoData: {
              type: 'revert_scoped_calendar_event',
              originalEventId: target.id,
              previous,
              createdEventIds: [],
            },
          };
        }
        const prevUntil = addDaysToDateKey(occurrenceDate, -1);
        if (prevUntil < target.startDate) {
          store.removeCalendarEvent(target.id);
          return {
            ok: true,
            undoData: { type: 'restore_calendar_events', items: [structuredClone(target)] },
          };
        }
        store.updateCalendarEvent(target.id, { repeatUntil: prevUntil });
        return {
          ok: true,
          undoData: {
            type: 'revert_scoped_calendar_event',
            originalEventId: target.id,
            previous,
            createdEventIds: [],
          },
        };
      }
      store.removeCalendarEvent(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_calendar_events', items: [structuredClone(target)] },
      };
    }

    case 'add_countdown': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '倒数日标题不能为空' };
      }
      const cleanTitle = p.title.trim();
      const accentColor = normalizeHexColor(p.accentColor, '#007aff');

      if (p.mode !== 'timer') {
        const targetDate = DATE_RE.test(p.targetDate) ? p.targetDate : getLocalDateKey();
        const repeat: 'none' | 'yearly' = p.repeat === 'yearly' ? 'yearly' : 'none';
        if (store.addCountdownItem) {
          const createdId = store.addCountdownItem({
            title: cleanTitle,
            targetDate,
            accentColor,
            repeat,
          });
          if (!createdId) {
            return { ok: false, error: '倒数日添加失败' };
          }
          if (p.pinToDesktop && store.addItemToActiveScreen) {
            const carouselPatches: Array<{
              screenId: string;
              itemId: string;
              stackIndex?: number;
              previousData: CountdownWidgetData;
            }> = [];
            const latestForExclude = getLatestStore ? getLatestStore() : store;
            const currentCountdowns = collectCountdownWidgets(latestForExclude.screens ?? []);
            for (const cw of currentCountdowns) {
              if (cw.data.mode !== 'date' || cw.data.pinnedDateId) continue;
              const prevExcluded = Array.isArray(cw.data.excludedDateIds)
                ? cw.data.excludedDateIds
                : [];
              if (prevExcluded.includes(createdId)) continue;
              const nextExcluded = [...prevExcluded, createdId];
              const sc = (latestForExclude.screens ?? []).find((s) => s.id === cw.screenId);
              const it = sc?.layout.find((l) => l.id === cw.itemId);
              if (!sc || !it) continue;
              if (typeof cw.stackIndex === 'number') {
                if (it.data.type !== 'stack' || !store.commitGridLayout) continue;
                carouselPatches.push({
                  screenId: sc.id,
                  itemId: it.id,
                  stackIndex: cw.stackIndex,
                  previousData: structuredClone(cw.data),
                });
                const nextItems = it.data.items.map((child, idx) =>
                  idx === cw.stackIndex && child.type === 'countdown'
                    ? { ...child, excludedDateIds: nextExcluded }
                    : child
                );
                const nextLayout = sc.layout.map((l) =>
                  l.id === it.id && l.data.type === 'stack'
                    ? { ...l, data: { ...l.data, items: nextItems } }
                    : l
                );
                store.commitGridLayout(sc.id, nextLayout);
              } else if (store.updateScreenItem) {
                carouselPatches.push({
                  screenId: sc.id,
                  itemId: it.id,
                  previousData: structuredClone(cw.data),
                });
                store.updateScreenItem(sc.id, it.id, { excludedDateIds: nextExcluded });
              }
            }

            const w = Math.max(1, Math.min(4, Math.round(p.width ?? 2)));
            const h = Math.max(1, Math.min(4, Math.round(p.height ?? 2)));
            const pinnedData: CountdownWidgetData = {
              type: 'countdown',
              mode: 'date',
              title: cleanTitle,
              targetDate,
              accentColor,
              repeat,
              pinnedDateId: createdId,
            };
            store.addItemToActiveScreen(pinnedData, w, h);
            return {
              ok: true,
              undoData: {
                type: 'remove_created_countdown_item',
                itemId: createdId,
                ...(carouselPatches.length > 0 ? { carouselPatches } : {}),
              },
            };
          }
          return {
            ok: true,
            undoData: {
              type: 'remove_created_countdown_item',
              itemId: createdId,
            },
          };
        }
        const newDateItem = {
          id: createCountdownDateItemId(),
          title: cleanTitle,
          targetDate,
          accentColor,
          repeat,
        };

        const existingCountdowns = collectCountdownWidgets(store.screens ?? []).filter(
          (c) => c.data.mode === 'date'
        );
        const targetWidget =
          (p.targetRefId
            ? existingCountdowns.find((c) => c.refId === p.targetRefId)
            : undefined) ?? existingCountdowns[0];

        if (targetWidget) {
          const screen = (store.screens ?? []).find((sc) => sc.id === targetWidget.screenId);
          const item = screen?.layout.find((it) => it.id === targetWidget.itemId);
          if (screen && item) {
            const prevData = structuredClone(targetWidget.data);
            const currentDates = getCountdownDateItemsFromWidget(prevData);
            const nextDates = [...currentDates, newDateItem];
            const patch = syncCountdownDateItemsPatch(nextDates);

            if (typeof targetWidget.stackIndex === 'number') {
              if (item.data.type !== 'stack' || !store.commitGridLayout) {
                return { ok: false, error: '无法追加到堆叠中的倒数日小组件' };
              }
              const nextChild: CountdownWidgetData = { ...prevData, ...patch };
              const nextItems = item.data.items.map((child, idx) =>
                idx === targetWidget.stackIndex ? nextChild : child
              );
              const nextLayout = screen.layout.map((it) =>
                it.id === targetWidget.itemId && it.data.type === 'stack'
                  ? { ...it, data: { ...it.data, items: nextItems } }
                  : it
              );
              store.commitGridLayout(screen.id, nextLayout);
              return {
                ok: true,
                undoData: {
                  type: 'restore_updated_countdown',
                  screenId: screen.id,
                  itemId: item.id,
                  stackIndex: targetWidget.stackIndex,
                  previousData: prevData,
                },
              };
            }

            if (store.updateScreenItem) {
              store.updateScreenItem(screen.id, item.id, patch);
              return {
                ok: true,
                undoData: {
                  type: 'restore_updated_countdown',
                  screenId: screen.id,
                  itemId: item.id,
                  previousData: prevData,
                },
              };
            }
          }
        }

        if (!store.addItemToActiveScreen) {
          return { ok: false, error: '当前环境不支持添加桌面小组件' };
        }
        const prevIds = new Set<string>();
        for (const sc of store.screens ?? []) {
          for (const it of sc.layout) {
            prevIds.add(`${sc.id}:${it.id}`);
          }
        }
        const data: CountdownWidgetData = {
          type: 'countdown',
          mode: 'date',
          title: cleanTitle,
          accentColor,
          targetDate,
          repeat,
          dates: [newDateItem],
        };
        const added = store.addItemToActiveScreen(data, 2, 2);
        if (!added) {
          return { ok: false, error: '倒数日小组件添加失败' };
        }
        let createdUndo: AiActionUndoData | undefined;
        const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
        for (const sc of latestScreens) {
          for (const it of sc.layout) {
            if (it.data.type === 'countdown' && !prevIds.has(`${sc.id}:${it.id}`)) {
              createdUndo = { type: 'remove_created_countdown', screenId: sc.id, itemId: it.id };
              break;
            }
          }
          if (createdUndo) break;
        }
        return { ok: true, undoData: createdUndo };
      }

      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加桌面小组件' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const data: CountdownWidgetData = {
        type: 'countdown',
        mode: 'timer',
        title: cleanTitle,
        accentColor,
        durationSec: Math.max(60, p.durationSec || 1500),
        remainingSec: Math.max(60, p.durationSec || 1500),
        endTime: null,
        status: 'idle',
      };
      const added = store.addItemToActiveScreen(data, 2, 2);
      if (!added) {
        return { ok: false, error: '倒数日小组件添加失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (it.data.type === 'countdown' && !prevIds.has(`${sc.id}:${it.id}`)) {
            createdUndo = { type: 'remove_created_countdown', screenId: sc.id, itemId: it.id };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'update_countdown': {
      const p = action.payload;
      if (p.dateItemId && store.updateCountdownItem && Array.isArray(store.countdownItems)) {
        const existingGlobal = store.countdownItems.find((d) => d.id === p.dateItemId);
        if (existingGlobal) {
          const prevSnapshot = structuredClone(existingGlobal);
          store.updateCountdownItem(existingGlobal.id, {
            title: p.title.trim() || existingGlobal.title,
            targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : existingGlobal.targetDate,
            accentColor: normalizeHexColor(p.accentColor, existingGlobal.accentColor || '#007aff'),
            repeat:
              p.repeat === 'yearly'
                ? 'yearly'
                : p.repeat === 'none'
                ? 'none'
                : existingGlobal.repeat,
          });
          return {
            ok: true,
            undoData: {
              type: 'restore_updated_countdown_item',
              itemId: existingGlobal.id,
              previousItem: prevSnapshot,
            },
          };
        }
      }
      const screens = store.screens ?? [];
      const screen = screens.find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }

      const buildUpdatedCountdownData = (prev: CountdownWidgetData): CountdownWidgetData => {
        if (prev.mode !== 'date') {
          return {
            ...prev,
            title: p.title.trim() || prev.title,
            durationSec: Math.max(60, p.durationSec || prev.durationSec || 1500),
            remainingSec:
              prev.status === 'running'
                ? prev.remainingSec
                : Math.max(60, p.durationSec || prev.durationSec || 1500),
            accentColor: normalizeHexColor(p.accentColor, prev.accentColor),
          };
        }
        const items = getCountdownDateItemsFromWidget(prev);
        let targetIdx = p.dateItemId ? items.findIndex((d) => d.id === p.dateItemId) : -1;
        if (targetIdx === -1) targetIdx = 0;
        const target = items[targetIdx];
        const nextItem = {
          ...target,
          title: p.title.trim() || target.title,
          targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : target.targetDate,
          accentColor: normalizeHexColor(p.accentColor, target.accentColor || prev.accentColor),
          repeat:
            p.repeat === 'yearly' ? 'yearly' : p.repeat === 'none' ? 'none' : target.repeat,
        };
        const nextDates = items.map((d, idx) => (idx === targetIdx ? nextItem : d));
        return {
          ...prev,
          ...syncCountdownDateItemsPatch(nextDates),
        };
      };

      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的倒数日小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'countdown') {
          return { ok: false, error: '目标倒数日小组件不存在' };
        }
        const prevSnapshot = structuredClone(prevChild);
        const nextChild = buildUpdatedCountdownData(prevChild);
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex ? nextChild : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === p.itemId && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'restore_updated_countdown',
            screenId: screen.id,
            itemId: item.id,
            stackIndex: p.stackIndex,
            previousData: prevSnapshot,
          },
        };
      }

      if (item.data.type !== 'countdown' || !store.updateScreenItem) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const prevData = structuredClone(item.data);
      const nextData = buildUpdatedCountdownData(prevData);
      store.updateScreenItem(screen.id, item.id, nextData);
      return {
        ok: true,
        undoData: {
          type: 'restore_updated_countdown',
          screenId: screen.id,
          itemId: item.id,
          previousData: prevData,
        },
      };
    }

    case 'delete_countdown': {
      const p = action.payload;
      if (p.dateItemId && store.removeCountdownItem && Array.isArray(store.countdownItems)) {
        const existingIdx = store.countdownItems.findIndex((d) => d.id === p.dateItemId);
        if (existingIdx >= 0) {
          const removed = store.removeCountdownItem(p.dateItemId);
          if (removed) {
            return {
              ok: true,
              undoData: {
                type: 'restore_deleted_countdown_item',
                previousItem: removed,
                index: existingIdx,
              },
            };
          }
        }
      }
      const screens = store.screens ?? [];
      const screen = screens.find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }

      const tryRemoveSingleDateItem = (
        prev: CountdownWidgetData
      ): Partial<CountdownWidgetData> | null => {
        if (prev.mode !== 'date') return null;
        const items = getCountdownDateItemsFromWidget(prev);
        if (items.length <= 1) return null;
        let removeIdx = p.dateItemId ? items.findIndex((d) => d.id === p.dateItemId) : -1;
        if (removeIdx === -1) {
          const lower = p.title.trim().toLowerCase();
          removeIdx = items.findIndex((d) => (d.title || '').trim().toLowerCase() === lower);
        }
        if (removeIdx === -1) return null;
        const nextDates = items.filter((_, idx) => idx !== removeIdx);
        return syncCountdownDateItemsPatch(nextDates);
      };

      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法删除堆叠中的倒数日小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'countdown') {
          return { ok: false, error: '目标倒数日小组件不存在' };
        }
        const partialPatch = tryRemoveSingleDateItem(prevChild);
        if (partialPatch) {
          const prevSnapshot = structuredClone(prevChild);
          const nextChild: CountdownWidgetData = { ...prevChild, ...partialPatch };
          const nextItems = item.data.items.map((child, idx) =>
            idx === p.stackIndex ? nextChild : child
          );
          const nextLayout = screen.layout.map((it) =>
            it.id === item.id && it.data.type === 'stack'
              ? { ...it, data: { ...it.data, items: nextItems } }
              : it
          );
          store.commitGridLayout(screen.id, nextLayout);
          return {
            ok: true,
            undoData: {
              type: 'restore_updated_countdown',
              screenId: screen.id,
              itemId: item.id,
              stackIndex: p.stackIndex,
              previousData: prevSnapshot,
            },
          };
        }

        const previousStackItems = item.data.items.map((c) => ({ ...c }));
        const remaining = item.data.items.filter((_, idx) => idx !== p.stackIndex);
        const nextLayout =
          remaining.length === 0
            ? screen.layout.filter((it) => it.id !== item.id)
            : remaining.length === 1
            ? screen.layout.map((it) =>
                it.id === item.id ? { ...it, data: remaining[0] } : it
              )
            : screen.layout.map((it) =>
                it.id === item.id && it.data.type === 'stack'
                  ? {
                      ...it,
                      data: {
                        ...it.data,
                        items: remaining,
                        activeIndex: Math.min(it.data.activeIndex ?? 0, remaining.length - 1),
                      },
                    }
                  : it
              );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_countdown',
            screenId: screen.id,
            previousItem: structuredClone(item),
            stackIndex: p.stackIndex,
            previousStackItems,
          },
        };
      }

      if (item.data.type !== 'countdown') {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const partialPatch = tryRemoveSingleDateItem(item.data);
      if (partialPatch && store.updateScreenItem) {
        const prevSnapshot = structuredClone(item.data);
        store.updateScreenItem(screen.id, item.id, partialPatch);
        return {
          ok: true,
          undoData: {
            type: 'restore_updated_countdown',
            screenId: screen.id,
            itemId: item.id,
            previousData: prevSnapshot,
          },
        };
      }
      if (!store.removeScreenItem) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const previousItem = structuredClone(item);
      store.removeScreenItem(screen.id, item.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_countdown',
          screenId: screen.id,
          previousItem,
        },
      };
    }

    case 'pin_countdown_widget': {
      const p = action.payload;
      const allScreens = store.screens ?? [];
      const currentCountdowns = collectCountdownWidgets(allScreens);
      const alreadyPinned = currentCountdowns.some(
        (c) => c.data.mode === 'date' && c.data.pinnedDateId === p.dateItemId
      );
      const carouselWidgets = currentCountdowns.filter(
        (c) => c.data.mode === 'date' && !c.data.pinnedDateId
      );
      const allGlobalIds = (store.countdownItems ?? []).map((it) => it.id);
      const carouselPatches: Array<{
        screenId: string;
        itemId: string;
        stackIndex?: number;
        previousData: CountdownWidgetData;
      }> = [];

      const applyPatchToWidget = (
        cw: (typeof carouselWidgets)[number],
        patch: Partial<CountdownWidgetData>
      ): boolean => {
        const sc = (store.screens ?? []).find((s) => s.id === cw.screenId);
        const it = sc?.layout.find((l) => l.id === cw.itemId);
        if (!sc || !it) return false;
        if (typeof cw.stackIndex === 'number') {
          if (it.data.type !== 'stack' || !store.commitGridLayout) return false;
          carouselPatches.push({
            screenId: sc.id,
            itemId: it.id,
            stackIndex: cw.stackIndex,
            previousData: structuredClone(cw.data),
          });
          const nextItems = it.data.items.map((child, idx) =>
            idx === cw.stackIndex && child.type === 'countdown'
              ? { ...child, ...patch }
              : child
          );
          const nextLayout = sc.layout.map((l) =>
            l.id === it.id && l.data.type === 'stack'
              ? { ...l, data: { ...l.data, items: nextItems } }
              : l
          );
          store.commitGridLayout(sc.id, nextLayout);
          return true;
        }
        if (store.updateScreenItem) {
          carouselPatches.push({
            screenId: sc.id,
            itemId: it.id,
            previousData: structuredClone(cw.data),
          });
          store.updateScreenItem(sc.id, it.id, patch);
          return true;
        }
        return false;
      };

      const w = Math.max(1, Math.min(4, Math.round(p.width ?? 2)));
      const h = Math.max(1, Math.min(4, Math.round(p.height ?? 2)));
      const pinnedData: CountdownWidgetData = {
        type: 'countdown',
        mode: 'date',
        title: (p.title || '').trim() || '目标倒计时',
        targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : getLocalDateKey(),
        accentColor: normalizeHexColor(p.accentColor, '#007aff'),
        repeat: p.repeat === 'yearly' ? 'yearly' : 'none',
        pinnedDateId: p.dateItemId,
      };

      // 若排除后某轮播小组件将变成 0 项且尚未存在独立小组件，则直接原地转换为独立固定小组件
      let convertedInPlace = false;
      for (const cw of carouselWidgets) {
        const prevExcluded = Array.isArray(cw.data.excludedDateIds) ? cw.data.excludedDateIds : [];
        if (prevExcluded.includes(p.dateItemId)) continue;
        const nextExcluded = [...prevExcluded, p.dateItemId];
        const remainingCount = allGlobalIds.filter((id) => !nextExcluded.includes(id)).length;
        if (!alreadyPinned && !convertedInPlace && allGlobalIds.length > 0 && remainingCount === 0) {
          if (
            applyPatchToWidget(cw, {
              ...pinnedData,
              autoCarousel: false,
              excludedDateIds: undefined,
            })
          ) {
            convertedInPlace = true;
            continue;
          }
        }
        applyPatchToWidget(cw, { excludedDateIds: nextExcluded });
      }

      if (alreadyPinned || convertedInPlace) {
        return {
          ok: true,
          undoData:
            carouselPatches.length > 0
              ? { type: 'restore_countdown_widget_patches', patches: carouselPatches }
              : undefined,
        };
      }

      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加桌面小组件' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const added = store.addItemToActiveScreen(pinnedData, w, h);
      if (!added) {
        return { ok: false, error: '独立倒数日小组件添加失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (it.data.type === 'countdown' && !prevIds.has(`${sc.id}:${it.id}`)) {
            createdUndo = {
              type: 'remove_created_countdown',
              screenId: sc.id,
              itemId: it.id,
              ...(carouselPatches.length > 0 ? { carouselPatches } : {}),
            };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'add_bookmark': {
      const p = action.payload;
      const rawUrl = (p.url || '').trim();
      if (!rawUrl || !isSafeHttpLikeUrl(rawUrl)) {
        return { ok: false, error: '网址无效，仅支持 http/https 链接' };
      }
      const normalizedUrl = normalizeUrl(rawUrl);
      const title = (p.title || '').trim() || formatDisplayDomain(normalizedUrl) || normalizedUrl;
      const bookmarkData: BookmarkData = {
        type: 'bookmark',
        title,
        url: normalizedUrl,
        background: normalizeHexColor(p.background, '#007aff'),
        iconBg: p.iconBg || '#ffffff',
        previewType: p.previewType === 'text' ? 'text' : 'icon',
        iconFit: p.iconFit === 'contain' ? 'contain' : 'cover',
        ...(p.previewType !== 'text' && p.icon ? { icon: p.icon } : {}),
      };

      if (p.target === 'dock') {
        if (!store.addBookmarkToDock) {
          return { ok: false, error: '当前环境不支持添加到 Dock 栏' };
        }
        const prevDockIds = new Set((store.dock ?? []).map((d) => d.id));
        const added = store.addBookmarkToDock(bookmarkData);
        if (!added) {
          return { ok: false, error: 'Dock 栏已满，请先移出其他图标或改为添加到桌面' };
        }
        const latestDock = (getLatestStore ? getLatestStore() : store).dock ?? [];
        const createdDock = latestDock.find(
          (d) => d.data.type === 'bookmark' && !prevDockIds.has(d.id)
        );
        return {
          ok: true,
          undoData: createdDock
            ? { type: 'remove_created_dock_bookmark', dockId: createdDock.id }
            : undefined,
        };
      }

      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加到桌面' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const added = store.addItemToActiveScreen(bookmarkData, 1, 1);
      if (!added) {
        return { ok: false, error: '网站快捷方式添加失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (it.data.type === 'bookmark' && !prevIds.has(`${sc.id}:${it.id}`)) {
            createdUndo = {
              type: 'remove_created_bookmark',
              screenId: sc.id,
              itemId: it.id,
            };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'delete_bookmark': {
      const p = action.payload;
      if (p.folderId && p.bookmarkId) {
        if (!store.removeBookmarkFromFolder) {
          return { ok: false, error: '当前环境不支持删除文件夹中的书签' };
        }
        if (p.location === 'dock') {
          const folderEntry = (store.dock ?? []).find(
            (d) => d.id === p.folderId && d.data.type === 'folder'
          );
          if (!folderEntry || folderEntry.data.type !== 'folder') {
            return { ok: false, error: '目标文件夹不存在' };
          }
          const sub = folderEntry.data.items.find((it) => it.id === p.bookmarkId);
          if (!sub) {
            return { ok: false, error: '目标书签不存在' };
          }
          const bookmarkItem = structuredClone(sub);
          store.removeBookmarkFromFolder('dock', folderEntry.id, sub.id);
          return {
            ok: true,
            undoData: {
              type: 'restore_deleted_folder_bookmark',
              location: 'dock',
              folderId: folderEntry.id,
              bookmarkItem,
            },
          };
        }

        const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
        const folderItem = screen?.layout.find(
          (it) => it.id === p.folderId && it.data.type === 'folder'
        );
        if (!screen || !folderItem || folderItem.data.type !== 'folder') {
          return { ok: false, error: '目标文件夹不存在' };
        }
        const sub = folderItem.data.items.find((it) => it.id === p.bookmarkId);
        if (!sub) {
          return { ok: false, error: '目标书签不存在' };
        }
        const previousDesktopFolder = structuredClone(folderItem);
        const bookmarkItem = structuredClone(sub);
        store.removeBookmarkFromFolder('grid', folderItem.id, sub.id);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_folder_bookmark',
            location: 'desktop',
            screenId: screen.id,
            folderId: folderItem.id,
            previousDesktopFolder,
            bookmarkItem,
          },
        };
      }

      if (p.location === 'dock' && p.dockId) {
        if (!store.removeDockItem) {
          return { ok: false, error: '当前环境不支持删除 Dock 书签' };
        }
        const dockList = store.dock ?? [];
        const dockIndex = dockList.findIndex(
          (d) => d.id === p.dockId && d.data.type === 'bookmark'
        );
        if (dockIndex < 0) {
          return { ok: false, error: '目标书签不存在' };
        }
        const targetDock = dockList[dockIndex];
        if (targetDock.data.type !== 'bookmark') {
          return { ok: false, error: '目标书签不存在' };
        }
        const previousItem = structuredClone(targetDock.data);
        store.removeDockItem(targetDock.id);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_dock_bookmark',
            previousItem,
            originalIndex: dockIndex,
          },
        };
      }

      if (!p.screenId || !p.itemId || !store.removeScreenItem) {
        return { ok: false, error: '目标书签定位无效或当前环境不支持删除' };
      }
      const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find(
        (it) => it.id === p.itemId && it.data.type === 'bookmark'
      );
      if (!screen || !item) {
        return { ok: false, error: '目标书签不存在' };
      }
      const previousItem = structuredClone(item);
      store.removeScreenItem(screen.id, item.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_bookmark',
          screenId: screen.id,
          previousItem,
          screenName: screen.name,
        },
      };
    }

    case 'create_bookmark_folder': {
      const p = action.payload;
      const selectedItems = p.items.filter((it) => it.selected && isSafeHttpLikeUrl(it.url));
      if (selectedItems.length === 0) {
        return { ok: false, error: '请至少勾选 1 个有效网址' };
      }

      const toBookmark = (it: (typeof selectedItems)[number]): BookmarkData => {
        const normalizedUrl = normalizeUrl(it.url);
        return {
          type: 'bookmark',
          title: (it.title || '').trim() || formatDisplayDomain(normalizedUrl) || normalizedUrl,
          url: normalizedUrl,
          background: normalizeHexColor(it.background, '#007aff'),
          iconBg: it.iconBg || '#ffffff',
          previewType: it.previewType === 'text' ? 'text' : 'icon',
          iconFit: it.iconFit === 'contain' ? 'contain' : 'cover',
          ...(it.previewType !== 'text' && it.icon ? { icon: it.icon } : {}),
        };
      };

      const folderPayload: BookmarkData | FolderData =
        selectedItems.length === 1
          ? toBookmark(selectedItems[0])
          : {
              type: 'folder',
              title: (p.title || '').trim() || '新建文件夹',
              items: selectedItems.map((it, idx) => ({
                id: `fbm_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                data: toBookmark(it),
              })),
            };

      if (p.target === 'dock') {
        if (!store.addBookmarkToDock) {
          return { ok: false, error: '当前环境不支持添加到 Dock 栏' };
        }
        const prevDockIds = new Set((store.dock ?? []).map((d) => d.id));
        const added = store.addBookmarkToDock(folderPayload);
        if (!added) {
          return { ok: false, error: 'Dock 栏已满，请先移出其他图标或改为添加到桌面' };
        }
        const latestDock = (getLatestStore ? getLatestStore() : store).dock ?? [];
        const createdDock = latestDock.find(
          (d) => (d.data.type === 'folder' || d.data.type === 'bookmark') && !prevDockIds.has(d.id)
        );
        return {
          ok: true,
          undoData: createdDock
            ? { type: 'remove_created_dock_bookmark', dockId: createdDock.id }
            : undefined,
        };
      }

      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加到桌面' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const added = store.addItemToActiveScreen(folderPayload, 1, 1);
      if (!added) {
        return { ok: false, error: '文件夹创建失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (
            (it.data.type === 'folder' || it.data.type === 'bookmark') &&
            !prevIds.has(`${sc.id}:${it.id}`)
          ) {
            createdUndo = {
              type: 'remove_created_bookmark',
              screenId: sc.id,
              itemId: it.id,
            };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'add_weather_city': {
      const p = action.payload;
      if (!store.addWeatherCity) {
        return { ok: false, error: '当前环境不支持修改天气城市列表' };
      }
      if (!p.locationId || !p.name.trim()) {
        return {
          ok: false,
          error:
            p.lookupStatus === 'missing_config'
              ? '尚未配置和风天气接口地址与密钥，请先在天气小组件设置中配置'
              : p.errorMessage || '未能解析到有效的城市信息，请检查城市名称后重试',
        };
      }
      const alreadyExists = (store.weatherCities ?? []).some(
        (c) => c.locationId === p.locationId
      );
      const id = store.addWeatherCity({
        locationId: p.locationId,
        name: p.name.trim(),
        ...(p.adm1 ? { adm1: p.adm1 } : {}),
        ...(p.adm2 ? { adm2: p.adm2 } : {}),
        ...(p.coord ? { coord: p.coord } : {}),
        cached: null,
      });
      if (!id) {
        return { ok: false, error: '添加城市失败' };
      }
      return {
        ok: true,
        undoData: alreadyExists ? undefined : { type: 'remove_created_weather_city', id },
      };
    }

    case 'remove_weather_city': {
      const p = action.payload;
      if (!store.removeWeatherCity) {
        return { ok: false, error: '当前环境不支持修改天气城市列表' };
      }
      const cities = store.weatherCities ?? [];
      const idx = cities.findIndex(
        (c) => c.id === p.cityId || c.locationId === p.locationId
      );
      if (idx === -1) {
        return { ok: false, error: '该城市已不在城市列表中' };
      }
      const previousItem = structuredClone(cities[idx]);
      store.removeWeatherCity(previousItem.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_weather_city',
          previousItem,
          originalIndex: idx,
        },
      };
    }

    case 'add_world_clock_city': {
      const p = action.payload;
      if (!store.addWorldClockCity) {
        return { ok: false, error: '当前环境不支持修改世界时钟城市列表' };
      }
      const alreadyExists = (store.worldClockCities ?? []).some((c) => c.cityId === p.cityId);
      if (alreadyExists) {
        return { ok: false, error: '该城市已在世界时钟列表中' };
      }
      const ok = store.addWorldClockCity({
        cityId: p.cityId,
        cityLabel: p.cityLabel,
        timeZone: p.timeZone,
      });
      return ok
        ? { ok: true, undoData: { type: 'remove_created_world_clock_city', cityId: p.cityId } }
        : { ok: false, error: '添加世界时钟城市失败' };
    }

    case 'remove_world_clock_city': {
      const p = action.payload;
      if (!store.removeWorldClockCity) {
        return { ok: false, error: '当前环境不支持修改世界时钟城市列表' };
      }
      const list = store.worldClockCities ?? [];
      const idx = list.findIndex((c) => c.cityId === p.cityId);
      if (idx === -1) {
        return { ok: false, error: '该城市已不在世界时钟列表中' };
      }
      const previousItem = { ...list[idx] };
      store.removeWorldClockCity(previousItem.cityId);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_world_clock_city',
          previousItem,
          originalIndex: idx,
        },
      };
    }

    case 'batch_remove_world_clock_cities': {
      if (!store.setWorldClockCities) {
        return { ok: false, error: '当前环境不支持批量移除世界时钟城市' };
      }
      const selectedIds = new Set(
        action.payload.items.filter((it) => it.selected).map((it) => it.cityId)
      );
      if (selectedIds.size === 0) {
        return { ok: false, error: '请至少勾选 1 个城市' };
      }
      const prevCities = (store.worldClockCities ?? []).map((c) => ({ ...c }));
      const nextCities = prevCities.filter((c) => !selectedIds.has(c.cityId));
      if (nextCities.length === prevCities.length) {
        return { ok: false, error: '所选城市均不在世界时钟列表中' };
      }
      store.setWorldClockCities(nextCities);
      return {
        ok: true,
        undoData: {
          type: 'restore_world_clock_cities',
          previousCities: prevCities,
        },
      };
    }

    case 'reorder_world_clock_cities': {
      if (!store.setWorldClockCities) {
        return { ok: false, error: '当前环境不支持调整世界时钟顺序' };
      }
      const prevCities = (store.worldClockCities ?? []).map((c) => ({ ...c }));
      store.setWorldClockCities(action.payload.nextCities.map((c) => ({ ...c })));
      return {
        ok: true,
        undoData: {
          type: 'restore_world_clock_cities',
          previousCities: prevCities,
        },
      };
    }

    case 'update_clock_widget': {
      const p = action.payload;
      const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标时钟小组件不存在' };
      }
      const patch: Partial<ClockData> = {
        ...(p.viewType !== undefined ? { viewType: p.viewType } : {}),
        ...(p.cityLabel !== undefined ? { cityLabel: p.cityLabel } : {}),
        ...(p.timeZone !== undefined ? { timeZone: p.timeZone } : {}),
        ...(p.cities !== undefined ? { cities: p.cities.map((c) => ({ ...c })) } : {}),
      };
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的时钟小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'clock') {
          return { ok: false, error: '目标时钟小组件不存在' };
        }
        const previous = {
          viewType: prevChild.viewType,
          cityLabel: prevChild.cityLabel,
          timeZone: prevChild.timeZone,
          cities: prevChild.cities ? prevChild.cities.map((c) => ({ ...c })) : undefined,
        };
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex && child.type === 'clock' ? { ...child, ...patch } : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'revert_update_clock_widget',
            screenId: screen.id,
            itemId: item.id,
            stackIndex: p.stackIndex,
            previous,
          },
        };
      }
      if (item.data.type !== 'clock' || !store.updateScreenItem) {
        return { ok: false, error: '目标时钟小组件不存在' };
      }
      const previous = {
        viewType: item.data.viewType,
        cityLabel: item.data.cityLabel,
        timeZone: item.data.timeZone,
        cities: item.data.cities ? item.data.cities.map((c) => ({ ...c })) : undefined,
      };
      store.updateScreenItem(screen.id, item.id, patch);
      return {
        ok: true,
        undoData: {
          type: 'revert_update_clock_widget',
          screenId: screen.id,
          itemId: item.id,
          previous,
        },
      };
    }

    case 'focus_world_clock': {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tabos:open-clock'));
      }
      return { ok: true };
    }

    case 'add_calculator_history': {
      const p = action.payload;
      const resolved = readCalculatorData(store, p.targetKind, p.refId);
      if (!resolved) return { ok: false, error: '目标计算器不存在' };
      const prevHistory = resolved.data.history ?? [];
      const newItem = {
        id: p.historyId,
        expression: p.expression,
        result: p.result,
        mode: p.mode,
        createdAt: Date.now(),
      };
      const applied = applyCalculatorPatch(store, p.targetKind, p.refId, {
        history: [newItem, ...prevHistory].slice(0, 30),
      });
      if (!applied.ok) return { ok: false, error: applied.error };
      return {
        ok: true,
        undoData: {
          type: 'remove_created_calculator_history',
          targetKind: p.targetKind,
          screenId: applied.screenId,
          itemId: applied.itemId,
          stackIndex: applied.stackIndex,
          historyId: p.historyId,
        },
      };
    }

    case 'update_calculator_state': {
      const p = action.payload;
      const resolved = readCalculatorData(store, p.targetKind, p.refId);
      if (!resolved) return { ok: false, error: '目标计算器不存在' };
      const previous: Partial<Omit<CalculatorWidgetData, 'type' | 'history'>> = {
        mode: resolved.data.mode,
        scientific: resolved.data.scientific,
        angleUnit: resolved.data.angleUnit,
        baseCurrency: resolved.data.baseCurrency,
        targetCurrency: resolved.data.targetCurrency,
        unitCategory: resolved.data.unitCategory,
        activeTool: resolved.data.activeTool,
      };
      const applied = applyCalculatorPatch(store, p.targetKind, p.refId, p.patch);
      if (!applied.ok) return { ok: false, error: applied.error };
      return {
        ok: true,
        undoData: {
          type: 'revert_update_calculator_state',
          targetKind: p.targetKind,
          screenId: applied.screenId,
          itemId: applied.itemId,
          stackIndex: applied.stackIndex,
          previous,
        },
      };
    }

    case 'delete_calculator_history': {
      const p = action.payload;
      const resolved = readCalculatorData(store, p.targetKind, p.refId);
      if (!resolved) return { ok: false, error: '目标计算器不存在' };
      const prevHistory = (resolved.data.history ?? []).map((h) => ({ ...h }));
      const nextHistory = prevHistory.filter((h) => h.id !== p.historyId);
      const applied = applyCalculatorPatch(store, p.targetKind, p.refId, { history: nextHistory });
      if (!applied.ok) return { ok: false, error: applied.error };
      return {
        ok: true,
        undoData: {
          type: 'restore_calculator_history',
          targetKind: p.targetKind,
          screenId: applied.screenId,
          itemId: applied.itemId,
          stackIndex: applied.stackIndex,
          previousHistory: prevHistory,
        },
      };
    }

    case 'batch_delete_calculator_history': {
      const p = action.payload;
      const selectedIds = new Set(p.items.filter((i) => i.selected).map((i) => i.id));
      if (selectedIds.size === 0) return { ok: false, error: '未勾选要删除的历史记录' };
      const resolved = readCalculatorData(store, p.targetKind, p.refId);
      if (!resolved) return { ok: false, error: '目标计算器不存在' };
      const prevHistory = (resolved.data.history ?? []).map((h) => ({ ...h }));
      const nextHistory = prevHistory.filter((h) => !selectedIds.has(h.id));
      const applied = applyCalculatorPatch(store, p.targetKind, p.refId, { history: nextHistory });
      if (!applied.ok) return { ok: false, error: applied.error };
      return {
        ok: true,
        undoData: {
          type: 'restore_calculator_history',
          targetKind: p.targetKind,
          screenId: applied.screenId,
          itemId: applied.itemId,
          stackIndex: applied.stackIndex,
          previousHistory: prevHistory,
        },
      };
    }

    case 'clear_calculator_history': {
      const p = action.payload;
      const resolved = readCalculatorData(store, p.targetKind, p.refId);
      if (!resolved) return { ok: false, error: '目标计算器不存在' };
      const prevHistory = (resolved.data.history ?? []).map((h) => ({ ...h }));
      const applied = applyCalculatorPatch(store, p.targetKind, p.refId, { history: [] });
      if (!applied.ok) return { ok: false, error: applied.error };
      return {
        ok: true,
        undoData: {
          type: 'restore_calculator_history',
          targetKind: p.targetKind,
          screenId: applied.screenId,
          itemId: applied.itemId,
          stackIndex: applied.stackIndex,
          previousHistory: prevHistory,
        },
      };
    }

    case 'focus_calculator': {
      if (typeof window !== 'undefined') {
        const { summaryLabel: _label, ...request } = action.payload;
        window.dispatchEvent(new CustomEvent('tabos:open-calculator', { detail: request }));
      }
      return { ok: true };
    }

    case 'request_browser_permission':
      return { ok: false, error: '请在授权卡片中点击授予权限' };

    case 'reply_email':
    case 'trash_email':
    case 'mark_emails_read':
    case 'batch_trash_emails':
    case 'send_email':
    case 'archive_emails':
    case 'star_email':
    case 'restore_email':
    case 'create_draft':
    case 'forward_email':
    case 'mark_spam':
    case 'move_email':
    case 'block_sender':
    case 'unsubscribe_email':
      return { ok: false, error: '邮件操作需在确认卡片中逐条异步执行' };
  }
}

export function revertProposedAction(
  undoData: AiActionUndoData | undefined,
  store: AiActionStoreDeps,
  getLatestStore?: () => AiActionStoreDeps
): { ok: boolean; error?: string } {
  if (!undoData) {
    return { ok: false, error: '当前操作不支持撤销' };
  }

  switch (undoData.type) {
    case 'remove_created_calendar_event':
      store.removeCalendarEvent(undoData.id);
      return { ok: true };

    case 'revert_update_calendar_event':
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持撤销日程修改' };
      }
      store.updateCalendarEvent(undoData.id, undoData.previous);
      return { ok: true };

    case 'revert_batch_update_calendar_events':
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持撤销批量日程修改' };
      }
      for (const it of undoData.items) {
        store.updateCalendarEvent(it.id, it.previous);
      }
      return { ok: true };

    case 'remove_created_calendar':
      if (!store.removeCalendar) {
        return { ok: false, error: '当前环境不支持撤销新建日历' };
      }
      store.removeCalendar(undoData.id);
      return { ok: true };

    case 'revert_update_calendar':
      if (!store.updateCalendar) {
        return { ok: false, error: '当前环境不支持撤销日历修改' };
      }
      store.updateCalendar(undoData.id, undoData.previous);
      return { ok: true };

    case 'restore_deleted_calendar':
      if (!store.restoreCalendarSnapshot) {
        return { ok: false, error: '当前环境不支持恢复已删除日历' };
      }
      store.restoreCalendarSnapshot({
        calendar: undoData.calendar,
        originalIndex: undoData.originalIndex,
        events: undoData.events,
      });
      return { ok: true };

    case 'revert_update_calendar_prefs':
      if (!store.updateCalendarPrefs) {
        return { ok: false, error: '当前环境不支持撤销日历偏好修改' };
      }
      store.updateCalendarPrefs(undoData.previous);
      return { ok: true };

    case 'revert_refresh_calendar_subscriptions': {
      for (const id of undoData.addedEventIds) {
        store.removeCalendarEvent(id);
      }
      if (undoData.previousEvents.length > 0) {
        store.restoreCalendarEvents(undoData.previousEvents);
      }
      if (store.updateCalendar) {
        for (const c of undoData.previousCalendars) {
          store.updateCalendar(c.id, { lastSyncedAt: c.lastSyncedAt });
        }
      }
      return { ok: true };
    }

    case 'revert_scoped_calendar_event': {
      for (const id of undoData.createdEventIds) {
        store.removeCalendarEvent(id);
      }
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持撤销日程修改' };
      }
      store.updateCalendarEvent(undoData.originalEventId, undoData.previous);
      return { ok: true };
    }

    case 'revert_plan_time_blocks': {
      for (const id of undoData.createdEventIds) {
        store.removeCalendarEvent(id);
      }
      for (const td of undoData.previousTodos) {
        store.updateTodo(td.id, { dueDate: td.dueDate, dueTime: td.dueTime });
      }
      return { ok: true };
    }

    case 'revert_calendar_notifications': {
      if (!store.updateCalendarPrefs) {
        return { ok: false, error: '当前环境不支持撤销通知处理' };
      }
      store.updateCalendarPrefs({ notifications: undoData.previous });
      return { ok: true };
    }

    case 'revert_manage_calendar_groups': {
      if (!store.updateCalendarPrefs) {
        return { ok: false, error: '当前环境不支持撤销分组修改' };
      }
      store.updateCalendarPrefs({ calendarGroups: undoData.previousGroups });
      if (store.updateCalendar) {
        for (const c of undoData.previousCalendarGroupNames) {
          store.updateCalendar(c.id, { groupName: c.groupName });
        }
      }
      return { ok: true };
    }

    case 'revert_update_calendar_widget': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      const item = screen?.layout.find((it) => it.id === undoData.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标日历小组件不存在' };
      }
      if (typeof undoData.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法撤销堆叠日历小组件修改' };
        }
        const nextItems = item.data.items.map((child, idx) =>
          idx === undoData.stackIndex && child.type === 'calendar'
            ? { ...child, ...undoData.previous }
            : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (!store.updateScreenItem) {
        return { ok: false, error: '当前环境不支持撤销日历小组件修改' };
      }
      store.updateScreenItem(screen.id, item.id, undoData.previous);
      return { ok: true };
    }

    case 'restore_calendar_event_attachment': {
      if (!store.updateCalendarEvent) {
        return { ok: false, error: '当前环境不支持恢复附件' };
      }
      store.updateCalendarEvent(undoData.eventId, {
        attachments: undoData.previousAttachments,
      });
      return { ok: true };
    }

    case 'remove_created_todo':
      store.removeTodo(undoData.id);
      return { ok: true };

    case 'remove_created_todos':
      for (let i = undoData.ids.length - 1; i >= 0; i -= 1) {
        store.removeTodo(undoData.ids[i]);
      }
      return { ok: true };

    case 'revert_reorder_todos': {
      if (!store.reorderTodos) {
        return { ok: false, error: '当前环境不支持撤销待办排序' };
      }
      for (let i = 0; i < undoData.previousTodos.length; i += 1) {
        const targetId = undoData.previousTodos[i].id;
        const latest = getLatestStore ? getLatestStore().todos : store.todos;
        const curIdx = latest.findIndex((t) => t.id === targetId);
        if (curIdx !== -1 && curIdx !== i && i < latest.length) {
          store.reorderTodos(targetId, latest[i].id);
        }
      }
      return { ok: true };
    }

    case 'revert_update_todo_widget': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      const item = screen?.layout.find((it) => it.id === undoData.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标提醒事项小组件不存在' };
      }
      if (typeof undoData.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法撤销堆叠中的提醒事项小组件' };
        }
        const nextItems = item.data.items.map((child, idx) =>
          idx === undoData.stackIndex && child.type === 'todo'
            ? { ...child, ...undoData.previous }
            : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (item.data.type !== 'todo' || !store.updateScreenItem) {
        return { ok: false, error: '无法撤销提醒事项小组件设置' };
      }
      store.updateScreenItem(screen.id, item.id, undoData.previous);
      return { ok: true };
    }

    case 'revert_update_todo':
      store.updateTodo(undoData.id, undoData.previous);
      return { ok: true };

    case 'revert_batch_update_todos':
      for (const it of undoData.items) {
        store.updateTodo(it.id, it.previous);
      }
      return { ok: true };

    case 'revert_batch_complete_todos':
      for (const entry of undoData.entries) {
        for (const hid of entry.historyIds) {
          store.removeTodoHistory(hid);
        }
        if (entry.isRepeat) {
          store.updateTodo(entry.originalTodo.id, {
            dueDate: entry.originalTodo.dueDate,
            repeatAnchorDay: entry.originalTodo.repeatAnchorDay,
          });
        } else {
          store.restoreTodos([entry.originalTodo, ...entry.childTodos]);
        }
      }
      return { ok: true };

    case 'remove_created_todo_list':
      if (!store.removeTodoList) {
        return { ok: false, error: '当前环境不支持撤销新建清单' };
      }
      store.removeTodoList(undoData.id);
      return { ok: true };

    case 'revert_update_todo_list':
      if (!store.editTodoList) {
        return { ok: false, error: '当前环境不支持撤销清单修改' };
      }
      store.editTodoList(undoData.id, undoData.previous);
      return { ok: true };

    case 'restore_deleted_todo_list':
      if (!store.restoreTodoListSnapshot) {
        return { ok: false, error: '当前环境不支持恢复已删除清单' };
      }
      store.restoreTodoListSnapshot({
        list: undoData.list,
        originalIndex: undoData.originalIndex,
        todoListIds: undoData.todoListIds,
        historyListIds: undoData.historyListIds,
        screenWidgets: undoData.screenWidgets,
      });
      return { ok: true };

    case 'restore_todo_history_items':
      for (const it of undoData.items) {
        store.restoreTodoHistoryItem(it);
      }
      return { ok: true };

    case 'remove_created_note':
      store.removeNote(undoData.id);
      return { ok: true };

    case 'revert_update_note':
      if (!store.updateNote) {
        return { ok: false, error: '当前环境不支持撤销备忘录修改' };
      }
      store.updateNote(undoData.id, undoData.previous);
      return { ok: true };

    case 'revert_batch_update_notes':
      if (!store.updateNote) {
        return { ok: false, error: '当前环境不支持撤销批量备忘录修改' };
      }
      for (const it of undoData.items) {
        store.updateNote(it.id, it.previous);
      }
      return { ok: true };

    case 'remove_created_note_folder':
      if (!store.removeNoteFolder) {
        return { ok: false, error: '当前环境不支持撤销新建文件夹' };
      }
      store.removeNoteFolder(undoData.id);
      return { ok: true };

    case 'revert_rename_note_folder':
      if (!store.renameNoteFolder) {
        return { ok: false, error: '当前环境不支持撤销重命名文件夹' };
      }
      store.renameNoteFolder(undoData.id, undoData.previousName);
      return { ok: true };

    case 'restore_deleted_note_folder':
      if (!store.restoreNoteFolderSnapshot) {
        return { ok: false, error: '当前环境不支持恢复已删除文件夹' };
      }
      store.restoreNoteFolderSnapshot({
        folder: undoData.folder,
        originalIndex: undoData.originalIndex,
        affectedNotes: undoData.affectedNotes,
      });
      return { ok: true };

    case 'revert_pin_note_to_widget': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen) return { ok: false, error: '目标桌面不存在' };
      const restorePatch: Partial<NotepadWidgetData> = {
        pinnedNoteId: undoData.previousPinnedNoteId,
        viewType: undoData.previousViewType,
      };
      if (typeof undoData.stackIndex === 'number') {
        if (!store.commitGridLayout) return { ok: false, error: '当前环境不支持撤销堆叠小组件' };
        const nextLayout = screen.layout.map((it) => {
          if (it.id !== undoData.itemId || it.data.type !== 'stack') return it;
          const nextItems = it.data.items.map((child, idx) =>
            idx === undoData.stackIndex && child.type === 'notepad'
              ? { ...child, ...restorePatch }
              : child
          );
          return { ...it, data: { ...it.data, items: nextItems } };
        });
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (!store.updateScreenItem) return { ok: false, error: '当前环境不支持撤销小组件' };
      store.updateScreenItem(screen.id, undoData.itemId, restorePatch);
      return { ok: true };
    }

    case 'remove_created_habit':
      store.removeHabit(undoData.id);
      return { ok: true };

    case 'restore_todos':
      store.restoreTodos(undoData.items);
      return { ok: true };

    case 'restore_notes':
      store.restoreNotes(undoData.items);
      return { ok: true };

    case 'restore_habits':
      store.restoreHabits(undoData.items);
      return { ok: true };

    case 'restore_calendar_events':
      store.restoreCalendarEvents(undoData.items);
      return { ok: true };

    case 'revert_complete_todo': {
      for (const hid of undoData.historyIds) {
        store.removeTodoHistory(hid);
      }
      if (undoData.isRepeat) {
        store.updateTodo(undoData.originalTodo.id, {
          dueDate: undoData.originalTodo.dueDate,
          repeatAnchorDay: undoData.originalTodo.repeatAnchorDay,
        });
      } else {
        store.restoreTodos([undoData.originalTodo, ...undoData.childTodos]);
      }
      return { ok: true };
    }

    case 'revert_uncomplete_todo':
      store.restoreTodoHistoryItem(undoData.historyItem);
      return { ok: true };

    case 'toggle_habit_checkin':
      if (undoData.changed) {
        store.toggleHabitCheckIn(undoData.habitId, undoData.dateKey);
      }
      return { ok: true };

    case 'remove_created_countdown_item': {
      if (!store.removeCountdownItem) {
        return { ok: false, error: '当前环境不支持撤销倒数日' };
      }
      store.removeCountdownItem(undoData.itemId);
      if (undoData.carouselPatches && undoData.carouselPatches.length > 0) {
        for (const patch of undoData.carouselPatches) {
          const screen = (store.screens ?? []).find((sc) => sc.id === patch.screenId);
          if (!screen) continue;
          if (typeof patch.stackIndex === 'number' && store.commitGridLayout) {
            const nextLayout = screen.layout.map((it) => {
              if (it.id !== patch.itemId || it.data.type !== 'stack') return it;
              const nextItems = it.data.items.map((child, idx) =>
                idx === patch.stackIndex ? patch.previousData : child
              );
              return { ...it, data: { ...it.data, items: nextItems } };
            });
            store.commitGridLayout(screen.id, nextLayout);
          } else if (store.updateScreenItem) {
            store.updateScreenItem(patch.screenId, patch.itemId, {
              ...patch.previousData,
              excludedDateIds: patch.previousData.excludedDateIds,
              pinnedDateId: patch.previousData.pinnedDateId,
            });
          }
        }
      }
      return { ok: true };
    }

    case 'restore_updated_countdown_item':
      if (!store.updateCountdownItem) {
        return { ok: false, error: '当前环境不支持撤销倒数日' };
      }
      store.updateCountdownItem(undoData.itemId, undoData.previousItem);
      return { ok: true };

    case 'restore_deleted_countdown_item':
      if (!store.restoreCountdownItem) {
        return { ok: false, error: '当前环境不支持撤销倒数日' };
      }
      store.restoreCountdownItem(undoData.previousItem, undoData.index);
      return { ok: true };

    case 'remove_created_countdown': {
      if (!store.removeScreenItem) {
        return { ok: false, error: '当前环境不支持撤销小组件' };
      }
      store.removeScreenItem(undoData.screenId, undoData.itemId);
      if (undoData.carouselPatches && undoData.carouselPatches.length > 0) {
        for (const patch of undoData.carouselPatches) {
          const screen = (store.screens ?? []).find((sc) => sc.id === patch.screenId);
          if (!screen) continue;
          if (typeof patch.stackIndex === 'number' && store.commitGridLayout) {
            const nextLayout = screen.layout.map((it) => {
              if (it.id !== patch.itemId || it.data.type !== 'stack') return it;
              const nextItems = it.data.items.map((child, idx) =>
                idx === patch.stackIndex ? patch.previousData : child
              );
              return { ...it, data: { ...it.data, items: nextItems } };
            });
            store.commitGridLayout(screen.id, nextLayout);
          } else if (store.updateScreenItem) {
            store.updateScreenItem(patch.screenId, patch.itemId, {
              ...patch.previousData,
              excludedDateIds: patch.previousData.excludedDateIds,
              pinnedDateId: patch.previousData.pinnedDateId,
            });
          }
        }
      }
      return { ok: true };
    }

    case 'restore_countdown_widget_patches': {
      for (const patch of undoData.patches) {
        const screen = (store.screens ?? []).find((sc) => sc.id === patch.screenId);
        if (!screen) continue;
        if (typeof patch.stackIndex === 'number' && store.commitGridLayout) {
          const nextLayout = screen.layout.map((it) => {
            if (it.id !== patch.itemId || it.data.type !== 'stack') return it;
            const nextItems = it.data.items.map((child, idx) =>
              idx === patch.stackIndex ? patch.previousData : child
            );
            return { ...it, data: { ...it.data, items: nextItems } };
          });
          store.commitGridLayout(screen.id, nextLayout);
        } else if (store.updateScreenItem) {
          store.updateScreenItem(patch.screenId, patch.itemId, {
            ...patch.previousData,
            excludedDateIds: patch.previousData.excludedDateIds,
            pinnedDateId: patch.previousData.pinnedDateId,
          });
        }
      }
      return { ok: true };
    }

    case 'restore_updated_countdown': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen) return { ok: false, error: '目标桌面不存在' };
      if (typeof undoData.stackIndex === 'number') {
        if (!store.commitGridLayout) return { ok: false, error: '当前环境不支持撤销堆叠小组件' };
        const nextLayout = screen.layout.map((it) => {
          if (it.id !== undoData.itemId || it.data.type !== 'stack') return it;
          const nextItems = it.data.items.map((child, idx) =>
            idx === undoData.stackIndex ? undoData.previousData : child
          );
          return { ...it, data: { ...it.data, items: nextItems } };
        });
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (!store.updateScreenItem) return { ok: false, error: '当前环境不支持撤销小组件' };
      store.updateScreenItem(undoData.screenId, undoData.itemId, undoData.previousData);
      return { ok: true };
    }

    case 'restore_deleted_countdown': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen || !store.commitGridLayout) {
        return { ok: false, error: '目标桌面不存在或不支持撤销' };
      }
      const exists = screen.layout.some((it) => it.id === undoData.previousItem.id);
      const nextLayout = exists
        ? screen.layout.map((it) =>
            it.id === undoData.previousItem.id ? undoData.previousItem : it
          )
        : [...screen.layout, undoData.previousItem];
      store.commitGridLayout(screen.id, nextLayout);
      return { ok: true };
    }

    case 'remove_created_bookmark':
      if (!store.removeScreenItem) {
        return { ok: false, error: '当前环境不支持撤销书签' };
      }
      store.removeScreenItem(undoData.screenId, undoData.itemId);
      return { ok: true };

    case 'remove_created_dock_bookmark':
      if (!store.removeDockItem) {
        return { ok: false, error: '当前环境不支持撤销 Dock 书签' };
      }
      store.removeDockItem(undoData.dockId);
      return { ok: true };

    case 'remove_created_weather_city':
      if (!store.removeWeatherCity) {
        return { ok: false, error: '当前环境不支持撤销天气城市' };
      }
      store.removeWeatherCity(undoData.id);
      return { ok: true };

    case 'restore_deleted_weather_city':
      if (!store.addWeatherCity) {
        return { ok: false, error: '当前环境不支持恢复天气城市' };
      }
      store.addWeatherCity({
        locationId: undoData.previousItem.locationId,
        name: undoData.previousItem.name,
        adm1: undoData.previousItem.adm1,
        adm2: undoData.previousItem.adm2,
        coord: undoData.previousItem.coord,
        cached: undoData.previousItem.cached,
      });
      return { ok: true };

    case 'restore_deleted_bookmark': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (screen && store.commitGridLayout) {
        const exists = screen.layout.some((it) => it.id === undoData.previousItem.id);
        const nextLayout = exists
          ? screen.layout.map((it) =>
              it.id === undoData.previousItem.id ? undoData.previousItem : it
            )
          : [...screen.layout, undoData.previousItem];
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (store.addItemToActiveScreen && undoData.previousItem.data.type === 'bookmark') {
        const added = store.addItemToActiveScreen(undoData.previousItem.data, 1, 1);
        return added ? { ok: true } : { ok: false, error: '书签恢复失败' };
      }
      return { ok: false, error: '目标桌面不存在或不支持撤销' };
    }

    case 'restore_deleted_dock_bookmark':
      if (!store.addBookmarkToDock) {
        return { ok: false, error: '当前环境不支持撤销 Dock 书签' };
      }
      return store.addBookmarkToDock(undoData.previousItem)
        ? { ok: true }
        : { ok: false, error: 'Dock 栏已满，无法恢复该书签' };

    case 'restore_deleted_folder_bookmark': {
      if (undoData.location === 'dock') {
        if (!store.addBookmarkToDock) {
          return { ok: false, error: '当前环境不支持撤销文件夹书签' };
        }
        return store.addBookmarkToDock(undoData.bookmarkItem.data)
          ? { ok: true }
          : { ok: false, error: 'Dock 栏已满，无法恢复该书签' };
      }
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen || !store.commitGridLayout) {
        return { ok: false, error: '目标桌面不存在或不支持撤销' };
      }
      const currentItem = screen.layout.find((it) => it.id === undoData.folderId);
      if (currentItem && currentItem.data.type === 'folder') {
        const exists = currentItem.data.items.some((b) => b.id === undoData.bookmarkItem.id);
        if (!exists) {
          const nextLayout = screen.layout.map((it) =>
            it.id === undoData.folderId && it.data.type === 'folder'
              ? { ...it, data: { ...it.data, items: [...it.data.items, undoData.bookmarkItem] } }
              : it
          );
          store.commitGridLayout(screen.id, nextLayout);
        }
        return { ok: true };
      }
      if (undoData.previousDesktopFolder) {
        const nextLayout = currentItem
          ? screen.layout.map((it) =>
              it.id === undoData.folderId ? undoData.previousDesktopFolder! : it
            )
          : [...screen.layout, undoData.previousDesktopFolder];
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      return { ok: false, error: '目标文件夹不存在，无法恢复该书签' };
    }

    case 'remove_created_world_clock_city':
      if (!store.removeWorldClockCity) {
        return { ok: false, error: '当前环境不支持撤销世界时钟城市添加' };
      }
      store.removeWorldClockCity(undoData.cityId);
      return { ok: true };

    case 'restore_deleted_world_clock_city': {
      if (!store.setWorldClockCities) {
        return { ok: false, error: '当前环境不支持恢复世界时钟城市' };
      }
      const current = (store.worldClockCities ?? []).map((c) => ({ ...c }));
      if (!current.some((c) => c.cityId === undoData.previousItem.cityId)) {
        const idx = Math.max(0, Math.min(undoData.originalIndex, current.length));
        current.splice(idx, 0, { ...undoData.previousItem });
        store.setWorldClockCities(current);
      }
      return { ok: true };
    }

    case 'restore_world_clock_cities':
      if (!store.setWorldClockCities) {
        return { ok: false, error: '当前环境不支持撤销世界时钟列表变更' };
      }
      store.setWorldClockCities(undoData.previousCities.map((c) => ({ ...c })));
      return { ok: true };

    case 'revert_update_clock_widget': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      const item = screen?.layout.find((it) => it.id === undoData.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标时钟小组件不存在' };
      }
      if (typeof undoData.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法撤销堆叠中的时钟小组件修改' };
        }
        const nextItems = item.data.items.map((child, idx) =>
          idx === undoData.stackIndex && child.type === 'clock'
            ? { ...child, ...undoData.previous }
            : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === item.id && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (item.data.type !== 'clock' || !store.updateScreenItem) {
        return { ok: false, error: '无法撤销时钟小组件修改' };
      }
      store.updateScreenItem(screen.id, item.id, undoData.previous);
      return { ok: true };
    }

    case 'remove_created_calculator_history': {
      const refId =
        undoData.screenId && undoData.itemId
          ? typeof undoData.stackIndex === 'number'
            ? `${undoData.screenId}:${undoData.itemId}:${undoData.stackIndex}`
            : `${undoData.screenId}:${undoData.itemId}`
          : undefined;
      const resolved = readCalculatorData(store, undoData.targetKind, refId);
      if (!resolved) return { ok: false, error: '目标计算器不存在' };
      const nextHistory = (resolved.data.history ?? []).filter((h) => h.id !== undoData.historyId);
      const applied = applyCalculatorPatch(store, undoData.targetKind, refId, {
        history: nextHistory,
      });
      return applied.ok ? { ok: true } : { ok: false, error: applied.error };
    }

    case 'revert_update_calculator_state': {
      const refId =
        undoData.screenId && undoData.itemId
          ? typeof undoData.stackIndex === 'number'
            ? `${undoData.screenId}:${undoData.itemId}:${undoData.stackIndex}`
            : `${undoData.screenId}:${undoData.itemId}`
          : undefined;
      const applied = applyCalculatorPatch(store, undoData.targetKind, refId, undoData.previous);
      return applied.ok ? { ok: true } : { ok: false, error: applied.error };
    }

    case 'restore_calculator_history': {
      const refId =
        undoData.screenId && undoData.itemId
          ? typeof undoData.stackIndex === 'number'
            ? `${undoData.screenId}:${undoData.itemId}:${undoData.stackIndex}`
            : `${undoData.screenId}:${undoData.itemId}`
          : undefined;
      const applied = applyCalculatorPatch(store, undoData.targetKind, refId, {
        history: undoData.previousHistory.map((h) => ({ ...h })),
      });
      return applied.ok ? { ok: true } : { ok: false, error: applied.error };
    }

    case 'restore_trashed_email':
    case 'revert_mark_emails_read':
    case 'restore_batch_trashed_emails':
    case 'restore_archived_emails':
    case 'revert_star_email':
    case 'revert_restored_email':
    case 'delete_created_draft':
    case 'revert_spam_email':
    case 'revert_move_email':
    case 'delete_created_gmail_filters':
      return { ok: false, error: '邮件撤销恢复需在确认卡片中异步执行' };
  }
}
