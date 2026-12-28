import type {
  CalendarGroup,
  CalendarRepeat,
  HabitTimeframe,
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoRepeat,
} from '../../types';
import { DEFAULT_CALENDAR_ID } from '../calendar';
import {
  DEFAULT_TODO_LIST_ID,
  getLocalDateKey,
  inferTodoColor,
  inferTodoIcon,
  resolveItemListId,
  TODO_LIST_ICONS,
} from '../todo';
import { inferHabitAppearance } from '../habits';
import {
  formatDisplayDomain,
  isSafeHttpLikeUrl,
  normalizeUrl,
  normalizeUrlForCompare,
} from '../../platform/browser';
import type { AiToolCall } from '../../platform/ai';
import type {
  AiProposedAction,
  AiWorkspaceSnapshot,
  BookmarkSummary,
  EmailActionItem,
  LibraryEntrySummary,
  UpdateTodoPatch,
} from './types';
import { MUTATING_TOOL_NAMES } from './toolSchemas';
import {
  addOneHour,
  formatDateOffset,
  makeActionId,
  matchPresetBookmarkMeta,
  normalizeDateString,
  normalizeHexColor,
  normalizeTimeString,
  resolveCountdownRef,
  safeParseArgs,
  stripEmojiFromText,
} from './shared';
import { findMatchingSavedCity } from './weatherHelpers';

function findLibraryEntryByUrl(
  url: string,
  libraryEntries: readonly LibraryEntrySummary[] | undefined
): LibraryEntrySummary | undefined {
  const key = normalizeUrlForCompare(url);
  if (!key || !libraryEntries?.length) return undefined;
  return (
    libraryEntries.find((e) => e.source === 'custom' && normalizeUrlForCompare(e.url) === key) ??
    libraryEntries.find((e) => normalizeUrlForCompare(e.url) === key)
  );
}

function findDuplicateBookmarkLocation(
  url: string,
  bookmarks: readonly BookmarkSummary[] | undefined
): string | undefined {
  const key = normalizeUrlForCompare(url);
  if (!key || !bookmarks?.length) return undefined;
  const hit = bookmarks.find((b) => normalizeUrlForCompare(b.url) === key);
  if (!hit) return undefined;
  const base = hit.location === 'dock' ? 'Dock' : '桌面';
  return hit.folderTitle ? `${base} · ${hit.folderTitle}` : base;
}

const VALID_CALENDAR_REPEATS = new Set<CalendarRepeat>([
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]);

const VALID_TODO_REPEATS = new Set<TodoRepeat>([
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]);

const VALID_TODO_PRIORITIES = new Set<TodoPriority>(['none', 'low', 'medium', 'high']);

const VALID_HABIT_TIMEFRAMES = new Set<HabitTimeframe>(['day', 'week', 'month']);

function resolveCalendarId(raw: unknown, calendars: CalendarGroup[]): string {
  const fallback = calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  const byId = calendars.find((c) => c.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  const byName = calendars.find((c) => c.name.toLowerCase() === lower || c.name.toLowerCase().includes(lower));
  return byName?.id ?? fallback;
}

function resolveTodoListId(raw: unknown, lists: TodoList[]): string {
  const fallback = lists[0]?.id ?? DEFAULT_TODO_LIST_ID;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  const byId = lists.find((l) => l.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  const byName = lists.find((l) => l.name.toLowerCase() === lower || l.name.toLowerCase().includes(lower));
  return byName?.id ?? fallback;
}

export function extractFallbackActionsFromText(text: string): {
  cleanText: string;
  toolCalls: AiToolCall[];
} {
  const toolCalls: AiToolCall[] = [];
  const regex = /```(?:tabos-actions|json)\s*([\s\S]*?)```/gi;
  let cleanText = text;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = regex.exec(text)) !== null) {
    const blockBody = match[1]?.trim();
    if (!blockBody) continue;
    try {
      const parsed: unknown = JSON.parse(blockBody);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { actions?: unknown }).actions)
        ? (parsed as { actions: unknown[] }).actions
        : parsed && typeof parsed === 'object' && typeof (parsed as { name?: unknown }).name === 'string'
        ? [parsed]
        : [];

      let matchedAny = false;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const record = item as { name?: unknown; arguments?: unknown };
        const name = typeof record.name === 'string' ? record.name.trim() : '';
        if (!MUTATING_TOOL_NAMES.has(name)) continue;
        matchedAny = true;
        toolCalls.push({
          id: `fallback_${Date.now()}_${index++}`,
          type: 'function',
          function: {
            name,
            arguments: JSON.stringify(
              record.arguments && typeof record.arguments === 'object' ? record.arguments : {}
            ),
          },
        });
      }

      if (matchedAny) {
        cleanText = cleanText.replace(match[0], '').trim();
      }
    } catch {
      // 非法 JSON 块按普通文本保留
    }
  }

  return { cleanText, toolCalls };
}

function parseEmailActionItems(args: Record<string, unknown>): EmailActionItem[] {
  const seen = new Set<string>();
  const items: EmailActionItem[] = [];
  const rawItems = Array.isArray(args.items) ? args.items : [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const rawProvider = typeof rec.provider === 'string' ? rec.provider.trim().toLowerCase() : '';
    if (rawProvider !== 'gmail' && rawProvider !== 'outlook') continue;
    const messageId = typeof rec.messageId === 'string' ? rec.messageId.trim() : '';
    if (!messageId) continue;
    const key = `${rawProvider}:${messageId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      provider: rawProvider,
      messageId,
      ...(typeof rec.subject === 'string' && rec.subject.trim()
        ? { subject: rec.subject.trim() }
        : {}),
      ...(typeof rec.from === 'string' && rec.from.trim() ? { from: rec.from.trim() } : {}),
      ...(typeof rec.previousUnread === 'boolean' ? { previousUnread: rec.previousUnread } : {}),
    });
  }

  if (items.length === 0) {
    const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
    if (rawProvider === 'gmail' || rawProvider === 'outlook') {
      const ids: string[] = [];
      if (Array.isArray(args.messageIds)) {
        for (const id of args.messageIds) {
          if (typeof id === 'string' && id.trim()) ids.push(id.trim());
        }
      } else if (typeof args.messageId === 'string' && args.messageId.trim()) {
        ids.push(args.messageId.trim());
      }
      for (const messageId of ids) {
        const key = `${rawProvider}:${messageId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          provider: rawProvider,
          messageId,
        });
      }
    }
  }

  return items;
}

export function parseToolCallToProposedAction(
  call: AiToolCall,
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date()
): AiProposedAction | null {
  const args = safeParseArgs(call.function.arguments);
  const todayKey = getLocalDateKey(now);

  switch (call.function.name) {
    case 'add_calendar_event': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const startDate = normalizeDateString(args.startDate, todayKey);
      const rawEndDate = normalizeDateString(args.endDate, startDate);
      const endDate = rawEndDate >= startDate ? rawEndDate : startDate;
      const startTime = normalizeTimeString(args.startTime, '');
      const hasExplicitTime = Boolean(startTime);
      const allDay = typeof args.allDay === 'boolean' ? args.allDay : !hasExplicitTime;
      const resolvedStartTime = allDay ? '09:00' : startTime || '09:00';
      const resolvedEndTime = allDay
        ? '10:00'
        : normalizeTimeString(args.endTime, addOneHour(resolvedStartTime));
      const repeat =
        typeof args.repeat === 'string' && VALID_CALENDAR_REPEATS.has(args.repeat as CalendarRepeat)
          ? (args.repeat as CalendarRepeat)
          : 'none';

      return {
        id: makeActionId('act_cal'),
        kind: 'add_calendar_event',
        status: 'pending',
        payload: {
          title,
          startDate,
          endDate,
          allDay,
          startTime: resolvedStartTime,
          endTime: resolvedEndTime,
          calendarId: resolveCalendarId(args.calendarId, snapshot.calendars),
          repeat,
          notes: typeof args.notes === 'string' ? stripEmojiFromText(args.notes) : '',
        },
      };
    }

    case 'add_todo': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const text = typeof args.text === 'string' ? stripEmojiFromText(args.text) : '';
      const dueDate = normalizeDateString(args.dueDate, '');
      const dueTime = dueDate ? normalizeTimeString(args.dueTime, '') : '';
      const priority =
        typeof args.priority === 'string' && VALID_TODO_PRIORITIES.has(args.priority as TodoPriority)
          ? (args.priority as TodoPriority)
          : 'none';
      const repeat =
        typeof args.repeat === 'string' && VALID_TODO_REPEATS.has(args.repeat as TodoRepeat)
          ? (args.repeat as TodoRepeat)
          : 'none';
      const rawIcon = typeof args.icon === 'string' ? args.icon.trim() : '';
      const icon: TodoListIcon | undefined = TODO_LIST_ICONS.includes(rawIcon as TodoListIcon)
        ? (rawIcon as TodoListIcon)
        : inferTodoIcon(title, text);
      const rawColor = typeof args.color === 'string' ? args.color.trim() : '';
      const color: string | undefined = /^#[0-9a-fA-F]{6}$/.test(rawColor)
        ? rawColor.toLowerCase()
        : inferTodoColor(icon);
      const rawParentId = typeof args.parentId === 'string' ? args.parentId.trim() : '';
      const parentObj = rawParentId
        ? snapshot.todos.find((t) => t.id === rawParentId && !t.parentId)
        : undefined;
      const listId = parentObj
        ? resolveItemListId(parentObj, snapshot.todoLists)
        : resolveTodoListId(args.listId, snapshot.todoLists);

      return {
        id: makeActionId('act_todo'),
        kind: 'add_todo',
        status: 'pending',
        payload: {
          title,
          text,
          listId,
          ...(parentObj ? { parentId: parentObj.id, parentTitle: parentObj.title } : {}),
          ...(icon ? { icon } : {}),
          ...(color ? { color } : {}),
          dueDate,
          dueTime,
          priority,
          flagged: Boolean(args.flagged),
          repeat,
        },
      };
    }

    case 'update_todo': {
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.matchTitle === 'string' ? args.matchTitle.trim() : '';
      const matched =
        snapshot.todos.find((t) => rawId && t.id === rawId) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      const patch: UpdateTodoPatch = {};
      if (typeof args.title === 'string') {
        const clean = stripEmojiFromText(args.title);
        if (clean && clean !== matched.title) patch.title = clean;
      }
      if (typeof args.text === 'string') {
        const clean = stripEmojiFromText(args.text);
        if (clean !== (matched.text ?? '')) patch.text = clean;
      }
      if (typeof args.listId === 'string' && args.listId.trim()) {
        const resolved = resolveTodoListId(args.listId, snapshot.todoLists);
        if (resolved !== resolveItemListId(matched, snapshot.todoLists)) patch.listId = resolved;
      }
      let parentTitle: string | undefined;
      if ('parentId' in args) {
        if (args.parentId === null || args.parentId === '') {
          if (matched.parentId) patch.parentId = null;
        } else if (typeof args.parentId === 'string') {
          const hasChildren = snapshot.todos.some((c) => c.parentId === matched.id);
          const parentObj = snapshot.todos.find(
            (t) => t.id === args.parentId && t.id !== matched.id && !t.parentId
          );
          if (parentObj && !hasChildren && parentObj.id !== matched.parentId) {
            patch.parentId = parentObj.id;
            parentTitle = parentObj.title;
          }
        }
      }
      if ('icon' in args) {
        if (args.icon === null || args.icon === '') {
          if (matched.icon) patch.icon = null;
        } else if (
          typeof args.icon === 'string' &&
          TODO_LIST_ICONS.includes(args.icon.trim() as TodoListIcon)
        ) {
          const nextIcon = args.icon.trim() as TodoListIcon;
          if (nextIcon !== matched.icon) patch.icon = nextIcon;
        }
      }
      if ('color' in args) {
        if (args.color === null || args.color === '') {
          if (matched.color) patch.color = null;
        } else if (typeof args.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.color.trim())) {
          const nextColor = args.color.trim().toLowerCase();
          if (nextColor !== matched.color) patch.color = nextColor;
        }
      }
      if ('dueDate' in args) {
        if (args.dueDate === null || args.dueDate === '') {
          if (matched.dueDate) patch.dueDate = null;
        } else {
          const nd = normalizeDateString(args.dueDate, '');
          if (nd && nd !== matched.dueDate) patch.dueDate = nd;
        }
      }
      if ('dueTime' in args) {
        if (args.dueTime === null || args.dueTime === '') {
          if (matched.dueTime) patch.dueTime = null;
        } else {
          const nt = normalizeTimeString(args.dueTime, '');
          if (nt && nt !== matched.dueTime) patch.dueTime = nt;
        }
      }
      if (
        typeof args.priority === 'string' &&
        VALID_TODO_PRIORITIES.has(args.priority as TodoPriority) &&
        args.priority !== (matched.priority ?? 'none')
      ) {
        patch.priority = args.priority as TodoPriority;
      }
      if (typeof args.flagged === 'boolean' && args.flagged !== Boolean(matched.flagged)) {
        patch.flagged = args.flagged;
      }
      if (
        typeof args.repeat === 'string' &&
        VALID_TODO_REPEATS.has(args.repeat as TodoRepeat) &&
        args.repeat !== (matched.repeat ?? 'none')
      ) {
        patch.repeat = args.repeat as TodoRepeat;
      }

      if (Object.keys(patch).length === 0) return null;

      const previous: Partial<Omit<TodoItem, 'id' | 'dateAdded'>> = {
        title: matched.title,
        text: matched.text,
        listId: matched.listId,
        parentId: matched.parentId,
        icon: matched.icon,
        color: matched.color,
        dueDate: matched.dueDate,
        dueTime: matched.dueTime,
        priority: matched.priority ?? 'none',
        flagged: Boolean(matched.flagged),
        repeat: matched.repeat ?? 'none',
        repeatAnchorDay: matched.repeatAnchorDay,
      };

      return {
        id: makeActionId('act_upd_todo'),
        kind: 'update_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          originalTitle: matched.title,
          patch,
          previous,
          ...(parentTitle ? { parentTitle } : {}),
        },
      };
    }

    case 'batch_update_todos': {
      const rawIds = Array.isArray(args.todoIds) ? args.todoIds : [];
      const seen = new Set<string>();
      const matchedItems: Array<{
        todoId: string;
        title: string;
        selected: boolean;
        previous: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>;
      }> = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string') continue;
        const id = rawId.trim();
        if (!id || seen.has(id)) continue;
        const found = snapshot.todos.find((t) => t.id === id);
        if (!found) continue;
        seen.add(id);
        matchedItems.push({
          todoId: found.id,
          title: found.title,
          selected: true,
          previous: {
            listId: found.listId,
            icon: found.icon,
            color: found.color,
            dueDate: found.dueDate,
            dueTime: found.dueTime,
            priority: found.priority ?? 'none',
            flagged: Boolean(found.flagged),
            repeat: found.repeat ?? 'none',
            repeatAnchorDay: found.repeatAnchorDay,
          },
        });
      }
      if (matchedItems.length === 0) return null;

      const patch: Pick<
        UpdateTodoPatch,
        'listId' | 'dueDate' | 'dueTime' | 'priority' | 'flagged' | 'repeat' | 'icon' | 'color'
      > = {};
      if (typeof args.listId === 'string' && args.listId.trim()) {
        patch.listId = resolveTodoListId(args.listId, snapshot.todoLists);
      }
      if ('dueDate' in args) {
        if (args.dueDate === null || args.dueDate === '') patch.dueDate = null;
        else {
          const nd = normalizeDateString(args.dueDate, '');
          if (nd) patch.dueDate = nd;
        }
      }
      if ('dueTime' in args) {
        if (args.dueTime === null || args.dueTime === '') patch.dueTime = null;
        else {
          const nt = normalizeTimeString(args.dueTime, '');
          if (nt) patch.dueTime = nt;
        }
      }
      if (typeof args.priority === 'string' && VALID_TODO_PRIORITIES.has(args.priority as TodoPriority)) {
        patch.priority = args.priority as TodoPriority;
      }
      if (typeof args.flagged === 'boolean') {
        patch.flagged = args.flagged;
      }
      if (typeof args.repeat === 'string' && VALID_TODO_REPEATS.has(args.repeat as TodoRepeat)) {
        patch.repeat = args.repeat as TodoRepeat;
      }
      if ('icon' in args) {
        if (args.icon === null || args.icon === '') patch.icon = null;
        else if (
          typeof args.icon === 'string' &&
          TODO_LIST_ICONS.includes(args.icon.trim() as TodoListIcon)
        ) {
          patch.icon = args.icon.trim() as TodoListIcon;
        }
      }
      if ('color' in args) {
        if (args.color === null || args.color === '') patch.color = null;
        else if (typeof args.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.color.trim())) {
          patch.color = args.color.trim().toLowerCase();
        }
      }
      if (Object.keys(patch).length === 0) return null;

      return {
        id: makeActionId('act_batch_upd_todo'),
        kind: 'batch_update_todos',
        status: 'pending',
        payload: {
          items: matchedItems,
          patch,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason) }
            : {}),
        },
      };
    }

    case 'batch_complete_todos': {
      const rawIds = Array.isArray(args.todoIds) ? args.todoIds : [];
      const seen = new Set<string>();
      const matchedItems: Array<{ todoId: string; title: string; selected: boolean }> = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string') continue;
        const id = rawId.trim();
        if (!id || seen.has(id)) continue;
        const found = snapshot.todos.find((t) => t.id === id);
        if (!found) continue;
        seen.add(id);
        matchedItems.push({ todoId: found.id, title: found.title, selected: true });
      }
      if (matchedItems.length === 0) return null;
      return {
        id: makeActionId('act_batch_done_todo'),
        kind: 'batch_complete_todos',
        status: 'pending',
        payload: {
          items: matchedItems,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason) }
            : {}),
        },
      };
    }

    case 'add_todo_list': {
      const name = typeof args.name === 'string' ? stripEmojiFromText(args.name) : '';
      if (!name) return null;
      const color = normalizeHexColor(args.color, '#007aff');
      const rawIcon = typeof args.icon === 'string' ? args.icon.trim() : '';
      const icon: TodoListIcon = TODO_LIST_ICONS.includes(rawIcon as TodoListIcon)
        ? (rawIcon as TodoListIcon)
        : 'list';
      return {
        id: makeActionId('act_add_list'),
        kind: 'add_todo_list',
        status: 'pending',
        payload: { name, color, icon },
      };
    }

    case 'update_todo_list': {
      const rawId = typeof args.listId === 'string' ? args.listId.trim() : '';
      const rawName = typeof args.matchName === 'string' ? args.matchName.trim().toLowerCase() : '';
      const matched =
        snapshot.todoLists.find((l) => rawId && l.id === rawId) ??
        snapshot.todoLists.find((l) => rawName && l.name.toLowerCase() === rawName) ??
        snapshot.todoLists.find((l) => rawName && l.name.toLowerCase().includes(rawName));
      if (!matched) return null;
      const nextName =
        typeof args.name === 'string' && stripEmojiFromText(args.name)
          ? stripEmojiFromText(args.name)
          : undefined;
      const rawColor = typeof args.color === 'string' ? args.color.trim() : '';
      const nextColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : undefined;
      const rawIcon = typeof args.icon === 'string' ? args.icon.trim() : '';
      const nextIcon = TODO_LIST_ICONS.includes(rawIcon as TodoListIcon)
        ? (rawIcon as TodoListIcon)
        : undefined;
      if (
        (nextName === undefined || nextName === matched.name) &&
        (nextColor === undefined || nextColor === matched.color) &&
        (nextIcon === undefined || nextIcon === matched.icon)
      ) {
        return null;
      }
      return {
        id: makeActionId('act_upd_list'),
        kind: 'update_todo_list',
        status: 'pending',
        payload: {
          listId: matched.id,
          originalName: matched.name,
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(nextColor !== undefined ? { color: nextColor } : {}),
          ...(nextIcon !== undefined ? { icon: nextIcon } : {}),
          previous: {
            name: matched.name,
            color: matched.color,
            icon: matched.icon,
          },
        },
      };
    }

    case 'delete_todo_list': {
      if (snapshot.todoLists.length <= 1) return null;
      const rawId = typeof args.listId === 'string' ? args.listId.trim() : '';
      const rawName = typeof args.name === 'string' ? args.name.trim().toLowerCase() : '';
      const matched =
        snapshot.todoLists.find((l) => rawId && l.id === rawId) ??
        snapshot.todoLists.find((l) => rawName && l.name.toLowerCase() === rawName) ??
        snapshot.todoLists.find((l) => rawName && l.name.toLowerCase().includes(rawName));
      if (!matched) return null;
      const affectedTodoCount = snapshot.todos.filter(
        (t) => resolveItemListId(t, snapshot.todoLists) === matched.id
      ).length;
      const affectedHistoryCount = (snapshot.todosHistory ?? []).filter(
        (t) => resolveItemListId(t, snapshot.todoLists) === matched.id
      ).length;
      return {
        id: makeActionId('act_del_list'),
        kind: 'delete_todo_list',
        status: 'pending',
        payload: {
          listId: matched.id,
          name: matched.name,
          affectedTodoCount,
          affectedHistoryCount,
        },
      };
    }

    case 'delete_todo_history': {
      const history = snapshot.todosHistory ?? [];
      const rawId = typeof args.historyId === 'string' ? args.historyId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim().toLowerCase() : '';
      const matched =
        history.find((h) => rawId && h.id === rawId) ??
        history.find((h) => rawTitle && h.title.toLowerCase() === rawTitle) ??
        history.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle));
      if (!matched) return null;
      return {
        id: makeActionId('act_del_hist'),
        kind: 'delete_todo_history',
        status: 'pending',
        payload: {
          historyId: matched.id,
          title: matched.title,
          dateCompleted: matched.dateCompleted,
        },
      };
    }

    case 'clear_todo_history': {
      const history = snapshot.todosHistory ?? [];
      if (history.length === 0) return null;
      const rawListId = typeof args.listId === 'string' ? args.listId.trim() : '';
      let targetList: TodoList | undefined;
      if (rawListId) {
        const lower = rawListId.toLowerCase();
        targetList =
          snapshot.todoLists.find((l) => l.id === rawListId) ??
          snapshot.todoLists.find((l) => l.name.toLowerCase() === lower) ??
          snapshot.todoLists.find((l) => l.name.toLowerCase().includes(lower));
        if (!targetList) return null;
      }
      const affected = targetList
        ? history.filter((t) => resolveItemListId(t, snapshot.todoLists) === targetList!.id)
        : history;
      if (affected.length === 0) return null;
      return {
        id: makeActionId('act_clr_hist'),
        kind: 'clear_todo_history',
        status: 'pending',
        payload: {
          ...(targetList ? { listId: targetList.id, listName: targetList.name } : {}),
          count: affected.length,
        },
      };
    }

    case 'complete_todo': {
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        snapshot.todos.find((t) => rawId && t.id === rawId) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_done'),
        kind: 'complete_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          title: matched.title,
        },
      };
    }

    case 'add_note': {
      const text = typeof args.text === 'string' ? stripEmojiFromText(args.text) : '';
      if (!text) return null;
      return {
        id: makeActionId('act_note'),
        kind: 'add_note',
        status: 'pending',
        payload: { text },
      };
    }

    case 'add_habit': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const timeframe =
        typeof args.timeframe === 'string' && VALID_HABIT_TIMEFRAMES.has(args.timeframe as HabitTimeframe)
          ? (args.timeframe as HabitTimeframe)
          : 'day';
      const dayPeriod =
        typeof args.dayPeriod === 'number' && Number.isFinite(args.dayPeriod)
          ? Math.max(1, Math.min(30, Math.round(args.dayPeriod)))
          : 1;
      const weekDays = Array.isArray(args.weekDays)
        ? Array.from(
            new Set(
              args.weekDays
                .map((v) => Number(v))
                .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
            )
          ).sort((a, b) => a - b)
        : [0, 1, 2, 3, 4, 5, 6];
      const monthDays = Array.isArray(args.monthDays)
        ? Array.from(
            new Set(
              args.monthDays
                .map((v) => Number(v))
                .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31)
            )
          ).sort((a, b) => a - b)
        : [1];

      const description =
        typeof args.description === 'string' ? stripEmojiFromText(args.description) : '';
      const inferred = inferHabitAppearance(title, description);
      const rawIconIndex =
        typeof args.iconIndex === 'number' && Number.isFinite(args.iconIndex)
          ? Math.round(args.iconIndex)
          : null;
      const icon =
        rawIconIndex !== null && rawIconIndex >= 1 && rawIconIndex <= 63
          ? `./static/images/habit-icons/${rawIconIndex}.png`
          : inferred.icon;
      const rawColor = typeof args.color === 'string' ? args.color.trim() : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : inferred.color;

      return {
        id: makeActionId('act_habit'),
        kind: 'add_habit',
        status: 'pending',
        payload: {
          title,
          description,
          timeframe,
          dayPeriod,
          weekDays: weekDays.length > 0 ? weekDays : [0, 1, 2, 3, 4, 5, 6],
          monthDays: monthDays.length > 0 ? monthDays : [1],
          color,
          icon,
        },
      };
    }

    case 'checkin_habit': {
      const rawId = typeof args.habitId === 'string' ? args.habitId.trim() : '';
      const rawTitle = typeof args.habitTitle === 'string' ? args.habitTitle.trim() : '';
      const matched =
        snapshot.habits.find((h) => rawId && h.id === rawId) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_checkin'),
        kind: 'checkin_habit',
        status: 'pending',
        payload: {
          habitId: matched.id,
          habitTitle: matched.title,
          dateKey: normalizeDateString(args.dateKey, todayKey),
        },
      };
    }

    case 'uncomplete_todo': {
      const history = snapshot.todosHistory ?? [];
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        history.find((t) => rawId && t.id === rawId) ??
        history.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        history.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_uncomplete'),
        kind: 'uncomplete_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          title: matched.title,
          dateCompleted: matched.dateCompleted,
        },
      };
    }

    case 'uncheckin_habit': {
      const rawId = typeof args.habitId === 'string' ? args.habitId.trim() : '';
      const rawTitle = typeof args.habitTitle === 'string' ? args.habitTitle.trim() : '';
      const matched =
        snapshot.habits.find((h) => rawId && h.id === rawId) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_uncheckin'),
        kind: 'uncheckin_habit',
        status: 'pending',
        payload: {
          habitId: matched.id,
          habitTitle: matched.title,
          dateKey: normalizeDateString(args.dateKey, todayKey),
        },
      };
    }

    case 'delete_todo': {
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        snapshot.todos.find((t) => rawId && t.id === rawId) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.todos.find((t) => rawTitle && t.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;
      const childCount = !matched.parentId
        ? snapshot.todos.filter((t) => t.parentId === matched.id).length
        : 0;

      return {
        id: makeActionId('act_del_todo'),
        kind: 'delete_todo',
        status: 'pending',
        payload: {
          todoId: matched.id,
          title: matched.title,
          dueDate: matched.dueDate,
          dueTime: matched.dueTime,
          childCount,
        },
      };
    }

    case 'delete_habit': {
      const rawId = typeof args.habitId === 'string' ? args.habitId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched =
        snapshot.habits.find((h) => rawId && h.id === rawId) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase() === rawTitle.toLowerCase()) ??
        snapshot.habits.find((h) => rawTitle && h.title.toLowerCase().includes(rawTitle.toLowerCase()));
      if (!matched) return null;

      return {
        id: makeActionId('act_del_habit'),
        kind: 'delete_habit',
        status: 'pending',
        payload: {
          habitId: matched.id,
          title: matched.title,
        },
      };
    }

    case 'delete_note': {
      const rawId = typeof args.noteId === 'string' ? args.noteId.trim() : '';
      const rawKeyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const matched =
        snapshot.notes.find((n) => rawId && n.id === rawId) ??
        (rawKeyword
          ? snapshot.notes.find((n) => n.text.toLowerCase().includes(rawKeyword))
          : undefined);
      if (!matched) return null;

      return {
        id: makeActionId('act_del_note'),
        kind: 'delete_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          preview: matched.text.slice(0, 120),
        },
      };
    }

    case 'delete_calendar_event': {
      const rawId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim().toLowerCase() : '';
      const rawDate = normalizeDateString(args.startDate, '');
      const candidates = rawDate
        ? snapshot.calendarEvents.filter((ev) => ev.startDate === rawDate)
        : snapshot.calendarEvents;
      const pool = candidates.length > 0 ? candidates : snapshot.calendarEvents;

      const matched =
        snapshot.calendarEvents.find((ev) => rawId && ev.id === rawId) ??
        pool.find((ev) => rawTitle && ev.title.toLowerCase() === rawTitle) ??
        pool.find((ev) => rawTitle && ev.title.toLowerCase().includes(rawTitle));
      if (!matched) return null;

      return {
        id: makeActionId('act_del_cal'),
        kind: 'delete_calendar_event',
        status: 'pending',
        payload: {
          eventId: matched.id,
          title: matched.title,
          startDate: matched.startDate,
          endDate: matched.endDate,
          allDay: matched.allDay,
          startTime: matched.startTime,
          endTime: matched.endTime,
        },
      };
    }

    case 'add_countdown': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const mode: 'date' | 'timer' = args.mode === 'timer' ? 'timer' : 'date';
      const defaultTarget = formatDateOffset(now, 30);
      const targetDate = normalizeDateString(args.targetDate, defaultTarget);
      const durationSec =
        typeof args.durationSec === 'number' && Number.isFinite(args.durationSec)
          ? Math.max(60, Math.min(86400, Math.round(args.durationSec)))
          : 1500;
      const accentColor = normalizeHexColor(args.accentColor, '#007aff');

      return {
        id: makeActionId('act_cd_add'),
        kind: 'add_countdown',
        status: 'pending',
        payload: {
          mode,
          title,
          targetDate,
          durationSec,
          accentColor,
        },
      };
    }

    case 'update_countdown': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawMatchTitle =
        typeof args.matchTitle === 'string'
          ? args.matchTitle.trim()
          : typeof args.title === 'string'
          ? args.title.trim()
          : '';
      const matched = resolveCountdownRef(countdowns, rawRefId, rawMatchTitle);
      if (!matched) return null;

      const nextTitle =
        typeof args.title === 'string' && stripEmojiFromText(args.title)
          ? stripEmojiFromText(args.title)
          : matched.data.title || (matched.data.mode === 'date' ? '目标倒计时' : '专注倒计时');
      const nextTargetDate = normalizeDateString(
        args.targetDate,
        matched.data.targetDate || formatDateOffset(now, 30)
      );
      const nextDurationSec =
        typeof args.durationSec === 'number' && Number.isFinite(args.durationSec)
          ? Math.max(60, Math.min(86400, Math.round(args.durationSec)))
          : Math.max(60, matched.data.durationSec ?? 1500);
      const nextAccentColor = normalizeHexColor(
        args.accentColor,
        matched.data.accentColor || '#007aff'
      );

      return {
        id: makeActionId('act_cd_upd'),
        kind: 'update_countdown',
        status: 'pending',
        payload: {
          refId: matched.refId,
          screenId: matched.screenId,
          itemId: matched.itemId,
          stackIndex: matched.stackIndex,
          mode: matched.data.mode,
          title: nextTitle,
          targetDate: nextTargetDate,
          durationSec: nextDurationSec,
          accentColor: nextAccentColor,
        },
      };
    }

    case 'delete_countdown': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const matched = resolveCountdownRef(countdowns, rawRefId, rawTitle);
      if (!matched) return null;

      return {
        id: makeActionId('act_cd_del'),
        kind: 'delete_countdown',
        status: 'pending',
        payload: {
          refId: matched.refId,
          screenId: matched.screenId,
          itemId: matched.itemId,
          stackIndex: matched.stackIndex,
          mode: matched.data.mode,
          title: matched.data.title || (matched.data.mode === 'date' ? '目标倒计时' : '专注倒计时'),
          targetDate: matched.data.targetDate,
          durationSec: matched.data.durationSec,
        },
      };
    }

    case 'add_bookmark': {
      const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
      if (!rawUrl || !isSafeHttpLikeUrl(rawUrl)) return null;
      const url = normalizeUrl(rawUrl);
      const preset = matchPresetBookmarkMeta(url);
      const libMatch = findLibraryEntryByUrl(url, snapshot.libraryEntries);
      const rawTitle = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      const title =
        rawTitle || libMatch?.title || preset.matchedTitle || formatDisplayDomain(url) || url;
      const target = args.target === 'dock' ? 'dock' : 'desktop';
      const previewType =
        args.previewType === 'text'
          ? 'text'
          : args.previewType === 'icon'
          ? 'icon'
          : libMatch?.previewType === 'text'
          ? 'text'
          : 'icon';
      const iconFit: 'cover' | 'contain' =
        args.iconFit === 'contain'
          ? 'contain'
          : args.iconFit === 'cover'
          ? 'cover'
          : libMatch?.iconFit === 'contain'
          ? 'contain'
          : 'cover';
      const background = normalizeHexColor(
        args.background,
        libMatch?.background || preset.background
      );
      const icon = libMatch?.icon || preset.icon;
      const iconBg = libMatch?.iconBg || preset.iconBg;
      const duplicateLocation = findDuplicateBookmarkLocation(url, snapshot.bookmarks);

      return {
        id: makeActionId('act_bm_add'),
        kind: 'add_bookmark',
        status: 'pending',
        payload: {
          title,
          url,
          target,
          previewType,
          iconFit,
          background,
          ...(icon ? { icon } : {}),
          ...(iconBg ? { iconBg } : {}),
          ...(duplicateLocation ? { duplicateLocation } : {}),
        },
      };
    }

    case 'delete_bookmark': {
      const all = snapshot.bookmarks ?? [];
      if (all.length === 0) return null;
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim().toLowerCase() : '';
      const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
      const rawLocation =
        args.location === 'dock' || args.location === 'desktop' ? args.location : undefined;
      const rawScreenIndex =
        typeof args.screenIndex === 'number' && Number.isInteger(args.screenIndex) && args.screenIndex > 0
          ? args.screenIndex
          : undefined;
      const rawFolderTitle =
        typeof args.folderTitle === 'string' ? args.folderTitle.trim().toLowerCase() : '';

      let matched = rawRefId ? all.find((b) => b.refId === rawRefId) : undefined;
      if (!matched) {
        let pool = all;
        if (rawLocation) pool = pool.filter((b) => b.location === rawLocation);
        if (rawScreenIndex !== undefined) {
          pool = pool.filter((b) => b.screenIndex === rawScreenIndex);
        }
        if (rawFolderTitle) {
          pool = pool.filter((b) => (b.folderTitle ?? '').toLowerCase().includes(rawFolderTitle));
        }
        if (pool.length === 0) return null;

        const normUrl = rawUrl ? normalizeUrlForCompare(rawUrl) : '';
        const lowerUrl = rawUrl.toLowerCase();

        matched =
          (normUrl ? pool.find((b) => normalizeUrlForCompare(b.url) === normUrl) : undefined) ??
          (rawTitle ? pool.find((b) => b.title.trim().toLowerCase() === rawTitle) : undefined) ??
          (lowerUrl ? pool.find((b) => b.url.toLowerCase().includes(lowerUrl)) : undefined) ??
          (rawTitle
            ? pool.find(
                (b) =>
                  b.title.toLowerCase().includes(rawTitle) || b.url.toLowerCase().includes(rawTitle)
              )
            : undefined);
      }

      if (!matched || !matched.refId) return null;

      return {
        id: makeActionId('act_bm_del'),
        kind: 'delete_bookmark',
        status: 'pending',
        payload: {
          refId: matched.refId,
          title: matched.title,
          url: matched.url,
          location: matched.location,
          ...(matched.screenId ? { screenId: matched.screenId } : {}),
          ...(typeof matched.screenIndex === 'number' ? { screenIndex: matched.screenIndex } : {}),
          ...(matched.screenName ? { screenName: matched.screenName } : {}),
          ...(matched.itemId ? { itemId: matched.itemId } : {}),
          ...(matched.dockId ? { dockId: matched.dockId } : {}),
          ...(matched.folderId ? { folderId: matched.folderId } : {}),
          ...(matched.folderTitle ? { folderTitle: matched.folderTitle } : {}),
          ...(matched.bookmarkId ? { bookmarkId: matched.bookmarkId } : {}),
          ...(matched.icon ? { icon: matched.icon } : {}),
          ...(matched.iconBg ? { iconBg: matched.iconBg } : {}),
          ...(matched.background ? { background: matched.background } : {}),
          ...(matched.previewType ? { previewType: matched.previewType } : {}),
          ...(matched.iconFit ? { iconFit: matched.iconFit } : {}),
        },
      };
    }

    case 'create_bookmark_folder': {
      const rawTitle = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      const folderTitle = rawTitle || (snapshot.lang === 'en' ? 'New Folder' : '新建文件夹');
      const target = args.target === 'dock' ? 'dock' : 'desktop';
      const rawBookmarks = Array.isArray(args.bookmarks) ? args.bookmarks : [];
      const seen = new Set<string>();
      const items: Array<{
        id: string;
        title: string;
        url: string;
        selected: boolean;
        background: string;
        icon?: string;
        iconBg?: string;
        previewType: 'icon' | 'text';
        iconFit: 'cover' | 'contain';
      }> = [];

      for (const entry of rawBookmarks) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as { title?: unknown; url?: unknown };
        const rawUrl = typeof record.url === 'string' ? record.url.trim() : '';
        if (!rawUrl || !isSafeHttpLikeUrl(rawUrl)) continue;
        const url = normalizeUrl(rawUrl);
        const key = normalizeUrlForCompare(url);
        if (!key || seen.has(key)) continue;
        seen.add(key);

        const preset = matchPresetBookmarkMeta(url);
        const libMatch = findLibraryEntryByUrl(url, snapshot.libraryEntries);
        const itemTitle =
          (typeof record.title === 'string' ? stripEmojiFromText(record.title) : '') ||
          libMatch?.title ||
          preset.matchedTitle ||
          formatDisplayDomain(url) ||
          url;
        const icon = libMatch?.icon || preset.icon;
        const iconBg = libMatch?.iconBg || preset.iconBg;

        items.push({
          id: makeActionId('fbi'),
          title: itemTitle,
          url,
          selected: true,
          background: normalizeHexColor(libMatch?.background, preset.background),
          ...(icon ? { icon } : {}),
          ...(iconBg ? { iconBg } : {}),
          previewType: libMatch?.previewType === 'text' ? 'text' : 'icon',
          iconFit: libMatch?.iconFit === 'contain' ? 'contain' : 'cover',
        });

        if (items.length >= 40) break;
      }

      if (items.length === 0) return null;

      return {
        id: makeActionId('act_bm_folder'),
        kind: 'create_bookmark_folder',
        status: 'pending',
        payload: {
          title: folderTitle,
          target,
          items,
        },
      };
    }

    case 'reply_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      const body = typeof args.body === 'string' ? args.body.trim() : '';
      if (!messageId || !body) return null;
      return {
        id: makeActionId('act_mail_reply'),
        kind: 'reply_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          to: typeof args.to === 'string' ? args.to.trim() : '',
          ...(typeof args.cc === 'string' && args.cc.trim() ? { cc: args.cc.trim() } : {}),
          ...(typeof args.bcc === 'string' && args.bcc.trim() ? { bcc: args.bcc.trim() } : {}),
          ...(args.replyAll === true ? { replyAll: true } : {}),
          subject: typeof args.subject === 'string' ? args.subject.trim() : '',
          body,
        },
      };
    }

    case 'trash_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      if (!messageId) return null;
      return {
        id: makeActionId('act_mail_trash'),
        kind: 'trash_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          subject: typeof args.subject === 'string' ? args.subject.trim() : '',
          from: typeof args.from === 'string' ? args.from.trim() : '',
        },
      };
    }

    case 'mark_emails_read': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : 'all';
      const provider: 'all' | 'gmail' | 'outlook' =
        rawProvider === 'gmail' || rawProvider === 'outlook' ? rawProvider : 'all';
      const read = typeof args.read === 'boolean' ? args.read : true;
      const markAllUnread = Boolean(args.markAllUnread);
      const items = parseEmailActionItems(args);
      if (!markAllUnread && items.length === 0) return null;
      return {
        id: makeActionId('act_mail_read'),
        kind: 'mark_emails_read',
        status: 'pending',
        payload: {
          provider,
          read,
          ...(markAllUnread ? { markAllUnread: true } : {}),
          items,
        },
      };
    }

    case 'batch_trash_emails': {
      const items = parseEmailActionItems(args);
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_mail_btrash'),
        kind: 'batch_trash_emails',
        status: 'pending',
        payload: { items },
      };
    }

    case 'send_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const to = typeof args.to === 'string' ? args.to.trim() : '';
      const body = typeof args.body === 'string' ? args.body.trim() : '';
      if (!to || !body) return null;
      return {
        id: makeActionId('act_mail_send'),
        kind: 'send_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          to,
          ...(typeof args.cc === 'string' && args.cc.trim() ? { cc: args.cc.trim() } : {}),
          ...(typeof args.bcc === 'string' && args.bcc.trim() ? { bcc: args.bcc.trim() } : {}),
          subject: typeof args.subject === 'string' ? args.subject.trim() : '',
          body,
        },
      };
    }

    case 'archive_emails': {
      const items = parseEmailActionItems(args);
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_mail_archive'),
        kind: 'archive_emails',
        status: 'pending',
        payload: { items },
      };
    }

    case 'star_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      if (!messageId) return null;
      const starred = typeof args.starred === 'boolean' ? args.starred : true;
      return {
        id: makeActionId('act_mail_star'),
        kind: 'star_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          starred,
          ...(typeof args.subject === 'string' && args.subject.trim()
            ? { subject: args.subject.trim() }
            : {}),
          ...(typeof args.from === 'string' && args.from.trim() ? { from: args.from.trim() } : {}),
        },
      };
    }

    case 'restore_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      if (!messageId) return null;
      return {
        id: makeActionId('act_mail_restore'),
        kind: 'restore_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          ...(typeof args.subject === 'string' && args.subject.trim()
            ? { subject: args.subject.trim() }
            : {}),
          ...(typeof args.from === 'string' && args.from.trim() ? { from: args.from.trim() } : {}),
        },
      };
    }

    case 'create_draft': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const body = typeof args.body === 'string' ? args.body.trim() : '';
      if (!body) return null;
      return {
        id: makeActionId('act_mail_draft'),
        kind: 'create_draft',
        status: 'pending',
        payload: {
          provider: rawProvider,
          to: typeof args.to === 'string' ? args.to.trim() : '',
          ...(typeof args.cc === 'string' && args.cc.trim() ? { cc: args.cc.trim() } : {}),
          ...(typeof args.bcc === 'string' && args.bcc.trim() ? { bcc: args.bcc.trim() } : {}),
          subject: typeof args.subject === 'string' ? args.subject.trim() : '',
          body,
        },
      };
    }

    case 'forward_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      const to = typeof args.to === 'string' ? args.to.trim() : '';
      if (!messageId || !to) return null;
      return {
        id: makeActionId('act_mail_forward'),
        kind: 'forward_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          to,
          ...(typeof args.cc === 'string' && args.cc.trim() ? { cc: args.cc.trim() } : {}),
          comment: typeof args.comment === 'string' ? args.comment.trim() : '',
          ...(typeof args.subject === 'string' && args.subject.trim()
            ? { subject: args.subject.trim() }
            : {}),
        },
      };
    }

    case 'mark_spam': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      if (!messageId) return null;
      const spam = typeof args.spam === 'boolean' ? args.spam : true;
      return {
        id: makeActionId('act_mail_spam'),
        kind: 'mark_spam',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          spam,
          ...(typeof args.subject === 'string' && args.subject.trim()
            ? { subject: args.subject.trim() }
            : {}),
          ...(typeof args.from === 'string' && args.from.trim() ? { from: args.from.trim() } : {}),
        },
      };
    }

    case 'add_weather_city': {
      const rawCity = typeof args.city === 'string' ? args.city.trim() : '';
      const cleanCity = stripEmojiFromText(rawCity).trim();
      if (!cleanCity) return null;
      const existing = findMatchingSavedCity(snapshot.weatherCities ?? [], cleanCity);
      return {
        id: makeActionId('act_wcity_add'),
        kind: 'add_weather_city',
        status: 'pending',
        payload: {
          query: cleanCity,
          locationId: existing?.locationId ?? '',
          name: existing?.name ?? cleanCity,
          ...(existing?.adm1 ? { adm1: existing.adm1 } : {}),
          ...(existing?.adm2 ? { adm2: existing.adm2 } : {}),
          ...(existing?.coord ? { coord: existing.coord } : {}),
          ...(existing ? { alreadySaved: true, lookupStatus: 'resolved' as const } : {}),
        },
      };
    }

    case 'remove_weather_city': {
      const rawCity = typeof args.city === 'string' ? args.city.trim() : '';
      const rawCityId = typeof args.cityId === 'string' ? args.cityId.trim() : '';
      const cities = snapshot.weatherCities ?? [];
      const matched =
        (rawCityId ? cities.find((c) => c.id === rawCityId || c.locationId === rawCityId) : undefined) ??
        (rawCity ? findMatchingSavedCity(cities, rawCity) : undefined);
      if (!matched) return null;
      return {
        id: makeActionId('act_wcity_del'),
        kind: 'remove_weather_city',
        status: 'pending',
        payload: {
          cityId: matched.id,
          locationId: matched.locationId,
          name: matched.name,
          ...(matched.adm1 ? { adm1: matched.adm1 } : {}),
          ...(matched.adm2 ? { adm2: matched.adm2 } : {}),
        },
      };
    }

    case 'move_email': {
      const rawProvider = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : '';
      if (rawProvider !== 'gmail' && rawProvider !== 'outlook') return null;
      const messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';
      const folderId = typeof args.folderId === 'string' ? args.folderId.trim() : '';
      if (!messageId || !folderId) return null;
      return {
        id: makeActionId('act_mail_move'),
        kind: 'move_email',
        status: 'pending',
        payload: {
          provider: rawProvider,
          messageId,
          folderId,
          ...(typeof args.folderName === 'string' && args.folderName.trim()
            ? { folderName: args.folderName.trim() }
            : {}),
          ...(typeof args.subject === 'string' && args.subject.trim()
            ? { subject: args.subject.trim() }
            : {}),
          ...(typeof args.from === 'string' && args.from.trim() ? { from: args.from.trim() } : {}),
        },
      };
    }

    default:
      return null;
  }
}
