import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Folder,
  Layers,
  Search,
  X,
} from 'lucide-react';
import { ALL_BOOKMARKS_FOLDER_ID, type BookmarkFolderWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { buildUrlUsageKey } from '../../utils/spotlightRecommendations';
import { useSystemDark } from '../../hooks/useSystemDark';
import { Modal } from '../ui/Modal';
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
  const [hasPerm, setHasPerm] = useState(false);
  const [hasFavicon, setHasFavicon] = useState(false);
  const [rawTree, setRawTree] = useState<BookmarkTreeNode[]>([]);
  const [folderQuery, setFolderQuery] = useState('');
  const [linkQuery, setLinkQuery] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [fullscreen, setFullscreen] = useState(false);
  const isExt = isExtensionEnv();

  useEffect(() => {
    if (!open) {
      setFolderQuery('');
      setLinkQuery('');
      setFullscreen(false);
      return;
    }
    if (!isExt) return;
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

  const normalizedFolderQuery = folderQuery.trim().toLowerCase();

  const visibleFolders = useMemo(() => {
    if (normalizedFolderQuery) {
      return flatFolders.filter(
        (f) =>
          f.title.toLowerCase().includes(normalizedFolderQuery) ||
          f.fullPath.toLowerCase().includes(normalizedFolderQuery)
      );
    }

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
  }, [collapsedIds, flatFolders, folderTree, normalizedFolderQuery]);

  const showAllOption =
    !normalizedFolderQuery || t.bookmarksFolderAll.toLowerCase().includes(normalizedFolderQuery);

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

  const labelClass = systemDark ? 'text-white/55' : 'text-[#6e6e73]';
  const cardClass = systemDark
    ? 'border-white/[0.08] bg-white/[0.05]'
    : 'border-black/[0.07] bg-white';
  const borderClass = systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const dividerClass = systemDark ? 'divide-white/[0.07]' : 'divide-black/[0.06]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen
      onFullscreenChange={setFullscreen}
      showDoneFooter
      maxWidthClass="max-w-[780px]"
      bodyClassName="p-0 overflow-hidden flex flex-col"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <Bookmark className="h-3.5 w-3.5 text-[#ff3b30]" />
          <span>{t.bookmarksFolderConfig}</span>
        </div>
      }
    >
      {!isExt ? (
        <div className="p-5">
          <div
            className={`rounded-[12px] border p-5 text-center text-[12.5px] ${cardClass} ${labelClass}`}
          >
            {t.extensionOnlyCardDesc}
          </div>
        </div>
      ) : !hasPerm ? (
        <div className="p-5">
          <div className={`rounded-[12px] border p-6 text-center space-y-3 ${cardClass}`}>
            <p className={`text-[12.5px] ${labelClass}`}>{t.bookmarksAuthDesc}</p>
            <button
              type="button"
              onClick={() => void handleGrant()}
              className={`rounded-[9px] px-4 py-2 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
            >
              {t.grantBookmarksPermission}
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`flex min-h-0 flex-1 flex-col sm:flex-row ${
            fullscreen ? 'h-full' : 'h-[520px] max-h-[70vh]'
          }`}
        >
          <aside
            className={`flex w-full shrink-0 flex-col border-b sm:w-[252px] sm:border-r sm:border-b-0 ${borderClass} ${
              systemDark ? 'bg-white/[0.025]' : 'bg-black/[0.018]'
            }`}
          >
            <div className="p-3 pb-2">
              <div
                className={`flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1.5 transition ${
                  systemDark
                    ? 'border-white/[0.09] bg-white/[0.06] focus-within:border-[#0a84ff]/60'
                    : 'border-black/[0.08] bg-white focus-within:border-[#007aff]/50'
                }`}
              >
                <Search className={`h-3.5 w-3.5 shrink-0 ${labelClass}`} />
                <input
                  type="text"
                  value={folderQuery}
                  onChange={(e) => setFolderQuery(e.target.value)}
                  placeholder={t.bookmarksFolderSearchPlaceholder}
                  className={`min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[#8e8e93] ${
                    systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
                  }`}
                />
                {folderQuery && (
                  <button
                    type="button"
                    onClick={() => setFolderQuery('')}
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
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 space-y-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {showAllOption && (
                <button
                  type="button"
                  onClick={() => handleSelectFolder(ALL_BOOKMARKS_FOLDER_ID)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left text-[12.5px] transition cursor-pointer ${
                    isAllSelected
                      ? systemDark
                        ? 'bg-[#0a84ff]/22 text-[#64b5ff] font-semibold'
                        : 'bg-[#007aff]/12 text-[#007aff] font-semibold'
                      : systemDark
                      ? 'text-white/88 hover:bg-white/[0.06]'
                      : 'text-[#1d1d1f] hover:bg-black/[0.045]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="w-3.5 shrink-0" />
                    <Layers className="h-3.5 w-3.5 shrink-0 opacity-85" />
                    <span className="truncate">{t.bookmarksFolderAll}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`tabular-nums text-[11px] font-normal ${
                        isAllSelected
                          ? systemDark
                            ? 'text-[#64b5ff]/85'
                            : 'text-[#007aff]/80'
                          : labelClass
                      }`}
                    >
                      {totalBookmarksCount}
                    </span>
                    <span className="flex w-3.5 items-center justify-center">
                      {isAllSelected && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </span>
                  </span>
                </button>
              )}

              {visibleFolders.map((f) => {
                const active = effectiveFolderId === f.id;
                const count = includeSubfolders ? f.totalCount : f.directCount;
                const hasChildren = f.children.length > 0;
                const isCollapsed = !!collapsedIds[f.id];
                const indentPx = normalizedFolderQuery ? 0 : Math.min(f.depth, 4) * 14;

                return (
                  <div
                    key={f.id}
                    onClick={() => handleSelectFolder(f.id)}
                    style={{ paddingLeft: `${8 + indentPx}px` }}
                    className={`flex w-full items-center justify-between gap-1.5 rounded-[8px] pr-2 py-1.5 text-left text-[12.5px] transition cursor-pointer ${
                      active
                        ? systemDark
                          ? 'bg-[#0a84ff]/22 text-[#64b5ff] font-semibold'
                          : 'bg-[#007aff]/12 text-[#007aff] font-semibold'
                        : systemDark
                        ? 'text-white/86 hover:bg-white/[0.06]'
                        : 'text-[#1d1d1f] hover:bg-black/[0.045]'
                    } ${count === 0 && !active ? 'opacity-55' : ''}`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {hasChildren && !normalizedFolderQuery ? (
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
                      <Folder className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      <span className="min-w-0 flex-1 truncate">{f.title}</span>
                    </span>

                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`tabular-nums text-[11px] font-normal ${
                          active
                            ? systemDark
                              ? 'text-[#64b5ff]/85'
                              : 'text-[#007aff]/80'
                            : labelClass
                        }`}
                      >
                        {count}
                      </span>
                      <span className="flex w-3.5 items-center justify-center">
                        {active && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                      </span>
                    </span>
                  </div>
                );
              })}

              {!showAllOption && visibleFolders.length === 0 && (
                <div className={`py-6 text-center text-[12px] ${labelClass}`}>
                  {t.bookmarksFolderNoMatch}
                </div>
              )}
            </div>

            <div className={`shrink-0 border-t p-2.5 ${borderClass}`}>
              <div className={`rounded-[10px] border divide-y ${cardClass} ${dividerClass}`}>
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <span
                    className={`shrink-0 text-[11.5px] ${
                      systemDark ? 'text-white/75' : 'text-[#515154]'
                    }`}
                  >
                    {t.bookmarksFolderCustomTitle}
                  </span>
                  <input
                    type="text"
                    value={data.folderTitle ?? ''}
                    onChange={(e) => onUpdate({ folderTitle: e.target.value })}
                    placeholder={currentFolderTitle || t.bookmarksFolderCustomTitlePlaceholder}
                    className={`min-w-0 flex-1 bg-transparent text-right text-[11.5px] outline-none placeholder:text-[#8e8e93] ${
                      systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
                    }`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <span
                    className={`text-[11.5px] ${
                      isAllSelected
                        ? labelClass
                        : systemDark
                        ? 'text-white/75'
                        : 'text-[#515154]'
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
                    className={`relative inline-flex h-[18px] w-[31px] shrink-0 items-center rounded-full transition-colors ${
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
                      className={`inline-block h-[14px] w-[14px] transform rounded-full bg-white shadow-xs transition-transform ${
                        isAllSelected || includeSubfolders
                          ? 'translate-x-[15px]'
                          : 'translate-x-[2px]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <span
                    className={`shrink-0 text-[11.5px] ${
                      systemDark ? 'text-white/75' : 'text-[#515154]'
                    }`}
                  >
                    {t.bookmarksFolderSortLabel}
                  </span>
                  <div
                    className={`inline-flex rounded-[7px] p-0.5 text-[11px] ${
                      systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                    }`}
                  >
                    {(
                      [
                        { key: 'default', label: t.bookmarksFolderSortDefault },
                        { key: 'recent', label: t.bookmarksFolderSortRecent },
                      ] as const
                    ).map((opt) => {
                      const selected = sortBy === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => onUpdate({ sortBy: opt.key })}
                          className={`rounded-[5px] px-2 py-0.5 transition cursor-pointer ${
                            selected
                              ? systemDark
                                ? 'bg-white/18 text-white font-medium shadow-xs'
                                : 'bg-white text-[#1d1d1f] font-medium shadow-xs'
                              : labelClass
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </aside>

          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div
              className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5 ${borderClass}`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <h3
                  className={`truncate text-[13px] font-semibold ${
                    systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
                  }`}
                >
                  {(data.folderTitle || '').trim() || currentFolderTitle}
                </h3>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                    systemDark
                      ? 'bg-white/[0.08] text-white/65'
                      : 'bg-black/[0.055] text-[#6e6e73]'
                  }`}
                >
                  {filteredBookmarks.length} {t.bookmarksFolderItemsCount}
                </span>
              </div>

              <div
                className={`flex w-[190px] sm:w-[220px] shrink-0 items-center gap-1.5 rounded-[9px] border px-2.5 py-1 transition ${
                  systemDark
                    ? 'border-white/[0.09] bg-white/[0.06] focus-within:border-[#0a84ff]/60'
                    : 'border-black/[0.08] bg-white focus-within:border-[#007aff]/50'
                }`}
              >
                <Search className={`h-3.5 w-3.5 shrink-0 ${labelClass}`} />
                <input
                  type="text"
                  value={linkQuery}
                  onChange={(e) => setLinkQuery(e.target.value)}
                  placeholder={t.bookmarksFolderSearchLinksPlaceholder}
                  className={`min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[#8e8e93] ${
                    systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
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
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {filteredBookmarks.length === 0 ? (
                <div className={`flex h-full items-center justify-center text-[12.5px] ${labelClass}`}>
                  {normalizedLinkQuery ? t.bookmarksFolderNoLinksMatch : t.emptyBookmarks}
                </div>
              ) : (
                <div
                  className={`grid gap-1.5 ${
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
                      className={`group flex min-w-0 items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition cursor-pointer ${
                        systemDark
                          ? 'border-white/[0.06] bg-white/[0.04] hover:border-white/[0.12] hover:bg-white/[0.09]'
                          : 'border-black/[0.055] bg-white/90 hover:border-black/[0.1] hover:bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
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
                            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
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
                              className={`max-w-[110px] shrink-0 truncate rounded px-1 py-px text-[10px] ${
                                systemDark
                                  ? 'bg-white/[0.08] text-white/55'
                                  : 'bg-black/[0.05] text-[#6e6e73]'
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
              )}
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
};
