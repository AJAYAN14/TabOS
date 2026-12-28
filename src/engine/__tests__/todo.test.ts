import { describe, expect, it } from 'vitest';
import type { TodoItem, TodoList } from '../../types';
import {
  addMonthsAnchored,
  advanceTodoDueDate,
  computeTodoCounts,
  createDefaultTodoLists,
  DEFAULT_TODO_LIST_ID,
  filterTodos,
  formatDueBadge,
  inferTodoColor,
  inferTodoIcon,
  resolveTodoFilter,
} from '../todo';
import { migrateAndNormalizePersistedState } from '../../store/slices/persistence';

describe('todo engine', () => {
  const lists: TodoList[] = [
    ...createDefaultTodoLists('zh-CN'),
    {
      id: 'work',
      name: '工作',
      color: '#ff9500',
      icon: 'briefcase',
      createdAt: 100,
    },
  ];

  const today = '2026-12-18';
  const sampleTodos: TodoItem[] = [
    { id: 't1', title: '无清单旧任务', dateAdded: 1 },
    {
      id: 't2',
      title: '今日任务',
      listId: 'work',
      dueDate: '2026-12-18',
      dueTime: '14:00',
      flagged: true,
      dateAdded: 2,
    },
    {
      id: 't3',
      title: '逾期任务',
      listId: 'work',
      dueDate: '2026-12-17',
      dateAdded: 3,
    },
    {
      id: 't4',
      title: '未来计划',
      listId: DEFAULT_TODO_LIST_ID,
      dueDate: '2026-12-20',
      dueTime: '09:30',
      dateAdded: 4,
    },
  ];

  it('resolves list filter, defaults to reminders list, and keeps explicit smart views', () => {
    expect(
      resolveTodoFilter({ type: 'todo', filterMode: 'list', listId: 'work' }, lists)
    ).toEqual({ mode: 'list', list: lists[1] });

    expect(
      resolveTodoFilter({ type: 'todo', filterMode: 'list', listId: 'deleted' }, lists)
    ).toEqual({ mode: 'list', list: lists[0] });

    expect(resolveTodoFilter({ type: 'todo' }, lists)).toEqual({
      mode: 'list',
      list: lists[0],
    });

    expect(
      resolveTodoFilter({ type: 'todo', filterMode: 'smart', smartView: 'all' }, lists)
    ).toEqual({ mode: 'smart', smartView: 'all' });
  });

  it('filters smart views and sorts today/scheduled items chronologically', () => {
    expect(
      filterTodos(sampleTodos, { mode: 'smart', smartView: 'today' }, lists, today).map(
        (t) => t.id
      )
    ).toEqual(['t3', 't2']);

    expect(
      filterTodos(sampleTodos, { mode: 'smart', smartView: 'scheduled' }, lists, today).map(
        (t) => t.id
      )
    ).toEqual(['t3', 't2', 't4']);

    expect(
      filterTodos(sampleTodos, { mode: 'smart', smartView: 'flagged' }, lists, today).map(
        (t) => t.id
      )
    ).toEqual(['t2']);

    expect(
      filterTodos(sampleTodos, { mode: 'list', list: lists[0] }, lists, today).map(
        (t) => t.id
      )
    ).toEqual(['t1', 't4']);
  });

  it('groups subtasks beneath parents and preserves orphan subtasks while widgets can exclude active subtasks', () => {
    const hierarchical: TodoItem[] = [
      { id: 'p1', title: '父任务一', listId: 'work', dateAdded: 1 },
      { id: 'p2', title: '父任务二', listId: 'work', dateAdded: 2 },
      { id: 'c1-1', title: '子任务 1-1', listId: 'work', parentId: 'p1', dateAdded: 3 },
      { id: 'c1-2', title: '子任务 1-2', listId: 'work', parentId: 'p1', dateAdded: 4 },
      { id: 'orphan', title: '孤儿子任务', listId: 'work', parentId: 'missing-parent', dateAdded: 5 },
    ];

    expect(
      filterTodos(hierarchical, { mode: 'list', list: lists[1] }, lists, today).map(
        (t) => t.id
      )
    ).toEqual(['p1', 'c1-1', 'c1-2', 'p2', 'orphan']);

    expect(
      filterTodos(
        hierarchical,
        { mode: 'list', list: lists[1] },
        lists,
        today,
        { excludeSubtasks: true }
      ).map((t) => t.id)
    ).toEqual(['p1', 'p2', 'orphan']);
  });

  it('advances monthly and yearly repeats while keeping month-end and leap-day anchors', () => {
    expect(addMonthsAnchored(2026, 1, 31, 1)).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
    expect(addMonthsAnchored(2028, 1, 31, 1)).toEqual({
      year: 2028,
      month: 2,
      day: 29,
    });

    const janNow = new Date(2026, 0, 31, 10, 0);
    const feb = advanceTodoDueDate('2026-01-31', 'monthly', undefined, janNow);
    expect(feb).toEqual({
      dueDate: '2026-02-28',
      repeatAnchorDay: 31,
    });

    const febNow = new Date(2026, 1, 28, 10, 0);
    const mar = advanceTodoDueDate(
      feb.dueDate,
      'monthly',
      feb.repeatAnchorDay,
      febNow
    );
    expect(mar).toEqual({
      dueDate: '2026-03-31',
      repeatAnchorDay: 31,
    });

    const leapNow = new Date(2028, 1, 29, 9, 0);
    const nextYear = advanceTodoDueDate('2028-02-29', 'yearly', undefined, leapNow);
    expect(nextYear).toEqual({
      dueDate: '2029-02-28',
      repeatAnchorDay: 29,
    });
  });

  it('skips weekends for weekday repeats and catches up overdue daily tasks past today', () => {
    const fridayNow = new Date(2026, 11, 18, 16, 0);
    expect(advanceTodoDueDate('2026-12-18', 'weekdays', undefined, fridayNow)).toEqual({
      dueDate: '2026-12-21',
      repeatAnchorDay: undefined,
    });

    const mondayNow = new Date(2026, 11, 21, 11, 0);
    expect(advanceTodoDueDate('2026-12-15', 'daily', undefined, mondayNow)).toEqual({
      dueDate: '2026-12-22',
      repeatAnchorDay: undefined,
    });
  });

  it('computes smart and per-list counts including legacy items without listId', () => {
    const counts = computeTodoCounts(sampleTodos, lists, today);
    expect(counts.smart).toEqual({
      today: 2,
      scheduled: 3,
      all: 4,
      flagged: 1,
    });
    expect(counts.byList[DEFAULT_TODO_LIST_ID]).toBe(2);
    expect(counts.byList.work).toBe(2);
  });

  it('formats localized due badges and detects overdue state', () => {
    const now = new Date(2026, 11, 18, 13, 0);
    expect(formatDueBadge('2026-12-18', '15:00', 'zh-CN', now)).toEqual({
      label: '今天 15:00',
      overdue: false,
    });
    expect(formatDueBadge('2026-12-17', undefined, 'zh-CN', now)).toEqual({
      label: '昨天',
      overdue: true,
    });
  });

  it('normalizes legacy persisted state with missing todoLists and global theme defaults', () => {
    const migrated = migrateAndNormalizePersistedState({
      version: 6,
      activeScreenId: 's1',
      screens: [
        {
          id: 's1',
          name: 'Main',
          layout: [
            {
              id: 'todo-1',
              position: { x: 0, y: 0, w: 2, h: 1 },
              data: { type: 'todo' },
            },
          ],
        },
      ],
      todos: [{ id: 'old-1', title: '旧任务', dateAdded: 100 }],
      todosHistory: [],
    });

    expect(migrated).not.toBeNull();
    expect(migrated!.todoLists.length).toBeGreaterThanOrEqual(1);
    expect(migrated!.todos).toHaveLength(1);
    expect(migrated!.settings.theme).toBe('auto');
    expect(migrated!.settings.widgetStyle).toBe('solid');
  });

  it('infers todo icon from keywords and returns undefined when unmatched', () => {
    expect(inferTodoIcon('买咖啡豆')).toBe('cart');
    expect(inferTodoIcon('准备项目评审会议')).toBe('briefcase');
    expect(inferTodoIcon('晚间阅读 30 分钟')).toBe('graduation');
    expect(inferTodoIcon('跑步锻炼')).toBe('heart');
    expect(inferTodoIcon('交水电费')).toBe('home');
    expect(inferTodoIcon('随便记一件事')).toBeUndefined();
    expect(inferTodoColor('cart')).toBe('#34c759');
    expect(inferTodoColor('briefcase')).toBe('#ff9500');
    expect(inferTodoColor(undefined)).toBeUndefined();
  });
});
