import React, { useCallback, useEffect, useState } from 'react';
import { Bookmark, FolderOpen } from 'lucide-react';
import type { BookmarkFolderWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  openLink,
  requestOptionalPermissions,
  type BookmarkTreeNode,
} from '../../platform/browser';
import { ExtensionPermissionCard, SiteTinyFavicon } from './BrowserWidgetShared';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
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
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onOpenModal,
}) => {
  const t = useT();
  const openCase = useAppStore((s) => s.settings.openCase);
  const systemDark = useSystemDark();
  const [hasPerm, setHasPerm] = useState<boolean | null>(preview ? true : null);
  const [hasFavicon, setHasFavicon] = useState(false);
  const [links, setLinks] = useState<Array<{ id: string; title: string; url: string }>>(
    preview ? PREVIEW_LINKS : []
  );
  const [resolvedTitle, setResolvedTitle] = useState(data.folderTitle || '');

  const isExt = isExtensionEnv();
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadFolder = useCallback(async () => {
    if (preview || !isExt) return;
    const [canBm, canFav] = await Promise.all([
      hasOptionalPermissions(['bookmarks']),
      hasOptionalPermissions(['favicon']),
    ]);
    setHasPerm(canBm);
    setHasFavicon(canFav);
    if (!canBm) return;

    const tree = await getBrowserBookmarkTree();
    const targetFolder = findFolderNode(tree, data.folderId);
    if (targetFolder && targetFolder.children) {
      setResolvedTitle(data.folderTitle || targetFolder.title || t.browserBookmarks);
      const directLinks = targetFolder.children
        .filter((c): c is BookmarkTreeNode & { url: string } => typeof c.url === 'string')
        .map((c) => ({ id: c.id, title: c.title, url: c.url }));
      if (directLinks.length > 0) {
        setLinks(directLinks);
      } else {
        setLinks(
          flattenBookmarkTree(targetFolder.children)
            .slice(0, 12)
            .map((c) => ({ id: c.id, title: c.title, url: c.url }))
        );
      }
    } else {
      setLinks([]);
    }
  }, [data.folderId, data.folderTitle, isExt, preview, t.browserBookmarks]);

  useEffect(() => {
    void loadFolder();
  }, [loadFolder]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['bookmarks', 'favicon']);
    await loadFolder();
  };

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.7vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-[0.6vmin]">
        <div className="flex min-w-0 items-center gap-[0.65vmin]">
          <span className="flex h-[2.4vmin] w-[2.4vmin] shrink-0 items-center justify-center rounded-lg bg-[#ff3b30] text-white">
            <Bookmark className="h-[1.35vmin] w-[1.35vmin]" />
          </span>
          <span className="truncate text-[1.4vmin] font-semibold">
            {resolvedTitle || t.bookmarksFolderWidget}
          </span>
        </div>

        <FolderOpen className={`h-[1.4vmin] w-[1.4vmin] shrink-0 ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`} />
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
      ) : links.length === 0 ? (
        <div className={`flex flex-1 items-center justify-center text-center text-[1.15vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
          {t.bookmarksFolderEmpty}
        </div>
      ) : (
        <div className={`grid flex-1 gap-[0.55vmin] content-start overflow-hidden ${is2x2 ? 'grid-cols-2' : 'grid-cols-2'}`}>
          {links.slice(0, is2x2 ? 8 : 4).map((bm) => (
            <button
              key={bm.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!preview) openLink(bm.url, openCase);
              }}
              className={`flex items-center gap-[0.65vmin] rounded-xl px-[0.8vmin] py-[0.55vmin] text-left cursor-pointer transition ${
                isDark ? 'bg-white/8 hover:bg-white/14' : 'bg-black/4 hover:bg-black/8'
              }`}
            >
              <SiteTinyFavicon
                url={bm.url}
                title={bm.title}
                useExtensionFavicon={hasFavicon}
              />
              <span className="min-w-0 flex-1 truncate text-[1.18vmin] font-medium">
                {bm.title}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
