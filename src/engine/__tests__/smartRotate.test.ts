import { describe, expect, it } from 'vitest';
import {
  computeManualPinUntilMs,
  createEmptyRuntimeState,
  createEmptySignalStore,
  evaluateSmartStack,
  getBucketKey,
  getTimeBucket,
  isStackAutoRotateEnabled,
  MANUAL_COOLDOWN_MS,
  MIN_DWELL_MS,
  recordWidgetInteractionSignal,
  resolveEffectiveCountdownDate,
  type SmartRotateContext,
} from '../smartRotate';
import type { WidgetStackData } from '../../types';
import { createDefaultCalendars } from '../calendar';
import { createDefaultTodoLists, getLocalDateKey } from '../todo';

function makeBaseContext(now: Date): SmartRotateContext {
  return {
    now,
    todos: [],
    todoLists: createDefaultTodoLists('zh-CN'),
    habits: [],
    notes: [],
    calendars: createDefaultCalendars('zh-CN'),
    calendarEvents: [],
    downloads: null,
    screenTime: null,
    signals: createEmptySignalStore(),
  };
}

describe('smartRotate engine', () => {
  it('treats missing autoRotate as enabled and explicit false as disabled', () => {
    expect(isStackAutoRotateEnabled(undefined)).toBe(true);
    expect(isStackAutoRotateEnabled({ autoRotate: undefined })).toBe(true);
    expect(isStackAutoRotateEnabled({ autoRotate: true })).toBe(true);
    expect(isStackAutoRotateEnabled({ autoRotate: false })).toBe(false);
  });

  it('classifies time buckets and caps manual pin at next bucket boundary', () => {
    expect(getTimeBucket(new Date('2026-05-06T07:30:00'))).toBe('morning');
    expect(getTimeBucket(new Date('2026-05-06T14:00:00'))).toBe('day');
    expect(getTimeBucket(new Date('2026-05-06T20:00:00'))).toBe('evening');
    expect(getTimeBucket(new Date('2026-05-06T23:30:00'))).toBe('night');
    expect(getTimeBucket(new Date('2026-05-07T02:10:00'))).toBe('night');

    const at930 = new Date('2026-05-06T09:30:00');
    const pinAt930 = computeManualPinUntilMs(at930);
    expect(pinAt930).toBe(new Date('2026-05-06T10:00:00').getTime());

    const at1100 = new Date('2026-05-06T11:00:00');
    expect(computeManualPinUntilMs(at1100)).toBe(at1100.getTime() + MANUAL_COOLDOWN_MS);
  });

  it('does not rotate when disabled or when stack has only one card', () => {
    const now = new Date('2026-05-06T08:00:00');
    const ctx = makeBaseContext(now);
    const runtime = createEmptyRuntimeState();

    const disabledStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: false,
      items: [
        { type: 'clock', viewType: 'digital-ticks' },
        { type: 'weather', locationMode: 'auto' },
      ],
    };
    expect(evaluateSmartStack('s1', disabledStack, ctx, runtime).shouldSwitch).toBe(false);

    const singleStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [{ type: 'clock', viewType: 'digital-ticks' }],
    };
    expect(evaluateSmartStack('s2', singleStack, ctx, runtime).shouldSwitch).toBe(false);
  });

  it('switches to morning weather over clock and explains slot reason', () => {
    const now = new Date('2026-05-06T07:30:00');
    const ctx = makeBaseContext(now);
    const stack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'rss', feedUrl: 'https://example.com/feed.xml' },
        { type: 'weather', locationMode: 'auto' },
      ],
    };
    const decision = evaluateSmartStack('s-morning', stack, ctx, createEmptyRuntimeState());
    expect(decision.shouldSwitch).toBe(true);
    expect(decision.recommendedIndex).toBe(1);
    expect(decision.topReason?.reasonCode).toBe('slot_morning');
  });

  it('preempts running countdown instance precisely among duplicate countdown cards', () => {
    const now = new Date('2026-05-06T14:00:00');
    const ctx = makeBaseContext(now);
    const stack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        {
          type: 'countdown',
          mode: 'date',
          title: '年终总结',
          accentColor: '#007aff',
          targetDate: '2026-12-31',
        },
        {
          type: 'countdown',
          mode: 'timer',
          title: '专注番茄钟',
          accentColor: '#34c759',
          durationSec: 1500,
          remainingSec: 1200,
          endTime: now.getTime() + 1200_000,
          status: 'running',
        },
      ],
    };
    const runtime = {
      pins: {
        's-cd': {
          pinnedUntil: now.getTime() + 3600_000,
          bucketKey: getBucketKey(now),
        },
      },
      lastAutoSwitchAt: { 's-cd': now.getTime() - 10_000 },
    };

    const decision = evaluateSmartStack('s-cd', stack, ctx, runtime);
    expect(decision.isPinned).toBe(true);
    expect(decision.isUrgent).toBe(true);
    expect(decision.recommendedIndex).toBe(1);
    expect(decision.shouldSwitch).toBe(true);
    expect(decision.topReason?.reasonCode).toBe('timer_running');

    // 用户刚从运行中的番茄钟手动切走时，同源紧急事件静音不再抢回
    const mutedRuntime = {
      pins: {
        's-cd': {
          pinnedUntil: now.getTime() + 3600_000,
          bucketKey: getBucketKey(now),
          mutedUrgentKey: 'countdown:1:timer_running',
        },
      },
      lastAutoSwitchAt: {},
    };
    expect(evaluateSmartStack('s-cd', stack, ctx, mutedRuntime).shouldSwitch).toBe(false);

    // 若番茄钟状态跃迁为已结束（timer_done），新的紧急事件立即突破静音抢占
    const doneStack: WidgetStackData = {
      ...stack,
      items: [
        stack.items[0],
        {
          ...(stack.items[1] as Extract<WidgetStackData['items'][number], { type: 'countdown' }>),
          status: 'done',
          remainingSec: 0,
        },
      ],
    };
    const doneDecision = evaluateSmartStack('s-cd', doneStack, ctx, mutedRuntime);
    expect(doneDecision.shouldSwitch).toBe(true);
    expect(doneDecision.topReason?.reasonCode).toBe('timer_done');
  });

  it('triggers countdown_today/tomorrow when any item in dates matches', () => {
    const now = new Date('2026-05-06T10:00:00');
    const ctx = makeBaseContext(now);
    const stack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'calculator' },
        {
          type: 'countdown',
          mode: 'date',
          title: '年终总结',
          accentColor: '#007aff',
          targetDate: '2026-12-31',
          dates: [
            { id: 'd1', title: '年终总结', targetDate: '2026-12-31' },
            { id: 'd2', title: '发版日', targetDate: '2026-05-07' },
          ],
        },
      ],
    };

    const emptyRuntime = { pins: {}, lastAutoSwitchAt: {} };
    const tomorrowDecision = evaluateSmartStack('s-multi-cd', stack, ctx, emptyRuntime);
    expect(tomorrowDecision.recommendedIndex).toBe(1);
    expect(tomorrowDecision.topReason?.reasonCode).toBe('countdown_tomorrow');

    const todayStack: WidgetStackData = {
      ...stack,
      items: [
        stack.items[0],
        {
          ...(stack.items[1] as Extract<WidgetStackData['items'][number], { type: 'countdown' }>),
          dates: [
            { id: 'd1', title: '年终总结', targetDate: '2026-12-31' },
            { id: 'd2', title: '今天截止', targetDate: '2026-05-06' },
          ],
        },
      ],
    };
    const todayDecision = evaluateSmartStack('s-multi-cd', todayStack, ctx, emptyRuntime);
    expect(todayDecision.recommendedIndex).toBe(1);
    expect(todayDecision.topReason?.reasonCode).toBe('countdown_today');
    expect(todayDecision.shouldSwitch).toBe(true);
  });

  it('resolves yearly repeating countdown dates including leap day anchored to Feb 28 in non-leap years', () => {
    expect(
      resolveEffectiveCountdownDate('2020-05-06', 'yearly', new Date('2026-05-06T09:00:00'))
    ).toBe('2026-05-06');
    expect(
      resolveEffectiveCountdownDate('2020-05-05', 'yearly', new Date('2026-05-06T09:00:00'))
    ).toBe('2027-05-05');
    expect(
      resolveEffectiveCountdownDate('2028-02-29', 'yearly', new Date('2026-12-26T09:00:00'))
    ).toBe('2027-02-28');
    expect(
      resolveEffectiveCountdownDate('2028-02-29', 'yearly', new Date('2028-01-10T09:00:00'))
    ).toBe('2028-02-29');
    expect(
      resolveEffectiveCountdownDate('2028-02-29', 'none', new Date('2026-12-26T09:00:00'))
    ).toBe('2028-02-29');
  });

  it('prioritizes upcoming calendar event, overdue todo, habit reminder, active download, and rain', () => {
    const now = new Date('2026-05-06T15:00:00');
    const todayKey = getLocalDateKey(now);

    const calCtx = makeBaseContext(now);
    calCtx.calendarEvents = [
      {
        id: 'ev-1',
        calendarId: 'cal-personal',
        title: '需求评审',
        startDate: todayKey,
        endDate: todayKey,
        allDay: false,
        startTime: '15:20',
        endTime: '16:00',
        createdAt: now.getTime(),
      },
    ];
    const calStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'clock', viewType: 'analog' },
        { type: 'calendar', weekStartsOn: 1 },
      ],
    };
    const calRes = evaluateSmartStack('s-cal', calStack, calCtx, createEmptyRuntimeState());
    expect(calRes.recommendedIndex).toBe(1);
    expect(calRes.isUrgent).toBe(true);
    expect(calRes.topReason?.reasonCode).toBe('calendar_soon');
    expect(calRes.topReason?.reasonCount).toBe(20);

    const todoCtx = makeBaseContext(now);
    todoCtx.todos = [
      {
        id: 'td-1',
        title: '提交周报',
        dueDate: todayKey,
        dueTime: '14:30',
        priority: 'high',
        dateAdded: now.getTime() - 10_000,
      },
    ];
    const todoStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'clock', viewType: 'analog' },
        { type: 'todo', filterMode: 'smart', smartView: 'today' },
      ],
    };
    const todoRes = evaluateSmartStack('s-todo', todoStack, todoCtx, createEmptyRuntimeState());
    expect(todoRes.recommendedIndex).toBe(1);
    expect(todoRes.topReason?.reasonCode).toBe('todo_overdue');

    const habitCtx = makeBaseContext(now);
    habitCtx.habits = [
      {
        id: 'hb-1',
        title: '喝水',
        description: '',
        icon: './static/images/habit-icons/1.png',
        color: '#34c759',
        timeframe: 'day',
        dayPeriod: 1,
        weekDays: [],
        monthDays: [],
        reminders: [{ id: 'r1', hours: 15, minutes: 10 }],
        completedDates: [],
        createdAt: now.getTime() - 86_400_000,
      },
    ];
    const habitStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'clock', viewType: 'analog' },
        { type: 'habits', name: 'slider' },
      ],
    };
    const habitRes = evaluateSmartStack('s-hb', habitStack, habitCtx, createEmptyRuntimeState());
    expect(habitRes.recommendedIndex).toBe(1);
    expect(habitRes.isUrgent).toBe(true);
    expect(habitRes.topReason?.reasonCode).toBe('habit_reminder');

    const dlCtx = makeBaseContext(now);
    dlCtx.downloads = { activeCount: 2, recentCompletedCount: 0 };
    const dlStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'clock', viewType: 'analog' },
        { type: 'downloads' },
      ],
    };
    const dlRes = evaluateSmartStack('s-dl', dlStack, dlCtx, createEmptyRuntimeState());
    expect(dlRes.recommendedIndex).toBe(1);
    expect(dlRes.isUrgent).toBe(true);
    expect(dlRes.topReason?.reasonCode).toBe('downloads_active');

    const rainCtx = makeBaseContext(now);
    const rainStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'clock', viewType: 'analog' },
        {
          type: 'weather',
          locationMode: 'auto',
          cached: {
            location: '北京',
            temp: '20',
            tempMax: '23',
            tempMin: '15',
            text: '小雨',
            icon: '305',
            feelsLike: '19',
            humidity: '80',
            updatedAt: now.getTime(),
          },
        },
      ],
    };
    const rainRes = evaluateSmartStack('s-rain', rainStack, rainCtx, createEmptyRuntimeState());
    expect(rainRes.recommendedIndex).toBe(1);
    expect(rainRes.topReason?.reasonCode).toBe('weather_rain');
  });

  it('respects manual pin cooldown and dwell time for non-urgent switches', () => {
    const now = new Date('2026-05-06T07:30:00');
    const ctx = makeBaseContext(now);
    const stack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'rss', feedUrl: 'https://example.com/feed.xml' },
        { type: 'weather', locationMode: 'auto' },
      ],
    };

    const pinnedRuntime = {
      pins: {
        's-pin': {
          pinnedUntil: now.getTime() + 60_000,
          bucketKey: getBucketKey(now),
        },
      },
      lastAutoSwitchAt: {},
    };
    const pinnedRes = evaluateSmartStack('s-pin', stack, ctx, pinnedRuntime);
    expect(pinnedRes.isPinned).toBe(true);
    expect(pinnedRes.recommendedIndex).toBe(1);
    expect(pinnedRes.shouldSwitch).toBe(false);

    const dwellRuntime = {
      pins: {},
      lastAutoSwitchAt: {
        's-dwell': now.getTime() - MIN_DWELL_MS + 1000,
      },
    };
    const dwellRes = evaluateSmartStack('s-dwell', stack, ctx, dwellRuntime);
    expect(dwellRes.shouldSwitch).toBe(false);

    const nextBucketRuntime = {
      pins: {
        's-pin': {
          pinnedUntil: now.getTime() + 60_000,
          bucketKey: 'night:wd',
        },
      },
      lastAutoSwitchAt: {},
    };
    const expiredBucketRes = evaluateSmartStack('s-pin', stack, ctx, nextBucketRuntime);
    expect(expiredBucketRes.isPinned).toBe(false);
    expect(expiredBucketRes.shouldSwitch).toBe(true);
  });

  it('learns routine interaction bonuses with decay and applies hysteresis', () => {
    const now = new Date('2026-05-06T14:00:00');
    let signals = createEmptySignalStore();
    for (let i = 0; i < 6; i += 1) {
      signals = recordWidgetInteractionSignal(signals, 'rss', now);
    }

    const ctx = makeBaseContext(now);
    ctx.signals = signals;

    const stack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'search', searchEngine: 'bing', searchCategory: 'web' },
        { type: 'rss', feedUrl: 'https://example.com/feed.xml' },
      ],
    };

    const res = evaluateSmartStack('s-learn', stack, ctx, createEmptyRuntimeState());
    expect(res.recommendedIndex).toBe(1);
    expect(res.topReason?.reasonCode).toBe('routine');
    expect(res.shouldSwitch).toBe(true);

    // 仅微弱领先（小于迟滞阈值 15）时不应切换
    const closeStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        { type: 'calendar', weekStartsOn: 1 },
        { type: 'todo', filterMode: 'smart', smartView: 'today' },
      ],
    };
    const closeRes = evaluateSmartStack('s-close', closeStack, makeBaseContext(now), createEmptyRuntimeState());
    expect(closeRes.shouldSwitch).toBe(false);
  });
});
