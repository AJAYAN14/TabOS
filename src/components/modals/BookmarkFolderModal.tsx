import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Folder } from 'lucide-react';
import type { BookmarkFolderWidgetData, WidgetAppearance } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MacSegmentedControl, Modal } from '../ui/Modal';
import {
  getBrowserBookmarkTree,
  hasOptionalPermissions,
  isExtensionEnv,
  requestOptionalPermissions,
  type BookmarkTreeNode,
} from '../../platform/browser';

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
  const systemDark = useSystemDark();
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

  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';
  const cardClass = systemDark
    ? 'border-white/[0.08] bg-white/[0.06]'
    : 'border-black/[0.07] bg-white';

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[460px]"
      bodyClassName="p-5"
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
      <div className="space-y-4">
        {!isExt ? (
          <div
            className={`rounded-[12px] border p-4 text-center text-[12.5px] ${cardClass} ${labelClass}`}
          >
            {t.extensionOnlyCardDesc}
          </div>
        ) : !hasPerm ? (
          <div className={`rounded-[12px] border p-5 text-center space-y-3 ${cardClass}`}>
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
        ) : (
          <div
            className={`max-h-56 overflow-y-auto rounded-[12px] border divide-y ${
              systemDark
                ? 'border-white/[0.08] bg-white/[0.05] divide-white/[0.06]'
                : 'border-black/[0.07] bg-white divide-black/[0.05]'
            }`}
          >
            {folders.map((f) => {
              const active = data.folderId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdate({ folderId: f.id, folderTitle: f.title })}
                  className={`flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left text-[12.5px] transition cursor-pointer ${
                    active
                      ? systemDark
                        ? 'bg-[#0a84ff]/20 text-[#64b5ff] font-semibold'
                        : 'bg-[#007aff]/10 text-[#007aff] font-semibold'
                      : systemDark
                      ? 'text-white/86 hover:bg-white/[0.06]'
                      : 'text-[#1d1d1f] hover:bg-black/[0.03]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Folder className="h-4 w-4 shrink-0 opacity-80" />
                    <span className="truncate">{f.pathLabel}</span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />}
                </button>
              );
            })}
          </div>
        )}

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.calendarAppearance}
          </label>
          <MacSegmentedControl<WidgetAppearance>
            dark={systemDark}
            value={data.appearance ?? 'auto'}
            onChange={(appearance) => onUpdate({ appearance })}
            options={[
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
              { id: 'glass', label: t.todoAppearanceGlass },
            ]}
          />
        </div>
      </div>
    </Modal>
  );
};
