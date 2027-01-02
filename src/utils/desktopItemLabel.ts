import { createContext } from 'react';
import type { LocaleMessages } from '../i18n';
import type { WidgetData, WidgetType } from '../types';

export const DESKTOP_HOVER_TOOLTIP_DWELL_MS = 500;
export const DESKTOP_HOVER_TOOLTIP_IDLE_MS = 1800;

/**
 * Provides the hover tooltip label for 1x1 desktop icons (Bookmark / Folder)
 * rendered inside ScreenGrid in label-less mode, without affecting FolderModal or Dock.
 */
export const DesktopIconHoverTooltipContext = createContext<string | undefined>(undefined);

export function resolveDesktopItemLabel(data: WidgetData, t: LocaleMessages): string {
  switch (data.type) {
    case 'bookmark':
    case 'folder':
      return data.title?.trim() ?? '';

    case 'stack': {
      if (!data.items || data.items.length === 0) {
        return t.stackWidget;
      }
      const idx = Math.max(0, Math.min(data.activeIndex ?? 0, data.items.length - 1));
      const activeChild = data.items[idx];
      return activeChild ? resolveDesktopItemLabel(activeChild, t) : t.stackWidget;
    }

    case 'countdown':
      return data.title?.trim() || t.countdownWidget;

    case 'rss':
      return data.title?.trim() || t.rssWidget;

    case 'bookmarks-folder':
      return data.folderTitle?.trim() || t.bookmarksFolderWidget;

    default: {
      const widgetTypeTitleMap: Partial<Record<WidgetType, string>> = {
        calendar: t.calendarWidget,
        clock: t.clockWidget,
        search: t.searchWidget,
        notepad: t.notepadWidget,
        todo: t.todoWidget,
        habits: t.habitsWidget,
        countdown: t.countdownWidget,
        weather: t.weatherWidget,
        calculator: t.calculatorWidget,
        rss: t.rssWidget,
        translate: t.translateWidget,
        mail: t.mailWidget,
        ai: t.aiWidget,
        'ai-quota': t.aiQuotaWidget,
        history: t.historyWidget,
        'bookmarks-folder': t.bookmarksFolderWidget,
        'screen-time': t.screenTimeWidget,
        'system-monitor': t.systemMonitorWidget,
        downloads: t.downloadsWidget,
        finance: t.financeWidget,
      };
      return widgetTypeTitleMap[data.type]?.trim() ?? '';
    }
  }
}
