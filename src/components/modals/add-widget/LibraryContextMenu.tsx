import React, { useEffect, useState } from 'react';
import {
  AppWindow,
  Check,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  Pencil,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMacMenuMotion } from '../../../hooks/useMacMenuMotion';
import { GlassSurface } from '../../ui/GlassSurface';
import { useT } from '../../../i18n';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import type {
  LibraryCategoryOption,
  LibraryDisplayEntry,
} from './ManualAndPresetPane';
import type { ContextMenuTarget } from './appLibraryShared';

export interface LibraryContextMenuProps {
  state: {
    position: { x: number; y: number };
    target: ContextMenuTarget;
  } | null;
  isDark: boolean;
  categoryOptions: LibraryCategoryOption[];
  onClose: () => void;
  onOpenEntry: (entry: LibraryDisplayEntry, mode: 'default' | 'newTab') => void;
  onAddEntryToDesktop: (entry: LibraryDisplayEntry) => void;
  onPinEntryToDock: (entry: LibraryDisplayEntry) => void;
  onEditCustomEntry: (entry: LibraryDisplayEntry) => void;
  onMoveCustomEntryCategory: (customId: string, categoryId: string) => void;
  onDeleteCustomEntry: (entry: LibraryDisplayEntry) => void;
  onExpandPod: (podId: string) => void;
  onAddPodFolderToDesktop: (podId: string) => void;
  onPinPodFolderToDock: (podId: string) => void;
  onRenameCustomGroup: (groupId: string, currentTitle: string) => void;
  onDeleteCustomGroup: (groupId: string) => void;
}

export const LibraryContextMenu: React.FC<LibraryContextMenuProps> = ({
  state,
  isDark,
  categoryOptions,
  onClose,
  onOpenEntry,
  onAddEntryToDesktop,
  onPinEntryToDock,
  onEditCustomEntry,
  onMoveCustomEntryCategory,
  onDeleteCustomEntry,
  onExpandPod,
  onAddPodFolderToDesktop,
  onPinPodFolderToDock,
  onRenameCustomGroup,
  onDeleteCustomGroup,
}) => {
  const t = useT();
  const [categoryListOpen, setCategoryListOpen] = useState(false);

  const targetKey =
    state?.target.kind === 'entry'
      ? state.target.entry.entryId
      : state?.target.kind === 'pod'
      ? `pod:${state.target.podId}`
      : '';

  const { menuRef, coords, transformOrigin, isClosing, requestClose } =
    useMacMenuMotion({
      open: Boolean(state),
      position: state?.position ?? null,
      onClose,
      viewportPadding: 10,
      fallbackWidth: 224,
      fallbackHeight: 260,
      recalcKey: `${targetKey}:${categoryListOpen ? 1 : 0}`,
    });

  useEffect(() => {
    setCategoryListOpen(false);
  }, [targetKey]);

  useEffect(() => {
    if (!state) return;
    const handlePointerDown = (e: MouseEvent) => {
      const node = e.target as Node | null;
      if (menuRef.current && node && menuRef.current.contains(node)) return;
      requestClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
      }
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
  }, [state, menuRef, requestClose]);

  if (!state) return null;

  const runAndClose = (fn: () => void) => {
    requestClose();
    fn();
  };

  const isBuiltinApp =
    state.target.kind === 'entry' &&
    state.target.entry.data.url.trim().startsWith('tabos://app/');

  const iconTone = isDark ? 'text-white/75' : 'text-[#5b6472]';

  const rowClass = `group/mitem flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-[6px] text-left text-[12.5px] font-normal transition-colors cursor-pointer ${
    isDark
      ? 'text-white/90 hover:bg-white/[0.1]'
      : 'text-[#1c1c1e] hover:bg-black/[0.05]'
  }`;

  const rowActiveBgClass = isDark ? 'bg-white/[0.1]' : 'bg-black/[0.05]';

  const dangerRowClass = `group/mitem flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-[6px] text-left text-[12.5px] font-normal transition-colors cursor-pointer ${
    isDark
      ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
      : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
  }`;

  const dividerClass = `my-1 border-t ${
    isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
  }`;

  const surfaceBg = isDark
    ? 'rgba(34, 35, 42, 0.86)'
    : 'rgba(248, 249, 252, 0.88)';
  const surfaceShadow = isDark
    ? '0 18px 42px rgba(0, 0, 0, 0.55)'
    : '0 14px 36px rgba(15, 23, 42, 0.20)';
  const surfaceBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(0, 0, 0, 0.08)';
  const submenuWidth = 176;
  const subOnLeft =
    typeof window !== 'undefined' &&
    coords.left + 224 + submenuWidth + 6 > window.innerWidth - 10;

  return (
    <GlassSurface
      ref={menuRef}
      role="menu"
      theme={isDark ? 'dark' : 'light'}
      radius={14}
      squircle
      blurPx={24}
      saturate={190}
      surfaceBackground={surfaceBg}
      shadow={surfaceShadow}
      borderColor={surfaceBorder}
      contentClassName="p-1.5"
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[10120] w-[224px] select-none ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      {state.target.kind === 'entry' ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAndClose(() =>
                onOpenEntry(
                  (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry,
                  'default'
                )
              )
            }
            className={rowClass}
          >
            {isBuiltinApp ? (
              <AppWindow className={`h-4 w-4 shrink-0 ${iconTone}`} />
            ) : (
              <Globe className={`h-4 w-4 shrink-0 ${iconTone}`} />
            )}
            <span className="truncate">
              {isBuiltinApp ? t.appLibraryMenuOpenApp : t.appLibraryMenuOpen}
            </span>
          </button>

          {!isBuiltinApp && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onOpenEntry(
                    (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry,
                    'newTab'
                  )
                )
              }
              className={rowClass}
            >
              <ExternalLink className={`h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="truncate">{t.appLibraryMenuOpenNewTab}</span>
            </button>
          )}

          <div className={dividerClass} />

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAndClose(() =>
                onAddEntryToDesktop(
                  (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry
                )
              )
            }
            className={rowClass}
          >
            <Plus className={`h-4 w-4 shrink-0 ${iconTone}`} />
            <span className="truncate">{t.appLibraryMenuAddToDesktop}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAndClose(() =>
                onPinEntryToDock(
                  (state.target as { kind: 'entry'; entry: LibraryDisplayEntry }).entry
                )
              )
            }
            className={rowClass}
          >
            <Pin className={`h-4 w-4 shrink-0 ${iconTone}`} />
            <span className="truncate">{t.appLibraryMenuPinToDock}</span>
          </button>

          {state.target.entry.source === 'custom' &&
            state.target.entry.customId && (
              <>
                <div className={dividerClass} />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    runAndClose(() =>
                      onEditCustomEntry(
                        (
                          state.target as {
                            kind: 'entry';
                            entry: LibraryDisplayEntry;
                          }
                        ).entry
                      )
                    )
                  }
                  className={rowClass}
                >
                  <Pencil className={`h-4 w-4 shrink-0 ${iconTone}`} />
                  <span className="truncate">{t.appLibraryMenuEdit}</span>
                </button>

                <div
                  className="relative"
                  onMouseEnter={() => setCategoryListOpen(true)}
                  onMouseLeave={() => setCategoryListOpen(false)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-expanded={categoryListOpen}
                    onClick={() => setCategoryListOpen((v) => !v)}
                    className={`${rowClass} ${categoryListOpen ? rowActiveBgClass : ''}`}
                  >
                    <FolderInput className={`h-4 w-4 shrink-0 ${iconTone}`} />
                    <span className="flex-1 truncate">
                      {t.appLibraryMenuMoveCategory}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-55" />
                  </button>

                  {categoryListOpen && (
                    <div
                      className={`absolute top-0 z-20 ${
                        subOnLeft ? 'right-full pr-1' : 'left-full pl-1'
                      }`}
                      style={{ width: submenuWidth }}
                    >
                      <GlassSurface
                        role="menu"
                        theme={isDark ? 'dark' : 'light'}
                        radius={14}
                        squircle
                        blurPx={24}
                        saturate={190}
                        surfaceBackground={surfaceBg}
                        shadow={surfaceShadow}
                        borderColor={surfaceBorder}
                        contentClassName="p-1.5 max-h-[220px] overflow-y-auto"
                      >
                        {categoryOptions.map((opt) => {
                          const entry = (
                            state.target as {
                              kind: 'entry';
                              entry: LibraryDisplayEntry;
                            }
                          ).entry;
                          const active = entry.category === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                runAndClose(() =>
                                  onMoveCustomEntryCategory(
                                    entry.customId!,
                                    opt.id
                                  )
                                )
                              }
                              className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] transition cursor-pointer ${
                                isDark
                                  ? 'text-white/90 hover:bg-white/[0.1]'
                                  : 'text-[#1c1c1e] hover:bg-black/[0.05]'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {active && (
                                <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />
                              )}
                            </button>
                          );
                        })}
                      </GlassSurface>
                    </div>
                  )}
                </div>

                <div className={dividerClass} />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    runAndClose(() =>
                      onDeleteCustomEntry(
                        (
                          state.target as {
                            kind: 'entry';
                            entry: LibraryDisplayEntry;
                          }
                        ).entry
                      )
                    )
                  }
                  className={dangerRowClass}
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t.appLibraryMenuDelete}</span>
                </button>
              </>
            )}
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAndClose(() =>
                onExpandPod(
                  (
                    state.target as {
                      kind: 'pod';
                      podId: string;
                      title: string;
                      isCustomGroup: boolean;
                    }
                  ).podId
                )
              )
            }
            className={rowClass}
          >
            <Folder className={`h-4 w-4 shrink-0 ${iconTone}`} />
            <span className="truncate">
              {
                (
                  state.target as {
                    kind: 'pod';
                    podId: string;
                    title: string;
                    isCustomGroup: boolean;
                  }
                ).title
              }
            </span>
          </button>

          <div className={dividerClass} />

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAndClose(() =>
                onAddPodFolderToDesktop(
                  (
                    state.target as {
                      kind: 'pod';
                      podId: string;
                      title: string;
                      isCustomGroup: boolean;
                    }
                  ).podId
                )
              )
            }
            className={rowClass}
          >
            <FolderPlus className={`h-4 w-4 shrink-0 ${iconTone}`} />
            <span className="truncate">{t.appLibraryAddCategoryFolder}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              runAndClose(() =>
                onPinPodFolderToDock(
                  (
                    state.target as {
                      kind: 'pod';
                      podId: string;
                      title: string;
                      isCustomGroup: boolean;
                    }
                  ).podId
                )
              )
            }
            className={rowClass}
          >
            <Pin className={`h-4 w-4 shrink-0 ${iconTone}`} />
            <span className="truncate">{t.appLibraryMenuPinToDock}</span>
          </button>

          {state.target.isCustomGroup && (
            <>
              <div className={dividerClass} />

              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runAndClose(() => {
                    const podTarget = state.target as {
                      kind: 'pod';
                      podId: string;
                      title: string;
                      isCustomGroup: boolean;
                    };
                    onRenameCustomGroup(podTarget.podId, podTarget.title);
                  })
                }
                className={rowClass}
              >
                <Pencil className={`h-4 w-4 shrink-0 ${iconTone}`} />
                <span className="truncate">{t.appLibraryMenuRenameGroup}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runAndClose(() =>
                    onDeleteCustomGroup(
                      (
                        state.target as {
                          kind: 'pod';
                          podId: string;
                          title: string;
                          isCustomGroup: boolean;
                        }
                      ).podId
                    )
                  )
                }
                className={dangerRowClass}
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.appLibraryMenuDeleteGroup}</span>
              </button>
            </>
          )}
        </>
      )}
    </GlassSurface>
  );
};
