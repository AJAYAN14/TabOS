import React from 'react';
import { FolderPlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useT } from '../../../i18n';
import type { IconStyle } from '../../../types';
import {
  AppLibraryPodMiniGrid,
  AppLibrarySiteTile,
  type LibraryDisplayEntry,
} from './ManualAndPresetPane';
import { CATEGORY_PANEL_RADIUS_PX } from './appLibraryShared';

export interface LibraryPodView {
  id: string;
  title: string;
  isCustomGroup: boolean;
  entries: LibraryDisplayEntry[];
}

export interface CategoryExpandedPanelProps {
  activePod: LibraryPodView;
  isDark: boolean;
  iconStyle: IconStyle;
  desktopIconSize: number;
  isCategoryClosing: boolean;
  hasContextMenu: boolean;
  pushingKey: string | null;
  categoryPanelBg: string;
  categoryPanelShadow: string;
  categoryPanelBorder: string;
  categoryBackdropRef: React.RefObject<HTMLDivElement | null>;
  categoryBackdropBlurRef: React.RefObject<HTMLDivElement | null>;
  categoryGlassShellRef: React.RefObject<HTMLDivElement | null>;
  categoryMiniPreviewRef: React.RefObject<HTMLDivElement | null>;
  categoryPanelRef: React.RefObject<HTMLDivElement | null>;
  categoryClipRef: React.RefObject<HTMLDivElement | null>;
  categoryContentRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onOpenRenameGroup: (groupId: string, title: string) => void;
  onOpenNewInCategory: (categoryId: string) => void;
  onAddPodFolderToDesktop: (podId: string) => void;
  onDeleteCustomGroup: (groupId: string) => void;
  onLaunchEntry: (entry: LibraryDisplayEntry) => void;
  onContextMenuEntry: (
    entry: LibraryDisplayEntry,
    position: { x: number; y: number }
  ) => void;
}

export const CategoryExpandedPanel: React.FC<CategoryExpandedPanelProps> = ({
  activePod,
  isDark,
  iconStyle,
  desktopIconSize,
  isCategoryClosing,
  hasContextMenu,
  pushingKey,
  categoryPanelBg,
  categoryPanelShadow,
  categoryPanelBorder,
  categoryBackdropRef,
  categoryBackdropBlurRef,
  categoryGlassShellRef,
  categoryMiniPreviewRef,
  categoryPanelRef,
  categoryClipRef,
  categoryContentRef,
  onClose,
  onOpenRenameGroup,
  onOpenNewInCategory,
  onAddPodFolderToDesktop,
  onDeleteCustomGroup,
  onLaunchEntry,
  onContextMenuEntry,
}) => {
  const t = useT();

  return (
    <div
      ref={categoryBackdropRef}
      onMouseDown={(e) => {
        if (
          e.button === 0 &&
          e.target === e.currentTarget &&
          !hasContextMenu
        ) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[10030] flex items-center justify-center p-4 sm:p-8 ${
        isCategoryClosing ? 'pointer-events-none' : ''
      }`}
    >
      {/* 外层叠加背景毛玻璃：保持恒定模糊半径，仅过渡透明度避免逐帧重建高斯模糊核 */}
      <div
        ref={categoryBackdropBlurRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          backgroundColor: isDark
            ? 'rgba(0, 0, 0, 0.28)'
            : 'rgba(255, 255, 255, 0.16)',
        }}
        className="pointer-events-none fixed inset-0 z-0"
      />

      <div
        ref={categoryGlassShellRef}
        aria-hidden="true"
        data-theme={isDark ? 'dark' : 'light'}
        style={{
          left: 0,
          top: 0,
          background: categoryPanelBg,
          backdropFilter: 'blur(24px) saturate(180%)',
          WebkitBackdropFilter: 'blur(24px) saturate(180%)',
          borderRadius: CATEGORY_PANEL_RADIUS_PX,
          boxShadow: `${categoryPanelShadow}, inset 0 0 0 1px ${categoryPanelBorder}`,
        }}
        className="mac-modal-glass pointer-events-none fixed z-0 will-change-[transform,width,height,border-radius]"
      />

      {/* 独立 1:1 屏幕坐标系的 2×2 预览图标层：与原卡片保持完全一致的 border + 内层 p-[13.5%] */}
      <div
        ref={categoryMiniPreviewRef}
        aria-hidden="true"
        style={{
          left: 0,
          top: 0,
          opacity: 0,
          visibility: 'hidden',
          border: '1px solid transparent',
        }}
        className="pointer-events-none fixed z-20 origin-center will-change-[transform,opacity]"
      >
        <div className="h-full w-full p-[13.5%]">
          <AppLibraryPodMiniGrid
            entries={activePod.entries}
            iconStyle={iconStyle}
            isDark={isDark}
          />
        </div>
      </div>

      <div
        ref={categoryPanelRef}
        className="relative z-10 w-[min(1020px,94vw)] max-h-[80vh] will-change-transform"
      >
        <div
          ref={categoryClipRef}
          style={{
            clipPath: `inset(0px 0px round ${CATEGORY_PANEL_RADIUS_PX}px)`,
          }}
          className="relative w-full max-h-[80vh] overflow-hidden"
        >
          <div
            ref={categoryContentRef}
            className="flex max-h-[80vh] w-full flex-col origin-center will-change-[transform,opacity]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 px-8 pt-6 pb-4">
              <div className="flex min-w-0 items-center gap-2">
                <h2
                  className={`truncate text-[22px] font-semibold tracking-[-0.02em] ${
                    isDark ? 'text-white' : 'text-[#1c1c1e]'
                  }`}
                >
                  {activePod.title}
                </h2>
                <span
                  className={`text-[12.5px] font-medium ${
                    isDark ? 'text-white/45' : 'text-[#8e8e93]'
                  }`}
                >
                  {activePod.entries.length}
                </span>
                {activePod.isCustomGroup && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRenameGroup(activePod.id, activePod.title)
                    }
                    aria-label={t.appLibraryMenuRenameGroup}
                    className={`ml-0.5 flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark
                        ? 'text-white/55 hover:bg-white/[0.1] hover:text-white'
                        : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenNewInCategory(activePod.id)}
                  className={`inline-flex h-[32px] items-center gap-1 rounded-full px-3 text-[12px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white/90'
                      : 'bg-black/[0.06] hover:bg-black/[0.1] text-[#1c1c1e]'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.appLibraryNewBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onAddPodFolderToDesktop(activePod.id)}
                  className={`inline-flex h-[32px] items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium text-white transition cursor-pointer ${
                    isDark
                      ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                      : 'bg-[#007aff] hover:bg-[#007aff]'
                  } ${
                    pushingKey === `cat-folder-${activePod.id}`
                      ? 'push-animation'
                      : ''
                  }`}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {t.appLibraryAddCategoryFolder}
                  </span>
                </button>

                {activePod.isCustomGroup && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomGroup(activePod.id)}
                    aria-label={t.appLibraryMenuDeleteGroup}
                    className={`flex h-[32px] w-[32px] items-center justify-center rounded-full transition cursor-pointer ${
                      isDark
                        ? 'bg-[#ff453a]/16 text-[#ff453a] hover:bg-[#ff453a] hover:text-white'
                        : 'bg-[#ff3b30]/10 text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.close}
                  className={`flex h-[32px] w-[32px] items-center justify-center rounded-full transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.1] hover:bg-white/[0.18] text-white/80'
                      : 'bg-black/[0.06] hover:bg-black/[0.12] text-[#3a3a3c]'
                  }`}
                >
                  <X className="h-4 w-4 stroke-[2.2]" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 pt-3 pb-8">
              <div className="grid grid-cols-4 gap-x-6 gap-y-7 sm:grid-cols-6 md:grid-cols-7 sm:gap-x-8 sm:gap-y-8">
                {activePod.entries.map((entry) => (
                  <AppLibrarySiteTile
                    key={`expanded-${entry.entryId}`}
                    entry={entry}
                    iconStyle={iconStyle}
                    isDark={isDark}
                    iconSize={desktopIconSize}
                    eager
                    pushing={pushingKey === entry.entryId}
                    onLaunch={(it) => onLaunchEntry(it)}
                    onContextMenuEntry={(it, pos) =>
                      onContextMenuEntry(it, pos)
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
