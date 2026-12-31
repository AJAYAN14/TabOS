import type {
  CalendarEvent,
  CalendarGroup,
  HabitItem,
  NoteItem,
  TodoItem,
} from '../types';
import type { LocaleMessages, SupportedLang } from '../i18n';
import { isZhLang } from '../i18n/types';
import type { AiChatSession } from '../platform/aiSessions';
import { addDaysToDateKey, getOccurrencesForDate, toDateKey } from './calendar';
import { isHabitScheduledToday } from './habits';
import { isTodoOverdue } from './todo';

export type AiQuickPromptCategory = 'calendar' | 'todo' | 'note' | 'habit';

export interface AiQuickPromptItem {
  id: string;
  category: AiQuickPromptCategory;
  prompt: string;
  tag: string;
}

export interface BuildDynamicQuickPromptsParams {
  calendars: readonly CalendarGroup[];
  calendarEvents: readonly CalendarEvent[];
  todos: readonly TodoItem[];
  habits: readonly HabitItem[];
  notes: readonly NoteItem[];
  sessions?: readonly AiChatSession[];
  lang: SupportedLang;
  t: LocaleMessages;
  now?: Date;
  seed?: number;
}

interface PromptCandidate {
  id: string;
  prompt: string;
  tag: string;
}

const PRIORITY_RANK: Record<NonNullable<TodoItem['priority']>, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

function formatTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : ''
  );
}

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function normalizeCompareKey(value: string): string {
  return normalizeText(value).toLowerCase();
}

function truncateLabel(value: string, maxChars: number): string {
  const cleaned = normalizeText(value);
  const chars = Array.from(cleaned);
  if (chars.length <= maxChars) return cleaned;
  return `${chars.slice(0, maxChars).join('')}…`;
}

function extractNotePreview(note: NoteItem, maxChars: number): string {
  const firstLine = note.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  return firstLine ? truncateLabel(firstLine, maxChars) : '';
}

function collectRecentUserPrompts(sessions: readonly AiChatSession[] | undefined): Set<string> {
  const result = new Set<string>();
  if (!sessions || sessions.length === 0) return result;
  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.role !== 'user') continue;
      const key = normalizeCompareKey(msg.content);
      if (key) result.add(key);
    }
  }
  return result;
}

function pickCandidate(
  category: AiQuickPromptCategory,
  candidates: PromptCandidate[],
  recentPrompts: Set<string>,
  usedPrompts: Set<string>,
  seed: number
): AiQuickPromptItem {
  const notUsed = candidates.filter((c) => !usedPrompts.has(normalizeCompareKey(c.prompt)));
  const poolAfterUsed = notUsed.length > 0 ? notUsed : candidates;
  const fresh = poolAfterUsed.filter((c) => !recentPrompts.has(normalizeCompareKey(c.prompt)));
  const finalPool = fresh.length > 0 ? fresh : poolAfterUsed;
  const offset = Math.abs(Math.floor(seed));
  const chosen = finalPool[offset % finalPool.length];
  usedPrompts.add(normalizeCompareKey(chosen.prompt));
  return {
    id: chosen.id,
    category,
    prompt: chosen.prompt,
    tag: chosen.tag,
  };
}

function getDaySegment(now: Date): 'morning' | 'afternoon' | 'evening' {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 19) return 'afternoon';
  return 'evening';
}

function isWeekendOrFriday(now: Date): boolean {
  const dow = now.getDay();
  return dow === 5 || dow === 6 || dow === 0;
}

function buildCalendarCandidates(params: {
  calendars: readonly CalendarGroup[];
  calendarEvents: readonly CalendarEvent[];
  todayKey: string;
  now: Date;
  maxTitleChars: number;
  t: LocaleMessages;
}): PromptCandidate[] {
  const { calendars, calendarEvents, todayKey, now, maxTitleChars, t } = params;
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  const calCopy = [...calendars];
  const eventCopy = [...calendarEvents];
  const todayEvents = getOccurrencesForDate(todayKey, eventCopy, calCopy);
  const tomorrowEvents = getOccurrencesForDate(tomorrowKey, eventCopy, calCopy);

  if (todayEvents.length > 0) {
    const firstTitle = truncateLabel(todayEvents[0].event.title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          todayEvents.length === 1 ? t.aiQuickCalTodaySingle : t.aiQuickCalTodayMulti,
          { count: todayEvents.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickCalTodayOnly, { count: todayEvents.length });

    return [
      { id: 'cal-today', prompt: primary, tag: t.aiQuickTagViewCalendar },
      {
        id: 'cal-span-alt',
        prompt: t.aiQuickCalTodayTomorrowAlt,
        tag: t.aiQuickTagViewCalendar,
      },
    ];
  }

  if (tomorrowEvents.length > 0) {
    const firstTitle = truncateLabel(tomorrowEvents[0].event.title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          tomorrowEvents.length === 1 ? t.aiQuickCalTomorrowSingle : t.aiQuickCalTomorrowMulti,
          { count: tomorrowEvents.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickCalTomorrowOnly, { count: tomorrowEvents.length });

    return [
      { id: 'cal-tomorrow', prompt: primary, tag: t.aiQuickTagViewCalendar },
      {
        id: 'cal-span-alt',
        prompt: t.aiQuickCalTodayTomorrowAlt,
        tag: t.aiQuickTagViewCalendar,
      },
    ];
  }

  const tag = t.aiAssistantActionCalendar;
  if (isWeekendOrFriday(now)) {
    return [
      { id: 'cal-empty-wknd-1', prompt: t.aiQuickCalEmptyWeekend1, tag },
      { id: 'cal-empty-wknd-2', prompt: t.aiQuickCalEmptyWeekend2, tag },
    ];
  }

  const segment = getDaySegment(now);
  if (segment === 'morning') {
    return [
      { id: 'cal-empty-am-1', prompt: t.aiQuickCalEmptyMorning1, tag },
      { id: 'cal-empty-am-2', prompt: t.aiQuickCalEmptyMorning2, tag },
    ];
  }
  if (segment === 'afternoon') {
    return [
      { id: 'cal-empty-pm-1', prompt: t.aiQuickCalEmptyAfternoon1, tag },
      { id: 'cal-empty-pm-2', prompt: t.aiQuickCalEmptyAfternoon2, tag },
    ];
  }
  return [
    { id: 'cal-empty-eve-1', prompt: t.aiQuickCalEmptyEvening1, tag },
    { id: 'cal-empty-eve-2', prompt: t.aiQuickCalEmptyEvening2, tag },
  ];
}

function sortTodosForPrompt(items: readonly TodoItem[], now: Date): TodoItem[] {
  return [...items].sort((a, b) => {
    const overdueDiff = Number(isTodoOverdue(b, now)) - Number(isTodoOverdue(a, now));
    if (overdueDiff !== 0) return overdueDiff;
    const flagDiff = Number(Boolean(b.flagged)) - Number(Boolean(a.flagged));
    if (flagDiff !== 0) return flagDiff;
    const prioDiff =
      PRIORITY_RANK[b.priority ?? 'none'] - PRIORITY_RANK[a.priority ?? 'none'];
    if (prioDiff !== 0) return prioDiff;
    const da = a.dueDate ?? '9999-12-31';
    const db = b.dueDate ?? '9999-12-31';
    if (da !== db) return da.localeCompare(db);
    return b.dateAdded - a.dateAdded;
  });
}

function buildTodoCandidates(params: {
  todos: readonly TodoItem[];
  todayKey: string;
  now: Date;
  maxTitleChars: number;
  t: LocaleMessages;
}): PromptCandidate[] {
  const { todos, todayKey, now, maxTitleChars, t } = params;
  const activeTodos = todos.filter((item) => !item.dateCompleted);
  const activeIds = new Set(activeTodos.map((item) => item.id));
  const topLevelPending = activeTodos.filter(
    (item) => !(item.parentId && item.parentId !== item.id && activeIds.has(item.parentId))
  );

  const overdue = sortTodosForPrompt(
    topLevelPending.filter((item) => isTodoOverdue(item, now)),
    now
  );
  if (overdue.length > 0) {
    const firstTitle = truncateLabel(overdue[0].title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          overdue.length === 1 ? t.aiQuickTodoOverdueSingle : t.aiQuickTodoOverdueMulti,
          { count: overdue.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickTodoOverdueOnly, { count: overdue.length });
    return [
      { id: 'todo-overdue', prompt: primary, tag: t.aiQuickTagReviewTodos },
      { id: 'todo-overdue-alt', prompt: t.aiQuickTodoOverdueAlt, tag: t.aiQuickTagReviewTodos },
    ];
  }

  const dueToday = sortTodosForPrompt(
    topLevelPending.filter((item) => item.dueDate === todayKey),
    now
  );
  if (dueToday.length > 0) {
    const firstTitle = truncateLabel(dueToday[0].title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          dueToday.length === 1 ? t.aiQuickTodoTodaySingle : t.aiQuickTodoTodayMulti,
          { count: dueToday.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickTodoTodayOnly, { count: dueToday.length });
    return [
      { id: 'todo-today', prompt: primary, tag: t.aiQuickTagReviewTodos },
      { id: 'todo-today-alt', prompt: t.aiQuickTodoTodayAlt, tag: t.aiQuickTagReviewTodos },
    ];
  }

  const focused = sortTodosForPrompt(
    topLevelPending.filter((item) => Boolean(item.flagged) || item.priority === 'high'),
    now
  );
  if (focused.length > 0) {
    const firstTitle = truncateLabel(focused[0].title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          focused.length === 1 ? t.aiQuickTodoFocusSingle : t.aiQuickTodoFocusMulti,
          { count: focused.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickTodoFocusOnly, { count: focused.length });
    return [
      { id: 'todo-focus', prompt: primary, tag: t.aiQuickTagReviewTodos },
      { id: 'todo-focus-alt', prompt: t.aiQuickTodoFocusAlt, tag: t.aiQuickTagReviewTodos },
    ];
  }

  if (topLevelPending.length > 0) {
    const sorted = sortTodosForPrompt(topLevelPending, now);
    const firstTitle = truncateLabel(sorted[0].title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          sorted.length === 1 ? t.aiQuickTodoPendingSingle : t.aiQuickTodoPendingMulti,
          { count: sorted.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickTodoPendingOnly, { count: sorted.length });
    return [
      { id: 'todo-pending', prompt: primary, tag: t.aiQuickTagReviewTodos },
      { id: 'todo-pending-alt', prompt: t.aiQuickTodoPendingAlt, tag: t.aiQuickTagReviewTodos },
    ];
  }

  const tag = t.aiAssistantActionTodo;
  if (isWeekendOrFriday(now)) {
    return [
      { id: 'todo-empty-wknd-1', prompt: t.aiQuickTodoEmptyWeekend1, tag },
      { id: 'todo-empty-wknd-2', prompt: t.aiQuickTodoEmptyWeekend2, tag },
    ];
  }

  const segment = getDaySegment(now);
  if (segment === 'morning') {
    return [
      { id: 'todo-empty-am-1', prompt: t.aiQuickTodoEmptyMorning1, tag },
      { id: 'todo-empty-am-2', prompt: t.aiQuickTodoEmptyMorning2, tag },
    ];
  }
  if (segment === 'afternoon') {
    return [
      { id: 'todo-empty-pm-1', prompt: t.aiQuickTodoEmptyAfternoon1, tag },
      { id: 'todo-empty-pm-2', prompt: t.aiQuickTodoEmptyAfternoon2, tag },
    ];
  }
  return [
    { id: 'todo-empty-eve-1', prompt: t.aiQuickTodoEmptyEvening1, tag },
    { id: 'todo-empty-eve-2', prompt: t.aiQuickTodoEmptyEvening2, tag },
  ];
}

function buildNoteCandidates(params: {
  notes: readonly NoteItem[];
  now: Date;
  maxTitleChars: number;
  t: LocaleMessages;
}): PromptCandidate[] {
  const { notes, now, maxTitleChars, t } = params;
  const nonEmptyNotes = [...notes]
    .filter((note) => !note.deletedAt && note.text.trim().length > 0)
    .sort(
      (a, b) =>
        (b.dateModified ?? b.dateAdded ?? 0) - (a.dateModified ?? a.dateAdded ?? 0)
    );

  if (nonEmptyNotes.length > 0) {
    const preview = extractNotePreview(nonEmptyNotes[0], maxTitleChars);
    const primary = preview
      ? formatTemplate(t.aiQuickNoteTidyWithPreview, { preview })
      : t.aiQuickNoteTidyOnly;
    return [
      { id: 'note-tidy', prompt: primary, tag: t.aiQuickTagTidyNote },
      { id: 'note-tidy-alt', prompt: t.aiQuickNoteTidyAlt, tag: t.aiQuickTagTidyNote },
    ];
  }

  const tag = t.aiAssistantActionNote;
  if (isWeekendOrFriday(now)) {
    return [
      { id: 'note-empty-wknd-1', prompt: t.aiQuickNoteEmptyWeekend1, tag },
      { id: 'note-empty-wknd-2', prompt: t.aiQuickNoteEmptyWeekend2, tag },
    ];
  }

  const segment = getDaySegment(now);
  if (segment === 'morning') {
    return [
      { id: 'note-empty-am-1', prompt: t.aiQuickNoteEmptyMorning1, tag },
      { id: 'note-empty-am-2', prompt: t.aiQuickNoteEmptyMorning2, tag },
    ];
  }
  if (segment === 'evening') {
    return [
      { id: 'note-empty-eve-1', prompt: t.aiQuickNoteEmptyEvening1, tag },
      { id: 'note-empty-eve-2', prompt: t.aiQuickNoteEmptyEvening2, tag },
    ];
  }
  return [
    { id: 'note-empty-def-1', prompt: t.aiQuickNoteEmptyDefault1, tag },
    { id: 'note-empty-def-2', prompt: t.aiQuickNoteEmptyDefault2, tag },
  ];
}

function buildHabitCandidates(params: {
  habits: readonly HabitItem[];
  todayKey: string;
  now: Date;
  maxTitleChars: number;
  t: LocaleMessages;
}): PromptCandidate[] {
  const { habits, todayKey, now, maxTitleChars, t } = params;
  const scheduledToday = habits.filter((h) => isHabitScheduledToday(h, now));
  const pendingToday = scheduledToday.filter(
    (h) => !(h.completedDates ?? []).includes(todayKey)
  );

  if (pendingToday.length > 0) {
    const firstTitle = truncateLabel(pendingToday[0].title, maxTitleChars);
    const primary = firstTitle
      ? formatTemplate(
          pendingToday.length === 1
            ? t.aiQuickHabitCheckinSingle
            : t.aiQuickHabitCheckinMultiWithTitle,
          { count: pendingToday.length, title: firstTitle }
        )
      : formatTemplate(t.aiQuickHabitCheckinOnly, { count: pendingToday.length });
    return [
      { id: 'habit-checkin', prompt: primary, tag: t.aiQuickTagCheckinHabit },
      {
        id: 'habit-checkin-alt',
        prompt: t.aiQuickHabitCheckinAlt,
        tag: t.aiQuickTagCheckinHabit,
      },
    ];
  }

  if (scheduledToday.length > 0) {
    const primary =
      scheduledToday.length === 1
        ? t.aiQuickHabitDoneAllSingle
        : formatTemplate(t.aiQuickHabitDoneAll, { count: scheduledToday.length });
    return [
      { id: 'habit-done-all', prompt: primary, tag: t.aiQuickTagHabitProgress },
      {
        id: 'habit-progress-alt',
        prompt: t.aiQuickHabitProgressAlt,
        tag: t.aiQuickTagHabitProgress,
      },
    ];
  }

  if (habits.length > 0) {
    const firstTitle = truncateLabel(habits[0].title, maxTitleChars);
    const primary =
      habits.length === 1 && firstTitle
        ? formatTemplate(t.aiQuickHabitOverviewSingle, { title: firstTitle })
        : formatTemplate(t.aiQuickHabitOverview, { count: habits.length });
    return [
      { id: 'habit-overview', prompt: primary, tag: t.aiQuickTagHabitProgress },
      {
        id: 'habit-progress-alt',
        prompt: t.aiQuickHabitProgressAlt,
        tag: t.aiQuickTagHabitProgress,
      },
    ];
  }

  const tag = t.aiAssistantActionHabit;
  const segment = getDaySegment(now);
  if (segment === 'morning') {
    return [
      { id: 'habit-empty-am-1', prompt: t.aiQuickHabitEmptyMorning1, tag },
      { id: 'habit-empty-am-2', prompt: t.aiQuickHabitEmptyMorning2, tag },
    ];
  }
  if (segment === 'evening') {
    return [
      { id: 'habit-empty-eve-1', prompt: t.aiQuickHabitEmptyEvening1, tag },
      { id: 'habit-empty-eve-2', prompt: t.aiQuickHabitEmptyEvening2, tag },
    ];
  }
  return [
    { id: 'habit-empty-day-1', prompt: t.aiQuickHabitEmptyDay1, tag },
    { id: 'habit-empty-day-2', prompt: t.aiQuickHabitEmptyDay2, tag },
  ];
}

export function buildDynamicQuickPrompts({
  calendars,
  calendarEvents,
  todos,
  habits,
  notes,
  sessions,
  lang,
  t,
  now = new Date(),
  seed = 0,
}: BuildDynamicQuickPromptsParams): AiQuickPromptItem[] {
  const todayKey = toDateKey(now);
  const maxTitleChars = isZhLang(lang) ? 14 : 24;
  const recentPrompts = collectRecentUserPrompts(sessions);
  const usedPrompts = new Set<string>();

  const groups: Array<{
    category: AiQuickPromptCategory;
    candidates: PromptCandidate[];
  }> = [
    {
      category: 'calendar',
      candidates: buildCalendarCandidates({
        calendars,
        calendarEvents,
        todayKey,
        now,
        maxTitleChars,
        t,
      }),
    },
    {
      category: 'todo',
      candidates: buildTodoCandidates({
        todos,
        todayKey,
        now,
        maxTitleChars,
        t,
      }),
    },
    {
      category: 'note',
      candidates: buildNoteCandidates({
        notes,
        now,
        maxTitleChars,
        t,
      }),
    },
    {
      category: 'habit',
      candidates: buildHabitCandidates({
        habits,
        todayKey,
        now,
        maxTitleChars,
        t,
      }),
    },
  ];

  return groups.map((group) =>
    pickCandidate(group.category, group.candidates, recentPrompts, usedPrompts, seed)
  );
}
