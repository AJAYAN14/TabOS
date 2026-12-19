import React, { useCallback, useEffect, useRef } from 'react';
import { useDndContext, useDraggable, useDroppable } from '@dnd-kit/core';
import { Plus, X } from 'lucide-react';
import { DOCK_MAX_LENGTH, useAppStore } from '../../store/useAppStore';
import type { DockItem } from '../../types';
import { useT } from '../../i18n';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useViewportMode } from '../../hooks/useViewportMode';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { BookmarkWidget } from '../widgets/BookmarkWidget';
import { FolderWidget } from '../widgets/FolderWidget';
import type { OriginRect } from '../../utils/originRect';

const getQuarterSquircleRadius = (w: number, h: number) => Math.min(w, h) * 0.25;
const getDesktopDockRadius = () => getViewportVminPx(3.2);

const DockInsertSlot: React.FC<{ style: React.CSSProperties }> = ({ style }) => {
  const slotRef = useSquircle<HTMLDivElement>(null, {
    radius: getQuarterSquircleRadius,
  });
  return (
    <div
      ref={slotRef}
      style={style}
      className="shrink-0 rounded-[25%] bg-white/30"
    />
  );
};

const DOCK_MAX_SCALE = 1.4;
const DOCK_SPRING_MASS = 0.1;
const DOCK_SPRING_STIFFNESS = 150;
const DOCK_SPRING_DAMPING = 14;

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
  hiddenFolder?: boolean;
  revealingFolder?: boolean;
  onSetEditMode: (active: boolean) => void;
  onOpenFolder: (id: string, originRect?: OriginRect | null) => void;
  onEditBookmark?: (id: string) => void;
  onRemove: (id: string) => void;
  onRegisterSlot: (key: string, el: HTMLElement | null) => void;
  onRegisterContent: (key: string, el: HTMLElement | null) => void;
}

const DraggableDockTile: React.FC<DraggableDockTileProps> = ({
  item,
  editMode,
  hiddenFolder = false,
  revealingFolder = false,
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

  const { setNodeRef: setDropRef, isOver } = useDroppable({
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
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSetEditMode(true);
  };

  return (
    <div
      ref={setRef}
      style={dragStyle}
      {...attributes}
      {...listeners}
      onContextMenu={handleContextMenu}
      className={`relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)] transition-transform ${
        isOver && !isDragging ? 'scale-105' : ''
      } ${editMode && !isDragging ? 'edit-jiggle-bookmark' : ''}`}
    >
      <div ref={setContentRef} className="absolute bottom-0 left-0 h-full w-full">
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
          style={{
            width: '2.4vmin',
            height: '2.4vmin',
            right: '-0.7vmin',
            top: '-0.7vmin',
          }}
          className="absolute z-30 flex items-center justify-center rounded-full bg-white/92 text-[#1d1d1f] shadow ring-1 ring-black/8 hover:bg-[#ff3b30] hover:text-white transition cursor-pointer"
          aria-label="Remove from Dock"
        >
          <X className="h-[55%] w-[55%] stroke-[2.8]" />
        </button>
      )}
    </div>
  );
};

export const Dock: React.FC<DockProps> = ({
  editMode,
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
  const removeDockItem = useAppStore((s) => s.removeDockItem);
  const t = useT();
  const { dockItemSize } = useGridMetrics();
  const isMobile = useViewportMode() === 'mobile';

  const { active, over } = useDndContext();
  const { setNodeRef } = useDroppable({
    id: 'dock-dropzone',
    data: { kind: 'dock' },
  });

  const dockRadius = isMobile ? 16 : getDesktopDockRadius;
  const dockSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: dockRadius,
  });
  const dockBorderRef = useSquircle<HTMLDivElement>(null, {
    radius: dockRadius,
    border: { width: 1, color: 'rgba(255, 255, 255, 0.28)' },
  });
  const addButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getQuarterSquircleRadius,
  });
  const settingsButtonSquircleRef = useSquircle<HTMLButtonElement>(null, {
    radius: getQuarterSquircleRadius,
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
      if (!state) {
        state = { scale: 1, velocity: 0 };
        springStatesRef.current.set(key, state);
      }

      const force = (targetScale - state.scale) * DOCK_SPRING_STIFFNESS;
      const dampingForce = state.velocity * DOCK_SPRING_DAMPING;
      const acceleration = (force - dampingForce) / DOCK_SPRING_MASS;
      state.velocity += acceleration * dt;
      state.scale += state.velocity * dt;

      if (Math.abs(targetScale - state.scale) < 0.001 && Math.abs(state.velocity) < 0.001) {
        state.scale = targetScale;
        state.velocity = 0;
      } else {
        hasActiveMotion = true;
      }

      if (state.scale <= 1.0005 && state.scale >= 0.9995) {
        if (slot.style.width) slot.style.width = '';
        if (content.style.width) content.style.width = '';
        if (content.style.height) content.style.height = '';
        if (content.style.zIndex) content.style.zIndex = '';
      } else {
        const currentSize = `${(baseSize * state.scale).toFixed(2)}px`;
        slot.style.width = currentSize;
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

  const setAddButtonRefs = useCallback(
    (el: HTMLButtonElement | null) => {
      addButtonSquircleRef.current = el;
      addContentRef(el);
    },
    [addButtonSquircleRef, addContentRef],
  );

  const setSettingsButtonRefs = useCallback(
    (el: HTMLButtonElement | null) => {
      settingsButtonSquircleRef.current = el;
      settingsContentRef(el);
    },
    [settingsButtonSquircleRef, settingsContentRef],
  );

  const handleDockMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!canMagnifyRef.current) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      mouseXRef.current = e.clientX;
      startAnimation();
    },
    [startAnimation],
  );

  const handleDockMouseLeave = useCallback(() => {
    mouseXRef.current = null;
    startAnimation();
  }, [startAnimation]);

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
    | { kind?: string; item?: { data?: { type?: string } } }
    | undefined;
  const overKind = (over?.data.current as { kind?: string } | undefined)?.kind;
  const isOverDock = overKind === 'dock' || overKind === 'dock-slot';
  const isDraggingGridBookmarkOrFolder =
    activeData?.kind === 'grid-item' &&
    (activeData.item?.data?.type === 'bookmark' || activeData.item?.data?.type === 'folder');
  const showDockInsertSlot =
    isOverDock && isDraggingGridBookmarkOrFolder && dock.length < DOCK_MAX_LENGTH;
  const effectiveInsertIndex = showDockInsertSlot
    ? Math.max(0, Math.min(insertIndex ?? dock.length, dock.length))
    : null;
  const showDockFullAlert =
    isOverDock && isDraggingGridBookmarkOrFolder && dock.length >= DOCK_MAX_LENGTH;

  const itemBoxStyle: React.CSSProperties = {
    width: `${dockItemSize}px`,
    height: `${dockItemSize}px`,
  };

  return (
    <div
      data-dock-container="true"
      style={{ '--dock-item-size': `${dockItemSize}px` } as React.CSSProperties}
      className={`fixed bottom-[3vmin] left-1/2 z-30 -translate-x-1/2 max-w-[94vw] ${
        isMobile ? 'w-[94vw]' : ''
      }`}
    >
      <div
        className={`drop-shadow-[0_8px_22px_rgba(0,0,0,0.14)] ${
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
            ref={dockSurfaceRef}
            aria-hidden="true"
            className={`glass-dock pointer-events-none absolute inset-0 z-0 ${
              isMobile ? 'rounded-2xl' : 'rounded-[3.2vmin]'
            }`}
            style={{ border: 'none', boxShadow: 'none' }}
          />
          <div
            ref={dockBorderRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
          />
          {(dock.length > 0 || showDockInsertSlot) && (
            <div
              id="dock-items-list"
              className={`relative z-10 flex items-center ${
                isMobile ? 'min-w-0 flex-1 overflow-x-auto gap-2.5 py-0.5' : 'gap-[2vmin]'
              }`}
            >
              {dock.map((item, idx) => (
                <React.Fragment key={item.id}>
                  {effectiveInsertIndex === idx && (
                    <DockInsertSlot style={itemBoxStyle} />
                  )}
                  <DraggableDockTile
                    item={item}
                    editMode={editMode}
                    hiddenFolder={hiddenFolderId === item.id && !folderClosing}
                    revealingFolder={hiddenFolderId === item.id && folderClosing}
                    onSetEditMode={onSetEditMode}
                    onOpenFolder={onOpenFolder}
                    onEditBookmark={onEditBookmark}
                    onRemove={removeDockItem}
                    onRegisterSlot={registerMagnifySlot}
                    onRegisterContent={registerMagnifyContent}
                  />
                </React.Fragment>
              ))}
              {effectiveInsertIndex === dock.length && (
                <DockInsertSlot style={itemBoxStyle} />
              )}
              {!isMobile && (
                <span
                  className="pointer-events-none absolute top-[30%] h-[40%] w-px bg-white/60"
                  style={{ right: '-2.5vmin' }}
                />
              )}
            </div>
          )}

          {isMobile && (dock.length > 0 || showDockInsertSlot) && (
            <span className="h-5 w-px shrink-0 bg-white/45" />
          )}

          <div className={`relative z-10 flex items-center shrink-0 ${isMobile ? 'gap-2' : 'gap-[1.5vmin]'}`}>
            <div
              ref={addSlotRef}
              className="relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
            >
              <button
                ref={setAddButtonRefs}
                type="button"
                onClick={onOpenAddModal}
                title={t.addWidget}
                style={{ color: 'var(--dock-icon-color)' }}
                className="absolute bottom-0 left-0 flex h-full w-full items-center justify-center rounded-[25%] bg-white cursor-pointer"
              >
                <Plus className="w-[40%] h-[40%] stroke-[2.2]" />
              </button>
            </div>

            <div
              ref={settingsSlotRef}
              className="relative shrink-0 w-[var(--dock-item-size)] h-[var(--dock-item-size)]"
            >
              <button
                ref={setSettingsButtonRefs}
                type="button"
                onClick={onOpenSettings}
                title={t.settings}
                style={{ color: 'var(--dock-icon-color)' }}
                className="absolute bottom-0 left-0 flex h-full w-full items-center justify-center rounded-[25%] bg-white cursor-pointer"
              >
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
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
