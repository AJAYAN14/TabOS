import {
  evaluateSmartStack,
  type SmartRotateCardScore,
  type SmartRotateContext,
  type SmartRotateDecision,
} from '../engine/smartRotate';
import {
  getSmartRotateRuntime,
  getSmartRotateSignals,
  readDownloadsSignal,
  readScreenTimeSignal,
} from '../platform/smartRotateStorage';
import type { AppStore } from '../store/slices/types';
import type { WidgetStackData } from '../types';
import type { LocaleMessages } from '../i18n';

export function buildSmartRotateContextFromStore(
  state: AppStore,
  now: Date = new Date()
): SmartRotateContext {
  return {
    now,
    todos: state.todos,
    todoLists: state.todoLists,
    habits: state.habits,
    notes: state.notes,
    calendars: state.calendars,
    calendarEvents: state.calendarEvents,
    downloads: readDownloadsSignal(now),
    screenTime: readScreenTimeSignal(),
    signals: getSmartRotateSignals(),
  };
}

export function evaluateSmartStackFromStore(
  stackId: string | undefined,
  stackData: WidgetStackData,
  state: AppStore,
  now: Date = new Date()
): SmartRotateDecision {
  const context = buildSmartRotateContextFromStore(state, now);
  const runtime = getSmartRotateRuntime(now);
  return evaluateSmartStack(stackId, stackData, context, runtime);
}

/**
 * 为叠放生成影响评分结果的轻量摘要，仅在相关业务字段变更时触发重新评估。
 */
export function buildSmartRotateStoreFingerprint(
  state: AppStore,
  stackData: WidgetStackData
): string {
  const todoParts = state.todos
    .map(
      (it) =>
        `${it.id}:${it.dueDate ?? ''}:${it.dueTime ?? ''}:${it.flagged ? 1 : 0}:${it.priority ?? ''}:${it.listId ?? ''}`
    )
    .join('|');
  const eventParts = state.calendarEvents
    .map(
      (ev) =>
        `${ev.id}:${ev.startDate}:${ev.endDate}:${ev.allDay ? 1 : 0}:${ev.startTime ?? ''}:${ev.endTime ?? ''}:${ev.calendarId}:${ev.repeat ?? ''}`
    )
    .join('|');
  const calParts = state.calendars.map((c) => `${c.id}:${c.visible ? 1 : 0}`).join('|');
  const habitParts = state.habits
    .map(
      (h) =>
        `${h.id}:${h.completedDates?.length ?? 0}:${h.reminders.map((r) => `${r.hours}:${r.minutes}`).join(',')}`
    )
    .join('|');
  const noteLatest = state.notes.reduce(
    (max, n) => Math.max(max, n.dateModified ?? n.dateAdded ?? 0),
    0
  );
  const stackItemParts = (Array.isArray(stackData.items) ? stackData.items : [])
    .map((child) => {
      if (child.type === 'countdown') {
        return `cd:${child.mode}:${child.status ?? ''}:${child.endTime ?? 0}:${child.stopwatchStartMs ?? 0}:${child.targetDate ?? ''}`;
      }
      if (child.type === 'weather') {
        return `w:${child.viewMode ?? ''}:${child.cached?.updatedAt ?? 0}:${child.cached?.icon ?? ''}:${child.cached?.aqi ?? ''}`;
      }
      if (child.type === 'rss') {
        return `r:${child.updatedAt ?? 0}:${child.cachedItems?.length ?? 0}`;
      }
      if (child.type === 'todo') {
        return `t:${child.filterMode ?? ''}:${child.smartView ?? ''}:${child.listId ?? ''}`;
      }
      if (child.type === 'notepad') {
        return `n:${child.pinnedNoteId ?? ''}`;
      }
      return child.type;
    })
    .join('|');

  return [
    stackData.autoRotate === false ? '0' : '1',
    stackData.items?.length ?? 0,
    state.todos.length,
    todoParts,
    calParts,
    eventParts,
    habitParts,
    state.notes.length,
    noteLatest,
    stackItemParts,
  ].join('#');
}

function fillCount(template: string, count?: number): string {
  return template.replace('{count}', String(count ?? 1));
}

export function formatSmartRotateReasonText(
  score: SmartRotateCardScore,
  t: LocaleMessages
): string {
  switch (score.reasonCode) {
    case 'timer_running':
      return t.stackSmartReasonTimerRunning;
    case 'timer_done':
      return t.stackSmartReasonTimerDone;
    case 'countdown_today':
      return t.stackSmartReasonCountdownToday;
    case 'countdown_tomorrow':
      return t.stackSmartReasonCountdownTomorrow;
    case 'downloads_active':
      return fillCount(t.stackSmartReasonDownloadsActive, score.reasonCount);
    case 'downloads_recent':
      return fillCount(t.stackSmartReasonDownloadsRecent, score.reasonCount);
    case 'calendar_now':
      return t.stackSmartReasonCalendarNow;
    case 'calendar_soon':
      return fillCount(t.stackSmartReasonCalendarSoon, score.reasonCount);
    case 'calendar_today':
      return t.stackSmartReasonCalendarToday;
    case 'calendar_holiday':
      return t.stackSmartReasonCalendarHoliday;
    case 'todo_overdue':
      return fillCount(t.stackSmartReasonTodoOverdue, score.reasonCount);
    case 'todo_flagged':
      return fillCount(t.stackSmartReasonTodoFlagged, score.reasonCount);
    case 'todo_today':
      return fillCount(t.stackSmartReasonTodoToday, score.reasonCount);
    case 'habit_reminder':
      return fillCount(t.stackSmartReasonHabitReminder, score.reasonCount);
    case 'habit_evening':
      return fillCount(t.stackSmartReasonHabitEvening, score.reasonCount);
    case 'habit_pending':
      return fillCount(t.stackSmartReasonHabitPending, score.reasonCount);
    case 'weather_rain':
      return t.stackSmartReasonWeatherRain;
    case 'weather_aqi':
      return t.stackSmartReasonWeatherAqi;
    case 'weather_sun':
      return t.stackSmartReasonWeatherSun;
    case 'rss_fresh':
      return t.stackSmartReasonRssFresh;
    case 'note_recent':
      return t.stackSmartReasonNoteRecent;
    case 'routine':
      return t.stackSmartReasonRoutine;
    case 'slot_morning':
      return t.stackSmartReasonSlotMorning;
    case 'slot_day':
      return t.stackSmartReasonSlotDay;
    case 'slot_evening':
      return t.stackSmartReasonSlotEvening;
    case 'slot_night':
      return t.stackSmartReasonSlotNight;
    case 'fallback':
    default:
      return t.stackSmartReasonFallback;
  }
}

export function formatShortTimeHHMM(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
