import { describe, expect, it, vi } from 'vitest';
import {
  buildAssistantContextSnapshot,
  buildAssistantStaticSystemPrompt,
  buildAssistantSystemPrompt,
  buildProactiveContextSignals,
  buildWeatherCareHints,
  classifyUserQueryIntent,
  collectBookmarkSummaries,
  collectCountdownWidgets,
  collectLibrarySummaries,
  collectRssWidgets,
  collectWeatherWidgets,
  executeProposedAction,
  executeReadOnlyTool,
  executeReadOnlyToolAsync,
  extractFallbackActionsFromText,
  isDeleteProposedAction,
  isWorkspaceRelevantQuery,
  matchPresetBookmarkMeta,
  parseToolCallToProposedAction,
  resolvePresetBookmarkIconSrc,
  revertProposedAction,
  runAiAssistantTurn,
  selectStableHistoryWindow,
  stripEmojiFromText,
  type AiActionStoreDeps,
  type AiWeatherUpdateEvent,
  type AiWorkspaceSnapshot,
} from '../aiTools';
import type { Screen, TodoItem, TodoList, WeatherSnapshot, WeatherWidgetData } from '../../types';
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
        { name: 'delete_calendar_group', arguments: { calendarId: 'cal-work' } },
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
    expect(snapshotText).not.toContain('专属称呼约定');

    const namedSnapshotText = buildAssistantContextSnapshot(
      { ...mockSnapshot, petName: '团子', userCallName: '阿明' },
      fixedNow
    );
    expect(namedSnapshotText).toContain('团子');
    expect(namedSnapshotText).toContain('阿明');

    const enNamedSnapshotText = buildAssistantContextSnapshot(
      { ...mockSnapshot, lang: 'en', petName: 'Mochi', userCallName: 'Alex' },
      fixedNow
    );
    expect(enNamedSnapshotText).toContain('Preferred names:');
    expect(enNamedSnapshotText).toContain('Mochi');
    expect(enNamedSnapshotText).toContain('Alex');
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

  it('系统提示词要求正文适度使用 emoji 且卡片禁止 emoji', () => {
    const standard = buildAssistantStaticSystemPrompt();
    expect(standard).toContain('适当加入 emoji');
    expect(standard).toContain('严禁包含任何 emoji');

    const fallback = buildAssistantStaticSystemPrompt({ jsonFallbackMode: true });
    expect(fallback).toContain('适当加入 emoji');
    expect(fallback).toContain('JSON 代码块中的所有文本字段严禁包含 emoji');
  });

  it('stripEmojiFromText 精准剥离 emoji 并保留数字、符号与多行排版', () => {
    expect(stripEmojiFromText('📅 产品评审')).toBe('产品评审');
    expect(stripEmojiFromText('每天🏃‍♂️跑步30分钟🔥')).toBe('每天跑步30分钟');
    expect(stripEmojiFromText('🇯🇵 东京出差')).toBe('东京出差');
    expect(stripEmojiFromText('1️⃣ 第一项 #2 *重要* 2026-12-25')).toBe(
      '1 第一项 #2 *重要* 2026-12-25'
    );
    expect(stripEmojiFromText('周末去露营 ⛺\n带帐篷和咖啡 ☕')).toBe('周末去露营\n带帐篷和咖啡');
    expect(stripEmojiFromText('TabOS™ © 2026')).toBe('TabOS™ © 2026');
    expect(stripEmojiFromText('🎉✨')).toBe('');
  });

  it('parseToolCallToProposedAction 自动剥离新建卡片字段中的 emoji', () => {
    const calAction = parseToolCallToProposedAction(
      {
        id: 'e1',
        type: 'function',
        function: {
          name: 'add_calendar_event',
          arguments: JSON.stringify({
            title: '📅 产品评审会议',
            startDate: '2026-12-22',
            notes: '📍 三楼会议室',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(calAction?.kind).toBe('add_calendar_event');
    if (calAction?.kind === 'add_calendar_event') {
      expect(calAction.payload.title).toBe('产品评审会议');
      expect(calAction.payload.notes).toBe('三楼会议室');
    }

    const todoAction = parseToolCallToProposedAction(
      {
        id: 'e2',
        type: 'function',
        function: {
          name: 'add_todo',
          arguments: JSON.stringify({
            title: '☕ 买咖啡豆',
            text: '记得买 #2 中烘豆 500g ⭐',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(todoAction?.kind).toBe('add_todo');
    if (todoAction?.kind === 'add_todo') {
      expect(todoAction.payload.title).toBe('买咖啡豆');
      expect(todoAction.payload.text).toBe('记得买 #2 中烘豆 500g');
      expect(todoAction.payload.icon).toBe('cart');
      expect(todoAction.payload.color).toBe('#34c759');
    }

    const explicitIconTodoAction = parseToolCallToProposedAction(
      {
        id: 'e2b',
        type: 'function',
        function: {
          name: 'add_todo',
          arguments: JSON.stringify({
            title: '整理年终总结',
            icon: 'star',
            color: '#ff2d55',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(explicitIconTodoAction?.kind).toBe('add_todo');
    if (explicitIconTodoAction?.kind === 'add_todo') {
      expect(explicitIconTodoAction.payload.icon).toBe('star');
      expect(explicitIconTodoAction.payload.color).toBe('#ff2d55');
    }

    const noteAction = parseToolCallToProposedAction(
      {
        id: 'e3',
        type: 'function',
        function: {
          name: 'add_note',
          arguments: JSON.stringify({
            text: '📝 周末清单\n- 整理书单 📚\n- 打包露营装备 ⛺',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(noteAction?.kind).toBe('add_note');
    if (noteAction?.kind === 'add_note') {
      expect(noteAction.payload.text).toBe('周末清单\n- 整理书单\n- 打包露营装备');
    }

    const habitAction = parseToolCallToProposedAction(
      {
        id: 'e4',
        type: 'function',
        function: {
          name: 'add_habit',
          arguments: JSON.stringify({
            title: '💧 晨间饮水',
            description: '每天 500ml ✅',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(habitAction?.kind).toBe('add_habit');
    if (habitAction?.kind === 'add_habit') {
      expect(habitAction.payload.title).toBe('晨间饮水');
      expect(habitAction.payload.description).toBe('每天 500ml');
    }

    const emptyAfterStrip = parseToolCallToProposedAction(
      {
        id: 'e5',
        type: 'function',
        function: {
          name: 'add_note',
          arguments: JSON.stringify({ text: '🎉✨' }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(emptyAfterStrip).toBeNull();
  });

  it('runAiAssistantTurn 在仅返回工具调用无正文时输出带 emoji 兜底提示', async () => {
    const mockFetch = vi.fn(async () => {
      const payload = {
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'tc-1',
                  type: 'function',
                  function: {
                    name: 'add_todo',
                    arguments: JSON.stringify({ title: '✅ 交水电费' }),
                  },
                },
              ],
            },
          },
        ],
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
        history: [{ role: 'user', content: '记个待办交水电费' }],
        snapshot: mockSnapshot,
      });

      expect(result.ok).toBe(true);
      expect(result.text).toBe('📋 已为你整理好以下操作，确认后即可写入：');
      expect(result.actions).toHaveLength(1);
      if (result.actions[0]?.kind === 'add_todo') {
        expect(result.actions[0].payload.title).toBe('交水电费');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('collectWeatherWidgets 同时收集普通天气小组件与堆叠内天气小组件', () => {
    const w1: WeatherWidgetData = {
      type: 'weather',
      locationMode: 'auto',
      cached: null,
    };
    const w2: WeatherWidgetData = {
      type: 'weather',
      locationMode: 'custom',
      customLocationId: '101020100',
      customLocationName: '上海',
      cached: null,
    };
    const screens: Screen[] = [
      {
        id: 's1',
        name: '桌面1',
        layout: [
          { id: 'i1', position: { x: 0, y: 0, w: 2, h: 2 }, data: w1 },
          {
            id: 'i2',
            position: { x: 2, y: 0, w: 2, h: 2 },
            data: {
              type: 'stack',
              items: [{ type: 'ai' }, w2],
            },
          },
        ],
      },
    ];
    expect(collectWeatherWidgets(screens)).toEqual([w1, w2]);
  });

  it('动态快照摘要展示天气小组件新鲜度与兜底定位标记且静态提示词不含动态天气', () => {
    const freshSnap: WeatherSnapshot = {
      location: '北京',
      temp: '12',
      tempMax: '16',
      tempMin: '4',
      text: '晴',
      icon: '100',
      feelsLike: '10',
      humidity: '40',
      hourly: [],
      daily: [],
      isFallbackLocation: true,
      updatedAt: fixedNow.getTime() - 2 * 60_000,
    };
    const staticPrompt = buildAssistantStaticSystemPrompt();
    expect(staticPrompt).toContain('query_weather');
    expect(staticPrompt).not.toContain('北京');
    expect(staticPrompt).not.toContain('12°C');

    const freshText = buildAssistantContextSnapshot(
      {
        ...mockSnapshot,
        weatherWidgets: [{ type: 'weather', locationMode: 'auto', cached: freshSnap }],
        weatherCities: [],
      },
      fixedNow
    );
    expect(freshText).toContain('当前天气小组件：北京 12°C 晴');
    expect(freshText).toContain('定位失败兜底城市');
    expect(freshText).not.toContain('缓存已过期');

    const staleText = buildAssistantContextSnapshot(
      {
        ...mockSnapshot,
        weatherWidgets: [
          {
            type: 'weather',
            locationMode: 'custom',
            customLocationId: '101020100',
            customLocationName: '上海',
            cached: {
              ...freshSnap,
              location: '上海',
              isFallbackLocation: false,
              updatedAt: fixedNow.getTime() - 30 * 60_000,
            },
          },
        ],
        weatherCities: [],
      },
      fixedNow
    );
    expect(staleText).toContain('缓存已过期');
    expect(staleText).not.toContain('定位失败兜底城市');

    const emptyText = buildAssistantContextSnapshot(
      { ...mockSnapshot, weatherWidgets: [], weatherCities: [] },
      fixedNow
    );
    expect(emptyText).toContain('当前天气小组件：未添加');
  });

  it('executeReadOnlyToolAsync 支持命中新鲜缓存、过期刷新回写及离线降级', async () => {
    const freshSnap: WeatherSnapshot = {
      location: '杭州',
      temp: '18',
      tempMax: '21',
      tempMin: '11',
      text: '多云',
      icon: '101',
      feelsLike: '17',
      humidity: '55',
      windDir: '东南风',
      windScale: '2',
      hourly: [{ fxTime: '2026-12-21T10:00+08:00', temp: '18', icon: '101', text: '多云', pop: '10' }],
      daily: [{ fxDate: '2026-12-21', tempMax: '21', tempMin: '11', iconDay: '101', textDay: '多云' }],
      updatedAt: fixedNow.getTime() - 60_000,
    };

    const freshWidget: WeatherWidgetData = {
      type: 'weather',
      locationMode: 'custom',
      customLocationId: '101210101',
      customLocationName: '杭州',
      apiHost: 'devapi.example.com',
      apiKey: 'qw-key',
      cached: freshSnap,
    };

    const mockFetchFresh = vi.fn();
    vi.stubGlobal('fetch', mockFetchFresh);
    try {
      const raw = await executeReadOnlyToolAsync(
        { id: 'w1', type: 'function', function: { name: 'query_weather', arguments: '{}' } },
        { ...mockSnapshot, weatherWidgets: [freshWidget], weatherCities: [] },
        fixedNow
      );
      const parsed = JSON.parse(raw) as { ok: boolean; source: string; location: string; refreshed: boolean };
      expect(parsed.ok).toBe(true);
      expect(parsed.source).toBe('widget');
      expect(parsed.location).toBe('杭州');
      expect(parsed.refreshed).toBe(false);
      expect(mockFetchFresh).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }

    const staleWidget: WeatherWidgetData = {
      ...freshWidget,
      cached: {
        ...freshSnap,
        temp: '14',
        coord: '120.15,30.28',
        updatedAt: fixedNow.getTime() - 60 * 60_000,
      },
    };
    const updates: AiWeatherUpdateEvent[] = [];
    const mockFetchRefresh = vi.fn(async (url: string) => {
      if (url.includes('/v7/weather/now')) {
        return new Response(
          JSON.stringify({
            code: '200',
            now: {
              temp: '20',
              text: '晴',
              icon: '100',
              feelsLike: '19',
              humidity: '42',
              windDir: '南风',
              windScale: '2',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/v7/weather/7d')) {
        return new Response(
          JSON.stringify({
            code: '200',
            daily: [
              {
                fxDate: '2026-12-21',
                tempMax: '22',
                tempMin: '12',
                iconDay: '100',
                textDay: '晴',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ code: '200', hourly: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', mockFetchRefresh);
    try {
      const raw = await executeReadOnlyToolAsync(
        { id: 'w2', type: 'function', function: { name: 'query_weather', arguments: '{}' } },
        { ...mockSnapshot, weatherWidgets: [staleWidget], weatherCities: [] },
        fixedNow,
        (ev) => updates.push(ev)
      );
      const parsed = JSON.parse(raw) as {
        ok: boolean;
        refreshed: boolean;
        current: { temp: string; text: string };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.refreshed).toBe(true);
      expect(parsed.current.temp).toBe('20');
      expect(parsed.current.text).toBe('晴');
      expect(updates).toHaveLength(1);
      expect(updates[0].kind).toBe('widget');
    } finally {
      vi.unstubAllGlobals();
    }

    const mockFetchOffline = vi.fn(async () => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', mockFetchOffline);
    try {
      const raw = await executeReadOnlyToolAsync(
        { id: 'w3', type: 'function', function: { name: 'query_weather', arguments: '{}' } },
        { ...mockSnapshot, weatherWidgets: [staleWidget], weatherCities: [] },
        fixedNow
      );
      const parsed = JSON.parse(raw) as {
        ok: boolean;
        stale: boolean;
        refreshed: boolean;
        warning?: string;
        current: { temp: string };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.stale).toBe(true);
      expect(parsed.refreshed).toBe(false);
      expect(parsed.current.temp).toBe('14');
      expect(parsed.warning).toContain('本地缓存');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('executeReadOnlyToolAsync 支持查询已保存城市、按城市临时查询及无凭证提示', async () => {
    const shanghaiSnap: WeatherSnapshot = {
      location: '上海',
      temp: '16',
      tempMax: '19',
      tempMin: '10',
      text: '小雨',
      icon: '305',
      feelsLike: '15',
      humidity: '78',
      hourly: [],
      daily: [],
      updatedAt: fixedNow.getTime() - 2 * 60_000,
    };

    const savedRes = JSON.parse(
      await executeReadOnlyToolAsync(
        {
          id: 'w4',
          type: 'function',
          function: { name: 'query_weather', arguments: JSON.stringify({ city: '上海市' }) },
        },
        {
          ...mockSnapshot,
          weatherWidgets: [],
          weatherCities: [
            {
              id: 'sc-1',
              locationId: '101020100',
              name: '上海',
              cached: shanghaiSnap,
            },
          ],
        },
        fixedNow
      )
    ) as { ok: boolean; source: string; location: string };
    expect(savedRes.ok).toBe(true);
    expect(savedRes.source).toBe('saved_city');
    expect(savedRes.location).toBe('上海');

    vi.stubEnv('VITE_QWEATHER_API_HOST', '');
    vi.stubEnv('VITE_QWEATHER_API_KEY', '');
    let missingRes: { ok: boolean; reason: string };
    try {
      missingRes = JSON.parse(
        await executeReadOnlyToolAsync(
          {
            id: 'w5',
            type: 'function',
            function: { name: 'query_weather', arguments: JSON.stringify({ city: '成都' }) },
          },
          {
            ...mockSnapshot,
            weatherWidgets: [{ type: 'weather', locationMode: 'auto', apiHost: '', apiKey: '', cached: null }],
            weatherCities: [],
          },
          fixedNow
        )
      ) as { ok: boolean; reason: string };
    } finally {
      vi.unstubAllEnvs();
    }
    expect(missingRes.ok).toBe(false);
    expect(missingRes.reason).toBe('missing_weather_config');

    const mockFetchRemoteCity = vi.fn(async (url: string) => {
      if (url.includes('/geo/v2/city/lookup')) {
        return new Response(
          JSON.stringify({
            code: '200',
            location: [{ id: '101270101', name: '成都', adm1: '四川省', adm2: '成都', lon: '104.07', lat: '30.67' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/v7/weather/now')) {
        return new Response(
          JSON.stringify({
            code: '200',
            now: { temp: '13', text: '阴', icon: '104', feelsLike: '12', humidity: '68' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/v7/weather/7d')) {
        return new Response(
          JSON.stringify({
            code: '200',
            daily: [{ fxDate: '2026-12-21', tempMax: '15', tempMin: '9', iconDay: '104', textDay: '阴' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ code: '200', hourly: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const remoteUpdates: AiWeatherUpdateEvent[] = [];
    vi.stubGlobal('fetch', mockFetchRemoteCity);
    try {
      const remoteRes = JSON.parse(
        await executeReadOnlyToolAsync(
          {
            id: 'w6',
            type: 'function',
            function: { name: 'query_weather', arguments: JSON.stringify({ city: '成都' }) },
          },
          {
            ...mockSnapshot,
            weatherWidgets: [
              {
                type: 'weather',
                locationMode: 'auto',
                apiHost: 'devapi.example.com',
                apiKey: 'qw-key',
                cached: null,
              },
            ],
            weatherCities: [],
          },
          fixedNow,
          (ev) => remoteUpdates.push(ev)
        )
      ) as { ok: boolean; source: string; location: string; current: { temp: string } };
      expect(remoteRes.ok).toBe(true);
      expect(remoteRes.source).toBe('remote_lookup');
      expect(remoteRes.location).toBe('成都');
      expect(remoteRes.current.temp).toBe('13');
      expect(remoteUpdates).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('runAiAssistantTurn 调用 query_weather 时显示天气状态提示并回传天气数据完成两轮对话', async () => {
    const hints: string[] = [];
    const updates: AiWeatherUpdateEvent[] = [];
    let chatRound = 0;

    const staleWidget: WeatherWidgetData = {
      type: 'weather',
      locationMode: 'custom',
      customLocationId: '101020100',
      customLocationName: '上海',
      apiHost: 'devapi.example.com',
      apiKey: 'qw-key',
      cached: {
        location: '上海',
        coord: '121.47,31.23',
        temp: '10',
        tempMax: '12',
        tempMin: '6',
        text: '阴',
        icon: '104',
        feelsLike: '9',
        humidity: '60',
        hourly: [],
        daily: [],
        updatedAt: Date.now() - 60 * 60_000,
      },
    };

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/v7/weather/now')) {
        return new Response(
          JSON.stringify({
            code: '200',
            now: { temp: '18', text: '晴', icon: '100', feelsLike: '17', humidity: '45' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/v7/weather/7d')) {
        return new Response(
          JSON.stringify({
            code: '200',
            daily: [{ fxDate: '2026-12-25', tempMax: '19', tempMin: '11', iconDay: '100', textDay: '晴' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/v7/weather/')) {
        return new Response(JSON.stringify({ code: '200', hourly: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      chatRound += 1;
      if (chatRound === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc-weather-1',
                      type: 'function',
                      function: { name: 'query_weather', arguments: '{}' },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      const body = JSON.parse(String(init?.body ?? '{}')) as {
        messages: Array<{ role: string; name?: string; content: string }>;
      };
      const toolMsg = body.messages.find((m) => m.role === 'tool' && m.name === 'query_weather');
      expect(toolMsg?.content).toContain('"temp":"18"');
      expect(toolMsg?.content).toContain('"location":"上海"');

      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '上海现在晴朗，18°C。' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    vi.stubGlobal('fetch', mockFetch);
    try {
      const result = await runAiAssistantTurn({
        ai: {
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-test',
          model: 'gpt-4o-mini',
        },
        history: [{ role: 'user', content: '现在天气怎么样？' }],
        snapshot: {
          ...mockSnapshot,
          weatherWidgets: [staleWidget],
          weatherCities: [],
        },
        onStatusHint: (hint) => hints.push(hint),
        onWeatherUpdated: (ev) => updates.push(ev),
      });

      expect(result.ok).toBe(true);
      expect(result.text).toBe('上海现在晴朗，18°C。');
      expect(hints).toEqual(['正在查询天气…']);
      expect(updates).toHaveLength(1);
      expect(updates[0].kind).toBe('widget');
      if (updates[0].kind === 'widget') {
        expect(updates[0].snapshot.temp).toBe('18');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('buildWeatherCareHints 按实时指标与昼夜动态生成关怀提示线索', () => {
    const dayNow = new Date('2026-12-21T13:00:00').getTime();
    const nightNow = new Date('2026-12-21T21:00:00').getTime();

    const comfortSnap: WeatherSnapshot = {
      location: '杭州',
      temp: '22',
      tempMax: '25',
      tempMin: '18',
      text: '多云',
      icon: '101',
      feelsLike: '22',
      humidity: '55',
      uvIndex: '4',
      aqi: '45',
      windScale: '2',
      sunrise: '06:50',
      sunset: '17:00',
      hourly: [],
      daily: [],
      updatedAt: dayNow,
    };
    expect(buildWeatherCareHints(comfortSnap, dayNow)).toEqual([]);

    const dryUvSnap: WeatherSnapshot = {
      ...comfortSnap,
      temp: '5',
      tempMax: '12',
      tempMin: '1',
      humidity: '28',
      uvIndex: '8',
      aqi: '132',
      aqiCategory: '轻度污染',
      windScale: '5-6',
      minutely: {
        summary: '未来1小时有小雨',
        items: [{ fxTime: '2026-12-21T13:30+08:00', precip: '0.2' }],
      },
    };
    const dayHints = buildWeatherCareHints(dryUvSnap, dayNow);
    expect(dayHints.some((h) => h.includes('未来2小时内可能有降水'))).toBe(true);
    expect(dayHints.some((h) => h.includes('添衣保暖'))).toBe(true);
    expect(dayHints.some((h) => h.includes('昼夜温差达 11°C'))).toBe(true);
    expect(dayHints.some((h) => h.includes('多喝温水'))).toBe(true);
    expect(dayHints.some((h) => h.includes('防晒'))).toBe(true);
    expect(dayHints.some((h) => h.includes('轻度污染'))).toBe(true);
    expect(dayHints.some((h) => h.includes('风力较大'))).toBe(true);

    const nightHints = buildWeatherCareHints(
      { ...dryUvSnap, minutely: undefined },
      nightNow
    );
    expect(nightHints.some((h) => h.includes('防晒'))).toBe(false);
    expect(nightHints.some((h) => h.includes('多喝温水'))).toBe(true);

    const staticPrompt = buildAssistantStaticSystemPrompt();
    expect(staticPrompt).toContain('careHints');
    expect(staticPrompt).toContain('干燥补水');
  });

  it('query_weather 工具返回体包含动态计算的 careHints', async () => {
    const drySnap: WeatherSnapshot = {
      location: '北京',
      temp: '15',
      tempMax: '18',
      tempMin: '10',
      text: '晴',
      icon: '100',
      feelsLike: '14',
      humidity: '24',
      hourly: [],
      daily: [],
      updatedAt: fixedNow.getTime() - 60_000,
    };
    const raw = await executeReadOnlyToolAsync(
      { id: 'wc1', type: 'function', function: { name: 'query_weather', arguments: '{}' } },
      {
        ...mockSnapshot,
        weatherWidgets: [{ type: 'weather', locationMode: 'auto', cached: drySnap }],
        weatherCities: [],
      },
      fixedNow
    );
    const parsed = JSON.parse(raw) as { ok: boolean; careHints: string[] };
    expect(parsed.ok).toBe(true);
    expect(parsed.careHints).toEqual([
      expect.stringContaining('空气偏干（湿度 24%）'),
    ]);
  });

  it('collectCountdownWidgets 正确采集桌面与堆叠中的倒数日并注入快照', () => {
    const screens: Screen[] = [
      {
        id: 'screen-1',
        name: 'Screen 1',
        layout: [
          {
            id: 'item-cd-1',
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: {
              type: 'countdown',
              mode: 'date',
              title: '元旦',
              accentColor: '#007aff',
              targetDate: '2027-01-01',
            },
          },
          {
            id: 'item-stack-1',
            position: { x: 1, y: 0, w: 1, h: 1 },
            data: {
              type: 'stack',
              activeIndex: 0,
              items: [
                {
                  type: 'notepad' as const,
                  viewType: 'open' as const,
                },
                {
                  type: 'countdown' as const,
                  mode: 'date' as const,
                  title: '目标倒计时',
                  accentColor: '#ff9500',
                  targetDate: '2027-01-07',
                },
              ],
            },
          },
        ],
      },
    ];

    const collected = collectCountdownWidgets(screens);
    expect(collected).toHaveLength(2);
    expect(collected[0].refId).toBe('screen-1:item-cd-1');
    expect(collected[0].stackIndex).toBeUndefined();
    expect(collected[1].refId).toBe('screen-1:item-stack-1:1');
    expect(collected[1].stackIndex).toBe(1);

    const ctx = buildAssistantContextSnapshot(
      { ...mockSnapshot, countdownWidgets: collected },
      new Date('2026-12-26T09:00:00')
    );
    expect(ctx).toContain('元旦');
    expect(ctx).toContain('还有6天');
    expect(ctx).toContain('目标倒计时');
    expect(ctx).toContain('还有12天');

    const raw = executeReadOnlyTool(
      { id: 'qc1', type: 'function', function: { name: 'query_countdowns', arguments: '{}' } },
      { ...mockSnapshot, countdownWidgets: collected },
      new Date('2026-12-26T09:00:00')
    );
    const parsed = JSON.parse(raw) as {
      count: number;
      countdowns: Array<{ title: string; daysLeft: number; inStack: boolean }>;
    };
    expect(parsed.count).toBe(2);
    expect(parsed.countdowns[0]).toMatchObject({ title: '元旦', daysLeft: 6, inStack: false });
    expect(parsed.countdowns[1]).toMatchObject({ title: '目标倒计时', daysLeft: 12, inStack: true });
  });

  it('支持新增、修改、删除倒数日小组件（含堆叠子项）并可完整撤销', () => {
    let screens: Screen[] = [
      {
        id: 'screen-1',
        name: 'Screen 1',
        layout: [
          {
            id: 'item-stack-1',
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: {
              type: 'stack',
              activeIndex: 0,
              items: [
                { type: 'notepad', viewType: 'open' },
                {
                  type: 'countdown',
                  mode: 'date',
                  title: '目标倒计时',
                  accentColor: '#007aff',
                  targetDate: '2027-01-07',
                },
              ],
            },
          },
        ],
      },
    ];

    const makeStore = (): AiActionStoreDeps => ({
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      screens,
      addCalendarEvent: vi.fn(() => ''),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => ''),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => ''),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => ''),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      addItemToActiveScreen: (data, w = 1, h = 1) => {
        screens = screens.map((sc) =>
          sc.id === 'screen-1'
            ? {
                ...sc,
                layout: [
                  ...sc.layout,
                  { id: 'item-new-cd', position: { x: 1, y: 0, w, h }, data },
                ],
              }
            : sc
        );
        return true;
      },
      updateScreenItem: (screenId, itemId, patch) => {
        screens = screens.map((sc) =>
          sc.id !== screenId
            ? sc
            : {
                ...sc,
                layout: sc.layout.map((it) =>
                  it.id === itemId ? { ...it, data: { ...it.data, ...patch } as typeof it.data } : it
                ),
              }
        );
      },
      removeScreenItem: (screenId, itemId) => {
        screens = screens.map((sc) =>
          sc.id !== screenId
            ? sc
            : { ...sc, layout: sc.layout.filter((it) => it.id !== itemId) }
        );
      },
      commitGridLayout: (screenId, layout) => {
        screens = screens.map((sc) => (sc.id === screenId ? { ...sc, layout } : sc));
      },
    });

    // 已有倒数日小组件时，新增倒数日追加到 dates[] 列表而非新建小组件，并支持撤销
    const addAct = parseToolCallToProposedAction(
      {
        id: 'cda1',
        type: 'function',
        function: {
          name: 'add_countdown',
          arguments: JSON.stringify({
            title: '🎉 春节',
            targetDate: '2027-02-06',
            accentColor: '#ff3b30',
            repeat: 'yearly',
          }),
        },
      },
      { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
      new Date('2026-12-26T09:00:00')
    );
    expect(addAct?.kind).toBe('add_countdown');
    if (addAct?.kind === 'add_countdown') {
      expect(addAct.payload.title).toBe('春节');
      expect(addAct.payload.repeat).toBe('yearly');
      expect(addAct.payload.targetRefId).toBe('screen-1:item-stack-1:1');
      const res = executeProposedAction(addAct, makeStore(), makeStore);
      expect(res.ok).toBe(true);
      expect(collectCountdownWidgets(screens)).toHaveLength(1);
      expect(collectCountdownWidgets(screens)[0].data.dates).toHaveLength(2);
      expect(collectCountdownWidgets(screens)[0].data.dates?.[1]).toMatchObject({
        title: '春节',
        targetDate: '2027-02-06',
        accentColor: '#ff3b30',
        repeat: 'yearly',
      });

      // 多条倒数日中修改其中一条，不影响另一条，且可撤销
      const updChild = parseToolCallToProposedAction(
        {
          id: 'cdu-child',
          type: 'function',
          function: {
            name: 'update_countdown',
            arguments: JSON.stringify({
              matchTitle: '春节',
              title: '除夕夜',
              targetDate: '2027-02-05',
            }),
          },
        },
        { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
        new Date('2026-12-26T09:00:00')
      );
      expect(updChild?.kind).toBe('update_countdown');
      if (updChild?.kind === 'update_countdown') {
        const updRes = executeProposedAction(updChild, makeStore(), makeStore);
        expect(updRes.ok).toBe(true);
        expect(collectCountdownWidgets(screens)[0].data.dates?.[0].title).toBe('目标倒计时');
        expect(collectCountdownWidgets(screens)[0].data.dates?.[1].title).toBe('除夕夜');
        const updUndo = revertProposedAction(updRes.undoData, makeStore());
        expect(updUndo.ok).toBe(true);
        expect(collectCountdownWidgets(screens)[0].data.dates?.[1].title).toBe('春节');
      }

      // 多条倒数日中删除其中一条，仅移除该条不删小组件，且可撤销
      const delChild = parseToolCallToProposedAction(
        {
          id: 'cdd-child',
          type: 'function',
          function: {
            name: 'delete_countdown',
            arguments: JSON.stringify({ title: '春节' }),
          },
        },
        { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
        new Date('2026-12-26T09:00:00')
      );
      expect(delChild?.kind).toBe('delete_countdown');
      if (delChild?.kind === 'delete_countdown') {
        const delRes = executeProposedAction(delChild, makeStore(), makeStore);
        expect(delRes.ok).toBe(true);
        expect(collectCountdownWidgets(screens)).toHaveLength(1);
        expect(collectCountdownWidgets(screens)[0].data.dates).toHaveLength(1);
        expect(collectCountdownWidgets(screens)[0].data.dates?.[0].title).toBe('目标倒计时');
        const delUndo = revertProposedAction(delRes.undoData, makeStore());
        expect(delUndo.ok).toBe(true);
        expect(collectCountdownWidgets(screens)[0].data.dates).toHaveLength(2);
      }

      const undo = revertProposedAction(res.undoData, makeStore());
      expect(undo.ok).toBe(true);
      expect(collectCountdownWidgets(screens)).toHaveLength(1);
      expect(collectCountdownWidgets(screens)[0].data.dates).toBeUndefined();
    }

    // 专注计时器仍新建独立小组件并可撤销
    const addTimerAct = parseToolCallToProposedAction(
      {
        id: 'cdt1',
        type: 'function',
        function: {
          name: 'add_countdown',
          arguments: JSON.stringify({
            title: '番茄钟',
            mode: 'timer',
            durationSec: 1500,
          }),
        },
      },
      { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
      new Date('2026-12-26T09:00:00')
    );
    expect(addTimerAct?.kind).toBe('add_countdown');
    if (addTimerAct?.kind === 'add_countdown') {
      expect(addTimerAct.payload.targetRefId).toBeUndefined();
      const res = executeProposedAction(addTimerAct, makeStore(), makeStore);
      expect(res.ok).toBe(true);
      expect(collectCountdownWidgets(screens)).toHaveLength(2);
      const undo = revertProposedAction(res.undoData, makeStore());
      expect(undo.ok).toBe(true);
      expect(collectCountdownWidgets(screens)).toHaveLength(1);
    }

    // 修改堆叠内倒数日 + 撤销
    const updAct = parseToolCallToProposedAction(
      {
        id: 'cdu1',
        type: 'function',
        function: {
          name: 'update_countdown',
          arguments: JSON.stringify({
            matchTitle: '目标倒计时',
            title: '项目上线',
            targetDate: '2027-01-15',
          }),
        },
      },
      { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
      new Date('2026-12-26T09:00:00')
    );
    expect(updAct?.kind).toBe('update_countdown');
    if (updAct?.kind === 'update_countdown') {
      const res = executeProposedAction(updAct, makeStore(), makeStore);
      expect(res.ok).toBe(true);
      expect(collectCountdownWidgets(screens)[0].data.title).toBe('项目上线');
      expect(collectCountdownWidgets(screens)[0].data.targetDate).toBe('2027-01-15');
      const undo = revertProposedAction(res.undoData, makeStore());
      expect(undo.ok).toBe(true);
      expect(collectCountdownWidgets(screens)[0].data.title).toBe('目标倒计时');
      expect(collectCountdownWidgets(screens)[0].data.targetDate).toBe('2027-01-07');
    }

    // 删除堆叠内倒数日 + 撤销
    const delAct = parseToolCallToProposedAction(
      {
        id: 'cdd1',
        type: 'function',
        function: {
          name: 'delete_countdown',
          arguments: JSON.stringify({ title: '目标倒计时' }),
        },
      },
      { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
      new Date('2026-12-26T09:00:00')
    );
    expect(delAct?.kind).toBe('delete_countdown');
    if (delAct?.kind === 'delete_countdown') {
      const res = executeProposedAction(delAct, makeStore(), makeStore);
      expect(res.ok).toBe(true);
      expect(collectCountdownWidgets(screens)).toHaveLength(0);
      expect(screens[0].layout[0].data.type).toBe('notepad');

      // 桌面没有任何倒数日小组件时，新增倒数日才创建新组件并初始化 dates[]
      const addFirstAct = parseToolCallToProposedAction(
        {
          id: 'cda-first',
          type: 'function',
          function: {
            name: 'add_countdown',
            arguments: JSON.stringify({
              title: '生日',
              targetDate: '2027-05-20',
              repeat: 'yearly',
            }),
          },
        },
        { ...mockSnapshot, countdownWidgets: collectCountdownWidgets(screens) },
        new Date('2026-12-26T09:00:00')
      );
      expect(addFirstAct?.kind).toBe('add_countdown');
      if (addFirstAct?.kind === 'add_countdown') {
        expect(addFirstAct.payload.targetRefId).toBeUndefined();
        const addFirstRes = executeProposedAction(addFirstAct, makeStore(), makeStore);
        expect(addFirstRes.ok).toBe(true);
        expect(collectCountdownWidgets(screens)).toHaveLength(1);
        expect(collectCountdownWidgets(screens)[0].data.dates).toHaveLength(1);
        expect(collectCountdownWidgets(screens)[0].data.dates?.[0]).toMatchObject({
          title: '生日',
          targetDate: '2027-05-20',
          repeat: 'yearly',
        });
        const undoFirst = revertProposedAction(addFirstRes.undoData, makeStore());
        expect(undoFirst.ok).toBe(true);
        expect(collectCountdownWidgets(screens)).toHaveLength(0);
      }

      const undo = revertProposedAction(res.undoData, makeStore());
      expect(undo.ok).toBe(true);
      expect(collectCountdownWidgets(screens)).toHaveLength(1);
      expect(screens[0].layout[0].data.type).toBe('stack');
    }
  });

  it('add_countdown 在提供全局 countdownItems store 时不创建桌面小组件并支持撤销', () => {
    const screens: Screen[] = [{ id: 'screen-1', name: 'Screen 1', layout: [] }];
    let countdownItems: Array<{
      id: string;
      title: string;
      targetDate: string;
      accentColor?: string;
      repeat?: 'none' | 'yearly';
    }> = [];
    let addWidgetCalls = 0;

    const makeGlobalStore = (): AiActionStoreDeps => ({
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      addCalendarEvent: vi.fn(() => ''),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => ''),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => ''),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => ''),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      screens,
      countdownItems,
      addItemToActiveScreen: () => {
        addWidgetCalls += 1;
        return true;
      },
      addCountdownItem: (item: {
        id?: string;
        title: string;
        targetDate: string;
        accentColor?: string;
        repeat?: 'none' | 'yearly';
      }) => {
        const id = item.id || 'cd_global_1';
        countdownItems = [...countdownItems, { ...item, id }];
        return id;
      },
      removeCountdownItem: (id: string) => {
        const target = countdownItems.find((d) => d.id === id) ?? null;
        countdownItems = countdownItems.filter((d) => d.id !== id);
        return target;
      },
      updateCountdownItem: (
        id: string,
        patch: Partial<{ title: string; targetDate: string; accentColor?: string; repeat?: 'none' | 'yearly' }>
      ) => {
        countdownItems = countdownItems.map((d) => (d.id === id ? { ...d, ...patch } : d));
      },
      restoreCountdownItem: (item: {
        id: string;
        title: string;
        targetDate: string;
        accentColor?: string;
        repeat?: 'none' | 'yearly';
      }) => {
        countdownItems = [...countdownItems, item];
      },
    });

    const res = executeProposedAction(
      {
        id: 'cd-global-act',
        kind: 'add_countdown',
        status: 'pending',
        payload: {
          mode: 'date',
          title: '新年第一场旅行',
          targetDate: '2027-02-14',
          durationSec: 1500,
          accentColor: '#ff2d55',
          repeat: 'none',
        },
      },
      makeGlobalStore(),
      makeGlobalStore
    );

    expect(res.ok).toBe(true);
    expect(addWidgetCalls).toBe(0);
    expect(screens[0].layout).toHaveLength(0);
    expect(countdownItems).toHaveLength(1);
    expect(countdownItems[0]).toMatchObject({
      id: 'cd_global_1',
      title: '新年第一场旅行',
      targetDate: '2027-02-14',
      accentColor: '#ff2d55',
      repeat: 'none',
    });

    const undoRes = revertProposedAction(res.undoData, makeGlobalStore());
    expect(undoRes.ok).toBe(true);
    expect(countdownItems).toHaveLength(0);
  });

  it('提供全局 countdownItems 时 query_countdowns 与 delete_countdown 仅针对全局目标日生效', () => {
    let countdownItems = [
      {
        id: 'cd_sf_1',
        title: '春节',
        targetDate: '2027-02-06',
        accentColor: '#ff3b30',
        repeat: 'none' as const,
      },
      {
        id: 'cd_sf_2',
        title: '春节',
        targetDate: '2027-02-06',
        accentColor: '#ff3b30',
        repeat: 'yearly' as const,
      },
    ];
    const screens: Screen[] = [
      {
        id: 'screen-1',
        name: 'Screen 1',
        layout: [
          {
            id: 'legacy-date-widget',
            position: { x: 0, y: 0, w: 2, h: 1 },
            data: {
              type: 'countdown',
              mode: 'date',
              title: '',
              targetDate: '2027-01-01',
              accentColor: '#007aff',
            },
          },
          {
            id: 'timer-1',
            position: { x: 2, y: 0, w: 2, h: 1 },
            data: {
              type: 'countdown',
              mode: 'timer',
              title: '专注番茄钟',
              durationSec: 1500,
              accentColor: '#007aff',
            },
          },
        ],
      },
    ];
    const snapshot = {
      ...mockSnapshot,
      countdownWidgets: collectCountdownWidgets(screens),
      countdownItems,
    };

    const queryResult = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'call-query-global',
          type: 'function',
          function: {
            name: 'query_countdowns',
            arguments: JSON.stringify({}),
          },
        },
        snapshot,
        new Date(2027, 0, 1, 12, 0, 0)
      )
    );
    expect(queryResult.count).toBe(3);
    expect(queryResult.carouselWidgetCount).toBe(1);
    expect(queryResult.countdowns.map((c: { title: string }) => c.title)).toEqual([
      '春节',
      '春节',
      '专注番茄钟',
    ]);
    expect(queryResult.countdowns[0].desktopDisplay).toBe('carousel');
    expect(queryResult.countdowns[1].desktopDisplay).toBe('carousel');

    const parsedDel = parseToolCallToProposedAction(
      {
        id: 'call-del-global',
        type: 'function',
        function: {
          name: 'delete_countdown',
          arguments: JSON.stringify({
            dateItemId: 'cd_sf_1',
            title: '春节',
          }),
        },
      },
      snapshot,
      new Date(2027, 0, 1, 12, 0, 0)
    );
    expect(parsedDel?.kind).toBe('delete_countdown');
    if (parsedDel?.kind !== 'delete_countdown') return;
    expect(parsedDel.payload.dateItemId).toBe('cd_sf_1');
    expect(parsedDel.payload.title).toBe('春节');

    const makeGlobalStore = (): AiActionStoreDeps => ({
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      addCalendarEvent: vi.fn(() => ''),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => ''),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => ''),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => ''),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      screens,
      countdownItems,
      removeCountdownItem: (id: string) => {
        const target = countdownItems.find((d) => d.id === id) ?? null;
        countdownItems = countdownItems.filter((d) => d.id !== id);
        return target;
      },
      restoreCountdownItem: (item: {
        id: string;
        title: string;
        targetDate: string;
        accentColor?: string;
        repeat?: 'none' | 'yearly';
      }) => {
        countdownItems = [
          ...countdownItems,
          {
            id: item.id,
            title: item.title,
            targetDate: item.targetDate,
            accentColor: item.accentColor || '#007aff',
            repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
          },
        ];
      },
    });

    const delRes = executeProposedAction(parsedDel, makeGlobalStore(), makeGlobalStore);
    expect(delRes.ok).toBe(true);
    expect(countdownItems).toHaveLength(1);
    expect(countdownItems[0].id).toBe('cd_sf_2');
    expect(screens[0].layout).toHaveLength(2);

    const undoRes = revertProposedAction(delRes.undoData, makeGlobalStore());
    expect(undoRes.ok).toBe(true);
    expect(countdownItems).toHaveLength(2);
  });

  it('支持 add_countdown(pinToDesktop) 与 pin_countdown_widget 创建独立固定倒数日小组件', () => {
    let countdownItems: Array<{
      id: string;
      title: string;
      targetDate: string;
      accentColor: string;
      repeat: 'none' | 'yearly';
    }> = [
      {
        id: 'cd_sf',
        title: '春节',
        targetDate: '2027-02-06',
        accentColor: '#ff3b30',
        repeat: 'yearly',
      },
      {
        id: 'cd_home',
        title: '回家',
        targetDate: '2027-01-07',
        accentColor: '#007aff',
        repeat: 'none',
      },
    ];
    const screens: Screen[] = [
      {
        id: 'screen-1',
        name: 'Screen 1',
        layout: [
          {
            id: 'carousel-1',
            position: { x: 0, y: 0, w: 2, h: 2 },
            data: {
              type: 'countdown',
              mode: 'date',
              title: '春节',
              targetDate: '2027-02-06',
              accentColor: '#007aff',
              autoCarousel: true,
            },
          },
        ],
      },
    ];
    const snapshot = {
      ...mockSnapshot,
      countdownWidgets: collectCountdownWidgets(screens),
      countdownItems,
    };

    const parsedPin = parseToolCallToProposedAction(
      {
        id: 'call-pin',
        type: 'function',
        function: {
          name: 'pin_countdown_widget',
          arguments: JSON.stringify({
            dateItemId: 'cd_home',
            title: '回家',
            width: 2,
            height: 2,
          }),
        },
      },
      snapshot,
      new Date(2027, 0, 1, 12, 0, 0)
    );
    expect(parsedPin?.kind).toBe('pin_countdown_widget');
    if (parsedPin?.kind !== 'pin_countdown_widget') return;

    const makePinStore = (): AiActionStoreDeps => ({
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      addCalendarEvent: vi.fn(() => ''),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => ''),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => ''),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => ''),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      screens,
      countdownItems,
      addItemToActiveScreen: (data, w = 2, h = 2) => {
        screens[0].layout.push({
          id: `pinned-${screens[0].layout.length}`,
          position: { x: 2, y: 0, w, h },
          data,
        });
        return true;
      },
      removeScreenItem: (screenId, itemId) => {
        const sc = screens.find((s) => s.id === screenId);
        if (sc) sc.layout = sc.layout.filter((it) => it.id !== itemId);
      },
      updateScreenItem: (screenId, itemId, patch) => {
        const sc = screens.find((s) => s.id === screenId);
        const it = sc?.layout.find((l) => l.id === itemId);
        if (it) {
          it.data = { ...it.data, ...patch } as Screen['layout'][number]['data'];
        }
      },
      addCountdownItem: (item) => {
        const id = item.id || 'cd_new_pinned';
        countdownItems = [
          ...countdownItems,
          {
            id,
            title: item.title,
            targetDate: item.targetDate,
            accentColor: item.accentColor || '#007aff',
            repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
          },
        ];
        return id;
      },
      removeCountdownItem: (id) => {
        const target = countdownItems.find((d) => d.id === id) ?? null;
        countdownItems = countdownItems.filter((d) => d.id !== id);
        screens.forEach((sc) => {
          sc.layout = sc.layout.filter(
            (it) => !(it.data.type === 'countdown' && it.data.pinnedDateId === id)
          );
        });
        return target;
      },
    });

    const pinRes = executeProposedAction(parsedPin, makePinStore(), makePinStore);
    expect(pinRes.ok).toBe(true);
    expect(screens[0].layout).toHaveLength(2);
    expect(screens[0].layout[0].data).toMatchObject({
      type: 'countdown',
      mode: 'date',
      excludedDateIds: ['cd_home'],
    });
    expect(screens[0].layout[1].position).toMatchObject({ w: 2, h: 2 });
    expect(screens[0].layout[1].data).toMatchObject({
      type: 'countdown',
      mode: 'date',
      pinnedDateId: 'cd_home',
    });

    const undoPin = revertProposedAction(pinRes.undoData, makePinStore());
    expect(undoPin.ok).toBe(true);
    expect(screens[0].layout).toHaveLength(1);
    expect(
      screens[0].layout[0].data.type === 'countdown'
        ? screens[0].layout[0].data.excludedDateIds
        : undefined
    ).toBeUndefined();

    // 若轮播中仅剩 1 项，提取时直接原地转换为独立固定小组件，不留空壳
    const onlyHomeItems = [countdownItems[1]];
    countdownItems = onlyHomeItems;
    const singlePinRes = executeProposedAction(parsedPin, makePinStore(), makePinStore);
    expect(singlePinRes.ok).toBe(true);
    expect(screens[0].layout).toHaveLength(1);
    expect(screens[0].layout[0].data).toMatchObject({
      type: 'countdown',
      mode: 'date',
      pinnedDateId: 'cd_home',
      autoCarousel: false,
    });
    const undoSingle = revertProposedAction(singlePinRes.undoData, makePinStore());
    expect(undoSingle.ok).toBe(true);
    expect(screens[0].layout[0].data).toMatchObject({
      type: 'countdown',
      mode: 'date',
      autoCarousel: true,
    });

    const parsedAddPin = parseToolCallToProposedAction(
      {
        id: 'call-add-pin',
        type: 'function',
        function: {
          name: 'add_countdown',
          arguments: JSON.stringify({
            title: '返校',
            mode: 'date',
            targetDate: '2027-03-01',
            pinToDesktop: true,
            width: 2,
            height: 2,
          }),
        },
      },
      snapshot,
      new Date(2027, 0, 1, 12, 0, 0)
    );
    expect(parsedAddPin?.kind).toBe('add_countdown');
    if (parsedAddPin?.kind !== 'add_countdown') return;
    expect(parsedAddPin.payload.pinToDesktop).toBe(true);
    expect(parsedAddPin.payload.targetRefId).toBeUndefined();

    const addPinRes = executeProposedAction(parsedAddPin, makePinStore(), makePinStore);
    expect(addPinRes.ok).toBe(true);
    expect(countdownItems).toHaveLength(2);
    expect(screens[0].layout).toHaveLength(2);
    expect(screens[0].layout[0].data).toMatchObject({
      type: 'countdown',
      mode: 'date',
      excludedDateIds: ['cd_new_pinned'],
    });
    expect(screens[0].layout[1].data).toMatchObject({
      type: 'countdown',
      mode: 'date',
      pinnedDateId: 'cd_new_pinned',
    });

    const undoAddPin = revertProposedAction(addPinRes.undoData, makePinStore());
    expect(undoAddPin.ok).toBe(true);
    expect(countdownItems).toHaveLength(1);
    expect(screens[0].layout).toHaveLength(1);
    expect(
      screens[0].layout[0].data.type === 'countdown'
        ? screens[0].layout[0].data.excludedDateIds
        : undefined
    ).toBeUndefined();
  });

  it('正确采集并查询 RSS 订阅、书签与屏幕使用时间', () => {
    const screens: Screen[] = [
      {
        id: 'screen-1',
        name: 'Screen 1',
        layout: [
          {
            id: 'rss-1',
            position: { x: 0, y: 0, w: 2, h: 1 },
            data: {
              type: 'rss',
              title: '少数派',
              feedUrl: 'https://sspai.com/feed',
              cachedItems: [
                { title: '如何高效管理新标签页', link: 'https://sspai.com/post/1' },
                { title: '年度效率工具盘点', link: 'https://sspai.com/post/2' },
              ],
            },
          },
          {
            id: 'bm-1',
            position: { x: 2, y: 0, w: 1, h: 1 },
            data: {
              type: 'bookmark',
              title: 'GitHub',
              url: 'https://github.com',
              icon: '',
              background: '#000',
              previewType: 'icon',
            },
          },
          {
            id: 'folder-1',
            position: { x: 3, y: 0, w: 1, h: 1 },
            data: {
              type: 'folder',
              title: '设计',
              items: [
                {
                  id: 'fbm-1',
                  data: {
                    type: 'bookmark',
                    title: 'Figma',
                    url: 'https://figma.com',
                    icon: '',
                    background: '#000',
                    previewType: 'icon',
                  },
                },
              ],
            },
          },
        ],
      },
    ];

    const rssWidgets = collectRssWidgets(screens);
    const bookmarks = collectBookmarkSummaries(screens, []);
    const screenTime = {
      hasPerm: true,
      totalVisits: 95,
      uniqueDomains: 18,
      deltaPercent: 12,
      topDomains: [{ domain: 'github.com', label: 'GitHub', count: 24 }],
    };

    const snap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      rssWidgets,
      bookmarks,
      screenTime,
    };

    const ctx = buildAssistantContextSnapshot(snap, fixedNow);
    expect(ctx).toContain('少数派');
    expect(ctx).toContain('书签总数：2 个');
    expect(ctx).toContain('共访问 95 次');

    const rssRes = JSON.parse(
      executeReadOnlyTool(
        { id: 'qr1', type: 'function', function: { name: 'query_rss', arguments: JSON.stringify({ keyword: '标签页' }) } },
        snap,
        fixedNow
      )
    ) as { count: number; feeds: Array<{ items: Array<{ title: string }> }> };
    expect(rssRes.count).toBe(1);
    expect(rssRes.feeds[0].items[0].title).toBe('如何高效管理新标签页');

    const bmRes = JSON.parse(
      executeReadOnlyTool(
        { id: 'qb1', type: 'function', function: { name: 'query_bookmarks', arguments: JSON.stringify({ keyword: '设计' }) } },
        snap,
        fixedNow
      )
    ) as { total: number; matchedCount: number; bookmarks: Array<{ title: string }> };
    expect(bmRes.total).toBe(2);
    expect(bmRes.matchedCount).toBe(1);
    expect(bmRes.bookmarks[0].title).toBe('Figma');

    const stRes = JSON.parse(
      executeReadOnlyTool(
        { id: 'qs1', type: 'function', function: { name: 'query_screen_time', arguments: '{}' } },
        snap,
        fixedNow
      )
    ) as { ok: boolean; totalVisits: number; topDomains: Array<{ domain: string }> };
    expect(stRes.ok).toBe(true);
    expect(stRes.totalVisits).toBe(95);
    expect(stRes.topDomains[0].domain).toBe('github.com');
  });

  it('buildProactiveContextSignals 仅在命中阈值时返回高价值信号并支持会话去重', () => {
    const calmNow = new Date('2026-12-21T10:00:00');
    const calmWeather: WeatherSnapshot = {
      location: '杭州',
      temp: '22',
      tempMax: '25',
      tempMin: '18',
      text: '晴',
      icon: '100',
      feelsLike: '22',
      humidity: '55',
      uvIndex: '4',
      aqi: '45',
      windScale: '2',
      sunrise: '06:50',
      sunset: '17:00',
      hourly: [],
      daily: [],
      updatedAt: calmNow.getTime(),
    };
    const calmSnap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      todos: [
        {
          id: 't-normal',
          title: '整理书签',
          text: '',
          listId: 'inbox',
          dueDate: '2026-12-28',
          priority: 'low',
          flagged: false,
          dateAdded: calmNow.getTime(),
        },
      ],
      calendarEvents: [],
      countdownWidgets: [
        {
          refId: 's1:cd-far',
          screenId: 's1',
          itemId: 'cd-far',
          data: {
            type: 'countdown',
            mode: 'date',
            title: '春节',
            targetDate: '2027-02-06',
            accentColor: '#007aff',
          },
        },
      ],
      weatherWidgets: [{ type: 'weather', locationMode: 'auto', cached: calmWeather }],
      screenTime: { hasPerm: true, totalVisits: 80, uniqueDomains: 12, deltaPercent: 90, topDomains: [] },
    };

    expect(buildProactiveContextSignals(calmSnap, calmNow)).toEqual([]);
    const calmCtx = buildAssistantContextSnapshot(calmSnap, calmNow);
    expect(calmCtx).toContain('当前无紧急或异常提醒');

    const eveningNow = new Date('2026-12-21T20:30:00');
    const urgentSnap: AiWorkspaceSnapshot = {
      ...calmSnap,
      calendarEvents: [
        {
          id: 'ev-soon',
          title: '产品评审会',
          calendarId: 'personal',
          startDate: '2026-12-21',
          endDate: '2026-12-21',
          allDay: false,
          startTime: '21:00',
          endTime: '22:00',
          repeat: 'none',
          notes: '',
          createdAt: calmNow.getTime(),
        },
      ],
      todos: [
        {
          id: 't-overdue',
          title: '提交报销单',
          text: '',
          listId: 'inbox',
          dueDate: '2026-12-20',
          priority: 'medium',
          flagged: false,
          dateAdded: calmNow.getTime(),
        },
        {
          id: 't-high',
          title: '发布公告',
          text: '',
          listId: 'inbox',
          dueDate: '2026-12-21',
          dueTime: '22:00',
          priority: 'high',
          flagged: false,
          dateAdded: calmNow.getTime(),
        },
      ],
      countdownWidgets: [
        {
          refId: 's1:cd-today',
          screenId: 's1',
          itemId: 'cd-today',
          data: {
            type: 'countdown',
            mode: 'date',
            title: '周年纪念',
            targetDate: '2026-12-21',
            accentColor: '#ff3b30',
          },
        },
      ],
      weatherWidgets: [
        {
          type: 'weather',
          locationMode: 'auto',
          cached: {
            ...calmWeather,
            text: '小雨',
            icon: '305',
            updatedAt: eveningNow.getTime(),
          },
        },
      ],
    };

    const topSignals = buildProactiveContextSignals(urgentSnap, eveningNow);
    expect(topSignals).toHaveLength(3);
    expect(topSignals.map((s) => s.category)).toEqual(['calendar', 'todo', 'countdown']);
    expect(topSignals[0].text).toContain('产品评审会');
    expect(topSignals[1].text).toContain('提交报销单');
    expect(topSignals[2].text).toContain('周年纪念');

    const dedupedSignals = buildProactiveContextSignals(urgentSnap, eveningNow, {
      assistantHistory: ['顺带提醒一下，你 21:00 有「产品评审会」，还有「提交报销单」逾期了。'],
    });
    expect(dedupedSignals.some((s) => s.text.includes('产品评审会'))).toBe(false);
    expect(dedupedSignals.some((s) => s.text.includes('提交报销单'))).toBe(false);
    expect(dedupedSignals[0].category).toBe('countdown');
    expect(dedupedSignals.some((s) => s.category === 'weather')).toBe(true);

    const urgentCtx = buildAssistantContextSnapshot(urgentSnap, eveningNow, {
      assistantHistory: ['之前提醒过你产品评审会和提交报销单。'],
    });
    expect(urgentCtx).toContain('主动提醒候选信号');
    expect(urgentCtx).toContain('周年纪念');
    expect(urgentCtx).not.toContain('[calendar] 日程「产品评审会」');

    const sysPrompt = buildAssistantStaticSystemPrompt();
    expect(sysPrompt).toContain('话题强相关');
    expect(sysPrompt).toContain('临界/异常');
    expect(sysPrompt).toContain('无关对话/单点操作');
    expect(sysPrompt).toContain('主动提醒候选信号');

    const chillySnap: AiWorkspaceSnapshot = {
      ...calmSnap,
      weatherWidgets: [
        {
          type: 'weather',
          locationMode: 'auto',
          cached: {
            ...calmWeather,
            temp: '5',
            tempMax: '12',
            tempMin: '2',
            updatedAt: calmNow.getTime(),
          },
        },
      ],
    };
    const chillySignals = buildProactiveContextSignals(chillySnap, calmNow);
    expect(chillySignals).toHaveLength(1);
    expect(chillySignals[0].category).toBe('weather');
    expect(chillySignals[0].text).toContain('5°C');
    expect(chillySignals[0].text).toContain('添衣保暖');

    const dryUvSnap: AiWorkspaceSnapshot = {
      ...calmSnap,
      weatherWidgets: [
        {
          type: 'weather',
          locationMode: 'auto',
          cached: {
            ...calmWeather,
            humidity: '28',
            uvIndex: '8',
            updatedAt: calmNow.getTime(),
          },
        },
      ],
    };
    const dayUvSignals = buildProactiveContextSignals(dryUvSnap, calmNow);
    expect(dayUvSignals).toHaveLength(1);
    expect(dayUvSignals[0].text).toContain('紫外线较强');

    const nightDrySignals = buildProactiveContextSignals(
      {
        ...dryUvSnap,
        weatherWidgets: [
          {
            type: 'weather',
            locationMode: 'auto',
            cached: {
              ...calmWeather,
              humidity: '28',
              uvIndex: '8',
              updatedAt: eveningNow.getTime(),
            },
          },
        ],
      },
      eveningNow
    );
    expect(nightDrySignals.some((s) => s.text.includes('空气偏干'))).toBe(true);
    expect(nightDrySignals.some((s) => s.text.includes('紫外线'))).toBe(false);
  });

  it('主动提醒与只读工具完整覆盖重复日程、隐藏日历过滤、多日期/周年倒数日及习惯自定义提醒时刻', () => {
    const mondayMorning = new Date('2026-12-28T09:30:00');
    const richSnap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      calendars: [
        { id: 'cal-work', name: '工作', color: 'orange', visible: true, createdAt: 1 },
        { id: 'cal-secret', name: '私密隐藏', color: 'purple', visible: false, createdAt: 2 },
      ],
      calendarEvents: [
        {
          id: 'ev-weekly',
          calendarId: 'cal-work',
          title: '研发周例会',
          startDate: '2026-12-14',
          endDate: '2026-12-14',
          allDay: false,
          startTime: '10:30',
          endTime: '11:30',
          repeat: 'weekly',
          notes: '',
          createdAt: 100,
        },
        {
          id: 'ev-hidden',
          calendarId: 'cal-secret',
          title: '隐藏牙医预约',
          startDate: '2026-12-28',
          endDate: '2026-12-28',
          allDay: false,
          startTime: '09:50',
          endTime: '10:30',
          repeat: 'none',
          notes: '',
          createdAt: 101,
        },
      ],
      countdownWidgets: [
        {
          refId: 's1:cd-multi',
          screenId: 's1',
          itemId: 'cd-multi',
          data: {
            type: 'countdown',
            mode: 'date',
            title: '重要纪念日',
            accentColor: '#007aff',
            targetDate: '2027-06-01',
            dates: [
              { id: 'd1', title: '夏季旅行', targetDate: '2027-06-01', repeat: 'none' },
              { id: 'd2', title: '妈妈生日', targetDate: '1992-12-29', repeat: 'yearly' },
            ],
          },
        },
      ],
      habits: [
        {
          id: 'h-morning',
          title: '晨间补水',
          description: '',
          icon: './static/images/habit-icons/16.png',
          color: '#007aff',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [0, 1, 2, 3, 4, 5, 6],
          monthDays: [1],
          reminders: [{ id: 'r1', hours: 8, minutes: 0 }],
          completedDates: [],
          createdAt: 100,
        },
        {
          id: 'h-sleep',
          title: '睡前冥想',
          description: '',
          icon: './static/images/habit-icons/22.png',
          color: '#633fff',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [0, 1, 2, 3, 4, 5, 6],
          monthDays: [1],
          reminders: [{ id: 'r2', hours: 22, minutes: 30 }],
          completedDates: [],
          createdAt: 101,
        },
        {
          id: 'h-weekend',
          title: '周末大扫除',
          description: '',
          icon: './static/images/habit-icons/26.png',
          color: '#34c759',
          timeframe: 'week',
          dayPeriod: 1,
          weekDays: [5, 6],
          monthDays: [1],
          reminders: [],
          completedDates: [],
          createdAt: 102,
        },
      ],
      todos: [
        {
          id: 't-today-overdue',
          title: '早间寄快递',
          text: '',
          listId: 'reminders-default',
          dueDate: '2026-12-28',
          dueTime: '08:45',
          priority: 'medium',
          flagged: false,
          dateAdded: 99,
        },
      ],
    };

    const signals = buildProactiveContextSignals(richSnap, mondayMorning, { maxTotal: 5 });
    expect(signals.some((s) => s.text.includes('研发周例会') && s.text.includes('60 分钟'))).toBe(true);
    expect(signals.some((s) => s.text.includes('早间寄快递') && s.text.includes('今日 08:45 截止'))).toBe(true);
    expect(signals.some((s) => s.text.includes('隐藏牙医预约'))).toBe(false);
    expect(signals.some((s) => s.text.includes('妈妈生日') && s.text.includes('就在明天'))).toBe(true);
    expect(signals.some((s) => s.text.includes('晨间补水') && s.text.includes('08:00'))).toBe(true);
    expect(signals.some((s) => s.text.includes('睡前冥想'))).toBe(false);

    // 20:00 时：22:30 的睡前冥想仍未到设定提醒时间，不应提前催促
    const evening8pm = new Date('2026-12-28T20:00:00');
    const eveningSignals = buildProactiveContextSignals(richSnap, evening8pm, { maxTotal: 5 });
    expect(eveningSignals.some((s) => s.text.includes('睡前冥想'))).toBe(false);

    // 23:05 时：已过 22:30 至少 30 分钟仍未打卡，纳入候选池
    const lateNight = new Date('2026-12-28T23:05:00');
    const lateSignals = buildProactiveContextSignals(richSnap, lateNight, {
      maxPerCategory: 3,
      maxTotal: 5,
    });
    expect(lateSignals.some((s) => s.text.includes('睡前冥想') && s.text.includes('22:30'))).toBe(true);

    // query_schedule 同步展开每周重复日程并排除隐藏日历分组
    const scheduleJson = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'qs-rep',
          type: 'function',
          function: {
            name: 'query_schedule',
            arguments: JSON.stringify({ startDate: '2026-12-28', endDate: '2026-12-29' }),
          },
        },
        richSnap,
        mondayMorning
      )
    ) as { calendarEvents: Array<{ title: string; startDate: string }> };
    expect(scheduleJson.calendarEvents).toHaveLength(1);
    expect(scheduleJson.calendarEvents[0]).toMatchObject({
      title: '研发周例会',
      startDate: '2026-12-28',
    });

    // query_countdowns 同步展开多日期与周年循环剩余天数
    const cdJson = JSON.parse(
      executeReadOnlyTool(
        { id: 'qcd-multi', type: 'function', function: { name: 'query_countdowns', arguments: '{}' } },
        richSnap,
        mondayMorning
      )
    ) as { count: number; countdowns: Array<{ title: string; daysLeft: number; repeat?: string }> };
    expect(cdJson.count).toBe(2);
    expect(cdJson.countdowns[0]).toMatchObject({
      title: '妈妈生日',
      daysLeft: 1,
      repeat: 'yearly',
    });

    // 快照中非今日排期的每周习惯标注「非今日排期」而非误导性「今日未打卡」
    const ctxText = buildAssistantContextSnapshot(richSnap, mondayMorning);
    expect(ctxText).toContain('周末大扫除 (非今日排期)');
    expect(ctxText).toContain('妈妈生日 (目标日期: 2026-12-29，每年重复，还有1天)');
  });

  it('高精度去重避免短标题闲聊误杀，并支持长标题口语化简称去重且防止序数串台', () => {
    const eveningNow = new Date('2026-12-28T20:30:00');
    const dedupSnap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      calendarEvents: [],
      todos: [
        {
          id: 't-q4',
          title: '提交第四季度财务预算审批表',
          text: '',
          listId: 'reminders-default',
          dueDate: '2026-12-26',
          priority: 'high',
          flagged: false,
          dateAdded: 100,
        },
      ],
      habits: [
        {
          id: 'h-short',
          title: '读书',
          description: '',
          icon: './static/images/habit-icons/23.png',
          color: '#007aff',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [0, 1, 2, 3, 4, 5, 6],
          monthDays: [1],
          reminders: [],
          completedDates: [],
          createdAt: 100,
        },
      ],
    };

    // 1. 历史回复仅为无关古诗闲聊出现「读书」，不应误杀短标题习惯提醒；
    //    历史回复提到「第三季度财务预算审批」，因序数特征不一致，不应串台误杀「第四季度」待办
    const notKilled = buildProactiveContextSignals(dedupSnap, eveningNow, {
      assistantHistory: [
        '古人云：读书破万卷，下笔如有神。',
        '顺带提醒一下，你的第三季度财务预算审批之前已经逾期了。',
      ],
    });
    expect(notKilled.some((s) => s.text.includes('读书'))).toBe(true);
    expect(notKilled.some((s) => s.text.includes('提交第四季度财务预算审批表'))).toBe(true);

    // 2. 历史回复在习惯语境中提及「读书」，且口语化简称「第四季度财务预算审批」逾期，应精准去重
    const properlyDeduped = buildProactiveContextSignals(dedupSnap, eveningNow, {
      assistantHistory: [
        '顺带一提，你今天的读书习惯还没打卡哦。',
        '另外提醒一下，你的第四季度财务预算审批已经逾期了，需要顺手帮你勾选吗？',
      ],
    });
    expect(properlyDeduped).toEqual([]);
  });

  it('会话级冷却节流阀在冷却期内静默普通信号，但豁免 30 分钟内即将开始的临期紧急日程', () => {
    const eveningNow = new Date('2026-12-28T20:40:00');
    const multiSignalSnap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      calendarEvents: [
        {
          id: 'ev-later',
          calendarId: 'cal-work',
          title: '跨国同步会',
          startDate: '2026-12-28',
          endDate: '2026-12-28',
          allDay: false,
          startTime: '22:10',
          endTime: '23:00',
          repeat: 'none',
          notes: '',
          createdAt: 100,
        },
      ],
      todos: [
        {
          id: 't-overdue',
          title: '续费服务器域名',
          text: '',
          listId: 'reminders-default',
          dueDate: '2026-12-27',
          priority: 'high',
          flagged: false,
          dateAdded: 100,
        },
      ],
    };

    // 上一轮刚发生过一次顺带轻推，开启 cooldownTurns: 3 后，90 分钟后的会议（priority 92）与逾期任务（priority 90）均被冷却静默
    const throttled = buildProactiveContextSignals(multiSignalSnap, eveningNow, {
      assistantHistory: ['这段代码已帮你优化好。顺带提醒一下，外面正在下小雨，出门记得带伞。'],
      cooldownTurns: 3,
      maxSessionMentions: 2,
    });
    expect(throttled).toEqual([]);

    // 若会议在 20 分钟后即将开始（priority 96 >= 95），则可穿透冷却阀紧急提醒
    const criticalSnap: AiWorkspaceSnapshot = {
      ...multiSignalSnap,
      calendarEvents: [
        {
          ...multiSignalSnap.calendarEvents[0],
          startTime: '21:00',
        },
      ],
    };
    const criticalAllowed = buildProactiveContextSignals(criticalSnap, eveningNow, {
      assistantHistory: ['这段代码已帮你优化好。顺带提醒一下，外面正在下小雨，出门记得带伞。'],
      cooldownTurns: 3,
      maxSessionMentions: 2,
    });
    expect(criticalAllowed).toHaveLength(1);
    expect(criticalAllowed[0].category).toBe('calendar');
    expect(criticalAllowed[0].text).toContain('跨国同步会');

    // 冷却窗口已滑过（间隔超过 3 轮普通回复）且未超过单会话上限时，恢复释放待办提醒
    const afterCooldown = buildProactiveContextSignals(multiSignalSnap, eveningNow, {
      assistantHistory: [
        '顺带提醒一下，外面正在下小雨。',
        '好的，这是第一段翻译结果。',
        '好的，这是第二段翻译结果。',
        '好的，这是第三段翻译结果。',
      ],
      cooldownTurns: 3,
      maxSessionMentions: 2,
    });
    expect(afterCooldown.length).toBeGreaterThan(0);
    expect(afterCooldown.some((s) => s.text.includes('续费服务器域名'))).toBe(true);
  });

  it('三档语境分流：日常寒暄保留分级轻推信号，纯工具问答折叠裸明细并仅放行临期紧急会议', async () => {
    expect(classifyUserQueryIntent('用 TypeScript 写一个二分查找函数')).toBe('utility');
    expect(classifyUserQueryIntent('帮我把这段英文翻译成中文：Ambient Intelligence')).toBe('utility');
    expect(classifyUserQueryIntent('嗨，刚忙完手头的工作')).toBe('casual');
    expect(classifyUserQueryIntent('今天有什么待办和日程？')).toBe('workspace');
    expect(isWorkspaceRelevantQuery('好的，帮我补上打卡吧', {
      previousAssistantText: '习惯「晚间阅读」今天还没打卡，需要顺手帮你补上吗？',
    })).toBe(true);
    expect(isWorkspaceRelevantQuery('识别一下这张图', { hasAttachments: true })).toBe(true);

    const eveningNow = new Date('2026-12-28T20:30:00');
    const testSnap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      todos: [
        {
          id: 't-ov',
          title: '买猫粮',
          text: '',
          listId: 'list-shop',
          dueDate: '2026-12-27',
          priority: 'high',
          flagged: false,
          dateAdded: 100,
        },
      ],
      calendarEvents: [
        {
          id: 'ev-1h',
          calendarId: 'cal-work',
          title: '上线复盘会',
          startDate: '2026-12-28',
          endDate: '2026-12-28',
          allDay: false,
          startTime: '21:30',
          endTime: '22:00',
          repeat: 'none',
          notes: '',
          createdAt: 100,
        },
      ],
    };

    // 1. 日常寒暄（casual）：折叠冗长平淡裸列表，但完整注入分级轻推信号（知会型 vs 可代办型）
    const casualCtx = buildAssistantContextSnapshot(testSnap, eveningNow, {
      userQuery: '呼，终于忙完手头这一段了',
    });
    expect(casualCtx).toContain('工作区记录概览：未完成待办 1 项、习惯 1 项');
    expect(casualCtx).not.toContain('当前未完成待办（最多显示15条）：');
    expect(casualCtx).not.toContain('[habit-1] 晚间阅读');
    expect(casualCtx).toContain(
      '[calendar] 日程「上线复盘会」将于 21:30 约 60 分钟后开始（纯知会信号，点到即止勿反问）'
    );
    expect(casualCtx).toContain(
      '[todo] 待办「买猫粮」已逾期（截止 2026-12-27）（可顺带半句轻问是否代办，严禁擅自生成操作卡片）'
    );

    // 2. 纯通用工具问答（utility）：不仅折叠裸列表，还将非 30 分钟内紧急信号一并静默，彻底杜绝技术问答结尾多嘴
    const utilityCtx = buildAssistantContextSnapshot(testSnap, eveningNow, {
      userQuery: '解释一下什么是闭包？',
    });
    expect(utilityCtx).toContain('工作区记录概览：');
    expect(utilityCtx).not.toContain('买猫粮');
    expect(utilityCtx).not.toContain('上线复盘会');
    expect(utilityCtx).toContain('当前无紧急或异常提醒');

    // 3. 纯通用工具问答遇到 20 分钟内即将开场的紧急会议（priority 96 >= 95）仍可穿透提醒
    const urgentMeetingCtx = buildAssistantContextSnapshot(
      {
        ...testSnap,
        calendarEvents: [{ ...testSnap.calendarEvents[0], startTime: '20:50' }],
      },
      eveningNow,
      { userQuery: '解释一下什么是闭包？' }
    );
    expect(urgentMeetingCtx).toContain('上线复盘会');
    expect(urgentMeetingCtx).not.toContain('买猫粮');

    // 4. runAiAssistantTurn 在无关编程提问时真实发送完全隔离了逾期待办干扰的折叠快照
    const sentBodies: Array<Record<string, unknown>> = [];
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '闭包是指函数能够访问其词法作用域。' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    vi.stubGlobal('fetch', mockFetch);
    try {
      const res = await runAiAssistantTurn({
        ai: { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o-mini' },
        history: [{ role: 'user', content: '用一句话解释 JavaScript 闭包' }],
        snapshot: mockSnapshot,
      });
      expect(res.ok).toBe(true);
      const sentMessages = sentBodies[0].messages as Array<{ role: string; content: string }>;
      expect(sentMessages[1].content).toContain('工作区记录概览：');
      expect(sentMessages[1].content).not.toContain('买牛奶');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('matchPresetBookmarkMeta 与 resolvePresetBookmarkIconSrc 正确匹配内置图标并兼容 webp 映射', () => {
    const gh = matchPresetBookmarkMeta('https://www.github.com/openai/openai-node');
    expect(gh.matched).toBe(true);
    expect(gh.icon).toBe('./static/images/bookmarks/github.webp');
    expect(gh.matchedTitle).toBe('GitHub');

    const gmail = matchPresetBookmarkMeta('https://mail.google.com/mail/u/0/');
    expect(gmail.matched).toBe(true);
    expect(resolvePresetBookmarkIconSrc(gmail.icon)).toBe('./static/images/bookmarks/gmail.webp');

    const unknown = matchPresetBookmarkMeta('https://example-unknown-site.dev/docs');
    expect(unknown.matched).toBe(false);
    expect(unknown.icon).toBeUndefined();
    expect(unknown.background).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('add_bookmark 解析拦截非法协议、支持去 emoji、自动匹配图标及重复检测', () => {
    const snapshotWithBookmarks: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      bookmarks: [
        {
          title: 'GitHub',
          url: 'https://github.com/',
          location: 'desktop',
          folderTitle: '开发',
        },
      ],
    };

    expect(
      parseToolCallToProposedAction(
        {
          id: 'bm-bad',
          type: 'function',
          function: {
            name: 'add_bookmark',
            arguments: JSON.stringify({ url: 'javascript:alert(1)', title: '恶意' }),
          },
        },
        snapshotWithBookmarks,
        fixedNow
      )
    ).toBeNull();

    const dupAction = parseToolCallToProposedAction(
      {
        id: 'bm-dup',
        type: 'function',
        function: {
          name: 'add_bookmark',
          arguments: JSON.stringify({ url: 'github.com', title: '代码 🚀' }),
        },
      },
      snapshotWithBookmarks,
      fixedNow
    );
    expect(dupAction?.kind).toBe('add_bookmark');
    if (dupAction?.kind === 'add_bookmark') {
      expect(dupAction.status).toBe('pending');
      expect(dupAction.payload.url).toBe('https://github.com');
      expect(dupAction.payload.title).toBe('代码');
      expect(dupAction.payload.target).toBe('desktop');
      expect(dupAction.payload.icon).toBe('./static/images/bookmarks/github.webp');
      expect(dupAction.payload.duplicateLocation).toBe('桌面 · 开发');
    }

    const fallback = extractFallbackActionsFromText(
      '已整理好：\n```tabos-actions\n[{"name":"add_bookmark","arguments":{"url":"https://www.bilibili.com","target":"dock"}}]\n```'
    );
    expect(fallback.toolCalls).toHaveLength(1);
    expect(fallback.toolCalls[0].function.name).toBe('add_bookmark');
  });

  it('add_bookmark 确认后写入桌面或 Dock 并支持一键撤销，Dock 已满时返回失败', () => {
    const screens: Screen[] = [{ id: 's1', name: 'Screen 1', layout: [] }];
    const dock: Array<{ id: string; data: { type: 'bookmark'; title: string; url: string; background: string; previewType: 'icon' } }> = [];
    let seq = 1;

    const makeStore = (dockFull = false): AiActionStoreDeps => ({
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      screens,
      dock: dock as unknown as AiActionStoreDeps['dock'],
      addCalendarEvent: vi.fn(() => 'ev'),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => 't'),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => 'n'),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => 'h'),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      addItemToActiveScreen: vi.fn((data) => {
        screens[0].layout.push({
          id: `item_${seq++}`,
          position: { x: 0, y: 0, w: 1, h: 1 },
          data,
        });
        return true;
      }),
      removeScreenItem: vi.fn((screenId, itemId) => {
        const sc = screens.find((s) => s.id === screenId);
        if (sc) sc.layout = sc.layout.filter((it) => it.id !== itemId);
      }),
      addBookmarkToDock: vi.fn((data) => {
        if (dockFull) return false;
        dock.push({
          id: `dock_${seq++}`,
          data: data as (typeof dock)[number]['data'],
        });
        return true;
      }),
      removeDockItem: vi.fn((dockId) => {
        const idx = dock.findIndex((d) => d.id === dockId);
        if (idx >= 0) dock.splice(idx, 1);
      }),
    });

    const store = makeStore(false);
    const deskRes = executeProposedAction(
      {
        id: 'act-bm-1',
        kind: 'add_bookmark',
        status: 'pending',
        payload: {
          title: 'GitHub',
          url: 'https://github.com',
          target: 'desktop',
          previewType: 'icon',
          icon: './static/images/bookmarks/github.webp',
          iconBg: '#040000',
          background: '#202429',
        },
      },
      store,
      () => store
    );
    expect(deskRes.ok).toBe(true);
    expect(screens[0].layout).toHaveLength(1);
    expect(deskRes.undoData?.type).toBe('remove_created_bookmark');

    const undoDesk = revertProposedAction(deskRes.undoData, store);
    expect(undoDesk.ok).toBe(true);
    expect(screens[0].layout).toHaveLength(0);

    const dockRes = executeProposedAction(
      {
        id: 'act-bm-2',
        kind: 'add_bookmark',
        status: 'pending',
        payload: {
          title: 'B站',
          url: 'https://www.bilibili.com',
          target: 'dock',
          previewType: 'text',
          background: '#fb7299',
        },
      },
      store,
      () => store
    );
    expect(dockRes.ok).toBe(true);
    expect(dock).toHaveLength(1);
    expect(dockRes.undoData?.type).toBe('remove_created_dock_bookmark');

    const undoDock = revertProposedAction(dockRes.undoData, store);
    expect(undoDock.ok).toBe(true);
    expect(dock).toHaveLength(0);

    const fullStore = makeStore(true);
    const fullRes = executeProposedAction(
      {
        id: 'act-bm-3',
        kind: 'add_bookmark',
        status: 'pending',
        payload: {
          title: 'B站',
          url: 'https://www.bilibili.com',
          target: 'dock',
          previewType: 'icon',
          background: '#fb7299',
        },
      },
      fullStore,
      () => fullStore
    );
    expect(fullRes.ok).toBe(false);
    expect(fullRes.error).toContain('Dock');

    const containAction = parseToolCallToProposedAction(
      {
        id: 'bm-fit',
        type: 'function',
        function: {
          name: 'add_bookmark',
          arguments: JSON.stringify({
            url: 'https://dash.cocoduck.live',
            iconFit: 'contain',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(containAction?.kind).toBe('add_bookmark');
    if (containAction?.kind === 'add_bookmark') {
      expect(containAction.payload.iconFit).toBe('contain');
      const fitRes = executeProposedAction(containAction, store, () => store);
      expect(fitRes.ok).toBe(true);
      const created = screens[0].layout[screens[0].layout.length - 1];
      if (created.data.type === 'bookmark') {
        expect(created.data.iconFit).toBe('contain');
      }
    }

    const defaultFitAction = parseToolCallToProposedAction(
      {
        id: 'bm-fit-default',
        type: 'function',
        function: {
          name: 'add_bookmark',
          arguments: JSON.stringify({ url: 'https://dash.cocoduck.live' }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(defaultFitAction?.kind).toBe('add_bookmark');
    if (defaultFitAction?.kind === 'add_bookmark') {
      expect(defaultFitAction.payload.iconFit).toBe('cover');
    }
  });

  it('delete_bookmark 支持按屏号/refId 精确匹配桌面、文件夹及 Dock 书签并支持撤销', () => {
    const screens: Screen[] = [
      { id: 's1', name: 'Screen 1', layout: [] },
      { id: 's2', name: 'Screen 2', layout: [] },
      {
        id: 's3',
        name: 'Screen 3',
        layout: [
          {
            id: 'bm-coco',
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: {
              type: 'bookmark',
              title: 'dash.cocoduck.live',
              url: 'https://dash.cocoduck.live/user',
              background: '#f5f500',
              previewType: 'icon',
              iconFit: 'cover',
            },
          },
          {
            id: 'folder-dev',
            position: { x: 1, y: 0, w: 1, h: 1 },
            data: {
              type: 'folder',
              title: '开发',
              items: [
                {
                  id: 'fbm-gh',
                  data: {
                    type: 'bookmark',
                    title: 'GitHub',
                    url: 'https://github.com',
                    background: '#202429',
                    previewType: 'icon',
                  },
                },
                {
                  id: 'fbm-gl',
                  data: {
                    type: 'bookmark',
                    title: 'GitLab',
                    url: 'https://gitlab.com',
                    background: '#e24329',
                    previewType: 'icon',
                  },
                },
              ],
            },
          },
        ],
      },
    ];
    const dock = [
      {
        id: 'dock-bili',
        data: {
          type: 'bookmark' as const,
          title: 'B站',
          url: 'https://www.bilibili.com',
          background: '#fb7299',
          previewType: 'icon' as const,
        },
      },
    ];

    const summaries = collectBookmarkSummaries(screens, dock);
    const snapWithBm: AiWorkspaceSnapshot = { ...mockSnapshot, bookmarks: summaries };

    const qRes = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'qb-1',
          type: 'function',
          function: { name: 'query_bookmarks', arguments: JSON.stringify({ keyword: 'cocoduck' }) },
        },
        snapWithBm,
        fixedNow
      )
    ) as { bookmarks: Array<{ refId?: string; screenIndex?: number; url: string }> };
    expect(qRes.bookmarks[0].refId).toBe('s:s3:bm-coco');
    expect(qRes.bookmarks[0].screenIndex).toBe(3);

    const parsedDesk = parseToolCallToProposedAction(
      {
        id: 'del-1',
        type: 'function',
        function: {
          name: 'delete_bookmark',
          arguments: JSON.stringify({ title: 'cocoduck', screenIndex: 3 }),
        },
      },
      snapWithBm,
      fixedNow
    );
    expect(parsedDesk?.kind).toBe('delete_bookmark');

    const store: AiActionStoreDeps = {
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      screens,
      dock: dock as unknown as AiActionStoreDeps['dock'],
      addCalendarEvent: vi.fn(() => 'ev'),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => 't'),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => 'n'),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => 'h'),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      removeScreenItem: vi.fn((screenId, itemId) => {
        const sc = screens.find((s) => s.id === screenId);
        if (sc) sc.layout = sc.layout.filter((it) => it.id !== itemId);
      }),
      commitGridLayout: vi.fn((screenId, layout) => {
        const sc = screens.find((s) => s.id === screenId);
        if (sc) sc.layout = layout;
      }),
      removeBookmarkFromFolder: vi.fn((_loc, folderId, bmId) => {
        const sc = screens.find((s) => s.id === 's3');
        if (!sc) return;
        sc.layout = sc.layout.map((it) => {
          if (it.id !== folderId || it.data.type !== 'folder') return it;
          const remaining = it.data.items.filter((sub) => sub.id !== bmId);
          return remaining.length === 1
            ? { ...it, data: remaining[0].data }
            : { ...it, data: { ...it.data, items: remaining } };
        });
      }),
      removeDockItem: vi.fn((dockId) => {
        const idx = dock.findIndex((d) => d.id === dockId);
        if (idx >= 0) dock.splice(idx, 1);
      }),
      addBookmarkToDock: vi.fn((data) => {
        dock.push({ id: 'dock-restored', data: data as (typeof dock)[number]['data'] });
        return true;
      }),
    };

    const execDesk = executeProposedAction(parsedDesk!, store, () => store);
    expect(execDesk.ok).toBe(true);
    expect(screens[2].layout.some((it) => it.id === 'bm-coco')).toBe(false);
    expect(revertProposedAction(execDesk.undoData, store).ok).toBe(true);
    expect(screens[2].layout.some((it) => it.id === 'bm-coco')).toBe(true);

    const parsedFolder = parseToolCallToProposedAction(
      {
        id: 'del-2',
        type: 'function',
        function: {
          name: 'delete_bookmark',
          arguments: JSON.stringify({ refId: 'sf:s3:folder-dev:fbm-gh' }),
        },
      },
      snapWithBm,
      fixedNow
    );
    const execFolder = executeProposedAction(parsedFolder!, store, () => store);
    expect(execFolder.ok).toBe(true);
    expect(screens[2].layout.find((it) => it.id === 'folder-dev')?.data.type).toBe('bookmark');
    expect(revertProposedAction(execFolder.undoData, store).ok).toBe(true);
    const restoredFolder = screens[2].layout.find((it) => it.id === 'folder-dev');
    expect(restoredFolder?.data.type).toBe('folder');
    if (restoredFolder?.data.type === 'folder') {
      expect(restoredFolder.data.items).toHaveLength(2);
    }

    const parsedDock = parseToolCallToProposedAction(
      {
        id: 'del-3',
        type: 'function',
        function: {
          name: 'delete_bookmark',
          arguments: JSON.stringify({ title: 'B站', location: 'dock' }),
        },
      },
      snapWithBm,
      fixedNow
    );
    const execDock = executeProposedAction(parsedDock!, store, () => store);
    expect(execDock.ok).toBe(true);
    expect(dock).toHaveLength(0);
    expect(revertProposedAction(execDock.undoData, store).ok).toBe(true);
    expect(dock).toHaveLength(1);
  });

  it('query_browser_bookmarks 与 create_bookmark_folder 支持去重、勾选写入及一键撤销', async () => {
    const rawBrowserRes = await executeReadOnlyToolAsync(
      {
        id: 'qbb-1',
        type: 'function',
        function: { name: 'query_browser_bookmarks', arguments: JSON.stringify({ keyword: 'design' }) },
      },
      mockSnapshot,
      fixedNow
    );
    const parsedBrowserRes = JSON.parse(rawBrowserRes) as { ok: boolean; reason: string };
    expect(parsedBrowserRes.ok).toBe(false);
    expect(parsedBrowserRes.reason).toBe('not_extension');

    const folderAction = parseToolCallToProposedAction(
      {
        id: 'cbf-1',
        type: 'function',
        function: {
          name: 'create_bookmark_folder',
          arguments: JSON.stringify({
            title: '设计工具 🎨',
            bookmarks: [
              { title: 'Figma', url: 'https://www.figma.com' },
              { title: 'Figma 重复', url: 'https://www.figma.com/' },
              { title: '危险协议', url: 'javascript:alert(1)' },
              { title: 'Unsplash', url: 'https://unsplash.com' },
            ],
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(folderAction?.kind).toBe('create_bookmark_folder');
    if (folderAction?.kind !== 'create_bookmark_folder') return;
    expect(folderAction.payload.title).toBe('设计工具');
    expect(folderAction.payload.items).toHaveLength(2);
    expect(folderAction.payload.items[0].icon).toBe('./static/images/bookmarks/figma.svg');

    const screens: Screen[] = [{ id: 's1', name: 'Screen 1', layout: [] }];
    const dock: Array<{ id: string; data: unknown }> = [];
    let seq = 1;
    const store: AiActionStoreDeps = {
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
      screens,
      dock: dock as unknown as AiActionStoreDeps['dock'],
      addCalendarEvent: vi.fn(() => 'ev'),
      removeCalendarEvent: vi.fn(),
      restoreCalendarEvents: vi.fn(),
      addTodo: vi.fn(() => 't'),
      updateTodo: vi.fn(),
      completeTodo: vi.fn(),
      uncompleteTodo: vi.fn(),
      removeTodo: vi.fn(),
      removeTodoHistory: vi.fn(),
      restoreTodos: vi.fn(),
      restoreTodoHistoryItem: vi.fn(),
      addNote: vi.fn(() => 'n'),
      removeNote: vi.fn(),
      restoreNotes: vi.fn(),
      addHabit: vi.fn(() => 'h'),
      removeHabit: vi.fn(),
      restoreHabits: vi.fn(),
      toggleHabitCheckIn: vi.fn(),
      addItemToActiveScreen: vi.fn((data) => {
        screens[0].layout.push({
          id: `item_${seq++}`,
          position: { x: 0, y: 0, w: 1, h: 1 },
          data,
        });
        return true;
      }),
      removeScreenItem: vi.fn((screenId, itemId) => {
        const sc = screens.find((s) => s.id === screenId);
        if (sc) sc.layout = sc.layout.filter((it) => it.id !== itemId);
      }),
      addBookmarkToDock: vi.fn((data) => {
        dock.push({ id: `dock_${seq++}`, data });
        return true;
      }),
      removeDockItem: vi.fn((dockId) => {
        const idx = dock.findIndex((d) => d.id === dockId);
        if (idx >= 0) dock.splice(idx, 1);
      }),
    };

    const execFolder = executeProposedAction(folderAction, store, () => store);
    expect(execFolder.ok).toBe(true);
    expect(screens[0].layout).toHaveLength(1);
    expect(screens[0].layout[0].data.type).toBe('folder');
    if (screens[0].layout[0].data.type === 'folder') {
      expect(screens[0].layout[0].data.items).toHaveLength(2);
    }
    expect(revertProposedAction(execFolder.undoData, store).ok).toBe(true);
    expect(screens[0].layout).toHaveLength(0);

    const noneSelected = executeProposedAction(
      {
        ...folderAction,
        payload: {
          ...folderAction.payload,
          items: folderAction.payload.items.map((it) => ({ ...it, selected: false })),
        },
      },
      store,
      () => store
    );
    expect(noneSelected.ok).toBe(false);

    const oneSelected = executeProposedAction(
      {
        ...folderAction,
        payload: {
          ...folderAction.payload,
          target: 'dock',
          items: folderAction.payload.items.map((it, idx) => ({ ...it, selected: idx === 0 })),
        },
      },
      store,
      () => store
    );
    expect(oneSelected.ok).toBe(true);
    expect(dock).toHaveLength(1);
    expect((dock[0].data as { type: string }).type).toBe('bookmark');
    expect(revertProposedAction(oneSelected.undoData, store).ok).toBe(true);
    expect(dock).toHaveLength(0);
  });

  it('runAiAssistantTurn 在 query_browser_bookmarks 缺少权限时自动附带 request_browser_permission 卡片', async () => {
    const prevChrome = (globalThis as Record<string, unknown>).chrome;
    (globalThis as Record<string, unknown>).chrome = {
      runtime: { id: 'test-ext-id' },
      permissions: {
        contains: vi.fn(async (query: { permissions?: string[]; origins?: string[] }) => {
          if (query.origins?.length) return true;
          return false;
        }),
      },
    };

    let callCount = 0;
    const mockFetch = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 'tc_bm_perm',
                      type: 'function',
                      function: {
                        name: 'query_browser_bookmarks',
                        arguments: '{}',
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '请点击下方授权按钮后我就能读取你的收藏夹啦。' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    try {
      const res = await runAiAssistantTurn({
        ai: { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o-mini' },
        history: [{ role: 'user', content: '能读取到我的收藏夹吗？' }],
        snapshot: mockSnapshot,
      });
      expect(res.ok).toBe(true);
      expect(res.actions).toHaveLength(1);
      expect(res.actions[0].kind).toBe('request_browser_permission');
      if (res.actions[0].kind === 'request_browser_permission') {
        expect(res.actions[0].payload.permission).toBe('bookmarks');
        expect(res.actions[0].status).toBe('pending');
      }
    } finally {
      vi.unstubAllGlobals();
      if (prevChrome === undefined) {
        delete (globalThis as Record<string, unknown>).chrome;
      } else {
        (globalThis as Record<string, unknown>).chrome = prevChrome;
      }
    }
  });

  it('collectLibrarySummaries 与 query_library 支持检索自定义分组与预设标签并保留外观', () => {
    const libraryEntries = collectLibrarySummaries(
      [
        {
          id: 'lib-1',
          category: 'grp-design',
          createdAt: 1,
          data: {
            type: 'bookmark',
            title: '设计灵感库',
            url: 'https://design.example.com/',
            background: '#123456',
            iconBg: '#abcdef',
            icon: 'https://design.example.com/custom.png',
            previewType: 'icon',
            iconFit: 'contain',
          },
        },
      ],
      [{ id: 'grp-design', title: '我的设计', createdAt: 1 }],
      'zh-CN'
    );

    const snapshotWithLib: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      libraryEntries,
    };

    const queryRes = JSON.parse(
      executeReadOnlyTool(
        {
          id: 'tc_lib',
          type: 'function',
          function: {
            name: 'query_library',
            arguments: JSON.stringify({ category: '我的设计' }),
          },
        },
        snapshotWithLib,
        fixedNow
      )
    );

    expect(queryRes.matchedCount).toBe(1);
    expect(queryRes.entries[0]).toMatchObject({
      title: '设计灵感库',
      url: 'https://design.example.com/',
      categoryId: 'grp-design',
      categoryTitle: '我的设计',
      source: 'custom',
    });

    const addAction = parseToolCallToProposedAction(
      {
        id: 'tc_add_from_lib',
        type: 'function',
        function: {
          name: 'add_bookmark',
          arguments: JSON.stringify({ url: 'https://design.example.com/' }),
        },
      },
      snapshotWithLib,
      fixedNow
    );
    expect(addAction?.kind).toBe('add_bookmark');
    if (addAction?.kind === 'add_bookmark') {
      expect(addAction.payload).toMatchObject({
        title: '设计灵感库',
        background: '#123456',
        iconBg: '#abcdef',
        icon: 'https://design.example.com/custom.png',
        iconFit: 'contain',
      });
    }

    const folderAction = parseToolCallToProposedAction(
      {
        id: 'tc_folder_from_lib',
        type: 'function',
        function: {
          name: 'create_bookmark_folder',
          arguments: JSON.stringify({
            title: '我的设计',
            bookmarks: [{ url: 'https://design.example.com/' }],
          }),
        },
      },
      snapshotWithLib,
      fixedNow
    );
    expect(folderAction?.kind).toBe('create_bookmark_folder');
    if (folderAction?.kind === 'create_bookmark_folder') {
      expect(folderAction.payload.items[0]).toMatchObject({
        title: '设计灵感库',
        background: '#123456',
        iconBg: '#abcdef',
        icon: 'https://design.example.com/custom.png',
        iconFit: 'contain',
      });
    }

    const contextText = buildAssistantContextSnapshot(snapshotWithLib, fixedNow, {
      userQuery: '把资源库里的设计标签放到桌面',
    });
    expect(contextText).toContain('资源库（App Library）概览');
  });

  it('supports enhanced query_todos filters, rich fields, and context summary tags', async () => {
    const richSnapshot: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      todoLists: [
        { id: 'list-1', name: '提醒事项', color: '#007aff', icon: 'list', createdAt: 0 },
        { id: 'list-work', name: '工作', color: '#ff9500', icon: 'briefcase', createdAt: 1 },
      ],
      todos: [
        {
          id: 'td-overdue',
          title: '提交周报',
          listId: 'list-work',
          dueDate: '2026-12-18',
          priority: 'high',
          flagged: true,
          repeat: 'weekly',
          icon: 'briefcase',
          dateAdded: 1,
        },
        {
          id: 'td-child',
          title: '补数据截图',
          listId: 'list-work',
          parentId: 'td-overdue',
          dateAdded: 2,
        },
        {
          id: 'td-future',
          title: '买咖啡豆',
          listId: 'list-1',
          dueDate: '2026-12-25',
          priority: 'low',
          icon: 'cart',
          dateAdded: 3,
        },
      ],
    };

    const overdueRes = JSON.parse(
      await executeReadOnlyTool(
        {
          id: 'q1',
          type: 'function',
          function: {
            name: 'query_todos',
            arguments: JSON.stringify({ view: 'overdue', priority: 'high' }),
          },
        },
        richSnapshot,
        fixedNow
      )
    );
    expect(overdueRes.count).toBe(1);
    expect(overdueRes.todos[0]).toMatchObject({
      id: 'td-overdue',
      listId: 'list-work',
      isOverdue: true,
      childCount: 1,
      repeat: 'weekly',
      icon: 'briefcase',
    });
    expect(overdueRes.lists).toHaveLength(2);
    expect(overdueRes.counts.smart.flagged).toBe(1);

    const ctx = buildAssistantContextSnapshot(richSnapshot, fixedNow, {
      userQuery: '帮我看看今天的待办',
    });
    expect(ctx).toContain('清单:工作');
    expect(ctx).toContain('优先级:high');
    expect(ctx).toContain('旗标');
    expect(ctx).toContain('子任务(父:td-overdue)');
  });

  it('parses, executes, and reverts update_todo, subtask add_todo, batch ops, list CRUD, and history cleanup', () => {
    const lists: TodoList[] = [
      { id: 'list-1', name: '提醒事项', color: '#007aff', icon: 'list', createdAt: 0 },
      { id: 'list-work', name: '工作', color: '#ff9500', icon: 'briefcase', createdAt: 1 },
    ];
    let todos: TodoItem[] = [
      {
        id: 't1',
        title: '买牛奶',
        text: '',
        listId: 'list-1',
        dueDate: '2026-12-18',
        priority: 'none',
        flagged: false,
        repeat: 'none',
        dateAdded: 1,
      },
      {
        id: 't2',
        title: '发邮件',
        text: '',
        listId: 'list-work',
        dueDate: '2026-12-18',
        priority: 'medium',
        flagged: false,
        repeat: 'none',
        dateAdded: 2,
      },
    ];
    let history: TodoItem[] = [
      { id: 'h1', title: '旧任务A', listId: 'list-work', dateAdded: 1, dateCompleted: 100 },
      { id: 'h2', title: '旧任务B', listId: 'list-1', dateAdded: 2, dateCompleted: 200 },
    ];
    let todoLists: TodoList[] = [...lists];

    const fakeStore: Parameters<typeof executeProposedAction>[1] = {
      get todos() {
        return todos;
      },
      get todosHistory() {
        return history;
      },
      get todoLists() {
        return todoLists;
      },
      notes: [],
      habits: [],
      calendarEvents: [],
      addCalendarEvent: () => '',
      removeCalendarEvent: () => {},
      restoreCalendarEvents: () => {},
      addTodo: (title, text = '', options) => {
        const id = `new_${Date.now()}_${todos.length}`;
        todos = [
          {
            id,
            title,
            text,
            listId: options?.listId ?? 'list-1',
            parentId: options?.parentId,
            icon: options?.icon,
            dueDate: options?.dueDate,
            dueTime: options?.dueTime,
            priority: options?.priority ?? 'none',
            flagged: options?.flagged ?? false,
            repeat: options?.repeat ?? 'none',
            dateAdded: Date.now(),
          },
          ...todos,
        ];
        return id;
      },
      updateTodo: (id, patch) => {
        todos = todos.map((t) => (t.id === id ? { ...t, ...patch } : t));
      },
      completeTodo: (id) => {
        const found = todos.find((t) => t.id === id);
        if (!found) return;
        todos = todos.filter((t) => t.id !== id);
        history = [{ ...found, dateCompleted: Date.now() }, ...history];
      },
      uncompleteTodo: () => {},
      removeTodo: (id) => {
        todos = todos.filter((t) => t.id !== id && t.parentId !== id);
      },
      restoreTodos: (items) => {
        todos = [...items, ...todos];
      },
      restoreTodoHistoryItem: (item) => {
        history = [item, ...history];
      },
      removeTodoHistory: (id) => {
        history = history.filter((h) => h.id !== id);
      },
      clearTodoHistory: (listId) => {
        history = listId ? history.filter((h) => h.listId !== listId) : [];
      },
      addTodoList: (name, color = '#007aff', icon = 'list') => {
        const id = `list_${todoLists.length + 1}`;
        todoLists = [...todoLists, { id, name, color, icon, createdAt: Date.now() }];
        return id;
      },
      editTodoList: (id, patch) => {
        todoLists = todoLists.map((l) => (l.id === id ? { ...l, ...patch } : l));
      },
      removeTodoList: (id) => {
        if (todoLists.length <= 1) return;
        todoLists = todoLists.filter((l) => l.id !== id);
        const fallbackId = todoLists[0].id;
        todos = todos.map((t) => (t.listId === id ? { ...t, listId: fallbackId } : t));
        history = history.map((h) => (h.listId === id ? { ...h, listId: fallbackId } : h));
      },
      restoreTodoListSnapshot: (snap) => {
        todoLists = [...todoLists, snap.list];
        const todoMap = new Map(snap.todoListIds.map((e) => [e.id, e.listId]));
        const histMap = new Map(snap.historyListIds.map((e) => [e.id, e.listId]));
        todos = todos.map((t) => (todoMap.has(t.id) ? { ...t, listId: todoMap.get(t.id) } : t));
        history = history.map((h) => (histMap.has(h.id) ? { ...h, listId: histMap.get(h.id) } : h));
      },
      addNote: () => '',
      removeNote: () => {},
      restoreNotes: () => {},
      addHabit: () => '',
      removeHabit: () => {},
      restoreHabits: () => {},
      toggleHabitCheckIn: () => {},
    };

    const snap: AiWorkspaceSnapshot = {
      ...mockSnapshot,
      todoLists,
      todos,
      todosHistory: history,
    };

    const subtaskAction = parseToolCallToProposedAction(
      {
        id: 'st1',
        type: 'function',
        function: {
          name: 'add_todo',
          arguments: JSON.stringify({ title: '买燕麦奶', parentId: 't1' }),
        },
      },
      snap,
      fixedNow
    );
    expect(subtaskAction?.kind).toBe('add_todo');
    if (subtaskAction?.kind === 'add_todo') {
      expect(subtaskAction.payload.parentId).toBe('t1');
      expect(subtaskAction.payload.parentTitle).toBe('买牛奶');
    }

    const updAction = parseToolCallToProposedAction(
      {
        id: 'u1',
        type: 'function',
        function: {
          name: 'update_todo',
          arguments: JSON.stringify({
            todoId: 't1',
            dueDate: '2026-12-25',
            priority: 'high',
            flagged: true,
            icon: 'cart',
          }),
        },
      },
      snap,
      fixedNow
    );
    expect(updAction?.kind).toBe('update_todo');
    const updExec = executeProposedAction(updAction!, fakeStore);
    expect(updExec.ok).toBe(true);
    expect(todos.find((t) => t.id === 't1')).toMatchObject({
      dueDate: '2026-12-25',
      priority: 'high',
      flagged: true,
      icon: 'cart',
    });
    expect(revertProposedAction(updExec.undoData, fakeStore).ok).toBe(true);
    expect(todos.find((t) => t.id === 't1')).toMatchObject({
      dueDate: '2026-12-18',
      priority: 'none',
      flagged: false,
    });

    const batchUpd = parseToolCallToProposedAction(
      {
        id: 'bu1',
        type: 'function',
        function: {
          name: 'batch_update_todos',
          arguments: JSON.stringify({ todoIds: ['t1', 't2'], dueDate: '2026-12-26' }),
        },
      },
      snap,
      fixedNow
    );
    expect(batchUpd?.kind).toBe('batch_update_todos');
    const batchUpdExec = executeProposedAction(batchUpd!, fakeStore);
    expect(batchUpdExec.ok).toBe(true);
    expect(todos.every((t) => t.dueDate === '2026-12-26')).toBe(true);
    expect(revertProposedAction(batchUpdExec.undoData, fakeStore).ok).toBe(true);
    expect(todos.every((t) => t.dueDate === '2026-12-18')).toBe(true);

    const delList = parseToolCallToProposedAction(
      {
        id: 'dl1',
        type: 'function',
        function: {
          name: 'delete_todo_list',
          arguments: JSON.stringify({ listId: 'list-work' }),
        },
      },
      { ...snap, todoLists, todos, todosHistory: history },
      fixedNow
    );
    expect(delList?.kind).toBe('delete_todo_list');
    expect(isDeleteProposedAction(delList!)).toBe(true);
    const delListExec = executeProposedAction(delList!, fakeStore);
    expect(delListExec.ok).toBe(true);
    expect(todoLists.some((l) => l.id === 'list-work')).toBe(false);
    expect(revertProposedAction(delListExec.undoData, fakeStore).ok).toBe(true);
    expect(todoLists.some((l) => l.id === 'list-work')).toBe(true);

    const clrHist = parseToolCallToProposedAction(
      {
        id: 'ch1',
        type: 'function',
        function: {
          name: 'clear_todo_history',
          arguments: JSON.stringify({ listId: 'list-work' }),
        },
      },
      { ...snap, todoLists, todos, todosHistory: history },
      fixedNow
    );
    expect(clrHist?.kind).toBe('clear_todo_history');
    expect(isDeleteProposedAction(clrHist!)).toBe(true);
    const clrExec = executeProposedAction(clrHist!, fakeStore);
    expect(clrExec.ok).toBe(true);
    expect(history).toHaveLength(1);
    expect(revertProposedAction(clrExec.undoData, fakeStore).ok).toBe(true);
    expect(history).toHaveLength(2);
  });

  it('解析 subscribe_calendar 并安全校验协议与撤销逻辑', () => {
    const fixedNow = new Date(2026, 11, 30, 15, 0, 0);

    const invalidAct = parseToolCallToProposedAction(
      {
        id: 'tc_sub_bad',
        type: 'function',
        function: {
          name: 'subscribe_calendar',
          arguments: JSON.stringify({ url: 'javascript:alert(1)' }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(invalidAct).toBeNull();

    const validAct = parseToolCallToProposedAction(
      {
        id: 'tc_sub_ok',
        type: 'function',
        function: {
          name: 'subscribe_calendar',
          arguments: JSON.stringify({
            url: 'webcal://cdn.jsdelivr.net/npm/chinese-days/dist/holidays.ics',
            name: '中国节假日',
          }),
        },
      },
      mockSnapshot,
      fixedNow
    );
    expect(validAct?.kind).toBe('subscribe_calendar');
    if (validAct?.kind === 'subscribe_calendar') {
      expect(validAct.payload.url).toBe(
        'https://cdn.jsdelivr.net/npm/chinese-days/dist/holidays.ics'
      );
      expect(validAct.payload.name).toBe('中国节假日');
      expect(validAct.payload.color).toBe('purple');
    }

    const removedIds: string[] = [];
    const syncRes = executeProposedAction(validAct!, {
      todos: [],
      todosHistory: [],
      notes: [],
      habits: [],
      calendarEvents: [],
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
      removeCalendar: (id) => {
        removedIds.push(id);
      },
    });
    expect(syncRes.ok).toBe(false);

    const undoRes = revertProposedAction(
      { type: 'remove_created_calendar', id: 'cal-sub-1' },
      {
        todos: [],
        todosHistory: [],
        notes: [],
        habits: [],
        calendarEvents: [],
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
        removeCalendar: (id) => {
          removedIds.push(id);
        },
      }
    );
    expect(undoRes.ok).toBe(true);
    expect(removedIds).toEqual(['cal-sub-1']);
  });
});
