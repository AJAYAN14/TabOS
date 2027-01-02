import { PRESET_SITE_CATEGORIES, PRESET_SITES } from '../data/presets';
import { resolveWidgetDisplayLabel } from '../components/desktop/desktopDndUtils';
import {
  formatDisplayDomain,
  getBrowserPasswordManagerInfo,
  normalizeUrlForCompare,
} from '../platform/browser';
import { isZhLang, type SupportedLang } from '../i18n/types';
import type { LocaleMessages } from '../i18n';
import type { AiChatSession } from '../platform/aiSessions';
import type {
  AppLibraryGroup,
  AppLibraryItem,
  BookmarkData,
  CalendarEvent,
  CalendarGroup,
  DockItem,
  HabitItem,
  NoteItem,
  SavedWeatherCity,
  Screen,
  SearchEngine,
  TodoItem,
  TodoList,
} from '../types';
import { evaluateSpotlightMath } from './spotlightRecommendations';

export type DesktopSearchResultKind =
  | 'bookmark'
  | 'folder'
  | 'widget'
  | 'library'
  | 'calc'
  | 'note'
  | 'todo'
  | 'calendar'
  | 'habit'
  | 'ai_chat'
  | 'weather'
  | 'mail'
  | 'browser_bookmark'
  | 'browser_history'
  | 'recent_search'
  | 'web';

export interface DesktopSearchResult {
  id: string;
  kind: DesktopSearchResultKind;
  title: string;
  subtitle: string;
  screenId?: string;
  screenName?: string;
  itemId?: string;
  url?: string;
  bookmark?: BookmarkData;
  icon?: string;
  iconBg?: string;
  background?: string;
  query?: string;
  engine?: SearchEngine;
  isCustomLibrary?: boolean;
  isFolderChild?: boolean;
  calcExpression?: string;
  calcValue?: string;
  noteId?: string;
  todoId?: string;
  eventId?: string;
  habitId?: string;
  aiSessionId?: string;
  weatherCityId?: string;
  mailProvider?: 'gmail' | 'outlook';
  mailMessageId?: string;
}

export interface SearchDesktopInput {
  query: string;
  screens: Screen[];
  dock: DockItem[];
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  notes?: NoteItem[];
  todos?: TodoItem[];
  todoLists?: TodoList[];
  calendarEvents?: CalendarEvent[];
  calendars?: CalendarGroup[];
  habits?: HabitItem[];
  aiSessions?: AiChatSession[];
  weatherCities?: SavedWeatherCity[];
  lang: SupportedLang;
  t: LocaleMessages;
  defaultEngine: SearchEngine;
  maxDesktopResults?: number;
  maxLibraryResults?: number;
  maxModuleResults?: number;
}

export interface SearchDesktopOutput {
  calcResult: DesktopSearchResult | null;
  desktopResults: DesktopSearchResult[];
  libraryResults: DesktopSearchResult[];
  noteResults: DesktopSearchResult[];
  todoResults: DesktopSearchResult[];
  calendarResults: DesktopSearchResult[];
  habitResults: DesktopSearchResult[];
  aiChatResults: DesktopSearchResult[];
  weatherResults: DesktopSearchResult[];
  webResult: DesktopSearchResult | null;
}

const DEFAULT_MAX_DESKTOP = 10;
const DEFAULT_MAX_LIBRARY = 10;
const DEFAULT_MAX_MODULE = 4;

export function getDefaultSearchEngine(screens: Screen[]): SearchEngine {
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'search' && item.data.searchEngine) {
        return item.data.searchEngine;
      }
      if (item.data.type === 'stack') {
        for (const child of item.data.items) {
          if (child.type === 'search' && child.searchEngine) {
            return child.searchEngine;
          }
        }
      }
    }
  }
  return 'google';
}

function getPasswordManagerLabel(t: LocaleMessages): {
  title: string;
  url: string;
  icon: string;
} {
  const info = getBrowserPasswordManagerInfo();
  const labelMap: Record<typeof info.browser, string> = {
    chrome: t.passwordManagerChrome,
    edge: t.passwordManagerEdge,
    brave: t.passwordManagerBrave,
    opera: t.passwordManagerOpera,
    vivaldi: t.passwordManagerVivaldi,
    firefox: t.passwordManagerFirefox,
    generic: t.passwordManagerGeneric,
  };
  return {
    title: labelMap[info.browser],
    url: info.url,
    icon: info.icon,
  };
}

function matchesQuery(q: string, ...fields: Array<string | undefined>): boolean {
  if (!q) return true;
  for (const field of fields) {
    if (field && field.toLowerCase().includes(q)) {
      return true;
    }
  }
  return false;
}

export function searchDesktopAndLibrary({
  query,
  screens,
  dock,
  libraryItems,
  libraryGroups,
  notes = [],
  todos = [],
  todoLists = [],
  calendarEvents = [],
  calendars = [],
  habits = [],
  aiSessions = [],
  weatherCities = [],
  lang,
  t,
  defaultEngine,
  maxDesktopResults = DEFAULT_MAX_DESKTOP,
  maxLibraryResults = DEFAULT_MAX_LIBRARY,
  maxModuleResults = DEFAULT_MAX_MODULE,
}: SearchDesktopInput): SearchDesktopOutput {
  const trimmed = query.trim();
  const q = trimmed.toLowerCase();

  if (!q) {
    return {
      calcResult: null,
      desktopResults: [],
      libraryResults: [],
      noteResults: [],
      todoResults: [],
      calendarResults: [],
      habitResults: [],
      aiChatResults: [],
      weatherResults: [],
      webResult: null,
    };
  }

  const math = evaluateSpotlightMath(trimmed);
  const calcResult: DesktopSearchResult | null = math
    ? {
        id: `calc-${math.expression}`,
        kind: 'calc',
        title: `= ${math.result}`,
        subtitle: math.expression,
        calcExpression: math.expression,
        calcValue: math.result,
      }
    : null;

  const desktopResults: DesktopSearchResult[] = [];
  const desktopNormUrls = new Set<string>();

  const registerDesktopUrl = (url?: string) => {
    if (!url) return;
    const norm = normalizeUrlForCompare(url);
    if (norm) desktopNormUrls.add(norm);
  };

  for (const dockItem of dock) {
    const data = dockItem.data;
    if (data.type === 'bookmark') {
      registerDesktopUrl(data.url);
      if (desktopResults.length < maxDesktopResults && matchesQuery(q, data.title, data.url)) {
        desktopResults.push({
          id: `dock-${dockItem.id}`,
          kind: 'bookmark',
          title: data.title,
          subtitle: `Dock · ${formatDisplayDomain(data.url)}`,
          itemId: dockItem.id,
          url: data.url,
          bookmark: data,
          icon: data.icon,
          iconBg: data.iconBg,
          background: data.background,
        });
      }
    } else if (data.type === 'folder') {
      if (desktopResults.length < maxDesktopResults && matchesQuery(q, data.title)) {
        desktopResults.push({
          id: `dock-folder-${dockItem.id}`,
          kind: 'folder',
          title: data.title,
          subtitle: `Dock · ${data.items.length}`,
          itemId: dockItem.id,
        });
      }
      for (const child of data.items) {
        const bm = child.data;
        registerDesktopUrl(bm.url);
        if (
          q &&
          desktopResults.length < maxDesktopResults &&
          matchesQuery(q, bm.title, bm.url)
        ) {
          desktopResults.push({
            id: `dock-child-${dockItem.id}-${child.id}`,
            kind: 'bookmark',
            title: bm.title,
            subtitle: `Dock / ${data.title} · ${formatDisplayDomain(bm.url)}`,
            itemId: dockItem.id,
            url: bm.url,
            bookmark: bm,
            icon: bm.icon,
            iconBg: bm.iconBg,
            background: bm.background,
            isFolderChild: true,
          });
        }
      }
    }
  }

  for (const screen of screens) {
    for (const item of screen.layout) {
      const data = item.data;
      if (data.type === 'bookmark') {
        registerDesktopUrl(data.url);
        if (desktopResults.length < maxDesktopResults && matchesQuery(q, data.title, data.url)) {
          desktopResults.push({
            id: `screen-${screen.id}-${item.id}`,
            kind: 'bookmark',
            title: data.title,
            subtitle: `${screen.name} · ${formatDisplayDomain(data.url)}`,
            screenId: screen.id,
            screenName: screen.name,
            itemId: item.id,
            url: data.url,
            bookmark: data,
            icon: data.icon,
            iconBg: data.iconBg,
            background: data.background,
          });
        }
      } else if (data.type === 'folder') {
        if (desktopResults.length < maxDesktopResults && matchesQuery(q, data.title)) {
          desktopResults.push({
            id: `screen-folder-${screen.id}-${item.id}`,
            kind: 'folder',
            title: data.title,
            subtitle: `${screen.name} · ${data.items.length}`,
            screenId: screen.id,
            screenName: screen.name,
            itemId: item.id,
          });
        }
        for (const child of data.items) {
          const bm = child.data;
          registerDesktopUrl(bm.url);
          if (
            q &&
            desktopResults.length < maxDesktopResults &&
            matchesQuery(q, bm.title, bm.url)
          ) {
            desktopResults.push({
              id: `screen-child-${screen.id}-${item.id}-${child.id}`,
              kind: 'bookmark',
              title: bm.title,
              subtitle: `${screen.name} / ${data.title} · ${formatDisplayDomain(bm.url)}`,
              screenId: screen.id,
              screenName: screen.name,
              itemId: item.id,
              url: bm.url,
              bookmark: bm,
              icon: bm.icon,
              iconBg: bm.iconBg,
              background: bm.background,
              isFolderChild: true,
            });
          }
        }
      } else {
        const label = resolveWidgetDisplayLabel(item, t);
        if (q && label && desktopResults.length < maxDesktopResults && matchesQuery(q, label)) {
          desktopResults.push({
            id: `screen-widget-${screen.id}-${item.id}`,
            kind: 'widget',
            title: label,
            subtitle: `${screen.name} · ${t.desktopSearchWidgetTag}`,
            screenId: screen.id,
            screenName: screen.name,
            itemId: item.id,
          });
        }
      }
    }
  }

  const categoryTitleMap = new Map<string, string>();
  categoryTitleMap.set('favorites', t.appLibraryFavoritesCategory);
  for (const grp of libraryGroups) {
    categoryTitleMap.set(grp.id, grp.title);
  }
  for (const cat of PRESET_SITE_CATEGORIES) {
    categoryTitleMap.set(cat.id, isZhLang(lang) ? cat.labelZh : cat.labelEn);
  }

  const libraryResults: DesktopSearchResult[] = [];
  const seenLibraryNorms = new Set<string>(desktopNormUrls);

  for (const item of libraryItems) {
    if (libraryResults.length >= maxLibraryResults) break;
    const catTitle = categoryTitleMap.get(item.category) ?? t.appLibraryTitle;
    if (!matchesQuery(q, item.data.title, item.data.url, catTitle)) continue;
    const norm = normalizeUrlForCompare(item.data.url) || item.data.url;
    if (seenLibraryNorms.has(norm)) continue;
    seenLibraryNorms.add(norm);
    libraryResults.push({
      id: `lib-custom-${item.id}`,
      kind: 'library',
      title: item.data.title,
      subtitle: `${catTitle} · ${formatDisplayDomain(item.data.url)}`,
      url: item.data.url,
      bookmark: item.data,
      icon: item.data.icon,
      iconBg: item.data.iconBg,
      background: item.data.background,
      isCustomLibrary: true,
    });
  }

  if (libraryResults.length < maxLibraryResults && q) {
    const pm = getPasswordManagerLabel(t);
    const pmCatTitle = categoryTitleMap.get('search_apps') ?? t.appLibraryTitle;
    if (matchesQuery(q, pm.title, pm.url, pmCatTitle)) {
      const norm = normalizeUrlForCompare(pm.url) || pm.url;
      if (!seenLibraryNorms.has(norm)) {
        seenLibraryNorms.add(norm);
        libraryResults.push({
          id: 'lib-preset-password-manager',
          kind: 'library',
          title: pm.title,
          subtitle: pmCatTitle,
          url: pm.url,
          bookmark: {
            type: 'bookmark',
            title: pm.title,
            url: pm.url,
            background: '#1c1c1e',
            iconBg: '#ffffff',
            icon: pm.icon,
            previewType: 'icon',
          },
          icon: pm.icon,
          iconBg: '#ffffff',
          background: '#1c1c1e',
        });
      }
    }
  }

  if (libraryResults.length < maxLibraryResults && q) {
    for (const site of PRESET_SITES) {
      if (libraryResults.length >= maxLibraryResults) break;
      const catTitle = categoryTitleMap.get(site.category) ?? t.appLibraryTitle;
      if (!matchesQuery(q, site.title, site.url, catTitle)) continue;
      const norm = normalizeUrlForCompare(site.url) || site.url;
      if (seenLibraryNorms.has(norm)) continue;
      seenLibraryNorms.add(norm);
      const bookmark: BookmarkData = {
        type: 'bookmark',
        title: site.title,
        url: site.url,
        background: site.background,
        iconBg: site.iconBg || '#ffffff',
        icon: site.icon,
        previewType: 'icon',
      };
      libraryResults.push({
        id: `lib-preset-${site.category}-${site.url}`,
        kind: 'library',
        title: site.title,
        subtitle: `${catTitle} · ${formatDisplayDomain(site.url)}`,
        url: site.url,
        bookmark,
        icon: site.icon,
        iconBg: site.iconBg || '#ffffff',
        background: site.background,
      });
    }
  }

  const noteResults: DesktopSearchResult[] = [];
  for (const note of notes) {
    if (noteResults.length >= maxModuleResults) break;
    if (note.deletedAt) continue;
    const rawText = (note.text || '').trim();
    if (!rawText) continue;
    if (!matchesQuery(q, rawText)) continue;
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const title = lines[0] || t.desktopSearchGroupNotes;
    const subtitle = lines.slice(1).join(' ') || t.desktopSearchGroupNotes;
    noteResults.push({
      id: `note-${note.id}`,
      kind: 'note',
      title,
      subtitle,
      noteId: note.id,
    });
  }

  const todoListMap = new Map<string, string>();
  for (const list of todoLists) {
    todoListMap.set(list.id, list.name);
  }
  const todoResults: DesktopSearchResult[] = [];
  for (const todo of todos) {
    if (todoResults.length >= maxModuleResults) break;
    if (todo.dateCompleted) continue;
    const listName = (todo.listId && todoListMap.get(todo.listId)) || t.desktopSearchGroupTodos;
    if (!matchesQuery(q, todo.title, todo.text, listName)) continue;
    const metaParts = [listName];
    if (todo.dueDate) metaParts.push(todo.dueDate);
    if (todo.text?.trim()) metaParts.push(todo.text.trim());
    todoResults.push({
      id: `todo-${todo.id}`,
      kind: 'todo',
      title: todo.title || todo.text || t.desktopSearchGroupTodos,
      subtitle: metaParts.join(' · '),
      todoId: todo.id,
    });
  }

  const calendarNameMap = new Map<string, string>();
  for (const cal of calendars) {
    calendarNameMap.set(cal.id, cal.name);
  }
  const calendarResults: DesktopSearchResult[] = [];
  for (const ev of calendarEvents) {
    if (calendarResults.length >= maxModuleResults) break;
    const calName = calendarNameMap.get(ev.calendarId) || t.desktopSearchGroupCalendar;
    if (!matchesQuery(q, ev.title, ev.notes, ev.location, calName)) continue;
    const metaParts = [ev.startDate];
    if (!ev.allDay && ev.startTime) metaParts.push(ev.startTime);
    metaParts.push(calName);
    if (ev.location?.trim()) metaParts.push(ev.location.trim());
    calendarResults.push({
      id: `cal-${ev.id}`,
      kind: 'calendar',
      title: ev.title,
      subtitle: metaParts.join(' · '),
      eventId: ev.id,
    });
  }

  const habitResults: DesktopSearchResult[] = [];
  for (const habit of habits) {
    if (habitResults.length >= maxModuleResults) break;
    if (!matchesQuery(q, habit.title, habit.description)) continue;
    habitResults.push({
      id: `habit-${habit.id}`,
      kind: 'habit',
      title: habit.title,
      subtitle: habit.description?.trim() || t.desktopSearchGroupHabits,
      habitId: habit.id,
    });
  }

  const aiChatResults: DesktopSearchResult[] = [];
  for (const sess of aiSessions) {
    if (aiChatResults.length >= maxModuleResults) break;
    const titleMatched = matchesQuery(q, sess.title);
    let snippet = '';
    for (let i = sess.messages.length - 1; i >= 0; i -= 1) {
      const content = (sess.messages[i]?.content || '').replace(/\s+/g, ' ').trim();
      if (!content) continue;
      const hitIdx = content.toLowerCase().indexOf(q);
      if (hitIdx >= 0) {
        const start = Math.max(0, hitIdx - 18);
        const end = Math.min(content.length, hitIdx + q.length + 34);
        snippet = `${start > 0 ? '…' : ''}${content.slice(start, end)}${end < content.length ? '…' : ''}`;
        break;
      }
    }
    if (!titleMatched && !snippet) continue;
    aiChatResults.push({
      id: `ai-chat-${sess.id}`,
      kind: 'ai_chat',
      title: sess.title || t.desktopSearchGroupAiChats,
      subtitle: snippet || t.desktopSearchGroupAiChats,
      aiSessionId: sess.id,
    });
  }

  const weatherResults: DesktopSearchResult[] = [];
  for (const city of weatherCities) {
    if (weatherResults.length >= maxModuleResults) break;
    if (!matchesQuery(q, city.name, city.adm1, city.adm2, city.cached?.text)) continue;
    const region = [city.adm1, city.adm2].filter(Boolean).join(' · ');
    const weatherPart = city.cached
      ? `${city.cached.text || ''} ${city.cached.temp ? `${city.cached.temp}°` : ''}`.trim()
      : '';
    const subtitleParts = [weatherPart, region].filter(Boolean);
    weatherResults.push({
      id: `weather-${city.id}`,
      kind: 'weather',
      title: city.name,
      subtitle: subtitleParts.join(' · ') || t.desktopSearchGroupWeather,
      weatherCityId: city.id,
    });
  }

  const webResult: DesktopSearchResult | null = trimmed
    ? {
        id: `web-${defaultEngine}-${trimmed}`,
        kind: 'web',
        title: t.desktopSearchWebAction.replace('{query}', trimmed),
        subtitle: defaultEngine.toUpperCase(),
        query: trimmed,
        engine: defaultEngine,
      }
    : null;

  return {
    calcResult,
    desktopResults,
    libraryResults,
    noteResults,
    todoResults,
    calendarResults,
    habitResults,
    aiChatResults,
    weatherResults,
    webResult,
  };
}
