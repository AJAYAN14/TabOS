import type { BookmarkData, CountdownWidgetData, FolderData } from '../../types';
import { formatDisplayDomain, isSafeHttpLikeUrl, normalizeUrl } from '../../platform/browser';
import { getLocalDateKey } from '../todo';
import type { AppStore } from '../../store/slices/types';
import type { AiActionUndoData, AiProposedAction } from './types';
import { DATE_RE, normalizeHexColor } from './shared';

export type AiActionStoreDeps = Pick<
  AppStore,
  | 'todos'
  | 'todosHistory'
  | 'notes'
  | 'habits'
  | 'calendarEvents'
  | 'addCalendarEvent'
  | 'removeCalendarEvent'
  | 'restoreCalendarEvents'
  | 'addTodo'
  | 'updateTodo'
  | 'completeTodo'
  | 'uncompleteTodo'
  | 'removeTodo'
  | 'removeTodoHistory'
  | 'restoreTodos'
  | 'restoreTodoHistoryItem'
  | 'addNote'
  | 'removeNote'
  | 'restoreNotes'
  | 'addHabit'
  | 'removeHabit'
  | 'restoreHabits'
  | 'toggleHabitCheckIn'
> &
  Partial<
    Pick<
      AppStore,
      | 'screens'
      | 'dock'
      | 'addItemToActiveScreen'
      | 'updateScreenItem'
      | 'removeScreenItem'
      | 'commitGridLayout'
      | 'addBookmarkToDock'
      | 'removeDockItem'
      | 'removeBookmarkFromFolder'
    >
  >;

export function executeProposedAction(
  action: AiProposedAction,
  store: AiActionStoreDeps,
  getLatestStore?: () => AiActionStoreDeps
): { ok: boolean; error?: string; undoData?: AiActionUndoData } {
  switch (action.kind) {
    case 'add_calendar_event': {
      const p = action.payload;
      if (!p.title.trim() || !DATE_RE.test(p.startDate)) {
        return { ok: false, error: '日程标题或开始日期无效' };
      }
      const id = store.addCalendarEvent({
        calendarId: p.calendarId,
        title: p.title.trim(),
        startDate: p.startDate,
        endDate: p.endDate >= p.startDate ? p.endDate : p.startDate,
        allDay: p.allDay,
        startTime: p.allDay ? undefined : p.startTime || '09:00',
        endTime: p.allDay ? undefined : p.endTime || '10:00',
        repeat: p.repeat,
        notes: p.notes,
      });
      return id
        ? { ok: true, undoData: { type: 'remove_created_calendar_event', id } }
        : { ok: false, error: '日程创建失败' };
    }

    case 'add_todo': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '待办标题不能为空' };
      }
      const id = store.addTodo(p.title.trim(), p.text, {
        listId: p.listId,
        dueDate: p.dueDate || undefined,
        dueTime: p.dueDate && p.dueTime ? p.dueTime : undefined,
        priority: p.priority,
        flagged: p.flagged,
        repeat: p.repeat,
      });
      return id
        ? { ok: true, undoData: { type: 'remove_created_todo', id } }
        : { ok: false, error: '待办创建失败' };
    }

    case 'complete_todo': {
      const target = store.todos.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '该待办已完成或不存在' };
      }
      const childTodos = !target.parentId
        ? store.todos.filter((t) => t.parentId === target.id).map((c) => ({ ...c }))
        : [];
      const isRepeat = Boolean(target.repeat && target.repeat !== 'none' && target.dueDate);
      const prevHistoryIds = new Set(store.todosHistory.map((h) => h.id));
      const originalTodo = { ...target };
      store.completeTodo(action.payload.todoId);
      const latestHistory = (getLatestStore ? getLatestStore() : store).todosHistory ?? [];
      const createdHistoryIds = latestHistory
        .filter((h) => !prevHistoryIds.has(h.id))
        .map((h) => h.id);
      return {
        ok: true,
        undoData: {
          type: 'revert_complete_todo',
          originalTodo,
          childTodos,
          isRepeat,
          historyIds: createdHistoryIds,
        },
      };
    }

    case 'uncomplete_todo': {
      const target = store.todosHistory.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '该已完成待办不存在' };
      }
      const historyItem = { ...target };
      store.uncompleteTodo(target.id);
      return {
        ok: true,
        undoData: { type: 'revert_uncomplete_todo', historyItem },
      };
    }

    case 'add_note': {
      if (!action.payload.text.trim()) {
        return { ok: false, error: '便签内容不能为空' };
      }
      const id = store.addNote(action.payload.text.trim());
      return id
        ? { ok: true, undoData: { type: 'remove_created_note', id } }
        : { ok: false, error: '便签创建失败' };
    }

    case 'add_habit': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '习惯名称不能为空' };
      }
      const id = store.addHabit({
        title: p.title.trim(),
        description: p.description.trim(),
        icon: p.icon || './static/images/habit-icons/1.png',
        color: p.color || '#007aff',
        timeframe: p.timeframe,
        dayPeriod: p.dayPeriod,
        weekDays: p.weekDays,
        monthDays: p.monthDays,
        reminders: [],
        completedDates: [],
      });
      return {
        ok: true,
        undoData: id ? { type: 'remove_created_habit', id } : undefined,
      };
    }

    case 'checkin_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const alreadyDone = (target.completedDates ?? []).includes(action.payload.dateKey);
      if (!alreadyDone) {
        store.toggleHabitCheckIn(target.id, action.payload.dateKey);
      }
      return {
        ok: true,
        undoData: {
          type: 'toggle_habit_checkin',
          habitId: target.id,
          dateKey: action.payload.dateKey,
          changed: !alreadyDone,
        },
      };
    }

    case 'uncheckin_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const alreadyDone = (target.completedDates ?? []).includes(action.payload.dateKey);
      if (alreadyDone) {
        store.toggleHabitCheckIn(target.id, action.payload.dateKey);
      }
      return {
        ok: true,
        undoData: {
          type: 'toggle_habit_checkin',
          habitId: target.id,
          dateKey: action.payload.dateKey,
          changed: alreadyDone,
        },
      };
    }

    case 'delete_todo': {
      const target = store.todos.find((t) => t.id === action.payload.todoId);
      if (!target) {
        return { ok: false, error: '目标待办不存在' };
      }
      const snapshotItems = store.todos
        .filter((t) => t.id === target.id || t.parentId === target.id)
        .map((t) => ({ ...t }));
      store.removeTodo(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_todos', items: snapshotItems },
      };
    }

    case 'delete_habit': {
      const target = store.habits.find((h) => h.id === action.payload.habitId);
      if (!target) {
        return { ok: false, error: '目标习惯不存在' };
      }
      const snapshotHabit = {
        ...target,
        completedDates: [...(target.completedDates ?? [])],
        weekDays: [...(target.weekDays ?? [])],
        monthDays: [...(target.monthDays ?? [])],
        reminders: [...(target.reminders ?? [])],
      };
      store.removeHabit(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_habits', items: [snapshotHabit] },
      };
    }

    case 'delete_note': {
      const target = store.notes.find((n) => n.id === action.payload.noteId);
      if (!target) {
        return { ok: false, error: '目标便签不存在' };
      }
      store.removeNote(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_notes', items: [{ ...target }] },
      };
    }

    case 'delete_calendar_event': {
      const target = store.calendarEvents.find((ev) => ev.id === action.payload.eventId);
      if (!target) {
        return { ok: false, error: '目标日程不存在' };
      }
      store.removeCalendarEvent(target.id);
      return {
        ok: true,
        undoData: { type: 'restore_calendar_events', items: [{ ...target }] },
      };
    }

    case 'add_countdown': {
      const p = action.payload;
      if (!p.title.trim()) {
        return { ok: false, error: '倒数日标题不能为空' };
      }
      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加桌面小组件' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const data: CountdownWidgetData =
        p.mode === 'timer'
          ? {
              type: 'countdown',
              mode: 'timer',
              title: p.title.trim(),
              accentColor: normalizeHexColor(p.accentColor, '#007aff'),
              durationSec: Math.max(60, p.durationSec || 1500),
              remainingSec: Math.max(60, p.durationSec || 1500),
              endTime: null,
              status: 'idle',
            }
          : {
              type: 'countdown',
              mode: 'date',
              title: p.title.trim(),
              accentColor: normalizeHexColor(p.accentColor, '#007aff'),
              targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : getLocalDateKey(),
            };
      const added = store.addItemToActiveScreen(data, 1, 1);
      if (!added) {
        return { ok: false, error: '倒数日小组件添加失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (it.data.type === 'countdown' && !prevIds.has(`${sc.id}:${it.id}`)) {
            createdUndo = { type: 'remove_created_countdown', screenId: sc.id, itemId: it.id };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'update_countdown': {
      const p = action.payload;
      const screens = store.screens ?? [];
      const screen = screens.find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法更新堆叠中的倒数日小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'countdown') {
          return { ok: false, error: '目标倒数日小组件不存在' };
        }
        const nextChild: CountdownWidgetData =
          prevChild.mode === 'date'
            ? {
                ...prevChild,
                title: p.title.trim() || prevChild.title,
                targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : prevChild.targetDate,
                accentColor: normalizeHexColor(p.accentColor, prevChild.accentColor),
              }
            : {
                ...prevChild,
                title: p.title.trim() || prevChild.title,
                durationSec: Math.max(60, p.durationSec || prevChild.durationSec || 1500),
                remainingSec:
                  prevChild.status === 'running'
                    ? prevChild.remainingSec
                    : Math.max(60, p.durationSec || prevChild.durationSec || 1500),
                accentColor: normalizeHexColor(p.accentColor, prevChild.accentColor),
              };
        const nextItems = item.data.items.map((child, idx) =>
          idx === p.stackIndex ? nextChild : child
        );
        const nextLayout = screen.layout.map((it) =>
          it.id === p.itemId && it.data.type === 'stack'
            ? { ...it, data: { ...it.data, items: nextItems } }
            : it
        );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'restore_updated_countdown',
            screenId: screen.id,
            itemId: item.id,
            stackIndex: p.stackIndex,
            previousData: { ...prevChild },
          },
        };
      }

      if (item.data.type !== 'countdown' || !store.updateScreenItem) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const prevData = { ...item.data };
      const patch: Partial<CountdownWidgetData> =
        prevData.mode === 'date'
          ? {
              title: p.title.trim() || prevData.title,
              targetDate: DATE_RE.test(p.targetDate) ? p.targetDate : prevData.targetDate,
              accentColor: normalizeHexColor(p.accentColor, prevData.accentColor),
            }
          : {
              title: p.title.trim() || prevData.title,
              durationSec: Math.max(60, p.durationSec || prevData.durationSec || 1500),
              remainingSec:
                prevData.status === 'running'
                  ? prevData.remainingSec
                  : Math.max(60, p.durationSec || prevData.durationSec || 1500),
              accentColor: normalizeHexColor(p.accentColor, prevData.accentColor),
            };
      store.updateScreenItem(screen.id, item.id, patch);
      return {
        ok: true,
        undoData: {
          type: 'restore_updated_countdown',
          screenId: screen.id,
          itemId: item.id,
          previousData: prevData,
        },
      };
    }

    case 'delete_countdown': {
      const p = action.payload;
      const screens = store.screens ?? [];
      const screen = screens.find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find((it) => it.id === p.itemId);
      if (!screen || !item) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      if (typeof p.stackIndex === 'number') {
        if (item.data.type !== 'stack' || !store.commitGridLayout) {
          return { ok: false, error: '无法删除堆叠中的倒数日小组件' };
        }
        const prevChild = item.data.items[p.stackIndex];
        if (!prevChild || prevChild.type !== 'countdown') {
          return { ok: false, error: '目标倒数日小组件不存在' };
        }
        const previousStackItems = item.data.items.map((c) => ({ ...c }));
        const remaining = item.data.items.filter((_, idx) => idx !== p.stackIndex);
        const nextLayout =
          remaining.length === 0
            ? screen.layout.filter((it) => it.id !== item.id)
            : remaining.length === 1
            ? screen.layout.map((it) =>
                it.id === item.id ? { ...it, data: remaining[0] } : it
              )
            : screen.layout.map((it) =>
                it.id === item.id && it.data.type === 'stack'
                  ? {
                      ...it,
                      data: {
                        ...it.data,
                        items: remaining,
                        activeIndex: Math.min(it.data.activeIndex ?? 0, remaining.length - 1),
                      },
                    }
                  : it
              );
        store.commitGridLayout(screen.id, nextLayout);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_countdown',
            screenId: screen.id,
            previousItem: structuredClone(item),
            stackIndex: p.stackIndex,
            previousStackItems,
          },
        };
      }

      if (item.data.type !== 'countdown' || !store.removeScreenItem) {
        return { ok: false, error: '目标倒数日小组件不存在' };
      }
      const previousItem = structuredClone(item);
      store.removeScreenItem(screen.id, item.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_countdown',
          screenId: screen.id,
          previousItem,
        },
      };
    }

    case 'add_bookmark': {
      const p = action.payload;
      const rawUrl = (p.url || '').trim();
      if (!rawUrl || !isSafeHttpLikeUrl(rawUrl)) {
        return { ok: false, error: '网址无效，仅支持 http/https 链接' };
      }
      const normalizedUrl = normalizeUrl(rawUrl);
      const title = (p.title || '').trim() || formatDisplayDomain(normalizedUrl) || normalizedUrl;
      const bookmarkData: BookmarkData = {
        type: 'bookmark',
        title,
        url: normalizedUrl,
        background: normalizeHexColor(p.background, '#007aff'),
        iconBg: p.iconBg || '#ffffff',
        previewType: p.previewType === 'text' ? 'text' : 'icon',
        iconFit: p.iconFit === 'contain' ? 'contain' : 'cover',
        ...(p.previewType !== 'text' && p.icon ? { icon: p.icon } : {}),
      };

      if (p.target === 'dock') {
        if (!store.addBookmarkToDock) {
          return { ok: false, error: '当前环境不支持添加到 Dock 栏' };
        }
        const prevDockIds = new Set((store.dock ?? []).map((d) => d.id));
        const added = store.addBookmarkToDock(bookmarkData);
        if (!added) {
          return { ok: false, error: 'Dock 栏已满，请先移出其他图标或改为添加到桌面' };
        }
        const latestDock = (getLatestStore ? getLatestStore() : store).dock ?? [];
        const createdDock = latestDock.find(
          (d) => d.data.type === 'bookmark' && !prevDockIds.has(d.id)
        );
        return {
          ok: true,
          undoData: createdDock
            ? { type: 'remove_created_dock_bookmark', dockId: createdDock.id }
            : undefined,
        };
      }

      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加到桌面' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const added = store.addItemToActiveScreen(bookmarkData, 1, 1);
      if (!added) {
        return { ok: false, error: '网站快捷方式添加失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (it.data.type === 'bookmark' && !prevIds.has(`${sc.id}:${it.id}`)) {
            createdUndo = {
              type: 'remove_created_bookmark',
              screenId: sc.id,
              itemId: it.id,
            };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'delete_bookmark': {
      const p = action.payload;
      if (p.folderId && p.bookmarkId) {
        if (!store.removeBookmarkFromFolder) {
          return { ok: false, error: '当前环境不支持删除文件夹中的书签' };
        }
        if (p.location === 'dock') {
          const folderEntry = (store.dock ?? []).find(
            (d) => d.id === p.folderId && d.data.type === 'folder'
          );
          if (!folderEntry || folderEntry.data.type !== 'folder') {
            return { ok: false, error: '目标文件夹不存在' };
          }
          const sub = folderEntry.data.items.find((it) => it.id === p.bookmarkId);
          if (!sub) {
            return { ok: false, error: '目标书签不存在' };
          }
          const bookmarkItem = structuredClone(sub);
          store.removeBookmarkFromFolder('dock', folderEntry.id, sub.id);
          return {
            ok: true,
            undoData: {
              type: 'restore_deleted_folder_bookmark',
              location: 'dock',
              folderId: folderEntry.id,
              bookmarkItem,
            },
          };
        }

        const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
        const folderItem = screen?.layout.find(
          (it) => it.id === p.folderId && it.data.type === 'folder'
        );
        if (!screen || !folderItem || folderItem.data.type !== 'folder') {
          return { ok: false, error: '目标文件夹不存在' };
        }
        const sub = folderItem.data.items.find((it) => it.id === p.bookmarkId);
        if (!sub) {
          return { ok: false, error: '目标书签不存在' };
        }
        const previousDesktopFolder = structuredClone(folderItem);
        const bookmarkItem = structuredClone(sub);
        store.removeBookmarkFromFolder('grid', folderItem.id, sub.id);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_folder_bookmark',
            location: 'desktop',
            screenId: screen.id,
            folderId: folderItem.id,
            previousDesktopFolder,
            bookmarkItem,
          },
        };
      }

      if (p.location === 'dock' && p.dockId) {
        if (!store.removeDockItem) {
          return { ok: false, error: '当前环境不支持删除 Dock 书签' };
        }
        const dockList = store.dock ?? [];
        const dockIndex = dockList.findIndex(
          (d) => d.id === p.dockId && d.data.type === 'bookmark'
        );
        if (dockIndex < 0) {
          return { ok: false, error: '目标书签不存在' };
        }
        const targetDock = dockList[dockIndex];
        if (targetDock.data.type !== 'bookmark') {
          return { ok: false, error: '目标书签不存在' };
        }
        const previousItem = structuredClone(targetDock.data);
        store.removeDockItem(targetDock.id);
        return {
          ok: true,
          undoData: {
            type: 'restore_deleted_dock_bookmark',
            previousItem,
            originalIndex: dockIndex,
          },
        };
      }

      if (!p.screenId || !p.itemId || !store.removeScreenItem) {
        return { ok: false, error: '目标书签定位无效或当前环境不支持删除' };
      }
      const screen = (store.screens ?? []).find((sc) => sc.id === p.screenId);
      const item = screen?.layout.find(
        (it) => it.id === p.itemId && it.data.type === 'bookmark'
      );
      if (!screen || !item) {
        return { ok: false, error: '目标书签不存在' };
      }
      const previousItem = structuredClone(item);
      store.removeScreenItem(screen.id, item.id);
      return {
        ok: true,
        undoData: {
          type: 'restore_deleted_bookmark',
          screenId: screen.id,
          previousItem,
          screenName: screen.name,
        },
      };
    }

    case 'create_bookmark_folder': {
      const p = action.payload;
      const selectedItems = p.items.filter((it) => it.selected && isSafeHttpLikeUrl(it.url));
      if (selectedItems.length === 0) {
        return { ok: false, error: '请至少勾选 1 个有效网址' };
      }

      const toBookmark = (it: (typeof selectedItems)[number]): BookmarkData => {
        const normalizedUrl = normalizeUrl(it.url);
        return {
          type: 'bookmark',
          title: (it.title || '').trim() || formatDisplayDomain(normalizedUrl) || normalizedUrl,
          url: normalizedUrl,
          background: normalizeHexColor(it.background, '#007aff'),
          iconBg: it.iconBg || '#ffffff',
          previewType: it.previewType === 'text' ? 'text' : 'icon',
          iconFit: it.iconFit === 'contain' ? 'contain' : 'cover',
          ...(it.previewType !== 'text' && it.icon ? { icon: it.icon } : {}),
        };
      };

      const folderPayload: BookmarkData | FolderData =
        selectedItems.length === 1
          ? toBookmark(selectedItems[0])
          : {
              type: 'folder',
              title: (p.title || '').trim() || '新建文件夹',
              items: selectedItems.map((it, idx) => ({
                id: `fbm_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                data: toBookmark(it),
              })),
            };

      if (p.target === 'dock') {
        if (!store.addBookmarkToDock) {
          return { ok: false, error: '当前环境不支持添加到 Dock 栏' };
        }
        const prevDockIds = new Set((store.dock ?? []).map((d) => d.id));
        const added = store.addBookmarkToDock(folderPayload);
        if (!added) {
          return { ok: false, error: 'Dock 栏已满，请先移出其他图标或改为添加到桌面' };
        }
        const latestDock = (getLatestStore ? getLatestStore() : store).dock ?? [];
        const createdDock = latestDock.find(
          (d) => (d.data.type === 'folder' || d.data.type === 'bookmark') && !prevDockIds.has(d.id)
        );
        return {
          ok: true,
          undoData: createdDock
            ? { type: 'remove_created_dock_bookmark', dockId: createdDock.id }
            : undefined,
        };
      }

      if (!store.addItemToActiveScreen) {
        return { ok: false, error: '当前环境不支持添加到桌面' };
      }
      const prevIds = new Set<string>();
      for (const sc of store.screens ?? []) {
        for (const it of sc.layout) {
          prevIds.add(`${sc.id}:${it.id}`);
        }
      }
      const added = store.addItemToActiveScreen(folderPayload, 1, 1);
      if (!added) {
        return { ok: false, error: '文件夹创建失败' };
      }
      let createdUndo: AiActionUndoData | undefined;
      const latestScreens = (getLatestStore ? getLatestStore() : store).screens ?? [];
      for (const sc of latestScreens) {
        for (const it of sc.layout) {
          if (
            (it.data.type === 'folder' || it.data.type === 'bookmark') &&
            !prevIds.has(`${sc.id}:${it.id}`)
          ) {
            createdUndo = {
              type: 'remove_created_bookmark',
              screenId: sc.id,
              itemId: it.id,
            };
            break;
          }
        }
        if (createdUndo) break;
      }
      return { ok: true, undoData: createdUndo };
    }

    case 'request_browser_permission':
      return { ok: false, error: '请在授权卡片中点击授予权限' };
  }
}

export function revertProposedAction(
  undoData: AiActionUndoData | undefined,
  store: AiActionStoreDeps
): { ok: boolean; error?: string } {
  if (!undoData) {
    return { ok: false, error: '当前操作不支持撤销' };
  }

  switch (undoData.type) {
    case 'remove_created_calendar_event':
      store.removeCalendarEvent(undoData.id);
      return { ok: true };

    case 'remove_created_todo':
      store.removeTodo(undoData.id);
      return { ok: true };

    case 'remove_created_note':
      store.removeNote(undoData.id);
      return { ok: true };

    case 'remove_created_habit':
      store.removeHabit(undoData.id);
      return { ok: true };

    case 'restore_todos':
      store.restoreTodos(undoData.items);
      return { ok: true };

    case 'restore_notes':
      store.restoreNotes(undoData.items);
      return { ok: true };

    case 'restore_habits':
      store.restoreHabits(undoData.items);
      return { ok: true };

    case 'restore_calendar_events':
      store.restoreCalendarEvents(undoData.items);
      return { ok: true };

    case 'revert_complete_todo': {
      for (const hid of undoData.historyIds) {
        store.removeTodoHistory(hid);
      }
      if (undoData.isRepeat) {
        store.updateTodo(undoData.originalTodo.id, {
          dueDate: undoData.originalTodo.dueDate,
          repeatAnchorDay: undoData.originalTodo.repeatAnchorDay,
        });
      } else {
        store.restoreTodos([undoData.originalTodo, ...undoData.childTodos]);
      }
      return { ok: true };
    }

    case 'revert_uncomplete_todo':
      store.restoreTodoHistoryItem(undoData.historyItem);
      return { ok: true };

    case 'toggle_habit_checkin':
      if (undoData.changed) {
        store.toggleHabitCheckIn(undoData.habitId, undoData.dateKey);
      }
      return { ok: true };

    case 'remove_created_countdown':
      if (!store.removeScreenItem) {
        return { ok: false, error: '当前环境不支持撤销小组件' };
      }
      store.removeScreenItem(undoData.screenId, undoData.itemId);
      return { ok: true };

    case 'restore_updated_countdown': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen) return { ok: false, error: '目标桌面不存在' };
      if (typeof undoData.stackIndex === 'number') {
        if (!store.commitGridLayout) return { ok: false, error: '当前环境不支持撤销堆叠小组件' };
        const nextLayout = screen.layout.map((it) => {
          if (it.id !== undoData.itemId || it.data.type !== 'stack') return it;
          const nextItems = it.data.items.map((child, idx) =>
            idx === undoData.stackIndex ? undoData.previousData : child
          );
          return { ...it, data: { ...it.data, items: nextItems } };
        });
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (!store.updateScreenItem) return { ok: false, error: '当前环境不支持撤销小组件' };
      store.updateScreenItem(undoData.screenId, undoData.itemId, undoData.previousData);
      return { ok: true };
    }

    case 'restore_deleted_countdown': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen || !store.commitGridLayout) {
        return { ok: false, error: '目标桌面不存在或不支持撤销' };
      }
      const exists = screen.layout.some((it) => it.id === undoData.previousItem.id);
      const nextLayout = exists
        ? screen.layout.map((it) =>
            it.id === undoData.previousItem.id ? undoData.previousItem : it
          )
        : [...screen.layout, undoData.previousItem];
      store.commitGridLayout(screen.id, nextLayout);
      return { ok: true };
    }

    case 'remove_created_bookmark':
      if (!store.removeScreenItem) {
        return { ok: false, error: '当前环境不支持撤销书签' };
      }
      store.removeScreenItem(undoData.screenId, undoData.itemId);
      return { ok: true };

    case 'remove_created_dock_bookmark':
      if (!store.removeDockItem) {
        return { ok: false, error: '当前环境不支持撤销 Dock 书签' };
      }
      store.removeDockItem(undoData.dockId);
      return { ok: true };

    case 'restore_deleted_bookmark': {
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (screen && store.commitGridLayout) {
        const exists = screen.layout.some((it) => it.id === undoData.previousItem.id);
        const nextLayout = exists
          ? screen.layout.map((it) =>
              it.id === undoData.previousItem.id ? undoData.previousItem : it
            )
          : [...screen.layout, undoData.previousItem];
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      if (store.addItemToActiveScreen && undoData.previousItem.data.type === 'bookmark') {
        const added = store.addItemToActiveScreen(undoData.previousItem.data, 1, 1);
        return added ? { ok: true } : { ok: false, error: '书签恢复失败' };
      }
      return { ok: false, error: '目标桌面不存在或不支持撤销' };
    }

    case 'restore_deleted_dock_bookmark':
      if (!store.addBookmarkToDock) {
        return { ok: false, error: '当前环境不支持撤销 Dock 书签' };
      }
      return store.addBookmarkToDock(undoData.previousItem)
        ? { ok: true }
        : { ok: false, error: 'Dock 栏已满，无法恢复该书签' };

    case 'restore_deleted_folder_bookmark': {
      if (undoData.location === 'dock') {
        if (!store.addBookmarkToDock) {
          return { ok: false, error: '当前环境不支持撤销文件夹书签' };
        }
        return store.addBookmarkToDock(undoData.bookmarkItem.data)
          ? { ok: true }
          : { ok: false, error: 'Dock 栏已满，无法恢复该书签' };
      }
      const screen = (store.screens ?? []).find((sc) => sc.id === undoData.screenId);
      if (!screen || !store.commitGridLayout) {
        return { ok: false, error: '目标桌面不存在或不支持撤销' };
      }
      const currentItem = screen.layout.find((it) => it.id === undoData.folderId);
      if (currentItem && currentItem.data.type === 'folder') {
        const exists = currentItem.data.items.some((b) => b.id === undoData.bookmarkItem.id);
        if (!exists) {
          const nextLayout = screen.layout.map((it) =>
            it.id === undoData.folderId && it.data.type === 'folder'
              ? { ...it, data: { ...it.data, items: [...it.data.items, undoData.bookmarkItem] } }
              : it
          );
          store.commitGridLayout(screen.id, nextLayout);
        }
        return { ok: true };
      }
      if (undoData.previousDesktopFolder) {
        const nextLayout = currentItem
          ? screen.layout.map((it) =>
              it.id === undoData.folderId ? undoData.previousDesktopFolder! : it
            )
          : [...screen.layout, undoData.previousDesktopFolder];
        store.commitGridLayout(screen.id, nextLayout);
        return { ok: true };
      }
      return { ok: false, error: '目标文件夹不存在，无法恢复该书签' };
    }
  }
}
