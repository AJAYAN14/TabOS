import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Folder,
  Layers,
  LayoutGrid,
  List,
  PanelLeft,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ALL_BOOKMARKS_FOLDER_ID, type BookmarkFolderWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { buildUrlUsageKey } from '../../utils/spotlightRecommendations';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import {
  MAC_APP_WINDOW_SIZE_CLASS,
  MacSegmentedControl,
  MacWindowCornerControls,
  macFieldClass,
} from '../ui/Modal';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { SiteTinyFavicon } from '../widgets/BrowserWidgetShared';
import {
  flattenBookmarkTree,
  formatDisplayDomain,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  requestOptionalPermissions,
  type BookmarkTreeNode,
} from '../../platform/browser';

const getBookmarkModalRadius = () => getViewportVminPx(3);

type BookmarkViewMode = 'grid' | 'list';

interface BookmarkFolderModalProps {
  open: boolean;
  data: BookmarkFolderWidgetData | null;
  onUpdate: (patch: Partial<BookmarkFolderWidgetData>) => void;
  onClose: () => void;
}

interface FolderNodeMeta {
  id: string;
  title: string;
  parentPath: string;
  fullPath: string;
  depth: number;
  directCount: number;
  totalCount: number;
  children: FolderNodeMeta[];
}

interface DisplayBookmarkItem {
  id: string;
  title: string;
  url: string;
  dateAdded?: number;
  subFolderLabel?: string;
}

function buildFolderMetaTree(
  nodes: BookmarkTreeNode[],
  depth = 0,
  parentPath = ''
): FolderNodeMeta[] {
  const result: FolderNodeMeta[] = [];
  for (const node of nodes) {
    if (!Array.isArray(node.children)) continue;
    const title = node.title || 'Bookmarks';
    const fullPath = parentPath ? `${parentPath} / ${title}` : title;
    const directCount = node.children.filter((c) => typeof c.url === 'string').length;
    const childFolders = buildFolderMetaTree(node.children, depth + 1, fullPath);
    const totalCount =
      directCount + childFolders.reduce((acc, child) => acc + child.totalCount, 0);

    result.push({
      id: node.id,
      title,
      parentPath,
      fullPath,
      depth,
      directCount,
      totalCount,
      children: childFolders,
    });
  }
  return result;
}

function flattenMetaTree(nodes: FolderNodeMeta[]): FolderNodeMeta[] {
  const result: FolderNodeMeta[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children.length > 0) {
      result.push(...flattenMetaTree(node.children));
    }
  }
  return result;
}

function findRawFolderNode(nodes: BookmarkTreeNode[], folderId?: string): BookmarkTreeNode | null {
  if (!folderId) {
    return nodes.find((n) => Array.isArray(n.children)) ?? null;
  }
  for (const node of nodes) {
    if (node.id === folderId && Array.isArray(node.children)) {
      return node;
    }
    if (node.children) {
      const deep = findRawFolderNode(node.children, folderId);
      if (deep) return deep;
    }
  }
  return null;
}

export const BookmarkFolderModal: React.FC<BookmarkFolderModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const openCase = useAppStore((s) => s.settings.openCase);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [hasPerm, setHasPerm] = useState(false);
  const [hasFavicon, setHasFavicon] = useState(false);
  const [rawTree, setRawTree] = useState<BookmarkTreeNode[]>([]);
  const [linkQuery, setLinkQuery] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [viewMode, setViewMode] = useState<BookmarkViewMode>('grid');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const settingsWrapRef = useRef<HTMLDivElement | null>(null);
  const toggleSidebarWrapRef = useRef<HTMLDivElement | null>(null);
  const isExt = isExtensionEnv();

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getBookmarkModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.92,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateOpacity: false,
    animateBackdropOpacity: false,
  });

  useEffect(() => {
    if (!open) {
      setLinkQuery('');
      setFullscreen(false);
      setSettingsOpen(false);
      return;
    }

    registerModal();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      requestClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregisterModal();
    };
  }, [open, registerModal, requestClose, settingsOpen, unregisterModal]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (settingsWrapRef.current && !settingsWrapRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [settingsOpen]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const el = toggleSidebarWrapRef.current;
    const active = document.activeElement;
    if (el && active instanceof HTMLElement && el.contains(active)) {
      active.blur();
    }
  }, [sidebarOpen]);

  useEffect(() => {
    if (!open || !isExt) return;
    let cancelled = false;
    (async () => {
      const [canBm, canFav] = await Promise.all([
        hasOptionalPermissions(['bookmarks']),
        hasOptionalPermissions(['favicon']),
      ]);
      if (cancelled) return;
      setHasPerm(canBm);
      setHasFavicon(canFav);
      if (canBm) {
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) {
          setRawTree(tree);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, isExt]);

  const folderTree = useMemo(() => buildFolderMetaTree(rawTree), [rawTree]);
  const flatFolders = useMemo(() => flattenMetaTree(folderTree), [folderTree]);
  const totalBookmarksCount = useMemo(() => flattenBookmarkTree(rawTree).length, [rawTree]);

  const defaultFolderId = folderTree[0]?.id;
  const effectiveFolderId = data?.folderId || defaultFolderId;
  const isAllSelected = effectiveFolderId === ALL_BOOKMARKS_FOLDER_ID;
  const includeSubfolders = data?.includeSubfolders !== false;
  const sortBy = data?.sortBy ?? 'default';

  const currentFolderTitle = useMemo(() => {
    if (isAllSelected) return t.bookmarksFolderAll;
    return flatFolders.find((f) => f.id === effectiveFolderId)?.title || t.bookmarksFolderWidget;
  }, [effectiveFolderId, flatFolders, isAllSelected, t.bookmarksFolderAll, t.bookmarksFolderWidget]);

  const visibleFolders = useMemo(() => {
    const result: FolderNodeMeta[] = [];
    const walk = (nodes: FolderNodeMeta[]) => {
      for (const node of nodes) {
        result.push(node);
        if (node.children.length > 0 && !collapsedIds[node.id]) {
          walk(node.children);
        }
      }
    };
    walk(folderTree);
    return result;
  }, [collapsedIds, folderTree]);

  const currentBookmarks = useMemo<DisplayBookmarkItem[]>(() => {
    if (!rawTree.length) return [];
    let list: DisplayBookmarkItem[] = [];

    if (isAllSelected) {
      list = flattenBookmarkTree(rawTree).map((entry) => ({
        id: entry.id,
        title: entry.title,
        url: entry.url,
        dateAdded: entry.dateAdded,
        subFolderLabel: entry.folderPath.length > 0 ? entry.folderPath.join(' / ') : undefined,
      }));
    } else {
      const targetFolder = findRawFolderNode(rawTree, effectiveFolderId);
      if (targetFolder?.children) {
        if (includeSubfolders) {
          list = flattenBookmarkTree(targetFolder.children).map((entry) => ({
            id: entry.id,
            title: entry.title,
            url: entry.url,
            dateAdded: entry.dateAdded,
            subFolderLabel: entry.folderPath.length > 0 ? entry.folderPath.join(' / ') : undefined,
          }));
        } else {
          list = targetFolder.children
            .filter((c): c is BookmarkTreeNode & { url: string } => typeof c.url === 'string')
            .map((c) => ({
              id: c.id,
              title: c.title,
              url: c.url,
              dateAdded: c.dateAdded,
            }));
        }
      }
    }

    if (sortBy === 'recent') {
      list = [...list].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
    }

    return list;
  }, [effectiveFolderId, includeSubfolders, isAllSelected, rawTree, sortBy]);

  const normalizedLinkQuery = linkQuery.trim().toLowerCase();

  const filteredBookmarks = useMemo(() => {
    if (!normalizedLinkQuery) return currentBookmarks;
    return currentBookmarks.filter((item) => {
      const domain = formatDisplayDomain(item.url).toLowerCase();
      return (
        item.title.toLowerCase().includes(normalizedLinkQuery) ||
        item.url.toLowerCase().includes(normalizedLinkQuery) ||
        domain.includes(normalizedLinkQuery) ||
        (item.subFolderLabel?.toLowerCase().includes(normalizedLinkQuery) ?? false)
      );
    });
  }, [currentBookmarks, normalizedLinkQuery]);

  if (!open || !data) return null;

  const handleGrant = async () => {
    const ok = await requestOptionalPermissions(['bookmarks', 'favicon']);
    setHasPerm(ok);
    if (ok) {
      const [canFav, tree] = await Promise.all([
        hasOptionalPermissions(['favicon']),
        getBrowserBookmarkTree(),
      ]);
      setHasFavicon(canFav);
      setRawTree(tree);
    }
  };

  const handleSelectFolder = (nextId: string) => {
    const trimmedTitle = (data.folderTitle || '').trim();
    const shouldClearAutoTitle = !trimmedTitle || trimmedTitle === currentFolderTitle;
    onUpdate({
      folderId: nextId,
      ...(shouldClearAutoTitle ? { folderTitle: '' } : {}),
    });
  };

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const accentColor = systemDark ? '#0a84ff' : '#007aff';
  const labelClass = systemDark ? 'text-white/50' : 'text-[#6c6c70]';
  const borderClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const iconBtnClass = systemDark
    ? 'text-white/70 hover:bg-white/[0.1] hover:text-white/95'
    : 'text-black/58 hover:bg-black/[0.06] hover:text-black/85';
  const sidebarWidth = fullscreen ? '228px' : '212px';
  const displayTitle = (data.folderTitle || '').trim() || currentFolderTitle;

  const modalNode = (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-black/32 ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${
          fullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]`
        }`}
      >
        <div
          ref={surfaceRef}
          role="dialog"
          aria-modal="true"
          aria-label={t.bookmarksFolderConfig}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            systemDark
              ? 'bg-[#1e1e1e] text-white/92 ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-3 top-[20px]"
            variant={systemDark ? 'dark' : 'light'}
            onClose={requestClose}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            fullscreen={fullscreen}
          />

          {!isExt ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8">
              <div
                className={`max-w-[380px] rounded-[14px] border p-6 text-center text-[13px] leading-relaxed ${
                  systemDark
                    ? 'border-white/[0.08] bg-[#262629] text-white/70'
                    : 'border-black/[0.07] bg-[#f5f5f7] text-[#6c6c70]'
                }`}
              >
                {t.extensionOnlyCardDesc}
              </div>
            </div>
          ) : !hasPerm ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8">
              <div
                className={`max-w-[400px] space-y-4 rounded-[14px] border p-6 text-center ${
                  systemDark
                    ? 'border-white/[0.08] bg-[#262629]'
                    : 'border-black/[0.07] bg-[#f5f5f7]'
                }`}
              >
                <p className={`text-[13px] leading-relaxed ${labelClass}`}>{t.bookmarksAuthDesc}</p>
                <button
                  type="button"
                  onClick={() => void handleGrant()}
                  className={`rounded-[9px] px-4 py-2 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                    systemDark
                      ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                      : 'bg-[#007aff] hover:bg-[#0a84ff]'
                  }`}
                >
                  {t.grantBookmarksPermission}
                </button>
              </div>
            </div>
          ) : (
            <>
              <CollapsibleSidebar
                open={sidebarOpen}
                widthStyle={sidebarWidth}
                className={
                  systemDark
                    ? 'border-white/[0.08] bg-[#262629]'
                    : 'border-black/[0.07] bg-[#f2f2f7]'
                }
                innerClassName="relative select-none"
              >
                <header className="flex h-[52px] shrink-0 items-center justify-end px-3">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${iconBtnClass}`}
                    aria-label={t.notepadToggleSidebar}
                    title={t.notepadToggleSidebar}
                  >
                    <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
                  </button>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3 pt-1 space-y-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => handleSelectFolder(ALL_BOOKMARKS_FOLDER_ID)}
                    className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-[6.5px] text-left text-[12.5px] transition-colors cursor-pointer ${
                      isAllSelected
                        ? systemDark
                          ? 'bg-white/[0.13] text-white/95 font-medium'
                          : 'bg-black/[0.075] text-[#1c1c1e] font-medium'
                        : systemDark
                        ? 'text-white/82 hover:bg-white/[0.06]'
                        : 'text-[#1c1c1e]/82 hover:bg-black/[0.04]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="w-3.5 shrink-0" />
                      <Layers
                        className="h-[14.5px] w-[14.5px] shrink-0 stroke-[1.8]"
                        style={{
                          color: isAllSelected
                            ? accentColor
                            : systemDark
                            ? 'rgba(255,255,255,0.56)'
                            : 'rgba(0,0,0,0.48)',
                        }}
                      />
                      <span className="truncate">{t.bookmarksFolderAll}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`tabular-nums text-[11px] font-normal ${
                          systemDark ? 'text-white/46' : 'text-black/44'
                        }`}
                      >
                        {totalBookmarksCount}
                      </span>
                      <span className="flex w-3.5 items-center justify-center">
                        {isAllSelected && (
                          <Check className="h-3.5 w-3.5 stroke-[2.4]" style={{ color: accentColor }} />
                        )}
                      </span>
                    </span>
                  </button>

                  {visibleFolders.map((f) => {
                    const active = effectiveFolderId === f.id;
                    const count = includeSubfolders ? f.totalCount : f.directCount;
                    const hasChildren = f.children.length > 0;
                    const isCollapsed = !!collapsedIds[f.id];
                    const indentPx = Math.min(f.depth, 4) * 14;

                    return (
                      <div
                        key={f.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectFolder(f.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectFolder(f.id);
                          }
                        }}
                        style={{ paddingLeft: `${10 + indentPx}px` }}
                        className={`flex w-full items-center justify-between gap-1.5 rounded-[10px] pr-2.5 py-[6.5px] text-left text-[12.5px] transition-colors cursor-pointer ${
                          active
                            ? systemDark
                              ? 'bg-white/[0.13] text-white/95 font-medium'
                              : 'bg-black/[0.075] text-[#1c1c1e] font-medium'
                            : systemDark
                            ? 'text-white/82 hover:bg-white/[0.06]'
                            : 'text-[#1c1c1e]/82 hover:bg-black/[0.04]'
                        } ${count === 0 && !active ? 'opacity-55' : ''}`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCollapse(f.id);
                              }}
                              className={`flex h-4 w-3.5 shrink-0 items-center justify-center rounded transition cursor-pointer ${
                                systemDark ? 'hover:bg-white/12' : 'hover:bg-black/8'
                              }`}
                            >
                              {isCollapsed ? (
                                <ChevronRight className="h-3 w-3 opacity-70" />
                              ) : (
                                <ChevronDown className="h-3 w-3 opacity-70" />
                              )}
                            </button>
                          ) : (
                            <span className="w-3.5 shrink-0" />
                          )}
                          <Folder
                            className="h-[14.5px] w-[14.5px] shrink-0 stroke-[1.8]"
                            style={{
                              color: active
                                ? accentColor
                                : systemDark
                                ? 'rgba(255,255,255,0.56)'
                                : 'rgba(0,0,0,0.48)',
                            }}
                          />
                          <span className="min-w-0 flex-1 truncate">{f.title}</span>
                        </span>

                        <span className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`tabular-nums text-[11px] font-normal ${
                              systemDark ? 'text-white/46' : 'text-black/44'
                            }`}
                          >
                            {count}
                          </span>
                          <span className="flex w-3.5 items-center justify-center">
                            {active && (
                              <Check
                                className="h-3.5 w-3.5 stroke-[2.4]"
                                style={{ color: accentColor }}
                              />
                            )}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </CollapsibleSidebar>

              <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                <header
                  className={`flex h-[52px] shrink-0 items-center justify-between gap-3 border-b px-3.5 select-none ${borderClass}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      ref={toggleSidebarWrapRef}
                      style={{ width: !sidebarOpen ? '92px' : '0px' }}
                      className={`flex shrink-0 items-center justify-end gap-2 overflow-hidden transition-[width,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        !sidebarOpen
                          ? 'pl-[64px] opacity-100 pointer-events-auto'
                          : 'pl-0 opacity-0 pointer-events-none -mr-2.5'
                      }`}
                      inert={sidebarOpen || undefined}
                    >
                      <button
                        type="button"
                        onClick={() => setSidebarOpen(true)}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${iconBtnClass}`}
                        aria-label={t.notepadToggleSidebar}
                        title={t.notepadToggleSidebar}
                      >
                        <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
                      </button>
                    </div>

                    <div className="min-w-0 leading-tight">
                      <h3 className="truncate text-[13.5px] font-semibold">{displayTitle}</h3>
                      <div
                        className={`truncate text-[11px] tabular-nums ${
                          systemDark ? 'text-white/46' : 'text-black/44'
                        }`}
                      >
                        {filteredBookmarks.length} {t.bookmarksFolderItemsCount}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div
                      className={`flex h-[30px] w-[176px] sm:w-[216px] items-center gap-1.5 rounded-[9px] border px-2.5 transition ${
                        systemDark
                          ? 'border-white/[0.08] bg-[#2c2c2e] focus-within:border-[#0a84ff]/70 focus-within:ring-2 focus-within:ring-[#0a84ff]/20'
                          : 'border-black/[0.07] bg-[#f2f2f7] focus-within:border-[#007aff]/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#007aff]/16'
                      }`}
                    >
                      <Search className={`h-3.5 w-3.5 shrink-0 ${labelClass}`} />
                      <input
                        type="text"
                        value={linkQuery}
                        onChange={(e) => setLinkQuery(e.target.value)}
                        placeholder={t.bookmarksFolderSearchLinksPlaceholder}
                        className={`min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[#8e8e93] ${
                          systemDark ? 'text-white/92' : 'text-[#1c1c1e]'
                        }`}
                      />
                      {linkQuery && (
                        <button
                          type="button"
                          onClick={() => setLinkQuery('')}
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                            systemDark
                              ? 'bg-white/15 text-white/75 hover:bg-white/25'
                              : 'bg-black/10 text-black/55 hover:bg-black/18'
                          }`}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label="View Mode"
                      className={`inline-flex h-[30px] items-center rounded-[9px] p-[2.5px] ${
                        systemDark ? 'bg-[#2c2c2e]' : 'bg-[#f2f2f7]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        aria-pressed={viewMode === 'grid'}
                        aria-label={t.notepadGalleryView}
                        title={t.notepadGalleryView}
                        className={`flex h-[25px] w-[28px] items-center justify-center rounded-[7px] transition cursor-pointer ${
                          viewMode === 'grid'
                            ? systemDark
                              ? 'bg-[#48484a] text-white shadow-xs'
                              : 'bg-white text-[#1c1c1e] shadow-xs'
                            : systemDark
                            ? 'text-white/55 hover:text-white/85'
                            : 'text-black/50 hover:text-black/80'
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5 stroke-[1.8]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        aria-pressed={viewMode === 'list'}
                        aria-label={t.notepadListView}
                        title={t.notepadListView}
                        className={`flex h-[25px] w-[28px] items-center justify-center rounded-[7px] transition cursor-pointer ${
                          viewMode === 'list'
                            ? systemDark
                              ? 'bg-[#48484a] text-white shadow-xs'
                              : 'bg-white text-[#1c1c1e] shadow-xs'
                            : systemDark
                            ? 'text-white/55 hover:text-white/85'
                            : 'text-black/50 hover:text-black/80'
                        }`}
                      >
                        <List className="h-3.5 w-3.5 stroke-[1.8]" />
                      </button>
                    </div>

                    <div className="relative" ref={settingsWrapRef}>
                      <button
                        type="button"
                        onClick={() => setSettingsOpen((v) => !v)}
                        aria-expanded={settingsOpen}
                        aria-label={t.bookmarksFolderConfig}
                        title={t.bookmarksFolderConfig}
                        className={`flex h-[30px] w-[30px] items-center justify-center rounded-[9px] border transition active:scale-95 cursor-pointer ${
                          settingsOpen
                            ? systemDark
                              ? 'border-[#0a84ff]/50 bg-[#0a84ff]/20 text-[#409cff]'
                              : 'border-[#007aff]/35 bg-[#007aff]/10 text-[#007aff]'
                            : systemDark
                            ? 'border-white/[0.08] bg-[#2c2c2e] text-white/78 hover:bg-[#3a3a3c] hover:text-white'
                            : 'border-black/[0.07] bg-[#f2f2f7] text-[#1c1c1e]/75 hover:bg-[#e5e5ea] hover:text-[#1c1c1e]'
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 stroke-[1.85]" />
                      </button>

                      {settingsOpen && (
                        <div
                          className={`absolute right-0 top-full z-30 mt-2 w-[272px] rounded-[14px] border p-3.5 shadow-[0_14px_36px_rgba(0,0,0,0.2)] space-y-3.5 ${
                            systemDark
                              ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                              : 'border-black/[0.09] bg-white text-[#1c1c1e]'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <label
                              className={`block text-[11.5px] font-medium ${
                                systemDark ? 'text-white/65' : 'text-[#6c6c70]'
                              }`}
                            >
                              {t.bookmarksFolderCustomTitle}
                            </label>
                            <input
                              type="text"
                              value={data.folderTitle ?? ''}
                              onChange={(e) => onUpdate({ folderTitle: e.target.value })}
                              placeholder={
                                currentFolderTitle || t.bookmarksFolderCustomTitlePlaceholder
                              }
                              className={`w-full px-2.5 py-1.5 text-[12.5px] ${macFieldClass(
                                systemDark
                              )}`}
                            />
                          </div>

                          <div
                            className={`flex items-center justify-between gap-3 border-t pt-3 ${borderClass}`}
                          >
                            <span
                              className={`text-[12px] ${
                                isAllSelected
                                  ? labelClass
                                  : systemDark
                                  ? 'text-white/85'
                                  : 'text-[#1c1c1e]'
                              }`}
                            >
                              {t.bookmarksFolderIncludeSubfolders}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isAllSelected ? true : includeSubfolders}
                              disabled={isAllSelected}
                              onClick={() => onUpdate({ includeSubfolders: !includeSubfolders })}
                              className={`relative inline-flex h-[20px] w-[34px] shrink-0 items-center rounded-full transition-colors ${
                                isAllSelected ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                              } ${
                                isAllSelected || includeSubfolders
                                  ? systemDark
                                    ? 'bg-[#30d158]'
                                    : 'bg-[#34c759]'
                                  : systemDark
                                  ? 'bg-white/20'
                                  : 'bg-black/16'
                              }`}
                            >
                              <span
                                className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-xs transition-transform ${
                                  isAllSelected || includeSubfolders
                                    ? 'translate-x-[16px]'
                                    : 'translate-x-[2px]'
                                }`}
                              />
                            </button>
                          </div>

                          <div className={`space-y-1.5 border-t pt-3 ${borderClass}`}>
                            <span
                              className={`block text-[11.5px] font-medium ${
                                systemDark ? 'text-white/65' : 'text-[#6c6c70]'
                              }`}
                            >
                              {t.bookmarksFolderSortLabel}
                            </span>
                            <MacSegmentedControl
                              dark={systemDark}
                              value={sortBy}
                              onChange={(nextSort) => onUpdate({ sortBy: nextSort })}
                              options={[
                                { id: 'default', label: t.bookmarksFolderSortDefault },
                                { id: 'recent', label: t.bookmarksFolderSortRecent },
                              ]}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {filteredBookmarks.length === 0 ? (
                    <div
                      className={`flex h-full items-center justify-center text-[13px] ${labelClass}`}
                    >
                      {normalizedLinkQuery ? t.bookmarksFolderNoLinksMatch : t.emptyBookmarks}
                    </div>
                  ) : viewMode === 'grid' ? (
                    <div
                      className={`grid gap-2 ${
                        fullscreen
                          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                          : 'grid-cols-1 sm:grid-cols-2'
                      }`}
                    >
                      {filteredBookmarks.map((bm) => (
                        <button
                          key={bm.id}
                          type="button"
                          onClick={() => {
                            useAppStore.getState().recordUsage(buildUrlUsageKey(bm.url));
                            openLink(bm.url, openCase);
                          }}
                          title={bm.url}
                          className={`group flex min-w-0 items-center gap-2.5 rounded-[11px] px-3 py-2.5 text-left transition-colors cursor-pointer ${
                            systemDark
                              ? 'bg-[#262629] hover:bg-[#303034]'
                              : 'bg-[#f5f5f7] hover:bg-[#ebebf0]'
                          }`}
                        >
                          <SiteTinyFavicon
                            url={bm.url}
                            title={bm.title}
                            useExtensionFavicon={hasFavicon}
                            size={64}
                            className="h-7 w-7 rounded-[7px]"
                            textClassName="text-[12px]"
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`truncate text-[12.5px] font-medium leading-tight ${
                                systemDark ? 'text-white/92' : 'text-[#1c1c1e]'
                              }`}
                            >
                              {bm.title}
                            </div>
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                              <span className={`truncate text-[11px] ${labelClass}`}>
                                {formatDisplayDomain(bm.url)}
                              </span>
                              {bm.subFolderLabel && (
                                <span
                                  className={`max-w-[110px] shrink-0 truncate rounded px-1.5 py-px text-[10px] ${
                                    systemDark
                                      ? 'bg-white/[0.08] text-white/55'
                                      : 'bg-black/[0.06] text-[#6c6c70]'
                                  }`}
                                >
                                  {bm.subFolderLabel}
                                </span>
                              )}
                            </div>
                          </div>
                          <ExternalLink
                            className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-65 ${labelClass}`}
                          />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {filteredBookmarks.map((bm) => (
                        <button
                          key={bm.id}
                          type="button"
                          onClick={() => {
                            useAppStore.getState().recordUsage(buildUrlUsageKey(bm.url));
                            openLink(bm.url, openCase);
                          }}
                          title={bm.url}
                          className={`group flex w-full min-w-0 items-center gap-3 rounded-[9px] px-2.5 py-2 text-left transition-colors cursor-pointer ${
                            systemDark ? 'hover:bg-[#2a2a2d]' : 'hover:bg-[#f2f2f7]'
                          }`}
                        >
                          <SiteTinyFavicon
                            url={bm.url}
                            title={bm.title}
                            useExtensionFavicon={hasFavicon}
                            size={64}
                            className="h-6 w-6 rounded-[6px]"
                            textClassName="text-[11px]"
                          />
                          <span
                            className={`min-w-0 flex-1 truncate text-[13px] font-medium ${
                              systemDark ? 'text-white/92' : 'text-[#1c1c1e]'
                            }`}
                          >
                            {bm.title}
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            {bm.subFolderLabel && (
                              <span
                                className={`max-w-[120px] truncate rounded px-1.5 py-0.5 text-[10.5px] ${
                                  systemDark
                                    ? 'bg-white/[0.08] text-white/55'
                                    : 'bg-black/[0.055] text-[#6c6c70]'
                                }`}
                              >
                                {bm.subFolderLabel}
                              </span>
                            )}
                            <span
                              className={`max-w-[180px] truncate text-[11.5px] ${labelClass}`}
                            >
                              {formatDisplayDomain(bm.url)}
                            </span>
                            <ExternalLink
                              className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-65 ${labelClass}`}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
};
