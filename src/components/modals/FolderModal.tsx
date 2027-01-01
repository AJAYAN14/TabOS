import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { BookmarkData, FolderData, ScreenItem } from '../../types';
import { openMultipleLinks } from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useMacFolderMotion } from '../../hooks/useMacWindowMotion';
import {
  getFolderOriginElement,
  getUnscaledElementOriginRect,
  type OriginRect,
} from '../../utils/originRect';
import { BookmarkWidget } from '../widgets/BookmarkWidget';
import { FolderMiniGridPreview } from '../widgets/FolderWidget';
import { BookmarkEditModal } from './BookmarkEditModal';
import { IconContextMenu } from '../desktop/IconContextMenu';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { removeBookmarkFromFolderWithUndo } from '../../utils/undoableDesktop';
import { DesktopIconHoverTooltipContext } from '../../utils/desktopItemLabel';

const FOLDER_COLS = 4;
const FOLDER_ROWS = 3;
const FOLDER_PAGE_SIZE = FOLDER_COLS * FOLDER_ROWS;

const getFolderModalRadiusPx = (cellSize: number) =>
  Math.max(26, Math.min(36, Math.round(cellSize * 0.4)));

interface FolderModalProps {
  open: boolean;
  location: 'grid' | 'dock';
  folderId: string | null;
  folder: FolderData | null;
  originKey?: string | null;
  originRect?: OriginRect | null;
  onReplaceChild?: (childId: string, data: BookmarkData) => void;
  onExitStart?: () => void;
  onClose: () => void;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  open,
  location,
  folderId,
  folder,
  originKey = null,
  originRect = null,
  onReplaceChild,
  onExitStart,
  onClose,
}) => {
  const t = useT();
  const { cellSize, gap } = useGridMetrics();
  const modalRadius = getFolderModalRadiusPx(cellSize);
  const getTargetRadiusPx = useCallback(() => modalRadius, [modalRadius]);
  const editMode = useAppStore((s) => s.editMode);
  const showIconLabels = useAppStore((s) => s.settings.showIconLabels !== false);
  const setEditMode = useAppStore((s) => s.setEditMode);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const updateFolderTitle = useAppStore((s) => s.updateFolderTitle);
  const updateBookmarkInFolder = useAppStore((s) => s.updateBookmarkInFolder);
  const reorderFolderItems = useAppStore((s) => s.reorderFolderItems);
  const moveBookmarkOutOfFolder = useAppStore((s) => s.moveBookmarkOutOfFolder);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [editingChild, setEditingChild] = useState<{
    id: string;
    data: BookmarkData;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    childId: string;
    data: BookmarkData;
  } | null>(null);

  const wheelLockRef = useRef(0);

  const isVisible = Boolean(open && folder && folderId);

  const resolveOriginRect = useCallback(
    () => getUnscaledElementOriginRect(getFolderOriginElement(originKey)) ?? originRect,
    [originKey, originRect]
  );

  const {
    panelAnchorRef,
    glassShellRef,
    contentClipRef,
    expandedContentRef,
    miniPreviewRef,
    titleRef,
    footerRef,
    backdropRef,
    isClosing,
    requestClose,
  } = useMacFolderMotion({
    open: isVisible,
    onClose,
    originRect,
    resolveOriginRect,
    getTargetRadiusPx,
    onExitStart,
  });

  const totalItems = folder?.items.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalItems / FOLDER_PAGE_SIZE));

  const pages = useMemo(() => {
    if (!folder) return [];
    const chunks: FolderData['items'][] = [];
    for (let i = 0; i < folder.items.length; i += FOLDER_PAGE_SIZE) {
      chunks.push(folder.items.slice(i, i + FOLDER_PAGE_SIZE));
    }
    return chunks.length > 0 ? chunks : [[]];
  }, [folder]);

  useEffect(() => {
    if (pageIndex >= pageCount) {
      setPageIndex(Math.max(0, pageCount - 1));
    }
  }, [pageIndex, pageCount]);

  useEffect(() => {
    if (!open) {
      setDraggingId(null);
      setPageIndex(0);
    }
  }, [open, folderId]);

  useEffect(() => {
    if (!open) return;
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingChild) {
        requestClose();
        return;
      }
      if (editingChild || pageCount <= 1) return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPageIndex((prev) => Math.min(pageCount - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPageIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, editingChild, pageCount, requestClose, registerModal, unregisterModal]);

  useEffect(() => {
    if (open && (!folder || folder.items.length <= 1)) {
      onClose();
    }
  }, [open, folder, onClose]);

  const handleGlassWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (pageCount <= 1) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 12) return;
      const now = Date.now();
      if (now - wheelLockRef.current < 260) return;
      wheelLockRef.current = now;
      if (delta > 0) {
        setPageIndex((prev) => Math.min(pageCount - 1, prev + 1));
      } else {
        setPageIndex((prev) => Math.max(0, prev - 1));
      }
    },
    [pageCount]
  );

  if (!isVisible || !folder || !folderId) return null;

  const visibleCols =
    pageCount > 1 ? FOLDER_COLS : Math.min(FOLDER_COLS, Math.max(3, folder.items.length));
  const visibleRows =
    pageCount > 1
      ? FOLDER_ROWS
      : Math.min(FOLDER_ROWS, Math.max(1, Math.ceil(folder.items.length / visibleCols)));
  const modalPadX = Math.max(16, Math.min(26, Math.round(cellSize * 0.28)));
  const modalPadTop = Math.max(16, Math.min(24, Math.round(cellSize * 0.26)));
  const modalPadBottom =
    pageCount > 1
      ? Math.max(10, Math.min(16, Math.round(cellSize * 0.16)))
      : modalPadTop;
  const maxAvailableWidth =
    typeof window !== 'undefined'
      ? Math.max(200, window.innerWidth * 0.86 - modalPadX * 2)
      : 560;
  const itemCellSize = Math.min(cellSize + gap, Math.floor(maxAvailableWidth / visibleCols));
  const pageWidth = itemCellSize * visibleCols;
  const pageHeight = itemCellSize * visibleRows;

  return (
    <>
      <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 sm:p-6">
        <div
          ref={backdropRef}
          className={`absolute inset-0 bg-black/26 backdrop-blur-[14px] ${
            isClosing ? 'pointer-events-none' : ''
          }`}
          onMouseDown={requestClose}
        />
        <div
          ref={glassShellRef}
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-[5] will-change-transform"
          style={{
            borderRadius: `${modalRadius}px`,
            background:
              'var(--glass-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.16) 100%))',
            backdropFilter: 'blur(34px) saturate(188%)',
            WebkitBackdropFilter: 'blur(34px) saturate(188%)',
            boxShadow: '0 22px 54px rgba(0, 0, 0, 0.24)',
          }}
        />
        <div
          className={`relative z-10 flex flex-col items-center max-w-[92vw] ${
            isClosing ? 'pointer-events-none' : ''
          }`}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
        >
          <input
            ref={titleRef}
            type="text"
            value={folder.title}
            onChange={(e) => updateFolderTitle(location, folderId, e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            placeholder={t.folderTitle}
            className="mb-4 w-[min(320px,80vw)] min-w-[200px] rounded-full bg-transparent px-4 py-1 text-center text-[clamp(20px,2.2vw,28px)] font-light tracking-[-0.01em] text-white outline-none transition-[background-color,box-shadow] placeholder:text-white/55 hover:bg-white/8 focus:bg-white/14 focus:ring-1 focus:ring-white/25"
            style={{ textShadow: '0 2px 14px rgba(0, 0, 0, 0.38)' }}
          />

          <div ref={panelAnchorRef} className="relative max-w-full">
            <div
              ref={contentClipRef}
              onWheel={handleGlassWheel}
              className="relative overflow-hidden"
              style={{ borderRadius: `${modalRadius}px` }}
            >
              <div
                ref={miniPreviewRef}
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 z-20"
                style={{
                  opacity: 0,
                  visibility: 'hidden',
                }}
              >
                <FolderMiniGridPreview items={folder.items} useNativeRadius />
              </div>

              <div ref={expandedContentRef}>
                <div
                  className="overflow-hidden"
                  style={{
                    paddingLeft: `${modalPadX}px`,
                    paddingRight: `${modalPadX}px`,
                    paddingTop: `${modalPadTop}px`,
                    paddingBottom: `${modalPadBottom}px`,
                  }}
                >
                  <div className="-my-2.5 overflow-hidden py-2.5" style={{ width: `${pageWidth}px` }}>
                    <div
                      className="flex transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        width: `${pageWidth * pageCount}px`,
                        transform: `translate3d(-${pageIndex * pageWidth}px, 0, 0)`,
                      }}
                    >
                      {pages.map((pageItems, pIdx) => (
                        <div
                          key={pIdx}
                          className="grid shrink-0 content-start"
                          style={{
                            width: `${pageWidth}px`,
                            minHeight: `${pageHeight}px`,
                            gridTemplateColumns: `repeat(${visibleCols}, ${itemCellSize}px)`,
                            gridAutoRows: `${itemCellSize}px`,
                          }}
                        >
                          {pageItems.map((child) => (
                            <div
                              key={child.id}
                              draggable={!editMode}
                              onDragStart={(e) => {
                                if (editMode) {
                                  e.preventDefault();
                                  return;
                                }
                                setDraggingId(child.id);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', child.id);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (draggingId && draggingId !== child.id) {
                                  reorderFolderItems(location, folderId, draggingId, child.id);
                                }
                              }}
                              onDragEnd={(e) => {
                                const rect = contentClipRef.current?.getBoundingClientRect();
                                if (
                                  rect &&
                                  (e.clientX < rect.left ||
                                    e.clientX > rect.right ||
                                    e.clientY < rect.top ||
                                    e.clientY > rect.bottom)
                                ) {
                                  const willDissolve = folder.items.length <= 2;
                                  moveBookmarkOutOfFolder(location, folderId, child.id, 'screen');
                                  if (willDissolve) {
                                    onClose();
                                  } else {
                                    requestClose();
                                  }
                                }
                                setDraggingId(null);
                              }}
                              onContextMenu={(e) => {
                                const target = e.target as HTMLElement | null;
                                if (!target?.closest('[data-icon-hitbox="true"]')) {
                                  return;
                                }
                                e.preventDefault();
                                e.stopPropagation();
                                setContextMenu({
                                  x: e.clientX,
                                  y: e.clientY,
                                  childId: child.id,
                                  data: child.data,
                                });
                              }}
                              className={`relative ${
                                draggingId === child.id ? 'opacity-40' : ''
                              } ${editMode ? 'edit-jiggle-bookmark' : ''}`}
                            >
                              <DesktopIconHoverTooltipContext.Provider
                                value={
                                  !showIconLabels && !editMode && !draggingId
                                    ? child.data.title?.trim() || undefined
                                    : undefined
                                }
                              >
                                <BookmarkWidget
                                  data={child.data}
                                  editMode={editMode}
                                  titleColor="#ffffff"
                                  onEdit={() => setEditingChild({ id: child.id, data: child.data })}
                                />
                              </DesktopIconHoverTooltipContext.Provider>

                              {editMode && (
                                <button
                                  type="button"
                                  data-widget-editmode-button="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const willDissolve = folder.items.length <= 2;
                                    removeBookmarkFromFolderWithUndo(
                                      location,
                                      folderId,
                                      child.id,
                                      child.data.title
                                    );
                                    if (willDissolve) {
                                      onClose();
                                    }
                                  }}
                                  style={{
                                    right: 'calc(50% - var(--icon-size, 56px) / 2 - 7px)',
                                    top: showIconLabels
                                      ? 'calc(50% - var(--icon-size, 56px) / 2 - (var(--icon-label-gap, 5px) + 16px) / 2 - 7px)'
                                      : 'calc(50% - var(--icon-size, 56px) / 2 - 7px)',
                                  }}
                                  className="absolute z-30 flex h-[21px] w-[21px] items-center justify-center rounded-full bg-[#e5e5ea]/90 text-[#3a3a3c] backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.24)] transition hover:bg-white cursor-pointer"
                                  aria-label="Remove"
                                >
                                  <X className="h-3 w-3 stroke-[2.6]" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {pageCount > 1 && (
                  <div className="flex items-center justify-center gap-2 pb-4">
                    {pages.map((_, idx) => {
                      const active = idx === pageIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPageIndex(idx)}
                          aria-label={`Page ${idx + 1}`}
                          aria-current={active ? 'page' : undefined}
                          className={`h-[7px] w-[7px] rounded-full transition-all duration-200 cursor-pointer ${
                            active ? 'scale-110 bg-white' : 'bg-white/38 hover:bg-white/65'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {!editMode && folder.items.length > 0 && (
            <button
              ref={footerRef}
              type="button"
              onClick={() => {
                openMultipleLinks(folder.items.map((child) => child.data.url));
                requestClose();
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/16 px-4 py-1.5 text-[12.5px] font-medium text-white/92 backdrop-blur-md transition-[background-color] hover:bg-white/24 active:scale-[0.97] cursor-pointer"
              style={{
                boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.2), 0 8px 20px rgba(0, 0, 0, 0.18)',
                textShadow: '0 1px 6px rgba(0, 0, 0, 0.24)',
              }}
            >
              <ExternalLink className="h-3.5 w-3.5 opacity-90" />
              <span>{t.folderOpenAll}</span>
              <span className="text-[11.5px] tabular-nums text-white/70">({folder.items.length})</span>
            </button>
          )}
        </div>
      </div>

      <BookmarkEditModal
        open={!!editingChild}
        initial={editingChild?.data ?? null}
        onClose={() => setEditingChild(null)}
        onSave={(updated) => {
          if (editingChild) {
            updateBookmarkInFolder(location, folderId, editingChild.id, updated);
          }
        }}
      />

      <IconContextMenu
        open={Boolean(contextMenu)}
        position={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null}
        item={
          contextMenu
            ? ({
                id: contextMenu.childId,
                position: { x: 0, y: 0, w: 1, h: 1 },
                data: contextMenu.data,
              } satisfies ScreenItem)
            : null
        }
        editMode={editMode}
        onClose={() => setContextMenu(null)}
        onEditBookmark={(targetItem) => {
          if (targetItem.data.type === 'bookmark') {
            setEditingChild({ id: targetItem.id, data: targetItem.data });
          }
        }}
        onReplaceBookmark={
          onReplaceChild
            ? (targetItem) => {
                if (targetItem.data.type === 'bookmark') {
                  onReplaceChild(targetItem.id, targetItem.data);
                }
              }
            : undefined
        }
        onMoveOutToDesktop={(targetItem) => {
          if (targetItem.data.type !== 'bookmark') return;
          const willDissolve = folder.items.length <= 2;
          moveBookmarkOutOfFolder(location, folderId, targetItem.id, 'screen');
          if (willDissolve) {
            onClose();
          } else {
            requestClose();
          }
        }}
        onToggleEditMode={() => setEditMode(!editMode)}
        onRemoveItem={(targetItem) => {
          if (targetItem.data.type !== 'bookmark') return;
          const willDissolve = folder.items.length <= 2;
          removeBookmarkFromFolderWithUndo(
            location,
            folderId,
            targetItem.id,
            targetItem.data.title
          );
          if (willDissolve) {
            onClose();
          }
        }}
      />
    </>
  );
};
