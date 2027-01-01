import { describe, expect, it } from 'vitest';
import { useAppStore } from '../useAppStore';
import { migrateAndNormalizePersistedState } from '../slices/persistence';
import { buildSmartRotateStoreFingerprint } from '../../hooks/useSmartRotate';
import {
  clearSmartRotateData,
  getSmartRotateRuntime,
  recordStackAutoSwitch,
  setStackManualPin,
} from '../../platform/smartRotateStorage';
import type { ScreenItem, WidgetStackData } from '../../types';

describe('widget stack store actions', () => {
  it('merges same-size functional widgets into a stack and unstacks cleanly', () => {
    const screenId = 'test-screen';
    const itemA: ScreenItem = {
      id: 'w-a',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: { type: 'weather', locationMode: 'auto' },
    };
    const itemB: ScreenItem = {
      id: 'w-b',
      position: { x: 2, y: 0, w: 2, h: 1 },
      data: { type: 'clock', viewType: 'digital-1' },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [{ id: screenId, name: 'Test', layout: [itemA, itemB] }],
    });

    useAppStore.getState().mergeWidgetsIntoStack(screenId, 'w-b', 'w-a');
    let layout = useAppStore.getState().screens[0].layout;
    expect(layout).toHaveLength(1);
    expect(layout[0].data.type).toBe('stack');
    if (layout[0].data.type === 'stack') {
      expect(layout[0].data.items).toHaveLength(2);
      expect(layout[0].data.activeIndex).toBe(1);
    }

    useAppStore.getState().setStackActiveIndex(screenId, 'w-a', 2);
    layout = useAppStore.getState().screens[0].layout;
    if (layout[0].data.type === 'stack') {
      expect(layout[0].data.activeIndex).toBe(0);
    }

    useAppStore.getState().unstackWidget(screenId, 'w-a');
    layout = useAppStore.getState().screens[0].layout;
    expect(layout).toHaveLength(2);
    expect(layout.some((it) => it.data.type === 'weather')).toBe(true);
    expect(layout.some((it) => it.data.type === 'clock')).toBe(true);
  });

  it('does not merge mismatched sizes or bookmark/folder items', () => {
    const screenId = 'test-screen-2';
    const small: ScreenItem = {
      id: 'w-1',
      position: { x: 0, y: 0, w: 1, h: 1 },
      data: { type: 'clock', viewType: 'analog' },
    };
    const wide: ScreenItem = {
      id: 'w-2',
      position: { x: 2, y: 0, w: 2, h: 1 },
      data: { type: 'weather', locationMode: 'auto' },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [{ id: screenId, name: 'Test', layout: [small, wide] }],
    });

    useAppStore.getState().mergeWidgetsIntoStack(screenId, 'w-1', 'w-2');
    expect(useAppStore.getState().screens[0].layout).toHaveLength(2);
  });

  it('refuses merging when combined cards would exceed 8 items without dropping cards', () => {
    const screenId = 'test-screen-limit';
    const fullStack: ScreenItem = {
      id: 'stk-8',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: {
        type: 'stack',
        activeIndex: 0,
        items: Array.from({ length: 8 }, () => ({
          type: 'clock' as const,
          viewType: 'digital-1' as const,
        })),
      },
    };
    const extra: ScreenItem = {
      id: 'w-extra',
      position: { x: 2, y: 0, w: 2, h: 1 },
      data: { type: 'weather', locationMode: 'auto' },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [{ id: screenId, name: 'Limit Test', layout: [fullStack, extra] }],
    });

    useAppStore.getState().mergeWidgetsIntoStack(screenId, 'w-extra', 'stk-8');
    const layout = useAppStore.getState().screens[0].layout;
    expect(layout).toHaveLength(2);
    const stk = layout.find((it) => it.id === 'stk-8');
    expect(stk?.data.type === 'stack' && stk.data.items).toHaveLength(8);
  });

  it('releases a single card from a stack and unwraps when only one card remains', () => {
    const screenId = 'test-release';
    const stack3: ScreenItem = {
      id: 'stk-3',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: {
        type: 'stack',
        activeIndex: 2,
        items: [
          { type: 'weather', locationMode: 'auto' },
          { type: 'clock', viewType: 'digital-1' },
          { type: 'calendar', weekStartsOn: 1 },
        ],
      },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [{ id: screenId, name: 'Release Test', layout: [stack3] }],
    });

    useAppStore.getState().releaseStackChildToScreen(screenId, 'stk-3', 0);
    let layout = useAppStore.getState().screens[0].layout;
    expect(layout).toHaveLength(2);
    const remainingStack = layout.find((it) => it.id === 'stk-3');
    expect(remainingStack?.data.type).toBe('stack');
    if (remainingStack?.data.type === 'stack') {
      expect(remainingStack.data.items).toHaveLength(2);
      expect(remainingStack.data.activeIndex).toBe(1);
    }
    expect(layout.some((it) => it.data.type === 'weather')).toBe(true);

    useAppStore.getState().releaseStackChildToScreen(screenId, 'stk-3', 0);
    layout = useAppStore.getState().screens[0].layout;
    expect(layout).toHaveLength(3);
    const unwrapped = layout.find((it) => it.id === 'stk-3');
    expect(unwrapped?.data.type).toBe('calendar');
  });

  it('preserves stack items during persistence normalization', () => {
    const normalized = migrateAndNormalizePersistedState({
      version: 6,
      activeScreenId: 'sc1',
      screens: [
        {
          id: 'sc1',
          name: 'Screen 1',
          layout: [
            {
              id: 'stk-1',
              position: { x: 0, y: 0, w: 2, h: 1 },
              data: {
                type: 'stack',
                activeIndex: 0,
                items: [
                  { type: 'todo', filterMode: 'smart', smartView: 'today' },
                  { type: 'rss', feedUrl: 'https://www.v2ex.com/api/topics/hot.json' },
                ],
              },
            },
          ],
        },
      ],
      dock: [],
    });

    expect(normalized).not.toBeNull();
    const stk = normalized?.screens[0].layout[0].data;
    expect(stk?.type).toBe('stack');
    if (stk?.type === 'stack') {
      expect(stk.items[0].type).toBe('todo');
      if (stk.items[0].type === 'todo') {
        expect(stk.items[0].smartView).toBe('today');
      }
    }
  });

  it('preserves explicit autoRotate flag during merge and child release', () => {
    const screenId = 'test-autorotate-keep';
    const stackItem: ScreenItem = {
      id: 'stk-ar',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: {
        type: 'stack',
        activeIndex: 0,
        autoRotate: false,
        items: [
          { type: 'weather', locationMode: 'auto' },
          { type: 'calendar', weekStartsOn: 1 },
        ],
      },
    };
    const extra: ScreenItem = {
      id: 'w-extra-ar',
      position: { x: 2, y: 0, w: 2, h: 1 },
      data: { type: 'clock', viewType: 'digital-1' },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [{ id: screenId, name: 'Keep AR', layout: [stackItem, extra] }],
    });

    useAppStore.getState().mergeWidgetsIntoStack(screenId, 'w-extra-ar', 'stk-ar');
    let stk = useAppStore.getState().screens[0].layout.find((i) => i.id === 'stk-ar');
    expect(stk?.data.type === 'stack' && stk.data.autoRotate).toBe(false);

    useAppStore.getState().releaseStackChildToScreen(screenId, 'stk-ar', 0);
    stk = useAppStore.getState().screens[0].layout.find((i) => i.id === 'stk-ar');
    expect(stk?.data.type === 'stack' && stk.data.autoRotate).toBe(false);
  });

  it('defaults newly merged single widgets into a stack with autoRotate enabled', () => {
    const screenId = 'test-autorotate-default';
    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [
        {
          id: screenId,
          name: 'Default AR',
          layout: [
            {
              id: 'w-1',
              position: { x: 0, y: 0, w: 1, h: 1 },
              data: { type: 'clock', viewType: 'analog' },
            },
            {
              id: 'w-2',
              position: { x: 1, y: 0, w: 1, h: 1 },
              data: { type: 'calendar', weekStartsOn: 1 },
            },
          ],
        },
      ],
    });

    useAppStore.getState().mergeWidgetsIntoStack(screenId, 'w-2', 'w-1');
    const stk = useAppStore.getState().screens[0].layout.find((i) => i.id === 'w-1');
    expect(stk?.data.type === 'stack' && stk.data.autoRotate).toBe(true);
  });

  it('inherits existing custom weather config on add and syncs across all weather widgets', () => {
    const screenId = 'test-weather-sync';
    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [
        {
          id: screenId,
          name: 'Weather Sync',
          layout: [
            {
              id: 'w-1x1',
              position: { x: 0, y: 0, w: 1, h: 1 },
              data: {
                type: 'weather',
                locationMode: 'custom',
                customLocationId: '101010100',
                customLocationName: '北京',
              },
            },
            {
              id: 'w-stack',
              position: { x: 1, y: 0, w: 1, h: 1 },
              data: {
                type: 'stack',
                activeIndex: 0,
                items: [
                  { type: 'weather', locationMode: 'auto' },
                  { type: 'clock', viewType: 'analog' },
                ],
              },
            },
          ],
        },
      ],
    });

    const added = useAppStore
      .getState()
      .addItemToActiveScreen({ type: 'weather', locationMode: 'auto' }, 4, 2);
    expect(added).toBe(true);

    let layout = useAppStore.getState().screens[0].layout;
    const newItem = layout.find((it) => it.position.w === 4 && it.position.h === 2);
    expect(newItem?.data.type).toBe('weather');
    if (newItem?.data.type === 'weather') {
      expect(newItem.data.locationMode).toBe('custom');
      expect(newItem.data.customLocationName).toBe('北京');
    }

    useAppStore.getState().syncWeatherWidgets({
      locationMode: 'custom',
      customLocationId: '101020100',
      customLocationName: '上海',
    });

    layout = useAppStore.getState().screens[0].layout;
    const item1x1 = layout.find((it) => it.id === 'w-1x1');
    const itemStack = layout.find((it) => it.id === 'w-stack');
    const item2x1 = layout.find((it) => it.position.w === 4);

    expect(item1x1?.data.type === 'weather' && item1x1.data.customLocationName).toBe('上海');
    expect(item2x1?.data.type === 'weather' && item2x1.data.customLocationName).toBe('上海');
    if (itemStack?.data.type === 'stack') {
      const subWeather = itemStack.data.items[0];
      expect(subWeather.type === 'weather' && subWeather.customLocationName).toBe('上海');
    }
  });

  it('inherits and syncs search, calendar weekStartsOn, and audio settings across widgets', () => {
    const screenId = 'test-shared-widgets';
    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [
        {
          id: screenId,
          name: 'Shared Widgets',
          layout: [
            {
              id: 'search-1',
              position: { x: 0, y: 0, w: 2, h: 1 },
              data: { type: 'search', searchEngine: 'google', searchCategory: 'images' },
            },
            {
              id: 'cal-1',
              position: { x: 2, y: 0, w: 1, h: 1 },
              data: { type: 'calendar', weekStartsOn: 0 },
            },
            {
              id: 'stk-shared',
              position: { x: 3, y: 0, w: 1, h: 1 },
              data: {
                type: 'stack',
                activeIndex: 0,
                items: [
                  { type: 'calendar', weekStartsOn: 1 },
                  { type: 'search', searchEngine: 'google', searchCategory: 'images' },
                ],
              },
            },
          ],
        },
      ],
    });

    useAppStore
      .getState()
      .addItemToActiveScreen({ type: 'search', searchEngine: 'bing', searchCategory: 'web' }, 2, 1);
    useAppStore
      .getState()
      .addItemToActiveScreen({ type: 'calendar', weekStartsOn: 1 }, 1, 1);

    let layout = useAppStore.getState().screens[0].layout;
    const search2 = layout.find((it) => it.data.type === 'search' && it.id !== 'search-1');
    const cal2 = layout.find((it) => it.data.type === 'calendar' && it.id !== 'cal-1');

    expect(search2?.data.type === 'search' && search2.data.searchEngine).toBe('google');
    expect(search2?.data.type === 'search' && search2.data.searchCategory).toBe('images');
    expect(cal2?.data.type === 'calendar' && cal2.data.weekStartsOn).toBe(0);

    useAppStore.getState().syncWidgetsByType('search', { searchEngine: 'baidu' });
    useAppStore.getState().syncWidgetsByType('calendar', { weekStartsOn: 1 });

    layout = useAppStore.getState().screens[0].layout;
    const s1 = layout.find((it) => it.id === 'search-1');
    const s2 = layout.find((it) => it.data.type === 'search' && it.id !== 'search-1');
    const c1 = layout.find((it) => it.id === 'cal-1');
    const c2 = layout.find((it) => it.data.type === 'calendar' && it.id !== 'cal-1');
    const stk = layout.find((it) => it.id === 'stk-shared');

    expect(s1?.data.type === 'search' && s1.data.searchEngine).toBe('baidu');
    expect(s2?.data.type === 'search' && s2.data.searchEngine).toBe('baidu');
    expect(c1?.data.type === 'calendar' && c1.data.weekStartsOn).toBe(1);
    expect(c2?.data.type === 'calendar' && c2.data.weekStartsOn).toBe(1);
    if (stk?.data.type === 'stack') {
      expect(stk.data.items[0].type === 'calendar' && stk.data.items[0].weekStartsOn).toBe(1);
      expect(stk.data.items[1].type === 'search' && stk.data.items[1].searchEngine).toBe('baidu');
    }
  });

  it('cleans up smartRotate runtime entries when a stack is unstacked, removed, or unwrapped to 1 card', async () => {
    await clearSmartRotateData();
    const now = new Date('2026-05-06T14:00:00');
    const screenId = 'test-runtime-cleanup';

    useAppStore.setState({
      hydrated: false,
      activeScreenId: screenId,
      screens: [
        {
          id: screenId,
          name: 'Cleanup',
          layout: [
            {
              id: 'stk-unstack',
              position: { x: 0, y: 0, w: 2, h: 1 },
              data: {
                type: 'stack',
                activeIndex: 0,
                items: [
                  { type: 'clock', viewType: 'digital-1' },
                  { type: 'weather', locationMode: 'auto' },
                ],
              },
            },
            {
              id: 'stk-unwrap',
              position: { x: 2, y: 0, w: 2, h: 1 },
              data: {
                type: 'stack',
                activeIndex: 0,
                items: [
                  { type: 'clock', viewType: 'digital-1' },
                  { type: 'calendar', weekStartsOn: 1 },
                ],
              },
            },
            {
              id: 'stk-remove',
              position: { x: 4, y: 0, w: 2, h: 1 },
              data: {
                type: 'stack',
                activeIndex: 0,
                items: [
                  { type: 'clock', viewType: 'digital-1' },
                  { type: 'todo', filterMode: 'smart', smartView: 'today' },
                ],
              },
            },
          ],
        },
      ],
    });

    for (const id of ['stk-unstack', 'stk-unwrap', 'stk-remove']) {
      setStackManualPin(id, now);
      recordStackAutoSwitch(id, now.getTime());
    }

    useAppStore.getState().unstackWidget(screenId, 'stk-unstack');
    expect(getSmartRotateRuntime(now).lastAutoSwitchAt['stk-unstack']).toBeUndefined();
    expect(getSmartRotateRuntime(now).pins['stk-unstack']).toBeUndefined();

    useAppStore.getState().releaseStackChildToScreen(screenId, 'stk-unwrap', 0);
    expect(getSmartRotateRuntime(now).lastAutoSwitchAt['stk-unwrap']).toBeUndefined();
    expect(getSmartRotateRuntime(now).pins['stk-unwrap']).toBeUndefined();

    useAppStore.getState().removeScreenItem(screenId, 'stk-remove');
    expect(getSmartRotateRuntime(now).lastAutoSwitchAt['stk-remove']).toBeUndefined();
    expect(getSmartRotateRuntime(now).pins['stk-remove']).toBeUndefined();
  });

  it('detects countdown multi-dates/repeat and habit schedule changes in smartRotate fingerprint', () => {
    const baseStack: WidgetStackData = {
      type: 'stack',
      activeIndex: 0,
      autoRotate: true,
      items: [
        {
          type: 'countdown',
          mode: 'date',
          title: '里程碑',
          accentColor: '#007aff',
          targetDate: '2026-12-31',
          dates: [{ id: 'd1', title: '节点A', targetDate: '2026-06-01', repeat: 'none' }],
        },
        { type: 'habits', name: 'slider' },
      ],
    };

    const state = useAppStore.getState();
    const fp1 = buildSmartRotateStoreFingerprint(state, baseStack);

    const updatedDatesStack: WidgetStackData = {
      ...baseStack,
      items: [
        {
          ...(baseStack.items[0] as Extract<WidgetStackData['items'][number], { type: 'countdown' }>),
          dates: [{ id: 'd1', title: '节点A', targetDate: '2026-05-06', repeat: 'yearly' }],
        },
        baseStack.items[1],
      ],
    };
    const fp2 = buildSmartRotateStoreFingerprint(state, updatedDatesStack);
    expect(fp2).not.toBe(fp1);

    useAppStore.setState({
      habits: [
        {
          id: 'hb-fp',
          title: '阅读',
          description: '',
          icon: './static/images/habit-icons/1.png',
          color: '#34c759',
          timeframe: 'week',
          dayPeriod: 1,
          weekDays: [0, 2, 4],
          monthDays: [],
          reminders: [],
          completedDates: ['2026-05-01'],
          createdAt: 100,
        },
      ],
    });
    const fpHabit1 = buildSmartRotateStoreFingerprint(useAppStore.getState(), baseStack);

    useAppStore.setState({
      habits: [
        {
          ...useAppStore.getState().habits[0],
          weekDays: [0, 2, 4, 5],
        },
      ],
    });
    const fpHabit2 = buildSmartRotateStoreFingerprint(useAppStore.getState(), baseStack);
    expect(fpHabit2).not.toBe(fpHabit1);
  });

  it('merges same-size widgets across screens and cleans up the emptied source screen', () => {
    const targetItem: ScreenItem = {
      id: 'w-target',
      position: { x: 1, y: 1, w: 2, h: 1 },
      data: { type: 'weather', locationMode: 'auto' },
    };
    const draggedItem: ScreenItem = {
      id: 'w-drag',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: { type: 'search', searchEngine: 'baidu', searchCategory: 'web' },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: 'sc-1',
      screens: [
        { id: 'sc-1', name: 'Screen 1', layout: [targetItem] },
        { id: 'sc-2', name: 'Screen 2', layout: [draggedItem] },
      ],
    });

    const ok = useAppStore
      .getState()
      .mergeWidgetsIntoStackAcrossScreens('sc-2', 'w-drag', 'sc-1', 'w-target');
    expect(ok).toBe(true);

    const state = useAppStore.getState();
    expect(state.screens).toHaveLength(1);
    expect(state.activeScreenId).toBe('sc-1');
    const merged = state.screens[0].layout[0];
    expect(merged.data.type).toBe('stack');
    if (merged.data.type === 'stack') {
      expect(merged.data.items).toHaveLength(2);
      expect(merged.data.items[0].type).toBe('weather');
      expect(merged.data.items[1].type).toBe('search');
      expect(merged.data.activeIndex).toBe(1);
    }
  });

  it('rejects cross-screen stacking when sizes differ or combined cards exceed 8', () => {
    const fullStack: ScreenItem = {
      id: 'stk-8-cross',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: {
        type: 'stack',
        activeIndex: 0,
        items: Array.from({ length: 8 }, () => ({
          type: 'clock' as const,
          viewType: 'digital-1' as const,
        })),
      },
    };
    const small: ScreenItem = {
      id: 'w-small',
      position: { x: 0, y: 0, w: 1, h: 1 },
      data: { type: 'clock', viewType: 'analog' },
    };
    const wide: ScreenItem = {
      id: 'w-wide',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: { type: 'weather', locationMode: 'auto' },
    };

    useAppStore.setState({
      hydrated: false,
      activeScreenId: 'sc-1',
      screens: [
        { id: 'sc-1', name: 'Screen 1', layout: [fullStack] },
        { id: 'sc-2', name: 'Screen 2', layout: [small, wide] },
      ],
    });

    expect(
      useAppStore
        .getState()
        .mergeWidgetsIntoStackAcrossScreens('sc-2', 'w-small', 'sc-1', 'stk-8-cross')
    ).toBe(false);
    expect(
      useAppStore
        .getState()
        .mergeWidgetsIntoStackAcrossScreens('sc-2', 'w-wide', 'sc-1', 'stk-8-cross')
    ).toBe(false);
    expect(useAppStore.getState().screens).toHaveLength(2);
    expect(useAppStore.getState().screens[1].layout).toHaveLength(2);
  });

  it('removes pinned countdown widgets and unwraps stacks when deleting a global countdown item', () => {
    useAppStore.setState({
      hydrated: false,
      activeScreenId: 'sc-cd',
      countdownItems: [
        { id: 'cd-1', title: '春节', targetDate: '2027-02-06', accentColor: '#ff3b30', repeat: 'yearly' },
        { id: 'cd-2', title: '生日', targetDate: '2027-05-20', accentColor: '#007aff', repeat: 'yearly' },
      ],
      screens: [
        {
          id: 'sc-cd',
          name: 'Countdown Screen',
          layout: [
            {
              id: 'item-pinned-top',
              position: { x: 0, y: 0, w: 2, h: 2 },
              data: {
                type: 'countdown',
                mode: 'date',
                title: '春节',
                accentColor: '#ff3b30',
                pinnedDateId: 'cd-1',
              },
            },
            {
              id: 'item-all',
              position: { x: 2, y: 0, w: 2, h: 2 },
              data: {
                type: 'countdown',
                mode: 'date',
                title: '全部',
                accentColor: '#007aff',
              },
            },
            {
              id: 'item-stack',
              position: { x: 4, y: 0, w: 2, h: 2 },
              data: {
                type: 'stack',
                activeIndex: 1,
                items: [
                  {
                    type: 'countdown',
                    mode: 'date',
                    title: '春节',
                    accentColor: '#ff3b30',
                    pinnedDateId: 'cd-1',
                  },
                  {
                    type: 'countdown',
                    mode: 'date',
                    title: '生日',
                    accentColor: '#007aff',
                    pinnedDateId: 'cd-2',
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    const removed = useAppStore.getState().removeCountdownItem('cd-1');
    expect(removed?.id).toBe('cd-1');
    expect(useAppStore.getState().countdownItems).toHaveLength(1);
    const layout = useAppStore.getState().screens[0].layout;
    expect(layout.find((it) => it.id === 'item-pinned-top')).toBeUndefined();
    expect(layout.find((it) => it.id === 'item-all')).toBeDefined();
    const unwrapped = layout.find((it) => it.id === 'item-stack');
    expect(unwrapped?.data.type).toBe('countdown');
    if (unwrapped?.data.type === 'countdown') {
      expect(unwrapped.data.pinnedDateId).toBe('cd-2');
    }
  });
});
