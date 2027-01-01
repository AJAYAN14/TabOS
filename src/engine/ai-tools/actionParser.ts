import type {
  CalculatorAngleUnit,
  CalculatorMode,
  CalculatorToolId,
  CalendarColorId,
  CalendarGroup,
  CalendarNotificationStatus,
  CalendarRepeat,
  CalendarWidgetViewType,
  ClockViewType,
  HabitTimeframe,
  HolidayRegion,
  NoteFolder,
  NoteItem,
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoRepeat,
  TodoSmartView,
  UnitCategory,
  WorldClockSlot,
} from '../../types';
import { evaluateExpression, formatCalcNumber } from '../calculator';
import {
  findWorldClockCity,
  formatHourDiffText,
  getDefaultWorldClockCities,
  getZonedClockParts,
  resolveWorldClockCityInput,
} from '../worldClock';
import {
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_ID,
  addDaysToDateKey,
  normalizeSubscriptionUrl,
} from '../calendar';
import {
  DEFAULT_TODO_LIST_ID,
  getLocalDateKey,
  inferTodoColor,
  inferTodoIcon,
  resolveItemListId,
  TODO_LIST_ICONS,
} from '../todo';
import { inferHabitAppearance } from '../habits';
import { extractChecklistItems, extractNoteTitleAndPreview } from '../noteMarkdown';
import {
  DEFAULT_NOTE_FOLDER_ID,
  getNoteFolderId,
  isNoteDeleted,
} from '../../components/modals/notepad/notesUtils';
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
  BatchUpdateCalendarEventItem,
  BookmarkSummary,
  EmailActionItem,
  LibraryEntrySummary,
  RescheduleCalendarEventItem,
  RescheduleTodoItem,
  RespondCalendarNotificationItem,
  TimeBlockPlanItem,
  UnsubscribeEmailItem,
  UpdateCalendarEventPatch,
  UpdateCalendarPrefsPayload,
  UpdateTodoPatch,
} from './types';
import type { GmailFilterActionMode } from '../../platform/mail/types';
import { MUTATING_TOOL_NAMES } from './toolSchemas';
import {
  addOneHour,
  formatDateOffset,
  makeActionId,
  matchPresetBookmarkMeta,
  normalizeDateString,
  normalizeHexColor,
  normalizeTimeString,
  resolveCalculatorWidgetTarget,
  resolveCountdownDateTarget,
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
const VALID_TODO_SMART_VIEWS = new Set<TodoSmartView>(['today', 'scheduled', 'all', 'flagged']);

const VALID_HABIT_TIMEFRAMES = new Set<HabitTimeframe>(['day', 'week', 'month']);

const VALID_CALENDAR_COLORS = new Set<CalendarColorId>(CALENDAR_COLORS.map((c) => c.id));
const VALID_HOLIDAY_REGIONS = new Set<HolidayRegion>(['auto', 'cn', 'us', 'uk', 'global']);

function normalizeAlertMinutes(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(0, Math.min(10080, Math.round(raw)));
  return clamped;
}

function normalizeTravelMinutes(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(0, Math.min(240, Math.round(raw)));
  return clamped;
}

function normalizeEventUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return isSafeHttpLikeUrl(trimmed) ? normalizeUrl(trimmed) : undefined;
}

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

function resolveNoteFolderTarget(
  raw: unknown,
  folders: readonly NoteFolder[] = []
): { id: string; name: string } | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (
    trimmed === DEFAULT_NOTE_FOLDER_ID ||
    trimmed === '备忘录' ||
    trimmed === '默认' ||
    trimmed === '默认文件夹' ||
    lower === 'default' ||
    lower === 'notes'
  ) {
    return { id: DEFAULT_NOTE_FOLDER_ID, name: '备忘录' };
  }
  const byId = folders.find((f) => f.id === trimmed);
  if (byId) return { id: byId.id, name: byId.name };
  const exact = folders.find((f) => f.name.toLowerCase() === lower);
  if (exact) return { id: exact.id, name: exact.name };
  const partial = folders.find((f) => f.name.toLowerCase().includes(lower));
  if (partial) return { id: partial.id, name: partial.name };
  return null;
}

function getNoteFolderDisplayName(
  folderId: string | undefined,
  folders: readonly NoteFolder[] = []
): string {
  const resolved = folderId || DEFAULT_NOTE_FOLDER_ID;
  if (resolved === DEFAULT_NOTE_FOLDER_ID) return '备忘录';
  return folders.find((f) => f.id === resolved)?.name ?? '备忘录';
}

function resolveNoteTarget(
  notes: readonly NoteItem[],
  rawId: unknown,
  rawQuery: unknown,
  options?: { includeDeleted?: boolean; onlyDeleted?: boolean }
): NoteItem | undefined {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  const query = typeof rawQuery === 'string' ? rawQuery.trim().toLowerCase() : '';
  const pool = notes.filter((n) => {
    const deleted = isNoteDeleted(n);
    if (options?.onlyDeleted) return deleted;
    if (!options?.includeDeleted && deleted) return false;
    return true;
  });
  if (id) {
    const byId = pool.find((n) => n.id === id);
    if (byId) return byId;
  }
  if (!query) return undefined;
  return (
    pool.find((n) => extractNoteTitleAndPreview(n).title.toLowerCase() === query) ??
    pool.find((n) => extractNoteTitleAndPreview(n).title.toLowerCase().includes(query)) ??
    pool.find((n) => n.text.toLowerCase().includes(query))
  );
}

function normalizeNoteFormat(raw: unknown): 'auto' | 'markdown' | 'plain' {
  if (raw === 'markdown' || raw === 'plain') return raw;
  return 'auto';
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
      const location =
        typeof args.location === 'string' ? stripEmojiFromText(args.location).trim() : '';
      const url = normalizeEventUrl(args.url);
      const travelTimeMinutes = normalizeTravelMinutes(args.travelTimeMinutes);
      const alertMinutes = normalizeAlertMinutes(args.alertMinutes);
      const status: 'busy' | 'free' | undefined =
        args.status === 'free' ? 'free' : args.status === 'busy' ? 'busy' : undefined;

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
          ...(location ? { location } : {}),
          ...(url ? { url } : {}),
          ...(travelTimeMinutes !== undefined ? { travelTimeMinutes } : {}),
          ...(alertMinutes !== undefined ? { alertMinutes } : {}),
          ...(status ? { status } : {}),
          notes: typeof args.notes === 'string' ? stripEmojiFromText(args.notes) : '',
        },
      };
    }

    case 'update_calendar_event': {
      const rawId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
      const rawTitle = typeof args.matchTitle === 'string' ? args.matchTitle.trim().toLowerCase() : '';
      const matchDate = normalizeDateString(args.matchDate, '');
      const pool = matchDate
        ? snapshot.calendarEvents.filter((ev) => ev.startDate === matchDate)
        : snapshot.calendarEvents;
      const matched =
        snapshot.calendarEvents.find((ev) => rawId && ev.id === rawId) ??
        pool.find((ev) => rawTitle && ev.title.toLowerCase() === rawTitle) ??
        pool.find((ev) => rawTitle && ev.title.toLowerCase().includes(rawTitle)) ??
        snapshot.calendarEvents.find((ev) => rawTitle && ev.title.toLowerCase() === rawTitle);
      if (!matched) return null;

      const patch: UpdateCalendarEventPatch = {};
      if (typeof args.title === 'string') {
        const clean = stripEmojiFromText(args.title).trim();
        if (clean && clean !== matched.title) patch.title = clean;
      }
      if (typeof args.startDate === 'string') {
        const nd = normalizeDateString(args.startDate, '');
        if (nd && nd !== matched.startDate) patch.startDate = nd;
      }
      if (typeof args.endDate === 'string') {
        const nd = normalizeDateString(args.endDate, '');
        if (nd && nd !== matched.endDate) patch.endDate = nd;
      }
      if (typeof args.allDay === 'boolean' && args.allDay !== matched.allDay) {
        patch.allDay = args.allDay;
      }
      if ('startTime' in args) {
        if (args.startTime === null || args.startTime === '') {
          if (matched.startTime) patch.startTime = null;
        } else {
          const nt = normalizeTimeString(args.startTime, '');
          if (nt && nt !== matched.startTime) patch.startTime = nt;
        }
      }
      if ('endTime' in args) {
        if (args.endTime === null || args.endTime === '') {
          if (matched.endTime) patch.endTime = null;
        } else {
          const nt = normalizeTimeString(args.endTime, '');
          if (nt && nt !== matched.endTime) patch.endTime = nt;
        }
      }
      if (typeof args.calendarId === 'string' && args.calendarId.trim()) {
        const resolved = resolveCalendarId(args.calendarId, snapshot.calendars);
        if (resolved !== matched.calendarId) patch.calendarId = resolved;
      }
      if (
        typeof args.repeat === 'string' &&
        VALID_CALENDAR_REPEATS.has(args.repeat as CalendarRepeat) &&
        args.repeat !== (matched.repeat ?? 'none')
      ) {
        patch.repeat = args.repeat as CalendarRepeat;
      }
      if ('repeatUntil' in args) {
        if (args.repeatUntil === null || args.repeatUntil === '') {
          if (matched.repeatUntil) (patch as Record<string, unknown>).repeatUntil = null;
        } else {
          const ru = normalizeDateString(args.repeatUntil, '');
          if (ru && ru !== matched.repeatUntil) (patch as Record<string, unknown>).repeatUntil = ru;
        }
      }
      if ('location' in args) {
        if (args.location === null || args.location === '') {
          if (matched.location) patch.location = null;
        } else if (typeof args.location === 'string') {
          const clean = stripEmojiFromText(args.location).trim();
          if (clean !== (matched.location ?? '')) patch.location = clean || null;
        }
      }
      if ('url' in args) {
        if (args.url === null || args.url === '') {
          if (matched.url) patch.url = null;
        } else {
          const nu = normalizeEventUrl(args.url);
          if (nu && nu !== matched.url) patch.url = nu;
        }
      }
      if ('travelTimeMinutes' in args) {
        if (args.travelTimeMinutes === null) {
          if (matched.travelTimeMinutes !== undefined) patch.travelTimeMinutes = null;
        } else {
          const tv = normalizeTravelMinutes(args.travelTimeMinutes);
          if (tv !== undefined && tv !== matched.travelTimeMinutes) patch.travelTimeMinutes = tv;
        }
      }
      if ('alertMinutes' in args) {
        const av = normalizeAlertMinutes(args.alertMinutes);
        if (av !== undefined && av !== (matched.alertMinutes ?? null)) patch.alertMinutes = av;
      }
      if (
        (args.status === 'busy' || args.status === 'free') &&
        args.status !== (matched.status ?? 'busy')
      ) {
        patch.status = args.status;
      }
      if (typeof args.notes === 'string') {
        const clean = stripEmojiFromText(args.notes);
        if (clean !== (matched.notes ?? '')) patch.notes = clean;
      }

      if (Object.keys(patch).length === 0) return null;

      const rawScope = typeof args.scope === 'string' ? args.scope.trim() : 'series';
      const scope: 'series' | 'single' | 'future' =
        rawScope === 'single' || rawScope === 'future' ? rawScope : 'series';
      const occurrenceDate = normalizeDateString(args.occurrenceDate, '');
      const effectiveScope: 'series' | 'single' | 'future' =
        (matched.repeat ?? 'none') !== 'none' && occurrenceDate ? scope : 'series';

      return {
        id: makeActionId('act_calupd'),
        kind: 'update_calendar_event',
        status: 'pending',
        payload: {
          eventId: matched.id,
          originalTitle: matched.title,
          originalDate: matched.startDate,
          originalTime: matched.startTime,
          originalAllDay: matched.allDay,
          originalRepeat: matched.repeat ?? 'none',
          ...(effectiveScope !== 'series' ? { scope: effectiveScope, occurrenceDate } : {}),
          patch,
        },
      };
    }

    case 'batch_update_calendar_events': {
      const rawIds = Array.isArray(args.eventIds) ? args.eventIds : [];
      const seen = new Set<string>();
      const items: BatchUpdateCalendarEventItem[] = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        const id = rawId.trim();
        if (seen.has(id)) continue;
        const ev = snapshot.calendarEvents.find((e) => e.id === id);
        if (!ev) continue;
        seen.add(id);
        items.push({
          eventId: ev.id,
          title: ev.title,
          startDate: ev.startDate,
          endDate: ev.endDate,
          startTime: ev.startTime,
          allDay: ev.allDay,
          selected: true,
        });
      }
      if (items.length === 0) return null;

      const dateShiftDays =
        typeof args.dateShiftDays === 'number' && Number.isFinite(args.dateShiftDays) && args.dateShiftDays !== 0
          ? Math.max(-365, Math.min(365, Math.trunc(args.dateShiftDays)))
          : undefined;
      const patch: Omit<UpdateCalendarEventPatch, 'title' | 'startDate' | 'endDate'> = {};
      if (typeof args.calendarId === 'string' && args.calendarId.trim()) {
        patch.calendarId = resolveCalendarId(args.calendarId, snapshot.calendars);
      }
      if (typeof args.allDay === 'boolean') patch.allDay = args.allDay;
      if (typeof args.repeat === 'string' && VALID_CALENDAR_REPEATS.has(args.repeat as CalendarRepeat)) {
        patch.repeat = args.repeat as CalendarRepeat;
      }
      if (args.status === 'busy' || args.status === 'free') patch.status = args.status;
      if ('travelTimeMinutes' in args) {
        if (args.travelTimeMinutes === null) patch.travelTimeMinutes = null;
        else {
          const tv = normalizeTravelMinutes(args.travelTimeMinutes);
          if (tv !== undefined) patch.travelTimeMinutes = tv;
        }
      }
      if ('alertMinutes' in args) {
        const av = normalizeAlertMinutes(args.alertMinutes);
        if (av !== undefined) patch.alertMinutes = av;
      }

      if (!dateShiftDays && Object.keys(patch).length === 0) return null;

      return {
        id: makeActionId('act_calbupd'),
        kind: 'batch_update_calendar_events',
        status: 'pending',
        payload: {
          items,
          ...(dateShiftDays !== undefined ? { dateShiftDays } : {}),
          patch,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'batch_delete_calendar_events': {
      const rawIds = Array.isArray(args.eventIds) ? args.eventIds : [];
      const seen = new Set<string>();
      const items: BatchUpdateCalendarEventItem[] = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        const id = rawId.trim();
        if (seen.has(id)) continue;
        const ev = snapshot.calendarEvents.find((e) => e.id === id);
        if (!ev) continue;
        seen.add(id);
        items.push({
          eventId: ev.id,
          title: ev.title,
          startDate: ev.startDate,
          endDate: ev.endDate,
          startTime: ev.startTime,
          allDay: ev.allDay,
          selected: true,
        });
      }
      if (items.length === 0) return null;

      return {
        id: makeActionId('act_calbdel'),
        kind: 'batch_delete_calendar_events',
        status: 'pending',
        payload: {
          items,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'add_calendar': {
      const name = typeof args.name === 'string' ? stripEmojiFromText(args.name).trim() : '';
      if (!name) return null;
      const color: CalendarColorId =
        typeof args.color === 'string' && VALID_CALENDAR_COLORS.has(args.color as CalendarColorId)
          ? (args.color as CalendarColorId)
          : CALENDAR_COLORS[snapshot.calendars.length % CALENDAR_COLORS.length].id;
      const customColorHex =
        typeof args.customColorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.customColorHex.trim())
          ? args.customColorHex.trim().toLowerCase()
          : undefined;
      const groupName =
        typeof args.groupName === 'string' ? stripEmojiFromText(args.groupName).trim() : '';
      const description =
        typeof args.description === 'string' ? stripEmojiFromText(args.description).trim() : '';

      return {
        id: makeActionId('act_caladd'),
        kind: 'add_calendar',
        status: 'pending',
        payload: {
          name,
          color,
          ...(customColorHex ? { customColorHex } : {}),
          ...(groupName ? { groupName } : {}),
          ...(description ? { description } : {}),
          ...(typeof args.ignoreAlerts === 'boolean' ? { ignoreAlerts: args.ignoreAlerts } : {}),
          ...(typeof args.visible === 'boolean' ? { visible: args.visible } : {}),
        },
      };
    }

    case 'update_calendar': {
      const rawId = typeof args.calendarId === 'string' ? args.calendarId.trim() : '';
      const rawName = typeof args.matchName === 'string' ? args.matchName.trim().toLowerCase() : '';
      const matched =
        snapshot.calendars.find((c) => rawId && c.id === rawId) ??
        snapshot.calendars.find((c) => rawName && c.name.toLowerCase() === rawName) ??
        snapshot.calendars.find((c) => rawName && c.name.toLowerCase().includes(rawName));
      if (!matched) return null;

      const patch: {
        name?: string;
        color?: CalendarColorId;
        visible?: boolean;
        groupName?: string | null;
        description?: string | null;
        ignoreAlerts?: boolean;
        customColorHex?: string | null;
      } = {};
      if (typeof args.name === 'string') {
        const clean = stripEmojiFromText(args.name).trim();
        if (clean && clean !== matched.name) patch.name = clean;
      }
      if (
        typeof args.color === 'string' &&
        VALID_CALENDAR_COLORS.has(args.color as CalendarColorId) &&
        args.color !== matched.color
      ) {
        patch.color = args.color as CalendarColorId;
      }
      if ('customColorHex' in args) {
        if (args.customColorHex === null || args.customColorHex === '') {
          if (matched.customColorHex) patch.customColorHex = null;
        } else if (
          typeof args.customColorHex === 'string' &&
          /^#[0-9a-fA-F]{6}$/.test(args.customColorHex.trim())
        ) {
          const hex = args.customColorHex.trim().toLowerCase();
          if (hex !== matched.customColorHex) patch.customColorHex = hex;
        }
      }
      if (typeof args.visible === 'boolean' && args.visible !== matched.visible) {
        patch.visible = args.visible;
      }
      if ('groupName' in args) {
        if (args.groupName === null || args.groupName === '') {
          if (matched.groupName) patch.groupName = null;
        } else if (typeof args.groupName === 'string') {
          const clean = stripEmojiFromText(args.groupName).trim();
          if (clean !== (matched.groupName ?? '')) patch.groupName = clean || null;
        }
      }
      if ('description' in args) {
        if (args.description === null || args.description === '') {
          if (matched.description) patch.description = null;
        } else if (typeof args.description === 'string') {
          const clean = stripEmojiFromText(args.description).trim();
          if (clean !== (matched.description ?? '')) patch.description = clean || null;
        }
      }
      if (typeof args.ignoreAlerts === 'boolean' && args.ignoreAlerts !== Boolean(matched.ignoreAlerts)) {
        patch.ignoreAlerts = args.ignoreAlerts;
      }
      if (Object.keys(patch).length === 0) return null;

      return {
        id: makeActionId('act_calgupd'),
        kind: 'update_calendar',
        status: 'pending',
        payload: {
          calendarId: matched.id,
          originalName: matched.name,
          patch,
        },
      };
    }

    case 'delete_calendar': {
      if (snapshot.calendars.length <= 1) return null;
      const rawId = typeof args.calendarId === 'string' ? args.calendarId.trim() : '';
      const rawName = typeof args.name === 'string' ? args.name.trim().toLowerCase() : '';
      const matched =
        snapshot.calendars.find((c) => rawId && c.id === rawId) ??
        snapshot.calendars.find((c) => rawName && c.name.toLowerCase() === rawName) ??
        snapshot.calendars.find((c) => rawName && c.name.toLowerCase().includes(rawName));
      if (!matched) return null;

      const eventCount = snapshot.calendarEvents.filter((ev) => ev.calendarId === matched.id).length;
      return {
        id: makeActionId('act_caldel'),
        kind: 'delete_calendar',
        status: 'pending',
        payload: {
          calendarId: matched.id,
          name: matched.name,
          eventCount,
          ...(matched.isSubscription ? { isSubscription: true } : {}),
        },
      };
    }

    case 'update_calendar_prefs': {
      const patch: UpdateCalendarPrefsPayload['patch'] = {};
      if (typeof args.showHolidays === 'boolean') patch.showHolidays = args.showHolidays;
      if (typeof args.showReminders === 'boolean') patch.showReminders = args.showReminders;
      if (typeof args.showAllDayEvents === 'boolean') patch.showAllDayEvents = args.showAllDayEvents;
      if (typeof args.showCompletedReminders === 'boolean') {
        patch.showCompletedReminders = args.showCompletedReminders;
      }
      if (typeof args.showTravelTime === 'boolean') patch.showTravelTime = args.showTravelTime;
      if (typeof args.defaultDurationMinutes === 'number' && Number.isFinite(args.defaultDurationMinutes)) {
        patch.defaultDurationMinutes = Math.max(15, Math.min(240, Math.round(args.defaultDurationMinutes)));
      }
      if (typeof args.dayStartHour === 'number' && Number.isFinite(args.dayStartHour)) {
        patch.dayStartHour = Math.max(0, Math.min(23, Math.round(args.dayStartHour)));
      }
      if (typeof args.dayEndHour === 'number' && Number.isFinite(args.dayEndHour)) {
        patch.dayEndHour = Math.max(1, Math.min(24, Math.round(args.dayEndHour)));
      }
      if (typeof args.holidayRegion === 'string' && VALID_HOLIDAY_REGIONS.has(args.holidayRegion as HolidayRegion)) {
        patch.holidayRegion = args.holidayRegion as HolidayRegion;
      }
      if (patch.dayStartHour !== undefined && patch.dayEndHour !== undefined && patch.dayEndHour <= patch.dayStartHour) {
        patch.dayEndHour = Math.min(24, patch.dayStartHour + 1);
      }
      if (Object.keys(patch).length === 0) return null;

      return {
        id: makeActionId('act_calprefs'),
        kind: 'update_calendar_prefs',
        status: 'pending',
        payload: { patch },
      };
    }

    case 'refresh_calendar_subscriptions': {
      const rawFilter = typeof args.calendarId === 'string' ? args.calendarId.trim().toLowerCase() : '';
      const subs = snapshot.calendars.filter((c) => c.isSubscription && Boolean(c.subscriptionUrl));
      const targets = rawFilter
        ? subs.filter(
            (c) =>
              c.id.toLowerCase() === rawFilter ||
              c.name.toLowerCase() === rawFilter ||
              c.name.toLowerCase().includes(rawFilter)
          )
        : subs;
      if (targets.length === 0) return null;

      return {
        id: makeActionId('act_calsubref'),
        kind: 'refresh_calendar_subscriptions',
        status: 'pending',
        payload: {
          ...(rawFilter && targets.length === 1 ? { calendarId: targets[0].id } : {}),
          targets: targets.map((c) => ({
            id: c.id,
            name: c.name,
            url: c.subscriptionUrl!,
          })),
        },
      };
    }

    case 'reschedule_calendar_events': {
      const rawUpdates = Array.isArray(args.updates) ? args.updates : [];
      const seen = new Set<string>();
      const items: RescheduleCalendarEventItem[] = [];
      for (const rawItem of rawUpdates) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const rec = rawItem as Record<string, unknown>;
        const id = typeof rec.eventId === 'string' ? rec.eventId.trim() : '';
        if (!id || seen.has(id)) continue;
        const ev = snapshot.calendarEvents.find((e) => e.id === id);
        if (!ev) continue;
        seen.add(id);
        const startDate = normalizeDateString(rec.startDate, ev.startDate);
        const rawEndDate = normalizeDateString(rec.endDate, startDate);
        const endDate = rawEndDate >= startDate ? rawEndDate : startDate;
        const allDay = typeof rec.allDay === 'boolean' ? rec.allDay : ev.allDay;
        const startTime = allDay ? undefined : normalizeTimeString(rec.startTime, ev.startTime ?? '09:00');
        const endTime = allDay
          ? undefined
          : normalizeTimeString(rec.endTime, ev.endTime ?? addOneHour(startTime ?? '09:00'));
        const calendarId =
          typeof rec.calendarId === 'string' && rec.calendarId.trim()
            ? resolveCalendarId(rec.calendarId, snapshot.calendars)
            : undefined;
        items.push({
          eventId: ev.id,
          title: ev.title,
          originalDate: ev.startDate,
          originalEndDate: ev.endDate,
          originalStartTime: ev.startTime,
          originalEndTime: ev.endTime,
          originalAllDay: ev.allDay,
          startDate,
          endDate,
          startTime,
          endTime,
          allDay,
          ...(calendarId ? { calendarId } : {}),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_calresched'),
        kind: 'reschedule_calendar_events',
        status: 'pending',
        payload: {
          items,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'plan_time_blocks': {
      const rawItems = Array.isArray(args.items) ? args.items : [];
      const items: TimeBlockPlanItem[] = [];
      for (const rawItem of rawItems) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const rec = rawItem as Record<string, unknown>;
        const title = typeof rec.title === 'string' ? stripEmojiFromText(rec.title).trim() : '';
        const date = normalizeDateString(rec.date, '');
        const startTime = normalizeTimeString(rec.startTime, '');
        if (!title || !date || !startTime) continue;
        const endTime = normalizeTimeString(rec.endTime, addOneHour(startTime));
        const rawSourceType = typeof rec.sourceType === 'string' ? rec.sourceType.trim() : 'custom';
        const sourceType: 'todo' | 'habit' | 'custom' =
          rawSourceType === 'todo' || rawSourceType === 'habit' ? rawSourceType : 'custom';
        const sourceId =
          typeof rec.sourceId === 'string' && rec.sourceId.trim() ? rec.sourceId.trim() : undefined;
        items.push({
          id: makeActionId('tb'),
          sourceType,
          ...(sourceId ? { sourceId } : {}),
          title,
          date,
          startTime,
          endTime: endTime > startTime ? endTime : addOneHour(startTime),
          calendarId: resolveCalendarId(rec.calendarId, snapshot.calendars),
          notes: typeof rec.notes === 'string' ? stripEmojiFromText(rec.notes).trim() : '',
          syncTodoDue: sourceType === 'todo' && Boolean(sourceId) && Boolean(rec.syncTodoDue),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_caltb'),
        kind: 'plan_time_blocks',
        status: 'pending',
        payload: {
          items,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'respond_calendar_notification': {
      const rawAction = typeof args.action === 'string' ? args.action.trim() : '';
      const validActions = new Set<CalendarNotificationStatus | 'clear_processed'>([
        'accepted',
        'tentative',
        'declined',
        'acknowledged',
        'clear_processed',
      ]);
      if (!validActions.has(rawAction as CalendarNotificationStatus | 'clear_processed')) {
        return null;
      }
      const action = rawAction as CalendarNotificationStatus | 'clear_processed';
      const allNotifs = snapshot.calendarPrefs?.notifications ?? [];
      if (allNotifs.length === 0) return null;
      const rawIds = Array.isArray(args.notificationIds)
        ? new Set(args.notificationIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))
        : null;
      const matched =
        action === 'clear_processed' && (!rawIds || rawIds.size === 0)
          ? allNotifs.filter((n) => n.status !== 'pending')
          : rawIds && rawIds.size > 0
          ? allNotifs.filter((n) => rawIds.has(n.id))
          : allNotifs.filter((n) => n.status === 'pending');
      if (matched.length === 0) return null;
      const items: RespondCalendarNotificationItem[] = matched.map((n) => ({
        notificationId: n.id,
        title: n.title,
        dateKey: n.dateKey,
        kind: n.kind,
        selected: true,
      }));
      return {
        id: makeActionId('act_calnotif'),
        kind: 'respond_calendar_notification',
        status: 'pending',
        payload: { action, items },
      };
    }

    case 'manage_calendar_groups': {
      const op = typeof args.operation === 'string' ? args.operation.trim() : '';
      if (op !== 'add' && op !== 'rename' && op !== 'delete') return null;
      const name = typeof args.name === 'string' ? stripEmojiFromText(args.name).trim() : '';
      if (!name) return null;
      const newName = typeof args.newName === 'string' ? stripEmojiFromText(args.newName).trim() : '';
      if (op === 'rename' && (!newName || newName === name)) return null;
      const affectedCalendarCount = snapshot.calendars.filter((c) => c.groupName === name).length;
      return {
        id: makeActionId('act_calgrp'),
        kind: 'manage_calendar_groups',
        status: 'pending',
        payload: {
          operation: op,
          name,
          ...(op === 'rename' ? { newName } : {}),
          ...(op !== 'add' ? { affectedCalendarCount } : {}),
        },
      };
    }

    case 'focus_calendar': {
      const rawView = typeof args.viewMode === 'string' ? args.viewMode.trim() : '';
      const viewMode =
        rawView === 'day' || rawView === 'week' || rawView === 'month' || rawView === 'year'
          ? rawView
          : undefined;
      const dateKey = normalizeDateString(args.dateKey, '') || undefined;
      const rawEventId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
      const matchedEvent = rawEventId
        ? snapshot.calendarEvents.find((ev) => ev.id === rawEventId)
        : undefined;
      if (!viewMode && !dateKey && !matchedEvent) return null;
      return {
        id: makeActionId('act_calfocus'),
        kind: 'focus_calendar',
        status: 'pending',
        payload: {
          ...(viewMode ? { viewMode } : {}),
          ...(dateKey ? { dateKey } : matchedEvent ? { dateKey: matchedEvent.startDate } : {}),
          ...(matchedEvent ? { eventId: matchedEvent.id, eventTitle: matchedEvent.title } : {}),
        },
      };
    }

    case 'update_calendar_widget': {
      const widgets = snapshot.calendarWidgets ?? [];
      if (widgets.length === 0) return null;
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target = (rawRefId ? widgets.find((w) => w.refId === rawRefId) : undefined) ?? widgets[0];
      const validViewTypes = new Set<CalendarWidgetViewType>([
        'date',
        'month',
        'schedule',
        'timeline',
        'list',
      ]);
      const viewType =
        typeof args.viewType === 'string' && validViewTypes.has(args.viewType as CalendarWidgetViewType)
          ? (args.viewType as CalendarWidgetViewType)
          : undefined;
      const weekStartsOn =
        args.weekStartsOn === 0 || args.weekStartsOn === 1
          ? (args.weekStartsOn as 0 | 1)
          : undefined;
      if (viewType === undefined && weekStartsOn === undefined) return null;
      return {
        id: makeActionId('act_calwid'),
        kind: 'update_calendar_widget',
        status: 'pending',
        payload: {
          refId: target.refId,
          screenId: target.screenId,
          itemId: target.itemId,
          ...(typeof target.stackIndex === 'number' ? { stackIndex: target.stackIndex } : {}),
          ...(weekStartsOn !== undefined ? { weekStartsOn } : {}),
          ...(viewType !== undefined ? { viewType } : {}),
        },
      };
    }

    case 'export_calendar_ics': {
      const rawCal = typeof args.calendarId === 'string' ? args.calendarId.trim() : '';
      const matchedCal = rawCal
        ? snapshot.calendars.find(
            (c) => c.id === rawCal || c.name.toLowerCase() === rawCal.toLowerCase()
          )
        : undefined;
      const startDate = normalizeDateString(args.startDate, '') || undefined;
      const endDate = normalizeDateString(args.endDate, '') || undefined;
      const filteredEvents = snapshot.calendarEvents.filter((ev) => {
        if (matchedCal && ev.calendarId !== matchedCal.id) return false;
        if (startDate && ev.endDate < startDate) return false;
        if (endDate && ev.startDate > endDate) return false;
        return true;
      });
      if (filteredEvents.length === 0) return null;
      const rawName = typeof args.filename === 'string' ? args.filename.trim() : '';
      const safeName = rawName
        ? rawName.replace(/[^a-zA-Z0-9._-\u4e00-\u9fa5]/g, '_').replace(/(\.ics)?$/i, '.ics')
        : `tabos-calendar-${todayKey}.ics`;
      return {
        id: makeActionId('act_calexp'),
        kind: 'export_calendar_ics',
        status: 'pending',
        payload: {
          filename: safeName,
          ...(matchedCal ? { calendarId: matchedCal.id, calendarName: matchedCal.name } : {}),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
          eventCount: filteredEvents.length,
        },
      };
    }

    case 'remove_calendar_event_attachment': {
      const rawEventId = typeof args.eventId === 'string' ? args.eventId.trim() : '';
      const ev = snapshot.calendarEvents.find((e) => e.id === rawEventId);
      if (!ev || !ev.attachments || ev.attachments.length === 0) return null;
      const rawAttId = typeof args.attachmentId === 'string' ? args.attachmentId.trim() : '';
      const rawAttName = typeof args.attachmentName === 'string' ? args.attachmentName.trim().toLowerCase() : '';
      const att =
        ev.attachments.find((a) => rawAttId && a.id === rawAttId) ??
        ev.attachments.find((a) => rawAttName && a.name.toLowerCase() === rawAttName) ??
        ev.attachments.find((a) => rawAttName && a.name.toLowerCase().includes(rawAttName));
      if (!att) return null;
      return {
        id: makeActionId('act_calattdel'),
        kind: 'remove_calendar_event_attachment',
        status: 'pending',
        payload: {
          eventId: ev.id,
          eventTitle: ev.title,
          attachmentId: att.id,
          attachmentName: att.name,
        },
      };
    }

    case 'subscribe_calendar': {
      const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
      const normalizedUrl = normalizeSubscriptionUrl(rawUrl);
      if (!normalizedUrl) return null;
      const validColors = new Set<CalendarColorId>(CALENDAR_COLORS.map((c) => c.id));
      const color: CalendarColorId =
        typeof args.color === 'string' && validColors.has(args.color as CalendarColorId)
          ? (args.color as CalendarColorId)
          : 'purple';
      const name = typeof args.name === 'string' ? stripEmojiFromText(args.name).trim() : '';
      return {
        id: makeActionId('act_calsub'),
        kind: 'subscribe_calendar',
        status: 'pending',
        payload: {
          url: normalizedUrl,
          name,
          color,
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

      const dateShiftDays =
        typeof args.dateShiftDays === 'number' &&
        Number.isFinite(args.dateShiftDays) &&
        args.dateShiftDays !== 0
          ? Math.max(-365, Math.min(365, Math.trunc(args.dateShiftDays)))
          : undefined;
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
      if (!dateShiftDays && Object.keys(patch).length === 0) return null;

      return {
        id: makeActionId('act_batch_upd_todo'),
        kind: 'batch_update_todos',
        status: 'pending',
        payload: {
          items: matchedItems,
          ...(dateShiftDays !== undefined ? { dateShiftDays } : {}),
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

    case 'batch_delete_todos': {
      const rawIds = Array.isArray(args.todoIds) ? args.todoIds : [];
      const seen = new Set<string>();
      const items: Array<{
        todoId: string;
        title: string;
        dueDate?: string;
        dueTime?: string;
        childCount?: number;
        selected: boolean;
      }> = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string') continue;
        const id = rawId.trim();
        if (!id || seen.has(id)) continue;
        const found = snapshot.todos.find((t) => t.id === id);
        if (!found) continue;
        seen.add(id);
        const childCount = snapshot.todos.filter((c) => c.parentId === found.id).length;
        items.push({
          todoId: found.id,
          title: found.title,
          ...(found.dueDate ? { dueDate: found.dueDate } : {}),
          ...(found.dueTime ? { dueTime: found.dueTime } : {}),
          ...(childCount > 0 ? { childCount } : {}),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_batch_del_todo'),
        kind: 'batch_delete_todos',
        status: 'pending',
        payload: {
          items,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason) }
            : {}),
        },
      };
    }

    case 'reschedule_todos': {
      const rawUpdates = Array.isArray(args.updates) ? args.updates : [];
      const seen = new Set<string>();
      const items: RescheduleTodoItem[] = [];
      for (const entry of rawUpdates) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const rawId = typeof rec.todoId === 'string' ? rec.todoId.trim() : '';
        if (!rawId || seen.has(rawId)) continue;
        const target = snapshot.todos.find((t) => t.id === rawId);
        if (!target) continue;
        seen.add(rawId);

        const nextItem: RescheduleTodoItem = {
          todoId: target.id,
          title: target.title,
          originalDueDate: target.dueDate,
          originalDueTime: target.dueTime,
          originalListId: resolveItemListId(target, snapshot.todoLists),
          originalPriority: target.priority ?? 'none',
          originalFlagged: Boolean(target.flagged),
          selected: true,
        };
        let hasChange = false;
        if ('dueDate' in rec) {
          if (rec.dueDate === null || rec.dueDate === '') {
            nextItem.dueDate = null;
            hasChange = true;
          } else {
            const nd = normalizeDateString(rec.dueDate, '');
            if (nd) {
              nextItem.dueDate = nd;
              hasChange = true;
            }
          }
        }
        if ('dueTime' in rec) {
          if (rec.dueTime === null || rec.dueTime === '') {
            nextItem.dueTime = null;
            hasChange = true;
          } else {
            const nt = normalizeTimeString(rec.dueTime, '');
            if (nt) {
              nextItem.dueTime = nt;
              hasChange = true;
            }
          }
        }
        if (typeof rec.listId === 'string' && rec.listId.trim()) {
          nextItem.listId = resolveTodoListId(rec.listId, snapshot.todoLists);
          hasChange = true;
        }
        if (
          typeof rec.priority === 'string' &&
          VALID_TODO_PRIORITIES.has(rec.priority as TodoPriority)
        ) {
          nextItem.priority = rec.priority as TodoPriority;
          hasChange = true;
        }
        if (typeof rec.flagged === 'boolean') {
          nextItem.flagged = rec.flagged;
          hasChange = true;
        }
        if (hasChange) items.push(nextItem);
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_resched_todo'),
        kind: 'reschedule_todos',
        status: 'pending',
        payload: {
          items,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason) }
            : {}),
        },
      };
    }

    case 'duplicate_todo': {
      const rawId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const rawMatch = typeof args.matchTitle === 'string' ? args.matchTitle.trim().toLowerCase() : '';
      const matched =
        snapshot.todos.find((t) => rawId && t.id === rawId) ??
        snapshot.todos.find((t) => rawMatch && t.title.toLowerCase() === rawMatch) ??
        snapshot.todos.find((t) => rawMatch && t.title.toLowerCase().includes(rawMatch));
      if (!matched) return null;
      const includeSubtasks = args.includeSubtasks !== false;
      const childCount = includeSubtasks
        ? snapshot.todos.filter((c) => c.parentId === matched.id).length
        : 0;
      const customTitle =
        typeof args.title === 'string' ? stripEmojiFromText(args.title).trim() : '';
      const dueDate = normalizeDateString(args.dueDate, matched.dueDate ?? '');
      const dueTime = dueDate ? normalizeTimeString(args.dueTime, matched.dueTime ?? '') : '';
      const listId =
        typeof args.listId === 'string' && args.listId.trim()
          ? resolveTodoListId(args.listId, snapshot.todoLists)
          : resolveItemListId(matched, snapshot.todoLists);
      return {
        id: makeActionId('act_dup_todo'),
        kind: 'duplicate_todo',
        status: 'pending',
        payload: {
          sourceTodoId: matched.id,
          originalTitle: matched.title,
          title: customTitle || `${matched.title} 副本`,
          listId,
          ...(dueDate ? { dueDate } : {}),
          ...(dueTime ? { dueTime } : {}),
          includeSubtasks,
          ...(childCount > 0 ? { childCount } : {}),
        },
      };
    }

    case 'reorder_todos': {
      const fromId = typeof args.fromId === 'string' ? args.fromId.trim() : '';
      const toId = typeof args.toId === 'string' ? args.toId.trim() : '';
      if (!fromId || !toId || fromId === toId) return null;
      const fromTodo = snapshot.todos.find((t) => t.id === fromId);
      const toTodo = snapshot.todos.find((t) => t.id === toId);
      if (!fromTodo || !toTodo) return null;
      return {
        id: makeActionId('act_reord_todo'),
        kind: 'reorder_todos',
        status: 'pending',
        payload: {
          fromId: fromTodo.id,
          fromTitle: fromTodo.title,
          toId: toTodo.id,
          toTitle: toTodo.title,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason) }
            : {}),
        },
      };
    }

    case 'focus_todo': {
      const rawNav = typeof args.navKind === 'string' ? args.navKind.trim() : '';
      const rawSmart = typeof args.smartView === 'string' ? args.smartView.trim() : '';
      const smartView = VALID_TODO_SMART_VIEWS.has(rawSmart as TodoSmartView)
        ? (rawSmart as TodoSmartView)
        : undefined;
      const rawList = typeof args.listId === 'string' ? args.listId.trim() : '';
      const matchedList = rawList
        ? snapshot.todoLists.find(
            (l) =>
              l.id === rawList ||
              l.name.toLowerCase() === rawList.toLowerCase() ||
              l.name.toLowerCase().includes(rawList.toLowerCase())
          )
        : undefined;
      const rawTodoId = typeof args.todoId === 'string' ? args.todoId.trim() : '';
      const matchedTodo = rawTodoId
        ? snapshot.todos.find((t) => t.id === rawTodoId)
        : undefined;
      const searchQuery =
        typeof args.searchQuery === 'string' ? stripEmojiFromText(args.searchQuery).trim() : '';

      const navKind: 'smart' | 'list' | 'completed' | undefined =
        rawNav === 'completed'
          ? 'completed'
          : matchedList
          ? 'list'
          : smartView
          ? 'smart'
          : matchedTodo?.listId
          ? 'list'
          : undefined;
      const resolvedListId = matchedList?.id ?? (navKind === 'list' ? matchedTodo?.listId : undefined);
      const resolvedListName = resolvedListId
        ? snapshot.todoLists.find((l) => l.id === resolvedListId)?.name
        : undefined;

      if (!navKind && !matchedTodo && !searchQuery) return null;
      return {
        id: makeActionId('act_focus_todo'),
        kind: 'focus_todo',
        status: 'pending',
        payload: {
          ...(navKind ? { navKind } : {}),
          ...(smartView ? { smartView } : {}),
          ...(resolvedListId ? { listId: resolvedListId, listName: resolvedListName } : {}),
          ...(matchedTodo ? { todoId: matchedTodo.id, todoTitle: matchedTodo.title } : {}),
          ...(searchQuery ? { searchQuery } : {}),
        },
      };
    }

    case 'update_todo_widget': {
      const widgets = snapshot.todoWidgets ?? [];
      if (widgets.length === 0) return null;
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target =
        (rawRefId ? widgets.find((w) => w.refId === rawRefId) : undefined) ?? widgets[0];
      const filterMode: 'smart' | 'list' = args.filterMode === 'list' ? 'list' : 'smart';
      if (filterMode === 'list') {
        const rawList = typeof args.listId === 'string' ? args.listId.trim() : '';
        const listId = resolveTodoListId(rawList, snapshot.todoLists);
        const listName = snapshot.todoLists.find((l) => l.id === listId)?.name ?? listId;
        return {
          id: makeActionId('act_todo_wid'),
          kind: 'update_todo_widget',
          status: 'pending',
          payload: {
            refId: target.refId,
            screenId: target.screenId,
            itemId: target.itemId,
            ...(typeof target.stackIndex === 'number' ? { stackIndex: target.stackIndex } : {}),
            filterMode: 'list',
            listId,
            listName,
          },
        };
      }
      const rawSmart = typeof args.smartView === 'string' ? args.smartView.trim() : 'all';
      const smartView: TodoSmartView = VALID_TODO_SMART_VIEWS.has(rawSmart as TodoSmartView)
        ? (rawSmart as TodoSmartView)
        : 'all';
      return {
        id: makeActionId('act_todo_wid'),
        kind: 'update_todo_widget',
        status: 'pending',
        payload: {
          refId: target.refId,
          screenId: target.screenId,
          itemId: target.itemId,
          ...(typeof target.stackIndex === 'number' ? { stackIndex: target.stackIndex } : {}),
          filterMode: 'smart',
          smartView,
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
      const folderTarget = resolveNoteFolderTarget(args.folderId, snapshot.noteFolders);
      const format = normalizeNoteFormat(args.format);
      return {
        id: makeActionId('act_note'),
        kind: 'add_note',
        status: 'pending',
        payload: {
          text,
          ...(folderTarget ? { folderId: folderTarget.id, folderName: folderTarget.name } : {}),
          ...(args.pinned === true ? { pinned: true } : {}),
          format,
        },
      };
    }

    case 'update_note': {
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword
      );
      if (!matched) return null;
      const hasText = typeof args.text === 'string';
      const nextText = hasText ? stripEmojiFromText(args.text as string) : undefined;
      const folderTarget =
        typeof args.folderId === 'string' && args.folderId.trim()
          ? resolveNoteFolderTarget(args.folderId, snapshot.noteFolders)
          : null;
      const nextPinned = typeof args.pinned === 'boolean' ? args.pinned : undefined;
      if (
        (!hasText || !nextText) &&
        !folderTarget &&
        nextPinned === undefined
      ) {
        return null;
      }
      return {
        id: makeActionId('act_note_upd'),
        kind: 'update_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          originalTitle: extractNoteTitleAndPreview(matched).title,
          ...(nextText ? { text: nextText } : {}),
          ...(folderTarget ? { folderId: folderTarget.id } : {}),
          ...(nextPinned !== undefined ? { pinned: nextPinned } : {}),
          format: normalizeNoteFormat(args.format),
        },
      };
    }

    case 'append_note': {
      const content = typeof args.content === 'string' ? stripEmojiFromText(args.content) : '';
      if (!content) return null;
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_app'),
        kind: 'append_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          content,
          format: normalizeNoteFormat(args.format),
        },
      };
    }

    case 'toggle_checklist_item': {
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword
      );
      if (!matched) return null;
      const entries = extractChecklistItems(matched);
      if (entries.length === 0) return null;
      const rawIdx =
        typeof args.itemIndex === 'number' && Number.isInteger(args.itemIndex)
          ? args.itemIndex
          : undefined;
      const rawItemText =
        typeof args.itemText === 'string' ? args.itemText.trim().toLowerCase() : '';
      const hit =
        (rawIdx !== undefined && rawIdx >= 0 && rawIdx < entries.length
          ? entries[rawIdx]
          : undefined) ??
        (rawItemText
          ? entries.find((e) => e.text.toLowerCase() === rawItemText) ??
            entries.find((e) => e.text.toLowerCase().includes(rawItemText))
          : undefined);
      if (!hit) return null;
      const nextChecked = typeof args.checked === 'boolean' ? args.checked : !hit.checked;
      return {
        id: makeActionId('act_note_chk'),
        kind: 'toggle_checklist_item',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          itemIndex: hit.index,
          itemText: hit.text,
          nextChecked,
        },
      };
    }

    case 'move_note': {
      const targetFolder = resolveNoteFolderTarget(args.folderId, snapshot.noteFolders);
      if (!targetFolder) return null;
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword,
        { includeDeleted: true }
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_mv'),
        kind: 'move_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          targetFolderId: targetFolder.id,
          targetFolderName: targetFolder.name,
          sourceFolderName: isNoteDeleted(matched)
            ? '最近删除'
            : getNoteFolderDisplayName(getNoteFolderId(matched), snapshot.noteFolders),
        },
      };
    }

    case 'pin_note': {
      if (typeof args.pinned !== 'boolean') return null;
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_pin'),
        kind: 'pin_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          pinned: args.pinned,
        },
      };
    }

    case 'duplicate_note': {
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_dup'),
        kind: 'duplicate_note',
        status: 'pending',
        payload: {
          sourceNoteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
        },
      };
    }

    case 'restore_note': {
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.keyword ?? args.matchTitle,
        { onlyDeleted: true }
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_res'),
        kind: 'restore_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          preview: matched.text.slice(0, 120),
        },
      };
    }

    case 'permanently_delete_note': {
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.keyword ?? args.matchTitle,
        { includeDeleted: true }
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_pdel'),
        kind: 'permanently_delete_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          preview: matched.text.slice(0, 120),
        },
      };
    }

    case 'empty_notes_trash': {
      const trashCount = snapshot.notes.filter((n) => isNoteDeleted(n)).length;
      if (trashCount === 0) return null;
      return {
        id: makeActionId('act_note_etrash'),
        kind: 'empty_notes_trash',
        status: 'pending',
        payload: { count: trashCount },
      };
    }

    case 'add_note_folder': {
      const name = typeof args.name === 'string' ? stripEmojiFromText(args.name).trim() : '';
      if (!name) return null;
      return {
        id: makeActionId('act_nfolder_add'),
        kind: 'add_note_folder',
        status: 'pending',
        payload: { name },
      };
    }

    case 'rename_note_folder': {
      const folders = snapshot.noteFolders ?? [];
      const newName =
        typeof args.newName === 'string' ? stripEmojiFromText(args.newName).trim() : '';
      if (!newName) return null;
      const rawId = typeof args.folderId === 'string' ? args.folderId.trim() : '';
      const rawName = typeof args.matchName === 'string' ? args.matchName.trim().toLowerCase() : '';
      const matched =
        folders.find((f) => rawId && f.id === rawId) ??
        folders.find((f) => rawName && f.name.toLowerCase() === rawName) ??
        folders.find((f) => rawName && f.name.toLowerCase().includes(rawName));
      if (!matched || matched.name === newName) return null;
      return {
        id: makeActionId('act_nfolder_ren'),
        kind: 'rename_note_folder',
        status: 'pending',
        payload: {
          folderId: matched.id,
          originalName: matched.name,
          newName,
        },
      };
    }

    case 'delete_note_folder': {
      const folders = snapshot.noteFolders ?? [];
      const rawId = typeof args.folderId === 'string' ? args.folderId.trim() : '';
      const rawName = typeof args.name === 'string' ? args.name.trim().toLowerCase() : '';
      const matched =
        folders.find((f) => rawId && f.id === rawId) ??
        folders.find((f) => rawName && f.name.toLowerCase() === rawName) ??
        folders.find((f) => rawName && f.name.toLowerCase().includes(rawName));
      if (!matched) return null;
      const affectedNoteCount = snapshot.notes.filter((n) => n.folderId === matched.id).length;
      return {
        id: makeActionId('act_nfolder_del'),
        kind: 'delete_note_folder',
        status: 'pending',
        payload: {
          folderId: matched.id,
          name: matched.name,
          affectedNoteCount,
        },
      };
    }

    case 'batch_move_notes': {
      const targetFolder = resolveNoteFolderTarget(args.folderId, snapshot.noteFolders);
      if (!targetFolder) return null;
      const rawIds = Array.isArray(args.noteIds) ? args.noteIds : [];
      const seen = new Set<string>();
      const items = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        const id = rawId.trim();
        if (seen.has(id)) continue;
        const found = snapshot.notes.find((n) => n.id === id);
        if (!found) continue;
        seen.add(id);
        items.push({
          noteId: found.id,
          title: extractNoteTitleAndPreview(found).title,
          folderName: isNoteDeleted(found)
            ? '最近删除'
            : getNoteFolderDisplayName(getNoteFolderId(found), snapshot.noteFolders),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_note_bmv'),
        kind: 'batch_move_notes',
        status: 'pending',
        payload: {
          items,
          targetFolderId: targetFolder.id,
          targetFolderName: targetFolder.name,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'batch_delete_notes': {
      const rawIds = Array.isArray(args.noteIds) ? args.noteIds : [];
      const seen = new Set<string>();
      const items = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        const id = rawId.trim();
        if (seen.has(id)) continue;
        const found = snapshot.notes.find((n) => n.id === id && !isNoteDeleted(n));
        if (!found) continue;
        seen.add(id);
        items.push({
          noteId: found.id,
          title: extractNoteTitleAndPreview(found).title,
          folderName: getNoteFolderDisplayName(getNoteFolderId(found), snapshot.noteFolders),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_note_bdel'),
        kind: 'batch_delete_notes',
        status: 'pending',
        payload: {
          items,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'batch_pin_notes': {
      if (typeof args.pinned !== 'boolean') return null;
      const rawIds = Array.isArray(args.noteIds) ? args.noteIds : [];
      const seen = new Set<string>();
      const items = [];
      for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        const id = rawId.trim();
        if (seen.has(id)) continue;
        const found = snapshot.notes.find((n) => n.id === id && !isNoteDeleted(n));
        if (!found) continue;
        seen.add(id);
        items.push({
          noteId: found.id,
          title: extractNoteTitleAndPreview(found).title,
          folderName: getNoteFolderDisplayName(getNoteFolderId(found), snapshot.noteFolders),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_note_bpin'),
        kind: 'batch_pin_notes',
        status: 'pending',
        payload: {
          items,
          pinned: args.pinned,
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'pin_note_to_widget': {
      const unpin = args.unpin === true;
      const widget = (snapshot.notepadWidgets ?? [])[0];
      if (!widget) return null;
      if (unpin) {
        return {
          id: makeActionId('act_note_wpin'),
          kind: 'pin_note_to_widget',
          status: 'pending',
          payload: {
            noteId: '',
            noteTitle: '显示最近备忘录',
            screenId: widget.screenId,
            itemId: widget.itemId,
            stackIndex: widget.stackIndex,
            unpin: true,
          },
        };
      }
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.matchTitle ?? args.keyword
      );
      if (!matched) return null;
      return {
        id: makeActionId('act_note_wpin'),
        kind: 'pin_note_to_widget',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
          screenId: widget.screenId,
          itemId: widget.itemId,
          stackIndex: widget.stackIndex,
          unpin: false,
        },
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
      const matched = resolveNoteTarget(
        snapshot.notes,
        args.noteId,
        args.keyword ?? args.matchTitle
      );
      if (!matched) return null;

      return {
        id: makeActionId('act_del_note'),
        kind: 'delete_note',
        status: 'pending',
        payload: {
          noteId: matched.id,
          noteTitle: extractNoteTitleAndPreview(matched).title,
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

      const rawScope = typeof args.scope === 'string' ? args.scope.trim() : 'series';
      const scope: 'series' | 'single' | 'future' =
        rawScope === 'single' || rawScope === 'future' ? rawScope : 'series';
      const occurrenceDate = normalizeDateString(args.occurrenceDate, '');
      const effectiveScope: 'series' | 'single' | 'future' =
        (matched.repeat ?? 'none') !== 'none' && occurrenceDate ? scope : 'series';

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
          repeat: matched.repeat ?? 'none',
          ...(effectiveScope !== 'series' ? { scope: effectiveScope, occurrenceDate } : {}),
        },
      };
    }

    case 'add_countdown': {
      const title = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      if (!title) return null;
      const mode: 'date' | 'timer' = args.mode === 'timer' ? 'timer' : 'date';
      const defaultTarget = formatDateOffset(now, 30);
      const targetDate = normalizeDateString(args.targetDate, defaultTarget);
      const repeat: 'none' | 'yearly' = args.repeat === 'yearly' ? 'yearly' : 'none';
      const durationSec =
        typeof args.durationSec === 'number' && Number.isFinite(args.durationSec)
          ? Math.max(60, Math.min(86400, Math.round(args.durationSec)))
          : 1500;
      const accentColor = normalizeHexColor(args.accentColor, '#007aff');
      const pinToDesktop = mode === 'date' && args.pinToDesktop === true;
      const rawWidth = typeof args.width === 'number' && Number.isFinite(args.width) ? Math.round(args.width) : 2;
      const rawHeight = typeof args.height === 'number' && Number.isFinite(args.height) ? Math.round(args.height) : 2;
      const width = Math.max(1, Math.min(4, rawWidth));
      const height = Math.max(1, Math.min(4, rawHeight));
      const existingDateWidget =
        mode === 'date' && !pinToDesktop
          ? (snapshot.countdownWidgets ?? []).find((c) => c.data.mode === 'date')
          : undefined;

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
          ...(mode === 'date' ? { repeat } : {}),
          ...(pinToDesktop ? { pinToDesktop: true, width, height } : {}),
          ...(existingDateWidget ? { targetRefId: existingDateWidget.refId } : {}),
        },
      };
    }

    case 'pin_countdown_widget': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawDateItemId = typeof args.dateItemId === 'string' ? args.dateItemId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? stripEmojiFromText(args.title) : '';
      const resolved = resolveCountdownDateTarget(
        countdowns,
        '',
        rawTitle,
        rawDateItemId,
        snapshot.countdownItems
      );
      if (!resolved?.dateItem || !resolved.dateItemId) return null;
      const item = resolved.dateItem;
      const rawWidth = typeof args.width === 'number' && Number.isFinite(args.width) ? Math.round(args.width) : 2;
      const rawHeight = typeof args.height === 'number' && Number.isFinite(args.height) ? Math.round(args.height) : 2;
      const width = Math.max(1, Math.min(4, rawWidth));
      const height = Math.max(1, Math.min(4, rawHeight));
      return {
        id: makeActionId('act_cd_pin'),
        kind: 'pin_countdown_widget',
        status: 'pending',
        payload: {
          dateItemId: resolved.dateItemId,
          title: item.title || rawTitle || '目标倒计时',
          targetDate: item.targetDate || formatDateOffset(now, 30),
          accentColor: item.accentColor || '#007aff',
          repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
          width,
          height,
        },
      };
    }

    case 'update_countdown': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawDateItemId = typeof args.dateItemId === 'string' ? args.dateItemId.trim() : '';
      const rawMatchTitle =
        typeof args.matchTitle === 'string'
          ? args.matchTitle.trim()
          : typeof args.title === 'string'
          ? args.title.trim()
          : '';
      const resolved = resolveCountdownDateTarget(
        countdowns,
        rawRefId,
        rawMatchTitle,
        rawDateItemId,
        snapshot.countdownItems
      );
      if (!resolved) return null;
      const { widget: matched, dateItem, dateItemId } = resolved;

      const baseTitle = dateItem?.title || matched.data.title;
      const baseTargetDate = dateItem?.targetDate || matched.data.targetDate || formatDateOffset(now, 30);
      const baseAccentColor = dateItem?.accentColor || matched.data.accentColor || '#007aff';
      const baseRepeat: 'none' | 'yearly' =
        (dateItem?.repeat ?? matched.data.repeat) === 'yearly' ? 'yearly' : 'none';

      const nextTitle =
        typeof args.title === 'string' && stripEmojiFromText(args.title)
          ? stripEmojiFromText(args.title)
          : baseTitle || (matched.data.mode === 'date' ? '目标倒计时' : '专注倒计时');
      const nextTargetDate = normalizeDateString(args.targetDate, baseTargetDate);
      const nextRepeat: 'none' | 'yearly' =
        args.repeat === 'yearly' ? 'yearly' : args.repeat === 'none' ? 'none' : baseRepeat;
      const nextDurationSec =
        typeof args.durationSec === 'number' && Number.isFinite(args.durationSec)
          ? Math.max(60, Math.min(86400, Math.round(args.durationSec)))
          : Math.max(60, matched.data.durationSec ?? 1500);
      const nextAccentColor = normalizeHexColor(args.accentColor, baseAccentColor);

      return {
        id: makeActionId('act_cd_upd'),
        kind: 'update_countdown',
        status: 'pending',
        payload: {
          refId: matched.refId,
          screenId: matched.screenId,
          itemId: matched.itemId,
          stackIndex: matched.stackIndex,
          ...(dateItemId ? { dateItemId } : {}),
          mode: matched.data.mode,
          title: nextTitle,
          targetDate: nextTargetDate,
          durationSec: nextDurationSec,
          accentColor: nextAccentColor,
          ...(matched.data.mode === 'date' ? { repeat: nextRepeat } : {}),
        },
      };
    }

    case 'delete_countdown': {
      const countdowns = snapshot.countdownWidgets ?? [];
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const rawDateItemId = typeof args.dateItemId === 'string' ? args.dateItemId.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const resolved = resolveCountdownDateTarget(
        countdowns,
        rawRefId,
        rawTitle,
        rawDateItemId,
        snapshot.countdownItems
      );
      if (!resolved) return null;
      const { widget: matched, dateItem, dateItemId } = resolved;

      return {
        id: makeActionId('act_cd_del'),
        kind: 'delete_countdown',
        status: 'pending',
        payload: {
          refId: matched.refId,
          screenId: matched.screenId,
          itemId: matched.itemId,
          stackIndex: matched.stackIndex,
          ...(dateItemId ? { dateItemId } : {}),
          mode: matched.data.mode,
          title:
            dateItem?.title ||
            matched.data.title ||
            (matched.data.mode === 'date' ? '目标倒计时' : '专注倒计时'),
          targetDate: dateItem?.targetDate ?? matched.data.targetDate,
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

    case 'add_world_clock_city': {
      const rawCity = typeof args.city === 'string' ? stripEmojiFromText(args.city).trim() : '';
      const rawTz = typeof args.timeZone === 'string' ? args.timeZone.trim() : '';
      const rawLabel =
        typeof args.cityLabel === 'string' ? stripEmojiFromText(args.cityLabel).trim() : '';
      if (!rawCity && !rawTz) return null;
      const resolved = resolveWorldClockCityInput(
        { city: rawCity, timeZone: rawTz, cityLabel: rawLabel || undefined },
        snapshot.lang
      );
      if (!resolved) return null;
      const cityLabel = rawLabel || resolved.slot.cityLabel;
      const alreadySaved = (snapshot.worldClockCities ?? []).some(
        (c) => c.cityId === resolved.slot.cityId
      );
      const parts = getZonedClockParts(now, resolved.slot.timeZone);
      const currentTimeText = `${String(parts.hour24).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
      const dayText =
        parts.dayDiff > 0
          ? snapshot.lang === 'en'
            ? 'Tomorrow'
            : '明天'
          : parts.dayDiff < 0
          ? snapshot.lang === 'en'
            ? 'Yesterday'
            : '昨天'
          : snapshot.lang === 'en'
          ? 'Today'
          : '今天';
      const offsetLabel =
        parts.offsetMinutes === 0
          ? snapshot.lang === 'en'
            ? 'Same as local'
            : '与本地相同'
          : `${dayText} ${formatHourDiffText(parts.offsetMinutes, snapshot.lang)}`;
      const region = resolved.matched
        ? snapshot.lang === 'en'
          ? resolved.matched.enRegion
          : resolved.matched.zhRegion
        : undefined;
      return {
        id: makeActionId('act_wc_add'),
        kind: 'add_world_clock_city',
        status: 'pending',
        payload: {
          cityId: resolved.slot.cityId,
          cityLabel,
          timeZone: resolved.slot.timeZone,
          ...(region ? { region } : {}),
          ...(resolved.isCustom ? { isCustom: true } : {}),
          ...(alreadySaved ? { alreadySaved: true } : {}),
          currentTimeText,
          offsetLabel,
        },
      };
    }

    case 'remove_world_clock_city': {
      const rawCityId = typeof args.cityId === 'string' ? args.cityId.trim() : '';
      const rawCity = typeof args.city === 'string' ? args.city.trim() : '';
      const saved = snapshot.worldClockCities ?? [];
      if (saved.length === 0) return null;
      let target = rawCityId ? saved.find((c) => c.cityId === rawCityId) : undefined;
      if (!target && rawCity) {
        const lower = rawCity.toLowerCase();
        target = saved.find(
          (c) =>
            c.cityId.toLowerCase() === lower ||
            c.cityLabel.toLowerCase() === lower ||
            c.timeZone.toLowerCase() === lower
        );
        if (!target) {
          const resolved = resolveWorldClockCityInput({ city: rawCity }, snapshot.lang);
          if (resolved) {
            target = saved.find((c) => c.cityId === resolved.slot.cityId);
          }
        }
      }
      if (!target) return null;
      const matched = findWorldClockCity(target);
      return {
        id: makeActionId('act_wc_del'),
        kind: 'remove_world_clock_city',
        status: 'pending',
        payload: {
          cityId: target.cityId,
          cityLabel: target.cityLabel,
          timeZone: target.timeZone,
          ...(matched ? { region: snapshot.lang === 'en' ? matched.enRegion : matched.zhRegion } : {}),
        },
      };
    }

    case 'batch_remove_world_clock_cities': {
      const saved = snapshot.worldClockCities ?? [];
      if (saved.length === 0) return null;
      const clearAll = Boolean(args.clearAll);
      const seen = new Set<string>();
      const targets: WorldClockSlot[] = [];

      if (clearAll) {
        for (const s of saved) {
          if (seen.has(s.cityId)) continue;
          seen.add(s.cityId);
          targets.push(s);
        }
      } else {
        const tokens = [
          ...(Array.isArray(args.cityIds) ? args.cityIds : []),
          ...(Array.isArray(args.cities) ? args.cities : []),
        ].filter((v): v is string => typeof v === 'string' && Boolean(v.trim()));
        for (const raw of tokens) {
          const lower = raw.trim().toLowerCase();
          let hit = saved.find(
            (c) =>
              c.cityId.toLowerCase() === lower ||
              c.cityLabel.toLowerCase() === lower ||
              c.timeZone.toLowerCase() === lower
          );
          if (!hit) {
            const resolved = resolveWorldClockCityInput({ city: raw.trim() }, snapshot.lang);
            if (resolved) {
              hit = saved.find((c) => c.cityId === resolved.slot.cityId);
            }
          }
          if (hit && !seen.has(hit.cityId)) {
            seen.add(hit.cityId);
            targets.push(hit);
          }
        }
      }
      if (targets.length === 0) return null;
      return {
        id: makeActionId('act_wc_bdel'),
        kind: 'batch_remove_world_clock_cities',
        status: 'pending',
        payload: {
          items: targets.map((s) => {
            const matched = findWorldClockCity(s);
            return {
              cityId: s.cityId,
              cityLabel: s.cityLabel,
              timeZone: s.timeZone,
              ...(matched ? { region: snapshot.lang === 'en' ? matched.enRegion : matched.zhRegion } : {}),
              selected: true,
            };
          }),
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'reorder_world_clock_cities': {
      const saved = snapshot.worldClockCities ?? [];
      const resetDefault = Boolean(args.resetDefault);
      let nextCities: WorldClockSlot[] = [];

      if (resetDefault) {
        nextCities = getDefaultWorldClockCities(snapshot.lang);
      } else {
        if (saved.length < 2) return null;
        const matchSaved = (raw: string): WorldClockSlot | undefined => {
          const lower = raw.trim().toLowerCase();
          const direct = saved.find(
            (c) =>
              c.cityId.toLowerCase() === lower ||
              c.cityLabel.toLowerCase() === lower ||
              c.timeZone.toLowerCase() === lower
          );
          if (direct) return direct;
          const resolved = resolveWorldClockCityInput({ city: raw.trim() }, snapshot.lang);
          return resolved ? saved.find((c) => c.cityId === resolved.slot.cityId) : undefined;
        };

        const ordered: WorldClockSlot[] = [];
        const usedIds = new Set<string>();

        if (typeof args.pinToFirst === 'string' && args.pinToFirst.trim()) {
          const pin = matchSaved(args.pinToFirst);
          if (pin) {
            ordered.push(pin);
            usedIds.add(pin.cityId);
          }
        }
        if (Array.isArray(args.order)) {
          for (const raw of args.order) {
            if (typeof raw !== 'string' || !raw.trim()) continue;
            const hit = matchSaved(raw);
            if (hit && !usedIds.has(hit.cityId)) {
              ordered.push(hit);
              usedIds.add(hit.cityId);
            }
          }
        }
        if (ordered.length === 0) return null;
        for (const s of saved) {
          if (!usedIds.has(s.cityId)) {
            ordered.push(s);
          }
        }
        nextCities = ordered;
      }

      const unchanged =
        nextCities.length === saved.length &&
        nextCities.every((c, idx) => c.cityId === saved[idx]?.cityId);
      if (unchanged) return null;

      return {
        id: makeActionId('act_wc_ord'),
        kind: 'reorder_world_clock_cities',
        status: 'pending',
        payload: {
          nextCities,
          previousCities: saved.map((c) => ({ ...c })),
          ...(resetDefault ? { resetDefault: true } : {}),
          ...(typeof args.reason === 'string' && args.reason.trim()
            ? { reason: stripEmojiFromText(args.reason).trim() }
            : {}),
        },
      };
    }

    case 'update_clock_widget': {
      const widgets = snapshot.clockWidgets ?? [];
      if (widgets.length === 0) return null;
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target =
        (rawRefId ? widgets.find((w) => w.refId === rawRefId || w.itemId === rawRefId) : undefined) ??
        (widgets.length === 1 ? widgets[0] : undefined);
      if (!target) return null;

      const validViews = new Set<ClockViewType>([
        'digital',
        'clock-1',
        'clock-2',
        'clock-3',
        'city-digital',
        'city-1',
        'city-2',
        'city-3',
        'world-clock',
      ]);
      const nextViewType =
        typeof args.viewType === 'string' && validViews.has(args.viewType as ClockViewType)
          ? (args.viewType as ClockViewType)
          : undefined;
      const effectiveView = nextViewType ?? target.viewType;
      const isWorldTarget = effectiveView === 'world-clock';

      let nextCityLabel: string | undefined;
      let nextTimeZone: string | undefined;
      let nextCities: WorldClockSlot[] | undefined;

      if (Array.isArray(args.cities) && args.cities.length > 0) {
        const resolvedList: WorldClockSlot[] = [];
        for (const entry of args.cities) {
          if (typeof entry !== 'string' || !entry.trim()) continue;
          const hit = resolveWorldClockCityInput({ city: entry.trim() }, snapshot.lang);
          if (hit) resolvedList.push(hit.slot);
        }
        if (resolvedList.length > 0) {
          nextCities = resolvedList.slice(0, 4);
        }
      } else if (
        typeof args.slotIndex === 'number' &&
        Number.isInteger(args.slotIndex) &&
        args.slotIndex >= 0 &&
        args.slotIndex <= 3 &&
        (typeof args.city === 'string' || typeof args.timeZone === 'string')
      ) {
        const hit = resolveWorldClockCityInput(
          {
            city: typeof args.city === 'string' ? args.city.trim() : undefined,
            timeZone: typeof args.timeZone === 'string' ? args.timeZone.trim() : undefined,
          },
          snapshot.lang
        );
        if (hit) {
          const base =
            target.cities && target.cities.length > 0
              ? target.cities.map((c) => ({ ...c }))
              : getDefaultWorldClockCities(snapshot.lang);
          while (base.length < 4) {
            base.push(getDefaultWorldClockCities(snapshot.lang)[base.length]);
          }
          base[args.slotIndex] = hit.slot;
          nextCities = base.slice(0, 4);
        }
      } else if (typeof args.city === 'string' || typeof args.timeZone === 'string') {
        const hit = resolveWorldClockCityInput(
          {
            city: typeof args.city === 'string' ? args.city.trim() : undefined,
            timeZone: typeof args.timeZone === 'string' ? args.timeZone.trim() : undefined,
          },
          snapshot.lang
        );
        if (hit) {
          if (isWorldTarget && !target.cities?.length) {
            nextCityLabel = hit.slot.cityLabel;
            nextTimeZone = hit.slot.timeZone;
          } else {
            nextCityLabel = hit.slot.cityLabel;
            nextTimeZone = hit.slot.timeZone;
          }
        }
      }

      if (!nextViewType && !nextCityLabel && !nextTimeZone && !nextCities) return null;

      return {
        id: makeActionId('act_clkupd'),
        kind: 'update_clock_widget',
        status: 'pending',
        payload: {
          refId: target.refId,
          screenId: target.screenId,
          itemId: target.itemId,
          ...(typeof target.stackIndex === 'number' ? { stackIndex: target.stackIndex } : {}),
          ...(nextViewType ? { viewType: nextViewType } : {}),
          ...(nextCityLabel ? { cityLabel: nextCityLabel } : {}),
          ...(nextTimeZone ? { timeZone: nextTimeZone } : {}),
          ...(nextCities ? { cities: nextCities } : {}),
          previousViewType: target.viewType,
        },
      };
    }

    case 'focus_world_clock': {
      const rawCity = typeof args.city === 'string' ? stripEmojiFromText(args.city).trim() : '';
      const resolved = rawCity
        ? resolveWorldClockCityInput({ city: rawCity }, snapshot.lang)
        : null;
      return {
        id: makeActionId('act_wc_focus'),
        kind: 'focus_world_clock',
        status: 'pending',
        payload: {
          ...(resolved ? { cityId: resolved.slot.cityId, cityLabel: resolved.slot.cityLabel } : rawCity ? { cityLabel: rawCity } : {}),
        },
      };
    }

    case 'add_calculator_history': {
      const expression = typeof args.expression === 'string' ? stripEmojiFromText(args.expression).trim() : '';
      if (!expression) return null;
      const mode: CalculatorMode =
        args.mode === 'unit' || args.mode === 'currency' ? args.mode : 'calc';
      const angleUnit: CalculatorAngleUnit = args.angleUnit === 'rad' ? 'rad' : 'deg';
      let result = typeof args.result === 'string' ? stripEmojiFromText(args.result).trim() : '';
      if (!result) {
        const val = evaluateExpression(expression, { angleUnit });
        if (val === null) return null;
        result = formatCalcNumber(val);
      }
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target = resolveCalculatorWidgetTarget(snapshot.calculatorWidgets, rawRefId);
      const historyId = makeActionId('calc_h');
      return {
        id: makeActionId('act_calc_hadd'),
        kind: 'add_calculator_history',
        status: 'pending',
        payload: {
          ...(target ? { refId: target.refId } : {}),
          targetKind: target ? 'widget' : 'standalone',
          expression,
          result,
          mode,
          historyId,
        },
      };
    }

    case 'update_calculator_state': {
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target = resolveCalculatorWidgetTarget(snapshot.calculatorWidgets, rawRefId);
      const currentData = target?.data ?? snapshot.standaloneCalculatorData;

      const validModes = new Set<CalculatorMode>(['calc', 'unit', 'currency']);
      const validUnits = new Set<UnitCategory>(['length', 'weight', 'temp', 'storage']);
      const validTools = new Set<CalculatorToolId>([
        'currency',
        'weight',
        'area',
        'length',
        'volume',
        'temp',
        'speed',
        'time',
        'storage',
        'radix',
        'rmb',
        'tax',
        'mortgage',
        'bmi',
      ]);

      const patch: {
        mode?: CalculatorMode;
        scientific?: boolean;
        angleUnit?: CalculatorAngleUnit;
        baseCurrency?: string;
        targetCurrency?: string;
        unitCategory?: UnitCategory;
        activeTool?: CalculatorToolId;
      } = {};

      if (typeof args.mode === 'string' && validModes.has(args.mode as CalculatorMode)) {
        patch.mode = args.mode as CalculatorMode;
      }
      if (typeof args.scientific === 'boolean') {
        patch.scientific = args.scientific;
      }
      if (args.angleUnit === 'deg' || args.angleUnit === 'rad') {
        patch.angleUnit = args.angleUnit;
      }
      if (typeof args.unitCategory === 'string' && validUnits.has(args.unitCategory as UnitCategory)) {
        patch.unitCategory = args.unitCategory as UnitCategory;
      }
      if (typeof args.activeTool === 'string' && validTools.has(args.activeTool as CalculatorToolId)) {
        patch.activeTool = args.activeTool as CalculatorToolId;
      }

      const swapCurrencies = Boolean(args.swapCurrencies);
      if (swapCurrencies) {
        const curBase = currentData?.baseCurrency ?? 'USD';
        const curTarget = currentData?.targetCurrency ?? 'CNY';
        patch.baseCurrency = curTarget;
        patch.targetCurrency = curBase;
      } else {
        if (typeof args.baseCurrency === 'string' && args.baseCurrency.trim()) {
          patch.baseCurrency = args.baseCurrency.trim().toUpperCase();
        }
        if (typeof args.targetCurrency === 'string' && args.targetCurrency.trim()) {
          patch.targetCurrency = args.targetCurrency.trim().toUpperCase();
        }
      }

      if (Object.keys(patch).length === 0) return null;

      return {
        id: makeActionId('act_calc_upd'),
        kind: 'update_calculator_state',
        status: 'pending',
        payload: {
          ...(target ? { refId: target.refId } : {}),
          targetKind: target ? 'widget' : 'standalone',
          patch,
          ...(swapCurrencies ? { swapCurrencies: true } : {}),
          ...(currentData
            ? {
                previous: {
                  mode: currentData.mode,
                  scientific: currentData.scientific,
                  angleUnit: currentData.angleUnit,
                  baseCurrency: currentData.baseCurrency,
                  targetCurrency: currentData.targetCurrency,
                  unitCategory: currentData.unitCategory,
                  activeTool: currentData.activeTool,
                },
              }
            : {}),
        },
      };
    }

    case 'delete_calculator_history': {
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target = resolveCalculatorWidgetTarget(snapshot.calculatorWidgets, rawRefId);
      const historyList = (target?.data ?? snapshot.standaloneCalculatorData)?.history ?? [];
      if (historyList.length === 0) return null;
      const rawId = typeof args.historyId === 'string' ? args.historyId.trim() : '';
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const found =
        (rawId ? historyList.find((h) => h.id === rawId) : undefined) ??
        (keyword
          ? historyList.find((h) => `${h.expression} ${h.result}`.toLowerCase().includes(keyword))
          : undefined);
      if (!found) return null;

      return {
        id: makeActionId('act_calc_hdel'),
        kind: 'delete_calculator_history',
        status: 'pending',
        payload: {
          ...(target ? { refId: target.refId } : {}),
          targetKind: target ? 'widget' : 'standalone',
          historyId: found.id,
          expression: found.expression,
          result: found.result,
          mode: found.mode,
        },
      };
    }

    case 'batch_delete_calculator_history': {
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target = resolveCalculatorWidgetTarget(snapshot.calculatorWidgets, rawRefId);
      const historyList = (target?.data ?? snapshot.standaloneCalculatorData)?.history ?? [];
      if (historyList.length === 0) return null;

      const idSet = Array.isArray(args.historyIds)
        ? new Set(args.historyIds.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())))
        : null;
      const modeFilter =
        args.mode === 'calc' || args.mode === 'unit' || args.mode === 'currency'
          ? args.mode
          : undefined;
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
      const beforeTs =
        typeof args.beforeTimestamp === 'number' && Number.isFinite(args.beforeTimestamp)
          ? args.beforeTimestamp
          : undefined;

      if (!idSet?.size && !modeFilter && !keyword && beforeTs === undefined) return null;

      const matched = historyList.filter((item) => {
        if (idSet && idSet.size > 0 && !idSet.has(item.id)) return false;
        if (modeFilter && item.mode !== modeFilter) return false;
        if (keyword && !`${item.expression} ${item.result}`.toLowerCase().includes(keyword)) {
          return false;
        }
        if (beforeTs !== undefined && item.createdAt >= beforeTs) return false;
        return true;
      });
      if (matched.length === 0) return null;

      const reason = typeof args.reason === 'string' ? stripEmojiFromText(args.reason).trim() : '';
      return {
        id: makeActionId('act_calc_hbdel'),
        kind: 'batch_delete_calculator_history',
        status: 'pending',
        payload: {
          ...(target ? { refId: target.refId } : {}),
          targetKind: target ? 'widget' : 'standalone',
          items: matched.map((h) => ({
            id: h.id,
            expression: h.expression,
            result: h.result,
            mode: h.mode,
            createdAt: h.createdAt,
            selected: true,
          })),
          ...(reason ? { reason } : {}),
        },
      };
    }

    case 'clear_calculator_history': {
      const rawRefId = typeof args.refId === 'string' ? args.refId.trim() : '';
      const target = resolveCalculatorWidgetTarget(snapshot.calculatorWidgets, rawRefId);
      const historyList = (target?.data ?? snapshot.standaloneCalculatorData)?.history ?? [];
      if (historyList.length === 0) return null;
      return {
        id: makeActionId('act_calc_hclr'),
        kind: 'clear_calculator_history',
        status: 'pending',
        payload: {
          ...(target ? { refId: target.refId } : {}),
          targetKind: target ? 'widget' : 'standalone',
          count: historyList.length,
        },
      };
    }

    case 'focus_calculator': {
      const validModes = new Set<CalculatorMode>(['calc', 'unit', 'currency']);
      const validTools = new Set<CalculatorToolId>([
        'currency',
        'weight',
        'area',
        'length',
        'volume',
        'temp',
        'speed',
        'time',
        'storage',
        'radix',
        'rmb',
        'tax',
        'mortgage',
        'bmi',
      ]);
      const payload: {
        refId?: string;
        mode?: CalculatorMode;
        scientific?: boolean;
        angleUnit?: CalculatorAngleUnit;
        activeTool?: CalculatorToolId | null;
        historyOpen?: boolean;
        leftSidebarOpen?: boolean;
        expression?: string;
        evaluateExpressionNow?: boolean;
        baseCurrency?: string;
        targetCurrency?: string;
        convInput?: string;
        refreshRates?: boolean;
        radixBase?: 2 | 8 | 10 | 16;
        radixInput?: string;
        rmbInput?: string;
        amountWordLang?: 'zh' | 'en';
        taxRegion?: 'CN' | 'HK' | 'US' | 'UK';
        taxSalary?: string;
        taxInsurance?: string;
        taxDeduction?: string;
        loanMode?: 'equal_payment' | 'equal_principal';
        loanScale?: 10000 | 1;
        loanCurrencySymbol?: string;
        loanAmount?: string;
        loanYears?: string;
        loanRate?: string;
        bmiStandard?: 'cn' | 'who';
        bmiAge?: string;
        bmiGender?: 'male' | 'female';
        bmiHeight?: string;
        bmiWeight?: string;
        calculateBmiNow?: boolean;
        summaryLabel?: string;
      } = {};

      if (typeof args.refId === 'string' && args.refId.trim()) payload.refId = args.refId.trim();
      if (typeof args.mode === 'string' && validModes.has(args.mode as CalculatorMode)) {
        payload.mode = args.mode as CalculatorMode;
      }
      if (typeof args.scientific === 'boolean') payload.scientific = args.scientific;
      if (args.angleUnit === 'deg' || args.angleUnit === 'rad') payload.angleUnit = args.angleUnit;
      if (args.activeTool === null) {
        payload.activeTool = null;
      } else if (typeof args.activeTool === 'string' && validTools.has(args.activeTool as CalculatorToolId)) {
        payload.activeTool = args.activeTool as CalculatorToolId;
      }
      if (typeof args.historyOpen === 'boolean') payload.historyOpen = args.historyOpen;
      if (typeof args.leftSidebarOpen === 'boolean') payload.leftSidebarOpen = args.leftSidebarOpen;
      if (typeof args.expression === 'string' && args.expression.trim()) {
        payload.expression = stripEmojiFromText(args.expression).trim();
      }
      if (typeof args.evaluateExpressionNow === 'boolean') {
        payload.evaluateExpressionNow = args.evaluateExpressionNow;
      }
      if (typeof args.baseCurrency === 'string' && args.baseCurrency.trim()) {
        payload.baseCurrency = args.baseCurrency.trim().toUpperCase();
      }
      if (typeof args.targetCurrency === 'string' && args.targetCurrency.trim()) {
        payload.targetCurrency = args.targetCurrency.trim().toUpperCase();
      }
      if (typeof args.convInput === 'string') payload.convInput = args.convInput.trim();
      if (typeof args.refreshRates === 'boolean') payload.refreshRates = args.refreshRates;
      if (args.radixBase === 2 || args.radixBase === 8 || args.radixBase === 10 || args.radixBase === 16) {
        payload.radixBase = args.radixBase;
      }
      if (typeof args.radixInput === 'string') payload.radixInput = args.radixInput.trim();
      if (typeof args.rmbInput === 'string') payload.rmbInput = args.rmbInput.trim();
      if (args.amountWordLang === 'zh' || args.amountWordLang === 'en') {
        payload.amountWordLang = args.amountWordLang;
      }
      if (args.taxRegion === 'CN' || args.taxRegion === 'HK' || args.taxRegion === 'US' || args.taxRegion === 'UK') {
        payload.taxRegion = args.taxRegion;
      }
      if (typeof args.taxSalary === 'string' || typeof args.taxSalary === 'number') {
        payload.taxSalary = String(args.taxSalary);
      }
      if (typeof args.taxInsurance === 'string' || typeof args.taxInsurance === 'number') {
        payload.taxInsurance = String(args.taxInsurance);
      }
      if (typeof args.taxDeduction === 'string' || typeof args.taxDeduction === 'number') {
        payload.taxDeduction = String(args.taxDeduction);
      }
      if (args.loanMode === 'equal_payment' || args.loanMode === 'equal_principal') {
        payload.loanMode = args.loanMode;
      }
      if (args.loanScale === 10000 || args.loanScale === 1) {
        payload.loanScale = args.loanScale;
      }
      if (typeof args.loanCurrencySymbol === 'string' && args.loanCurrencySymbol.trim()) {
        payload.loanCurrencySymbol = args.loanCurrencySymbol.trim();
      }
      if (typeof args.loanAmount === 'string' || typeof args.loanAmount === 'number') {
        payload.loanAmount = String(args.loanAmount);
      }
      if (typeof args.loanYears === 'string' || typeof args.loanYears === 'number') {
        payload.loanYears = String(args.loanYears);
      }
      if (typeof args.loanRate === 'string' || typeof args.loanRate === 'number') {
        payload.loanRate = String(args.loanRate);
      }
      if (args.bmiStandard === 'cn' || args.bmiStandard === 'who') {
        payload.bmiStandard = args.bmiStandard;
      }
      if (typeof args.bmiAge === 'string' || typeof args.bmiAge === 'number') {
        payload.bmiAge = String(args.bmiAge);
      }
      if (args.bmiGender === 'male' || args.bmiGender === 'female') {
        payload.bmiGender = args.bmiGender;
      }
      if (typeof args.bmiHeight === 'string' || typeof args.bmiHeight === 'number') {
        payload.bmiHeight = String(args.bmiHeight);
      }
      if (typeof args.bmiWeight === 'string' || typeof args.bmiWeight === 'number') {
        payload.bmiWeight = String(args.bmiWeight);
      }
      if (typeof args.calculateBmiNow === 'boolean') {
        payload.calculateBmiNow = args.calculateBmiNow;
      }
      if (typeof args.summaryLabel === 'string' && args.summaryLabel.trim()) {
        payload.summaryLabel = stripEmojiFromText(args.summaryLabel).trim();
      }

      return {
        id: makeActionId('act_calc_focus'),
        kind: 'focus_calculator',
        status: 'pending',
        payload,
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

    case 'block_sender': {
      const rawSenders = Array.isArray(args.senders)
        ? args.senders
        : typeof args.sender === 'string'
        ? [args.sender]
        : [];
      const senders = Array.from(
        new Set(
          rawSenders
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim().toLowerCase())
            .filter((s) => s.includes('@') || s.includes('.'))
        )
      );
      if (senders.length === 0) return null;
      const rawMode = typeof args.mode === 'string' ? args.mode.trim().toLowerCase() : 'trash';
      const mode: GmailFilterActionMode =
        rawMode === 'spam' || rawMode === 'archive' ? rawMode : 'trash';
      return {
        id: makeActionId('act_mail_block'),
        kind: 'block_sender',
        status: 'pending',
        payload: {
          provider: 'gmail',
          senders,
          mode,
        },
      };
    }

    case 'unsubscribe_email': {
      const rawItems = Array.isArray(args.items) ? args.items : [];
      const items: UnsubscribeEmailItem[] = [];
      const seen = new Set<string>();
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const rawProvider = typeof rec.provider === 'string' ? rec.provider.trim().toLowerCase() : 'gmail';
        if (rawProvider !== 'gmail' && rawProvider !== 'outlook') continue;
        const rawMethod = typeof rec.method === 'string' ? rec.method.trim().toLowerCase() : '';
        if (rawMethod !== 'one_click' && rawMethod !== 'mailto' && rawMethod !== 'open_url') {
          continue;
        }
        const rawHttpsUrl = typeof rec.httpsUrl === 'string' ? rec.httpsUrl.trim() : '';
        const httpsUrl = /^https:\/\//i.test(rawHttpsUrl) ? rawHttpsUrl : undefined;
        const rawMailto = typeof rec.mailtoAddress === 'string' ? rec.mailtoAddress.trim() : '';
        const mailtoAddress = rawMailto && rawMailto.includes('@') ? rawMailto : undefined;

        if ((rawMethod === 'one_click' || rawMethod === 'open_url') && !httpsUrl) continue;
        if (rawMethod === 'mailto' && !mailtoAddress) continue;

        const messageId =
          typeof rec.messageId === 'string' && rec.messageId.trim()
            ? rec.messageId.trim()
            : undefined;
        const dedupeKey = `${rawProvider}:${messageId || httpsUrl || mailtoAddress}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        items.push({
          id: makeActionId('unsub'),
          provider: rawProvider,
          ...(messageId ? { messageId } : {}),
          ...(typeof rec.from === 'string' && rec.from.trim() ? { from: rec.from.trim() } : {}),
          ...(typeof rec.subject === 'string' && rec.subject.trim()
            ? { subject: rec.subject.trim() }
            : {}),
          method: rawMethod,
          ...(httpsUrl ? { httpsUrl } : {}),
          ...(mailtoAddress ? { mailtoAddress } : {}),
          ...(typeof rec.mailtoSubject === 'string' && rec.mailtoSubject.trim()
            ? { mailtoSubject: rec.mailtoSubject.trim() }
            : {}),
          ...(typeof rec.mailtoBody === 'string' && rec.mailtoBody.trim()
            ? { mailtoBody: rec.mailtoBody.trim() }
            : {}),
          selected: true,
        });
      }
      if (items.length === 0) return null;
      return {
        id: makeActionId('act_mail_unsub'),
        kind: 'unsubscribe_email',
        status: 'pending',
        payload: { items },
      };
    }

    default:
      return null;
  }
}
