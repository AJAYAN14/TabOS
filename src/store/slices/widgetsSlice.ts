import type {
  AiQuotaAccountConfig,
  CalendarColorId,
  CalendarEvent,
  CalendarGroup,
  CountdownDateItem,
  NoteFolder,
  SavedWeatherCity,
  TodoItem,
  TodoList,
  TodoWidgetData,
} from '../../types';
import { CALENDAR_COLORS, DEFAULT_CALENDAR_ID } from '../../engine/calendar';
import { buildNextUsageStats } from '../../utils/spotlightRecommendations';
import {
  advanceTodoDueDate,
  DEFAULT_TODO_LIST_ID,
  getLocalDateKey,
  resolveItemListId,
  resolveRepeatAnchorDay,
  TODO_LIST_ICONS,
} from '../../engine/todo';
import {
  AI_QUOTA_MAX_INTERVAL_MINUTES,
  AI_QUOTA_MIN_INTERVAL_MINUTES,
  createDefaultAiQuotaSettings,
} from '../../engine/aiQuota';
import {
  DEFAULT_NOTE_FOLDER_ID,
  MAX_SEARCH_HISTORY,
  cleanupEmptyScreens,
  uid,
} from './persistence';
import type { CommitFn, WidgetsSlice } from './types';

export function createWidgetsSlice(commit: CommitFn): WidgetsSlice {
  return {
    addTodo: (title, text = '', options) => {
      const trimmed = title.trim();
      if (!trimmed) return '';
      const id = uid('todo');
      commit((s) => {
        const fallbackListId = s.todoLists[0]?.id ?? DEFAULT_TODO_LIST_ID;
        const parentItem = options?.parentId
          ? s.todos.find((t) => t.id === options.parentId && !t.parentId)
          : undefined;
        const resolvedListId = parentItem
          ? resolveItemListId(parentItem, s.todoLists)
          : options?.listId || fallbackListId;
        const repeat =
          options?.repeat && options.repeat !== 'none' ? options.repeat : 'none';
        const dueDate =
          options?.dueDate || (repeat !== 'none' ? getLocalDateKey() : undefined);
        const repeatAnchorDay = resolveRepeatAnchorDay(
          dueDate,
          repeat,
          options?.repeatAnchorDay
        );

        const now = Date.now();
        const item: TodoItem = {
          id,
          title: trimmed,
          text: text.trim(),
          listId: resolvedListId,
          parentId: parentItem?.id,
          ...(options?.icon && TODO_LIST_ICONS.includes(options.icon)
            ? { icon: options.icon }
            : {}),
          ...(options?.color && /^#[0-9a-fA-F]{6}$/.test(options.color)
            ? { color: options.color.toLowerCase() }
            : {}),
          dueDate,
          dueTime: dueDate ? options?.dueTime || undefined : undefined,
          flagged: options?.flagged ?? false,
          priority: options?.priority ?? 'none',
          repeat,
          repeatAnchorDay,
          dateAdded: now,
          updatedAt: now,
        };

        if (parentItem) {
          let insertAfterIdx = s.todos.findIndex((t) => t.id === parentItem.id);
          for (let i = 0; i < s.todos.length; i++) {
            if (s.todos[i].parentId === parentItem.id) {
              insertAfterIdx = i;
            }
          }
          const next = [...s.todos];
          next.splice(insertAfterIdx + 1, 0, item);
          return { todos: next };
        }

        return { todos: [item, ...s.todos] };
      });
      return id;
    },

    editTodo: (id, title, text) =>
      commit((s) => {
        const now = Date.now();
        return {
          todos: s.todos.map((t) =>
            t.id === id
              ? { ...t, title, ...(text !== undefined ? { text } : {}), updatedAt: now }
              : t
          ),
        };
      }),

    updateTodo: (id, patch) =>
      commit((s) => {
        const target = s.todos.find((t) => t.id === id);
        if (!target) return {};

        let resolvedParentId =
          'parentId' in patch ? patch.parentId : target.parentId;
        if (resolvedParentId) {
          const hasChildren = s.todos.some((c) => c.parentId === id);
          const candidateParent = s.todos.find((p) => p.id === resolvedParentId);
          if (
            resolvedParentId === id ||
            hasChildren ||
            !candidateParent ||
            Boolean(candidateParent.parentId)
          ) {
            resolvedParentId = target.parentId;
          }
        }

        const parentObj = resolvedParentId
          ? s.todos.find((p) => p.id === resolvedParentId)
          : undefined;

        const nextListId = parentObj
          ? resolveItemListId(parentObj, s.todoLists)
          : patch.listId !== undefined
          ? patch.listId
          : target.listId;

        const dueDateCleared = 'dueDate' in patch && !patch.dueDate;
        let nextRepeat =
          patch.repeat !== undefined ? patch.repeat : target.repeat ?? 'none';
        let nextDueDate =
          'dueDate' in patch ? patch.dueDate : target.dueDate;

        if (dueDateCleared && patch.repeat === undefined) {
          nextRepeat = 'none';
        } else if (nextRepeat !== 'none' && !nextDueDate) {
          nextDueDate = getLocalDateKey();
        }

        const dueDateManuallyChanged =
          'dueDate' in patch && patch.dueDate !== target.dueDate;
        const nextAnchorDay = resolveRepeatAnchorDay(
          nextDueDate,
          nextRepeat,
          dueDateManuallyChanged
            ? patch.repeatAnchorDay
            : patch.repeatAnchorDay ?? target.repeatAnchorDay
        );

        const nextTitle =
          patch.title !== undefined
            ? patch.title.trim() || target.title
            : target.title;

        const listChangedOnParent =
          !resolvedParentId &&
          nextListId !== undefined &&
          nextListId !== target.listId;

        const now = Date.now();
        return {
          todos: s.todos.map((t) => {
            if (t.id === id) {
              return {
                ...t,
                ...patch,
                title: nextTitle,
                parentId: resolvedParentId,
                listId: nextListId,
                dueDate: nextDueDate,
                dueTime: nextDueDate
                  ? 'dueTime' in patch
                    ? patch.dueTime
                    : t.dueTime
                  : undefined,
                repeat: nextRepeat,
                repeatAnchorDay: nextAnchorDay,
                updatedAt: now,
              };
            }
            if (listChangedOnParent && t.parentId === id) {
              return { ...t, listId: nextListId, updatedAt: now };
            }
            return t;
          }),
        };
      }),

    completeTodo: (id) =>
      commit((s) => {
        const found = s.todos.find((t) => t.id === id);
        if (!found) return {};
        const now = new Date();
        const nowMs = now.getTime();

        if (found.repeat && found.repeat !== 'none' && found.dueDate) {
          const advanced = advanceTodoDueDate(
            found.dueDate,
            found.repeat,
            found.repeatAnchorDay,
            now,
            found.dueTime
          );
          const historySnapshot: TodoItem = {
            ...found,
            id: uid('todohist'),
            parentId: undefined,
            repeat: 'none',
            repeatAnchorDay: undefined,
            dateCompleted: nowMs,
            updatedAt: nowMs,
          };
          return {
            todos: s.todos.map((t) =>
              t.id === id
                ? {
                    ...t,
                    dueDate: advanced.dueDate,
                    repeatAnchorDay: advanced.repeatAnchorDay,
                    updatedAt: nowMs,
                  }
                : t
            ),
            todosHistory: [historySnapshot, ...s.todosHistory],
          };
        }

        const childTodos = !found.parentId
          ? s.todos.filter((t) => t.parentId === id)
          : [];
        const removeIds = new Set([id, ...childTodos.map((c) => c.id)]);
        const archivedItems: TodoItem[] = [
          { ...found, dateCompleted: nowMs, updatedAt: nowMs },
          ...childTodos.map((c) => ({ ...c, dateCompleted: nowMs, updatedAt: nowMs })),
        ];

        return {
          todos: s.todos.filter((t) => !removeIds.has(t.id)),
          todosHistory: [...archivedItems, ...s.todosHistory],
        };
      }),

    uncompleteTodo: (id) =>
      commit((s) => {
        const found = s.todosHistory.find((t) => t.id === id);
        if (!found) return {};
        const { dateCompleted: _dc, ...rest } = found;
        return {
          todosHistory: s.todosHistory.filter((t) => t.id !== id),
          todos: [{ ...rest, updatedAt: Date.now() }, ...s.todos],
        };
      }),

    removeTodo: (id) =>
      commit((s) => ({
        todos: s.todos.filter((t) => t.id !== id && t.parentId !== id),
      })),

    restoreTodos: (items) =>
      commit((s) => {
        if (!Array.isArray(items) || items.length === 0) return {};
        const existingIds = new Set(s.todos.map((t) => t.id));
        const toAdd = items.filter((item) => !existingIds.has(item.id));
        if (toAdd.length === 0) return {};
        return { todos: [...toAdd, ...s.todos] };
      }),

    restoreTodoHistoryItem: (item) =>
      commit((s) => {
        const nextHistory = s.todosHistory.some((h) => h.id === item.id)
          ? s.todosHistory
          : [item, ...s.todosHistory];
        const nextTodos = s.todos.filter((t) => t.id !== item.id);
        return {
          todos: nextTodos,
          todosHistory: nextHistory,
        };
      }),

    removeTodoHistory: (id) =>
      commit((s) => ({
        todosHistory: s.todosHistory.filter((t) => t.id !== id),
      })),

    clearTodoHistory: (listId) =>
      commit((s) => ({
        todosHistory: listId
          ? s.todosHistory.filter((t) => resolveItemListId(t, s.todoLists) !== listId)
          : [],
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
        const now = Date.now();
        const nextList: TodoList = {
          id,
          name: trimmed,
          color,
          icon,
          createdAt: now,
          updatedAt: now,
        };
        return { todoLists: [...s.todoLists, nextList] };
      });
      return id;
    },

    editTodoList: (id, patch) =>
      commit((s) => {
        const now = Date.now();
        return {
          todoLists: s.todoLists.map((l) => {
            if (l.id !== id) return l;
            return {
              ...l,
              ...patch,
              name: patch.name !== undefined ? patch.name.trim() || l.name : l.name,
              updatedAt: now,
            };
          }),
        };
      }),

    removeTodoList: (id) =>
      commit((s) => {
        if (s.todoLists.length <= 1) return {};
        const remaining = s.todoLists.filter((l) => l.id !== id);
        if (remaining.length === s.todoLists.length) return {};
        const fallbackId = remaining[0].id;
        const now = Date.now();
        return {
          todoLists: remaining,
          todos: s.todos.map((t) =>
            t.listId === id ? { ...t, listId: fallbackId, updatedAt: now } : t
          ),
          todosHistory: s.todosHistory.map((t) =>
            t.listId === id ? { ...t, listId: fallbackId, updatedAt: now } : t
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

    restoreTodoListSnapshot: (snapshot) =>
      commit((s) => {
        const hasList = s.todoLists.some((l) => l.id === snapshot.list.id);
        let nextLists = s.todoLists;
        if (!hasList) {
          nextLists = [...s.todoLists];
          const insertAt =
            typeof snapshot.originalIndex === 'number' && snapshot.originalIndex >= 0
              ? Math.min(snapshot.originalIndex, nextLists.length)
              : nextLists.length;
          nextLists.splice(insertAt, 0, snapshot.list);
        }
        const todoMap = new Map(snapshot.todoListIds.map((e) => [e.id, e.listId]));
        const historyMap = new Map(snapshot.historyListIds.map((e) => [e.id, e.listId]));
        const widgetMap = new Map(
          snapshot.screenWidgets.map((w) => [
            `${w.screenId}:${w.itemId}:${w.stackIndex ?? -1}`,
            w,
          ])
        );
        const now = Date.now();
        return {
          todoLists: nextLists,
          todos: s.todos.map((t) =>
            todoMap.has(t.id) ? { ...t, listId: todoMap.get(t.id), updatedAt: now } : t
          ),
          todosHistory: s.todosHistory.map((t) =>
            historyMap.has(t.id) ? { ...t, listId: historyMap.get(t.id), updatedAt: now } : t
          ),
          screens: s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((item) => {
              const direct = widgetMap.get(`${sc.id}:${item.id}:-1`);
              if (direct && item.data.type === 'todo') {
                return {
                  ...item,
                  data: {
                    ...item.data,
                    filterMode: direct.filterMode,
                    smartView: direct.smartView,
                    listId: direct.listId,
                  } as TodoWidgetData,
                };
              }
              if (item.data.type === 'stack') {
                let changed = false;
                const nextItems = item.data.items.map((sub, idx) => {
                  const subSnap = widgetMap.get(`${sc.id}:${item.id}:${idx}`);
                  if (subSnap && sub.type === 'todo') {
                    changed = true;
                    return {
                      ...sub,
                      filterMode: subSnap.filterMode,
                      smartView: subSnap.smartView,
                      listId: subSnap.listId,
                    };
                  }
                  return sub;
                });
                if (changed) {
                  return { ...item, data: { ...item.data, items: nextItems } };
                }
              }
              return item;
            }),
          })),
        };
      }),

    addNote: (text = '', options) => {
      const id = uid('note');
      const now = Date.now();
      const folderId = options?.folderId || DEFAULT_NOTE_FOLDER_ID;
      commit((s) => ({
        notes: [
          {
            id,
            text,
            dateAdded: now,
            dateModified: now,
            folderId,
            ...(options?.bodyHtml !== undefined ? { bodyHtml: options.bodyHtml } : {}),
          },
          ...s.notes,
        ],
      }));
      return id;
    },

    editNote: (id, text, bodyHtml, attachments) =>
      commit((s) => ({
        notes: s.notes.map((n) =>
          n.id === id
            ? {
                ...n,
                text,
                ...(bodyHtml !== undefined ? { bodyHtml } : {}),
                ...(attachments !== undefined ? { attachments } : {}),
                dateModified: Date.now(),
              }
            : n
        ),
      })),

    updateNote: (id, patch) =>
      commit((s) => ({
        notes: s.notes.map((n) =>
          n.id === id ? { ...n, ...patch, dateModified: Date.now() } : n
        ),
      })),

    toggleNotePin: (id) =>
      commit((s) => ({
        notes: s.notes.map((n) =>
          n.id === id ? { ...n, pinned: !n.pinned } : n
        ),
      })),

    duplicateNote: (id) => {
      const newId = uid('note');
      const now = Date.now();
      commit((s) => {
        const target = s.notes.find((n) => n.id === id);
        if (!target) return {};
        const clone = {
          ...target,
          id: newId,
          pinned: false,
          deletedAt: null,
          dateAdded: now,
          dateModified: now,
        };
        return { notes: [clone, ...s.notes] };
      });
      return newId;
    },

    moveNoteToFolder: (id, folderId) =>
      commit((s) => ({
        notes: s.notes.map((n) =>
          n.id === id
            ? { ...n, folderId: folderId || DEFAULT_NOTE_FOLDER_ID, deletedAt: null }
            : n
        ),
      })),

    removeNote: (id) =>
      commit((s) => ({
        notes: s.notes.filter((n) => n.id !== id),
      })),

    softDeleteNote: (id) =>
      commit((s) => ({
        notes: s.notes.map((n) =>
          n.id === id ? { ...n, deletedAt: Date.now(), pinned: false } : n
        ),
      })),

    restoreDeletedNote: (id) =>
      commit((s) => ({
        notes: s.notes.map((n) => {
          if (n.id !== id) return n;
          const folderExists =
            !n.folderId ||
            n.folderId === DEFAULT_NOTE_FOLDER_ID ||
            s.noteFolders.some((f) => f.id === n.folderId);
          return {
            ...n,
            deletedAt: null,
            folderId: folderExists ? n.folderId ?? DEFAULT_NOTE_FOLDER_ID : DEFAULT_NOTE_FOLDER_ID,
          };
        }),
      })),

    permanentlyDeleteNote: (id) =>
      commit((s) => ({
        notes: s.notes.filter((n) => n.id !== id),
      })),

    emptyTrashNotes: () =>
      commit((s) => ({
        notes: s.notes.filter((n) => !n.deletedAt),
      })),

    restoreNotes: (items) =>
      commit((s) => {
        if (!Array.isArray(items) || items.length === 0) return {};
        const existingIds = new Set(s.notes.map((n) => n.id));
        const toAdd = items.filter((item) => !existingIds.has(item.id));
        if (toAdd.length === 0) return {};
        return { notes: [...toAdd, ...s.notes] };
      }),

    addNoteFolder: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return '';
      const id = uid('notefolder');
      const now = Date.now();
      commit((s) => {
        const nextFolder: NoteFolder = {
          id,
          name: trimmed,
          createdAt: now,
          updatedAt: now,
        };
        return { noteFolders: [...s.noteFolders, nextFolder] };
      });
      return id;
    },

    renameNoteFolder: (id, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const now = Date.now();
      commit((s) => ({
        noteFolders: s.noteFolders.map((f) =>
          f.id === id ? { ...f, name: trimmed, updatedAt: now } : f
        ),
      }));
    },

    removeNoteFolder: (id) =>
      commit((s) => {
        if (!s.noteFolders.some((f) => f.id === id)) return {};
        const now = Date.now();
        return {
          noteFolders: s.noteFolders.filter((f) => f.id !== id),
          notes: s.notes.map((n) =>
            n.folderId === id
              ? {
                  ...n,
                  folderId: DEFAULT_NOTE_FOLDER_ID,
                  deletedAt: n.deletedAt ?? now,
                  pinned: false,
                }
              : n
          ),
        };
      }),

    restoreNoteFolderSnapshot: (snapshot) =>
      commit((s) => {
        const exists = s.noteFolders.some((f) => f.id === snapshot.folder.id);
        let nextFolders = s.noteFolders;
        if (!exists) {
          nextFolders = [...s.noteFolders];
          const insertAt =
            typeof snapshot.originalIndex === 'number' && snapshot.originalIndex >= 0
              ? Math.min(snapshot.originalIndex, nextFolders.length)
              : nextFolders.length;
          nextFolders.splice(insertAt, 0, snapshot.folder);
        }
        const restoreMap = new Map(snapshot.affectedNotes.map((item) => [item.id, item]));
        return {
          noteFolders: nextFolders,
          notes: s.notes.map((n) => {
            const prev = restoreMap.get(n.id);
            if (!prev) return n;
            return {
              ...n,
              folderId: prev.folderId ?? DEFAULT_NOTE_FOLDER_ID,
              deletedAt: prev.deletedAt ?? null,
              pinned: prev.pinned ?? false,
            };
          }),
        };
      }),

    addHabit: (habit) => {
      const id = uid('habit');
      const now = Date.now();
      commit((s) => ({
        habits: [
          ...s.habits,
          {
            ...habit,
            id,
            repeatFrom: habit.repeatFrom ?? now,
            createdAt: now,
            updatedAt: now,
          },
        ],
      }));
      return id;
    },

    editHabit: (id, patch) =>
      commit((s) => {
        const now = Date.now();
        return {
          habits: s.habits.map((h) => (h.id === id ? { ...h, ...patch, updatedAt: now } : h)),
        };
      }),

    removeHabit: (id) =>
      commit((s) => ({
        habits: s.habits.filter((h) => h.id !== id),
      })),

    restoreHabits: (items) =>
      commit((s) => {
        if (!Array.isArray(items) || items.length === 0) return {};
        const existingIds = new Set(s.habits.map((h) => h.id));
        const toAdd = items.filter((item) => !existingIds.has(item.id));
        if (toAdd.length === 0) return {};
        return { habits: [...s.habits, ...toAdd] };
      }),

    addFinanceLoan: (loan) => {
      const id = uid('loan');
      const now = Date.now();
      commit((s) => ({
        financeLoans: [
          ...(Array.isArray(s.financeLoans) ? s.financeLoans : []),
          {
            ...loan,
            id,
            paidPeriodKeys: Array.isArray(loan.paidPeriodKeys) ? [...loan.paidPeriodKeys] : [],
            createdAt: now,
            updatedAt: now,
          },
        ],
      }));
      return id;
    },

    updateFinanceLoan: (id, patch) =>
      commit((s) => {
        const now = Date.now();
        const prev = Array.isArray(s.financeLoans) ? s.financeLoans : [];
        return {
          financeLoans: prev.map((item) =>
            item.id === id ? { ...item, ...patch, updatedAt: now } : item
          ),
        };
      }),

    removeFinanceLoan: (id) =>
      commit((s) => ({
        financeLoans: (Array.isArray(s.financeLoans) ? s.financeLoans : []).filter(
          (item) => item.id !== id
        ),
      })),

    toggleFinanceLoanPeriodPaid: (id, periodKey) =>
      commit((s) => {
        const now = Date.now();
        const prev = Array.isArray(s.financeLoans) ? s.financeLoans : [];
        return {
          financeLoans: prev.map((item) => {
            if (item.id !== id) return item;
            const current = Array.isArray(item.paidPeriodKeys) ? item.paidPeriodKeys : [];
            const exists = current.includes(periodKey);
            const nextKeys = exists
              ? current.filter((k) => k !== periodKey)
              : [...current, periodKey];
            return {
              ...item,
              paidPeriodKeys: nextKeys,
              updatedAt: now,
            };
          }),
        };
      }),

    addCountdownItem: (item) => {
      const title = item.title.trim();
      if (!title) return '';
      const id = item.id?.trim() || uid('cd');
      const now = Date.now();
      const nextItem: CountdownDateItem = {
        id,
        title,
        targetDate: item.targetDate || getLocalDateKey(),
        accentColor: item.accentColor || '#007aff',
        repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
        updatedAt: now,
      };
      commit((s) => {
        const list = Array.isArray(s.countdownItems) ? s.countdownItems : [];
        if (list.some((existing) => existing.id === id)) {
          return {
            countdownItems: list.map((existing) =>
              existing.id === id ? { ...existing, ...nextItem } : existing
            ),
          };
        }
        return { countdownItems: [...list, nextItem] };
      });
      return id;
    },

    updateCountdownItem: (id, patch) =>
      commit((s) => {
        const list = Array.isArray(s.countdownItems) ? s.countdownItems : [];
        if (!list.some((it) => it.id === id)) return {};
        const now = Date.now();
        return {
          countdownItems: list.map((it) =>
            it.id === id
              ? {
                  ...it,
                  ...patch,
                  id: it.id,
                  ...(patch.title !== undefined ? { title: patch.title } : {}),
                  ...(patch.repeat !== undefined
                    ? { repeat: patch.repeat === 'yearly' ? 'yearly' : 'none' }
                    : {}),
                  updatedAt: now,
                }
              : it
          ),
        };
      }),

    removeCountdownItem: (id) => {
      let removed: CountdownDateItem | null = null;
      commit((s) => {
        const list = Array.isArray(s.countdownItems) ? s.countdownItems : [];
        const target = list.find((it) => it.id === id);
        if (!target) return {};
        removed = structuredClone(target);
        const nextItems = list.filter((it) => it.id !== id);

        let screensChanged = false;
        const nextScreens = s.screens.map((sc) => {
          let scChanged = false;
          const nextLayout = sc.layout.flatMap((item) => {
            if (
              item.data.type === 'countdown' &&
              item.data.mode === 'date' &&
              item.data.pinnedDateId === id
            ) {
              scChanged = true;
              screensChanged = true;
              return [];
            }
            if (item.data.type === 'stack') {
              const filteredChildren = item.data.items.filter(
                (child) =>
                  !(
                    child.type === 'countdown' &&
                    child.mode === 'date' &&
                    child.pinnedDateId === id
                  )
              );
              if (filteredChildren.length === item.data.items.length) {
                return [item];
              }
              scChanged = true;
              screensChanged = true;
              if (filteredChildren.length === 0) {
                return [];
              }
              if (filteredChildren.length === 1) {
                return [{ ...item, data: filteredChildren[0] }];
              }
              const nextActiveIndex = Math.min(
                item.data.activeIndex ?? 0,
                filteredChildren.length - 1
              );
              return [
                {
                  ...item,
                  data: {
                    ...item.data,
                    items: filteredChildren,
                    activeIndex: Math.max(0, nextActiveIndex),
                  },
                },
              ];
            }
            return [item];
          });
          return scChanged ? { ...sc, layout: nextLayout } : sc;
        });

        if (!screensChanged) {
          return { countdownItems: nextItems };
        }
        const cleaned = cleanupEmptyScreens(nextScreens, s.activeScreenId);
        return {
          countdownItems: nextItems,
          screens: cleaned.screens,
          activeScreenId: cleaned.activeScreenId,
        };
      });
      return removed;
    },

    restoreCountdownItem: (item, index) =>
      commit((s) => {
        const list = Array.isArray(s.countdownItems) ? s.countdownItems : [];
        if (list.some((it) => it.id === item.id)) return {};
        const next = [...list];
        const safeIdx =
          typeof index === 'number' && Number.isFinite(index)
            ? Math.max(0, Math.min(next.length, Math.floor(index)))
            : next.length;
        next.splice(safeIdx, 0, {
          ...item,
          repeat: item.repeat === 'yearly' ? 'yearly' : 'none',
        });
        return { countdownItems: next };
      }),

    reorderCountdownItems: (orderedIds) =>
      commit((s) => {
        const list = Array.isArray(s.countdownItems) ? s.countdownItems : [];
        if (list.length <= 1 || orderedIds.length === 0) return {};
        const byId = new Map(list.map((it) => [it.id, it]));
        const next: CountdownDateItem[] = [];
        const seen = new Set<string>();
        for (const id of orderedIds) {
          const item = byId.get(id);
          if (item && !seen.has(id)) {
            seen.add(id);
            next.push(item);
          }
        }
        for (const item of list) {
          if (!seen.has(item.id)) {
            next.push(item);
          }
        }
        return { countdownItems: next };
      }),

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
      commit((s) => {
        const now = Date.now();
        return {
          habits: s.habits.map((h) => {
            if (h.id !== id) return h;
            const prev = Array.isArray(h.completedDates) ? h.completedDates : [];
            const exists = prev.includes(dateKey);
            const next = exists
              ? prev.filter((d) => d !== dateKey)
              : [...prev.slice(-89), dateKey];
            return { ...h, completedDates: next, updatedAt: now };
          }),
        };
      }),

    addSearchHistory: (query) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      commit((s) => ({
        searchHistory: [
          trimmed,
          ...s.searchHistory.filter((item) => item !== trimmed),
        ].slice(0, MAX_SEARCH_HISTORY),
      }));
    },

    removeSearchHistory: (query) =>
      commit((s) => ({
        searchHistory: s.searchHistory.filter((item) => item !== query),
      })),

    clearSearchHistory: () =>
      commit(() => ({
        searchHistory: [],
      })),

    recordUsage: (key) => {
      if (!key || !key.trim()) return;
      commit((s) => ({
        usageStats: buildNextUsageStats(s.usageStats, key),
      }));
    },

    addCalendar: (name, color) => {
      const trimmed = name.trim();
      if (!trimmed) return '';
      const id = uid('cal');
      commit((s) => {
        const now = Date.now();
        const chosenColor: CalendarColorId =
          color ?? CALENDAR_COLORS[s.calendars.length % CALENDAR_COLORS.length].id;
        const nextCal: CalendarGroup = {
          id,
          name: trimmed,
          color: chosenColor,
          visible: true,
          createdAt: now,
          updatedAt: now,
        };
        return { calendars: [...s.calendars, nextCal] };
      });
      return id;
    },

    updateCalendar: (id, patch) =>
      commit((s) => {
        const now = Date.now();
        return {
          calendars: s.calendars.map((c) => {
            if (c.id !== id) return c;
            return {
              ...c,
              ...patch,
              name: patch.name !== undefined ? patch.name.trim() || c.name : c.name,
              updatedAt: now,
            };
          }),
        };
      }),

    removeCalendar: (id) =>
      commit((s) => {
        if (s.calendars.length <= 1) return {};
        const remaining = s.calendars.filter((c) => c.id !== id);
        if (remaining.length === s.calendars.length) return {};
        return {
          calendars: remaining,
          calendarEvents: s.calendarEvents.filter((ev) => ev.calendarId !== id),
        };
      }),

    restoreCalendarSnapshot: ({ calendar, originalIndex, events }) =>
      commit((s) => {
        const nextCalendars = s.calendars.some((c) => c.id === calendar.id)
          ? s.calendars
          : [
              ...s.calendars.slice(0, Math.max(0, Math.min(originalIndex, s.calendars.length))),
              calendar,
              ...s.calendars.slice(Math.max(0, Math.min(originalIndex, s.calendars.length))),
            ];
        const existingEventIds = new Set(s.calendarEvents.map((ev) => ev.id));
        const restoredEvents = events.filter((ev) => !existingEventIds.has(ev.id));
        return {
          calendars: nextCalendars,
          calendarEvents:
            restoredEvents.length > 0
              ? [...s.calendarEvents, ...restoredEvents]
              : s.calendarEvents,
        };
      }),

    addCalendarEvent: (input) => {
      const trimmedTitle = input.title.trim();
      if (!trimmedTitle) return '';
      const id = uid('calev');
      commit((s) => {
        const validCalId = s.calendars.some((c) => c.id === input.calendarId)
          ? input.calendarId
          : s.calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
        const endDate =
          input.endDate && input.endDate >= input.startDate ? input.endDate : input.startDate;
        const now = Date.now();
        const nextEvent: CalendarEvent = {
          id,
          calendarId: validCalId,
          title: trimmedTitle,
          startDate: input.startDate,
          endDate,
          allDay: input.allDay,
          startTime: input.allDay ? undefined : input.startTime || '09:00',
          endTime: input.allDay ? undefined : input.endTime || '10:00',
          repeat: input.repeat ?? 'none',
          ...(input.repeatUntil !== undefined ? { repeatUntil: input.repeatUntil } : {}),
          ...(input.excludedDates !== undefined ? { excludedDates: input.excludedDates } : {}),
          ...(input.sourceTodoId !== undefined ? { sourceTodoId: input.sourceTodoId } : {}),
          ...(input.location !== undefined ? { location: input.location } : {}),
          ...(input.url !== undefined ? { url: input.url } : {}),
          ...(input.attachments !== undefined ? { attachments: input.attachments } : {}),
          ...(input.travelTimeMinutes !== undefined
            ? { travelTimeMinutes: input.travelTimeMinutes }
            : {}),
          ...(input.alertMinutes !== undefined ? { alertMinutes: input.alertMinutes } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          notes: input.notes ?? '',
          createdAt: now,
          updatedAt: now,
        };
        return { calendarEvents: [...s.calendarEvents, nextEvent] };
      });
      return id;
    },

    updateCalendarEvent: (id, patch) =>
      commit((s) => {
        const now = Date.now();
        return {
          calendarEvents: s.calendarEvents.map((ev) => {
            if (ev.id !== id) return ev;
            const nextStartDate = patch.startDate ?? ev.startDate;
            const rawEndDate = patch.endDate ?? ev.endDate;
            const nextEndDate = rawEndDate >= nextStartDate ? rawEndDate : nextStartDate;
            const nextAllDay = patch.allDay ?? ev.allDay;
            return {
              ...ev,
              ...patch,
              title: patch.title !== undefined ? patch.title.trim() || ev.title : ev.title,
              startDate: nextStartDate,
              endDate: nextEndDate,
              allDay: nextAllDay,
              startTime: nextAllDay ? undefined : patch.startTime ?? ev.startTime ?? '09:00',
              endTime: nextAllDay ? undefined : patch.endTime ?? ev.endTime ?? '10:00',
              updatedAt: now,
            };
          }),
        };
      }),

    removeCalendarEvent: (id) =>
      commit((s) => ({
        calendarEvents: s.calendarEvents.filter((ev) => ev.id !== id),
      })),

    restoreCalendarEvents: (items) =>
      commit((s) => {
        if (!Array.isArray(items) || items.length === 0) return {};
        const existingIds = new Set(s.calendarEvents.map((ev) => ev.id));
        const toAdd = items.filter((item) => !existingIds.has(item.id));
        if (toAdd.length === 0) return {};
        return { calendarEvents: [...s.calendarEvents, ...toAdd] };
      }),

    importCalendarEvents: (inputs) => {
      if (!Array.isArray(inputs) || inputs.length === 0) return 0;
      let addedCount = 0;
      commit((s) => {
        const fallbackCalId = s.calendars[0]?.id ?? DEFAULT_CALENDAR_ID;
        const calIds = new Set(s.calendars.map((c) => c.id));
        const now = Date.now();
        const created: CalendarEvent[] = [];

        for (let i = 0; i < inputs.length; i += 1) {
          const item = inputs[i];
          const title = item.title?.trim();
          if (!title || !item.startDate) continue;
          const endDate =
            item.endDate && item.endDate >= item.startDate ? item.endDate : item.startDate;
          created.push({
            id: uid('calev'),
            calendarId: calIds.has(item.calendarId) ? item.calendarId : fallbackCalId,
            title,
            startDate: item.startDate,
            endDate,
            allDay: item.allDay,
            startTime: item.allDay ? undefined : item.startTime || '09:00',
            endTime: item.allDay ? undefined : item.endTime || '10:00',
            repeat: item.repeat ?? 'none',
            ...(item.repeatUntil !== undefined ? { repeatUntil: item.repeatUntil } : {}),
            ...(item.excludedDates !== undefined ? { excludedDates: item.excludedDates } : {}),
            ...(item.sourceTodoId !== undefined ? { sourceTodoId: item.sourceTodoId } : {}),
            ...(item.location !== undefined ? { location: item.location } : {}),
            ...(item.url !== undefined ? { url: item.url } : {}),
            ...(item.attachments !== undefined ? { attachments: item.attachments } : {}),
            ...(item.travelTimeMinutes !== undefined
              ? { travelTimeMinutes: item.travelTimeMinutes }
              : {}),
            ...(item.alertMinutes !== undefined ? { alertMinutes: item.alertMinutes } : {}),
            ...(item.status !== undefined ? { status: item.status } : {}),
            notes: item.notes ?? '',
            createdAt: now + i,
            updatedAt: now + i,
          });
        }
        addedCount = created.length;
        if (created.length === 0) return {};
        return { calendarEvents: [...s.calendarEvents, ...created] };
      });
      return addedCount;
    },

    updateCalendarPrefs: (patch) =>
      commit((s) => ({
        calendarPrefs: { ...s.calendarPrefs, ...patch },
      })),

    addWeatherCity: (input) => {
      const locationId = input.locationId.trim();
      const name = input.name.trim();
      if (!locationId || !name) return '';
      let targetId = '';
      commit((s) => {
        const existing = s.weatherCities.find((c) => c.locationId === locationId);
        if (existing) {
          targetId = existing.id;
          return {
            weatherCities: s.weatherCities.map((c) =>
              c.locationId === locationId
                ? {
                    ...c,
                    name,
                    adm1: input.adm1 ?? c.adm1,
                    adm2: input.adm2 ?? c.adm2,
                    coord: input.coord ?? c.coord,
                    cached: input.cached !== undefined ? input.cached : c.cached,
                  }
                : c
            ),
          };
        }
        targetId = uid('wcity');
        const created: SavedWeatherCity = {
          id: targetId,
          locationId,
          name,
          adm1: input.adm1,
          adm2: input.adm2,
          coord: input.coord,
          cached: input.cached ?? null,
        };
        return { weatherCities: [...s.weatherCities, created] };
      });
      return targetId;
    },

    removeWeatherCity: (id) =>
      commit((s) => ({
        weatherCities: s.weatherCities.filter((c) => c.id !== id),
      })),

    updateWeatherCityCache: (locationId, cached, coord) =>
      commit((s) => {
        if (!s.weatherCities.some((c) => c.locationId === locationId)) return {};
        return {
          weatherCities: s.weatherCities.map((c) =>
            c.locationId === locationId
              ? {
                  ...c,
                  coord: coord ?? cached.coord ?? c.coord,
                  cached,
                }
              : c
          ),
        };
      }),

    reorderWeatherCities: (fromId, toId) =>
      commit((s) => {
        if (fromId === toId) return {};
        const fromIdx = s.weatherCities.findIndex((c) => c.id === fromId);
        const toIdx = s.weatherCities.findIndex((c) => c.id === toId);
        if (fromIdx === -1 || toIdx === -1) return {};
        const next = [...s.weatherCities];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { weatherCities: next };
      }),

    addWorldClockCity: (slot) => {
      const cityId = slot.cityId.trim();
      const timeZone = slot.timeZone.trim();
      const cityLabel = slot.cityLabel.trim();
      if (!cityId || !timeZone || !cityLabel) return false;
      let added = false;
      commit((s) => {
        if (s.worldClockCities.some((c) => c.cityId === cityId)) {
          return {};
        }
        added = true;
        return {
          worldClockCities: [...s.worldClockCities, { cityId, timeZone, cityLabel }],
        };
      });
      return added;
    },

    removeWorldClockCity: (cityId) =>
      commit((s) => ({
        worldClockCities: s.worldClockCities.filter((c) => c.cityId !== cityId),
      })),

    removeWorldClockCities: (cityIds) =>
      commit((s) => {
        const removeSet = new Set(cityIds);
        return {
          worldClockCities: s.worldClockCities.filter((c) => !removeSet.has(c.cityId)),
        };
      }),

    setWorldClockCities: (cities) =>
      commit(() => ({
        worldClockCities: cities.map((c) => ({
          cityId: c.cityId.trim(),
          timeZone: c.timeZone.trim(),
          cityLabel: c.cityLabel.trim(),
        })),
      })),

    reorderWorldClockCities: (fromCityId, toCityId) =>
      commit((s) => {
        if (fromCityId === toCityId) return {};
        const fromIdx = s.worldClockCities.findIndex((c) => c.cityId === fromCityId);
        const toIdx = s.worldClockCities.findIndex((c) => c.cityId === toCityId);
        if (fromIdx === -1 || toIdx === -1) return {};
        const next = [...s.worldClockCities];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { worldClockCities: next };
      }),

    updateAiQuotaSettings: (patch) =>
      commit((s) => {
        const current = s.aiQuota ?? createDefaultAiQuotaSettings();
        const nextInterval =
          patch.refreshIntervalMinutes !== undefined &&
          Number.isFinite(patch.refreshIntervalMinutes)
            ? Math.max(
                AI_QUOTA_MIN_INTERVAL_MINUTES,
                Math.min(
                  AI_QUOTA_MAX_INTERVAL_MINUTES,
                  Math.round(patch.refreshIntervalMinutes)
                )
              )
            : current.refreshIntervalMinutes;
        return {
          aiQuota: {
            ...current,
            ...patch,
            refreshIntervalMinutes: nextInterval,
          },
        };
      }),

    addAiQuotaAccount: (account) => {
      const id = uid('aiq');
      commit((s) => {
        const current = s.aiQuota ?? createDefaultAiQuotaSettings();
        const now = Date.now();
        const nextOrder =
          current.accounts.length > 0
            ? Math.max(...current.accounts.map((a) => a.order)) + 1
            : 0;
        const created: AiQuotaAccountConfig = {
          ...account,
          id,
          name: account.name.trim() || account.providerId,
          order: nextOrder,
          createdAt: now,
          updatedAt: now,
        };
        return {
          aiQuota: {
            ...current,
            accounts: [...current.accounts, created],
          },
        };
      });
      return id;
    },

    updateAiQuotaAccount: (id, patch) =>
      commit((s) => {
        const current = s.aiQuota ?? createDefaultAiQuotaSettings();
        if (!current.accounts.some((a) => a.id === id)) return {};
        const now = Date.now();
        return {
          aiQuota: {
            ...current,
            accounts: current.accounts.map((a) =>
              a.id === id ? { ...a, ...patch, updatedAt: now } : a
            ),
          },
        };
      }),

    removeAiQuotaAccount: (id) =>
      commit((s) => {
        const current = s.aiQuota ?? createDefaultAiQuotaSettings();
        return {
          aiQuota: {
            ...current,
            accounts: current.accounts
              .filter((a) => a.id !== id)
              .map((a, idx) => ({ ...a, order: idx })),
          },
        };
      }),

    reorderAiQuotaAccounts: (orderedIds) =>
      commit((s) => {
        const current = s.aiQuota ?? createDefaultAiQuotaSettings();
        const byId = new Map(current.accounts.map((a) => [a.id, a]));
        const next: AiQuotaAccountConfig[] = [];
        for (const id of orderedIds) {
          const item = byId.get(id);
          if (item) {
            next.push(item);
            byId.delete(id);
          }
        }
        for (const rest of byId.values()) {
          next.push(rest);
        }
        return {
          aiQuota: {
            ...current,
            accounts: next.map((a, idx) => ({ ...a, order: idx })),
          },
        };
      }),
  };
}
