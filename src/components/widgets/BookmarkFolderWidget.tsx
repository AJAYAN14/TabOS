import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, FolderOpen } from 'lucide-react';
import { ALL_BOOKMARKS_FOLDER_ID, type BookmarkFolderWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { buildUrlUsageKey } from '../../utils/spotlightRecommendations';
import {
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  requestOptionalPermissions,
  type BookmarkTreeNode,
} from '../../platform/browser';
import { readWidgetSnapshot, writeWidgetSnapshot } from '../../platform/storage';
import { ExtensionPermissionCard, SiteTinyFavicon } from './BrowserWidgetShared';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface BookmarkFolderWidgetProps {
  data: BookmarkFolderWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
}

const PREVIEW_LINKS = [
  { id: '1', title: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
  { id: '2', title: 'GitHub', url: 'https://github.com' },
  { id: '3', title: 'TypeScript', url: 'https://www.typescriptlang.org' },
  { id: '4', title: 'Vite', url: 'https://vite.dev' },
];

interface BookmarkFolderSnapshot {
  hasPerm: boolean;
  hasFavicon: boolean;
  resolvedTitle: string;
  links: Array<{ id: string; title: string; url: string }>;
}

function getBookmarkSnapshotKey(
  folderId: string | undefined,
  includeSubfolders: boolean,
  sortBy: string
): string {
  return `bookmarks_folder_${folderId || 'default'}_${includeSubfolders ? 'sub' : 'direct'}_${sortBy}`;
}

function isBookmarkFolderSnapshot(value: unknown): value is BookmarkFolderSnapshot {
  if (!value || typeof value !== 'object') return false;
  const parsed = value as Partial<BookmarkFolderSnapshot>;
  return (
    typeof parsed.hasPerm === 'boolean' &&
    typeof parsed.resolvedTitle === 'string' &&
    Array.isArray(parsed.links)
  );
}

function findFolderNode(nodes: BookmarkTreeNode[], folderId?: string): BookmarkTreeNode | null {
  if (!folderId) {
    return nodes.find((n) => Array.isArray(n.children)) ?? null;
  }
  for (const node of nodes) {
    if (node.id === folderId && Array.isArray(node.children)) {
      return node;
    }
    if (node.children) {
      const deep = findFolderNode(node.children, folderId);
      if (deep) return deep;
    }
  }
  return null;
}

export const BookmarkFolderWidget: React.FC<BookmarkFolderWidgetProps> = ({
  data,
  preview = false,
  onOpenModal,
}) => {
  const t = useT();
  const openCase = useAppStore((s) => s.settings.openCase);
  const surface = useWidgetSurface();
  const isExt = isExtensionEnv();
  const isDark = surface.isDark;
  const includeSubfolders = data.includeSubfolders !== false;
  const sortBy = data.sortBy ?? 'default';
  const snapshotKey = getBookmarkSnapshotKey(data.folderId, includeSubfolders, sortBy);

  const initialSnap = useMemo(
    () =>
      preview || !isExt
        ? null
        : readWidgetSnapshot<BookmarkFolderSnapshot>(snapshotKey, isBookmarkFolderSnapshot),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [hasPerm, setHasPerm] = useState<boolean | null>(
    preview ? true : (initialSnap?.hasPerm ?? null)
  );
  const [loaded, setLoaded] = useState<boolean>(preview || initialSnap !== null);
  const [hasFavicon, setHasFavicon] = useState<boolean>(initialSnap?.hasFavicon ?? false);
  const [links, setLinks] = useState<Array<{ id: string; title: string; url: string }>>(
    preview ? PREVIEW_LINKS : (initialSnap?.links ?? [])
  );
  const [resolvedTitle, setResolvedTitle] = useState(
    (data.folderTitle || '').trim() || initialSnap?.resolvedTitle || ''
  );

  const loadFolder = useCallback(async () => {
    if (preview || !isExt) return;
    const cached = readWidgetSnapshot<BookmarkFolderSnapshot>(
      snapshotKey,
      isBookmarkFolderSnapshot
    );
    if (cached) {
      setHasPerm(cached.hasPerm);
      setHasFavicon(cached.hasFavicon);
      setLinks(cached.links);
      if (!(data.folderTitle || '').trim() && cached.resolvedTitle) {
        setResolvedTitle(cached.resolvedTitle);
      }
      setLoaded(true);
    }

    const [canBm, canFav] = await Promise.all([
      hasOptionalPermissions(['bookmarks']),
      hasOptionalPermissions(['favicon']),
    ]);
    if (!canBm) {
      setHasPerm(false);
      setHasFavicon(canFav);
      setLinks([]);
      setLoaded(true);
      writeWidgetSnapshot<BookmarkFolderSnapshot>(snapshotKey, {
        hasPerm: false,
        hasFavicon: canFav,
        resolvedTitle: (data.folderTitle || '').trim(),
        links: [],
      });
      return;
    }

    const tree = await getBrowserBookmarkTree();
    const customTitle = (data.folderTitle || '').trim();
    let nextTitle = customTitle || t.bookmarksFolderWidget;
    let collected: Array<{ id: string; title: string; url: string; dateAdded?: number }> = [];

    if (data.folderId === ALL_BOOKMARKS_FOLDER_ID) {
      nextTitle = customTitle || t.bookmarksFolderAll;
      collected = flattenBookmarkTree(tree).map((c) => ({
        id: c.id,
        title: c.title,
        url: c.url,
        dateAdded: c.dateAdded,
      }));
    } else {
      const targetFolder = findFolderNode(tree, data.folderId);
      if (targetFolder && targetFolder.children) {
        nextTitle = customTitle || targetFolder.title || t.browserBookmarks;
        if (includeSubfolders) {
          collected = flattenBookmarkTree(targetFolder.children).map((c) => ({
            id: c.id,
            title: c.title,
            url: c.url,
            dateAdded: c.dateAdded,
          }));
        } else {
          collected = targetFolder.children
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
      collected = [...collected].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
    }

    const nextLinks = collected.map(({ id, title, url }) => ({ id, title, url }));
    setResolvedTitle(nextTitle);
    setHasPerm(true);
    setHasFavicon(canFav);
    setLinks(nextLinks);
    setLoaded(true);
    writeWidgetSnapshot<BookmarkFolderSnapshot>(snapshotKey, {
      hasPerm: true,
      hasFavicon: canFav,
      resolvedTitle: nextTitle,
      links: nextLinks.slice(0, 80),
    });
  }, [
    data.folderId,
    data.folderTitle,
    includeSubfolders,
    isExt,
    preview,
    snapshotKey,
    sortBy,
    t.bookmarksFolderAll,
    t.bookmarksFolderWidget,
    t.browserBookmarks,
  ]);

  useEffect(() => {
    void loadFolder();
  }, [loadFolder]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['bookmarks', 'favicon']);
    await loadFolder();
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1c1c1e]'
      }`}
    >
      <div className="flex h-full w-full flex-col justify-between p-[clamp(10px,7cqmin,18px)]">
      <div className="flex shrink-0 items-center justify-between gap-2 pb-[clamp(4px,2.8cqmin,8px)]">
        <div className="flex min-w-0 items-center gap-[clamp(4px,3cqmin,8px)]">
          <span className="flex h-[clamp(18px,11cqmin,26px)] w-[clamp(18px,11cqmin,26px)] shrink-0 items-center justify-center rounded-lg bg-[#ff3b30] text-white">
            <Bookmark className="h-[clamp(10px,6cqmin,14px)] w-[clamp(10px,6cqmin,14px)]" />
          </span>
          <span className="truncate text-[clamp(11px,6.5cqmin,14px)] font-semibold">
            {resolvedTitle || t.bookmarksFolderWidget}
          </span>
        </div>

        <FolderOpen className={`h-[clamp(11px,6.5cqmin,15px)] w-[clamp(11px,6.5cqmin,15px)] shrink-0 ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`} />
      </div>

      {!preview && !isExt ? (
        <ExtensionPermissionCard
          title={t.extensionRequiredTitle}
          desc={t.extensionOnlyCardDesc}
          isDark={isDark}
        />
      ) : hasPerm === false ? (
        <ExtensionPermissionCard
          title={t.bookmarksAuthTitle}
          desc={t.bookmarksAuthDesc}
          actionLabel={t.grantBookmarksPermission}
          isDark={isDark}
          onAction={() => void handleGrant()}
        />
      ) : !loaded ? (
        <div className="flex-1" />
      ) : links.length === 0 ? (
        <div className={`flex flex-1 items-center justify-center text-center text-[clamp(10px,5.5cqmin,12.5px)] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
          {t.bookmarksFolderEmpty}
        </div>
      ) : (
        <div
          onWheel={(e) => {
            if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
              e.stopPropagation();
            }
          }}
          className="-mx-[4px] -my-[4px] grid min-h-0 flex-1 grid-cols-2 gap-[clamp(4px,2.5cqmin,8px)] px-[4px] py-[4px] content-start overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {links.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!preview) {
                  useAppStore.getState().recordUsage(buildUrlUsageKey(bm.url));
                  openLink(bm.url, openCase);
                }
              }}
              className={`relative flex items-center gap-[clamp(4px,2.8cqmin,8px)] rounded-xl px-[clamp(6px,3.6cqmin,10px)] py-[clamp(4px,2.4cqmin,7px)] text-left cursor-pointer origin-center transition-[transform,background-color] duration-200 ease-out hover:z-10 hover:scale-[1.03] active:scale-[0.985] motion-reduce:hover:scale-100 motion-reduce:active:scale-100 ${
                isDark ? 'bg-white/8 hover:bg-white/14' : 'bg-black/4 hover:bg-black/8'
              }`}
            >
              <SiteTinyFavicon
                url={bm.url}
                title={bm.title}
                useExtensionFavicon={hasFavicon}
              />
              <span className="min-w-0 flex-1 truncate text-[clamp(10px,5.4cqmin,12.5px)] font-medium">
                {bm.title}
              </span>
            </button>
          ))}
        </div>
      )}
      </div>
    </div>
  );
};
