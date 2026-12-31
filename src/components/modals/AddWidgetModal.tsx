import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeftRight,
  Download,
  ExternalLink,
  Globe,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { getRandomBookmarkColor } from '../../data/presets';
import {
  isExtensionEnv,
  isValidUrl,
  normalizeUrl,
  openLink,
} from '../../platform/browser';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useT } from '../../i18n';
import type { BookmarkData, BookmarkPreviewType } from '../../types';
import type { OriginRect } from '../../utils/originRect';
import { getIconTileAppearance, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  AppLibraryCategoryPod,
  AppLibrarySiteTile,
} from './add-widget/ManualAndPresetPane';
import type {
  AppLibraryOriginSource,
  ContextMenuTarget,
  SubModalKind,
} from './add-widget/appLibraryShared';
import { LibraryContextMenu } from './add-widget/LibraryContextMenu';
import { LibraryEntryModal } from './add-widget/LibraryEntryModal';
import { RenameGroupModal } from './add-widget/RenameGroupModal';
import {
  BrowserImportModal,
  BrowserImportRow,
} from './add-widget/BrowserImportModal';
import { CategoryExpandedPanel } from './add-widget/CategoryExpandedPanel';
import { useBrowserImport } from './add-widget/useBrowserImport';
import { useAppLibraryData } from './add-widget/useAppLibraryData';
import { useAppLibraryMotion } from './add-widget/useAppLibraryMotion';

interface AddWidgetModalProps {
  open: boolean;
  originRect?: OriginRect | null;
  originSource?: AppLibraryOriginSource;
  replaceBookmarkTarget?: {
    screenId: string;
    itemId: string;
    label: string;
  } | null;
  onSelectReplaceBookmark?: (data: BookmarkData) => void;
  onCoverDockOrigin?: () => void;
  onClose: () => void;
  onExitStart?: () => void;
}

export const AddWidgetModal: React.FC<AddWidgetModalProps> = ({
  open,
  originRect = null,
  originSource = 'external',
  replaceBookmarkTarget = null,
  onSelectReplaceBookmark,
  onCoverDockOrigin,
  onClose,
  onExitStart,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const { iconSize: desktopIconSize } = useGridMetrics();
  const lang = useAppStore((s) => s.settings.lang);
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const openCase = useAppStore((s) => s.settings.openCase);
  const libraryItems = useAppStore((s) => s.libraryItems);
  const libraryGroups = useAppStore((s) => s.libraryGroups);
  const addItemToActiveScreen = useAppStore((s) => s.addItemToActiveScreen);
  const addBookmarkToDock = useAppStore((s) => s.addBookmarkToDock);
  const addLibraryItems = useAppStore((s) => s.addLibraryItems);
  const addLibraryGroupWithItems = useAppStore(
    (s) => s.addLibraryGroupWithItems
  );
  const updateLibraryItem = useAppStore((s) => s.updateLibraryItem);
  const removeLibraryItem = useAppStore((s) => s.removeLibraryItem);
  const restoreLibraryItems = useAppStore((s) => s.restoreLibraryItems);
  const renameLibraryGroup = useAppStore((s) => s.renameLibraryGroup);
  const removeLibraryGroup = useAppStore((s) => s.removeLibraryGroup);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const showToast = useToastStore((s) => s.showToast);

  const isExt = isExtensionEnv();

  const [librarySearch, setLibrarySearch] = useState('');
  const [subModal, setSubModal] = useState<SubModalKind>(null);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [isCategoryClosing, setIsCategoryClosing] = useState(false);
  const [contextMenuState, setContextMenuState] = useState<{
    position: { x: number; y: number };
    target: ContextMenuTarget;
  } | null>(null);

  const [pushingKey, setPushingKey] = useState<string | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const browserCardRef = useRef<HTMLDivElement | null>(null);

  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');
  const [bmUrlError, setBmUrlError] = useState('');
  const [bmBg, setBmBg] = useState(() => getRandomBookmarkColor());
  const [bmIcon, setBmIcon] = useState<string | undefined>(undefined);
  const [bmIconBg, setBmIconBg] = useState<string | undefined>(undefined);
  const [bmPreviewType, setBmPreviewType] =
    useState<BookmarkPreviewType>('icon');
  const [bmPreviewImageId, setBmPreviewImageId] = useState<string | undefined>(
    undefined
  );
  const [bmCategory, setBmCategory] = useState<string>('favorites');
  const [alsoAddToDesktop, setAlsoAddToDesktop] = useState(false);

  const [renamingGroupState, setRenamingGroupState] = useState<{
    groupId: string;
    title: string;
  } | null>(null);

  const clearContextMenu = useCallback(() => {
    setContextMenuState(null);
  }, []);

  const triggerPush = useCallback((key: string) => {
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    setPushingKey(key);
    pushTimerRef.current = setTimeout(
      () => setPushingKey((k) => (k === key ? null : k)),
      300
    );
  }, []);

  const browser = useBrowserImport({
    open,
    isExt,
    subModal,
    libraryItems,
    t,
    addLibraryItems,
    addLibraryGroupWithItems,
    showToast,
    triggerPush,
  });

  const motion = useAppLibraryMotion({
    open,
    isDark,
    originRect,
    originSource,
    activeCategoryId,
    setActiveCategoryId,
    setIsCategoryClosing,
    onClearContextMenu: clearContextMenu,
    onCoverDockOrigin,
    onClose,
    onExitStart,
  });

  const data = useAppLibraryData({
    librarySearch,
    libraryItems,
    libraryGroups,
    lang,
    t,
    openCase,
    activeCategoryId,
    setActiveCategoryId,
    setIsCategoryClosing,
    stopCategoryRaf: motion.stopCategoryRaf,
    tabsList: browser.tabsList,
    bookmarkTree: browser.bookmarkTree,
    addItemToActiveScreen,
    addBookmarkToDock,
    addLibraryItems,
    removeLibraryItem,
    restoreLibraryItems,
    removeLibraryGroup,
    showToast,
    triggerPush,
  });

  const isReplaceMode = Boolean(
    replaceBookmarkTarget && onSelectReplaceBookmark
  );
  const handleEntryClick = useCallback(
    (
      entry: Parameters<typeof data.handleLaunchEntry>[0],
      mode?: 'default' | 'newTab'
    ) => {
      if (isReplaceMode && onSelectReplaceBookmark) {
        triggerPush(entry.entryId);
        onSelectReplaceBookmark({ ...entry.data });
        motion.requestClose();
        return;
      }
      data.handleLaunchEntry(entry, mode);
    },
    [
      data.handleLaunchEntry,
      isReplaceMode,
      motion.requestClose,
      onSelectReplaceBookmark,
      triggerPush,
    ]
  );

  useEffect(() => {
    if (!open) return;
    setLibrarySearch('');
    setSubModal(null);
    setContextMenuState(null);
    setEditingCustomId(null);
    setRenamingGroupState(null);
    setActiveCategoryId(null);
    setIsCategoryClosing(false);
    setBmTitle('');
    setBmUrl('');
    setBmUrlError('');
    setBmBg(getRandomBookmarkColor());
    setBmIcon(undefined);
    setBmIconBg(undefined);
    setBmPreviewType('icon');
    setBmPreviewImageId(undefined);
    setBmCategory('favorites');
    setAlsoAddToDesktop(false);
    registerModal();

    return () => {
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      unregisterModal();
    };
  }, [open, isExt, registerModal, unregisterModal]);

  useEffect(() => {
    if (open && subModal === 'new') {
      const id = setTimeout(() => nameInputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
    if (open && subModal === 'rename-group') {
      const id = setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 60);
      return () => clearTimeout(id);
    }
  }, [open, subModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (contextMenuState) return;

      if (
        (e.key === '/' ||
          ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f')) &&
        !subModal
      ) {
        const activeTag = (document.activeElement as HTMLElement | null)
          ?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          e.preventDefault();
          searchInputRef.current?.focus();
          return;
        }
      }

      if (e.key !== 'Escape') return;

      if (subModal === 'browser') {
        if (browser.selectedItems.length > 0) {
          e.preventDefault();
          browser.setSelectedMap({});
          return;
        }
        if (browser.browserSearch.trim()) {
          e.preventDefault();
          browser.setBrowserSearch('');
          return;
        }
        if (
          browser.browserTab === 'bookmarks' &&
          browser.bookmarkPath.length > 0
        ) {
          e.preventDefault();
          browser.setBookmarkPath((prev) => prev.slice(0, -1));
          return;
        }
        e.preventDefault();
        setSubModal(null);
        return;
      }

      if (subModal === 'new' || subModal === 'rename-group') {
        e.preventDefault();
        setSubModal(null);
        setEditingCustomId(null);
        setRenamingGroupState(null);
        return;
      }

      if (activeCategoryId && motion.closeExpandedCategory()) {
        e.preventDefault();
        return;
      }

      if (librarySearch.trim()) {
        e.preventDefault();
        setLibrarySearch('');
        return;
      }

      e.preventDefault();
      motion.requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    contextMenuState,
    subModal,
    browser.selectedItems.length,
    browser.browserSearch,
    browser.browserTab,
    browser.bookmarkPath.length,
    browser.setSelectedMap,
    browser.setBrowserSearch,
    browser.setBookmarkPath,
    activeCategoryId,
    isCategoryClosing,
    librarySearch,
    motion.closeExpandedCategory,
    motion.requestClose,
  ]);

  if (!open) return null;

  const openCustomNewModal = (prefill?: {
    title?: string;
    url?: string;
    category?: string;
  }) => {
    setContextMenuState(null);
    setEditingCustomId(null);
    setBmTitle(prefill?.title ?? '');
    setBmUrl(prefill?.url ?? '');
    setBmUrlError('');
    setBmBg(getRandomBookmarkColor());
    setBmIcon(undefined);
    setBmIconBg(undefined);
    setBmPreviewType('icon');
    setBmPreviewImageId(undefined);
    setBmCategory(prefill?.category ?? activeCategoryId ?? 'favorites');
    setAlsoAddToDesktop(false);
    setSubModal('new');
  };

  const openEditCustomEntryModal = (
    entry: (typeof data.allLibraryPods)[number]['entries'][number]
  ) => {
    if (entry.source !== 'custom' || !entry.customId) return;
    setEditingCustomId(entry.customId);
    setBmTitle(entry.data.title);
    setBmUrl(entry.data.url);
    setBmUrlError('');
    setBmBg(entry.data.background || getRandomBookmarkColor());
    setBmIcon(entry.data.icon);
    setBmIconBg(entry.data.iconBg);
    setBmPreviewType(entry.data.previewType || 'icon');
    setBmPreviewImageId(entry.data.previewImageId);
    setBmCategory(entry.category || 'favorites');
    setAlsoAddToDesktop(false);
    setSubModal('new');
  };

  const handleSaveManualBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bmUrl.trim()) {
      setBmUrlError(`* ${t.urlRequiredError}`);
      return;
    }
    if (!isValidUrl(bmUrl)) {
      setBmUrlError(`* ${t.urlInvalidError}`);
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
    const bookmarkData: BookmarkData = {
      type: 'bookmark',
      title: fallbackTitle,
      url: normalized,
      background: bmBg,
      iconBg: bmIconBg || '#ffffff',
      ...(bmIcon ? { icon: bmIcon } : {}),
      previewType: bmPreviewType,
      previewImageId: bmPreviewImageId,
    };

    if (editingCustomId) {
      updateLibraryItem(editingCustomId, {
        data: bookmarkData,
        category: bmCategory,
      });
      setEditingCustomId(null);
      setSubModal(null);
      return;
    }

    addLibraryItems([{ data: bookmarkData, category: bmCategory }]);
    if (alsoAddToDesktop) {
      addItemToActiveScreen({ ...bookmarkData }, 1, 1);
    }
    setSubModal(null);
    showToast({
      message: alsoAddToDesktop
        ? t.appLibraryAddedToast.replace('{name}', bookmarkData.title)
        : t.appLibrarySavedToLibraryToast.replace('{name}', bookmarkData.title),
      variant: 'success',
    });
  };

  const handleSubmitRenameGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingGroupState) return;
    const clean = renamingGroupState.title.trim();
    if (!clean) return;
    renameLibraryGroup(renamingGroupState.groupId, clean);
    setRenamingGroupState(null);
    setSubModal(null);
  };

  const pillActionClass = isDark
    ? 'bg-white/[0.11] hover:bg-white/[0.17] active:scale-[0.96] text-white/92 border border-white/[0.12] shadow-[0_6px_18px_rgba(0,0,0,0.2)]'
    : 'bg-white/62 hover:bg-white/82 active:scale-[0.96] text-[#1c1c1e] border border-white/75 shadow-[0_6px_18px_rgba(15,23,42,0.08)]';

  const floatingModalBg = isDark
    ? 'rgba(28, 29, 36, 0.84)'
    : 'rgba(246, 247, 251, 0.86)';
  const floatingModalShadow = isDark
    ? '0 28px 72px rgba(0, 0, 0, 0.56)'
    : '0 24px 68px rgba(15, 23, 42, 0.22)';
  const floatingModalBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(255, 255, 255, 0.72)';

  const categoryPanelBg = isDark
    ? 'linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.08) 100%)'
    : 'linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.50) 100%)';
  const categoryPanelShadow = isDark
    ? '0 28px 72px rgba(0, 0, 0, 0.56)'
    : '0 24px 68px rgba(15, 23, 42, 0.22)';
  const categoryPanelBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.85)';

  const isCategoryDimmingPods =
    activeCategoryId !== null && !isCategoryClosing;
  const dockOriginAppearance =
    getIconTileAppearance(iconStyle).getSystemButtonAppearance(isDark);

  return (
    <div
      style={{ fontFamily: MAC_SYSTEM_FONT }}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      className={`fixed inset-0 z-[10000] select-none ${
        motion.isOverlayClosing ? 'pointer-events-none' : ''
      }`}
    >
      {/* 独立 1:1 屏幕像素毛玻璃形变底壳，避免祖先 opacity 或 clip-path 创建 Backdrop Root */}
      <div
        ref={motion.overlayGlassShellRef}
        aria-hidden="true"
        data-theme={isDark ? 'dark' : 'light'}
        style={{
          left: 0,
          top: 0,
          opacity: 1,
          backdropFilter: 'blur(24px) saturate(165%)',
          WebkitBackdropFilter: 'blur(24px) saturate(165%)',
          backgroundColor: isDark
            ? 'rgba(14, 15, 20, 0.66)'
            : 'rgba(232, 236, 244, 0.58)',
        }}
        className="mac-modal-glass pointer-events-none fixed z-0 will-change-[transform,width,height,border-radius]"
      />

      {/* 同框 Dock 源按钮外观与四宫格图标交叉溶解层，消除起飞首帧与收束末帧交接色差 */}
      <div
        ref={motion.overlayOriginSkinRef}
        aria-hidden="true"
        style={{
          left: 0,
          top: 0,
          opacity: 0,
          visibility: 'hidden',
          ...dockOriginAppearance.style,
          color: dockOriginAppearance.iconColor,
        }}
        className="pointer-events-none fixed z-20 flex items-center justify-center overflow-hidden will-change-[transform,width,height,border-radius,opacity]"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[44%] w-[44%]">
          <rect x="3" y="3" width="7.6" height="7.6" rx="2.2" />
          <rect x="13.4" y="3" width="7.6" height="7.6" rx="2.2" />
          <rect x="3" y="13.4" width="7.6" height="7.6" rx="2.2" />
          <rect x="13.4" y="13.4" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
          <rect x="17.8" y="13.4" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
          <rect x="13.4" y="17.8" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
          <rect x="17.8" y="17.8" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
        </svg>
        {dockOriginAppearance.overlayRingShadow && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{ boxShadow: dockOriginAppearance.overlayRingShadow }}
          />
        )}
      </div>

      <div
        ref={motion.overlayClipRef}
        className="relative z-10 h-full w-full overflow-hidden"
      >
        <div
          ref={motion.stageContentRef}
          style={{ opacity: 0 }}
          onMouseDown={(e) => {
            if (
              e.button === 0 &&
              e.target === e.currentTarget &&
              !subModal &&
              !activeCategoryId &&
              !contextMenuState
            ) {
              motion.requestClose();
            }
          }}
          className="relative flex h-full w-full flex-col origin-center will-change-[transform,opacity]"
        >
        {/* 顶部渐进毛玻璃遮罩，避免滚动内容硬穿过搜索栏 */}
        <div
          aria-hidden="true"
          style={{
            backdropFilter: 'blur(18px) saturate(150%)',
            WebkitBackdropFilter: 'blur(18px) saturate(150%)',
            maskImage:
              'linear-gradient(to bottom, black 44%, rgba(0,0,0,0.65) 72%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, black 44%, rgba(0,0,0,0.65) 72%, transparent 100%)',
            background: isDark
              ? 'linear-gradient(to bottom, rgba(14, 15, 20, 0.36) 0%, rgba(14, 15, 20, 0) 100%)'
              : 'linear-gradient(to bottom, rgba(232, 236, 244, 0.38) 0%, rgba(232, 236, 244, 0) 100%)',
          }}
          className="pointer-events-none absolute top-0 inset-x-0 z-10 h-[108px]"
        />

        <header
          ref={motion.categoryHeaderRef}
          className="pointer-events-none absolute top-0 inset-x-0 z-20 mx-auto grid w-full max-w-[1260px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 pt-5 pb-3 sm:px-8 sm:pt-7 lg:grid-cols-[1fr_minmax(0,440px)_1fr]"
        >
          <div className="hidden lg:block" aria-hidden="true" />

          <div
            className={`relative w-full min-w-[180px] max-w-[440px] justify-self-stretch lg:justify-self-center ${
              isCategoryDimmingPods ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 z-10 ${
                isDark ? 'text-white/52' : 'text-[#3a3a3c]/62'
              }`}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={librarySearch}
              onChange={(e) => {
                setLibrarySearch(e.target.value);
                if (e.target.value.trim() && activeCategoryId) {
                  motion.stopCategoryRaf();
                  setActiveCategoryId(null);
                  setIsCategoryClosing(false);
                }
              }}
              placeholder={t.appLibrarySearchPlaceholder}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`h-[40px] w-full rounded-full pl-10 pr-9 text-[13.5px] font-normal outline-none transition-all ${
                isDark
                  ? 'bg-white/[0.14] hover:bg-white/[0.18] focus:bg-white/[0.22] text-white placeholder:text-white/48 border border-white/[0.14] shadow-[0_6px_20px_rgba(0,0,0,0.22)]'
                  : 'bg-white/62 hover:bg-white/78 focus:bg-white/90 text-[#1c1c1e] placeholder:text-[#3a3a3c]/55 border border-white/80 shadow-[0_6px_20px_rgba(15,23,42,0.08)]'
              }`}
            />
            {librarySearch && (
              <button
                type="button"
                onClick={() => {
                  setLibrarySearch('');
                  searchInputRef.current?.focus();
                }}
                aria-label={t.clearFilter}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
                  isDark
                    ? 'bg-white/16 text-white/80 hover:bg-white/26'
                    : 'bg-black/10 text-[#3a3a3c] hover:bg-black/18'
                }`}
              >
                <X className="h-3 w-3 stroke-[2.4]" />
              </button>
            )}
          </div>

          <div
            className={`flex shrink-0 items-center justify-end gap-2 lg:justify-self-end ${
              isCategoryDimmingPods ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <button
              type="button"
              onClick={() => openCustomNewModal()}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition cursor-pointer ${pillActionClass}`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0 stroke-[2.3]" />
              <span>{t.appLibraryNewBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setContextMenuState(null);
                browser.setSelectedMap({});
                browser.setBrowserSearch('');
                setSubModal('browser');
              }}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition cursor-pointer ${pillActionClass}`}
            >
              <Download className="h-3.5 w-3.5 shrink-0 stroke-[2.1]" />
              <span className="hidden sm:inline">
                {t.appLibraryBrowserImportBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => motion.requestClose()}
              aria-label={t.close}
              style={{
                backdropFilter: 'blur(16px) saturate(165%)',
                WebkitBackdropFilter: 'blur(16px) saturate(165%)',
              }}
              className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${pillActionClass}`}
            >
              <X className="h-4 w-4 stroke-[2.2]" />
            </button>
          </div>
        </header>

        <div
          onMouseDown={(e) => {
            if (
              e.button === 0 &&
              e.target === e.currentTarget &&
              !subModal &&
              !activeCategoryId &&
              !contextMenuState
            ) {
              motion.requestClose();
            }
          }}
          className="relative h-full w-full overflow-y-auto overflow-x-hidden px-5 pt-[84px] pb-14 sm:px-10 sm:pt-[92px]"
        >
          {isReplaceMode && replaceBookmarkTarget && (
            <div className="mx-auto mb-5 flex w-full max-w-[980px] justify-center">
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[12.5px] font-medium shadow-sm ${
                  isDark
                    ? 'border-[#0a84ff]/35 bg-[#0a84ff]/20 text-[#d8ecff]'
                    : 'border-[#007aff]/25 bg-white/80 text-[#0055cc]'
                }`}
                style={{
                  backdropFilter: 'blur(16px) saturate(160%)',
                  WebkitBackdropFilter: 'blur(16px) saturate(160%)',
                }}
              >
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {t.iconReplaceHint.replace('{name}', replaceBookmarkTarget.label)}
                </span>
              </div>
            </div>
          )}
          {data.trimmedLibraryQuery ? (
            <div
              onMouseDown={(e) => {
                if (
                  e.button === 0 &&
                  e.target === e.currentTarget &&
                  !contextMenuState
                ) {
                  motion.requestClose();
                }
              }}
              className="mx-auto w-full max-w-[980px] space-y-7 pt-2"
            >
              {data.quickUrlCandidate && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
                    isDark
                      ? 'border-white/[0.14] bg-white/[0.09]'
                      : 'border-white/80 bg-white/72 shadow-[0_10px_28px_rgba(15,23,42,0.08)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isDark
                          ? 'bg-[#0a84ff]/22 text-[#1ea5fc]'
                          : 'bg-[#007aff]/12 text-[#007aff]'
                      }`}
                    >
                      <Globe className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-[13.5px] font-semibold ${
                          isDark ? 'text-white' : 'text-[#1c1c1e]'
                        }`}
                      >
                        {t.appLibraryQuickCreateTitle}
                      </div>
                      <div
                        className={`truncate text-[12px] ${
                          isDark ? 'text-white/55' : 'text-[#6c6c70]'
                        }`}
                      >
                        {data.quickUrlCandidate.url}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openLink(data.quickUrlCandidate!.url, openCase)
                      }
                      className={`inline-flex h-[34px] items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-medium transition cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/90'
                          : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#1c1c1e]'
                      }`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{t.appLibraryQuickCreateOpenNow}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        openCustomNewModal({
                          title: data.quickUrlCandidate!.title,
                          url: data.quickUrlCandidate!.url,
                        })
                      }
                      className={`inline-flex h-[34px] items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-medium transition cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/90'
                          : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#1c1c1e]'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>{t.appLibraryQuickCreateCustomize}</span>
                    </button>

                    <button
                      type="button"
                      onClick={data.handleQuickSaveUrlToLibrary}
                      className={`inline-flex h-[34px] items-center gap-1.5 rounded-xl px-4 text-[12.5px] font-medium text-white transition cursor-pointer ${
                        isDark
                          ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                          : 'bg-[#007aff] hover:bg-[#007aff]'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5 stroke-[2.3]" />
                      <span>{t.appLibraryQuickCreateAddNow}</span>
                    </button>
                  </div>
                </div>
              )}

              {data.matchedLibraryEntries.length > 0 && (
                <section className="space-y-3.5">
                  <h3
                    className={`px-1 text-[12.5px] font-semibold tracking-wide ${
                      isDark ? 'text-white/55' : 'text-[#3a3a3c]/75'
                    }`}
                  >
                    {t.appLibraryPresetMatches}（{data.matchedLibraryEntries.length}）
                  </h3>
                  <div className="grid grid-cols-4 gap-x-5 gap-y-6 sm:grid-cols-6 md:grid-cols-7 lg:grid-cols-8">
                    {data.matchedLibraryEntries.map((entry) => (
                      <AppLibrarySiteTile
                        key={`search-${entry.entryId}`}
                        entry={entry}
                        iconStyle={iconStyle}
                        isDark={isDark}
                        iconSize={desktopIconSize}
                        pushing={pushingKey === entry.entryId}
                        onLaunch={(it) => handleEntryClick(it)}
                        onContextMenuEntry={(it, pos) =>
                          setContextMenuState({
                            position: pos,
                            target: { kind: 'entry', entry: it },
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {data.matchedBrowserEntries.length > 0 && (
                <section className="space-y-2.5">
                  <h3
                    className={`px-1 text-[12.5px] font-semibold tracking-wide ${
                      isDark ? 'text-white/55' : 'text-[#3a3a3c]/75'
                    }`}
                  >
                    {t.appLibraryBrowserMatches}
                  </h3>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {data.matchedBrowserEntries.map((item) => (
                      <BrowserImportRow
                        key={item.key}
                        rowKey={item.key}
                        title={item.title}
                        url={item.url}
                        subtitle={item.subtitle}
                        iconSrc={item.iconSrc}
                        isDark={isDark}
                        openCase={openCase}
                        hasFaviconPerm={browser.hasFaviconPerm}
                        customLibraryUrlSet={browser.customLibraryUrlSet}
                        selectedMap={browser.selectedMap}
                        hasAnySelected={browser.selectedItems.length > 0}
                        pushingKey={pushingKey}
                        allowMultiSelect={false}
                        onToggleSelectItem={browser.toggleSelectItem}
                        onSaveSingleToLibrary={
                          browser.handleSaveSingleBrowserToLibrary
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {!data.quickUrlCandidate &&
                data.matchedLibraryEntries.length === 0 &&
                data.matchedBrowserEntries.length === 0 && (
                  <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
                    <p
                      className={`text-[14px] ${
                        isDark ? 'text-white/50' : 'text-[#6c6c70]'
                      }`}
                    >
                      {t.appLibraryNoResults}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        openCustomNewModal({ title: data.trimmedLibraryQuery })
                      }
                      className={`inline-flex h-[36px] items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium transition cursor-pointer ${pillActionClass}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.customBookmark}</span>
                    </button>
                  </div>
                )}
            </div>
          ) : (
            <div
              ref={motion.podsGridStageRef}
              onMouseDown={(e) => {
                if (
                  e.button === 0 &&
                  e.target === e.currentTarget &&
                  !activeCategoryId &&
                  !contextMenuState
                ) {
                  motion.requestClose();
                }
              }}
              className="mx-auto grid w-full max-w-[1260px] origin-center grid-cols-2 justify-items-center gap-x-5 gap-y-7 pt-2 sm:grid-cols-3 sm:gap-x-7 sm:gap-y-8 lg:grid-cols-4 lg:gap-x-8 lg:gap-y-9"
            >
              {data.allLibraryPods.map((pod) => (
                <div
                  key={pod.id}
                  className="flex w-full justify-center"
                >
                  <AppLibraryCategoryPod
                    categoryId={pod.id}
                    title={pod.title}
                    entries={pod.entries}
                    iconStyle={iconStyle}
                    isDark={isDark}
                    iconSize={desktopIconSize}
                    pushingKey={pushingKey}
                    hiddenAsMorphOrigin={activeCategoryId === pod.id}
                    dimmed={isCategoryDimmingPods && activeCategoryId !== pod.id}
                    onLaunchEntry={(it) => handleEntryClick(it)}
                    onContextMenuEntry={(it, pos) =>
                      setContextMenuState({
                        position: pos,
                        target: { kind: 'entry', entry: it },
                      })
                    }
                    onContextMenuPod={(podId, pos) =>
                      setContextMenuState({
                        position: pos,
                        target: {
                          kind: 'pod',
                          podId,
                          title: pod.title,
                          isCustomGroup: pod.isCustomGroup,
                        },
                      })
                    }
                    onExpandCategory={motion.handleExpandCategory}
                    registerPodEl={motion.registerPodEl}
                    registerPodTitleEl={motion.registerPodTitleEl}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
        </div>
      </div>

      {data.activePod && (
        <CategoryExpandedPanel
          activePod={data.activePod}
          isDark={isDark}
          iconStyle={iconStyle}
          desktopIconSize={desktopIconSize}
          isCategoryClosing={isCategoryClosing}
          hasContextMenu={Boolean(contextMenuState)}
          pushingKey={pushingKey}
          categoryPanelBg={categoryPanelBg}
          categoryPanelShadow={categoryPanelShadow}
          categoryPanelBorder={categoryPanelBorder}
          categoryBackdropRef={motion.categoryBackdropRef}
          categoryBackdropBlurRef={motion.categoryBackdropBlurRef}
          categoryGlassShellRef={motion.categoryGlassShellRef}
          categoryMiniPreviewRef={motion.categoryMiniPreviewRef}
          categoryPanelRef={motion.categoryPanelRef}
          categoryClipRef={motion.categoryClipRef}
          categoryContentRef={motion.categoryContentRef}
          onClose={motion.closeExpandedCategory}
          onOpenRenameGroup={(groupId, title) => {
            setRenamingGroupState({ groupId, title });
            setSubModal('rename-group');
          }}
          onOpenNewInCategory={(categoryId) =>
            openCustomNewModal({ category: categoryId })
          }
          onAddPodFolderToDesktop={data.handleAddPodFolderToDesktop}
          onDeleteCustomGroup={data.handleDeleteCustomGroup}
          onLaunchEntry={(it) => handleEntryClick(it)}
          onContextMenuEntry={(it, pos) =>
            setContextMenuState({
              position: pos,
              target: { kind: 'entry', entry: it },
            })
          }
        />
      )}

      {subModal === 'new' && (
        <LibraryEntryModal
          mode={editingCustomId ? 'edit' : 'create'}
          lang={lang}
          isDark={isDark}
          nameInputRef={nameInputRef}
          bmTitle={bmTitle}
          bmUrl={bmUrl}
          bmBg={bmBg}
          bmIcon={bmIcon}
          bmIconBg={bmIconBg}
          bmPreviewType={bmPreviewType}
          bmPreviewImageId={bmPreviewImageId}
          bmCategory={bmCategory}
          categoryOptions={data.categoryOptions}
          alsoAddToDesktop={alsoAddToDesktop}
          bmUrlError={bmUrlError}
          floatingModalBg={floatingModalBg}
          floatingModalShadow={floatingModalShadow}
          floatingModalBorder={floatingModalBorder}
          onChangeTitle={setBmTitle}
          onChangeUrl={(val) => {
            setBmUrl(val);
            setBmUrlError('');
          }}
          onChangeCategory={setBmCategory}
          onChangeAlsoAddToDesktop={setAlsoAddToDesktop}
          onChangePreview={(patch) => {
            setBmPreviewType(patch.previewType);
            if (patch.previewImageId !== undefined) {
              setBmPreviewImageId(patch.previewImageId);
            }
            if (patch.icon !== undefined) {
              setBmIcon(patch.icon);
            }
          }}
          onSubmit={handleSaveManualBookmark}
          onClose={() => {
            setEditingCustomId(null);
            setSubModal(null);
          }}
        />
      )}

      {subModal === 'rename-group' && renamingGroupState && (
        <RenameGroupModal
          isDark={isDark}
          title={renamingGroupState.title}
          renameInputRef={renameInputRef}
          floatingModalBg={floatingModalBg}
          floatingModalShadow={floatingModalShadow}
          floatingModalBorder={floatingModalBorder}
          onChangeTitle={(value) =>
            setRenamingGroupState((prev) =>
              prev ? { ...prev, title: value } : null
            )
          }
          onSubmit={handleSubmitRenameGroup}
          onClose={() => {
            setRenamingGroupState(null);
            setSubModal(null);
          }}
        />
      )}

      {subModal === 'browser' && (
        <BrowserImportModal
          isDark={isDark}
          isExt={isExt}
          openCase={openCase}
          pushingKey={pushingKey}
          hasFaviconPerm={browser.hasFaviconPerm}
          floatingModalBg={floatingModalBg}
          floatingModalShadow={floatingModalShadow}
          floatingModalBorder={floatingModalBorder}
          browserCardRef={browserCardRef}
          htmlFileInputRef={browser.htmlFileInputRef}
          browserTab={browser.browserTab}
          browserSearch={browser.browserSearch}
          browserSearchPlaceholder={browser.browserSearchPlaceholder}
          customLibraryUrlSet={browser.customLibraryUrlSet}
          selectedMap={browser.selectedMap}
          selectedItems={browser.selectedItems}
          tabScope={browser.tabScope}
          tabsLoading={browser.tabsLoading}
          filteredTabs={browser.filteredTabs}
          historyPerm={browser.historyPerm}
          historyRange={browser.historyRange}
          historySort={browser.historySort}
          historyLoading={browser.historyLoading}
          historyList={browser.historyList}
          bookmarksPerm={browser.bookmarksPerm}
          bookmarkTree={browser.bookmarkTree}
          bookmarkPath={browser.bookmarkPath}
          bookmarksLoading={browser.bookmarksLoading}
          bookmarksHtmlError={browser.bookmarksHtmlError}
          currentFolderTitle={browser.currentFolderTitle}
          currentFolderSubfolders={browser.currentFolderSubfolders}
          currentFolderBookmarks={browser.currentFolderBookmarks}
          flattenedBookmarksSearch={browser.flattenedBookmarksSearch}
          onChangeBrowserTab={(tab) => {
            browser.setBrowserTab(tab);
            browser.setSelectedMap({});
            browser.setBrowserSearch('');
          }}
          onChangeBrowserSearch={browser.setBrowserSearch}
          onChangeTabScope={browser.setTabScope}
          onChangeHistoryRange={browser.setHistoryRange}
          onChangeHistorySort={browser.setHistorySort}
          onResetBookmarkPath={() => {
            browser.setBookmarkPath([]);
            browser.setBrowserSearch('');
          }}
          onSliceBookmarkPath={(idx) => {
            browser.setBookmarkPath((prev) => prev.slice(0, idx + 1));
            browser.setBrowserSearch('');
          }}
          onPushBookmarkFolder={(folder) =>
            browser.setBookmarkPath((prev) => [...prev, folder])
          }
          onToggleSelectItem={browser.toggleSelectItem}
          onClearSelection={() => browser.setSelectedMap({})}
          onSaveSingleToLibrary={browser.handleSaveSingleBrowserToLibrary}
          onSaveEntriesAsGroup={browser.handleSaveEntriesAsLibraryGroup}
          onBatchSaveToCollection={browser.handleBatchSaveToCollection}
          onBatchMergeLibraryGroup={browser.handleBatchMergeLibraryGroup}
          onRequestHistoryPerm={() => void browser.handleRequestHistoryPerm()}
          onRequestBookmarksPerm={() =>
            void browser.handleRequestBookmarksPerm()
          }
          onBookmarksHtmlUpload={browser.handleBookmarksHtmlUpload}
          onClose={() => {
            browser.setSelectedMap({});
            setSubModal(null);
          }}
        />
      )}

      <LibraryContextMenu
        state={contextMenuState}
        isDark={isDark}
        categoryOptions={data.categoryOptions}
        onClose={() => setContextMenuState(null)}
        onOpenEntry={(entry, mode) => handleEntryClick(entry, mode)}
        onAddEntryToDesktop={data.handleAddEntryToDesktop}
        onPinEntryToDock={data.handlePinEntryToDock}
        onEditCustomEntry={openEditCustomEntryModal}
        onMoveCustomEntryCategory={(customId, categoryId) =>
          updateLibraryItem(customId, { category: categoryId })
        }
        onDeleteCustomEntry={data.handleDeleteCustomEntry}
        onExpandPod={(podId) => motion.handleExpandCategory(podId, null)}
        onAddPodFolderToDesktop={data.handleAddPodFolderToDesktop}
        onPinPodFolderToDock={data.handlePinPodFolderToDock}
        onRenameCustomGroup={(groupId, currentTitle) => {
          setRenamingGroupState({ groupId, title: currentTitle });
          setSubModal('rename-group');
        }}
        onDeleteCustomGroup={data.handleDeleteCustomGroup}
      />
    </div>
  );
};
