import type { DockItem, FolderData, GridPosition, ScreenItem, WidgetData } from '../../types';
import { findFirstFreeSlot, resolveGridMove } from '../../engine/grid';
import {
  DOCK_MAX_LENGTH,
  cleanupEmptyScreens,
  dissolveFolderIfSingle,
  uid,
} from './persistence';
import type { CommitFn, DesktopSlice, StoreGet } from './types';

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
        const nextScreens = s.screens.filter((sc) => sc.id !== screenId);
        const nextActive =
          s.activeScreenId === screenId ? nextScreens[0].id : s.activeScreenId;
        return { screens: nextScreens, activeScreenId: nextActive };
      }),

    removeEmptyScreens: () =>
      commit((s) => cleanupEmptyScreens(s.screens, s.activeScreenId)),

    addItemToActiveScreen: (data, w = 1, h = 1) => {
      const s = get();
      const active = s.screens.find((sc) => sc.id === s.activeScreenId) ?? s.screens[0];
      const slot = findFirstFreeSlot(active.layout, w, h);
      if (slot) {
        const newItem: ScreenItem = { id: uid('item'), position: slot, data };
        commit((state) => ({
          screens: state.screens.map((sc) =>
            sc.id === active.id ? { ...sc, layout: [...sc.layout, newItem] } : sc
          ),
        }));
        return true;
      }
      const newScreenId = uid('screen');
      const newItem: ScreenItem = { id: uid('item'), position: { x: 0, y: 0, w, h }, data };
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

    removeScreenItem: (screenId, itemId) =>
      commit((s) => {
        const nextScreens = s.screens.map((sc) =>
          sc.id !== screenId ? sc : { ...sc, layout: sc.layout.filter((it) => it.id !== itemId) }
        );
        return cleanupEmptyScreens(nextScreens, s.activeScreenId);
      }),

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
        nextToLayout = resolveGridMove([...to.layout, tempItem], item.id, targetPos.x, targetPos.y);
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
            title: s.settings.lang === 'zh-CN' ? '文件夹' : 'Folder',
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
        const resolved = resolveGridMove(
          [...active.layout, { id: newId, position: tempPos, data: target.data }],
          newId,
          targetPos.x,
          targetPos.y
        );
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
        nextLayout = resolveGridMove([...sc.layout, tempItem], newId, targetPos.x, targetPos.y);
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
  };
}
