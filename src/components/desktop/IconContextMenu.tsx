import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderInput,
  FolderOutput,
  FolderPlus,
  LayoutGrid,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { ScreenItem } from '../../types';
import { openMultipleLinks } from '../../platform/browser';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { GlassSurface } from '../ui/GlassSurface';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

export interface IconContextMenuFolderTarget {
  id: string;
  label: string;
  location?: 'grid' | 'dock';
}

interface IconContextMenuProps {
  open: boolean;
  position: { x: number; y: number } | null;
  item: ScreenItem | null;
  editMode?: boolean;
  folderTargets?: IconContextMenuFolderTarget[];
  onClose: () => void;
  onEditBookmark: (item: ScreenItem) => void;
  onReplaceBookmark?: (item: ScreenItem) => void;
  onMoveToFolder?: (item: ScreenItem, folderId: string, location?: 'grid' | 'dock') => void;
  onCreateFolderWithBookmark?: (item: ScreenItem) => void;
  onMoveOutToDesktop?: (item: ScreenItem) => void;
  onToggleEditMode: () => void;
  onRemoveItem: (item: ScreenItem) => void;
}

const VIEWPORT_PADDING = 10;

export const IconContextMenu: React.FC<IconContextMenuProps> = ({
  open,
  position,
  item,
  editMode = false,
  folderTargets = [],
  onClose,
  onEditBookmark,
  onReplaceBookmark,
  onMoveToFolder,
  onCreateFolderWithBookmark,
  onMoveOutToDesktop,
  onToggleEditMode,
  onRemoveItem,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [folderListOpen, setFolderListOpen] = useState(false);

  const { menuRef, coords, transformOrigin, isClosing, requestClose } = useMacMenuMotion({
    open: open && Boolean(item),
    position,
    onClose,
    viewportPadding: VIEWPORT_PADDING,
    fallbackWidth: 204,
    fallbackHeight: 196,
    recalcKey: `${item?.id ?? ''}:${folderListOpen ? 1 : 0}`,
  });

  useEffect(() => {
    setFolderListOpen(false);
  }, [open, item?.id]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      requestClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const root = menuRef.current;
      if (!root) return;
      const buttons = Array.from(
        root.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)')
      );
      if (buttons.length === 0) return;
      const currentIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      let nextIdx = 0;
      if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = buttons.length - 1;
      } else if (e.key === 'ArrowDown') {
        nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % buttons.length;
      } else {
        nextIdx = currentIdx <= 0 ? buttons.length - 1 : currentIdx - 1;
      }
      buttons[nextIdx].focus({ preventScroll: true });
    };

    const handleWindowChange = () => requestClose();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('blur', handleWindowChange);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('blur', handleWindowChange);
    };
  }, [open, menuRef, requestClose]);

  if (!open || !position || !item) return null;

  const isBookmark = item.data.type === 'bookmark';
  const isFolder = item.data.type === 'folder';
  if (!isBookmark && !isFolder) return null;

  const runAction = (action: () => void) => {
    requestClose();
    action();
  };

  const menuSurfaceClass = systemDark ? 'text-white/92' : 'text-[#1c1c1e]';
  const itemHoverClass = systemDark
    ? 'hover:bg-white/[0.1] focus-visible:bg-white/[0.1]'
    : 'hover:bg-black/[0.05] focus-visible:bg-black/[0.05]';
  const itemActiveBgClass = systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.05]';
  const dividerClass = systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]';
  const submenuWidth = 176;
  const subOnLeft =
    typeof window !== 'undefined' &&
    coords.left + 204 + submenuWidth + 6 > window.innerWidth - VIEWPORT_PADDING;

  const surfaceBg = systemDark ? 'rgba(32, 32, 36, 0.68)' : 'rgba(255, 255, 255, 0.72)';
  const surfaceShadow = systemDark
    ? '0 18px 36px rgba(0, 0, 0, 0.48)'
    : '0 16px 32px rgba(15, 23, 42, 0.18)';
  const surfaceBorder = systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)';
  const surfaceInnerHighlight = systemDark
    ? 'inset 0 1px 0 rgba(255, 255, 255, 0.16)'
    : 'inset 0 1px 0 rgba(255, 255, 255, 0.75)';

  const menuNode = (
    <GlassSurface
      ref={menuRef}
      role="menu"
      data-icon-context-menu="true"
      theme={systemDark ? 'dark' : 'light'}
      radius={14}
      squircle
      blurPx={24}
      saturate={190}
      surfaceBackground={surfaceBg}
      shadow={surfaceShadow}
      borderColor={surfaceBorder}
      innerHighlight={surfaceInnerHighlight}
      contentClassName={`p-1.5 ${menuSurfaceClass}`}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[11050] min-w-[196px] select-none will-change-transform ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      {isBookmark && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(() => onEditBookmark(item))}
            className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
          >
            <Pencil className="h-3.5 w-3.5 shrink-0 opacity-80" />
            <span className="truncate">{t.iconEditBookmark}</span>
          </button>

          {onReplaceBookmark && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAction(() => onReplaceBookmark(item))}
              className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="truncate">{t.iconReplaceBookmark}</span>
            </button>
          )}

          {(onMoveToFolder || onCreateFolderWithBookmark) && (
            <div
              className="relative"
              onMouseEnter={() => setFolderListOpen(true)}
              onMouseLeave={() => setFolderListOpen(false)}
            >
              <button
                type="button"
                role="menuitem"
                aria-expanded={folderListOpen}
                onClick={() => setFolderListOpen((prev) => !prev)}
                className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${
                  folderListOpen ? itemActiveBgClass : itemHoverClass
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <FolderInput className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="truncate">{t.iconMoveToFolder}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-55" />
              </button>

              {folderListOpen && (
                <div
                  className={`absolute top-0 z-20 ${subOnLeft ? 'right-full pr-1' : 'left-full pl-1'}`}
                  style={{ width: submenuWidth }}
                >
                  <GlassSurface
                    role="menu"
                    theme={systemDark ? 'dark' : 'light'}
                    radius={14}
                    squircle
                    blurPx={24}
                    saturate={190}
                    surfaceBackground={surfaceBg}
                    shadow={surfaceShadow}
                    borderColor={surfaceBorder}
                    innerHighlight={surfaceInnerHighlight}
                    contentClassName={`p-1.5 max-h-[240px] overflow-y-auto ${menuSurfaceClass}`}
                  >
                    {onMoveToFolder &&
                      folderTargets.map((folder) => (
                        <button
                          key={`${folder.location ?? 'grid'}:${folder.id}`}
                          type="button"
                          role="menuitem"
                          onClick={() =>
                            runAction(() => onMoveToFolder(item, folder.id, folder.location))
                          }
                          className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" />
                            <span className="truncate">{folder.label}</span>
                          </span>
                          {folder.location === 'dock' && (
                            <span
                              className={`shrink-0 text-[10.5px] font-normal ${
                                systemDark ? 'text-white/40' : 'text-black/38'
                              }`}
                            >
                              Dock
                            </span>
                          )}
                        </button>
                      ))}
                    {onMoveToFolder && onCreateFolderWithBookmark && folderTargets.length > 0 && (
                      <hr aria-hidden="true" className={`my-1 h-px border-0 ${dividerClass}`} />
                    )}
                    {onCreateFolderWithBookmark && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAction(() => onCreateFolderWithBookmark(item))}
                        className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
                      >
                        <FolderPlus className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <span className="truncate">{t.iconCreateNewFolder}</span>
                      </button>
                    )}
                  </GlassSurface>
                </div>
              )}
            </div>
          )}

          {onMoveOutToDesktop && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAction(() => onMoveOutToDesktop(item))}
              className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
            >
              <FolderOutput className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="truncate">{t.stackReleaseCard}</span>
            </button>
          )}

          <hr aria-hidden="true" className={`my-1 h-px border-0 ${dividerClass}`} />
        </>
      )}

      {isFolder && item.data.type === 'folder' && item.data.items.length > 0 && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAction(() => {
                if (item.data.type === 'folder') {
                  openMultipleLinks(item.data.items.map((child) => child.data.url));
                }
              })
            }
            className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="truncate">{t.folderOpenAll}</span>
            </span>
            <span
              className={`shrink-0 text-[11px] tabular-nums ${
                systemDark ? 'text-white/45' : 'text-black/40'
              }`}
            >
              {item.data.items.length}
            </span>
          </button>
          <hr aria-hidden="true" className={`my-1 h-px border-0 ${dividerClass}`} />
        </>
      )}

      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onToggleEditMode)}
        className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${itemHoverClass}`}
      >
        {editMode ? (
          <Check className="h-3.5 w-3.5 shrink-0 opacity-80" />
        ) : (
          <LayoutGrid className="h-3.5 w-3.5 shrink-0 opacity-80" />
        )}
        <span className="truncate">{editMode ? t.exitEditMode : t.enterEditMode}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(() => onRemoveItem(item))}
        className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors focus:outline-none cursor-pointer ${
          systemDark
            ? 'text-[#ff453a] hover:bg-[#ff453a]/16 focus-visible:bg-[#ff453a]/16'
            : 'text-[#ff3b30] hover:bg-[#ff3b30]/10 focus-visible:bg-[#ff3b30]/10'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{isFolder ? t.iconRemoveFolder : t.iconRemove}</span>
      </button>
    </GlassSurface>
  );

  return createPortal(menuNode, document.body);
};
