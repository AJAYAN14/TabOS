import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Monitor,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { GlassSurface } from '../ui/GlassSurface';
import { useT } from '../../i18n';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { removeScreenWithUndo } from '../../utils/undoableDesktop';
import { getElementOriginRect, type OriginRect } from '../../utils/originRect';

interface ScreenSwitcherProps {
  renameRequest?: { screenId: string; nonce: number } | null;
  onOpenSearch?: (originRect: OriginRect | null) => void;
  searchHidden?: boolean;
  searchAmbientHidden?: boolean;
}

interface ScreenContextMenuState {
  screenId: string;
  x: number;
  y: number;
}

const MENU_VIEWPORT_PADDING = 8;

export const ScreenSwitcher: React.FC<ScreenSwitcherProps> = ({
  renameRequest,
  onOpenSearch,
  searchHidden = false,
  searchAmbientHidden = false,
}) => {
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const addScreen = useAppStore((s) => s.addScreen);
  const renameScreen = useAppStore((s) => s.renameScreen);
  const reorderScreens = useAppStore((s) => s.reorderScreens);
  const { switcherBottomOffset } = useGridMetrics();
  const systemDark = useSystemDark();
  const t = useT();

  const [hoveredScreenId, setHoveredScreenId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ScreenContextMenuState | null>(null);
  const [renamingScreenId, setRenamingScreenId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const searchBtnRef = useRef<HTMLButtonElement | null>(null);
  const isSearchTriggerHidden = searchHidden || searchAmbientHidden;

  useEffect(() => {
    if (!isSearchTriggerHidden) return;
    const btn = searchBtnRef.current;
    if (btn && document.activeElement === btn) {
      btn.blur();
    }
  }, [isSearchTriggerHidden]);

  const contextScreenIndex = contextMenu
    ? screens.findIndex((sc) => sc.id === contextMenu.screenId)
    : -1;
  const contextScreen = contextScreenIndex >= 0 ? screens[contextScreenIndex] : null;
  const menuOpen = Boolean(contextMenu && contextScreen);

  const { menuRef, coords, transformOrigin, isClosing, requestClose } = useMacMenuMotion({
    open: menuOpen,
    position: contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null,
    onClose: () => setContextMenu(null),
    viewportPadding: MENU_VIEWPORT_PADDING,
    fallbackWidth: 184,
    fallbackHeight: 196,
  });

  useEffect(() => {
    if (!renameRequest) return;
    const target = screens.find((sc) => sc.id === renameRequest.screenId);
    if (!target) return;
    setContextMenu(null);
    setRenamingScreenId(target.id);
    setRenameDraft(target.name);
  }, [renameRequest]);

  useEffect(() => {
    if (!renamingScreenId) return;
    const timer = window.setTimeout(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [renamingScreenId]);

  useEffect(() => {
    if (!menuOpen) return;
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
  }, [menuOpen, menuRef, requestClose]);

  const startRenaming = (screenId: string) => {
    const target = screens.find((sc) => sc.id === screenId);
    if (!target) return;
    setRenamingScreenId(target.id);
    setRenameDraft(target.name);
  };

  const commitRename = () => {
    if (renamingScreenId && renameDraft.trim()) {
      renameScreen(renamingScreenId, renameDraft.trim());
    }
    setRenamingScreenId(null);
  };

  const cancelRename = () => {
    setRenamingScreenId(null);
  };

  if (screens.length <= 1 && !renamingScreenId && !onOpenSearch) return null;

  const bottomOffset = `${switcherBottomOffset}px`;
  const hoveredScreen = hoveredScreenId
    ? screens.find((sc) => sc.id === hoveredScreenId) ?? null
    : null;

  const itemHoverClass = systemDark
    ? 'hover:bg-white/[0.1]'
    : 'hover:bg-black/[0.05]';
  const iconColorClass = systemDark
    ? 'text-white/75'
    : 'text-[#5b6472]';

  const runMenuAction = (action: () => void) => {
    requestClose();
    action();
  };

  return (
    <>
      {renamingScreenId && (
        <div
          data-screen-switcher-menu="true"
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            bottom: `calc(${bottomOffset} + 26px)`,
            fontFamily: MAC_SYSTEM_FONT,
            backgroundColor: systemDark
              ? 'rgba(32, 32, 38, 0.84)'
              : 'rgba(255, 255, 255, 0.88)',
            backdropFilter: 'blur(26px) saturate(190%)',
            WebkitBackdropFilter: 'blur(26px) saturate(190%)',
          }}
          className={`fixed left-1/2 z-[11060] -translate-x-1/2 flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-[0_14px_30px_rgba(0,0,0,0.28)] ${
            systemDark
              ? 'border-white/15 text-white'
              : 'border-black/10 text-[#1c1c1e]'
          }`}
        >
          <input
            ref={renameInputRef}
            type="text"
            value={renameDraft}
            maxLength={32}
            placeholder={t.screenNamePlaceholder}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                commitRename();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                cancelRename();
              }
            }}
            className={`w-[168px] rounded-full px-2.5 py-1 text-[12.5px] font-medium outline-none ${
              systemDark
                ? 'bg-white/10 text-white placeholder:text-white/40 focus:ring-2 focus:ring-[#0a84ff]/70'
                : 'bg-black/[0.05] text-[#1c1c1e] placeholder:text-black/35 focus:ring-2 focus:ring-[#007aff]/60'
            }`}
          />
          <button
            type="button"
            onClick={commitRename}
            aria-label={t.save}
            className={`flex h-6 w-6 items-center justify-center rounded-full text-white transition active:scale-95 cursor-pointer ${
              systemDark ? 'bg-[#0a84ff] hover:bg-[#409cff]' : 'bg-[#007aff] hover:bg-[#007aff]'
            }`}
          >
            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
          </button>
          <button
            type="button"
            onClick={cancelRename}
            aria-label={t.cancel}
            className={`flex h-6 w-6 items-center justify-center rounded-full transition cursor-pointer ${
              systemDark
                ? 'text-white/60 hover:bg-white/12 hover:text-white'
                : 'text-black/50 hover:bg-black/[0.08] hover:text-black'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {(screens.length > 1 || onOpenSearch) && (
        <div
          data-screen-switcher-menu="true"
          className="fixed left-1/2 z-20 -translate-x-1/2 flex flex-col items-center"
          style={{ bottom: bottomOffset, fontFamily: MAC_SYSTEM_FONT }}
        >
          {hoveredScreen && !renamingScreenId && !menuOpen && (
            <div
              style={{
                backgroundColor: systemDark
                  ? 'rgba(28, 28, 34, 0.8)'
                  : 'rgba(255, 255, 255, 0.84)',
                backdropFilter: 'blur(20px) saturate(180%)',
                WebkitBackdropFilter: 'blur(20px) saturate(180%)',
              }}
              className={`pointer-events-none mb-2 flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap shadow-[0_6px_18px_rgba(0,0,0,0.2)] ${
                systemDark
                  ? 'border-white/15 text-white/92'
                  : 'border-black/10 text-[#1c1c1e]'
              }`}
            >
              <span>{hoveredScreen.name}</span>
              <span className={systemDark ? 'text-white/48' : 'text-black/45'}>
                · {hoveredScreen.layout.length} {t.screenItemsCount}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            {onOpenSearch && (
              <button
                ref={searchBtnRef}
                type="button"
                data-desktop-search-trigger="true"
                aria-label={t.desktopSearchButton}
                inert={isSearchTriggerHidden || undefined}
                tabIndex={isSearchTriggerHidden ? -1 : 0}
                title={`${t.desktopSearchButton} (/)`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (searchHidden || searchAmbientHidden) return;
                  const rect = getElementOriginRect(e.currentTarget);
                  if (rect) {
                    const parsedRadius = parseFloat(
                      window.getComputedStyle(e.currentTarget).borderTopLeftRadius
                    );
                    if (Number.isFinite(parsedRadius) && parsedRadius >= 0) {
                      rect.radiusPx = parsedRadius;
                    }
                  }
                  onOpenSearch(rect);
                }}
                style={{
                  backgroundColor: systemDark
                    ? 'rgba(28, 28, 34, 0.56)'
                    : 'rgba(255, 255, 255, 0.34)',
                  backdropFilter: 'blur(20px) saturate(180%)',
                  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
                  visibility: searchHidden ? 'hidden' : 'visible',
                  pointerEvents: searchHidden || searchAmbientHidden ? 'none' : undefined,
                }}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-[3px] text-[11.5px] font-medium text-white shadow-[0_4px_14px_rgba(0,0,0,0.18)] transition-[opacity,transform,background-color] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  searchAmbientHidden
                    ? 'opacity-0 scale-[0.92] pointer-events-none'
                    : 'opacity-100 scale-100 hover:scale-[1.04] active:scale-[0.97] cursor-pointer'
                } ${
                  systemDark
                    ? 'border-white/20 hover:bg-white/22'
                    : 'border-white/35 hover:bg-white/45'
                }`}
              >
                <Search className="h-3 w-3 shrink-0 opacity-95" />
                <span>{t.desktopSearchButton}</span>
              </button>
            )}

            {screens.length > 1 && (
              <div className="flex items-center gap-2 rounded-full px-1.5 py-1">
                {screens.map((sc) => {
                  const isActive = sc.id === activeScreenId;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      aria-label={sc.name}
                      title={sc.name}
                      onMouseEnter={() => setHoveredScreenId(sc.id)}
                      onMouseLeave={() =>
                        setHoveredScreenId((cur) => (cur === sc.id ? null : cur))
                      }
                      onClick={() => setActiveScreen(sc.id)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        startRenaming(sc.id);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setHoveredScreenId(null);
                        setContextMenu({ screenId: sc.id, x: e.clientX, y: e.clientY });
                      }}
                      className={`h-[7px] w-[7px] rounded-full border-0 p-0 cursor-pointer transition-transform duration-200 ${
                        isActive
                          ? 'bg-white scale-[1.25] opacity-100 shadow-[0_1px_4px_rgba(0,0,0,0.35)]'
                          : 'bg-white/65 opacity-70 hover:opacity-100 hover:scale-110'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {menuOpen && contextScreen && (
        <GlassSurface
          ref={menuRef}
          role="menu"
          data-screen-switcher-menu="true"
          theme={systemDark ? 'dark' : 'light'}
          radius={14}
          squircle
          blurPx={24}
          saturate={190}
          surfaceBackground={
            systemDark ? 'rgba(32, 32, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)'
          }
          shadow={
            systemDark
              ? '0 18px 36px rgba(0, 0, 0, 0.48)'
              : '0 14px 30px rgba(0, 0, 0, 0.18)'
          }
          borderColor={
            systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)'
          }
          innerHighlight={
            systemDark
              ? 'inset 0 1px 0 rgba(255, 255, 255, 0.16)'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.75)'
          }
          contentClassName={`p-1.5 ${
            systemDark ? 'text-white/92' : 'text-[#1c1c1e]'
          }`}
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
          className={`fixed z-[11060] min-w-[184px] select-none will-change-transform ${
            isClosing ? 'pointer-events-none' : ''
          }`}
        >
            <div
              className={`px-2.5 py-1 text-[11px] font-semibold truncate ${
                systemDark ? 'text-white/48' : 'text-[#8e8e93]'
              }`}
            >
              {contextScreen.name}
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => runMenuAction(() => startRenaming(contextScreen.id))}
              className={`group/item flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
            >
              <Pencil className={`h-3.5 w-3.5 shrink-0 ${iconColorClass}`} />
              <span className="truncate">{t.renameScreen}</span>
            </button>

            {contextScreenIndex > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runMenuAction(() => reorderScreens(contextScreenIndex, contextScreenIndex - 1))
                }
                className={`group/item flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
              >
                <ArrowLeft className={`h-3.5 w-3.5 shrink-0 ${iconColorClass}`} />
                <span className="truncate">{t.moveScreenLeft}</span>
              </button>
            )}

            {contextScreenIndex < screens.length - 1 && (
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runMenuAction(() => reorderScreens(contextScreenIndex, contextScreenIndex + 1))
                }
                className={`group/item flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
              >
                <ArrowRight className={`h-3.5 w-3.5 shrink-0 ${iconColorClass}`} />
                <span className="truncate">{t.moveScreenRight}</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => runMenuAction(() => addScreen())}
              className={`group/item flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${itemHoverClass}`}
            >
              <Monitor className={`h-3.5 w-3.5 shrink-0 ${iconColorClass}`} />
              <span className="truncate">{t.addScreen}</span>
            </button>

            {screens.length > 1 && (
              <>
                <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runMenuAction(() => removeScreenWithUndo(contextScreen.id))}
                  className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                    systemDark
                      ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                      : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.deleteScreen}</span>
                </button>
              </>
            )}
        </GlassSurface>
      )}
    </>
  );
};
