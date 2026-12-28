import type { ScreenItem, WidgetData } from '../types';
import { useAppStore } from '../store/useAppStore';
import { useToastStore } from '../store/useToastStore';
import type { DesktopSnapshot } from '../store/slices/types';
import { getT } from '../i18n';

function captureDesktopSnapshot(): DesktopSnapshot {
  const s = useAppStore.getState();
  return {
    screens: structuredClone(s.screens),
    activeScreenId: s.activeScreenId,
    dock: structuredClone(s.dock),
  };
}

function showUndoableDesktopToast(message: string, snapshot: DesktopSnapshot): void {
  const t = getT();
  useToastStore.getState().showToast({
    message,
    undoLabel: t.undo,
    onUndo: () => {
      useAppStore.getState().restoreDesktopSnapshot(snapshot);
      useToastStore.getState().showToast({
        message: getT().undone,
        variant: 'success',
        durationMs: 2000,
      });
    },
  });
}

export function getScreenItemLabel(item: ScreenItem): string | null {
  const d = item.data;
  if (d.type === 'bookmark' || d.type === 'folder') {
    return d.title?.trim() || null;
  }
  const t = getT();
  const map: Record<string, string> = {
    clock: t.clockWidget,
    search: t.searchWidget,
    notepad: t.notepadWidget,
    todo: t.todoWidget,
    habits: t.habitsWidget,
    weather: t.weatherWidget,
    calendar: t.calendarWidget,
    countdown: t.countdownWidget,
    calculator: t.calculatorWidget,
    translate: t.translateWidget,
    mail: t.mailWidget,
    ai: t.aiWidget,
    rss: t.rssWidget,
    shortcuts: t.shortcutsWidget,
    'screen-time': t.screenTimeWidget,
    'system-monitor': t.systemMonitorWidget,
    history: t.historyWidget,
    downloads: t.downloadsWidget,
    'bookmarks-folder': t.bookmarksFolderWidget,
    stack: t.stackWidget,
  };
  return map[d.type] ?? null;
}

export function removeScreenItemWithUndo(screenId: string, itemId: string): void {
  const state = useAppStore.getState();
  const screen = state.screens.find((sc) => sc.id === screenId);
  const target = screen?.layout.find((it) => it.id === itemId);
  if (!target) {
    state.removeScreenItem(screenId, itemId);
    return;
  }
  const snapshot = captureDesktopSnapshot();
  const label = getScreenItemLabel(target);
  const t = getT();
  state.removeScreenItem(screenId, itemId);
  const message = label
    ? t.toastRemovedItem.replace('{name}', label)
    : t.toastRemovedWidget;
  showUndoableDesktopToast(message, snapshot);
}

export function replaceScreenItemWithUndo(
  screenId: string,
  itemId: string,
  nextData: WidgetData
): boolean {
  const state = useAppStore.getState();
  const screen = state.screens.find((sc) => sc.id === screenId);
  const target = screen?.layout.find((it) => it.id === itemId);
  if (!target) return false;
  const snapshot = captureDesktopSnapshot();
  const fromLabel = getScreenItemLabel(target);
  const toLabel = getScreenItemLabel({ ...target, data: nextData });
  const ok = state.replaceScreenItem(screenId, itemId, nextData);
  if (!ok) return false;
  const t = getT();
  const message =
    fromLabel && toLabel
      ? t.toastReplacedItem.replace('{from}', fromLabel).replace('{to}', toLabel)
      : t.toastReplacedWidget;
  showUndoableDesktopToast(message, snapshot);
  return true;
}

export function removeDockItemWithUndo(dockId: string): void {
  const state = useAppStore.getState();
  const target = state.dock.find((d) => d.id === dockId);
  if (!target) {
    state.removeDockItem(dockId);
    return;
  }
  const snapshot = captureDesktopSnapshot();
  const label = target.data.title?.trim() || '';
  const t = getT();
  state.removeDockItem(dockId);
  const message = label
    ? t.toastRemovedDockItem.replace('{name}', label)
    : t.removeFromDock;
  showUndoableDesktopToast(message, snapshot);
}

export function unstackWidgetWithUndo(screenId: string, stackItemId: string): void {
  const state = useAppStore.getState();
  const snapshot = captureDesktopSnapshot();
  state.unstackWidget(screenId, stackItemId);
  showUndoableDesktopToast(getT().toastUnstacked, snapshot);
}

export function removeBookmarkFromFolderWithUndo(
  location: 'grid' | 'dock',
  folderId: string,
  bookmarkId: string,
  bookmarkTitle?: string
): void {
  const state = useAppStore.getState();
  const snapshot = captureDesktopSnapshot();
  state.removeBookmarkFromFolder(location, folderId, bookmarkId);
  const t = getT();
  const message = bookmarkTitle?.trim()
    ? t.toastRemovedBookmark.replace('{name}', bookmarkTitle.trim())
    : t.toastRemovedWidget;
  showUndoableDesktopToast(message, snapshot);
}

export function removeScreenWithUndo(screenId: string): boolean {
  const state = useAppStore.getState();
  if (state.screens.length <= 1) return false;
  const target = state.screens.find((sc) => sc.id === screenId);
  if (!target) return false;
  const snapshot = captureDesktopSnapshot();
  state.removeScreen(screenId);
  const t = getT();
  showUndoableDesktopToast(
    t.toastDeletedScreen.replace('{name}', target.name),
    snapshot
  );
  return true;
}

export function resetDesktopLayoutWithUndo(): void {
  const state = useAppStore.getState();
  const snapshot = captureDesktopSnapshot();
  state.resetDesktopLayout();
  showUndoableDesktopToast(getT().toastLayoutReset, snapshot);
}
