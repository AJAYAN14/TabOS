import { describe, expect, it } from 'vitest';
import { buildDynamicQuickPrompts } from '../aiQuickPrompts';
import { zh } from '../../i18n/locales/zh';
import { en } from '../../i18n/locales/en';
import type { CalendarGroup, HabitItem, NoteItem, TodoItem } from '../../types';
import type { AiChatSession } from '../../platform/aiSessions';

const baseCalendars: CalendarGroup[] = [
  { id: 'cal-personal', name: '个人', color: 'blue', visible: true, createdAt: 0 },
  { id: 'cal-hidden', name: '隐藏', color: 'purple', visible: false, createdAt: 1 },
];

function emptyBase(lang: 'zh-CN' | 'en' = 'zh-CN') {
  return {
    calendars: baseCalendars,
    calendarEvents: [],
    todos: [] as TodoItem[],
    habits: [] as HabitItem[],
    notes: [] as NoteItem[],
    sessions: [] as AiChatSession[],
    lang,
    t: lang === 'en' ? en : zh,
  };
}

describe('buildDynamicQuickPrompts', () => {
  it('returns four distinct categories and varies by day segment and weekend when data is empty', () => {
    const wedMorning = buildDynamicQuickPrompts({
      ...emptyBase(),
      now: new Date(2026, 11, 23, 9, 0),
    });
    const wedEvening = buildDynamicQuickPrompts({
      ...emptyBase(),
      now: new Date(2026, 11, 23, 21, 0),
    });
    const satAfternoon = buildDynamicQuickPrompts({
      ...emptyBase(),
      now: new Date(2026, 11, 26, 14, 0),
    });

    for (const list of [wedMorning, wedEvening, satAfternoon]) {
      expect(list).toHaveLength(4);
      expect(new Set(list.map((i) => i.category))).toEqual(
        new Set(['calendar', 'todo', 'note', 'habit'])
      );
      for (const item of list) {
        expect(item.prompt.length).toBeGreaterThan(0);
        expect(item.tag.length).toBeGreaterThan(0);
        expect(item.prompt).not.toMatch(/\{[a-zA-Z]+\}/);
      }
    }

    expect(wedMorning.map((i) => i.prompt)).not.toEqual(wedEvening.map((i) => i.prompt));
    expect(wedEvening.map((i) => i.prompt)).not.toEqual(satAfternoon.map((i) => i.prompt));
  });

  it('references visible today or tomorrow events and ignores hidden calendars', () => {
    const now = new Date(2026, 11, 23, 9, 0);
    const hiddenOnly = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      calendarEvents: [
        {
          id: 'ev-hidden',
          calendarId: 'cal-hidden',
          title: '不应出现的日程',
          startDate: '2026-12-23',
          endDate: '2026-12-23',
          allDay: false,
          startTime: '10:00',
          endTime: '11:00',
          createdAt: 1,
        },
      ],
    });
    expect(hiddenOnly[0].prompt).not.toContain('不应出现的日程');
    expect(hiddenOnly[0].tag).toBe(zh.aiAssistantActionCalendar);

    const todayMulti = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      calendarEvents: [
        {
          id: 'ev-1',
          calendarId: 'cal-personal',
          title: '产品评审会',
          startDate: '2026-12-23',
          endDate: '2026-12-23',
          allDay: false,
          startTime: '10:00',
          endTime: '11:00',
          createdAt: 1,
        },
        {
          id: 'ev-2',
          calendarId: 'cal-personal',
          title: '设计走查',
          startDate: '2026-12-23',
          endDate: '2026-12-23',
          allDay: false,
          startTime: '15:00',
          endTime: '16:00',
          createdAt: 2,
        },
      ],
    });
    expect(todayMulti[0].tag).toBe(zh.aiQuickTagViewCalendar);
    expect(todayMulti[0].prompt).toContain('2');
    expect(todayMulti[0].prompt).toContain('产品评审会');

    const tomorrowSingle = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      calendarEvents: [
        {
          id: 'ev-tmr',
          calendarId: 'cal-personal',
          title: '牙医复查',
          startDate: '2026-12-24',
          endDate: '2026-12-24',
          allDay: false,
          startTime: '14:00',
          endTime: '15:00',
          createdAt: 3,
        },
      ],
    });
    expect(tomorrowSingle[0].tag).toBe(zh.aiQuickTagViewCalendar);
    expect(tomorrowSingle[0].prompt).toContain('牙医复查');
  });

  it('prioritizes overdue todos over due-today and focused todos while ignoring subtasks and completed items', () => {
    const now = new Date(2026, 11, 23, 15, 0);
    const items = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      todos: [
        {
          id: 't-done',
          title: '已完成事项',
          dueDate: '2026-12-20',
          dateAdded: 1,
          dateCompleted: 2,
        },
        {
          id: 't-overdue',
          title: '报销发票',
          dueDate: '2026-12-21',
          dateAdded: 3,
        },
        {
          id: 't-subtask',
          title: '子任务',
          parentId: 't-overdue',
          dueDate: '2026-12-20',
          dateAdded: 4,
        },
        {
          id: 't-today',
          title: '提交周报',
          dueDate: '2026-12-23',
          dueTime: '20:00',
          dateAdded: 5,
        },
      ],
    });

    const todoItem = items.find((i) => i.category === 'todo');
    expect(todoItem?.tag).toBe(zh.aiQuickTagReviewTodos);
    expect(todoItem?.id).toBe('todo-overdue');
    expect(todoItem?.prompt).toContain('报销发票');
    expect(todoItem?.prompt).not.toContain('子任务');
    expect(todoItem?.prompt).not.toContain('已完成事项');
  });

  it('picks the latest non-empty note first line and truncates long titles safely', () => {
    const now = new Date(2026, 11, 23, 15, 0);
    const items = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      notes: [
        { id: 'n-empty', text: '   \n\t  ', dateAdded: 500, dateModified: 600 },
        { id: 'n-old', text: '旧便签内容', dateAdded: 100, dateModified: 100 },
        {
          id: 'n-new',
          text: '\n整理下季度产品路线图与重点用户反馈汇总表🚀✨\n第二行详情',
          dateAdded: 200,
          dateModified: 300,
        },
      ],
    });

    const noteItem = items.find((i) => i.category === 'note');
    expect(noteItem?.tag).toBe(zh.aiQuickTagTidyNote);
    expect(noteItem?.prompt).toContain('整理下季度产品路线图');
    expect(noteItem?.prompt).toContain('…');
    expect(noteItem?.prompt).not.toContain('第二行详情');
    expect(noteItem?.prompt).not.toContain('旧便签内容');
  });

  it('handles pending scheduled habits, completed scheduled habits, and unscheduled habits', () => {
    const now = new Date(2026, 11, 23, 15, 0); // Wednesday (mondayBasedDow = 2)
    const pendingHabits = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      habits: [
        {
          id: 'h-1',
          title: '晚间阅读',
          description: '',
          icon: './static/images/habit-icons/1.png',
          color: '#34c759',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [],
          monthDays: [],
          reminders: [],
          completedDates: [],
          createdAt: now.getTime() - 86_400_000,
        },
      ],
    });
    const pendingItem = pendingHabits.find((i) => i.category === 'habit');
    expect(pendingItem?.tag).toBe(zh.aiQuickTagCheckinHabit);
    expect(pendingItem?.prompt).toContain('晚间阅读');

    const completedHabits = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      habits: [
        {
          id: 'h-1',
          title: '晚间阅读',
          description: '',
          icon: './static/images/habit-icons/1.png',
          color: '#34c759',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [],
          monthDays: [],
          reminders: [],
          completedDates: ['2026-12-23'],
          createdAt: now.getTime() - 86_400_000,
        },
      ],
    });
    const doneItem = completedHabits.find((i) => i.category === 'habit');
    expect(doneItem?.tag).toBe(zh.aiQuickTagHabitProgress);
    expect(doneItem?.id).toBe('habit-done-all');

    const unscheduledHabits = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      habits: [
        {
          id: 'h-2',
          title: '周末慢跑',
          description: '',
          icon: './static/images/habit-icons/2.png',
          color: '#ff9500',
          timeframe: 'week',
          dayPeriod: 1,
          weekDays: [5],
          monthDays: [],
          reminders: [],
          completedDates: [],
          createdAt: now.getTime() - 86_400_000,
        },
      ],
    });
    const unscheduledItem = unscheduledHabits.find((i) => i.category === 'habit');
    expect(unscheduledItem?.tag).toBe(zh.aiQuickTagHabitProgress);
    expect(unscheduledItem?.id).toBe('habit-overview');
    expect(unscheduledItem?.prompt).toContain('周末慢跑');
  });

  it('avoids recently sent prompts from history sessions and supports seed rotation', () => {
    const now = new Date(2026, 11, 23, 9, 0);
    const first = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      seed: 0,
    });
    const rotated = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      seed: 1,
    });
    expect(rotated[0].prompt).not.toBe(first[0].prompt);

    const sessions: AiChatSession[] = [
      {
        id: 's-1',
        title: first[0].prompt,
        createdAt: 1,
        updatedAt: 1,
        messages: [{ id: 'm-1', role: 'user', content: first[0].prompt, createdAt: 1 }],
      },
    ];
    const deduped = buildDynamicQuickPrompts({
      ...emptyBase(),
      now,
      sessions,
      seed: 0,
    });
    expect(deduped[0].prompt).not.toBe(first[0].prompt);
    expect(deduped[1].prompt).toBe(first[1].prompt);
  });

  it('renders clean English copy with no unresolved placeholders', () => {
    const now = new Date(2026, 11, 23, 10, 0);
    const list = buildDynamicQuickPrompts({
      ...emptyBase('en'),
      now,
      calendarEvents: [
        {
          id: 'ev-1',
          calendarId: 'cal-personal',
          title: 'Design sync',
          startDate: '2026-12-23',
          endDate: '2026-12-23',
          allDay: false,
          startTime: '11:00',
          endTime: '12:00',
          createdAt: 1,
        },
      ],
      todos: [
        { id: 't-1', title: 'Buy coffee beans', dueDate: '2026-12-23', dateAdded: 1 },
        { id: 't-2', title: 'Send deck', dueDate: '2026-12-23', dateAdded: 2 },
      ],
      notes: [{ id: 'n-1', text: 'Quarterly review ideas', dateAdded: 1, dateModified: 1 }],
      habits: [
        {
          id: 'h-1',
          title: 'Evening reading',
          description: '',
          icon: './static/images/habit-icons/1.png',
          color: '#34c759',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [],
          monthDays: [],
          reminders: [],
          completedDates: [],
          createdAt: 1,
        },
      ],
    });

    expect(list).toHaveLength(4);
    for (const item of list) {
      expect(item.prompt).not.toMatch(/\{[a-zA-Z]+\}/);
      expect(item.prompt.length).toBeGreaterThan(0);
    }
    expect(list[0].prompt).toContain('Design sync');
    expect(list[1].prompt).toContain('2 tasks due today');
    expect(list[2].prompt).toContain('Quarterly review ideas');
    expect(list[3].prompt).toContain('Evening reading');

    const enMultiHabit = buildDynamicQuickPrompts({
      ...emptyBase('en'),
      now,
      todos: [
        { id: 't-1', title: 'Read docs', dateAdded: 1 },
        { id: 't-2', title: 'Write summary', dateAdded: 2 },
      ],
      habits: [
        {
          id: 'h-1',
          title: 'Evening reading',
          description: '',
          icon: './static/images/habit-icons/1.png',
          color: '#34c759',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [],
          monthDays: [],
          reminders: [],
          completedDates: [],
          createdAt: 1,
        },
        {
          id: 'h-2',
          title: 'Walk',
          description: '',
          icon: './static/images/habit-icons/2.png',
          color: '#007aff',
          timeframe: 'day',
          dayPeriod: 1,
          weekDays: [],
          monthDays: [],
          reminders: [],
          completedDates: [],
          createdAt: 2,
        },
      ],
    });
    expect(enMultiHabit[1].prompt).toContain('2 tasks');
    expect(enMultiHabit[1].prompt).not.toContain('and 2 tasks');
    expect(enMultiHabit[3].prompt).toContain('2 habits due today');
    expect(enMultiHabit[3].prompt).not.toContain('and my 2 habits');
  });
});
