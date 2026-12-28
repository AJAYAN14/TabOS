import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  normalizeUrlForCompare,
  parseBookmarksHtml,
  queryBrowserHistory,
  queryBrowserTabs,
  requestOptionalPermissions,
  toBookmarkData,
  type BookmarkEntryInput,
  type BookmarkTreeNode,
  type BrowserHistoryEntry,
  type BrowserTabEntry,
  type HistorySortBy,
  type HistoryTimeRange,
} from '../../../platform/browser';
import type { LocaleMessages } from '../../../i18n';
import type { ShowToastOptions } from '../../../store/useToastStore';
import type { AppLibraryItem, BookmarkData } from '../../../types';
import type { SelectableBookmarkItem } from './constants';
import type { BrowserSourceTab, SubModalKind } from './appLibraryShared';

export interface UseBrowserImportOptions {
  open: boolean;
  isExt: boolean;
  subModal: SubModalKind;
  libraryItems: AppLibraryItem[];
  t: LocaleMessages;
  addLibraryItems: (
    entries: Array<{ data: BookmarkData; category?: string }>
  ) => string[];
  addLibraryGroupWithItems: (title: string, items: BookmarkData[]) => string | null;
  showToast: (options: ShowToastOptions) => string;
  triggerPush: (key: string) => void;
}

export function useBrowserImport({
  open,
  isExt,
  subModal,
  libraryItems,
  t,
  addLibraryItems,
  addLibraryGroupWithItems,
  showToast,
  triggerPush,
}: UseBrowserImportOptions) {
  const [browserTab, setBrowserTab] = useState<BrowserSourceTab>(() =>
    isExt ? 'tabs' : 'bookmarks'
  );
  const [browserSearch, setBrowserSearch] = useState('');

  const [hasFaviconPerm, setHasFaviconPerm] = useState(false);
  const [selectedMap, setSelectedMap] = useState<
    Record<string, SelectableBookmarkItem>
  >({});

  const [tabScope, setTabScope] = useState<'current' | 'all'>('all');
  const [tabsList, setTabsList] = useState<BrowserTabEntry[]>([]);
  const [tabsLoading, setTabsLoading] = useState(false);

  const [historyPerm, setHistoryPerm] = useState<boolean | null>(null);
  const [historyRange, setHistoryRange] = useState<HistoryTimeRange>('week');
  const [historySort, setHistorySort] = useState<HistorySortBy>('recent');
  const [historyList, setHistoryList] = useState<BrowserHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historySeqRef = useRef(0);

  const [bookmarksPerm, setBookmarksPerm] = useState<boolean | null>(null);
  const [bookmarkTree, setBookmarkTree] = useState<BookmarkTreeNode[]>([]);
  const [bookmarkPath, setBookmarkPath] = useState<BookmarkTreeNode[]>([]);
  const [bookmarksLoading, setBookmarksLoading] = useState(false);
  const [bookmarksHtmlError, setBookmarksHtmlError] = useState('');
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setBrowserTab(isExt ? 'tabs' : 'bookmarks');
    setBrowserSearch('');
    setSelectedMap({});
    setHasFaviconPerm(false);
    setTabsList([]);
    setHistoryPerm(null);
    setHistoryList([]);
    setBookmarksPerm(null);
    // Web 模式保留已上传解析的 HTML 书签树，避免关闭重开后重复上传
    if (isExt) {
      setBookmarkTree([]);
    }
    setBookmarkPath([]);
    setBookmarksHtmlError('');

    return () => {
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    };
  }, [open, isExt]);

  useEffect(() => {
    if (!open || !isExt) return;
    let cancelled = false;
    (async () => {
      const [tabs, canFav, canBm] = await Promise.all([
        queryBrowserTabs('all'),
        hasOptionalPermissions(['favicon']),
        hasOptionalPermissions(['bookmarks']),
      ]);
      if (cancelled) return;
      setTabsList(tabs);
      setHasFaviconPerm(canFav);
      setBookmarksPerm(canBm);
      if (canBm) {
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) {
          setBookmarkTree(tree);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, isExt]);

  useEffect(() => {
    if (!open || subModal !== 'browser' || browserTab !== 'tabs' || !isExt)
      return;
    let cancelled = false;
    setTabsLoading(true);
    Promise.all([
      queryBrowserTabs(tabScope),
      hasOptionalPermissions(['favicon']),
    ]).then(([tabs, canFavicon]) => {
      if (cancelled) return;
      setTabsList(tabs);
      setHasFaviconPerm(canFavicon);
      setTabsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, subModal, browserTab, tabScope, isExt]);

  useEffect(() => {
    if (!open || subModal !== 'browser' || browserTab !== 'history' || !isExt)
      return;
    let cancelled = false;
    (async () => {
      const [canHist, canFav] = await Promise.all([
        hasOptionalPermissions(['history']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      setHistoryPerm(canHist);
      setHasFaviconPerm(canFav);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, subModal, browserTab, isExt]);

  useEffect(() => {
    if (
      !open ||
      subModal !== 'browser' ||
      browserTab !== 'history' ||
      !isExt ||
      historyPerm !== true
    ) {
      return;
    }
    let cancelled = false;
    if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    const seq = ++historySeqRef.current;
    setHistoryLoading(true);
    historyDebounceRef.current = setTimeout(async () => {
      const rows = await queryBrowserHistory({
        query: browserSearch,
        range: historyRange,
        sortBy: historySort,
        maxResults: 150,
      });
      if (cancelled || seq !== historySeqRef.current) return;
      setHistoryList(rows);
      setHistoryLoading(false);
    }, 150);
    return () => {
      cancelled = true;
      historySeqRef.current += 1;
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    };
  }, [
    open,
    subModal,
    browserTab,
    isExt,
    historyPerm,
    browserSearch,
    historyRange,
    historySort,
  ]);

  useEffect(() => {
    if (
      !open ||
      subModal !== 'browser' ||
      browserTab !== 'bookmarks' ||
      !isExt
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      const [canBm, canFav] = await Promise.all([
        hasOptionalPermissions(['bookmarks']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      setBookmarksPerm(canBm);
      setHasFaviconPerm(canFav);
      if (canBm && bookmarkTree.length === 0) {
        setBookmarksLoading(true);
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) {
          setBookmarkTree(tree);
          setBookmarksLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, subModal, browserTab, isExt, bookmarkTree.length]);

  const selectedItems = useMemo(
    () => Object.values(selectedMap),
    [selectedMap]
  );

  const customLibraryUrlSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of libraryItems) {
      const norm = normalizeUrlForCompare(item.data.url);
      if (norm) set.add(norm);
    }
    return set;
  }, [libraryItems]);

  const filteredTabs = useMemo(() => {
    const q = browserSearch.trim().toLowerCase();
    if (!q) return tabsList;
    return tabsList.filter(
      (tab) =>
        tab.title.toLowerCase().includes(q) || tab.url.toLowerCase().includes(q)
    );
  }, [tabsList, browserSearch]);

  const currentBookmarkNodes = useMemo(() => {
    if (bookmarkPath.length === 0) return bookmarkTree;
    return bookmarkPath[bookmarkPath.length - 1].children ?? [];
  }, [bookmarkTree, bookmarkPath]);

  const currentFolderBookmarks = useMemo(
    () =>
      currentBookmarkNodes.filter(
        (node): node is BookmarkTreeNode & { url: string } =>
          typeof node.url === 'string'
      ),
    [currentBookmarkNodes]
  );

  const currentFolderSubfolders = useMemo(
    () => currentBookmarkNodes.filter((node) => Array.isArray(node.children)),
    [currentBookmarkNodes]
  );

  const flattenedBookmarksSearch = useMemo(() => {
    const q = browserSearch.trim().toLowerCase();
    if (!q || browserTab !== 'bookmarks') return [];
    const all = flattenBookmarkTree(bookmarkTree);
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.folderPath.some((segment) => segment.toLowerCase().includes(q))
    );
  }, [browserTab, bookmarkTree, browserSearch]);

  const toggleSelectItem = useCallback((item: SelectableBookmarkItem) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[item.key]) {
        delete next[item.key];
      } else {
        next[item.key] = item;
      }
      return next;
    });
  }, []);

  const handleSaveSingleBrowserToLibrary = useCallback(
    (entry: BookmarkEntryInput, pushId: string) => {
      triggerPush(pushId);
      const payload = toBookmarkData(entry);
      addLibraryItems([{ data: payload, category: 'favorites' }]);
      showToast({
        message: t.appLibrarySavedToLibraryToast.replace('{name}', payload.title),
        variant: 'success',
      });
    },
    [addLibraryItems, showToast, t.appLibrarySavedToLibraryToast, triggerPush]
  );

  const handleSaveEntriesAsLibraryGroup = useCallback(
    (groupTitle: string, entries: BookmarkEntryInput[], pushId: string) => {
      const seen = new Set<string>();
      const bookmarks: BookmarkData[] = [];
      for (const item of entries) {
        const norm = normalizeUrlForCompare(item.url);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        bookmarks.push(toBookmarkData(item));
      }
      if (bookmarks.length === 0) return;
      triggerPush(pushId);
      if (bookmarks.length === 1) {
        addLibraryItems([{ data: bookmarks[0], category: 'favorites' }]);
        showToast({
          message: t.appLibrarySavedToLibraryToast.replace(
            '{name}',
            bookmarks[0].title
          ),
          variant: 'success',
        });
        return;
      }
      const cleanTitle = groupTitle.trim() || t.defaultBookmarksFolderTitle;
      addLibraryGroupWithItems(cleanTitle, bookmarks);
      showToast({
        message: t.appLibraryGroupSavedToast.replace('{name}', cleanTitle),
        variant: 'success',
      });
    },
    [
      addLibraryGroupWithItems,
      addLibraryItems,
      showToast,
      t.appLibraryGroupSavedToast,
      t.appLibrarySavedToLibraryToast,
      t.defaultBookmarksFolderTitle,
      triggerPush,
    ]
  );

  const handleBatchSaveToCollection = useCallback(() => {
    if (selectedItems.length === 0) return;
    const seen = new Set<string>();
    const entries: Array<{ data: BookmarkData; category: string }> = [];
    for (const item of selectedItems) {
      const norm = normalizeUrlForCompare(item.url);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      entries.push({ data: toBookmarkData(item), category: 'favorites' });
    }
    setSelectedMap({});
    if (entries.length > 0) {
      addLibraryItems(entries);
      showToast({
        message: t.appLibraryBatchSavedToast.replace(
          '{count}',
          String(entries.length)
        ),
        variant: 'success',
      });
    }
  }, [addLibraryItems, selectedItems, showToast, t.appLibraryBatchSavedToast]);

  const handleBatchMergeLibraryGroup = useCallback(() => {
    if (selectedItems.length === 0) return;
    const folderTitle =
      browserTab === 'bookmarks' && bookmarkPath.length > 0
        ? bookmarkPath[bookmarkPath.length - 1].title
        : t.defaultSelectedFolderTitle;
    handleSaveEntriesAsLibraryGroup(folderTitle, selectedItems, 'batch-group');
    setSelectedMap({});
  }, [
    bookmarkPath,
    browserTab,
    handleSaveEntriesAsLibraryGroup,
    selectedItems,
    t.defaultSelectedFolderTitle,
  ]);

  const handleRequestHistoryPerm = useCallback(async () => {
    const granted = await requestOptionalPermissions(['history', 'favicon']);
    const hasHist = granted || (await hasOptionalPermissions(['history']));
    const hasFav = await hasOptionalPermissions(['favicon']);
    setHistoryPerm(hasHist);
    setHasFaviconPerm(hasFav);
  }, []);

  const handleRequestBookmarksPerm = useCallback(async () => {
    const granted = await requestOptionalPermissions(['bookmarks', 'favicon']);
    const hasBm = granted || (await hasOptionalPermissions(['bookmarks']));
    const hasFav = await hasOptionalPermissions(['favicon']);
    setBookmarksPerm(hasBm);
    setHasFaviconPerm(hasFav);
    if (hasBm) {
      setBookmarksLoading(true);
      const tree = await getBrowserBookmarkTree();
      setBookmarkTree(tree);
      setBookmarkPath([]);
      setBookmarksLoading(false);
    }
  }, []);

  const handleBookmarksHtmlUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setBookmarksHtmlError('');
      try {
        const html = await file.text();
        const parsed = parseBookmarksHtml(html);
        const flat = flattenBookmarkTree(parsed);
        if (parsed.length === 0 || flat.length === 0) {
          setBookmarksHtmlError(t.bookmarksHtmlError);
          return;
        }
        setBookmarkTree(parsed);
        setBookmarkPath([]);
        setSelectedMap({});
      } catch {
        setBookmarksHtmlError(t.bookmarksHtmlError);
      }
    },
    [t.bookmarksHtmlError]
  );

  const browserSearchPlaceholder =
    browserTab === 'tabs'
      ? t.searchTabsPlaceholder
      : browserTab === 'history'
      ? t.searchHistoryPlaceholder
      : t.searchBookmarksPlaceholder;

  const currentFolderTitle =
    bookmarkPath.length > 0
      ? bookmarkPath[bookmarkPath.length - 1].title
      : t.defaultBookmarksFolderTitle;

  return {
    browserTab,
    setBrowserTab,
    browserSearch,
    setBrowserSearch,
    hasFaviconPerm,
    selectedMap,
    setSelectedMap,
    selectedItems,
    tabScope,
    setTabScope,
    tabsList,
    tabsLoading,
    historyPerm,
    historyRange,
    setHistoryRange,
    historySort,
    setHistorySort,
    historyList,
    historyLoading,
    bookmarksPerm,
    bookmarkTree,
    bookmarkPath,
    setBookmarkPath,
    bookmarksLoading,
    bookmarksHtmlError,
    htmlFileInputRef,
    customLibraryUrlSet,
    filteredTabs,
    currentFolderBookmarks,
    currentFolderSubfolders,
    flattenedBookmarksSearch,
    browserSearchPlaceholder,
    currentFolderTitle,
    toggleSelectItem,
    handleSaveSingleBrowserToLibrary,
    handleSaveEntriesAsLibraryGroup,
    handleBatchSaveToCollection,
    handleBatchMergeLibraryGroup,
    handleRequestHistoryPerm,
    handleRequestBookmarksPerm,
    handleBookmarksHtmlUpload,
  };
}
