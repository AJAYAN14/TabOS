import { describe, expect, it, vi } from 'vitest';
import {
  buildAssistantSystemPrompt,
  executeProposedAction,
  executeReadOnlyTool,
  extractFallbackActionsFromText,
  parseToolCallToProposedAction,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import { isLikelyToolUnsupportedError } from '../../platform/ai';

const mockSnapshot: AiWorkspaceSnapshot = {
  lang: 'zh-CN',
  calendars: [
    { id: 'cal-personal', name: '个人', color: 'blue', visible: true, createdAt: 0 },
    { id: 'cal-work', name: '工作', color: 'orange', visible: true, createdAt: 1 },
  ],
  calendarEvents: [
    {
      id: 'ev-1',
      calendarId: 'cal-work',
      title: '周会',
      startDate: '2026-12-22',
      endDate: '2026-12-22',
      allDay: false,
      startTime: '10:00',
      endTime: '11:00',
      repeat: 'none',
      notes: '大会议室',
      createdAt: 100,
    },
  ],
  todoLists: [
    { id: 'reminders-default', name: '提醒事项', color: '#007aff', icon: 'list', createdAt: 0 },
    { id: 'list-shop', name: '购物', color: '#34c759', icon: 'cart', createdAt: 1 },
  ],
  todos: [
    {
      id: 'todo-1',
      title: '买牛奶',
      text: '全脂鲜奶',
      listId: 'list-shop',
      dueDate: '2026-12-22',
      priority: 'medium',
      flagged: false,
      dateAdded: 100,
    },
  ],
  notes: [{ id: 'note-1', text: '周末整理桌面与书单', dateAdded: 100, dateModified: 100 }],
  habits: [
    {
      id: 'habit-1',
      title: '晚间阅读',
      description: '30分钟',
      icon: './static/images/habit-icons/1.png',
      color: '#007aff',
      timeframe: 'day',
      dayPeriod: 1,
      weekDays: [0, 1, 2, 3, 4, 5, 6],
      monthDays: [1],
      reminders: [],
      completedDates: ['2026-12-20'],
      createdAt: 100,
    },
  ],
};

const fixedNow = new Date('2026-12-21T09:30:00');

describe('aiTools 引擎', () => {
  it('buildAssistantSystemPrompt 注入日期对照、日历与清单上下文及降级协议', () => {
    const prompt = buildAssistantSystemPrompt(mockSnapshot, {
      now: fixedNow,
      jsonFallbackMode: true,
    });
    expect(prompt).toContain('今天=2026-12-21');
    expect(prompt).toContain('明天=2026-12-22');
    expect(prompt).toContain('cal-work:工作');
    expect(prompt).toContain('list-shop:购物');
    expect(prompt).toContain('tabos-actions');
  });

  it('extractFallbackActionsFromText 解析合法动作并忽略非允许的删除动作', () => {
    const raw = [
      '好的，我帮你整理好了：',
      '```tabos-actions',
      JSON.stringify([
        { name: 'add_todo', arguments: { title: '交水电费', dueDate: '2026-12-22' } },
        { name: 'delete_todo', arguments: { todoId: 'todo-1' } },
      ]),
      '```',
    ].join('\n');

    const { cleanText, toolCalls } = extractFallbackActionsFromText(raw);
    expect(cleanText).toBe('好的，我帮你整理好了：');
    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0].function.name).toBe('add_todo');
  });

  it('parseToolCallToProposedAction 正确解析日历、待办与状态变更动作', () => {
    const calAction = parseToolCallToProposedAction(
      {
        id: 'c1',
        type: 'function',
        function: {
          name: 'add_calendar_event',
          arguments: JSON.stringify({
            title: '产品评审',
            startDate: '2026-12-22',
            startTime: '15:00',
            calendarId: '工作',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(calAction?.kind).toBe('add_calendar_event');
    if (calAction?.kind === 'add_calendar_event') {
      expect(calAction.payload.calendarId).toBe('cal-work');
      expect(calAction.payload.allDay).toBe(false);
      expect(calAction.payload.startTime).toBe('15:00');
      expect(calAction.payload.endTime).toBe('16:00');
    }

    const doneAction = parseToolCallToProposedAction(
      {
        id: 'c2',
        type: 'function',
        function: {
          name: 'complete_todo',
          arguments: JSON.stringify({ title: '买牛奶' }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(doneAction?.kind).toBe('complete_todo');
    if (doneAction?.kind === 'complete_todo') {
      expect(doneAction.payload.todoId).toBe('todo-1');
    }

    const checkinAction = parseToolCallToProposedAction(
      {
        id: 'c3',
        type: 'function',
        function: {
          name: 'checkin_habit',
          arguments: JSON.stringify({ habitTitle: '阅读' }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(checkinAction?.kind).toBe('checkin_habit');
    if (checkinAction?.kind === 'checkin_habit') {
      expect(checkinAction.payload.habitId).toBe('habit-1');
      expect(checkinAction.payload.dateKey).toBe('2026-12-21');
    }
  });

  it('executeReadOnlyTool 正确查询日程与待办', () => {
    const raw = executeReadOnlyTool(
      {
        id: 'q1',
        type: 'function',
        function: {
          name: 'query_schedule',
          arguments: JSON.stringify({ startDate: '2026-12-21', endDate: '2026-12-23' }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    const parsed = JSON.parse(raw) as {
      calendarEvents: Array<{ title: string }>;
      scheduledTodos: Array<{ title: string }>;
    };
    expect(parsed.calendarEvents[0].title).toBe('周会');
    expect(parsed.scheduledTodos[0].title).toBe('买牛奶');
  });

  it('executeProposedAction 确认后正确写入 Store 且对已打卡习惯不重复取消', () => {
    const addTodo = vi.fn(() => 'todo-new');
    const toggleHabitCheckIn = vi.fn();
    const store = {
      todos: mockSnapshot.todos,
      habits: mockSnapshot.habits,
      addCalendarEvent: vi.fn(() => 'ev-new'),
      addTodo,
      completeTodo: vi.fn(),
      addNote: vi.fn(() => 'note-new'),
      addHabit: vi.fn(),
      toggleHabitCheckIn,
    };

    const res1 = executeProposedAction(
      {
        id: 'a1',
        kind: 'add_todo',
        status: 'pending',
        payload: {
          title: '买咖啡',
          text: '',
          listId: 'list-shop',
          dueDate: '2026-12-22',
          dueTime: '09:00',
          priority: 'high',
          flagged: true,
          repeat: 'none',
        },
      },
      store
    );
    expect(res1.ok).toBe(true);
    expect(addTodo).toHaveBeenCalledWith(
      '买咖啡',
      '',
      expect.objectContaining({ listId: 'list-shop', dueDate: '2026-12-22', flagged: true })
    );

    // 2026-12-20 已打卡，不应误触发取消打卡
    const res2 = executeProposedAction(
      {
        id: 'a2',
        kind: 'checkin_habit',
        status: 'pending',
        payload: { habitId: 'habit-1', habitTitle: '晚间阅读', dateKey: '2026-12-20' },
      },
      store
    );
    expect(res2.ok).toBe(true);
    expect(toggleHabitCheckIn).not.toHaveBeenCalled();

    // 2026-12-21 未打卡，应触发打卡
    const res3 = executeProposedAction(
      {
        id: 'a3',
        kind: 'checkin_habit',
        status: 'pending',
        payload: { habitId: 'habit-1', habitTitle: '晚间阅读', dateKey: '2026-12-21' },
      },
      store
    );
    expect(res3.ok).toBe(true);
    expect(toggleHabitCheckIn).toHaveBeenCalledWith('habit-1', '2026-12-21');
  });

  it('isLikelyToolUnsupportedError 准确区分工具不支持与鉴权失败', () => {
    expect(
      isLikelyToolUnsupportedError({
        ok: false,
        text: '',
        toolCalls: [],
        error: 'api_error',
        statusCode: 400,
        detail: 'model does not support tools',
      })
    ).toBe(true);

    expect(
      isLikelyToolUnsupportedError({
        ok: false,
        text: '',
        toolCalls: [],
        error: 'unauthorized',
        statusCode: 401,
        detail: 'Invalid API key',
      })
    ).toBe(false);
  });
});
