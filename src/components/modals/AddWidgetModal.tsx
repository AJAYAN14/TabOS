import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Bookmark,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderPlus,
  History,
  Plus,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  getRandomBookmarkColor,
  PRESET_SITE_CATEGORIES,
  PRESET_SITES,
  type PresetSite,
} from '../../data/presets';
import {
  activateBrowserTab,
  buildFolderOrBookmarkPayload,
  collectExistingBookmarkUrlSet,
  flattenBookmarkTree,
  formatDisplayDomain,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  isValidUrl,
  normalizeUrl,
  normalizeUrlForCompare,
  openLink,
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
} from '../../platform/browser';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useT } from '../../i18n';
import { MacTrafficLights } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import type { BookmarkData, BookmarkPreviewType } from '../../types';
import {
  BrowserRowIcon,
  ListSkeletonRows,
  WIDGET_VARIANTS,
  formatHistoryTime,
  type SelectableBookmarkItem,
  type SidebarPage,
  type WidgetKey,
  type WidgetSlideVariant,
} from './add-widget/constants';
import { WidgetCatalogPane } from './add-widget/WidgetCatalogPane';
import { ManualBookmarkPane, PresetSitesPane } from './add-widget/ManualAndPresetPane';

interface AddWidgetModalProps {
  open: boolean;
  onClose: () => void;
  onOpenWidgetGallery?: () => void;
}

export const AddWidgetModal: React.FC<AddWidgetModalProps> = ({
  open,
  onClose,
  onOpenWidgetGallery,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const screens = useAppStore((s) => s.screens);
  const dock = useAppStore((s) => s.dock);
  const openCase = useAppStore((s) => s.settings.openCase);
  const addItemToActiveScreen = useAppStore((s) => s.addItemToActiveScreen);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const { cellSize, gap } = useGridMetrics();

  const [activePage, setActivePage] = useState<SidebarPage>('new');
  const [fullscreen, setFullscreen] = useState(false);
  const [prevPage, setPrevPage] = useState<SidebarPage>('new');
  const [openWidget, setOpenWidget] = useState<WidgetKey | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [pushingKey, setPushingKey] = useState<string | null>(null);
  const [addedToast, setAddedToast] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
  });

  // NewBookmarkPage state
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');
  const [bmUrlError, setBmUrlError] = useState('');
  const [bmBg, setBmBg] = useState(() => getRandomBookmarkColor());
  const [bmPreviewType, setBmPreviewType] = useState<BookmarkPreviewType>('icon');
  const [bmPreviewImageId, setBmPreviewImageId] = useState<string | undefined>(undefined);

  // Browser source states
  const isExt = isExtensionEnv();
  const [hasFaviconPerm, setHasFaviconPerm] = useState(false);
  const [selectedMap, setSelectedMap] = useState<Record<string, SelectableBookmarkItem>>({});

  // Tabs state
  const [tabScope, setTabScope] = useState<'current' | 'all'>('all');
  const [tabsList, setTabsList] = useState<BrowserTabEntry[]>([]);
  const [tabsLoading, setTabsLoading] = useState(false);

  // History state
  const [historyPerm, setHistoryPerm] = useState<boolean | null>(null);
  const [historyRange, setHistoryRange] = useState<HistoryTimeRange>('week');
  const [historySort, setHistorySort] = useState<HistorySortBy>('recent');
  const [historyList, setHistoryList] = useState<BrowserHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historySeqRef = useRef(0);

  // Bookmarks state
  const [bookmarksPerm, setBookmarksPerm] = useState<boolean | null>(null);
  const [bookmarkTree, setBookmarkTree] = useState<BookmarkTreeNode[]>([]);
  const [bookmarkPath, setBookmarkPath] = useState<BookmarkTreeNode[]>([]);
  const [bookmarksLoading, setBookmarksLoading] = useState(false);
  const [bookmarksHtmlError, setBookmarksHtmlError] = useState('');
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);

  const existingUrlSet = useMemo(
    () => collectExistingBookmarkUrlSet(screens, dock),
    [screens, dock]
  );

  const isBrowserSourcePage =
    activePage === 'tabs' || activePage === 'history' || activePage === 'bookmarks';
  const selectedItems = useMemo(() => Object.values(selectedMap), [selectedMap]);

  useEffect(() => {
    if (!open) return;
    setFullscreen(false);
    setActivePage('new');
    setPrevPage('new');
    setOpenWidget(null);
    setSlideIdx(0);
    setSearchQuery('');
    setBmTitle('');
    setBmUrl('');
    setBmUrlError('');
    setBmBg(getRandomBookmarkColor());
    setBmPreviewType('icon');
    setBmPreviewImageId(undefined);
    setAddedToast('');
    setSelectedMap({});
    setHasFaviconPerm(false);
    setTabsList([]);
    setHistoryPerm(null);
    setHistoryList([]);
    setBookmarksPerm(null);
    if (isExt) {
      setBookmarkTree([]);
    }
    setBookmarkPath([]);
    setBookmarksHtmlError('');
    registerModal();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
      unregisterModal();
    };
  }, [open, isExt, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== 'Escape') return;
      if (selectedItems.length > 0) {
        e.preventDefault();
        setSelectedMap({});
        return;
      }
      if (isBrowserSourcePage && searchQuery.trim()) {
        e.preventDefault();
        setSearchQuery('');
        return;
      }
      if (activePage === 'bookmarks' && bookmarkPath.length > 0) {
        e.preventDefault();
        setBookmarkPath((prev) => prev.slice(0, -1));
        return;
      }
      if (activePage === 'widgets' && openWidget !== null) {
        e.preventDefault();
        setOpenWidget(null);
        return;
      }
      requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    selectedItems.length,
    isBrowserSourcePage,
    searchQuery,
    activePage,
    bookmarkPath.length,
    openWidget,
    requestClose,
  ]);

  useEffect(() => {
    if (open && activePage === 'new') {
      const id = setTimeout(() => nameInputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
  }, [open, activePage]);

  // Keyboard navigation in WidgetSlider (ArrowLeft / ArrowRight)
  useEffect(() => {
    if (!open || !openWidget) return;
    const variants = WIDGET_VARIANTS[openWidget];
    if (variants.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setSlideIdx((i) => (i + 1) % variants.length);
      } else if (e.key === 'ArrowLeft') {
        setSlideIdx((i) => (i - 1 + variants.length) % variants.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, openWidget]);

  // Load Open Tabs when entering 'tabs'
  useEffect(() => {
    if (!open || activePage !== 'tabs' || !isExt) return;
    let cancelled = false;
    setTabsLoading(true);
    Promise.all([queryBrowserTabs(tabScope), hasOptionalPermissions(['favicon'])]).then(
      ([tabs, canFavicon]) => {
        if (cancelled) return;
        setTabsList(tabs);
        setHasFaviconPerm(canFavicon);
        setTabsLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [open, activePage, tabScope, isExt]);

  // Check History permission & fetch history with 150ms debounce
  useEffect(() => {
    if (!open || activePage !== 'history' || !isExt) return;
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
  }, [open, activePage, isExt]);

  useEffect(() => {
    if (!open || activePage !== 'history' || !isExt || historyPerm !== true) return;
    let cancelled = false;
    if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    const seq = ++historySeqRef.current;
    setHistoryLoading(true);
    historyDebounceRef.current = setTimeout(async () => {
      const rows = await queryBrowserHistory({
        query: searchQuery,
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
  }, [open, activePage, isExt, historyPerm, searchQuery, historyRange, historySort]);

  // Check Bookmarks permission & load tree
  useEffect(() => {
    if (!open || activePage !== 'bookmarks' || !isExt) return;
    let cancelled = false;
    (async () => {
      const [canBm, canFav] = await Promise.all([
        hasOptionalPermissions(['bookmarks']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      setBookmarksPerm(canBm);
      setHasFaviconPerm(canFav);
      if (canBm) {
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
  }, [open, activePage, isExt]);

  const filteredSites = useMemo(() => {
    if (activePage === 'search') {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return [];
      return PRESET_SITES.filter(
        (s) => s.title.toLowerCase().includes(q) || s.url.toLowerCase().includes(q)
      );
    }
    return PRESET_SITES.filter((s) => s.category === activePage);
  }, [activePage, searchQuery]);

  const filteredTabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tabsList;
    return tabsList.filter(
      (tab) => tab.title.toLowerCase().includes(q) || tab.url.toLowerCase().includes(q)
    );
  }, [tabsList, searchQuery]);

  const currentBookmarkNodes = useMemo(() => {
    if (bookmarkPath.length === 0) return bookmarkTree;
    return bookmarkPath[bookmarkPath.length - 1].children ?? [];
  }, [bookmarkTree, bookmarkPath]);

  const currentFolderBookmarks = useMemo(
    () =>
      currentBookmarkNodes.filter(
        (node): node is BookmarkTreeNode & { url: string } => typeof node.url === 'string'
      ),
    [currentBookmarkNodes]
  );

  const currentFolderSubfolders = useMemo(
    () => currentBookmarkNodes.filter((node) => Array.isArray(node.children)),
    [currentBookmarkNodes]
  );

  const flattenedBookmarksSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || activePage !== 'bookmarks') return [];
    const all = flattenBookmarkTree(bookmarkTree);
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.folderPath.some((segment) => segment.toLowerCase().includes(q))
    );
  }, [activePage, bookmarkTree, searchQuery]);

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

  if (!open) return null;

  const triggerPush = (key: string) => {
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    setPushingKey(key);
    pushTimerRef.current = setTimeout(() => setPushingKey((k) => (k === key ? null : k)), 300);
  };

  const showAddedFeedback = (label: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setAddedToast(lang === 'zh-CN' ? `已添加「${label}」` : `Added "${label}"`);
    toastTimerRef.current = setTimeout(() => setAddedToast(''), 1800);
  };

  const switchSidebarPage = (nextPage: SidebarPage) => {
    setActivePage(nextPage);
    setOpenWidget(null);
    setSelectedMap({});
    if (
      nextPage === 'tabs' ||
      nextPage === 'history' ||
      nextPage === 'bookmarks' ||
      isBrowserSourcePage ||
      activePage === 'search'
    ) {
      setSearchQuery('');
    }
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (isBrowserSourcePage) {
      return;
    }
    if (val.trim()) {
      if (activePage !== 'search') {
        setPrevPage(activePage);
        setActivePage('search');
        setOpenWidget(null);
      }
    } else if (activePage === 'search') {
      setActivePage(prevPage);
    }
  };

  const handleAddSingleBrowserItem = (entry: BookmarkEntryInput, pushId: string) => {
    triggerPush(pushId);
    const payload = toBookmarkData(entry);
    addItemToActiveScreen(payload, 1, 1);
    showAddedFeedback(payload.title);
  };

  const handleAddFolderPayload = (
    title: string,
    entries: BookmarkEntryInput[],
    pushId: string
  ) => {
    const payload = buildFolderOrBookmarkPayload(title, entries);
    if (!payload) return;
    triggerPush(pushId);
    addItemToActiveScreen(payload, 1, 1);
    showAddedFeedback(payload.title);
  };

  const handleBatchAddIndividually = () => {
    if (selectedItems.length === 0) return;
    const seen = new Set<string>();
    let addedCount = 0;
    for (const item of selectedItems) {
      const normalizedKey = normalizeUrlForCompare(item.url);
      if (!normalizedKey || seen.has(normalizedKey)) continue;
      seen.add(normalizedKey);
      addItemToActiveScreen(toBookmarkData(item), 1, 1);
      addedCount += 1;
    }
    setSelectedMap({});
    if (addedCount > 0) {
      showAddedFeedback(`${addedCount} ${t.batchAddedUnit}`);
    }
  };

  const handleBatchMergeFolder = () => {
    if (selectedItems.length === 0) return;
    const folderTitle =
      activePage === 'bookmarks' && bookmarkPath.length > 0
        ? bookmarkPath[bookmarkPath.length - 1].title
        : t.defaultSelectedFolderTitle;
    const payload = buildFolderOrBookmarkPayload(folderTitle, selectedItems);
    if (!payload) return;
    addItemToActiveScreen(payload, 1, 1);
    setSelectedMap({});
    showAddedFeedback(payload.title);
  };

  const handleRequestHistoryPerm = async () => {
    const granted = await requestOptionalPermissions(['history', 'favicon']);
    const hasHist = granted || (await hasOptionalPermissions(['history']));
    const hasFav = await hasOptionalPermissions(['favicon']);
    setHistoryPerm(hasHist);
    setHasFaviconPerm(hasFav);
  };

  const handleRequestBookmarksPerm = async () => {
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
  };

  const handleBookmarksHtmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
  };

  const handleAddPresetSite = (site: PresetSite) => {
    triggerPush(`site-${site.url}`);
    const data: BookmarkData = {
      type: 'bookmark',
      title: site.title,
      url: site.url,
      background: site.background,
      iconBg: site.iconBg || '#ffffff',
      icon: site.icon,
      previewType: 'icon',
    };
    addItemToActiveScreen(data, 1, 1);
    showAddedFeedback(site.title);
  };

  const handleAddManualBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bmUrl.trim()) {
      setBmUrlError(lang === 'zh-CN' ? '* 请填写网址' : '* Please, add the URL');
      return;
    }
    if (!isValidUrl(bmUrl)) {
      setBmUrlError(lang === 'zh-CN' ? '* 请输入有效的网址' : '* Enter valid url');
      return;
    }
    const normalized = normalizeUrl(bmUrl);
    let fallbackTitle = bmTitle.trim();
    if (!fallbackTitle) {
      try {
        fallbackTitle = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        fallbackTitle = bmUrl.trim();
      }
    }
    const data: BookmarkData = {
      type: 'bookmark',
      title: fallbackTitle,
      url: normalized,
      background: bmBg,
      iconBg: '#ffffff',
      previewType: bmPreviewType,
      previewImageId: bmPreviewImageId,
    };
    addItemToActiveScreen(data, 1, 1);
    onClose();
  };

  const handleAddWidgetVariant = (variant: WidgetSlideVariant, title: string) => {
    triggerPush('slider-preview');
    const cleanData = { ...variant.data };
    if (cleanData.type === 'notepad' && 'previewData' in cleanData) {
      delete cleanData.previewData;
    }
    addItemToActiveScreen(cleanData, variant.w, variant.h);
    showAddedFeedback(title);
  };

  const searchPlaceholder =
    activePage === 'tabs'
      ? t.searchTabsPlaceholder
      : activePage === 'history'
      ? t.searchHistoryPlaceholder
      : activePage === 'bookmarks'
      ? t.searchBookmarksPlaceholder
      : lang === 'zh-CN'
      ? '搜索书签...'
      : 'Search bookmarks...';

  const tabsBatchPayload = buildFolderOrBookmarkPayload(
    t.defaultTabsFolderTitle,
    filteredTabs.map((tab) => ({ title: tab.title, url: tab.url }))
  );

  const currentFolderTitle =
    bookmarkPath.length > 0
      ? bookmarkPath[bookmarkPath.length - 1].title
      : t.defaultBookmarksFolderTitle;

  const currentFolderPayload = buildFolderOrBookmarkPayload(
    currentFolderTitle,
    currentFolderBookmarks.map((bm) => ({ title: bm.title, url: bm.url }))
  );

  const renderBookmarkListRow = (params: {
    rowKey: string;
    title: string;
    url: string;
    subtitle: string;
    iconSrc?: string;
    extraAction?: React.ReactNode;
  }) => {
    const { rowKey, title, url, subtitle, iconSrc, extraAction } = params;
    const normalizedKey = normalizeUrlForCompare(url);
    const isOnDesktop = normalizedKey ? existingUrlSet.has(normalizedKey) : false;
    const isChecked = !!selectedMap[rowKey];
    const inMultiSelectMode = selectedItems.length > 0;

    return (
      <div
        key={rowKey}
        onClick={() => {
          if (inMultiSelectMode) {
            toggleSelectItem({ key: rowKey, title, url });
          } else {
            openLink(url, openCase);
          }
        }}
        className={`group flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
          isChecked
            ? 'border-[#007aff]/50 bg-[#007aff]/8'
            : 'border-slate-200/70 bg-white hover:border-slate-300/90 hover:bg-slate-50/70'
        } ${pushingKey === rowKey ? 'push-animation' : ''}`}
      >
        <BrowserRowIcon
          title={title}
          url={url}
          iconSrc={iconSrc}
          useExtensionFavicon={hasFaviconPerm}
          checked={isChecked}
          hasAnySelected={inMultiSelectMode}
          onToggleSelect={() =>
            toggleSelectItem({
              key: rowKey,
              title,
              url,
            })
          }
        />

        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-[#363636]">{title}</div>
          <div className="truncate text-[11px] text-slate-400">{subtitle}</div>
        </div>

        <div
          className="flex shrink-0 items-center gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          {extraAction}
          {isOnDesktop ? (
            <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-400 select-none">
              {t.alreadyOnDesktop}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => handleAddSingleBrowserItem({ title, url }, rowKey)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#007aff]/10 hover:bg-[#007aff] px-2.5 py-1 text-[11px] font-medium text-[#007aff] hover:text-white transition cursor-pointer"
            >
              {t.addToDesktop}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`relative flex bg-[#f5f5f7]/92 backdrop-blur-2xl text-[#1d1d1f] shadow-[0_24px_64px_rgba(0,0,0,0.3)] border border-white/65 overflow-hidden will-change-transform ${
          fullscreen
            ? 'h-screen w-screen rounded-none border-none'
            : 'w-[min(90vmin,94vw)] min-w-[min(700px,94vw)] h-[min(66vmin,86vh)] min-h-[min(480px,86vh)] max-w-[94vw] max-h-[86vh] rounded-[24px]'
        }`}
      >
        {addedToast && (
          <div
            className={`pointer-events-none absolute right-5 z-30 animate-fade rounded-xl bg-[#202328]/90 px-3.5 py-2 text-xs font-medium text-white shadow-lg ${
              selectedItems.length > 0 ? 'bottom-16' : 'bottom-4'
            }`}
          >
            {addedToast}
          </div>
        )}

        {/* Left Sidebar */}
        <aside className="flex w-[24vmin] min-w-[185px] shrink-0 flex-col bg-white border-r border-slate-200/70">
          <div className="px-5 pt-4 pb-1">
            <MacTrafficLights
              onClose={requestClose}
              onMinimize={requestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>
          <header className="px-5 pt-2 pb-3 text-[15px] font-semibold text-[#363636]">
            {lang === 'zh-CN' ? '添加快捷方式' : 'Add Shortcut'}
          </header>

          <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-1">
            <button
              type="button"
              onClick={() => switchSidebarPage('new')}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition cursor-pointer ${
                activePage === 'new'
                  ? 'bg-[#007aff]/10 text-[#007aff]'
                  : 'text-[#555b70] hover:bg-slate-50'
              }`}
            >
              <img src="./static/svg/plus-square.svg" alt="" className="h-4 w-4 opacity-70" />
              <span>{t.customBookmark}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenWidgetGallery) {
                  onOpenWidgetGallery();
                } else {
                  switchSidebarPage('widgets');
                }
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition cursor-pointer ${
                activePage === 'widgets'
                  ? 'bg-[#007aff]/12 text-[#007aff]'
                  : 'text-[#555b70] hover:bg-black/[0.04]'
              }`}
            >
              <img src="./static/svg/widget.svg" alt="" className="h-4 w-4 opacity-70" />
              <span>{t.widgets}</span>
            </button>

            <div className="my-2 border-t border-slate-100" />

            <button
              type="button"
              onClick={() => switchSidebarPage('tabs')}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition cursor-pointer ${
                activePage === 'tabs'
                  ? 'bg-[#007aff]/10 text-[#007aff]'
                  : 'text-[#555b70] hover:bg-slate-50'
              }`}
            >
              <AppWindow className="h-4 w-4 opacity-75 shrink-0" />
              <span className="truncate">{t.openTabs}</span>
            </button>

            <button
              type="button"
              onClick={() => switchSidebarPage('history')}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition cursor-pointer ${
                activePage === 'history'
                  ? 'bg-[#007aff]/10 text-[#007aff]'
                  : 'text-[#555b70] hover:bg-slate-50'
              }`}
            >
              <History className="h-4 w-4 opacity-75 shrink-0" />
              <span className="truncate">{t.browserHistory}</span>
            </button>

            <button
              type="button"
              onClick={() => switchSidebarPage('bookmarks')}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition cursor-pointer ${
                activePage === 'bookmarks'
                  ? 'bg-[#007aff]/10 text-[#007aff]'
                  : 'text-[#555b70] hover:bg-slate-50'
              }`}
            >
              <Bookmark className="h-4 w-4 opacity-75 shrink-0" />
              <span className="truncate">{t.browserBookmarks}</span>
            </button>

            {activePage === 'search' && (
              <div className="flex w-full items-center gap-2.5 rounded-xl bg-[#007aff]/10 px-3 py-2 text-[13px] font-medium text-[#007aff]">
                <img src="./static/svg/search.svg" alt="" className="h-4 w-4" />
                <span>{lang === 'zh-CN' ? '搜索' : 'Search'}</span>
              </div>
            )}

            <div className="my-2 border-t border-slate-100" />

            {PRESET_SITE_CATEGORIES.map((cat) => {
              const active = activePage === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => switchSidebarPage(cat.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#007aff]/10 text-[#007aff]'
                      : 'text-[#555b70] hover:bg-slate-50'
                  }`}
                >
                  <img src={cat.icon} alt="" className="h-4 w-4 opacity-65 shrink-0" />
                  <span className="truncate">{lang === 'zh-CN' ? cat.labelZh : cat.labelEn}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Main Content */}
        <main className="relative flex flex-1 flex-col overflow-hidden">
          {/* Top Search Header (hidden only when inside WidgetSlider) */}
          {!openWidget && (
            <div className="px-7 pt-5 pb-3 shrink-0">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full rounded-xl border border-slate-200/80 bg-white pl-4 pr-10 py-2.5 text-sm text-[#363636] outline-none focus:border-[#007aff]"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => handleSearchChange('')}
                    aria-label={t.clearFilter}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <img
                    src="./static/svg/search.svg"
                    alt=""
                    className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 opacity-50"
                  />
                )}
              </div>
            </div>
          )}

          {activePage === 'new' && (
            <ManualBookmarkPane
              lang={lang}
              nameInputRef={nameInputRef}
              bmTitle={bmTitle}
              bmUrl={bmUrl}
              bmBg={bmBg}
              bmPreviewType={bmPreviewType}
              bmPreviewImageId={bmPreviewImageId}
              bmUrlError={bmUrlError}
              onChangeTitle={setBmTitle}
              onChangeUrl={(val) => {
                setBmUrl(val);
                setBmUrlError('');
              }}
              onChangePreview={(patch) => {
                setBmPreviewType(patch.previewType);
                if (patch.previewImageId !== undefined) setBmPreviewImageId(patch.previewImageId);
              }}
              onSubmit={handleAddManualBookmark}
              onCancel={onClose}
            />
          )}

          {activePage === 'widgets' && (
            <WidgetCatalogPane
              lang={lang}
              openWidget={openWidget}
              slideIdx={slideIdx}
              cellSize={cellSize}
              gap={gap}
              pushingKey={pushingKey}
              onSelectWidget={setOpenWidget}
              onChangeSlide={setSlideIdx}
              onAddWidget={handleAddWidgetVariant}
            />
          )}

          {/* Page 3a: Open Tabs */}
          {activePage === 'tabs' && (
            <div className="flex flex-1 flex-col overflow-hidden px-7 pb-4">
              {!isExt ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="max-w-sm rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/10 text-[#007aff]">
                      <AppWindow className="h-5 w-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-[#363636]">
                      {t.extensionRequiredTitle}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t.tabsWebTip}</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-slate-200/60 p-0.5">
                      {(['current', 'all'] as const).map((scope) => (
                        <button
                          key={scope}
                          type="button"
                          onClick={() => setTabScope(scope)}
                          className={`rounded-[10px] px-3 py-1 text-xs font-medium transition cursor-pointer ${
                            tabScope === scope
                              ? 'bg-white text-[#007aff] shadow-sm'
                              : 'text-[#555b70] hover:text-[#363636]'
                          }`}
                        >
                          {scope === 'current' ? t.currentWindow : t.allWindows}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={!tabsBatchPayload}
                      onClick={() => {
                        if (!tabsBatchPayload) return;
                        triggerPush('tabs-batch');
                        addItemToActiveScreen(tabsBatchPayload, 1, 1);
                        showAddedFeedback(tabsBatchPayload.title);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                        tabsBatchPayload
                          ? 'bg-[#007aff] hover:bg-[#0066d6] text-white cursor-pointer'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      } ${pushingKey === 'tabs-batch' ? 'push-animation' : ''}`}
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>{t.saveAllAsFolder}</span>
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1 space-y-2 pb-14">
                    {tabsLoading ? (
                      <ListSkeletonRows />
                    ) : filteredTabs.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                        <p className="text-sm text-slate-400">{t.emptyTabs}</p>
                        {searchQuery.trim() && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-medium text-[#555b70] transition cursor-pointer"
                          >
                            {t.clearFilter}
                          </button>
                        )}
                      </div>
                    ) : (
                      filteredTabs.map((tab, idx) =>
                        renderBookmarkListRow({
                          rowKey: `tab-${tab.id ?? idx}-${tab.url}`,
                          title: tab.title,
                          url: tab.url,
                          subtitle: formatDisplayDomain(tab.url),
                          iconSrc: tab.favIconUrl,
                          extraAction:
                            tab.id !== undefined ? (
                              <button
                                type="button"
                                onClick={() => void activateBrowserTab(tab.id!, tab.windowId)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-1 text-[11px] font-medium text-[#555b70] transition cursor-pointer"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>{t.switchToTab}</span>
                              </button>
                            ) : null,
                        })
                      )
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Page 3b: Browser History */}
          {activePage === 'history' && (
            <div className="flex flex-1 flex-col overflow-hidden px-7 pb-4">
              {!isExt ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="max-w-sm rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/10 text-[#007aff]">
                      <History className="h-5 w-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-[#363636]">
                      {t.extensionRequiredTitle}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      {t.historyWebTip}
                    </p>
                  </div>
                </div>
              ) : historyPerm === null ? (
                <div className="flex-1 overflow-y-auto pr-1">
                  <ListSkeletonRows />
                </div>
              ) : historyPerm === false ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="max-w-sm rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/10 text-[#007aff]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-[#363636]">{t.historyAuthTitle}</h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      {t.historyAuthDesc}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRequestHistoryPerm()}
                      className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                    >
                      {t.grantHistoryPermission}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-slate-200/60 p-0.5">
                      {(
                        [
                          { id: 'today', label: t.historyToday },
                          { id: 'yesterday', label: t.historyYesterday },
                          { id: 'week', label: t.historyLast7Days },
                          { id: 'all', label: t.historyAll },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setHistoryRange(item.id)}
                          className={`rounded-[10px] px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                            historyRange === item.id
                              ? 'bg-white text-[#007aff] shadow-sm'
                              : 'text-[#555b70] hover:text-[#363636]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex rounded-xl bg-slate-200/60 p-0.5">
                      {(
                        [
                          { id: 'recent', label: t.sortRecent },
                          { id: 'frequent', label: t.sortFrequent },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setHistorySort(item.id)}
                          className={`rounded-[10px] px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                            historySort === item.id
                              ? 'bg-white text-[#007aff] shadow-sm'
                              : 'text-[#555b70] hover:text-[#363636]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1 space-y-2 pb-14">
                    {historyLoading ? (
                      <ListSkeletonRows />
                    ) : historyList.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                        <p className="text-sm text-slate-400">{t.emptyHistory}</p>
                        {(searchQuery.trim() || historyRange !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setHistoryRange('all');
                            }}
                            className="rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-medium text-[#555b70] transition cursor-pointer"
                          >
                            {t.clearFilter}
                          </button>
                        )}
                      </div>
                    ) : (
                      historyList.map((entry) => {
                        const timeLabel = formatHistoryTime(entry.lastVisitTime);
                        const subtitleParts = [formatDisplayDomain(entry.url)];
                        if (timeLabel) subtitleParts.push(timeLabel);
                        if (entry.visitCount > 0) {
                          subtitleParts.push(`${entry.visitCount} ${t.visitCountSuffix}`);
                        }
                        return renderBookmarkListRow({
                          rowKey: `hist-${entry.id}-${entry.url}`,
                          title: entry.title,
                          url: entry.url,
                          subtitle: subtitleParts.join(' · '),
                        });
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Page 3c: Browser Bookmarks */}
          {activePage === 'bookmarks' && (
            <div className="flex flex-1 flex-col overflow-hidden px-7 pb-4">
              <input
                ref={htmlFileInputRef}
                type="file"
                accept=".html,.htm,text/html"
                onChange={handleBookmarksHtmlUpload}
                className="hidden"
              />

              {isExt && bookmarksPerm === null ? (
                <div className="flex-1 overflow-y-auto pr-1">
                  <ListSkeletonRows />
                </div>
              ) : isExt && bookmarksPerm === false ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="max-w-sm rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/10 text-[#007aff]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-[#363636]">
                      {t.bookmarksAuthTitle}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      {t.bookmarksAuthDesc}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRequestBookmarksPerm()}
                      className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                    >
                      {t.grantBookmarksPermission}
                    </button>
                  </div>
                </div>
              ) : !isExt && bookmarkTree.length === 0 ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="max-w-sm rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#007aff]/10 text-[#007aff]">
                      <Upload className="h-5 w-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-[#363636]">
                      {t.browserBookmarks}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      {t.bookmarksWebTip}
                    </p>
                    {bookmarksHtmlError && (
                      <p className="mt-2 text-xs text-rose-500">{bookmarksHtmlError}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => htmlFileInputRef.current?.click()}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t.importBookmarksHtml}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setBookmarkPath([]);
                          setSearchQuery('');
                        }}
                        className={`shrink-0 rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                          bookmarkPath.length === 0
                            ? 'bg-[#007aff]/10 text-[#007aff]'
                            : 'text-[#555b70] hover:bg-slate-100'
                        }`}
                      >
                        {t.rootBookmarks}
                      </button>
                      {bookmarkPath.map((folder, idx) => (
                        <React.Fragment key={folder.id}>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                          <button
                            type="button"
                            onClick={() => {
                              setBookmarkPath((prev) => prev.slice(0, idx + 1));
                              setSearchQuery('');
                            }}
                            className={`max-w-[140px] truncate rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                              idx === bookmarkPath.length - 1
                                ? 'bg-[#007aff]/10 text-[#007aff]'
                                : 'text-[#555b70] hover:bg-slate-100'
                            }`}
                          >
                            {folder.title}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isExt && (
                        <button
                          type="button"
                          onClick={() => htmlFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#555b70] transition cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{t.reimportBookmarksHtml}</span>
                        </button>
                      )}
                      {!searchQuery.trim() && (
                        <button
                          type="button"
                          disabled={!currentFolderPayload}
                          onClick={() => {
                            if (!currentFolderPayload) return;
                            triggerPush('bm-folder-batch');
                            addItemToActiveScreen(currentFolderPayload, 1, 1);
                            showAddedFeedback(currentFolderPayload.title);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                            currentFolderPayload
                              ? 'bg-[#007aff] hover:bg-[#0066d6] text-white cursor-pointer'
                              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          } ${pushingKey === 'bm-folder-batch' ? 'push-animation' : ''}`}
                        >
                          <FolderPlus className="h-3.5 w-3.5" />
                          <span>{t.addFolderToDesktop}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto pr-1 space-y-2 pb-14">
                    {bookmarksLoading ? (
                      <ListSkeletonRows />
                    ) : searchQuery.trim() ? (
                      flattenedBookmarksSearch.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                          <p className="text-sm text-slate-400">{t.emptyBookmarks}</p>
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-medium text-[#555b70] transition cursor-pointer"
                          >
                            {t.clearFilter}
                          </button>
                        </div>
                      ) : (
                        flattenedBookmarksSearch.map((item) => {
                          const domain = formatDisplayDomain(item.url);
                          const pathLabel = item.folderPath.join(' / ');
                          return renderBookmarkListRow({
                            rowKey: `bm-search-${item.id}-${item.url}`,
                            title: item.title,
                            url: item.url,
                            subtitle: pathLabel ? `${domain} · ${pathLabel}` : domain,
                          });
                        })
                      )
                    ) : currentFolderSubfolders.length === 0 &&
                      currentFolderBookmarks.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-sm text-slate-400">
                        {t.emptyBookmarks}
                      </div>
                    ) : (
                      <>
                        {currentFolderSubfolders.map((folder) => {
                          const childCount = folder.children?.length ?? 0;
                          return (
                            <button
                              key={folder.id}
                              type="button"
                              onClick={() => setBookmarkPath((prev) => [...prev, folder])}
                              className="flex w-full items-center gap-3 rounded-xl border border-slate-200/70 bg-white hover:border-slate-300/90 hover:bg-slate-50/70 px-3.5 py-2.5 text-left transition cursor-pointer"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#007aff]/10 text-[#007aff]">
                                <Folder className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#363636]">
                                {folder.title || t.defaultBookmarksFolderTitle}
                              </span>
                              <span className="shrink-0 text-[11px] text-slate-400">
                                {childCount} {t.folderItemUnit}
                              </span>
                              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                            </button>
                          );
                        })}

                        {currentFolderBookmarks.map((bm) =>
                          renderBookmarkListRow({
                            rowKey: `bm-${bm.id}-${bm.url}`,
                            title: bm.title,
                            url: bm.url,
                            subtitle: formatDisplayDomain(bm.url),
                          })
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {activePage !== 'new' && activePage !== 'widgets' && !isBrowserSourcePage && (
            <PresetSitesPane
              lang={lang}
              sites={filteredSites}
              pushingKey={pushingKey}
              onAddSite={handleAddPresetSite}
            />
          )}

          {/* Contextual Multi-Select Action Bar */}
          {isBrowserSourcePage && selectedItems.length > 0 && (
            <div className="animate-fade absolute inset-x-7 bottom-3 z-20 flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/95 backdrop-blur-md px-4 py-2.5 shadow-[0_12px_30px_rgba(15,23,42,0.14)]">
              <span className="text-xs font-semibold text-[#363636]">
                {t.selectedPrefix} {selectedItems.length} {t.selectedUnit}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedMap({})}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-medium text-[#555b70] transition cursor-pointer"
                >
                  {t.clearSelection}
                </button>
                <button
                  type="button"
                  onClick={handleBatchAddIndividually}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#007aff]/10 hover:bg-[#007aff]/16 px-3 py-1.5 text-xs font-medium text-[#007aff] transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.addSelectedIndividually}</span>
                </button>
                <button
                  type="button"
                  onClick={handleBatchMergeFolder}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-3 py-1.5 text-xs font-medium text-white transition cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>{t.mergeIntoFolder}</span>
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
