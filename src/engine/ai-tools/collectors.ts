import { isZhLang, type SupportedLang } from '../../i18n/types';
import type {
  AppLibraryGroup,
  AppLibraryItem,
  DockItem,
  Screen,
  WeatherWidgetData,
} from '../../types';
import { PRESET_SITE_CATEGORIES, PRESET_SITES } from '../../data/presets';
import { readWidgetSnapshot } from '../../platform/storage';
import type {
  BookmarkSummary,
  CalculatorWidgetRef,
  ClockWidgetRef,
  CountdownWidgetRef,
  LibraryEntrySummary,
  NoteWidgetRef,
  RssWidgetRef,
  ScreenTimeSummary,
  TodoWidgetRef,
} from './types';

export function collectWeatherWidgets(screens: readonly Screen[]): WeatherWidgetData[] {
  const result: WeatherWidgetData[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'weather') {
        result.push(item.data);
      } else if (item.data.type === 'stack') {
        for (const child of item.data.items) {
          if (child.type === 'weather') {
            result.push(child);
          }
        }
      }
    }
  }
  return result;
}

export function collectCountdownWidgets(screens: readonly Screen[]): CountdownWidgetRef[] {
  const result: CountdownWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'countdown') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          data: item.data,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'countdown') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              data: child,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectCalendarWidgets(screens: readonly Screen[]): Array<{
  refId: string;
  screenId: string;
  itemId: string;
  stackIndex?: number;
  weekStartsOn?: 0 | 1;
  viewType?: 'date' | 'month' | 'schedule' | 'timeline' | 'list';
}> {
  const result: Array<{
    refId: string;
    screenId: string;
    itemId: string;
    stackIndex?: number;
    weekStartsOn?: 0 | 1;
    viewType?: 'date' | 'month' | 'schedule' | 'timeline' | 'list';
  }> = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'calendar') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          weekStartsOn: item.data.weekStartsOn,
          viewType: item.data.viewType,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'calendar') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              weekStartsOn: child.weekStartsOn,
              viewType: child.viewType,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectClockWidgets(screens: readonly Screen[]): ClockWidgetRef[] {
  const result: ClockWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'clock') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          viewType: item.data.viewType,
          cityLabel: item.data.cityLabel,
          timeZone: item.data.timeZone,
          cities: item.data.cities ? item.data.cities.map((c) => ({ ...c })) : undefined,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'clock') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              viewType: child.viewType,
              cityLabel: child.cityLabel,
              timeZone: child.timeZone,
              cities: child.cities ? child.cities.map((c) => ({ ...c })) : undefined,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectCalculatorWidgets(screens: readonly Screen[]): CalculatorWidgetRef[] {
  const result: CalculatorWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'calculator') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          data: {
            ...item.data,
            history: item.data.history ? item.data.history.map((h) => ({ ...h })) : undefined,
          },
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'calculator') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              data: {
                ...child,
                history: child.history ? child.history.map((h) => ({ ...h })) : undefined,
              },
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectTodoWidgets(screens: readonly Screen[]): TodoWidgetRef[] {
  const result: TodoWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'todo') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          filterMode: item.data.filterMode,
          smartView: item.data.smartView,
          listId: item.data.listId,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'todo') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              filterMode: child.filterMode,
              smartView: child.smartView,
              listId: child.listId,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectRssWidgets(screens: readonly Screen[]): RssWidgetRef[] {
  const result: RssWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'rss') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          data: item.data,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'rss') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              data: child,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectNotepadWidgets(screens: readonly Screen[]): NoteWidgetRef[] {
  const result: NoteWidgetRef[] = [];
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'notepad') {
        result.push({
          refId: `${screen.id}:${item.id}`,
          screenId: screen.id,
          itemId: item.id,
          data: item.data,
        });
      } else if (item.data.type === 'stack') {
        item.data.items.forEach((child, idx) => {
          if (child.type === 'notepad') {
            result.push({
              refId: `${screen.id}:${item.id}:${idx}`,
              screenId: screen.id,
              itemId: item.id,
              stackIndex: idx,
              data: child,
            });
          }
        });
      }
    }
  }
  return result;
}

export function collectBookmarkSummaries(
  screens: readonly Screen[],
  dock: readonly DockItem[] = []
): BookmarkSummary[] {
  const result: BookmarkSummary[] = [];
  screens.forEach((screen, idx) => {
    const screenIndex = idx + 1;
    const screenName = screen.name || `Screen ${screenIndex}`;
    for (const item of screen.layout) {
      if (item.data.type === 'bookmark') {
        result.push({
          title: item.data.title || item.data.url,
          url: item.data.url,
          location: 'desktop',
          refId: `s:${screen.id}:${item.id}`,
          screenId: screen.id,
          screenIndex,
          screenName,
          itemId: item.id,
          icon: item.data.icon,
          iconBg: item.data.iconBg,
          background: item.data.background,
          previewType: item.data.previewType,
          iconFit: item.data.iconFit,
        });
      } else if (item.data.type === 'folder') {
        for (const sub of item.data.items) {
          result.push({
            title: sub.data.title || sub.data.url,
            url: sub.data.url,
            location: 'desktop',
            folderTitle: item.data.title,
            refId: `sf:${screen.id}:${item.id}:${sub.id}`,
            screenId: screen.id,
            screenIndex,
            screenName,
            folderId: item.id,
            bookmarkId: sub.id,
            icon: sub.data.icon,
            iconBg: sub.data.iconBg,
            background: sub.data.background,
            previewType: sub.data.previewType,
            iconFit: sub.data.iconFit,
          });
        }
      }
    }
  });
  for (const entry of dock) {
    if (entry.data.type === 'bookmark') {
      result.push({
        title: entry.data.title || entry.data.url,
        url: entry.data.url,
        location: 'dock',
        refId: `d:${entry.id}`,
        dockId: entry.id,
        icon: entry.data.icon,
        iconBg: entry.data.iconBg,
        background: entry.data.background,
        previewType: entry.data.previewType,
        iconFit: entry.data.iconFit,
      });
    } else if (entry.data.type === 'folder') {
      for (const sub of entry.data.items) {
        result.push({
          title: sub.data.title || sub.data.url,
          url: sub.data.url,
          location: 'dock',
          folderTitle: entry.data.title,
          refId: `df:${entry.id}:${sub.id}`,
          dockId: entry.id,
          folderId: entry.id,
          bookmarkId: sub.id,
          icon: sub.data.icon,
          iconBg: sub.data.iconBg,
          background: sub.data.background,
          previewType: sub.data.previewType,
          iconFit: sub.data.iconFit,
        });
      }
    }
  }
  return result;
}

export function collectLibrarySummaries(
  libraryItems: readonly AppLibraryItem[] = [],
  libraryGroups: readonly AppLibraryGroup[] = [],
  lang: SupportedLang = 'zh-CN'
): LibraryEntrySummary[] {
  const favoritesLabel = isZhLang(lang) ? '常用收藏' : 'Favorites';
  const groupTitleMap = new Map<string, string>();
  groupTitleMap.set('favorites', favoritesLabel);
  for (const grp of libraryGroups) {
    groupTitleMap.set(grp.id, grp.title);
  }
  for (const cat of PRESET_SITE_CATEGORIES) {
    groupTitleMap.set(cat.id, isZhLang(lang) ? cat.labelZh : cat.labelEn);
  }

  const result: LibraryEntrySummary[] = [];
  for (const item of libraryItems) {
    const categoryId = item.category || 'favorites';
    result.push({
      id: `custom:${item.id}`,
      title: item.data.title || item.data.url,
      url: item.data.url,
      categoryId,
      categoryTitle: groupTitleMap.get(categoryId) ?? favoritesLabel,
      source: 'custom',
      background: item.data.background,
      icon: item.data.icon,
      iconBg: item.data.iconBg,
      previewType: item.data.previewType,
      iconFit: item.data.iconFit,
    });
  }

  for (const cat of PRESET_SITE_CATEGORIES) {
    const categoryTitle = isZhLang(lang) ? cat.labelZh : cat.labelEn;
    for (const site of PRESET_SITES) {
      if (site.category !== cat.id) continue;
      result.push({
        id: `preset:${cat.id}:${site.url}`,
        title: site.title,
        url: site.url,
        categoryId: cat.id,
        categoryTitle,
        source: 'preset',
        background: site.background,
        icon: site.icon,
        iconBg: site.iconBg || '#ffffff',
        previewType: 'icon',
      });
    }
  }

  return result;
}

interface RawScreenTimeSnap {
  hasPerm: boolean;
  stats: {
    totalVisits: number;
    uniqueDomains?: number;
    deltaPercent?: number | null;
    topDomains?: Array<{
      domain?: string;
      label?: string;
      count?: number;
    }>;
  };
}

function isRawScreenTimeSnap(raw: unknown): raw is RawScreenTimeSnap {
  if (!raw || typeof raw !== 'object') return false;
  const cand = raw as Partial<RawScreenTimeSnap>;
  return (
    typeof cand.hasPerm === 'boolean' &&
    Boolean(cand.stats) &&
    typeof cand.stats?.totalVisits === 'number'
  );
}

export function readScreenTimeSummary(): ScreenTimeSummary | null {
  const snap = readWidgetSnapshot<RawScreenTimeSnap>('screen_time_v1', isRawScreenTimeSnap);
  if (!snap) return null;
  const topDomains = Array.isArray(snap.stats.topDomains)
    ? snap.stats.topDomains
        .filter((d) => typeof d?.domain === 'string' && typeof d?.count === 'number')
        .slice(0, 10)
        .map((d) => ({
          domain: d.domain!,
          label: typeof d.label === 'string' && d.label.trim() ? d.label.trim() : d.domain!,
          count: d.count!,
        }))
    : [];
  return {
    hasPerm: snap.hasPerm,
    totalVisits: snap.stats.totalVisits,
    uniqueDomains:
      typeof snap.stats.uniqueDomains === 'number' ? snap.stats.uniqueDomains : topDomains.length,
    deltaPercent: typeof snap.stats.deltaPercent === 'number' ? snap.stats.deltaPercent : null,
    topDomains,
  };
}
