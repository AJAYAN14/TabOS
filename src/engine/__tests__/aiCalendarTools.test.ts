import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  buildProactiveContextSignals,
  classifyUserQueryIntent,
  executeProposedAction,
  executeReadOnlyTool,
  executeReadOnlyToolAsync,
  isSafeAutoApproveCalendarAction,
  parseToolCallToProposedAction,
  revertProposedAction,
  type AiActionStoreDeps,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import { getEventOccurrenceSpanOffset, parseICSContent, serializeEventsToICS } from '../calendar';
import type { CalendarEvent, CalendarGroup, CalendarPrefs, Screen, TodoItem } from '../../types';

function createStoreFixture(init?: {
  calendars?: CalendarGroup[];
  calendarEvents?: CalendarEvent[];
  calendarPrefs?: CalendarPrefs;
  todos?: TodoItem[];
  screens?: Screen[];
}) {
  let seq = 1;
  const state: {
    calendars: CalendarGroup[];
    calendarEvents: CalendarEvent[];
    calendarPrefs: CalendarPrefs;
    todos: TodoItem[];
    screens: Screen[];
  } = {
    calendars: init?.calendars ?? [
      { id: 'cal-personal', name: '个人', color: 'blue', visible: true, createdAt: 1 },
      { id: 'cal-work', name: '工作', color: 'red', visible: true, createdAt: 2 },
      { id: 'cal-hidden', name: '私密', color: 'purple', visible: false, createdAt: 3 },
      {
        id: 'cal-sub',
        name: '团队订阅',
        color: 'green',
        visible: true,
        isSubscription: true,
        subscriptionUrl: 'https://example.com/team.ics',
        createdAt: 4,
      },
    ],
    calendarEvents: init?.calendarEvents ?? [],
    calendarPrefs: init?.calendarPrefs ?? {
      showHolidays: true,
      showReminders: true,
      defaultDurationMinutes: 60,
      dayStartHour: 9,
      dayEndHour: 18,
      holidayRegion: 'cn',
    },
    todos: init?.todos ?? [],
    screens: init?.screens ?? [],
  };

  const store: AiActionStoreDeps = {
    get calendars() {
      return state.calendars;
    },
    get calendarEvents() {
      return state.calendarEvents;
    },
    get calendarPrefs() {
      return state.calendarPrefs;
    },
    get todos() {
      return state.todos;
    },
    get screens() {
      return state.screens;
    },
    todosHistory: [],
    notes: [],
    habits: [],
    addCalendar: (name, color = 'blue') => {
      const id = `cal-new-${seq++}`;
      state.calendars = [...state.calendars, { id, name, color, visible: true, createdAt: Date.now() }];
      return id;
    },
    updateCalendar: (id, patch) => {
      state.calendars = state.calendars.map((c) => (c.id === id ? { ...c, ...patch } : c));
    },
    removeCalendar: (id) => {
      if (state.calendars.length <= 1) return;
      state.calendars = state.calendars.filter((c) => c.id !== id);
      state.calendarEvents = state.calendarEvents.filter((ev) => ev.calendarId !== id);
    },
    restoreCalendarSnapshot: ({ calendar, originalIndex, events }) => {
      const copy = state.calendars.slice();
      copy.splice(originalIndex, 0, calendar);
      state.calendars = copy;
      state.calendarEvents = [...state.calendarEvents, ...events];
    },
    addCalendarEvent: (input) => {
      const id = `ev-new-${seq++}`;
      state.calendarEvents = [
        ...state.calendarEvents,
        { ...input, id, createdAt: Date.now() },
      ];
      return id;
    },
    updateCalendarEvent: (id, patch) => {
      state.calendarEvents = state.calendarEvents.map((ev) =>
        ev.id === id ? { ...ev, ...patch } : ev
      );
    },
    removeCalendarEvent: (id) => {
      state.calendarEvents = state.calendarEvents.filter((ev) => ev.id !== id);
    },
    restoreCalendarEvents: (items) => {
      state.calendarEvents = [...state.calendarEvents, ...items];
    },
    updateCalendarPrefs: (patch) => {
      state.calendarPrefs = { ...state.calendarPrefs, ...patch };
    },
    updateScreenItem: (screenId, itemId, patch) => {
      state.screens = state.screens.map((sc) =>
        sc.id !== screenId
          ? sc
          : {
              ...sc,
              layout: sc.layout.map((it) =>
                it.id !== itemId ? it : { ...it, data: { ...it.data, ...patch } as typeof it.data }
              ),
            }
      );
    },
    commitGridLayout: (screenId, layout) => {
      state.screens = state.screens.map((sc) => (sc.id === screenId ? { ...sc, layout } : sc));
    },
    addTodo: () => '',
    updateTodo: (id, patch) => {
      state.todos = state.todos.map((td) => (td.id === id ? { ...td, ...patch } : td));
    },
    completeTodo: () => {},
    uncompleteTodo: () => {},
    removeTodo: () => {},
    removeTodoHistory: () => {},
    restoreTodos: () => {},
    restoreTodoHistoryItem: () => {},
    addNote: () => '',
    removeNote: () => {},
    restoreNotes: () => {},
    addHabit: () => '',
    removeHabit: () => {},
    restoreHabits: () => {},
    toggleHabitCheckIn: () => {},
  };

  const toSnapshot = (): AiWorkspaceSnapshot => ({
    calendars: state.calendars,
    calendarEvents: state.calendarEvents,
    calendarPrefs: state.calendarPrefs,
    todoLists: [],
    todos: state.todos,
    notes: [],
    habits: [],
    calendarWidgets: state.screens.flatMap((sc) =>
      sc.layout
        .filter((it) => it.data.type === 'calendar')
        .map((it) => ({
          refId: `${sc.id}:${it.id}`,
          screenId: sc.id,
          itemId: it.id,
          weekStartsOn: it.data.type === 'calendar' ? it.data.weekStartsOn : undefined,
          viewType: it.data.type === 'calendar' ? it.data.viewType : undefined,
        }))
    ),
    lang: 'zh-CN',
  });

  return { state, store, toSnapshot };
}

describe('AI calendar full capabilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies makeup workday and calendar management prompts as workspace intent', () => {
    expect(classifyUserQueryIntent('什么时候有调休')).toBe('workspace');
    expect(classifyUserQueryIntent('2027 年有哪些补班日')).toBe('workspace');
    expect(classifyUserQueryIntent('帮我看看明天下午有没有空闲时间')).toBe('workspace');
    expect(classifyUserQueryIntent('这周的会撞车了吗')).toBe('workspace');
    expect(classifyUserQueryIntent('隐藏工作日历')).toBe('workspace');
  });

  it('queries holidays from synced cache and warns truthfully when 2027 builtin lacks workdays', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const fx = createStoreFixture();

    const builtinRaw = await executeReadOnlyToolAsync(
      { id: 'c1', type: 'function', function: { name: 'query_holidays', arguments: JSON.stringify({ year: 2027, onlyWorkdays: true }) } },
      fx.toSnapshot(),
      new Date('2026-12-30T10:00:00')
    );
    const builtinRes = JSON.parse(builtinRaw);
    expect(builtinRes.source).toBe('builtin');
    expect(builtinRes.hasWorkdayAdjustments).toBe(false);
    expect(builtinRes.workdays).toEqual([]);
    expect(typeof builtinRes.note).toBe('string');

    fx.state.calendarPrefs = {
      ...fx.state.calendarPrefs,
      cachedCnHolidays: {
        '2027': {
          fetchedAt: Date.now(),
          days: [
            { name: '春节', date: '2027-02-05', isOffDay: true },
            { name: '春节', date: '2027-02-14', isOffDay: false },
          ],
        },
      },
    };
    const syncedRaw = await executeReadOnlyToolAsync(
      { id: 'c2', type: 'function', function: { name: 'query_holidays', arguments: JSON.stringify({ year: 2027 }) } },
      fx.toSnapshot(),
      new Date('2026-12-30T10:00:00')
    );
    const syncedRes = JSON.parse(syncedRaw);
    expect(syncedRes.source).toBe('synced');
    expect(syncedRes.hasWorkdayAdjustments).toBe(true);
    expect(syncedRes.workdays).toEqual([{ name: '春节', date: '2027-02-14' }]);
  });

  it('syncs official holiday json and notifies cache update callback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          days: [
            { name: '元旦', date: '2027-01-01', isOffDay: true },
            { name: '春节', date: '2027-01-31', isOffDay: false },
          ],
        }),
      })
    );
    const fx = createStoreFixture();
    const onHolidaysUpdated = vi.fn();
    const raw = await executeReadOnlyToolAsync(
      { id: 'c3', type: 'function', function: { name: 'query_holidays', arguments: JSON.stringify({ year: 2027 }) } },
      fx.toSnapshot(),
      new Date('2026-12-30T10:00:00'),
      undefined,
      undefined,
      onHolidaysUpdated
    );
    const res = JSON.parse(raw);
    expect(res.source).toBe('synced');
    expect(res.refreshed).toBe(true);
    expect(onHolidaysUpdated).toHaveBeenCalledTimes(1);
    expect(res.workdays).toEqual([{ name: '春节', date: '2027-01-31' }]);
  });

  it('enhances query_schedule with filters, full fields, conflict detection, stats and holidays', () => {
    const fx = createStoreFixture({
      calendarEvents: [
        {
          id: 'e1',
          calendarId: 'cal-work',
          title: '产品评审',
          startDate: '2026-10-10',
          endDate: '2026-10-10',
          allDay: false,
          startTime: '10:00',
          endTime: '11:30',
          location: '3F 会议室',
          url: 'https://example.com/meet',
          travelTimeMinutes: 30,
          alertMinutes: 15,
          status: 'busy',
          createdAt: 1,
        },
        {
          id: 'e2',
          calendarId: 'cal-work',
          title: '设计对齐',
          startDate: '2026-10-10',
          endDate: '2026-10-10',
          allDay: false,
          startTime: '11:00',
          endTime: '12:00',
          status: 'busy',
          createdAt: 2,
        },
        {
          id: 'e3',
          calendarId: 'cal-personal',
          title: '自由安排',
          startDate: '2026-10-10',
          endDate: '2026-10-10',
          allDay: false,
          startTime: '11:00',
          endTime: '12:00',
          status: 'free',
          createdAt: 3,
        },
        {
          id: 'e4',
          calendarId: 'cal-hidden',
          title: '隐藏事项',
          startDate: '2026-10-10',
          endDate: '2026-10-10',
          allDay: true,
          createdAt: 4,
        },
      ],
    });

    const raw = executeReadOnlyTool(
      {
        id: 'q1',
        type: 'function',
        function: {
          name: 'query_schedule',
          arguments: JSON.stringify({ startDate: '2026-10-10', endDate: '2026-10-10' }),
        },
      },
      fx.toSnapshot(),
      new Date('2026-10-09T09:00:00')
    );
    const res = JSON.parse(raw);
    expect(res.calendarEvents.map((e: { id: string }) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(res.calendarEvents[0].location).toBe('3F 会议室');
    expect(res.calendarEvents[0].travelTimeMinutes).toBe(30);
    expect(res.stats.conflictCount).toBe(1);
    expect(res.stats.totalDurationMinutes).toBe(210);
    expect(res.holidays).toEqual([{ date: '2026-10-10', name: '国庆节', isOffDay: false }]);

    const filteredRaw = executeReadOnlyTool(
      {
        id: 'q2',
        type: 'function',
        function: {
          name: 'query_schedule',
          arguments: JSON.stringify({
            startDate: '2026-10-10',
            endDate: '2026-10-10',
            includeHidden: true,
            keyword: '隐藏',
          }),
        },
      },
      fx.toSnapshot(),
      new Date('2026-10-09T09:00:00')
    );
    expect(JSON.parse(filteredRaw).calendarEvents.map((e: { id: string }) => e.id)).toEqual(['e4']);
  });

  it('computes free slots accounting for busy events, travel time and makeup workdays', () => {
    const fx = createStoreFixture({
      calendarEvents: [
        {
          id: 'e1',
          calendarId: 'cal-work',
          title: '客户拜访',
          startDate: '2026-10-10',
          endDate: '2026-10-10',
          allDay: false,
          startTime: '10:00',
          endTime: '12:00',
          travelTimeMinutes: 30,
          status: 'busy',
          createdAt: 1,
        },
        {
          id: 'e2',
          calendarId: 'cal-personal',
          title: '弹性提醒',
          startDate: '2026-10-10',
          endDate: '2026-10-10',
          allDay: false,
          startTime: '14:00',
          endTime: '15:00',
          status: 'free',
          createdAt: 2,
        },
      ],
    });
    const raw = executeReadOnlyTool(
      {
        id: 'f1',
        type: 'function',
        function: {
          name: 'find_free_slots',
          arguments: JSON.stringify({
            startDate: '2026-10-10',
            endDate: '2026-10-11',
            skipOffDays: true,
            minDurationMinutes: 30,
          }),
        },
      },
      fx.toSnapshot(),
      new Date('2026-10-09T09:00:00')
    );
    const res = JSON.parse(raw);
    expect(res.days).toHaveLength(1);
    expect(res.days[0].dateKey).toBe('2026-10-10');
    expect(res.days[0].isMakeupWorkday).toBe(true);
    expect(res.days[0].slots).toEqual([
      { startTime: '09:00', endTime: '09:30', durationMinutes: 30 },
      { startTime: '12:00', endTime: '18:00', durationMinutes: 360 },
    ]);
  });

  it('supports add/update/batch-update/batch-delete calendar events with full undo', () => {
    const fx = createStoreFixture();

    const addAct = parseToolCallToProposedAction(
      {
        id: 'a1',
        type: 'function',
        function: {
          name: 'add_calendar_event',
          arguments: JSON.stringify({
            title: '国贸开会',
            startDate: '2026-12-31',
            startTime: '15:00',
            endTime: '16:30',
            calendarId: '工作',
            location: '国贸三期',
            url: 'https://example.com/room',
            travelTimeMinutes: 40,
            alertMinutes: 30,
            status: 'busy',
          }),
        },
      },
      fx.toSnapshot()
    );
    expect(addAct).not.toBeNull();
    const addRes = executeProposedAction(addAct!, fx.store);
    expect(addRes.ok).toBe(true);
    expect(fx.state.calendarEvents[0].location).toBe('国贸三期');
    expect(fx.state.calendarEvents[0].travelTimeMinutes).toBe(40);
    expect(fx.state.calendarEvents[0].alertMinutes).toBe(30);
    const evId = fx.state.calendarEvents[0].id;

    const updAct = parseToolCallToProposedAction(
      {
        id: 'a2',
        type: 'function',
        function: {
          name: 'update_calendar_event',
          arguments: JSON.stringify({
            eventId: evId,
            title: '国贸季度复盘',
            status: 'free',
            location: null,
          }),
        },
      },
      fx.toSnapshot()
    );
    expect(updAct).not.toBeNull();
    const updRes = executeProposedAction(updAct!, fx.store);
    expect(updRes.ok).toBe(true);
    expect(fx.state.calendarEvents[0].title).toBe('国贸季度复盘');
    expect(fx.state.calendarEvents[0].status).toBe('free');
    expect(fx.state.calendarEvents[0].location).toBeUndefined();

    revertProposedAction(updRes.undoData, fx.store);
    expect(fx.state.calendarEvents[0].title).toBe('国贸开会');
    expect(fx.state.calendarEvents[0].location).toBe('国贸三期');

    const batchUpdAct = parseToolCallToProposedAction(
      {
        id: 'a3',
        type: 'function',
        function: {
          name: 'batch_update_calendar_events',
          arguments: JSON.stringify({ eventIds: [evId], dateShiftDays: 2 }),
        },
      },
      fx.toSnapshot()
    );
    const batchUpdRes = executeProposedAction(batchUpdAct!, fx.store);
    expect(batchUpdRes.ok).toBe(true);
    expect(fx.state.calendarEvents[0].startDate).toBe('2027-01-02');
    revertProposedAction(batchUpdRes.undoData, fx.store);
    expect(fx.state.calendarEvents[0].startDate).toBe('2026-12-31');

    const batchDelAct = parseToolCallToProposedAction(
      {
        id: 'a4',
        type: 'function',
        function: {
          name: 'batch_delete_calendar_events',
          arguments: JSON.stringify({ eventIds: [evId] }),
        },
      },
      fx.toSnapshot()
    );
    const batchDelRes = executeProposedAction(batchDelAct!, fx.store);
    expect(batchDelRes.ok).toBe(true);
    expect(fx.state.calendarEvents).toHaveLength(0);
    revertProposedAction(batchDelRes.undoData, fx.store);
    expect(fx.state.calendarEvents).toHaveLength(1);
  });

  it('supports calendar group CRUD, preferences updates, and subscription refresh parsing with undo', () => {
    const fx = createStoreFixture({
      calendarEvents: [
        {
          id: 'ev-work',
          calendarId: 'cal-work',
          title: '周会',
          startDate: '2026-12-30',
          endDate: '2026-12-30',
          allDay: true,
          createdAt: 1,
        },
      ],
    });

    const addCal = parseToolCallToProposedAction(
      {
        id: 'g1',
        type: 'function',
        function: { name: 'add_calendar', arguments: JSON.stringify({ name: '健身', color: 'green' }) },
      },
      fx.toSnapshot()
    );
    const addCalRes = executeProposedAction(addCal!, fx.store);
    expect(addCalRes.ok).toBe(true);
    expect(fx.state.calendars.some((c) => c.name === '健身')).toBe(true);

    const updCal = parseToolCallToProposedAction(
      {
        id: 'g2',
        type: 'function',
        function: { name: 'update_calendar', arguments: JSON.stringify({ matchName: '工作', visible: false }) },
      },
      fx.toSnapshot()
    );
    const updCalRes = executeProposedAction(updCal!, fx.store);
    expect(updCalRes.ok).toBe(true);
    expect(fx.state.calendars.find((c) => c.id === 'cal-work')?.visible).toBe(false);
    revertProposedAction(updCalRes.undoData, fx.store);
    expect(fx.state.calendars.find((c) => c.id === 'cal-work')?.visible).toBe(true);

    const delCal = parseToolCallToProposedAction(
      {
        id: 'g3',
        type: 'function',
        function: { name: 'delete_calendar', arguments: JSON.stringify({ calendarId: 'cal-work' }) },
      },
      fx.toSnapshot()
    );
    const delCalRes = executeProposedAction(delCal!, fx.store);
    expect(delCalRes.ok).toBe(true);
    expect(fx.state.calendars.some((c) => c.id === 'cal-work')).toBe(false);
    expect(fx.state.calendarEvents).toHaveLength(0);
    revertProposedAction(delCalRes.undoData, fx.store);
    expect(fx.state.calendars.some((c) => c.id === 'cal-work')).toBe(true);
    expect(fx.state.calendarEvents).toHaveLength(1);

    const prefAct = parseToolCallToProposedAction(
      {
        id: 'p1',
        type: 'function',
        function: {
          name: 'update_calendar_prefs',
          arguments: JSON.stringify({ dayStartHour: 10, dayEndHour: 19, defaultDurationMinutes: 30, holidayRegion: 'us' }),
        },
      },
      fx.toSnapshot()
    );
    const prefRes = executeProposedAction(prefAct!, fx.store);
    expect(prefRes.ok).toBe(true);
    expect(fx.state.calendarPrefs.dayStartHour).toBe(10);
    expect(fx.state.calendarPrefs.holidayRegion).toBe('us');
    revertProposedAction(prefRes.undoData, fx.store);
    expect(fx.state.calendarPrefs.dayStartHour).toBe(9);
    expect(fx.state.calendarPrefs.holidayRegion).toBe('cn');

    const refAct = parseToolCallToProposedAction(
      {
        id: 'r1',
        type: 'function',
        function: { name: 'refresh_calendar_subscriptions', arguments: '{}' },
      },
      fx.toSnapshot()
    );
    expect(refAct?.kind).toBe('refresh_calendar_subscriptions');
    if (refAct?.kind === 'refresh_calendar_subscriptions') {
      expect(refAct.payload.targets).toEqual([
        { id: 'cal-sub', name: '团队订阅', url: 'https://example.com/team.ics' },
      ]);
    }
  });

  it('supports scoped repeat update/delete (single & future) with EXDATE/UNTIL ICS round-trip and undo', () => {
    const fx = createStoreFixture({
      calendarEvents: [
        {
          id: 'ev-weekly',
          calendarId: 'cal-work',
          title: '周三例会',
          startDate: '2026-12-02',
          endDate: '2026-12-02',
          allDay: false,
          startTime: '14:00',
          endTime: '15:00',
          repeat: 'weekly',
          createdAt: 1,
        },
      ],
    });

    const singleUpd = parseToolCallToProposedAction(
      {
        id: 'sc1',
        type: 'function',
        function: {
          name: 'update_calendar_event',
          arguments: JSON.stringify({
            eventId: 'ev-weekly',
            scope: 'single',
            occurrenceDate: '2026-12-09',
            startDate: '2026-12-10',
            startTime: '16:00',
            endTime: '17:00',
          }),
        },
      },
      fx.toSnapshot()
    );
    expect(singleUpd?.kind).toBe('update_calendar_event');
    const singleUpdRes = executeProposedAction(singleUpd!, fx.store);
    expect(singleUpdRes.ok).toBe(true);
    const series = fx.state.calendarEvents.find((e) => e.id === 'ev-weekly')!;
    expect(series.excludedDates).toEqual(['2026-12-09']);
    expect(getEventOccurrenceSpanOffset(series, '2026-12-09')).toBe(-1);
    expect(getEventOccurrenceSpanOffset(series, '2026-12-16')).toBe(0);
    expect(fx.state.calendarEvents).toHaveLength(2);

    const ics = serializeEventsToICS([series], fx.state.calendars);
    expect(ics).toContain('EXDATE;VALUE=DATE:20261209');
    const parsedIcs = parseICSContent(ics, 'cal-work');
    expect(parsedIcs[0].excludedDates).toEqual(['2026-12-09']);

    revertProposedAction(singleUpdRes.undoData, fx.store);
    expect(fx.state.calendarEvents).toHaveLength(1);
    expect(fx.state.calendarEvents[0].excludedDates).toBeUndefined();

    const futureDel = parseToolCallToProposedAction(
      {
        id: 'sc2',
        type: 'function',
        function: {
          name: 'delete_calendar_event',
          arguments: JSON.stringify({
            eventId: 'ev-weekly',
            title: '周三例会',
            scope: 'future',
            occurrenceDate: '2026-12-16',
          }),
        },
      },
      fx.toSnapshot()
    );
    const futureDelRes = executeProposedAction(futureDel!, fx.store);
    expect(futureDelRes.ok).toBe(true);
    expect(fx.state.calendarEvents[0].repeatUntil).toBe('2026-12-15');
    expect(getEventOccurrenceSpanOffset(fx.state.calendarEvents[0], '2026-12-16')).toBe(-1);
    revertProposedAction(futureDelRes.undoData, fx.store);
    expect(fx.state.calendarEvents[0].repeatUntil).toBeUndefined();
  });

  it('supports reschedule_calendar_events, plan_time_blocks with todo sync, and summarize_schedule', () => {
    const fx = createStoreFixture({
      todos: [
        {
          id: 'td-1',
          title: '写季度总结',
          dueDate: '2026-12-30',
          dateAdded: 1,
        },
      ],
      calendarEvents: [
        {
          id: 'ev-a',
          calendarId: 'cal-work',
          title: 'A 会议',
          startDate: '2026-12-30',
          endDate: '2026-12-30',
          allDay: false,
          startTime: '10:00',
          endTime: '11:00',
          createdAt: 1,
        },
        {
          id: 'ev-b',
          calendarId: 'cal-work',
          title: 'B 会议',
          startDate: '2026-12-30',
          endDate: '2026-12-30',
          allDay: false,
          startTime: '10:30',
          endTime: '11:30',
          createdAt: 2,
        },
      ],
    });

    const resched = parseToolCallToProposedAction(
      {
        id: 'rs1',
        type: 'function',
        function: {
          name: 'reschedule_calendar_events',
          arguments: JSON.stringify({
            updates: [
              { eventId: 'ev-a', startTime: '09:00', endTime: '10:00' },
              { eventId: 'ev-b', startTime: '14:00', endTime: '15:30' },
            ],
            reason: '消除上午冲突',
          }),
        },
      },
      fx.toSnapshot()
    );
    const reschedRes = executeProposedAction(resched!, fx.store);
    expect(reschedRes.ok).toBe(true);
    expect(fx.state.calendarEvents.find((e) => e.id === 'ev-b')?.startTime).toBe('14:00');
    revertProposedAction(reschedRes.undoData, fx.store);
    expect(fx.state.calendarEvents.find((e) => e.id === 'ev-b')?.startTime).toBe('10:30');

    const tb = parseToolCallToProposedAction(
      {
        id: 'tb1',
        type: 'function',
        function: {
          name: 'plan_time_blocks',
          arguments: JSON.stringify({
            items: [
              {
                sourceType: 'todo',
                sourceId: 'td-1',
                title: '专注写季度总结',
                date: '2026-12-31',
                startTime: '09:30',
                endTime: '11:30',
                calendarId: '工作',
                syncTodoDue: true,
              },
            ],
          }),
        },
      },
      fx.toSnapshot()
    );
    const tbRes = executeProposedAction(tb!, fx.store);
    expect(tbRes.ok).toBe(true);
    expect(fx.state.calendarEvents.some((e) => e.sourceTodoId === 'td-1')).toBe(true);
    expect(fx.state.todos[0].dueDate).toBe('2026-12-31');
    expect(fx.state.todos[0].dueTime).toBe('09:30');
    revertProposedAction(tbRes.undoData, fx.store);
    expect(fx.state.todos[0].dueDate).toBe('2026-12-30');
    expect(fx.state.todos[0].dueTime).toBeUndefined();

    const sumRaw = executeReadOnlyTool(
      {
        id: 'sm1',
        type: 'function',
        function: {
          name: 'summarize_schedule',
          arguments: JSON.stringify({ startDate: '2026-12-01', endDate: '2026-12-31' }),
        },
      },
      fx.toSnapshot(),
      new Date('2026-12-30T09:00:00')
    );
    const sum = JSON.parse(sumRaw);
    expect(sum.eventCount).toBe(2);
    expect(sum.conflictCount).toBe(1);
    expect(sum.totalDurationMinutes).toBe(120);
  });

  it('supports notifications, calendarGroups, widgets, attachments, ICS export and auto-approve guard', () => {
    const fx = createStoreFixture({
      calendarPrefs: {
        showHolidays: true,
        showReminders: true,
        calendarGroups: ['工作区'],
        notifications: [
          {
            id: 'n1',
            kind: 'invitation',
            status: 'pending',
            title: '设计评审邀请',
            dateKey: '2026-12-31',
            createdAt: 1,
          },
        ],
      },
      calendars: [
        { id: 'cal-w', name: '项目', color: 'blue', visible: true, groupName: '工作区', createdAt: 1 },
      ],
      calendarEvents: [
        {
          id: 'ev-att',
          calendarId: 'cal-w',
          title: '客户方案',
          startDate: '2026-12-30',
          endDate: '2026-12-30',
          allDay: true,
          attachments: [{ id: 'att-1', name: 'proposal.pdf', size: 2048, type: 'application/pdf' }],
          createdAt: 1,
        },
      ],
      screens: [
        {
          id: 'sc-1',
          name: '主屏',
          layout: [
            {
              id: 'w-cal',
              position: { x: 0, y: 0, w: 2, h: 2 },
              data: { type: 'calendar', viewType: 'month', weekStartsOn: 1 },
            },
          ],
        },
      ],
    });

    const notifQuery = JSON.parse(
      executeReadOnlyTool(
        { id: 'nq', type: 'function', function: { name: 'query_calendar_notifications', arguments: '{"status":"pending"}' } },
        fx.toSnapshot(),
        new Date('2026-12-30T09:00:00')
      )
    );
    expect(notifQuery.pendingCount).toBe(1);

    const notifResp = parseToolCallToProposedAction(
      { id: 'nr', type: 'function', function: { name: 'respond_calendar_notification', arguments: '{"action":"accepted"}' } },
      fx.toSnapshot()
    );
    const notifRes = executeProposedAction(notifResp!, fx.store);
    expect(notifRes.ok).toBe(true);
    expect(fx.state.calendarPrefs.notifications?.[0].status).toBe('accepted');
    revertProposedAction(notifRes.undoData, fx.store);
    expect(fx.state.calendarPrefs.notifications?.[0].status).toBe('pending');

    const grpRename = parseToolCallToProposedAction(
      { id: 'gr', type: 'function', function: { name: 'manage_calendar_groups', arguments: '{"operation":"rename","name":"工作区","newName":"研发"}' } },
      fx.toSnapshot()
    );
    expect(isSafeAutoApproveCalendarAction(grpRename!)).toBe(true);
    const grpRes = executeProposedAction(grpRename!, fx.store);
    expect(fx.state.calendarPrefs.calendarGroups).toEqual(['研发']);
    expect(fx.state.calendars[0].groupName).toBe('研发');
    revertProposedAction(grpRes.undoData, fx.store);
    expect(fx.state.calendarPrefs.calendarGroups).toEqual(['工作区']);
    expect(fx.state.calendars[0].groupName).toBe('工作区');

    const widUpd = parseToolCallToProposedAction(
      { id: 'wu', type: 'function', function: { name: 'update_calendar_widget', arguments: '{"viewType":"schedule","weekStartsOn":0}' } },
      fx.toSnapshot()
    );
    const widRes = executeProposedAction(widUpd!, fx.store);
    expect(widRes.ok).toBe(true);
    expect((fx.state.screens[0].layout[0].data as { viewType?: string }).viewType).toBe('schedule');
    revertProposedAction(widRes.undoData, fx.store);
    expect((fx.state.screens[0].layout[0].data as { viewType?: string }).viewType).toBe('month');

    const attDel = parseToolCallToProposedAction(
      { id: 'ad', type: 'function', function: { name: 'remove_calendar_event_attachment', arguments: '{"eventId":"ev-att","attachmentName":"proposal.pdf"}' } },
      fx.toSnapshot()
    );
    expect(isSafeAutoApproveCalendarAction(attDel!)).toBe(false);
    const attRes = executeProposedAction(attDel!, fx.store);
    expect(fx.state.calendarEvents[0].attachments).toBeUndefined();
    revertProposedAction(attRes.undoData, fx.store);
    expect(fx.state.calendarEvents[0].attachments).toHaveLength(1);

    const expAct = parseToolCallToProposedAction(
      { id: 'ex', type: 'function', function: { name: 'export_calendar_ics', arguments: '{"filename":"demo.ics"}' } },
      fx.toSnapshot()
    );
    expect(expAct?.kind).toBe('export_calendar_ics');
    expect(isSafeAutoApproveCalendarAction(expAct!)).toBe(false);

    const signals = buildProactiveContextSignals(
      fx.toSnapshot(),
      new Date('2026-12-30T09:00:00')
    );
    expect(signals.some((s) => s.text.includes('设计评审邀请'))).toBe(true);
  });
});
