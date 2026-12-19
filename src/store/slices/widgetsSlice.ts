import type { TodoItem, TodoList } from '../../types';
import { DEFAULT_TODO_LIST_ID } from '../../engine/todo';
import { uid } from './persistence';
import type { CommitFn, WidgetsSlice } from './types';

export function createWidgetsSlice(commit: CommitFn): WidgetsSlice {
  return {
    addTodo: (title, text = '', options) => {
      const trimmed = title.trim();
      if (!trimmed) return '';
      const id = uid('todo');
      commit((s) => {
        const fallbackListId = s.todoLists[0]?.id ?? DEFAULT_TODO_LIST_ID;
        const item: TodoItem = {
          id,
          title: trimmed,
          text: text.trim(),
          listId: options?.listId || fallbackListId,
          dueDate: options?.dueDate || undefined,
          dueTime: options?.dueTime || undefined,
          flagged: options?.flagged ?? false,
          priority: options?.priority ?? 'none',
          dateAdded: Date.now(),
        };
        return { todos: [item, ...s.todos] };
      });
      return id;
    },

    editTodo: (id, title, text) =>
      commit((s) => ({
        todos: s.todos.map((t) =>
          t.id === id ? { ...t, title, ...(text !== undefined ? { text } : {}) } : t
        ),
      })),

    updateTodo: (id, patch) =>
      commit((s) => ({
        todos: s.todos.map((t) => {
          if (t.id !== id) return t;
          const nextTitle =
            patch.title !== undefined ? patch.title.trim() || t.title : t.title;
          return {
            ...t,
            ...patch,
            title: nextTitle,
          };
        }),
      })),

    completeTodo: (id) =>
      commit((s) => {
        const found = s.todos.find((t) => t.id === id);
        if (!found) return {};
        return {
          todos: s.todos.filter((t) => t.id !== id),
          todosHistory: [{ ...found, dateCompleted: Date.now() }, ...s.todosHistory],
        };
      }),

    uncompleteTodo: (id) =>
      commit((s) => {
        const found = s.todosHistory.find((t) => t.id === id);
        if (!found) return {};
        const { dateCompleted: _dc, ...rest } = found;
        return {
          todosHistory: s.todosHistory.filter((t) => t.id !== id),
          todos: [rest, ...s.todos],
        };
      }),

    removeTodo: (id) =>
      commit((s) => ({
        todos: s.todos.filter((t) => t.id !== id),
      })),

    removeTodoHistory: (id) =>
      commit((s) => ({
        todosHistory: s.todosHistory.filter((t) => t.id !== id),
      })),

    clearTodoHistory: () =>
      commit(() => ({
        todosHistory: [],
      })),

    reorderTodos: (fromId, toId) =>
      commit((s) => {
        if (fromId === toId) return {};
        const fromIdx = s.todos.findIndex((t) => t.id === fromId);
        const toIdx = s.todos.findIndex((t) => t.id === toId);
        if (fromIdx === -1 || toIdx === -1) return {};
        const next = [...s.todos];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { todos: next };
      }),

    addTodoList: (name, color = '#007aff', icon = 'list') => {
      const trimmed = name.trim();
      if (!trimmed) return '';
      const id = uid('todolist');
      commit((s) => {
        const nextList: TodoList = {
          id,
          name: trimmed,
          color,
          icon,
          createdAt: Date.now(),
        };
        return { todoLists: [...s.todoLists, nextList] };
      });
      return id;
    },

    editTodoList: (id, patch) =>
      commit((s) => ({
        todoLists: s.todoLists.map((l) => {
          if (l.id !== id) return l;
          return {
            ...l,
            ...patch,
            name: patch.name !== undefined ? patch.name.trim() || l.name : l.name,
          };
        }),
      })),

    removeTodoList: (id) =>
      commit((s) => {
        if (s.todoLists.length <= 1) return {};
        const remaining = s.todoLists.filter((l) => l.id !== id);
        if (remaining.length === s.todoLists.length) return {};
        const fallbackId = remaining[0].id;
        return {
          todoLists: remaining,
          todos: s.todos.map((t) => (t.listId === id ? { ...t, listId: fallbackId } : t)),
          todosHistory: s.todosHistory.map((t) =>
            t.listId === id ? { ...t, listId: fallbackId } : t
          ),
          screens: s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((item) => {
              if (
                item.data.type === 'todo' &&
                item.data.filterMode === 'list' &&
                item.data.listId === id
              ) {
                return {
                  ...item,
                  data: { ...item.data, filterMode: 'smart', smartView: 'all', listId: undefined },
                };
              }
              if (item.data.type === 'stack') {
                return {
                  ...item,
                  data: {
                    ...item.data,
                    items: item.data.items.map((sub) =>
                      sub.type === 'todo' && sub.filterMode === 'list' && sub.listId === id
                        ? {
                            ...sub,
                            filterMode: 'smart' as const,
                            smartView: 'all' as const,
                            listId: undefined,
                          }
                        : sub
                    ),
                  },
                };
              }
              return item;
            }),
          })),
        };
      }),

    addNote: (text = '') => {
      const id = uid('note');
      commit((s) => ({
        notes: [{ id, text, dateAdded: Date.now() }, ...s.notes],
      }));
      return id;
    },

    editNote: (id, text) =>
      commit((s) => ({
        notes: s.notes.map((n) => (n.id === id ? { ...n, text } : n)),
      })),

    removeNote: (id) =>
      commit((s) => ({
        notes: s.notes.filter((n) => n.id !== id),
      })),

    addHabit: (habit) =>
      commit((s) => ({
        habits: [
          ...s.habits,
          {
            ...habit,
            id: uid('habit'),
            repeatFrom: habit.repeatFrom ?? Date.now(),
            createdAt: Date.now(),
          },
        ],
      })),

    editHabit: (id, patch) =>
      commit((s) => ({
        habits: s.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)),
      })),

    removeHabit: (id) =>
      commit((s) => ({
        habits: s.habits.filter((h) => h.id !== id),
      })),

    reorderHabits: (fromId, toId) =>
      commit((s) => {
        if (fromId === toId) return {};
        const fromIdx = s.habits.findIndex((h) => h.id === fromId);
        const toIdx = s.habits.findIndex((h) => h.id === toId);
        if (fromIdx === -1 || toIdx === -1) return {};
        const next = [...s.habits];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { habits: next };
      }),

    toggleHabitCheckIn: (id, dateKey) =>
      commit((s) => ({
        habits: s.habits.map((h) => {
          if (h.id !== id) return h;
          const prev = Array.isArray(h.completedDates) ? h.completedDates : [];
          const exists = prev.includes(dateKey);
          const next = exists
            ? prev.filter((d) => d !== dateKey)
            : [...prev.slice(-89), dateKey];
          return { ...h, completedDates: next };
        }),
      })),

    addLoadedImage: (img) =>
      commit((s) => ({
        loadedImages: [img, ...s.loadedImages],
      })),

    editLoadedImage: (id, patch) =>
      commit((s) => ({
        loadedImages: s.loadedImages.map((img) => (img.id === id ? { ...img, ...patch } : img)),
      })),

    removeLoadedImage: (id) =>
      commit((s) => ({
        loadedImages: s.loadedImages.filter((img) => img.id !== id),
      })),
  };
}
