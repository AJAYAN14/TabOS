import type { TodoItem } from '../../types';
import { uid } from './persistence';
import type { CommitFn, WidgetsSlice } from './types';

export function createWidgetsSlice(commit: CommitFn): WidgetsSlice {
  return {
    addTodo: (title, text = '') =>
      commit((s) => {
        const trimmed = title.trim();
        if (!trimmed) return {};
        const item: TodoItem = {
          id: uid('todo'),
          title: trimmed,
          text: text.trim(),
          dateAdded: Date.now(),
        };
        return { todos: [item, ...s.todos] };
      }),

    editTodo: (id, title, text) =>
      commit((s) => ({
        todos: s.todos.map((t) =>
          t.id === id ? { ...t, title, ...(text !== undefined ? { text } : {}) } : t
        ),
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
