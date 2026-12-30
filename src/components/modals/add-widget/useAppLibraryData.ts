import { useCallback, useEffect, useMemo } from 'react';
import {
  getRandomBookmarkColor,
  PRESET_SITE_CATEGORIES,
  PRESET_SITES,
} from '../../../data/presets';
import {
  flattenBookmarkTree,
  formatDisplayDomain,
  getBrowserPasswordManagerInfo,
  isExtensionEnv,
  isValidUrl,
  normalizeUrl,
  normalizeUrlForCompare,
  openLink,
  type BookmarkTreeNode,
  type BrowserTabEntry,
} from '../../../platform/browser';
import type { LocaleMessages, SupportedLang } from '../../../i18n';
import type { ShowToastOptions } from '../../../store/useToastStore';
import type {
  AppLibraryGroup,
  AppLibraryItem,
  BookmarkData,
  FolderData,
  WidgetData,
} from '../../../types';
import type {
  LibraryCategoryOption,
  LibraryDisplayEntry,
} from './ManualAndPresetPane';
import { useAppStore } from '../../../store/useAppStore';
import { buildUrlUsageKey } from '../../../utils/spotlightRecommendations';

export interface UseAppLibraryDataOptions {
  librarySearch: string;
  libraryItems: AppLibraryItem[];
  libraryGroups: AppLibraryGroup[];
  lang: SupportedLang;
  t: LocaleMessages;
  openCase: 'current' | 'newTab';
  activeCategoryId: string | null;
  setActiveCategoryId: (id: string | null) => void;
  setIsCategoryClosing: (closing: boolean) => void;
  stopCategoryRaf: () => void;
  tabsList: BrowserTabEntry[];
  bookmarkTree: BookmarkTreeNode[];
  addItemToActiveScreen: (
    data: WidgetData,
    w?: number,
    h?: number,
    targetPos?: { x: number; y: number }
  ) => boolean;
  addBookmarkToDock: (data: BookmarkData | FolderData) => boolean;
  addLibraryItems: (
    entries: Array<{ data: BookmarkData; category?: string }>
  ) => string[];
  removeLibraryItem: (id: string) => AppLibraryItem | null;
  restoreLibraryItems: (items: AppLibraryItem[], group?: AppLibraryGroup) => void;
  removeLibraryGroup: (
    groupId: string
  ) => { group: AppLibraryGroup; items: AppLibraryItem[] } | null;
  showToast: (options: ShowToastOptions) => string;
  triggerPush: (key: string) => void;
}

export function useAppLibraryData({
  librarySearch,
  libraryItems,
  libraryGroups,
  lang,
  t,
  openCase,
  activeCategoryId,
  setActiveCategoryId,
  setIsCategoryClosing,
  stopCategoryRaf,
  tabsList,
  bookmarkTree,
  addItemToActiveScreen,
  addBookmarkToDock,
  addLibraryItems,
  removeLibraryItem,
  restoreLibraryItems,
  removeLibraryGroup,
  showToast,
  triggerPush,
}: UseAppLibraryDataOptions) {
  const categoryOptions = useMemo<LibraryCategoryOption[]>(() => {
    const opts: LibraryCategoryOption[] = [
      { id: 'favorites', label: t.appLibraryFavoritesCategory },
    ];
    for (const grp of libraryGroups) {
      opts.push({ id: grp.id, label: grp.title });
    }
    for (const cat of PRESET_SITE_CATEGORIES) {
      opts.push({
        id: cat.id,
        label: lang === 'zh-CN' ? cat.labelZh : cat.labelEn,
      });
    }
    return opts;
  }, [libraryGroups, lang, t.appLibraryFavoritesCategory]);

  const passwordManager = useMemo(() => getBrowserPasswordManagerInfo(), []);
  const passwordManagerLabelMap = useMemo<Record<typeof passwordManager.browser, string>>(
    () => ({
      chrome: t.passwordManagerChrome,
      edge: t.passwordManagerEdge,
      brave: t.passwordManagerBrave,
      opera: t.passwordManagerOpera,
      vivaldi: t.passwordManagerVivaldi,
      firefox: t.passwordManagerFirefox,
      generic: t.passwordManagerGeneric,
    }),
    [t]
  );
  const passwordManagerLabel = passwordManagerLabelMap[passwordManager.browser];

  const allLibraryPods = useMemo(() => {
    const customByCat = new Map<string, LibraryDisplayEntry[]>();
    for (const item of libraryItems) {
      const list = customByCat.get(item.category) ?? [];
      list.push({
        entryId: `custom-${item.id}`,
        source: 'custom',
        customId: item.id,
        category: item.category,
        data: item.data,
      });
      customByCat.set(item.category, list);
    }

    const pods: Array<{
      id: string;
      title: string;
      isCustomGroup: boolean;
      entries: LibraryDisplayEntry[];
    }> = [];

    const favEntries = customByCat.get('favorites') ?? [];
    if (favEntries.length > 0) {
      pods.push({
        id: 'favorites',
        title: t.appLibraryFavoritesCategory,
        isCustomGroup: false,
        entries: favEntries,
      });
    }

    for (const grp of libraryGroups) {
      const grpEntries = customByCat.get(grp.id) ?? [];
      if (grpEntries.length > 0) {
        pods.push({
          id: grp.id,
          title: grp.title,
          isCustomGroup: true,
          entries: grpEntries,
        });
      }
    }

    const passwordManagerEntry: LibraryDisplayEntry = {
      entryId: 'preset-browser-password-manager',
      source: 'preset',
      category: 'search_apps',
      data: {
        type: 'bookmark',
        title: passwordManagerLabel,
        url: passwordManager.url,
        background: '#1c1c1e',
        iconBg: '#ffffff',
        icon: passwordManager.icon,
        previewType: 'icon',
      },
    };

    for (const cat of PRESET_SITE_CATEGORIES) {
      const customInPreset = customByCat.get(cat.id) ?? [];
      const presetEntries: LibraryDisplayEntry[] = PRESET_SITES.filter(
        (s) => s.category === cat.id
      ).map((site) => ({
        entryId: `preset-${cat.id}-${site.url}`,
        source: 'preset',
        category: cat.id,
        data: {
          type: 'bookmark',
          title: site.title,
          url: site.url,
          background: site.background,
          iconBg: site.iconBg || '#ffffff',
          icon: site.icon,
          previewType: 'icon',
        },
      }));
      const extraEntries = cat.id === 'search_apps' ? [passwordManagerEntry] : [];
      pods.push({
        id: cat.id,
        title: lang === 'zh-CN' ? cat.labelZh : cat.labelEn,
        isCustomGroup: false,
        entries: [...customInPreset, ...extraEntries, ...presetEntries],
      });
    }

    return pods;
  }, [
    libraryItems,
    libraryGroups,
    lang,
    t.appLibraryFavoritesCategory,
    passwordManager.icon,
    passwordManager.url,
    passwordManagerLabel,
  ]);

  const activePod = useMemo(
    () => allLibraryPods.find((p) => p.id === activeCategoryId) ?? null,
    [allLibraryPods, activeCategoryId]
  );

  // 展开中的自定义分组因删除最后一项变空时自动收起面板
  useEffect(() => {
    if (activeCategoryId && !activePod) {
      stopCategoryRaf();
      setActiveCategoryId(null);
      setIsCategoryClosing(false);
    }
  }, [
    activeCategoryId,
    activePod,
    setActiveCategoryId,
    setIsCategoryClosing,
    stopCategoryRaf,
  ]);

  const trimmedLibraryQuery = librarySearch.trim();

  // 优先保留自建/导入项，并对跨分类出现的相同预设网址去重
  const matchedLibraryEntries = useMemo(() => {
    const q = trimmedLibraryQuery.toLowerCase();
    if (!q) return [];
    const out: LibraryDisplayEntry[] = [];
    const seenPresetNorm = new Set<string>();

    for (const pod of allLibraryPods) {
      const podTitleMatch = pod.title.toLowerCase().includes(q);
      for (const entry of pod.entries) {
        const hit =
          podTitleMatch ||
          entry.data.title.toLowerCase().includes(q) ||
          entry.data.url.toLowerCase().includes(q);
        if (!hit) continue;
        if (entry.source === 'custom') {
          out.push(entry);
          const norm = normalizeUrlForCompare(entry.data.url);
          if (norm) seenPresetNorm.add(norm);
        } else {
          const norm =
            normalizeUrlForCompare(entry.data.url) || entry.data.url;
          if (seenPresetNorm.has(norm)) continue;
          seenPresetNorm.add(norm);
          out.push(entry);
        }
      }
    }
    return out;
  }, [trimmedLibraryQuery, allLibraryPods]);

  const matchedBrowserEntries = useMemo(() => {
    const q = trimmedLibraryQuery.toLowerCase();
    if (!q) return [];
    const libraryNorms = new Set(
      matchedLibraryEntries.map((e) => normalizeUrlForCompare(e.data.url))
    );
    const seen = new Set<string>();
    const results: Array<{
      key: string;
      title: string;
      url: string;
      subtitle: string;
      iconSrc?: string;
    }> = [];

    for (const tab of tabsList) {
      if (
        !tab.title.toLowerCase().includes(q) &&
        !tab.url.toLowerCase().includes(q)
      ) {
        continue;
      }
      const norm = normalizeUrlForCompare(tab.url);
      if (!norm || seen.has(norm) || libraryNorms.has(norm)) continue;
      seen.add(norm);
      results.push({
        key: `q-tab-${tab.id ?? norm}`,
        title: tab.title,
        url: tab.url,
        subtitle: `${t.sourceTab} · ${formatDisplayDomain(tab.url)}`,
        iconSrc: tab.favIconUrl,
      });
      if (results.length >= 16) return results;
    }

    if (bookmarkTree.length > 0) {
      const flat = flattenBookmarkTree(bookmarkTree);
      for (const bm of flat) {
        if (
          !bm.title.toLowerCase().includes(q) &&
          !bm.url.toLowerCase().includes(q)
        ) {
          continue;
        }
        const norm = normalizeUrlForCompare(bm.url);
        if (!norm || seen.has(norm) || libraryNorms.has(norm)) continue;
        seen.add(norm);
        const pathLabel = bm.folderPath.join(' / ');
        results.push({
          key: `q-bm-${bm.id}`,
          title: bm.title,
          url: bm.url,
          subtitle: pathLabel
            ? `${t.sourceBookmark} · ${pathLabel}`
            : `${t.sourceBookmark} · ${formatDisplayDomain(bm.url)}`,
        });
        if (results.length >= 20) break;
      }
    }

    return results;
  }, [
    trimmedLibraryQuery,
    matchedLibraryEntries,
    tabsList,
    bookmarkTree,
    t.sourceTab,
    t.sourceBookmark,
  ]);

  const quickUrlCandidate = useMemo(() => {
    if (!trimmedLibraryQuery || /\s/.test(trimmedLibraryQuery)) return null;
    if (
      !trimmedLibraryQuery.includes('.') &&
      !trimmedLibraryQuery.includes('://')
    ) {
      return null;
    }
    if (!isValidUrl(trimmedLibraryQuery)) return null;
    const normalized = normalizeUrl(trimmedLibraryQuery);
    let derivedTitle = trimmedLibraryQuery;
    try {
      derivedTitle = new URL(normalized).hostname.replace(/^www\./, '');
    } catch {
      derivedTitle = trimmedLibraryQuery;
    }
    return {
      url: normalized,
      title: derivedTitle,
    };
  }, [trimmedLibraryQuery]);

  const handleLaunchEntry = useCallback(
    (entry: LibraryDisplayEntry, mode: 'default' | 'newTab' = 'default') => {
      triggerPush(entry.entryId);
      const targetUrl = entry.data.url;
      const isInternalBrowserScheme = /^(chrome|edge|brave|opera|vivaldi|about):/i.test(
        targetUrl
      );
      if (isInternalBrowserScheme && !isExtensionEnv()) {
        if (navigator.clipboard?.writeText) {
          navigator.clipboard
            .writeText(targetUrl)
            .then(() => {
              showToast({
                message: t.passwordManagerWebCopyToast.replace('{url}', targetUrl),
              });
            })
            .catch(() => {
              showToast({
                message: t.passwordManagerWebTipToast.replace('{url}', targetUrl),
              });
            });
        } else {
          showToast({
            message: t.passwordManagerWebTipToast.replace('{url}', targetUrl),
          });
        }
        return;
      }
      useAppStore.getState().recordUsage(buildUrlUsageKey(targetUrl));
      openLink(targetUrl, mode === 'newTab' ? 'newTab' : openCase);
    },
    [
      openCase,
      showToast,
      t.passwordManagerWebCopyToast,
      t.passwordManagerWebTipToast,
      triggerPush,
    ]
  );

  const handleAddEntryToDesktop = useCallback(
    (entry: LibraryDisplayEntry) => {
      triggerPush(entry.entryId);
      addItemToActiveScreen({ ...entry.data }, 1, 1);
      showToast({
        message: t.appLibraryAddedToast.replace('{name}', entry.data.title),
        variant: 'success',
      });
    },
    [addItemToActiveScreen, showToast, t.appLibraryAddedToast, triggerPush]
  );

  const handlePinEntryToDock = useCallback(
    (entry: LibraryDisplayEntry) => {
      const ok = addBookmarkToDock({ ...entry.data });
      if (ok) {
        showToast({
          message: t.appLibraryPinnedToDockToast.replace(
            '{name}',
            entry.data.title
          ),
          variant: 'success',
        });
      } else {
        showToast({
          message: t.appLibraryDockFullToast,
          variant: 'error',
        });
      }
    },
    [
      addBookmarkToDock,
      showToast,
      t.appLibraryDockFullToast,
      t.appLibraryPinnedToDockToast,
    ]
  );

  const buildPodFolderPayload = useCallback(
    (podId: string): BookmarkData | FolderData | null => {
      const pod = allLibraryPods.find((p) => p.id === podId);
      if (!pod || pod.entries.length === 0) return null;
      if (pod.entries.length === 1) {
        return { ...pod.entries[0].data };
      }
      return {
        type: 'folder',
        title: pod.title,
        items: pod.entries.map((entry, idx) => ({
          id: `pod_${podId}_${Date.now()}_${idx}`,
          data: { ...entry.data },
        })),
      };
    },
    [allLibraryPods]
  );

  const handleAddPodFolderToDesktop = useCallback(
    (podId: string) => {
      const payload = buildPodFolderPayload(podId);
      if (!payload) return;
      triggerPush(`cat-folder-${podId}`);
      addItemToActiveScreen(payload, 1, 1);
      showToast({
        message: t.appLibraryAddedToast.replace('{name}', payload.title),
        variant: 'success',
      });
    },
    [
      addItemToActiveScreen,
      buildPodFolderPayload,
      showToast,
      t.appLibraryAddedToast,
      triggerPush,
    ]
  );

  const handlePinPodFolderToDock = useCallback(
    (podId: string) => {
      const payload = buildPodFolderPayload(podId);
      if (!payload) return;
      const ok = addBookmarkToDock(payload);
      if (ok) {
        showToast({
          message: t.appLibraryPinnedToDockToast.replace(
            '{name}',
            payload.title
          ),
          variant: 'success',
        });
      } else {
        showToast({
          message: t.appLibraryDockFullToast,
          variant: 'error',
        });
      }
    },
    [
      addBookmarkToDock,
      buildPodFolderPayload,
      showToast,
      t.appLibraryDockFullToast,
      t.appLibraryPinnedToDockToast,
    ]
  );

  const handleDeleteCustomEntry = useCallback(
    (entry: LibraryDisplayEntry) => {
      if (entry.source !== 'custom' || !entry.customId) return;
      const parentGroup =
        libraryGroups.find((g) => g.id === entry.category) ?? undefined;
      const removed = removeLibraryItem(entry.customId);
      if (!removed) return;
      showToast({
        message: t.appLibraryRemovedToast.replace('{name}', removed.data.title),
        undoLabel: t.undo,
        onUndo: () => {
          restoreLibraryItems([removed], parentGroup);
        },
      });
    },
    [
      libraryGroups,
      removeLibraryItem,
      restoreLibraryItems,
      showToast,
      t.appLibraryRemovedToast,
      t.undo,
    ]
  );

  const handleDeleteCustomGroup = useCallback(
    (groupId: string) => {
      const removed = removeLibraryGroup(groupId);
      if (!removed) return;
      showToast({
        message: t.appLibraryGroupRemovedToast.replace(
          '{name}',
          removed.group.title
        ),
        undoLabel: t.undo,
        onUndo: () => {
          restoreLibraryItems(removed.items, removed.group);
        },
      });
    },
    [
      removeLibraryGroup,
      restoreLibraryItems,
      showToast,
      t.appLibraryGroupRemovedToast,
      t.undo,
    ]
  );

  const handleQuickSaveUrlToLibrary = useCallback(() => {
    if (!quickUrlCandidate) return;
    const data: BookmarkData = {
      type: 'bookmark',
      title: quickUrlCandidate.title,
      url: quickUrlCandidate.url,
      background: getRandomBookmarkColor(),
      iconBg: '#ffffff',
      previewType: 'icon',
    };
    addLibraryItems([{ data, category: 'favorites' }]);
    showToast({
      message: t.appLibrarySavedToLibraryToast.replace('{name}', data.title),
      variant: 'success',
    });
  }, [
    addLibraryItems,
    quickUrlCandidate,
    showToast,
    t.appLibrarySavedToLibraryToast,
  ]);

  return {
    categoryOptions,
    allLibraryPods,
    activePod,
    trimmedLibraryQuery,
    matchedLibraryEntries,
    matchedBrowserEntries,
    quickUrlCandidate,
    handleLaunchEntry,
    handleAddEntryToDesktop,
    handlePinEntryToDock,
    handleAddPodFolderToDesktop,
    handlePinPodFolderToDock,
    handleDeleteCustomEntry,
    handleDeleteCustomGroup,
    handleQuickSaveUrlToLibrary,
  };
}
