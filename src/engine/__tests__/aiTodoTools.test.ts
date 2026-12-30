import { describe, expect, it } from 'vitest';
import {
  buildAssistantContextSnapshot,
  collectTodoWidgets,
  executeProposedAction,
  executeReadOnlyTool,
  isDeleteProposedAction,
  isSafeAutoApproveTodoAction,
  parseToolCallToProposedAction,
  revertProposedAction,
  type AiActionStoreDeps,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import { consumePendingTodoUiCommand } from '../todoCommands';
import type { Screen, TodoItem, TodoList } from '../../types';

function createTodoStoreFixture(init?: {
  todos?: TodoItem[];
  todosHistory?: TodoItem[];
  todoLists?: TodoList[];
  screens?: Screen[];
}) {
  let seq = 1;
  const state: {
    todos: TodoItem[];
    todosHistory: TodoItem[];
    todoLists: TodoList[];
    screens: Screen[];
  } = {
    todos: init?.todos ? init.todos.map((t) => ({ ...t })) : [],
    todosHistory: init?.todosHistory ? init.todosHistory.map((t) => ({ ...t })) : [],
    todoLists: init?.todoLists ?? [
      { id: 'reminders-default', name: '提醒事项', color: '#007aff', icon: 'list', createdAt: 1 },
      { id: 'work', name: '工作', color: '#ff9500', icon: 'briefcase', createdAt: 2 },
    ],
    screens: init?.screens ? structuredClone(init.screens) : [],
  };

  const store: AiActionStoreDeps = {
    get todos() {
      return state.todos;
    },
    get todosHistory() {
      return state.todosHistory;
    },
    get todoLists() {
      return state.todoLists;
    },
    get screens() {
      return state.screens;
    },
    notes: [],
    habits: [],
    calendarEvents: [],
    addCalendarEvent: () => '',
    removeCalendarEvent: () => {},
    restoreCalendarEvents: () => {},
    addTodo: (title, text, opts) => {
      const id = `todo-new-${seq++}`;
      state.todos = [
        {
          id,
          title,
          text,
          listId: opts?.listId ?? state.todoLists[0]?.id,
          parentId: opts?.parentId,
          icon: opts?.icon,
          color: opts?.color,
          dueDate: opts?.dueDate,
          dueTime: opts?.dueTime,
          priority: opts?.priority ?? 'none',
          flagged: Boolean(opts?.flagged),
          repeat: opts?.repeat ?? 'none',
          dateAdded: Date.now() + seq,
        },
        ...state.todos,
      ];
      return id;
    },
    updateTodo: (id, patch) => {
      state.todos = state.todos.map((t) => (t.id === id ? { ...t, ...patch } : t));
    },
    completeTodo: (id) => {
      const found = state.todos.find((t) => t.id === id);
      if (!found) return;
      state.todos = state.todos.filter((t) => t.id !== id && t.parentId !== id);
      state.todosHistory = [{ ...found, dateCompleted: Date.now() }, ...state.todosHistory];
    },
    uncompleteTodo: (id) => {
      const found = state.todosHistory.find((t) => t.id === id);
      if (!found) return;
      const { dateCompleted: _dc, ...rest } = found;
      state.todosHistory = state.todosHistory.filter((t) => t.id !== id);
      state.todos = [rest, ...state.todos];
    },
    removeTodo: (id) => {
      state.todos = state.todos.filter((t) => t.id !== id && t.parentId !== id);
    },
    removeTodoHistory: (id) => {
      state.todosHistory = state.todosHistory.filter((t) => t.id !== id);
    },
    restoreTodos: (items) => {
      const existing = new Set(state.todos.map((t) => t.id));
      state.todos = [...items.filter((it) => !existing.has(it.id)), ...state.todos];
    },
    restoreTodoHistoryItem: (item) => {
      if (!state.todosHistory.some((h) => h.id === item.id)) {
        state.todosHistory = [item, ...state.todosHistory];
      }
    },
    reorderTodos: (fromId, toId) => {
      if (fromId === toId) return;
      const fromIdx = state.todos.findIndex((t) => t.id === fromId);
      const toIdx = state.todos.findIndex((t) => t.id === toId);
      if (fromIdx === -1 || toIdx === -1) return;
      const next = [...state.todos];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      state.todos = next;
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
    addNote: () => '',
    removeNote: () => {},
    restoreNotes: () => {},
    addHabit: () => '',
    removeHabit: () => {},
    restoreHabits: () => {},
    toggleHabitCheckIn: () => {},
  };

  const toSnapshot = (): AiWorkspaceSnapshot => ({
    calendars: [],
    calendarEvents: [],
    todoLists: state.todoLists,
    todos: state.todos,
    todosHistory: state.todosHistory,
    todoWidgets: collectTodoWidgets(state.screens),
    notes: [],
    habits: [],
    lang: 'zh-CN',
  });

  return { state, store, toSnapshot };
}

function makeCall(name: string, args: Record<string, unknown>) {
  return {
    id: `call_${name}`,
    type: 'function' as const,
    function: { name, arguments: JSON.stringify(args) },
  };
}

describe('aiTodoTools', () => {
  const fixedNow = new Date('2026-12-30T10:00:00');

  it('supports query_todos pagination, sorting, and list name matching', () => {
    const todos: TodoItem[] = Array.from({ length: 55 }, (_, i) => ({
      id: `t-${i}`,
      title: `任务 ${String(i).padStart(2, '0')}`,
      listId: i % 2 === 0 ? 'work' : 'reminders-default',
      dueDate: i < 5 ? `2026-12-${String(25 + i).padStart(2, '0')}` : undefined,
      priority: i === 2 ? 'high' : i === 4 ? 'medium' : 'none',
      dateAdded: 1000 + i,
    }));
    const { toSnapshot } = createTodoStoreFixture({ todos });
    const snap = toSnapshot();

    const page1 = JSON.parse(
      executeReadOnlyTool(makeCall('query_todos', { limit: 20, offset: 0 }), snap, fixedNow)
    );
    expect(page1.totalMatched).toBe(55);
    expect(page1.count).toBe(20);
    expect(page1.hasMore).toBe(true);

    const page3 = JSON.parse(
      executeReadOnlyTool(makeCall('query_todos', { limit: 20, offset: 40 }), snap, fixedNow)
    );
    expect(page3.count).toBe(15);
    expect(page3.hasMore).toBe(false);

    const byListAndPrio = JSON.parse(
      executeReadOnlyTool(
        makeCall('query_todos', { listId: '工作', sortBy: 'priority', limit: 5 }),
        snap,
        fixedNow
      )
    );
    expect(byListAndPrio.todos[0].id).toBe('t-2');
    expect(byListAndPrio.todos[1].id).toBe('t-4');
  });

  it('computes full aggregation via summarize_todos without 40-item truncation', () => {
    const todos: TodoItem[] = Array.from({ length: 50 }, (_, i) => ({
      id: `s-${i}`,
      title: `事项 ${i}`,
      listId: i < 30 ? 'work' : 'reminders-default',
      dueDate: i < 3 ? '2026-12-28' : i < 8 ? '2026-12-30' : i < 12 ? '2027-01-02' : undefined,
      priority: i < 4 ? 'high' : 'low',
      flagged: i % 10 === 0,
      repeat: i === 0 ? 'daily' : 'none',
      parentId: i === 1 ? 's-0' : undefined,
      dateAdded: i,
    }));
    const todosHistory: TodoItem[] = [
      { id: 'h-1', title: '已完成1', listId: 'work', dateAdded: 1, dateCompleted: fixedNow.getTime() - 86_400_000 },
      { id: 'h-2', title: '已完成2', listId: 'work', dateAdded: 1, dateCompleted: fixedNow.getTime() - 14 * 86_400_000 },
    ];
    const { toSnapshot } = createTodoStoreFixture({ todos, todosHistory });
    const summary = JSON.parse(
      executeReadOnlyTool(makeCall('summarize_todos', {}), toSnapshot(), fixedNow)
    );
    expect(summary.totalActive).toBe(50);
    expect(summary.totalCompleted).toBe(2);
    expect(summary.completedLast7Days).toBe(1);
    expect(summary.overdueCount).toBe(3);
    expect(summary.dueTodayCount).toBe(5);
    expect(summary.unscheduledCount).toBe(38);
    expect(summary.flaggedCount).toBe(5);
    expect(summary.repeatCount).toBe(1);
    expect(summary.subtaskCount).toBe(1);
    expect(summary.byPriority.high).toBe(4);
    expect(summary.upcoming7Days['2026-12-30']).toBe(5);
    expect(summary.upcoming7Days['2027-01-02']).toBe(4);
  });

  it('shows accurate 20-item snapshot caption and todo widgets in contextBuilder', () => {
    const todos: TodoItem[] = Array.from({ length: 25 }, (_, i) => ({
      id: `c-${i}`,
      title: `待办-${i}`,
      dateAdded: i,
    }));
    const screens: Screen[] = [
      {
        id: 'scr-1',
        name: '主屏',
        layout: [
          {
            id: 'wid-1',
            position: { x: 0, y: 0, w: 2, h: 2 },
            data: { type: 'todo', filterMode: 'list', listId: 'work' },
          },
        ],
      },
    ];
    const { toSnapshot } = createTodoStoreFixture({ todos, screens });
    const text = buildAssistantContextSnapshot(toSnapshot(), fixedNow, {
      userQuery: '帮我看看我的待办事项',
    });
    expect(text).toContain('共 25 项，快照最多显示前 20 条');
    expect(text).toContain('桌面提醒事项小组件：共 1 个');
    expect(text).toContain('清单:工作');
  });

  it('supports batch_update_todos dateShiftDays and fills today when only dueTime is given', () => {
    const { state, store, toSnapshot } = createTodoStoreFixture({
      todos: [
        { id: 't1', title: '逾期报告', dueDate: '2026-12-28', dateAdded: 1 },
        { id: 't2', title: '无日期任务', dateAdded: 2 },
      ],
    });
    const shiftAction = parseToolCallToProposedAction(
      makeCall('batch_update_todos', { todoIds: ['t1'], dateShiftDays: 2, reason: '顺延两天' }),
      toSnapshot(),
      fixedNow
    );
    expect(shiftAction?.kind).toBe('batch_update_todos');
    const shiftRes = executeProposedAction(shiftAction!, store);
    expect(shiftRes.ok).toBe(true);
    expect(state.todos.find((t) => t.id === 't1')?.dueDate).toBe('2026-12-30');
    revertProposedAction(shiftRes.undoData, store);
    expect(state.todos.find((t) => t.id === 't1')?.dueDate).toBe('2026-12-28');

    const timeOnlyAction = parseToolCallToProposedAction(
      makeCall('batch_update_todos', { todoIds: ['t2'], dueTime: '18:30' }),
      toSnapshot(),
      fixedNow
    );
    const timeRes = executeProposedAction(timeOnlyAction!, store);
    expect(timeRes.ok).toBe(true);
    expect(state.todos.find((t) => t.id === 't2')?.dueTime).toBe('18:30');
    expect(state.todos.find((t) => t.id === 't2')?.dueDate).toBeTruthy();
  });

  it('supports batch_delete_todos including subtasks with full undo', () => {
    const { state, store, toSnapshot } = createTodoStoreFixture({
      todos: [
        { id: 'p1', title: '主任务1', dateAdded: 1 },
        { id: 'c1', title: '子任务1', parentId: 'p1', dateAdded: 2 },
        { id: 'p2', title: '主任务2', dateAdded: 3 },
      ],
    });
    const act = parseToolCallToProposedAction(
      makeCall('batch_delete_todos', { todoIds: ['p1', 'p2'] }),
      toSnapshot(),
      fixedNow
    );
    expect(act).not.toBeNull();
    expect(isDeleteProposedAction(act!)).toBe(true);
    expect(isSafeAutoApproveTodoAction(act!)).toBe(false);

    const exec = executeProposedAction(act!, store);
    expect(exec.ok).toBe(true);
    expect(state.todos).toHaveLength(0);

    revertProposedAction(exec.undoData, store);
    expect(state.todos.map((t) => t.id).sort()).toEqual(['c1', 'p1', 'p2']);
  });

  it('supports reschedule_todos with per-item schedules and full undo', () => {
    const { state, store, toSnapshot } = createTodoStoreFixture({
      todos: [
        { id: 'a', title: '任务A', dueDate: '2026-12-27', priority: 'low', dateAdded: 1 },
        { id: 'b', title: '任务B', dueDate: '2026-12-28', listId: 'reminders-default', dateAdded: 2 },
      ],
    });
    const act = parseToolCallToProposedAction(
      makeCall('reschedule_todos', {
        updates: [
          { todoId: 'a', dueDate: '2026-12-31', priority: 'high' },
          { todoId: 'b', dueDate: '2027-01-02', dueTime: '14:00', listId: 'work', flagged: true },
        ],
        reason: '分摊逾期任务',
      }),
      toSnapshot(),
      fixedNow
    );
    expect(act?.kind).toBe('reschedule_todos');
    expect(isSafeAutoApproveTodoAction(act!)).toBe(true);

    const exec = executeProposedAction(act!, store);
    expect(exec.ok).toBe(true);
    expect(state.todos.find((t) => t.id === 'a')?.dueDate).toBe('2026-12-31');
    expect(state.todos.find((t) => t.id === 'a')?.priority).toBe('high');
    expect(state.todos.find((t) => t.id === 'b')?.listId).toBe('work');
    expect(state.todos.find((t) => t.id === 'b')?.dueTime).toBe('14:00');
    expect(state.todos.find((t) => t.id === 'b')?.flagged).toBe(true);

    revertProposedAction(exec.undoData, store);
    expect(state.todos.find((t) => t.id === 'a')?.dueDate).toBe('2026-12-27');
    expect(state.todos.find((t) => t.id === 'a')?.priority).toBe('low');
    expect(state.todos.find((t) => t.id === 'b')?.listId).toBe('reminders-default');
    expect(state.todos.find((t) => t.id === 'b')?.dueTime).toBeUndefined();
  });

  it('supports duplicate_todo with subtasks and undo', () => {
    const { state, store, toSnapshot } = createTodoStoreFixture({
      todos: [
        { id: 'src', title: '周报模板', listId: 'work', dateAdded: 1 },
        { id: 'sub1', title: '整理数据', parentId: 'src', listId: 'work', dateAdded: 2 },
      ],
    });
    const act = parseToolCallToProposedAction(
      makeCall('duplicate_todo', { todoId: 'src', title: '下周周报', dueDate: '2027-01-04' }),
      toSnapshot(),
      fixedNow
    );
    expect(act?.kind).toBe('duplicate_todo');
    const exec = executeProposedAction(act!, store);
    expect(exec.ok).toBe(true);
    const clonedParent = state.todos.find((t) => t.title === '下周周报');
    expect(clonedParent).toBeDefined();
    expect(state.todos.some((t) => t.parentId === clonedParent?.id && t.title === '整理数据')).toBe(true);

    revertProposedAction(exec.undoData, store);
    expect(state.todos.map((t) => t.id).sort()).toEqual(['src', 'sub1']);
  });

  it('supports reorder_todos with exact order restoration via revertProposedAction', () => {
    const { state, store, toSnapshot } = createTodoStoreFixture({
      todos: [
        { id: 'r1', title: '第一项', dateAdded: 1 },
        { id: 'r2', title: '第二项', dateAdded: 2 },
        { id: 'r3', title: '第三项', dateAdded: 3 },
      ],
    });
    const act = parseToolCallToProposedAction(
      makeCall('reorder_todos', { fromId: 'r3', toId: 'r1', reason: '置顶第三项' }),
      toSnapshot(),
      fixedNow
    );
    expect(act?.kind).toBe('reorder_todos');
    const exec = executeProposedAction(act!, store);
    expect(exec.ok).toBe(true);
    expect(state.todos.map((t) => t.id)).toEqual(['r3', 'r1', 'r2']);

    revertProposedAction(exec.undoData, store, () => store);
    expect(state.todos.map((t) => t.id)).toEqual(['r1', 'r2', 'r3']);
  });

  it('supports focus_todo command dispatch and update_todo_widget with undo', () => {
    const screens: Screen[] = [
      {
        id: 'scr-1',
        name: '主屏',
        layout: [
          {
            id: 'w-todo',
            position: { x: 0, y: 0, w: 2, h: 2 },
            data: { type: 'todo', filterMode: 'smart', smartView: 'today' },
          },
          {
            id: 'w-stack',
            position: { x: 2, y: 0, w: 2, h: 2 },
            data: {
              type: 'stack',
              activeIndex: 0,
              items: [{ type: 'todo', filterMode: 'smart', smartView: 'all' }],
            },
          },
        ],
      },
    ];
    const { state, store, toSnapshot } = createTodoStoreFixture({
      screens,
      todos: [{ id: 'f1', title: '重点任务', listId: 'work', dateAdded: 1 }],
    });

    const focusAct = parseToolCallToProposedAction(
      makeCall('focus_todo', { listId: '工作', todoId: 'f1', searchQuery: '重点' }),
      toSnapshot(),
      fixedNow
    );
    expect(focusAct?.kind).toBe('focus_todo');
    expect(isSafeAutoApproveTodoAction(focusAct!)).toBe(true);
    consumePendingTodoUiCommand();

    const widAct = parseToolCallToProposedAction(
      makeCall('update_todo_widget', { refId: 'scr-1:w-stack:0', filterMode: 'list', listId: '工作' }),
      toSnapshot(),
      fixedNow
    );
    expect(widAct?.kind).toBe('update_todo_widget');
    const exec = executeProposedAction(widAct!, store);
    expect(exec.ok).toBe(true);
    const stackItem = state.screens[0].layout[1];
    expect(stackItem.data.type === 'stack' && stackItem.data.items[0].type === 'todo' ? stackItem.data.items[0].listId : '').toBe('work');

    revertProposedAction(exec.undoData, store);
    const revertedStack = state.screens[0].layout[1];
    expect(revertedStack.data.type === 'stack' && revertedStack.data.items[0].type === 'todo' ? revertedStack.data.items[0].smartView : '').toBe('all');
  });

  it('keeps destructive todo actions strictly excluded from auto-approve', () => {
    const { toSnapshot } = createTodoStoreFixture({
      todos: [{ id: 'd1', title: '删除测试', dateAdded: 1 }],
      todosHistory: [{ id: 'h1', title: '历史1', dateAdded: 1, dateCompleted: 2 }],
    });
    const snap = toSnapshot();
    const deleteAct = parseToolCallToProposedAction(
      makeCall('delete_todo', { todoId: 'd1', title: '删除测试' }),
      snap,
      fixedNow
    );
    const clearHistAct = parseToolCallToProposedAction(
      makeCall('clear_todo_history', {}),
      snap,
      fixedNow
    );
    const delListAct = parseToolCallToProposedAction(
      makeCall('delete_todo_list', { listId: 'work' }),
      snap,
      fixedNow
    );
    expect(isSafeAutoApproveTodoAction(deleteAct!)).toBe(false);
    expect(isSafeAutoApproveTodoAction(clearHistAct!)).toBe(false);
    expect(isSafeAutoApproveTodoAction(delListAct!)).toBe(false);
  });
});
