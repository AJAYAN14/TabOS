import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useDndContext, useDraggable, useDroppable } from '@dnd-kit/core';
import { Minus } from 'lucide-react';
import { DOCK_MAX_LENGTH, useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import type { DockItem } from '../../types';
import { useT } from '../../i18n';
import {
  getBrowserPasswordManagerInfo,
  isExtensionEnv,
  openLink,
} from '../../platform/browser';
import { useAccountDisplay } from '../../hooks/useAccountDisplay';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useViewportMode } from '../../hooks/useViewportMode';
import { getAppleIconRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { getAccountAvatarInitialStyle } from '../../services/supabase/accountPreview';
import { AccountAvatar, AccountAvatarSkeleton } from '../ui/AccountAvatar';
import { BookmarkWidget } from '../widgets/BookmarkWidget';
import { FolderWidget } from '../widgets/FolderWidget';
import { getIconTileAppearance, MAC_ROUNDED_FONT } from '../widgets/widgetTheme';
import type { OriginRect } from '../../utils/originRect';
import { solveAnalyticSpring } from '../../utils/spring';
import { removeDockItemWithUndo } from '../../utils/undoableDesktop';

const DOCK_BOTTOM_OFFSET_VMIN = 1;

const DockInsertSlot: React.FC<{ style: React.CSSProperties }> = ({ style }) => {
  const slotRef = useSquircle<HTMLDivElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  return (
    <div
      ref={slotRef}
      style={style}
      className="shrink-0 rounded-[25.6%] bg-white/30"
    />
  );
};

const DockTooltip: React.FC<{ label: string }> = ({ label }) => (
  <span
    role="tooltip"
    aria-hidden="true"
    style={{
      bottom: 'calc(var(--dock-item-size) * var(--dock-scale, 1) + 12px)',
    }}
    className="pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 translate-y-1 opacity-0 transition-all duration-150 ease-out group-hover/dock-item:translate-y-0 group-hover/dock-item:opacity-100 whitespace-nowrap rounded-lg bg-[#1d1d1f]/90 px-2.5 py-1 text-[12px] font-medium leading-tight text-white/95 shadow-[0_6px_18px_rgba(0,0,0,0.28)] select-none"
  >
    {label}
  </span>
);

const DOCK_MAX_SCALE = 1.4;
const DOCK_MAGNIFY_RESPONSE = 0.2;
const DOCK_MAGNIFY_DAMPING = 0.92;

interface SpringState {
  scale: number;
  velocity: number;
}

interface MagnifyTarget {
  slot: HTMLElement | null;
  content: HTMLElement | null;
}

interface DockProps {
  editMode: boolean;
  forceHidden?: boolean;
  insertIndex?: number | null;
  hiddenFolderId?: string | null;
  folderClosing?: boolean;
  onSetEditMode: (active: boolean) => void;
  onOpenFolder: (folderId: string, originRect?: OriginRect | null) => void;
  onEditBookmark?: (dockId: string) => void;
  onOpenAddModal: () => void;
  onOpenSettings: () => void;
}

interface DraggableDockTileProps {
  item: DockItem;
  editMode: boolean;
  isDark: boolean;
  showTooltip: boolean;
  hiddenFolder?: boolean;
  revealingFolder?: boolean;
  shiftSteps?: -1 | 0 | 1;
  animateShift?: boolean;
  onSetEditMode: (active: boolean) => void;
  onOpenFolder: (id: string, originRect?: OriginRect | null) => void;
  onEditBookmark?: (id: string) => void;
  onRemove: (id: string) => void;
  onRegisterSlot: (key: string, el: HTMLElement | null) => void;
  onRegisterContent: (key: string, el: HTMLElement | null) => void;
}

function computeDockJiggleDelay(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return `${-((Math.abs(h) % 11) * 0.025).toFixed(3)}s`;
}

const DraggableDockTile: React.FC<DraggableDockTileProps> = ({
  item,
  editMode,
  isDark,
  showTooltip,
  hiddenFolder = false,
  revealingFolder = false,
  shiftSteps = 0,
  animateShift = false,
  onSetEditMode,
  onOpenFolder,
  onEditBookmark,
  onRemove,
  onRegisterSlot,
  onRegisterContent,
}) => {
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: `dock_${item.id}`,
    data: { kind: 'dock-item', dockId: item.id, item },
    disabled: editMode,
  });

  const { setNodeRef: setDropRef } = useDroppable({
    id: `dock_slot_${item.id}`,
    data: { kind: 'dock-slot', dockId: item.id },
  });

  const setRef = useCallback(
    (el: HTMLElement | null) => {
      setDragRef(el);
      setDropRef(el);
      onRegisterSlot(item.id, el);
    },
    [setDragRef, setDropRef, onRegisterSlot, item.id],
  );

  const setContentRef = useCallback(
    (el: HTMLElement | null) => {
      onRegisterContent(item.id, el);
    },
    [onRegisterContent, item.id],
  );

  const dragStyle: React.CSSProperties = {
    opacity: isDragging ? 0 : 1,
    pointerEvents: isDragging ? 'none' : undefined,
    animationDelay: editMode && !isDragging ? computeDockJiggleDelay(item.id) : undefined,
    transform:
      !isDragging && shiftSteps !== 0
        ? `translateX(calc(var(--dock-step) * ${shiftSteps}))`
        : undefined,
    transition: animateShift
      ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
      : 'none',
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSetEditMode(true);
  };

  const tooltipLabel = item.data.title?.trim() ?? '';

  return (
    <div
      ref={setRef}
      style={dragStyle}
      {...attributes}
      {...listeners}
      onContextMenu={handleContextMenu}
      className={`group/dock-item relative z-10 shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)] ${
        editMode && !isDragging ? 'edit-jiggle-bookmark' : ''
      }`}
    >
      {showTooltip && !isDragging && tooltipLabel && <DockTooltip label={tooltipLabel} />}
      <div
        ref={setContentRef}
        className="absolute bottom-0 left-0 h-full w-full"
      >
        {item.data.type === 'folder' ? (
          <FolderWidget
            data={item.data}
            compact
            originKey={`dock:${item.id}`}
            hidden={hiddenFolder}
            revealing={revealingFolder}
            onOpen={(originRect) => {
              if (!editMode) onOpenFolder(item.id, originRect);
            }}
          />
        ) : (
          <BookmarkWidget
            data={item.data}
            editMode={editMode}
            compact
            onEdit={onEditBookmark ? () => onEditBookmark(item.id) : undefined}
          />
        )}
      </div>

      {editMode && !isDragging && (
        <button
          type="button"
          data-widget-editmode-button="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item.id);
          }}
          className={`absolute -left-1.5 -top-1.5 z-30 flex h-[20px] w-[20px] items-center justify-center rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.24),inset_0_0.5px_0_rgba(255,255,255,0.5)] transition active:scale-90 cursor-pointer ${
            isDark
              ? 'bg-[#3a3a3c] text-white/92 ring-1 ring-white/18 hover:bg-[#ff453a] hover:text-white'
              : 'bg-[#e5e5ea] text-[#1d1d1f] ring-1 ring-black/10 hover:bg-[#ff3b30] hover:text-white'
          }`}
          aria-label="Remove from Dock"
        >
          <Minus className="h-3 w-3 stroke-[2.8]" />
        </button>
      )}
    </div>
  );
};

export const Dock: React.FC<DockProps> = ({
  editMode,
  forceHidden = false,
  insertIndex = null,
  hiddenFolderId = null,
  folderClosing = false,
  onSetEditMode,
  onOpenFolder,
  onEditBookmark,
  onOpenAddModal,
  onOpenSettings,
}) => {
  const dock = useAppStore((s) => s.dock);
  const iconStyle = useAppStore((s) => s.settings.iconStyle ?? 'default');
  const openCase = useAppStore((s) => s.settings.openCase);
  const accountDisplay = useAccountDisplay();
  const isDark = useSystemDark();
  const iconAppearance = getIconTileAppearance(iconStyle);
  const systemButtonAppearance = iconAppearance.getSystemButtonAppearance(isDark);
  const t = useT();
  const { dockItemSize } = useGridMetrics();
  const isMobile = useViewportMode() === 'mobile';
  const passwordManager = useMemo(() => getBrowserPasswordManagerInfo(), []);
  const passwordManagerLabelMap: Record<typeof passwordManager.browser, string> = {
    chrome: t.passwordManagerChrome,
    edge: t.passwordManagerEdge,
    brave: t.passwordManagerBrave,
    opera: t.passwordManagerOpera,
    vivaldi: t.passwordManagerVivaldi,
    firefox: t.passwordManagerFirefox,
    generic: t.passwordManagerGeneric,
  };
  const passwordManagerLabel = passwordManagerLabelMap[passwordManager.browser];

  const handleOpenPasswordManager = useCallback(
    (targetCase: 'current' | 'newTab') => {
      if (isExtensionEnv()) {
        openLink(passwordManager.url, targetCase);
        return;
      }
      const copyUrl = passwordManager.url;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(copyUrl)
          .then(() => {
            useToastStore.getState().showToast({
              message: t.passwordManagerWebCopyToast.replace('{url}', copyUrl),
            });
          })
          .catch(() => {
            useToastStore.getState().showToast({
              message: t.passwordManagerWebTipToast.replace('{url}', copyUrl),
            });
          });
      } else {
        useToastStore.getState().showToast({
          message: t.passwordManagerWebTipToast.replace('{url}', copyUrl),
        });
      }
    },
    [passwordManager.url, t.passwordManagerWebCopyToast, t.passwordManagerWebTipToast]
  );

  const settingsButtonStyle: React.CSSProperties = {
    ...systemButtonAppearance.style,
    color: systemButtonAppearance.iconColor,
  };
  const accountFallbackStyle: React.CSSProperties | undefined =
    iconStyle !== 'dark'
      ? getAccountAvatarInitialStyle(
          accountDisplay.userId || accountDisplay.initial,
          isDark
        )
      : { color: iconAppearance.letterFill };

  const { active, over } = useDndContext();
  const { setNodeRef } = useDroppable({
    id: 'dock-dropzone',
    data: { kind: 'dock' },
  });

  const dockSurfaceRef = useRef<HTMLDivElement | null>(null);
  const passwordButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  const addButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getAppleIconRadiusPx,
  });
  const settingsButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getAppleIconRadiusPx,
  });

  const itemTargetsRef = useRef<Map<string, MagnifyTarget>>(new Map());
  const springStatesRef = useRef<Map<string, SpringState>>(new Map());
  const mouseXRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  const canMagnify = !editMode && !active && !isMobile;
  const canMagnifyRef = useRef(canMagnify);
  canMagnifyRef.current = canMagnify;

  const dockItemSizeRef = useRef(dockItemSize);
  dockItemSizeRef.current = dockItemSize;

  const stepSpring = useCallback((now: number) => {
    const prev = lastFrameTimeRef.current ?? now;
    lastFrameTimeRef.current = now;
    const dt = Math.min((now - prev) / 1000, 0.032) || 1 / 60;

    const pointerX = canMagnifyRef.current ? mouseXRef.current : null;
    const baseSize = dockItemSizeRef.current;
    const distanceLimit = Math.max(150, baseSize * 3.2);
    let hasActiveMotion = false;

    const measuredCenters = new Map<string, number>();
    if (pointerX !== null) {
      itemTargetsRef.current.forEach((target, key) => {
        if (!target.slot) return;
        const rect = target.slot.getBoundingClientRect();
        measuredCenters.set(key, rect.left + rect.width / 2);
      });
    }

    itemTargetsRef.current.forEach((target, key) => {
      const { slot, content } = target;
      if (!slot || !content) return;

      let targetScale = 1;
      if (pointerX !== null) {
        const centerX = measuredCenters.get(key);
        if (centerX !== undefined) {
          const distance = Math.abs(pointerX - centerX);
          if (distance < distanceLimit) {
            const ratio = Math.cos((distance / distanceLimit) * (Math.PI / 2));
            targetScale = 1 + (DOCK_MAX_SCALE - 1) * ratio;
          }
        }
      }

      let state = springStatesRef.current.get(key);
      if (!state || !Number.isFinite(state.scale) || !Number.isFinite(state.velocity)) {
        state = { scale: 1, velocity: 0 };
        springStatesRef.current.set(key, state);
      }

      const solved = solveAnalyticSpring(
        state.scale - targetScale,
        state.velocity,
        dt,
        DOCK_MAGNIFY_RESPONSE,
        DOCK_MAGNIFY_DAMPING
      );
      const nextScale = targetScale + solved.value;
      state.scale = Number.isFinite(nextScale)
        ? Math.min(DOCK_MAX_SCALE + 0.12, Math.max(0.92, nextScale))
        : targetScale;
      state.velocity = Number.isFinite(solved.velocity) ? solved.velocity : 0;

      if (Math.abs(targetScale - state.scale) < 0.001 && Math.abs(state.velocity) < 0.001) {
        state.scale = targetScale;
        state.velocity = 0;
      } else {
        hasActiveMotion = true;
      }

      if (state.scale <= 1.0005 && state.scale >= 0.9995) {
        if (slot.style.width) slot.style.width = '';
        if (slot.style.getPropertyValue('--dock-scale')) slot.style.removeProperty('--dock-scale');
        if (content.style.width) content.style.width = '';
        if (content.style.height) content.style.height = '';
        if (content.style.zIndex) content.style.zIndex = '';
      } else {
        const currentSize = `${(baseSize * state.scale).toFixed(2)}px`;
        slot.style.width = currentSize;
        slot.style.setProperty('--dock-scale', state.scale.toFixed(4));
        content.style.width = currentSize;
        content.style.height = currentSize;
        content.style.zIndex = String(Math.round((state.scale - 1) * 100) + 1);
      }
    });

    if (hasActiveMotion) {
      rafIdRef.current = requestAnimationFrame(stepSpring);
    } else {
      rafIdRef.current = null;
      lastFrameTimeRef.current = null;
    }
  }, []);

  const startAnimation = useCallback(() => {
    if (rafIdRef.current === null) {
      lastFrameTimeRef.current = null;
      rafIdRef.current = requestAnimationFrame(stepSpring);
    }
  }, [stepSpring]);

  const registerMagnifySlot = useCallback((key: string, el: HTMLElement | null) => {
    const existing = itemTargetsRef.current.get(key) ?? { slot: null, content: null };
    existing.slot = el;
    if (!existing.slot && !existing.content) {
      itemTargetsRef.current.delete(key);
      springStatesRef.current.delete(key);
    } else {
      itemTargetsRef.current.set(key, existing);
    }
  }, []);

  const registerMagnifyContent = useCallback((key: string, el: HTMLElement | null) => {
    const existing = itemTargetsRef.current.get(key) ?? { slot: null, content: null };
    existing.content = el;
    if (!existing.slot && !existing.content) {
      itemTargetsRef.current.delete(key);
      springStatesRef.current.delete(key);
    } else {
      itemTargetsRef.current.set(key, existing);
    }
  }, []);

  const passwordSlotRef = useCallback(
    (el: HTMLElement | null) => registerMagnifySlot('__dock_password__', el),
    [registerMagnifySlot],
  );
  const passwordContentRef = useCallback(
    (el: HTMLElement | null) => registerMagnifyContent('__dock_password__', el),
    [registerMagnifyContent],
  );
  const addSlotRef = useCallback(
    (el: HTMLElement | null) => registerMagnifySlot('__dock_add__', el),
    [registerMagnifySlot],
  );
  const addContentRef = useCallback(
    (el: HTMLElement | null) => registerMagnifyContent('__dock_add__', el),
    [registerMagnifyContent],
  );
  const settingsSlotRef = useCallback(
    (el: HTMLElement | null) => registerMagnifySlot('__dock_settings__', el),
    [registerMagnifySlot],
  );
  const settingsContentRef = useCallback(
    (el: HTMLElement | null) => registerMagnifyContent('__dock_settings__', el),
    [registerMagnifyContent],
  );

  const handleDockMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const surfaceEl = dockSurfaceRef.current;
      if (surfaceEl) {
        const rect = surfaceEl.getBoundingClientRect();
        if (rect.width > 0) {
          const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
          surfaceEl.style.setProperty('--dock-glow-x', `${pct.toFixed(1)}%`);
          surfaceEl.style.setProperty('--dock-glow-opacity', '1');
        }
      }
      if (!canMagnifyRef.current) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      mouseXRef.current = e.clientX;
      startAnimation();
    },
    [dockSurfaceRef, startAnimation],
  );

  const handleDockMouseLeave = useCallback(() => {
    if (dockSurfaceRef.current) {
      dockSurfaceRef.current.style.setProperty('--dock-glow-opacity', '0');
    }
    mouseXRef.current = null;
    startAnimation();
  }, [dockSurfaceRef, startAnimation]);

  useEffect(() => {
    if (!canMagnify) {
      mouseXRef.current = null;
      startAnimation();
    }
  }, [canMagnify, startAnimation]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const activeData = active?.data.current as
    | { kind?: string; dockId?: string; item?: { data?: { type?: string } } }
    | undefined;
  const overKind = (over?.data.current as { kind?: string } | undefined)?.kind;
  const isOverDock = overKind === 'dock' || overKind === 'dock-slot';
  const isDraggingGridBookmarkOrFolder =
    activeData?.kind === 'grid-item' &&
    (activeData.item?.data?.type === 'bookmark' || activeData.item?.data?.type === 'folder');
  const draggingDockId = activeData?.kind === 'dock-item' ? (activeData.dockId ?? null) : null;
  const draggingDockIndex = draggingDockId
    ? dock.findIndex((item) => item.id === draggingDockId)
    : -1;
  const showDockInsertSlot =
    isOverDock && isDraggingGridBookmarkOrFolder && dock.length < DOCK_MAX_LENGTH;
  const effectiveInsertIndex = showDockInsertSlot
    ? Math.max(0, Math.min(insertIndex ?? dock.length, dock.length))
    : null;
  const reorderTargetIndex =
    draggingDockIndex !== -1 && insertIndex !== null && dock.length > 0
      ? Math.max(0, Math.min(insertIndex, dock.length - 1))
      : null;
  const showDockFullAlert =
    isOverDock && isDraggingGridBookmarkOrFolder && dock.length >= DOCK_MAX_LENGTH;

  const itemBoxStyle: React.CSSProperties = {
    width: `${dockItemSize}px`,
    height: `${dockItemSize}px`,
  };

  const shouldHideDock = forceHidden;

  return (
    <div
      style={{
        bottom: `${DOCK_BOTTOM_OFFSET_VMIN}vmin`,
      }}
      className="pointer-events-none fixed inset-x-0 z-30 flex justify-center"
    >
      <div
        data-dock-container="true"
        data-dock-hidden={shouldHideDock ? 'true' : 'false'}
        style={
          {
            '--dock-item-size': `${dockItemSize}px`,
            transform: shouldHideDock
              ? `translateY(calc(100% + ${DOCK_BOTTOM_OFFSET_VMIN + 2}vmin))`
              : 'none',
            opacity: shouldHideDock ? 0 : 1,
            transition:
              'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
          } as React.CSSProperties
        }
        className={`max-w-[94vw] ${
          isMobile ? 'w-[94vw]' : ''
        } ${shouldHideDock ? 'pointer-events-none' : 'pointer-events-auto'}`}
      >
        <div
          className={`${
            isMobile ? 'w-full' : ''
          } ${showDockFullAlert ? 'dock-full-shake' : ''}`}
        >
          <div
            ref={setNodeRef}
            onMouseMove={handleDockMouseMove}
            onMouseLeave={handleDockMouseLeave}
            className={`relative flex items-center transition-all duration-200 ${
              isMobile
                ? 'w-full gap-2.5 px-2.5 py-2'
                : 'gap-[5vmin] p-[1.4vmin]'
            }`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-0 ${
                isDark
                  ? 'shadow-[0_14px_34px_rgba(0,0,0,0.34)]'
                  : 'shadow-[0_10px_28px_rgba(15,23,42,0.14)]'
              } ${isMobile ? 'rounded-2xl' : 'rounded-[3.2vmin]'}`}
            />
            <div
              ref={dockSurfaceRef}
              aria-hidden="true"
              className={`glass-dock pointer-events-none absolute inset-0 z-0 ${
                isMobile ? 'rounded-2xl' : 'rounded-[3.2vmin]'
              }`}
              style={{
                background: isDark
                  ? 'var(--widget-glass-dark-bg, linear-gradient(155deg, rgba(44, 44, 48, 0.56) 0%, rgba(22, 22, 26, 0.48) 100%))'
                  : 'var(--widget-glass-light-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.48) 100%))',
                backdropFilter: 'blur(30px) saturate(190%)',
                WebkitBackdropFilter: 'blur(30px) saturate(190%)',
                border: 'none',
                boxShadow: 'none',
              }}
            />
          {(dock.length > 0 || showDockInsertSlot) && (
            <div
              id="dock-items-list"
              style={
                {
                  '--dock-step': isMobile
                    ? 'calc(var(--dock-item-size) + 0.625rem)'
                    : 'calc(var(--dock-item-size) + 2vmin)',
                } as React.CSSProperties
              }
              className={`relative z-10 flex items-center ${
                isMobile ? 'min-w-0 flex-1 overflow-x-auto gap-2.5 py-0.5' : 'gap-[2vmin]'
              }`}
            >
              {reorderTargetIndex !== null && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0 z-0"
                  style={{
                    transform: `translateX(calc(var(--dock-step) * ${reorderTargetIndex}))`,
                    transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <DockInsertSlot style={itemBoxStyle} />
                </div>
              )}
              {dock.map((item, idx) => {
                let shiftSteps: -1 | 0 | 1 = 0;
                if (
                  draggingDockIndex !== -1 &&
                  reorderTargetIndex !== null &&
                  idx !== draggingDockIndex
                ) {
                  if (
                    draggingDockIndex < reorderTargetIndex &&
                    idx > draggingDockIndex &&
                    idx <= reorderTargetIndex
                  ) {
                    shiftSteps = -1;
                  } else if (
                    draggingDockIndex > reorderTargetIndex &&
                    idx >= reorderTargetIndex &&
                    idx < draggingDockIndex
                  ) {
                    shiftSteps = 1;
                  }
                }
                return (
                  <React.Fragment key={item.id}>
                    {effectiveInsertIndex === idx && (
                      <DockInsertSlot style={itemBoxStyle} />
                    )}
                    <DraggableDockTile
                      item={item}
                      editMode={editMode}
                      isDark={isDark}
                      showTooltip={canMagnify}
                      hiddenFolder={hiddenFolderId === item.id && !folderClosing}
                      revealingFolder={hiddenFolderId === item.id && folderClosing}
                      shiftSteps={shiftSteps}
                      animateShift={draggingDockIndex !== -1}
                      onSetEditMode={onSetEditMode}
                      onOpenFolder={onOpenFolder}
                      onEditBookmark={onEditBookmark}
                      onRemove={removeDockItemWithUndo}
                      onRegisterSlot={registerMagnifySlot}
                      onRegisterContent={registerMagnifyContent}
                    />
                  </React.Fragment>
                );
              })}
              {effectiveInsertIndex === dock.length && (
                <DockInsertSlot style={itemBoxStyle} />
              )}
              {!isMobile && (
                <span
                  className={`pointer-events-none absolute top-[30%] h-[40%] w-px ${
                    isDark ? 'bg-white/24' : 'bg-black/14'
                  }`}
                  style={{ right: '-2.5vmin' }}
                />
              )}
            </div>
          )}

          {isMobile && (dock.length > 0 || showDockInsertSlot) && (
            <span className={`h-5 w-px shrink-0 ${isDark ? 'bg-white/24' : 'bg-black/14'}`} />
          )}

          <div className={`relative z-10 flex items-center shrink-0 ${isMobile ? 'gap-2' : 'gap-[1.5vmin]'}`}>
            <div
              ref={passwordSlotRef}
              className="group/dock-item relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
            >
              {canMagnify && <DockTooltip label={passwordManagerLabel} />}
              <div
                ref={passwordContentRef}
                className="absolute bottom-0 left-0 h-full w-full"
              >
                <button
                  ref={passwordButtonSquircleRef}
                  type="button"
                  onClick={() => handleOpenPasswordManager(openCase)}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      handleOpenPasswordManager('newTab');
                    }
                  }}
                  aria-label={passwordManagerLabel}
                  style={systemButtonAppearance.style}
                  className="mac-pressable relative flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] cursor-pointer"
                >
                  <img
                    src={passwordManager.icon}
                    alt={passwordManagerLabel}
                    draggable={false}
                    style={iconAppearance.getMediaStyle(false)}
                    className="h-[62%] w-[62%] object-contain"
                  />
                  {systemButtonAppearance.overlayRingShadow && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[25.6%]"
                      style={{ boxShadow: systemButtonAppearance.overlayRingShadow }}
                    />
                  )}
                </button>
              </div>
            </div>

            <div
              ref={addSlotRef}
              className="group/dock-item relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
            >
              {canMagnify && <DockTooltip label={t.appLibraryTitle} />}
              <div
                ref={addContentRef}
                className="absolute bottom-0 left-0 h-full w-full"
              >
                <button
                  ref={addButtonSquircleRef}
                  type="button"
                  onClick={onOpenAddModal}
                  aria-label={t.appLibraryTitle}
                  style={{
                    ...systemButtonAppearance.style,
                    color: systemButtonAppearance.iconColor,
                  }}
                  className="mac-pressable relative flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-[44%] h-[44%]">
                    <rect x="3" y="3" width="7.6" height="7.6" rx="2.2" />
                    <rect x="13.4" y="3" width="7.6" height="7.6" rx="2.2" />
                    <rect x="3" y="13.4" width="7.6" height="7.6" rx="2.2" />
                    <rect x="13.4" y="13.4" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                    <rect x="17.8" y="13.4" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                    <rect x="13.4" y="17.8" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                    <rect x="17.8" y="17.8" width="3.2" height="3.2" rx="1" fillOpacity="0.78" />
                  </svg>
                  {systemButtonAppearance.overlayRingShadow && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[25.6%]"
                      style={{ boxShadow: systemButtonAppearance.overlayRingShadow }}
                    />
                  )}
                </button>
              </div>
            </div>

            <div
              ref={settingsSlotRef}
              className="group/dock-item relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
            >
              {canMagnify && <DockTooltip label={t.settings} />}
              <div
                ref={settingsContentRef}
                className="absolute bottom-0 left-0 h-full w-full"
              >
                <button
                  ref={settingsButtonSquircleRef}
                  type="button"
                  onClick={onOpenSettings}
                  aria-label={t.settings}
                  style={settingsButtonStyle}
                  className="mac-pressable relative flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] cursor-pointer"
                >
                  {accountDisplay.mode === 'account' ? (
                    <AccountAvatar
                      src={accountDisplay.avatarUrl}
                      alt={accountDisplay.displayName || t.settings}
                      isDark={isDark}
                      imgStyle={iconAppearance.getMediaStyle(true)}
                      fallback={
                        <span
                          style={accountFallbackStyle}
                          className="flex h-full w-full items-center justify-center"
                          aria-hidden="true"
                        >
                          <svg
                            viewBox="0 0 200 200"
                            className="h-[58%] w-[58%] drop-shadow-[0_1px_1px_rgba(0,0,0,0.14)]"
                            aria-hidden="true"
                          >
                            <text
                              x="50%"
                              y="53%"
                              dominantBaseline="middle"
                              textAnchor="middle"
                              fill={iconAppearance.letterFill}
                              fontSize="108"
                              fontWeight="500"
                              fontFamily={MAC_ROUNDED_FONT}
                            >
                              {accountDisplay.initial}
                            </text>
                          </svg>
                        </span>
                      }
                    />
                  ) : accountDisplay.mode === 'pending' ? (
                    <AccountAvatarSkeleton isDark={isDark} />
                  ) : (
                    <svg viewBox="0 0 24 24" fill="currentColor" className="w-[42%] h-[42%]">
                      <circle cx="5" cy="5" r="2.1" />
                      <circle cx="12" cy="5" r="2.1" />
                      <circle cx="19" cy="5" r="2.1" />
                      <circle cx="5" cy="12" r="2.1" />
                      <circle cx="12" cy="12" r="2.1" />
                      <circle cx="19" cy="12" r="2.1" />
                      <circle cx="5" cy="19" r="2.1" />
                      <circle cx="12" cy="19" r="2.1" />
                      <circle cx="19" cy="19" r="2.1" />
                    </svg>
                  )}
                  {systemButtonAppearance.overlayRingShadow && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[25.6%]"
                      style={{ boxShadow: systemButtonAppearance.overlayRingShadow }}
                    />
                  )}
                </button>
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};
