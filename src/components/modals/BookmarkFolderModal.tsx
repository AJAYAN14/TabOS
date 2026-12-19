import React, { useEffect, useState } from 'react';
import { Bookmark, Folder } from 'lucide-react';
import type { BookmarkFolderWidgetData, WidgetAppearance } from '../../types';
import { useT } from '../../i18n';
import { Modal } from '../ui/Modal';
import {
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  requestOptionalPermissions,
  type BookmarkTreeNode,
} from '../../platform/browser';
import { MAC_BLUE, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

interface BookmarkFolderModalProps {
  open: boolean;
  data: BookmarkFolderWidgetData | null;
  onUpdate: (patch: Partial<BookmarkFolderWidgetData>) => void;
  onClose: () => void;
}

interface FlatFolderOption {
  id: string;
  title: string;
  pathLabel: string;
}

function collectFolders(nodes: BookmarkTreeNode[], prefix = ''): FlatFolderOption[] {
  const result: FlatFolderOption[] = [];
  for (const node of nodes) {
    if (Array.isArray(node.children)) {
      const label = node.title || 'Bookmarks';
      const nextPath = prefix ? `${prefix} / ${label}` : label;
      result.push({ id: node.id, title: label, pathLabel: nextPath });
      result.push(...collectFolders(node.children, nextPath));
    }
  }
  return result;
}

export const BookmarkFolderModal: React.FC<BookmarkFolderModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const [hasPerm, setHasPerm] = useState(false);
  const [folders, setFolders] = useState<FlatFolderOption[]>([]);
  const isExt = isExtensionEnv();

  useEffect(() => {
    if (!open || !isExt) return;
    let cancelled = false;
    (async () => {
      const ok = await hasOptionalPermissions(['bookmarks']);
      if (cancelled) return;
      setHasPerm(ok);
      if (ok) {
        const tree = await getBrowserBookmarkTree();
        if (!cancelled) setFolders(collectFolders(tree));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, isExt]);

  if (!open || !data) return null;

  const handleGrant = async () => {
    const ok = await requestOptionalPermissions(['bookmarks', 'favicon']);
    setHasPerm(ok);
    if (ok) {
      const tree = await getBrowserBookmarkTree();
      setFolders(collectFolders(tree));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-[480px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f]">
          <Bookmark className="h-3.5 w-3.5 text-[#ff3b30]" />
          <span>{t.bookmarksFolderConfig}</span>
        </div>
      }
    >
      <div
        className="space-y-4 bg-[#f5f5f7] p-5 text-[#1d1d1f]"
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        {!isExt ? (
          <div className="rounded-xl bg-white p-4 text-center text-xs text-[#6e6e73]">
            {t.extensionOnlyCardDesc}
          </div>
        ) : !hasPerm ? (
          <div className="rounded-xl bg-white p-5 text-center space-y-3">
            <p className="text-xs text-[#6e6e73]">{t.bookmarksAuthDesc}</p>
            <button
              type="button"
              onClick={() => void handleGrant()}
              className="rounded-full bg-[#007aff] px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.grantBookmarksPermission}
            </button>
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-black/8 bg-white divide-y divide-slate-100">
            {folders.map((f) => {
              const active = data.folderId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdate({ folderId: f.id, folderTitle: f.title })}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs transition cursor-pointer ${
                    active ? 'bg-[#007aff]/10 text-[#007aff] font-semibold' : 'hover:bg-slate-50'
                  }`}
                >
                  <Folder className="h-4 w-4 shrink-0" />
                  <span className="truncate">{f.pathLabel}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-black/8 bg-white p-1">
          {(
            [
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
            ] as Array<{ id: WidgetAppearance; label: string }>
          ).map((opt) => {
            const active = (data.appearance ?? 'auto') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ appearance: opt.id })}
                className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                  active ? 'text-white shadow-xs' : 'text-[#555b70] hover:bg-slate-50'
                }`}
                style={active ? { backgroundColor: MAC_BLUE } : undefined}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};
