import { describe, expect, it, vi } from 'vitest';
import {
  buildAssistantContextSnapshot,
  buildAssistantStaticSystemPrompt,
  buildAssistantSystemPrompt,
  executeProposedAction,
  executeReadOnlyTool,
  extractFallbackActionsFromText,
  parseToolCallToProposedAction,
  revertProposedAction,
  runAiAssistantTurn,
  selectStableHistoryWindow,
  type AiActionStoreDeps,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import {
  isLikelyToolUnsupportedError,
  parseTokenUsage,
  supportsStreamIncludeUsage,
} from '../../platform/ai';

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

  it('extractFallbackActionsFromText 解析合法增删动作并忽略未允许工具', () => {
    const raw = [
      '好的，我帮你整理好了：',
      '```tabos-actions',
      JSON.stringify([
        { name: 'add_todo', arguments: { title: '交水电费', dueDate: '2026-12-22' } },
        { name: 'delete_todo', arguments: { todoId: 'todo-1', title: '买牛奶' } },
        { name: 'delete_todo_list', arguments: { listId: 'list-shop' } },
      ]),
      '```',
    ].join('\n');

    const { cleanText, toolCalls } = extractFallbackActionsFromText(raw);
    expect(cleanText).toBe('好的，我帮你整理好了：');
    expect(toolCalls).toHaveLength(2);
    expect(toolCalls[0].function.name).toBe('add_todo');
    expect(toolCalls[1].function.name).toBe('delete_todo');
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
    const store: AiActionStoreDeps = {
      todos: mockSnapshot.todos,
      todosHistory: [],
      notes: mockSnapshot.notes,
      habits: mockSnapshot.habits,
      calendarEvents: mockSnapshot.calendarEvents,
      addCalendarEvent: vi.fn(() => 'ev-new'),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo,
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => 'note-new'),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => 'habit-new'),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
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

  it('静态系统提示词不包含动态时间与业务数据，动态快照独立生成', () => {
    const staticA = buildAssistantStaticSystemPrompt();
    const staticB = buildAssistantStaticSystemPrompt({ jsonFallbackMode: false });
    expect(staticA).toBe(staticB);
    expect(staticA).not.toContain('当前本地时间');
    expect(staticA).not.toContain('买牛奶');
    expect(buildAssistantStaticSystemPrompt({ jsonFallbackMode: true })).toContain('tabos-actions');

    const snapshotText = buildAssistantContextSnapshot(mockSnapshot, fixedNow);
    expect(snapshotText).toContain('今天=2026-12-21');
    expect(snapshotText).toContain('买牛奶');
    expect(snapshotText).toContain('晚间阅读');
  });

  it('selectStableHistoryWindow 按固定批次裁剪且保持前缀稳定', () => {
    const makeHistory = (count: number) =>
      Array.from({ length: count }, (_, idx) => ({
        role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        content: `m${idx}`,
      }));

    // 未超过 maxMessages=20 原样保留
    expect(selectStableHistoryWindow(makeHistory(20), 20, 8).map((m) => m.content)).toEqual(
      makeHistory(20).map((m) => m.content)
    );

    // 长度 21~28 均丢弃同一批（8 条），前缀起点稳定在 m8
    for (const len of [21, 22, 25, 28]) {
      const win = selectStableHistoryWindow(makeHistory(len), 20, 8);
      expect(win[0].content).toBe('m8');
      expect(win[0].role).toBe('user');
      expect(win.at(-1)?.content).toBe(`m${len - 1}`);
    }

    // 长度 29 时进入下一批，丢弃 16 条
    const nextWin = selectStableHistoryWindow(makeHistory(29), 20, 8);
    expect(nextWin[0].content).toBe('m16');
    expect(nextWin[0].role).toBe('user');
  });

  it('parseTokenUsage 与 supportsStreamIncludeUsage 兼容主流厂商字段', () => {
    expect(
      parseTokenUsage({
        prompt_tokens: 1200,
        completion_tokens: 80,
        prompt_tokens_details: { cached_tokens: 960 },
      })
    ).toEqual({ promptTokens: 1200, completionTokens: 80, cachedTokens: 960 });

    expect(
      parseTokenUsage({
        prompt_tokens: 500,
        completion_tokens: 50,
        prompt_cache_hit_tokens: 448,
      })
    ).toEqual({ promptTokens: 500, completionTokens: 50, cachedTokens: 448 });

    expect(
      parseTokenUsage({
        prompt_tokens: 300,
        completion_tokens: 40,
        cache_read_input_tokens: 256,
      })
    ).toEqual({ promptTokens: 300, completionTokens: 40, cachedTokens: 256 });

    expect(parseTokenUsage(undefined)).toBeUndefined();
    expect(parseTokenUsage({ prompt_tokens: 0, completion_tokens: 0 })).toBeUndefined();

    expect(supportsStreamIncludeUsage('https://api.openai.com/v1/chat/completions')).toBe(true);
    expect(supportsStreamIncludeUsage('https://api.deepseek.com/v1/chat/completions')).toBe(true);
    expect(supportsStreamIncludeUsage('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions')).toBe(true);
    expect(supportsStreamIncludeUsage('http://localhost:11434/v1/chat/completions')).toBe(false);
    expect(supportsStreamIncludeUsage('https://custom-proxy.example.com/v1/chat/completions')).toBe(false);
  });

  it('runAiAssistantTurn 将动态快照放在最新用户消息中并累计缓存 usage', async () => {
    const sentBodies: Array<Record<string, unknown>> = [];
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentBodies.push(body);
      const payload = {
        choices: [{ message: { content: '好的，已看到你的待办。' } }],
        usage: {
          prompt_tokens: 1000,
          completion_tokens: 20,
          prompt_tokens_details: { cached_tokens: 800 },
        },
      };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', mockFetch);
    try {
      const result = await runAiAssistantTurn({
        ai: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-test',
          model: 'gpt-4o-mini',
        },
        history: [
          { role: 'user', content: '你好' },
          { role: 'assistant', content: '你好！有什么可以帮你？' },
          { role: 'user', content: '今天有什么待办？' },
        ],
        snapshot: mockSnapshot,
      });

      expect(result.ok).toBe(true);
      expect(result.usage).toEqual({
        promptTokens: 1000,
        completionTokens: 20,
        cachedTokens: 800,
      });
      expect(sentBodies).toHaveLength(1);
      expect(sentBodies[0].stream_options).toEqual({ include_usage: true });

      const sentMessages = sentBodies[0].messages as Array<{ role: string; content: string }>;
      expect(sentMessages[0].role).toBe('system');
      expect(sentMessages[0].content).not.toContain('当前本地时间');
      expect(sentMessages[1]).toEqual({ role: 'user', content: '你好' });
      expect(sentMessages[2]).toEqual({ role: 'assistant', content: '你好！有什么可以帮你？' });
      expect(sentMessages[3].role).toBe('user');
      expect(sentMessages[3].content).toContain('【当前工作区快照】');
      expect(sentMessages[3].content).toContain('买牛奶');
      expect(sentMessages[3].content).toContain('今天有什么待办？');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('add_habit 支持模型直选 iconIndex/color 并在缺失时按语义自动匹配', () => {
    const explicit = parseToolCallToProposedAction(
      {
        id: 'h1',
        type: 'function',
        function: {
          name: 'add_habit',
          arguments: JSON.stringify({
            title: '每天学习日语',
            iconIndex: 25,
            color: '#633FFF',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(explicit?.kind).toBe('add_habit');
    if (explicit?.kind === 'add_habit') {
      expect(explicit.payload.icon).toBe('./static/images/habit-icons/25.png');
      expect(explicit.payload.color).toBe('#633fff');
    }

    const fallback = parseToolCallToProposedAction(
      {
        id: 'h2',
        type: 'function',
        function: {
          name: 'add_habit',
          arguments: JSON.stringify({
            title: '晨间饮水 500ml',
            iconIndex: 999,
            color: 'invalid',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(fallback?.kind).toBe('add_habit');
    if (fallback?.kind === 'add_habit') {
      expect(fallback.payload.icon).toBe('./static/images/habit-icons/16.png');
      expect(fallback.payload.color).toBe('#007aff');
    }
  });

  it('支持删除待办、习惯、便签、日程并可无损撤销恢复', () => {
    const createMockStore = (): AiActionStoreDeps => ({
      todos: [...mockSnapshot.todos],
      todosHistory: [
        {
          id: 'todo-hist-1',
          title: '交房租',
          text: '',
          listId: 'reminders-default',
          dateAdded: 50,
          dateCompleted: 90,
        },
      ],
      notes: [...mockSnapshot.notes],
      habits: mockSnapshot.habits.map((h) => ({ ...h, completedDates: [...(h.completedDates ?? [])] })),
      calendarEvents: [...mockSnapshot.calendarEvents],
      addCalendarEvent: vi.fn(() => 'ev-new'),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => 'todo-new'),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => 'note-new'),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => 'habit-new'),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
    });

    const snapshotWithHistory: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      todosHistory: [
        {
          id: 'todo-hist-1',
          title: '交房租',
          text: '',
          listId: 'reminders-default',
          dateAdded: 50,
          dateCompleted: 90,
        },
      ],
    };

    const store = createMockStore();

    // 删除待办 + 撤销
    const delTodoAct = parseToolCallToProposedAction(
      {
        id: 'd1',
        type: 'function',
        function: { name: 'delete_todo', arguments: JSON.stringify({ title: '买牛奶' }) },
      },
      snapshotWithHistory,
      fixedNow
    );
    expect(delTodoAct?.kind).toBe('delete_todo');
    if (delTodoAct) {
      const execRes = executeProposedAction(delTodoAct, store);
      expect(execRes.ok).toBe(true);
      expect(store.removeTodo).toHaveBeenCalledWith('todo-1');
      const undoRes = revertProposedAction(execRes.undoData, store);
      expect(undoRes.ok).toBe(true);
      expect(store.restoreTodos).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'todo-1', title: '买牛奶' }),
      ]);
    }

    // 删除习惯 + 撤销
    const delHabitAct = parseToolCallToProposedAction(
      {
        id: 'd2',
        type: 'function',
        function: { name: 'delete_habit', arguments: JSON.stringify({ title: '晚间阅读' }) },
      },
      snapshotWithHistory,
      fixedNow
    );
    expect(delHabitAct?.kind).toBe('delete_habit');
    if (delHabitAct) {
      const execRes = executeProposedAction(delHabitAct, store);
      expect(execRes.ok).toBe(true);
      expect(store.removeHabit).toHaveBeenCalledWith('habit-1');
      const undoRes = revertProposedAction(execRes.undoData, store);
      expect(undoRes.ok).toBe(true);
      expect(store.restoreHabits).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'habit-1', completedDates: ['2026-12-20'] }),
      ]);
    }

    // 删除便签 + 撤销
    const delNoteAct = parseToolCallToProposedAction(
      {
        id: 'd3',
        type: 'function',
        function: { name: 'delete_note', arguments: JSON.stringify({ keyword: '书单' }) },
      },
      snapshotWithHistory,
      fixedNow
    );
    expect(delNoteAct?.kind).toBe('delete_note');
    if (delNoteAct) {
      const execRes = executeProposedAction(delNoteAct, store);
      expect(execRes.ok).toBe(true);
      expect(store.removeNote).toHaveBeenCalledWith('note-1');
      const undoRes = revertProposedAction(execRes.undoData, store);
      expect(undoRes.ok).toBe(true);
      expect(store.restoreNotes).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'note-1', text: '周末整理桌面与书单' }),
      ]);
    }

    // 删除日程 + 撤销
    const delCalAct = parseToolCallToProposedAction(
      {
        id: 'd4',
        type: 'function',
        function: { name: 'delete_calendar_event', arguments: JSON.stringify({ title: '周会' }) },
      },
      snapshotWithHistory,
      fixedNow
    );
    expect(delCalAct?.kind).toBe('delete_calendar_event');
    if (delCalAct) {
      const execRes = executeProposedAction(delCalAct, store);
      expect(execRes.ok).toBe(true);
      expect(store.removeCalendarEvent).toHaveBeenCalledWith('ev-1');
      const undoRes = revertProposedAction(execRes.undoData, store);
      expect(undoRes.ok).toBe(true);
      expect(store.restoreCalendarEvents).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'ev-1', title: '周会' }),
      ]);
    }

    // 恢复已完成待办 + 撤销
    const queryRaw = executeReadOnlyTool(
      {
        id: 'q2',
        type: 'function',
        function: { name: 'query_todos', arguments: JSON.stringify({ includeCompleted: true }) },
      },
      snapshotWithHistory,
      fixedNow
    );
    const queryParsed = JSON.parse(queryRaw) as { completedCount: number };
    expect(queryParsed.completedCount).toBe(1);

    const uncompleteAct = parseToolCallToProposedAction(
      {
        id: 'u1',
        type: 'function',
        function: { name: 'uncomplete_todo', arguments: JSON.stringify({ title: '交房租' }) },
      },
      snapshotWithHistory,
      fixedNow
    );
    expect(uncompleteAct?.kind).toBe('uncomplete_todo');
    if (uncompleteAct) {
      const execRes = executeProposedAction(uncompleteAct, store);
      expect(execRes.ok).toBe(true);
      expect(store.uncompleteTodo).toHaveBeenCalledWith('todo-hist-1');
      const undoRes = revertProposedAction(execRes.undoData, store);
      expect(undoRes.ok).toBe(true);
      expect(store.restoreTodoHistoryItem).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'todo-hist-1', title: '交房租' })
      );
    }

    // 取消习惯打卡 + 撤销
    const uncheckinAct = parseToolCallToProposedAction(
      {
        id: 'u2',
        type: 'function',
        function: {
          name: 'uncheckin_habit',
          arguments: JSON.stringify({ habitTitle: '阅读', dateKey: '2026-12-20' }),
        },
      },
      snapshotWithHistory,
      fixedNow
    );
    expect(uncheckinAct?.kind).toBe('uncheckin_habit');
    if (uncheckinAct) {
      const execRes = executeProposedAction(uncheckinAct, store);
      expect(execRes.ok).toBe(true);
      expect(store.toggleHabitCheckIn).toHaveBeenCalledWith('habit-1', '2026-12-20');
      const undoRes = revertProposedAction(execRes.undoData, store);
      expect(undoRes.ok).toBe(true);
      expect(store.toggleHabitCheckIn).toHaveBeenCalledTimes(2);
    }

    // 目标不存在时返回失败
    const failRes = executeProposedAction(
      {
        id: 'f1',
        kind: 'delete_todo',
        status: 'pending',
        payload: { todoId: 'not-exist', title: '不存在的待办' },
      },
      store
    );
    expect(failRes.ok).toBe(false);
  });
});
