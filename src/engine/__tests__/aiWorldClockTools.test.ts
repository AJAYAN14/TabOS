import { describe, expect, it } from 'vitest';
import type { Screen, WidgetData, WorldClockSlot } from '../../types';
import {
  convertTimeBetweenZones,
  estimateSunriseSunset,
  isValidTimeZone,
  normalizeWorldClockCities,
  resolveWorldClockCityInput,
} from '../worldClock';
import {
  classifyUserQueryIntent,
  collectClockWidgets,
  executeProposedAction,
  executeReadOnlyTool,
  isDeleteProposedAction,
  parseToolCallToProposedAction,
  revertProposedAction,
  type AiActionStoreDeps,
  type AiWorkspaceSnapshot,
} from '../aiTools';

function createMockClockStore(initialCities: WorldClockSlot[], initialScreens: Screen[] = []) {
  let worldClockCities = initialCities.map((c) => ({ ...c }));
  let screens = structuredClone(initialScreens);

  const deps: AiActionStoreDeps = {
    todos: [],
    todosHistory: [],
    notes: [],
    habits: [],
    calendarEvents: [],
    screens,
    get worldClockCities() {
      return worldClockCities;
    },
    addCalendarEvent: () => '',
    removeCalendarEvent: () => {},
    restoreCalendarEvents: () => {},
    addTodo: () => '',
    updateTodo: () => {},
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
    addWorldClockCity: (slot) => {
      if (worldClockCities.some((c) => c.cityId === slot.cityId)) return false;
      worldClockCities = [...worldClockCities, { ...slot }];
      return true;
    },
    removeWorldClockCity: (cityId) => {
      worldClockCities = worldClockCities.filter((c) => c.cityId !== cityId);
    },
    removeWorldClockCities: (cityIds) => {
      const set = new Set(cityIds);
      worldClockCities = worldClockCities.filter((c) => !set.has(c.cityId));
    },
    setWorldClockCities: (cities) => {
      worldClockCities = cities.map((c) => ({ ...c }));
    },
    reorderWorldClockCities: (fromId, toId) => {
      const fromIdx = worldClockCities.findIndex((c) => c.cityId === fromId);
      const toIdx = worldClockCities.findIndex((c) => c.cityId === toId);
      if (fromIdx === -1 || toIdx === -1) return;
      const next = [...worldClockCities];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      worldClockCities = next;
    },
    updateScreenItem: (screenId, itemId, patch) => {
      screens = screens.map((sc) =>
        sc.id !== screenId
          ? sc
          : {
              ...sc,
              layout: sc.layout.map((it) =>
                it.id === itemId ? { ...it, data: { ...it.data, ...patch } as WidgetData } : it
              ),
            }
      );
      deps.screens = screens;
    },
    commitGridLayout: (screenId, layout) => {
      screens = screens.map((sc) => (sc.id === screenId ? { ...sc, layout } : sc));
      deps.screens = screens;
    },
  };

  return {
    deps,
    getCities: () => worldClockCities,
    getScreens: () => screens,
  };
}

function makeSnapshot(overrides?: Partial<AiWorkspaceSnapshot>): AiWorkspaceSnapshot {
  return {
    calendars: [],
    calendarEvents: [],
    todoLists: [],
    todos: [],
    notes: [],
    habits: [],
    worldClockCities: [
      { cityId: 'cupertino', cityLabel: '库比提诺', timeZone: 'America/Los_Angeles' },
      { cityId: 'tokyo', cityLabel: '东京', timeZone: 'Asia/Tokyo' },
    ],
    clockWidgets: [],
    timeFormat: 24,
    lang: 'zh-CN',
    ...overrides,
  };
}

describe('worldClock 纯引擎', () => {
  it('校验合法与非法 IANA 时区', () => {
    expect(isValidTimeZone('Asia/Tokyo')).toBe(true);
    expect(isValidTimeZone('America/Los_Angeles')).toBe(true);
    expect(isValidTimeZone('Invalid/Zone')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('按预设 ID / 中英文名 / 代码与自定义 IANA 时区解析城市', () => {
    expect(resolveWorldClockCityInput({ city: '东京' })?.slot.cityId).toBe('tokyo');
    expect(resolveWorldClockCityInput({ city: 'NYC' })?.slot.cityId).toBe('newyork');
    expect(resolveWorldClockCityInput({ city: '旧金山' })?.slot.cityId).toBe('cupertino');

    const custom = resolveWorldClockCityInput({
      city: '伊斯坦布尔',
      timeZone: 'Europe/Istanbul',
    });
    expect(custom?.isCustom).toBe(true);
    expect(custom?.slot.cityId).toBe('tz:europe/istanbul');
    expect(custom?.slot.cityLabel).toBe('伊斯坦布尔');
    expect(resolveWorldClockCityInput({ city: '不存在的城市', timeZone: 'Bad/TZ' })).toBeNull();
  });

  it('归一化世界时钟列表时去重并过滤非法时区', () => {
    const out = normalizeWorldClockCities([
      { cityId: 'tokyo', cityLabel: '东京', timeZone: 'Asia/Tokyo' },
      { cityId: 'tokyo', cityLabel: '东京重复', timeZone: 'Asia/Tokyo' },
      { cityId: 'bad', cityLabel: '坏数据', timeZone: 'Not/Real' },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].cityId).toBe('tokyo');
  });

  it('计算日出日落与跨时区换算准确（含跨日）', () => {
    const sampleDate = new Date('2026-06-21T12:00:00Z');
    const sun = estimateSunriseSunset(35.68, 139.69, sampleDate, 'Asia/Tokyo');
    expect(sun.sunrise).toMatch(/^\d{2}:\d{2}$/);
    expect(sun.sunset).toMatch(/^\d{2}:\d{2}$/);

    const converted = convertTimeBetweenZones({
      source: { cityId: 'beijing', label: '北京', timeZone: 'Asia/Shanghai' },
      dateStr: '2026-07-01',
      timeStr: '09:00',
      targets: [
        { cityId: 'tokyo', label: '东京', timeZone: 'Asia/Tokyo' },
        { cityId: 'cupertino', label: '库比提诺', timeZone: 'America/Los_Angeles' },
      ],
    });
    expect(converted.targets[0].time).toBe('10:00');
    expect(converted.targets[0].isWorkHours).toBe(true);
    expect(converted.targets[1].dayDiffFromSource).toBe(-1);
    expect(converted.targets[1].date).toBe('2026-06-30');
    expect(converted.targets[1].time).toBe('18:00');
  });
});

describe('AI 世界时钟与时钟小组件工具', () => {
  const fixedNow = new Date('2026-07-01T08:00:00Z');

  it('意图识别准确命中世界时钟与时差问题', () => {
    expect(classifyUserQueryIntent('东京现在几点？')).toBe('workspace');
    expect(classifyUserQueryIntent('帮我把伦敦加到世界时钟')).toBe('workspace');
    expect(classifyUserQueryIntent('Convert 9am Tokyo time to London')).toBe('workspace');
  });

  it('query_world_clocks 返回列表、小组件、预设检索与即时查询', () => {
    const screens: Screen[] = [
      {
        id: 's1',
        name: '屏 1',
        layout: [
          {
            id: 'w1',
            position: { x: 0, y: 0, w: 2, h: 2 },
            data: { type: 'clock', viewType: 'city-1', cityLabel: '东京', timeZone: 'Asia/Tokyo' },
          },
        ],
      },
    ];
    const snapshot = makeSnapshot({ clockWidgets: collectClockWidgets(screens) });
    const raw = executeReadOnlyTool(
      {
        id: 'c1',
        type: 'function',
        function: {
          name: 'query_world_clocks',
          arguments: JSON.stringify({ keyword: '伦', city: '迪拜' }),
        },
      },
      snapshot,
      fixedNow
    );
    const parsed = JSON.parse(raw);
    expect(parsed.ok).toBe(true);
    expect(parsed.count).toBe(2);
    expect(parsed.clockWidgets).toHaveLength(1);
    expect(parsed.lookup.cityId).toBe('dubai');
    expect(parsed.lookup.sunrise).toMatch(/^\d{2}:\d{2}$/);
    expect(parsed.presetMatches.some((c: { cityId: string }) => c.cityId === 'london')).toBe(true);
  });

  it('convert_world_time 默认换算至当前世界时钟列表全部城市', () => {
    const snapshot = makeSnapshot();
    const raw = executeReadOnlyTool(
      {
        id: 'c2',
        type: 'function',
        function: {
          name: 'convert_world_time',
          arguments: JSON.stringify({ source: '伦敦', date: '2026-07-01', time: '09:00' }),
        },
      },
      snapshot,
      fixedNow
    );
    const parsed = JSON.parse(raw);
    expect(parsed.ok).toBe(true);
    expect(parsed.targets).toHaveLength(2);
    expect(parsed.targets.find((t: { cityId: string }) => t.cityId === 'tokyo').time).toBe('17:00');
    expect(parsed.targets.find((t: { cityId: string }) => t.cityId === 'cupertino').time).toBe('01:00');
  });

  it('新增、单删、撤销恢复原索引全链路正确', () => {
    const snapshot = makeSnapshot();
    const { deps, getCities } = createMockClockStore(snapshot.worldClockCities!);

    const dupAdd = parseToolCallToProposedAction(
      {
        id: 'a0',
        type: 'function',
        function: { name: 'add_world_clock_city', arguments: JSON.stringify({ city: '东京' }) },
      },
      snapshot,
      fixedNow
    );
    expect(dupAdd?.kind === 'add_world_clock_city' && dupAdd.payload.alreadySaved).toBe(true);

    const addAction = parseToolCallToProposedAction(
      {
        id: 'a1',
        type: 'function',
        function: { name: 'add_world_clock_city', arguments: JSON.stringify({ city: '伦敦' }) },
      },
      snapshot,
      fixedNow
    )!;
    const addRes = executeProposedAction(addAction, deps);
    expect(addRes.ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['cupertino', 'tokyo', 'london']);

    const delAction = parseToolCallToProposedAction(
      {
        id: 'a2',
        type: 'function',
        function: { name: 'remove_world_clock_city', arguments: JSON.stringify({ city: '库比提诺' }) },
      },
      makeSnapshot({ worldClockCities: getCities() }),
      fixedNow
    )!;
    expect(isDeleteProposedAction(delAction)).toBe(true);
    const delRes = executeProposedAction(delAction, deps);
    expect(delRes.ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['tokyo', 'london']);

    const undoDel = revertProposedAction(delRes.undoData, deps);
    expect(undoDel.ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['cupertino', 'tokyo', 'london']);
  });

  it('批量删除（含勾选过滤）与重排/置顶/恢复默认均可撤销', () => {
    const initial: WorldClockSlot[] = [
      { cityId: 'cupertino', cityLabel: '库比提诺', timeZone: 'America/Los_Angeles' },
      { cityId: 'tokyo', cityLabel: '东京', timeZone: 'Asia/Tokyo' },
      { cityId: 'london', cityLabel: '伦敦', timeZone: 'Europe/London' },
    ];
    const { deps, getCities } = createMockClockStore(initial);

    const batchDel = parseToolCallToProposedAction(
      {
        id: 'b1',
        type: 'function',
        function: { name: 'batch_remove_world_clock_cities', arguments: JSON.stringify({ clearAll: true }) },
      },
      makeSnapshot({ worldClockCities: initial }),
      fixedNow
    )!;
    expect(batchDel.kind).toBe('batch_remove_world_clock_cities');
    if (batchDel.kind === 'batch_remove_world_clock_cities') {
      batchDel.payload.items[1].selected = false;
    }
    const delRes = executeProposedAction(batchDel, deps);
    expect(delRes.ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['tokyo']);
    expect(revertProposedAction(delRes.undoData, deps).ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['cupertino', 'tokyo', 'london']);

    const reorder = parseToolCallToProposedAction(
      {
        id: 'r1',
        type: 'function',
        function: { name: 'reorder_world_clock_cities', arguments: JSON.stringify({ pinToFirst: '伦敦' }) },
      },
      makeSnapshot({ worldClockCities: getCities() }),
      fixedNow
    )!;
    const ordRes = executeProposedAction(reorder, deps);
    expect(ordRes.ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['london', 'cupertino', 'tokyo']);
    expect(revertProposedAction(ordRes.undoData, deps).ok).toBe(true);
    expect(getCities().map((c) => c.cityId)).toEqual(['cupertino', 'tokyo', 'london']);
  });

  it('update_clock_widget 支持普通与堆叠时钟小组件修改与撤销', () => {
    const screens: Screen[] = [
      {
        id: 's1',
        name: '屏 1',
        layout: [
          {
            id: 'stk1',
            position: { x: 0, y: 0, w: 4, h: 2 },
            data: {
              type: 'stack',
              activeIndex: 0,
              items: [
                {
                  type: 'clock',
                  viewType: 'world-clock',
                  cities: [
                    { cityId: 'cupertino', cityLabel: '库比提诺', timeZone: 'America/Los_Angeles' },
                    { cityId: 'tokyo', cityLabel: '东京', timeZone: 'Asia/Tokyo' },
                    { cityId: 'sydney', cityLabel: '悉尼', timeZone: 'Australia/Sydney' },
                    { cityId: 'paris', cityLabel: '巴黎', timeZone: 'Europe/Paris' },
                  ],
                },
              ],
            },
          },
        ],
      },
    ];
    const { deps, getScreens } = createMockClockStore([], screens);
    const widgets = collectClockWidgets(screens);
    const updAction = parseToolCallToProposedAction(
      {
        id: 'u1',
        type: 'function',
        function: {
          name: 'update_clock_widget',
          arguments: JSON.stringify({ refId: widgets[0].refId, slotIndex: 1, city: '伦敦' }),
        },
      },
      makeSnapshot({ clockWidgets: widgets }),
      fixedNow
    )!;
    const res = executeProposedAction(updAction, deps);
    expect(res.ok).toBe(true);
    const stackData = getScreens()[0].layout[0].data;
    if (stackData.type === 'stack' && stackData.items[0].type === 'clock') {
      expect(stackData.items[0].cities?.[1].cityId).toBe('london');
    } else {
      throw new Error('Expected stack clock widget');
    }
    expect(revertProposedAction(res.undoData, deps).ok).toBe(true);
    const revertedData = getScreens()[0].layout[0].data;
    if (revertedData.type === 'stack' && revertedData.items[0].type === 'clock') {
      expect(revertedData.items[0].cities?.[1].cityId).toBe('tokyo');
    }
  });
});
