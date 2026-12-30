import { describe, expect, it } from 'vitest';
import type { Screen, TodoItem } from '../../types';
import { getWidgetSupportedSizes } from '../../components/widgets/widgetTheme';
import { buildSmartRecommendedStack } from '../smartStackRecommender';

function createScreen(id: string, layout: Screen['layout'] = []): Screen {
  return { id, name: id, layout };
}

function createTodo(id: string, completed = false): TodoItem {
  return {
    id,
    title: `Todo ${id}`,
    flagged: false,
    listId: 'inbox',
    dateAdded: Date.now(),
    ...(completed ? { dateCompleted: Date.now() } : {}),
  };
}

describe('buildSmartRecommendedStack', () => {
  it('只推荐支持目标尺寸的 3 张不重复组件并默认开启自动轮换', () => {
    const stack = buildSmartRecommendedStack(1, 1, {
      screens: [createScreen('s1')],
      activeScreenId: 's1',
      todos: [],
      habits: [],
      notes: [],
      now: new Date(2026, 11, 30, 9, 0),
    });

    expect(stack.type).toBe('stack');
    expect(stack.autoRotate).toBe(true);
    expect(stack.activeIndex).toBe(0);
    expect(stack.items).toHaveLength(3);
    expect(new Set(stack.items.map((it) => it.type)).size).toBe(3);

    for (const item of stack.items) {
      const sizes = getWidgetSupportedSizes(item.type);
      expect(sizes.some((s) => s.w === 1 && s.h === 1)).toBe(true);
    }
  });

  it('会避开当前屏幕已经独立放置的组件，优先补缺', () => {
    const stack = buildSmartRecommendedStack(2, 1, {
      screens: [
        createScreen('s1', [
          { id: 'w1', position: { x: 0, y: 0, w: 2, h: 1 }, data: { type: 'weather', locationMode: 'auto' } },
          { id: 'c1', position: { x: 2, y: 0, w: 2, h: 1 }, data: { type: 'calendar', weekStartsOn: 1 } },
        ]),
      ],
      activeScreenId: 's1',
      todos: [createTodo('t1'), createTodo('t2')],
      habits: [],
      notes: [],
      now: new Date(2026, 11, 30, 10, 0),
    });

    const types = stack.items.map((it) => it.type);
    expect(types).toContain('todo');
    expect(types).not.toContain('weather');
    expect(types).not.toContain('calendar');
  });

  it('在存在多个未完成待办且为白天时段时优先将 todo 排在首位', () => {
    const stack = buildSmartRecommendedStack(2, 1, {
      screens: [createScreen('s1')],
      activeScreenId: 's1',
      todos: [createTodo('1'), createTodo('2'), createTodo('3'), createTodo('4')],
      habits: [],
      notes: [],
      now: new Date(2026, 11, 30, 14, 0),
    });

    expect(stack.items[0]?.type).toBe('todo');
  });

  it('在夜间时段无活跃业务数据时优先包含时钟或天气等夜间实用组件', () => {
    const stack = buildSmartRecommendedStack(2, 1, {
      screens: [createScreen('s1')],
      activeScreenId: 's1',
      todos: [],
      habits: [],
      notes: [],
      now: new Date(2026, 11, 30, 23, 0),
    });

    const types = stack.items.map((it) => it.type);
    expect(types.some((t) => t === 'clock' || t === 'weather')).toBe(true);
  });
});
