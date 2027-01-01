import { isZhLang } from '../../i18n/types';
import type {
  AppLibraryGroup,
  AppLibraryItem,
  BookmarkData,
  CalendarWidgetData,
  DockItem,
  FolderData,
  GridPosition,
  Screen,
  ScreenItem,
  SearchData,
  StackChildWidgetData,
  WeatherWidgetData,
  WidgetData,
  WidgetStackData,
} from '../../types';
import {
  MAX_STACK_ITEMS,
  findFirstFreeSlot,
  resolveGridInsert,
  resolveGridResize,
} from '../../engine/grid';
import { removeStackRuntimeEntry } from '../../platform/smartRotateStorage';
import {
  getStackSupportedSizes,
  getWidgetSupportedSizes,
} from '../../components/widgets/widgetTheme';
import {
  DOCK_MAX_LENGTH,
  cleanupEmptyScreens,
  dissolveFolderIfSingle,
  uid,
} from './persistence';
import type { CommitFn, DesktopSlice, StoreGet } from './types';

function normalizeWidgetAddSize(
  data: WidgetData,
  w: number,
  h: number
): { w: number; h: number } {
  if (data.type === 'bookmark' || data.type === 'folder') {
    return { w: 1, h: 1 };
  }
  const supported =
    data.type === 'stack'
      ? getStackSupportedSizes(data.items)
      : getWidgetSupportedSizes(data.type);
  if (supported.length === 0) {
    return { w, h };
  }
  if (supported.some((opt) => opt.w === w && opt.h === h)) {
    return { w, h };
  }
  return { w: supported[0].w, h: supported[0].h };
}

function collectWidgetsByType<K extends StackChildWidgetData['type']>(
  screens: Screen[],
  type: K
): Array<Extract<StackChildWidgetData, { type: K }>> {
  const list: Array<Extract<StackChildWidgetData, { type: K }>> = [];
  for (const sc of screens) {
    for (const item of sc.layout) {
      if (item.data.type === type) {
        list.push(item.data as Extract<StackChildWidgetData, { type: K }>);
      } else if (item.data.type === 'stack') {
        for (const sub of item.data.items) {
          if (sub.type === type) {
            list.push(sub as Extract<StackChildWidgetData, { type: K }>);
          }
        }
      }
    }
  }
  return list;
}

function findLinkedDefaults<K extends StackChildWidgetData['type']>(
  screens: Screen[],
  type: K
): Partial<Extract<StackChildWidgetData, { type: K }>> | null {
  const list = collectWidgetsByType(screens, type);
  if (list.length === 0) return null;

  switch (type) {
    case 'weather': {
      const weatherList = list as WeatherWidgetData[];
      const tpl =
        weatherList.find((w) => w.locationMode === 'custom' && Boolean(w.customLocationId)) ??
        weatherList.find((w) => Boolean(w.apiHost || w.apiKey || w.cached)) ??
        weatherList[0];
      return {
        locationMode: tpl.locationMode,
        customLocationId: tpl.customLocationId,
        customLocationName: tpl.customLocationName,
        apiHost: tpl.apiHost,
        apiKey: tpl.apiKey,
        cached: tpl.cached,
      } as Partial<Extract<StackChildWidgetData, { type: K }>>;
    }
    case 'search': {
      const tpl = (list as SearchData[])[0];
      return {
        searchEngine: tpl.searchEngine,
        searchCategory: tpl.searchCategory,
        ...(tpl.searchCategories ? { searchCategories: tpl.searchCategories } : {}),
      } as Partial<Extract<StackChildWidgetData, { type: K }>>;
    }
    case 'calendar': {
      const calendarList = list as CalendarWidgetData[];
      const tpl = calendarList.find((c) => c.weekStartsOn !== undefined) ?? calendarList[0];
      return (tpl.weekStartsOn !== undefined
        ? { weekStartsOn: tpl.weekStartsOn }
        : null) as Partial<Extract<StackChildWidgetData, { type: K }>> | null;
    }
    default:
      return null;
  }
}

function applyLinkedDefaultsToChild(
  sub: StackChildWidgetData,
  screens: Screen[]
): StackChildWidgetData {
  if (
    sub.type !== 'weather' &&
    sub.type !== 'search' &&
    sub.type !== 'calendar'
  ) {
    return sub;
  }
  const defaults = findLinkedDefaults(screens, sub.type);
  return defaults ? ({ ...sub, ...defaults } as StackChildWidgetData) : sub;
}

function applyLinkedDefaultsToData(data: WidgetData, screens: Screen[]): WidgetData {
  if (data.type === 'bookmark' || data.type === 'folder') return data;
  if (data.type === 'stack') {
    const nextItems = data.items.map((sub) => applyLinkedDefaultsToChild(sub, screens));
    return { ...data, items: nextItems };
  }
  return applyLinkedDefaultsToChild(data, screens);
}

function isSameWeatherSource(a: WeatherWidgetData, b: WeatherWidgetData): boolean {
  return (
    a.locationMode === b.locationMode &&
    (a.customLocationId ?? '') === (b.customLocationId ?? '') &&
    (a.apiHost ?? '') === (b.apiHost ?? '') &&
    (a.apiKey ?? '') === (b.apiKey ?? '')
  );
}

function mapWidgetsByType<K extends StackChildWidgetData['type']>(
  screens: Screen[],
  type: K,
  patch: Partial<Extract<StackChildWidgetData, { type: K }>>,
  predicate?: (widget: Extract<StackChildWidgetData, { type: K }>) => boolean
): Screen[] {
  return screens.map((sc) => ({
    ...sc,
    layout: sc.layout.map((it) => {
      if (it.data.type === type) {
        const typed = it.data as Extract<StackChildWidgetData, { type: K }>;
        if (predicate && !predicate(typed)) return it;
        return { ...it, data: { ...typed, ...patch } as WidgetData };
      }
      if (it.data.type === 'stack') {
        let changed = false;
        const nextItems = it.data.items.map((sub) => {
          if (sub.type !== type) return sub;
          const typed = sub as Extract<StackChildWidgetData, { type: K }>;
          if (predicate && !predicate(typed)) return sub;
          changed = true;
          return { ...typed, ...patch } as StackChildWidgetData;
        });
        return changed ? { ...it, data: { ...it.data, items: nextItems } } : it;
      }
      return it;
    }),
  }));
}

export function createDesktopSlice(commit: CommitFn, get: StoreGet): DesktopSlice {
  return {
    setActiveScreen: (screenId) => commit(() => ({ activeScreenId: screenId })),

    addScreen: (name) => {
      const id = uid('screen');
      commit((s) => ({
        screens: [
          ...s.screens,
          { id, name: name || `Screen ${s.screens.length + 1}`, layout: [] },
        ],
        activeScreenId: id,
      }));
      return id;
    },

    removeScreen: (screenId) =>
      commit((s) => {
        if (s.screens.length <= 1) return {};
        const removedIdx = s.screens.findIndex((sc) => sc.id === screenId);
        if (removedIdx === -1) return {};
        const nextScreens = s.screens.filter((sc) => sc.id !== screenId);
        const nextActive =
          s.activeScreenId === screenId
            ? nextScreens[Math.min(removedIdx, nextScreens.length - 1)].id
            : s.activeScreenId;
        return { screens: nextScreens, activeScreenId: nextActive };
      }),

    renameScreen: (screenId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commit((s) => ({
        screens: s.screens.map((sc) => (sc.id === screenId ? { ...sc, name: trimmed } : sc)),
      }));
    },

    reorderScreens: (fromIndex, toIndex) =>
      commit((s) => {
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= s.screens.length ||
          toIndex >= s.screens.length
        ) {
          return {};
        }
        const next = [...s.screens];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return { screens: next };
      }),

    removeEmptyScreens: () =>
      commit((s) => cleanupEmptyScreens(s.screens, s.activeScreenId)),

    restoreDesktopSnapshot: (snapshot) =>
      commit(() => ({
        screens: structuredClone(snapshot.screens),
        activeScreenId: snapshot.activeScreenId,
        dock: structuredClone(snapshot.dock),
      })),

    addItemToActiveScreen: (data, w = 1, h = 1, targetPos) => {
      const s = get();
      const linkedData = applyLinkedDefaultsToData(data, s.screens);
      const { w: safeW, h: safeH } = normalizeWidgetAddSize(linkedData, w, h);
      const active = s.screens.find((sc) => sc.id === s.activeScreenId) ?? s.screens[0];
      if (targetPos) {
        const candidateItem: ScreenItem = {
          id: uid('item'),
          position: { x: targetPos.x, y: targetPos.y, w: safeW, h: safeH },
          data: linkedData,
        };
        const insertedLayout = resolveGridInsert(active.layout, candidateItem);
        if (insertedLayout) {
          commit((state) => ({
            screens: state.screens.map((sc) =>
              sc.id === active.id ? { ...sc, layout: insertedLayout } : sc
            ),
          }));
          return true;
        }
      }
      const slot = findFirstFreeSlot(active.layout, safeW, safeH);
      if (slot) {
        const newItem: ScreenItem = { id: uid('item'), position: slot, data: linkedData };
        commit((state) => ({
          screens: state.screens.map((sc) =>
            sc.id === active.id ? { ...sc, layout: [...sc.layout, newItem] } : sc
          ),
        }));
        return true;
      }
      const newScreenId = uid('screen');
      const newItem: ScreenItem = {
        id: uid('item'),
        position: { x: 0, y: 0, w: safeW, h: safeH },
        data: linkedData,
      };
      commit((state) => ({
        screens: [
          ...state.screens,
          { id: newScreenId, name: `Screen ${state.screens.length + 1}`, layout: [newItem] },
        ],
        activeScreenId: newScreenId,
      }));
      return true;
    },

    updateScreenItem: (screenId, itemId, patch) =>
      commit((s) => ({
        screens: s.screens.map((sc) =>
          sc.id !== screenId
            ? sc
            : {
                ...sc,
                layout: sc.layout.map((it) =>
                  it.id === itemId ? { ...it, data: { ...it.data, ...patch } as WidgetData } : it
                ),
              }
        ),
      })),

    syncWeatherWidgets: (patch, matchSource) =>
      commit((s) => ({
        screens: mapWidgetsByType(
          s.screens,
          'weather',
          patch,
          matchSource ? (w) => isSameWeatherSource(w, matchSource) : undefined
        ),
      })),

    syncWidgetsByType: (type, patch) =>
      commit((s) => ({
        screens: mapWidgetsByType(s.screens, type, patch),
      })),

    resizeScreenItem: (screenId, itemId, w, h) => {
      const s = get();
      const targetScreen = s.screens.find((sc) => sc.id === screenId);
      if (!targetScreen) return false;
      const nextLayout = resolveGridResize(targetScreen.layout, itemId, w, h);
      if (!nextLayout) return false;
      commit((state) => ({
        screens: state.screens.map((sc) =>
          sc.id === screenId ? { ...sc, layout: nextLayout } : sc
        ),
      }));
      return true;
    },

    removeScreenItem: (screenId, itemId) => {
      removeStackRuntimeEntry(itemId);
      commit((s) => {
        const nextScreens = s.screens.map((sc) =>
          sc.id !== screenId ? sc : { ...sc, layout: sc.layout.filter((it) => it.id !== itemId) }
        );
        return cleanupEmptyScreens(nextScreens, s.activeScreenId);
      });
    },

    replaceScreenItem: (screenId, itemId, nextData) => {
      if (nextData.type === 'bookmark' || nextData.type === 'folder') return false;
      const s = get();
      const targetScreen = s.screens.find((sc) => sc.id === screenId);
      const targetItem = targetScreen?.layout.find((it) => it.id === itemId);
      if (!targetItem) return false;
      if (targetItem.data.type === 'bookmark' || targetItem.data.type === 'folder') return false;
      if (targetItem.data.type === 'stack') {
        removeStackRuntimeEntry(itemId);
      }
      commit((state) => ({
        screens: state.screens.map((sc) =>
          sc.id !== screenId
            ? sc
            : {
                ...sc,
                layout: sc.layout.map((it) =>
                  it.id === itemId
                    ? { ...it, data: structuredClone(nextData) }
                    : it
                ),
              }
        ),
      }));
      return true;
    },

    moveScreenItemToScreen: (fromScreenId, itemId, toScreenId, targetPos) => {
      const s = get();
      if (fromScreenId === toScreenId) return false;
      const from = s.screens.find((x) => x.id === fromScreenId);
      const to = s.screens.find((x) => x.id === toScreenId);
      const item = from?.layout.find((i) => i.id === itemId);
      if (!from || !to || !item) return false;

      let nextToLayout: ScreenItem[] | null = null;
      if (targetPos) {
        const tempItem: ScreenItem = {
          ...item,
          position: { x: targetPos.x, y: targetPos.y, w: item.position.w, h: item.position.h },
        };
        nextToLayout = resolveGridInsert(to.layout, tempItem);
      }
      if (!nextToLayout) {
        const free = findFirstFreeSlot(to.layout, item.position.w, item.position.h);
        if (!free) return false;
        nextToLayout = [...to.layout, { ...item, position: free }];
      }

      commit((state) => {
        const nextScreens = state.screens.map((sc) => {
          if (sc.id === fromScreenId) {
            return { ...sc, layout: sc.layout.filter((i) => i.id !== itemId) };
          }
          if (sc.id === toScreenId) {
            return { ...sc, layout: nextToLayout! };
          }
          return sc;
        });
        return cleanupEmptyScreens(nextScreens, toScreenId);
      });
      return true;
    },

    commitGridLayout: (screenId, layout) =>
      commit((s) => ({
        screens: s.screens.map((x) => (x.id === screenId ? { ...x, layout } : x)),
      })),

    mergeBookmarkIntoTarget: (screenId, draggedId, targetId) =>
      commit((s) => {
        const sc = s.screens.find((x) => x.id === screenId);
        if (!sc) return {};
        const dragged = sc.layout.find((i) => i.id === draggedId);
        const target = sc.layout.find((i) => i.id === targetId);
        if (!dragged || !target || dragged.data.type !== 'bookmark') return {};

        const bmData = dragged.data;
        if (target.data.type === 'folder') {
          return {
            screens: s.screens.map((x) =>
              x.id !== screenId
                ? x
                : {
                    ...x,
                    layout: x.layout
                      .filter((i) => i.id !== draggedId)
                      .map((i) =>
                        i.id === targetId && i.data.type === 'folder'
                          ? {
                              ...i,
                              data: {
                                ...i.data,
                                items: [...i.data.items, { id: uid('fbm'), data: bmData }],
                              },
                            }
                          : i
                      ),
                  }
            ),
          };
        }

        if (target.data.type === 'bookmark') {
          const folderData: FolderData = {
            type: 'folder',
            title: isZhLang(s.settings.lang) ? '文件夹' : 'Folder',
            items: [
              { id: uid('fbm'), data: target.data },
              { id: uid('fbm'), data: bmData },
            ],
          };
          return {
            screens: s.screens.map((x) =>
              x.id !== screenId
                ? x
                : {
                    ...x,
                    layout: x.layout
                      .filter((i) => i.id !== draggedId)
                      .map((i) => (i.id === targetId ? { ...i, data: folderData } : i)),
                  }
            ),
          };
        }

        return {};
      }),

    mergeWidgetsIntoStack: (screenId, draggedId, targetId) => {
      get().mergeWidgetsIntoStackAcrossScreens(screenId, draggedId, screenId, targetId);
    },

    mergeWidgetsIntoStackAcrossScreens: (fromScreenId, draggedId, toScreenId, targetId) => {
      const s = get();
      if (fromScreenId === toScreenId && draggedId === targetId) return false;
      const fromSc = s.screens.find((x) => x.id === fromScreenId);
      const toSc = s.screens.find((x) => x.id === toScreenId);
      if (!fromSc || !toSc) return false;
      const dragged = fromSc.layout.find((i) => i.id === draggedId);
      const target = toSc.layout.find((i) => i.id === targetId);
      if (!dragged || !target) return false;
      if (
        dragged.data.type === 'bookmark' ||
        dragged.data.type === 'folder' ||
        target.data.type === 'bookmark' ||
        target.data.type === 'folder'
      ) {
        return false;
      }
      if (
        dragged.position.w !== target.position.w ||
        dragged.position.h !== target.position.h
      ) {
        return false;
      }

      const expandChildren = (data: WidgetData): StackChildWidgetData[] => {
        if (data.type === 'stack') return data.items;
        if (data.type === 'bookmark' || data.type === 'folder') return [];
        return [data];
      };

      const targetItems = expandChildren(target.data);
      const draggedItems = expandChildren(dragged.data);
      if (targetItems.length + draggedItems.length > MAX_STACK_ITEMS) return false;
      const mergedItems = [...targetItems, ...draggedItems];
      if (mergedItems.length < 2) return false;

      const resolvedAutoRotate =
        target.data.type === 'stack'
          ? (target.data.autoRotate ?? true)
          : dragged.data.type === 'stack'
          ? (dragged.data.autoRotate ?? true)
          : true;
      const nextStack: WidgetStackData = {
        type: 'stack',
        items: mergedItems,
        activeIndex: Math.min(targetItems.length, mergedItems.length - 1),
        autoRotate: resolvedAutoRotate,
      };
      removeStackRuntimeEntry(draggedId);

      commit((state) => {
        if (fromScreenId === toScreenId) {
          return {
            screens: state.screens.map((x) =>
              x.id !== toScreenId
                ? x
                : {
                    ...x,
                    layout: x.layout
                      .filter((i) => i.id !== draggedId)
                      .map((i) => (i.id === targetId ? { ...i, data: nextStack } : i)),
                  }
            ),
          };
        }
        const nextScreens = state.screens.map((x) => {
          if (x.id === fromScreenId) {
            return { ...x, layout: x.layout.filter((i) => i.id !== draggedId) };
          }
          if (x.id === toScreenId) {
            return {
              ...x,
              layout: x.layout.map((i) => (i.id === targetId ? { ...i, data: nextStack } : i)),
            };
          }
          return x;
        });
        return cleanupEmptyScreens(nextScreens, toScreenId);
      });
      return true;
    },

    unstackWidget: (screenId, stackItemId) => {
      const s = get();
      const sc = s.screens.find((x) => x.id === screenId);
      const stackItem = sc?.layout.find((i) => i.id === stackItemId);
      if (!sc || !stackItem || stackItem.data.type !== 'stack') return;
      removeStackRuntimeEntry(stackItemId);

      const children = stackItem.data.items;
      if (children.length === 0) return;
      if (children.length === 1) {
        commit((state) => ({
          screens: state.screens.map((x) =>
            x.id !== screenId
              ? x
              : {
                  ...x,
                  layout: x.layout.map((it) =>
                    it.id === stackItemId ? { ...it, data: children[0] } : it
                  ),
                }
          ),
        }));
        return;
      }

      const activeIdx = Math.max(
        0,
        Math.min(stackItem.data.activeIndex ?? 0, children.length - 1)
      );
      const primary = children[activeIdx];
      const others = children.filter((_, idx) => idx !== activeIdx);
      const { w, h } = stackItem.position;

      let nextCurrentLayout: ScreenItem[] = sc.layout.map((it) =>
        it.id === stackItemId ? { ...it, data: primary } : it
      );
      const overflowScreens: { id: string; name: string; layout: ScreenItem[] }[] = [];
      let nextScreenNum = s.screens.length + 1;

      for (const child of others) {
        const slot = findFirstFreeSlot(nextCurrentLayout, w, h);
        if (slot) {
          nextCurrentLayout = [...nextCurrentLayout, { id: uid('item'), position: slot, data: child }];
        } else {
          const newScId = uid('screen');
          overflowScreens.push({
            id: newScId,
            name: `Screen ${nextScreenNum++}`,
            layout: [{ id: uid('item'), position: { x: 0, y: 0, w, h }, data: child }],
          });
        }
      }

      commit((state) => ({
        screens: [
          ...state.screens.map((x) =>
            x.id === screenId ? { ...x, layout: nextCurrentLayout } : x
          ),
          ...overflowScreens,
        ],
      }));
    },

    releaseStackChildToScreen: (screenId, stackItemId, childIndex) => {
      const s = get();
      const sc = s.screens.find((x) => x.id === screenId);
      const stackItem = sc?.layout.find((i) => i.id === stackItemId);
      if (!sc || !stackItem || stackItem.data.type !== 'stack') return;
      removeStackRuntimeEntry(stackItemId);

      const children = stackItem.data.items;
      if (children.length <= 1 || childIndex < 0 || childIndex >= children.length) return;

      const released = children[childIndex];
      const remaining = children.filter((_, idx) => idx !== childIndex);
      const prevActive = Math.max(
        0,
        Math.min(stackItem.data.activeIndex ?? 0, children.length - 1)
      );
      const nextActive =
        childIndex < prevActive
          ? prevActive - 1
          : Math.min(prevActive, remaining.length - 1);

      const updatedStackData: WidgetData =
        remaining.length === 1
          ? remaining[0]
          : {
              type: 'stack',
              items: remaining,
              activeIndex: nextActive,
              autoRotate: stackItem.data.autoRotate ?? true,
            };
      if (remaining.length === 1) {
        removeStackRuntimeEntry(stackItemId);
      }

      const { w, h } = stackItem.position;
      const nextCurrentLayout: ScreenItem[] = sc.layout.map((it) =>
        it.id === stackItemId ? { ...it, data: updatedStackData } : it
      );
      const slot = findFirstFreeSlot(nextCurrentLayout, w, h);

      if (slot) {
        commit((state) => ({
          screens: state.screens.map((x) =>
            x.id === screenId
              ? {
                  ...x,
                  layout: [
                    ...nextCurrentLayout,
                    { id: uid('item'), position: slot, data: released },
                  ],
                }
              : x
          ),
        }));
      } else {
        const newScId = uid('screen');
        const nextScreenNum = s.screens.length + 1;
        commit((state) => ({
          screens: [
            ...state.screens.map((x) =>
              x.id === screenId ? { ...x, layout: nextCurrentLayout } : x
            ),
            {
              id: newScId,
              name: `Screen ${nextScreenNum}`,
              layout: [{ id: uid('item'), position: { x: 0, y: 0, w, h }, data: released }],
            },
          ],
        }));
      }
    },

    setStackActiveIndex: (screenId, stackItemId, index) =>
      commit((s) => ({
        screens: s.screens.map((sc) =>
          sc.id !== screenId
            ? sc
            : {
                ...sc,
                layout: sc.layout.map((it) => {
                  if (it.id !== stackItemId || it.data.type !== 'stack') return it;
                  const len = it.data.items.length;
                  if (len === 0) return it;
                  const safeIndex = ((index % len) + len) % len;
                  return { ...it, data: { ...it.data, activeIndex: safeIndex } };
                }),
              }
        ),
      })),

    updateFolderTitle: (location, folderId, title) =>
      commit((s) => {
        if (location === 'dock') {
          return {
            dock: s.dock.map((d) =>
              d.id === folderId && d.data.type === 'folder'
                ? { ...d, data: { ...d.data, title } }
                : d
            ),
          };
        }
        return {
          screens: s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((it) =>
              it.id === folderId && it.data.type === 'folder'
                ? { ...it, data: { ...it.data, title } }
                : it
            ),
          })),
        };
      }),

    updateBookmarkInFolder: (location, folderId, bookmarkId, patch) =>
      commit((s) => {
        const mapFolder = (f: FolderData): FolderData => ({
          ...f,
          items: f.items.map((bm) =>
            bm.id === bookmarkId ? { ...bm, data: { ...bm.data, ...patch } } : bm
          ),
        });
        if (location === 'dock') {
          return {
            dock: s.dock.map((d) =>
              d.id === folderId && d.data.type === 'folder'
                ? { ...d, data: mapFolder(d.data) }
                : d
            ),
          };
        }
        return {
          screens: s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((it) =>
              it.id === folderId && it.data.type === 'folder'
                ? { ...it, data: mapFolder(it.data) }
                : it
            ),
          })),
        };
      }),

    removeBookmarkFromFolder: (location, folderId, bookmarkId) =>
      commit((s) => {
        const filterFolder = (f: FolderData): FolderData => ({
          ...f,
          items: f.items.filter((bm) => bm.id !== bookmarkId),
        });
        let nextScreens = s.screens;
        let nextDock = s.dock;
        if (location === 'dock') {
          nextDock = s.dock.map((d) =>
            d.id === folderId && d.data.type === 'folder'
              ? { ...d, data: filterFolder(d.data) }
              : d
          );
        } else {
          nextScreens = s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((it) =>
              it.id === folderId && it.data.type === 'folder'
                ? { ...it, data: filterFolder(it.data) }
                : it
            ),
          }));
        }
        return dissolveFolderIfSingle(nextScreens, nextDock, location, folderId);
      }),

    reorderFolderItems: (location, folderId, fromBookmarkId, toBookmarkId) =>
      commit((s) => {
        if (fromBookmarkId === toBookmarkId) return {};
        const reorder = (f: FolderData): FolderData => {
          const fromIdx = f.items.findIndex((i) => i.id === fromBookmarkId);
          const toIdx = f.items.findIndex((i) => i.id === toBookmarkId);
          if (fromIdx === -1 || toIdx === -1) return f;
          const next = [...f.items];
          const [moved] = next.splice(fromIdx, 1);
          next.splice(toIdx, 0, moved);
          return { ...f, items: next };
        };
        if (location === 'dock') {
          return {
            dock: s.dock.map((d) =>
              d.id === folderId && d.data.type === 'folder'
                ? { ...d, data: reorder(d.data) }
                : d
            ),
          };
        }
        return {
          screens: s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((it) =>
              it.id === folderId && it.data.type === 'folder'
                ? { ...it, data: reorder(it.data) }
                : it
            ),
          })),
        };
      }),

    moveBookmarkOutOfFolder: (location, folderId, bookmarkId, destination, targetPos) => {
      const s = get();
      let folder: FolderData | null = null;
      if (location === 'dock') {
        const found = s.dock.find((d) => d.id === folderId);
        if (found?.data.type === 'folder') folder = found.data;
      } else {
        for (const sc of s.screens) {
          const found = sc.layout.find((it) => it.id === folderId);
          if (found?.data.type === 'folder') {
            folder = found.data;
            break;
          }
        }
      }
      const target = folder?.items.find((bm) => bm.id === bookmarkId);
      if (!folder || !target) return false;

      if (destination === 'dock') {
        if (s.dock.length >= DOCK_MAX_LENGTH) return false;
        commit((state) => ({
          dock: [...state.dock, { id: uid('dock'), data: target.data }],
        }));
      } else if (targetPos) {
        const active = s.screens.find((sc) => sc.id === s.activeScreenId) ?? s.screens[0];
        const newId = uid('item');
        const tempPos: GridPosition = { x: targetPos.x, y: targetPos.y, w: 1, h: 1 };
        const resolved = resolveGridInsert(active.layout, {
          id: newId,
          position: tempPos,
          data: target.data,
        });
        if (resolved) {
          commit((state) => ({
            screens: state.screens.map((sc) =>
              sc.id === active.id ? { ...sc, layout: resolved } : sc
            ),
          }));
        } else {
          get().addItemToActiveScreen(target.data, 1, 1);
        }
      } else {
        get().addItemToActiveScreen(target.data, 1, 1);
      }
      get().removeBookmarkFromFolder(location, folderId, bookmarkId);
      return true;
    },

    moveScreenItemToDock: (screenId, itemId, insertBeforeDockId) => {
      const s = get();
      const sc = s.screens.find((x) => x.id === screenId);
      const item = sc?.layout.find((i) => i.id === itemId);
      if (!sc || !item) return false;
      if (item.data.type !== 'bookmark' && item.data.type !== 'folder') return false;
      if (s.dock.length >= DOCK_MAX_LENGTH) return false;

      const newDockEntry: DockItem = { id: uid('dock'), data: item.data };
      commit((state) => {
        const nextScreens = state.screens.map((x) =>
          x.id === screenId ? { ...x, layout: x.layout.filter((i) => i.id !== itemId) } : x
        );
        const cleaned = cleanupEmptyScreens(nextScreens, state.activeScreenId);
        const nextDock = [...state.dock];
        if (insertBeforeDockId) {
          const idx = nextDock.findIndex((d) => d.id === insertBeforeDockId);
          if (idx !== -1) nextDock.splice(idx, 0, newDockEntry);
          else nextDock.push(newDockEntry);
        } else {
          nextDock.push(newDockEntry);
        }
        return { ...cleaned, dock: nextDock };
      });
      return true;
    },

    moveScreenBookmarkToDockFolder: (screenId, itemId, dockFolderId) =>
      commit((s) => {
        const sc = s.screens.find((x) => x.id === screenId);
        if (!sc) return {};
        const dragged = sc.layout.find((i) => i.id === itemId);
        const target = s.dock.find((d) => d.id === dockFolderId);
        if (!dragged || dragged.data.type !== 'bookmark' || !target || target.data.type !== 'folder') {
          return {};
        }
        const bmData = dragged.data;
        return {
          screens: s.screens.map((x) =>
            x.id !== screenId
              ? x
              : {
                  ...x,
                  layout: x.layout.filter((i) => i.id !== itemId),
                }
          ),
          dock: s.dock.map((d) =>
            d.id === dockFolderId && d.data.type === 'folder'
              ? {
                  ...d,
                  data: {
                    ...d.data,
                    items: [...d.data.items, { id: uid('fbm'), data: bmData }],
                  },
                }
              : d
          ),
        };
      }),

    moveDockBookmarkToFolder: (dockId, folderId, targetLocation) =>
      commit((s) => {
        if (targetLocation === 'dock' && dockId === folderId) return {};
        const dragged = s.dock.find((d) => d.id === dockId);
        if (!dragged || dragged.data.type !== 'bookmark') return {};
        const bmData = dragged.data;

        if (targetLocation === 'dock') {
          const target = s.dock.find((d) => d.id === folderId);
          if (!target || target.data.type !== 'folder') return {};
          return {
            dock: s.dock
              .filter((d) => d.id !== dockId)
              .map((d) =>
                d.id === folderId && d.data.type === 'folder'
                  ? {
                      ...d,
                      data: {
                        ...d.data,
                        items: [...d.data.items, { id: uid('fbm'), data: bmData }],
                      },
                    }
                  : d
              ),
          };
        }

        const hasTarget = s.screens.some((sc) =>
          sc.layout.some((it) => it.id === folderId && it.data.type === 'folder')
        );
        if (!hasTarget) return {};
        return {
          dock: s.dock.filter((d) => d.id !== dockId),
          screens: s.screens.map((sc) => ({
            ...sc,
            layout: sc.layout.map((it) =>
              it.id === folderId && it.data.type === 'folder'
                ? {
                    ...it,
                    data: {
                      ...it.data,
                      items: [...it.data.items, { id: uid('fbm'), data: bmData }],
                    },
                  }
                : it
            ),
          })),
        };
      }),

    createFolderWithDockBookmark: (dockId, title) =>
      commit((s) => {
        const target = s.dock.find((d) => d.id === dockId);
        if (!target || target.data.type !== 'bookmark') return {};
        const folderData: FolderData = {
          type: 'folder',
          title,
          items: [{ id: uid('fbm'), data: target.data }],
        };
        return {
          dock: s.dock.map((d) =>
            d.id === dockId ? { ...d, data: folderData } : d
          ),
        };
      }),

    updateDockBookmark: (dockId, patch) =>
      commit((s) => ({
        dock: s.dock.map((d) =>
          d.id === dockId && d.data.type === 'bookmark'
            ? { ...d, data: { ...d.data, ...patch } }
            : d
        ),
      })),

    removeDockItem: (dockId) =>
      commit((s) => ({
        dock: s.dock.filter((d) => d.id !== dockId),
      })),

    reorderDock: (fromId, toId) =>
      commit((s) => {
        if (fromId === toId) return {};
        const fromIdx = s.dock.findIndex((d) => d.id === fromId);
        const toIdx = s.dock.findIndex((d) => d.id === toId);
        if (fromIdx === -1 || toIdx === -1) return {};
        const next = [...s.dock];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { dock: next };
      }),

    reorderDockToIndex: (fromId, toIndex) =>
      commit((s) => {
        const fromIdx = s.dock.findIndex((d) => d.id === fromId);
        if (fromIdx === -1) return {};
        const clampedToIdx = Math.max(0, Math.min(s.dock.length - 1, Math.round(toIndex)));
        if (fromIdx === clampedToIdx) return {};
        const next = [...s.dock];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(clampedToIdx, 0, moved);
        return { dock: next };
      }),

    moveDockItemToScreen: (dockId, screenId, targetPos) => {
      const s = get();
      const item = s.dock.find((d) => d.id === dockId);
      const sc = s.screens.find((x) => x.id === screenId);
      if (!item || !sc) return false;

      const newId = uid('item');
      let nextLayout: ScreenItem[] | null = null;
      if (targetPos) {
        const tempItem: ScreenItem = {
          id: newId,
          position: { x: targetPos.x, y: targetPos.y, w: 1, h: 1 },
          data: item.data,
        };
        nextLayout = resolveGridInsert(sc.layout, tempItem);
      }
      if (!nextLayout) {
        const slot = findFirstFreeSlot(sc.layout, 1, 1);
        if (!slot) return false;
        nextLayout = [...sc.layout, { id: newId, position: slot, data: item.data }];
      }

      commit((state) => ({
        dock: state.dock.filter((d) => d.id !== dockId),
        screens: state.screens.map((x) =>
          x.id === screenId ? { ...x, layout: nextLayout! } : x
        ),
      }));
      return true;
    },

    addBookmarkToDock: (data) => {
      const s = get();
      if (s.dock.length >= DOCK_MAX_LENGTH) return false;
      const clonedData: BookmarkData | FolderData =
        data.type === 'folder'
          ? {
              ...data,
              items: data.items.map((sub) => ({
                id: uid('bm'),
                data: { ...sub.data },
              })),
            }
          : { ...data };
      const newDockEntry: DockItem = { id: uid('dock'), data: clonedData };
      commit((state) => ({
        dock: [...state.dock, newDockEntry],
      }));
      return true;
    },

    addLibraryItems: (entries) => {
      if (entries.length === 0) return [];
      const now = Date.now();
      const created: AppLibraryItem[] = entries.map((entry, idx) => ({
        id: uid('libbm'),
        data: { ...entry.data },
        category: entry.category?.trim() || 'favorites',
        createdAt: now + idx,
        updatedAt: now + idx,
      }));
      commit((state) => ({
        libraryItems: [...created, ...state.libraryItems],
      }));
      return created.map((it) => it.id);
    },

    addLibraryGroupWithItems: (title, items) => {
      const cleanTitle = title.trim();
      if (!cleanTitle || items.length === 0) return null;
      const now = Date.now();
      const groupId = uid('libgrp');
      const newGroup: AppLibraryGroup = {
        id: groupId,
        title: cleanTitle,
        createdAt: now,
        updatedAt: now,
      };
      const newItems: AppLibraryItem[] = items.map((bm, idx) => ({
        id: uid('libbm'),
        data: { ...bm },
        category: groupId,
        createdAt: now + idx,
        updatedAt: now + idx,
      }));
      commit((state) => ({
        libraryGroups: [newGroup, ...state.libraryGroups],
        libraryItems: [...newItems, ...state.libraryItems],
      }));
      return groupId;
    },

    updateLibraryItem: (id, patch) => {
      const now = Date.now();
      commit((state) => ({
        libraryItems: state.libraryItems.map((it) =>
          it.id !== id
            ? it
            : {
                ...it,
                ...(patch.category !== undefined ? { category: patch.category } : {}),
                ...(patch.data !== undefined
                  ? { data: { ...it.data, ...patch.data } }
                  : {}),
                updatedAt: now,
              }
        ),
      }));
    },

    removeLibraryItem: (id) => {
      const target = get().libraryItems.find((it) => it.id === id) ?? null;
      if (!target) return null;
      commit((state) => {
        const nextItems = state.libraryItems.filter((it) => it.id !== id);
        const stillHasGroupItems = nextItems.some(
          (it) => it.category === target.category
        );
        const nextGroups = stillHasGroupItems
          ? state.libraryGroups
          : state.libraryGroups.filter((g) => g.id !== target.category);
        return {
          libraryItems: nextItems,
          libraryGroups: nextGroups,
        };
      });
      return target;
    },

    restoreLibraryItems: (items, group) => {
      if (items.length === 0 && !group) return;
      commit((state) => {
        const existingGroupIds = new Set(state.libraryGroups.map((g) => g.id));
        const nextGroups =
          group && !existingGroupIds.has(group.id)
            ? [group, ...state.libraryGroups]
            : state.libraryGroups;
        const existingItemIds = new Set(state.libraryItems.map((it) => it.id));
        const toRestore = items.filter((it) => !existingItemIds.has(it.id));
        return {
          libraryGroups: nextGroups,
          libraryItems: [...toRestore, ...state.libraryItems],
        };
      });
    },

    renameLibraryGroup: (groupId, title) => {
      const clean = title.trim();
      if (!clean) return;
      const now = Date.now();
      commit((state) => ({
        libraryGroups: state.libraryGroups.map((g) =>
          g.id === groupId ? { ...g, title: clean, updatedAt: now } : g
        ),
      }));
    },

    removeLibraryGroup: (groupId) => {
      const s = get();
      const group = s.libraryGroups.find((g) => g.id === groupId);
      if (!group) return null;
      const items = s.libraryItems.filter((it) => it.category === groupId);
      commit((state) => ({
        libraryGroups: state.libraryGroups.filter((g) => g.id !== groupId),
        libraryItems: state.libraryItems.filter((it) => it.category !== groupId),
      }));
      return { group, items };
    },
  };
}
