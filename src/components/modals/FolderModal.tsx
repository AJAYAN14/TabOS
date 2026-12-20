import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { BookmarkData, FolderData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import {
  getElementOriginRect,
  getFolderOriginElement,
  type OriginRect,
} from '../../utils/originRect';
import { BookmarkWidget } from '../widgets/BookmarkWidget';
import { BookmarkEditModal } from './BookmarkEditModal';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const FOLDER_COLS = 4;
const FOLDER_ROWS = 3;
const FOLDER_PAGE_SIZE = FOLDER_COLS * FOLDER_ROWS;
const FOLDER_GLASS_BORDER = {
  width: 1,
  color: 'rgba(255, 255, 255, 0.34)',
} as const;

const getFolderModalSquircleRadius = () =>
  Math.max(28, Math.min(44, getViewportVminPx(4.2)));

interface FolderModalProps {
  open: boolean;
  location: 'grid' | 'dock';
  folderId: string | null;
  folder: FolderData | null;
  originKey?: string | null;
  originRect?: OriginRect | null;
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
  onExitStart,
  onClose,
}) => {
  const t = useT();
  const { cellSize } = useGridMetrics();
  const editMode = useAppStore((s) => s.editMode);
  const setEditMode = useAppStore((s) => s.setEditMode);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const updateFolderTitle = useAppStore((s) => s.updateFolderTitle);
  const updateBookmarkInFolder = useAppStore((s) => s.updateBookmarkInFolder);
  const removeBookmarkFromFolder = useAppStore((s) => s.removeBookmarkFromFolder);
  const reorderFolderItems = useAppStore((s) => s.reorderFolderItems);
  const moveBookmarkOutOfFolder = useAppStore((s) => s.moveBookmarkOutOfFolder);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [editingChild, setEditingChild] = useState<{
    id: string;
    data: BookmarkData;
  } | null>(null);

  const folderGlassRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef(0);

  const isVisible = Boolean(open && folder && folderId);

  useSquircle(folderGlassRef, {
    radius: getFolderModalSquircleRadius,
    enabled: isVisible,
  });
  const folderBorderRef = useSquircle<HTMLDivElement>(null, {
    radius: getFolderModalSquircleRadius,
    border: FOLDER_GLASS_BORDER,
    enabled: isVisible,
  });

  const resolveOriginRect = useCallback(
    () => getElementOriginRect(getFolderOriginElement(originKey)) ?? originRect,
    [originKey, originRect]
  );

  const { dialogRef: modalBoxRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open: isVisible,
    onClose,
    originRect,
    resolveOriginRect,
    offsetDamp: 1,
    matchOriginScale: true,
    animateOpacity: false,
    response: 0.3,
    dampingRatio: 1.0,
    exitDurationMs: 220,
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
  const maxAvailableWidth =
    typeof window !== 'undefined' ? Math.max(260, window.innerWidth * 0.86 - 56) : 560;
  const itemCellSize = Math.min(cellSize, Math.floor(maxAvailableWidth / visibleCols));
  const pageWidth = itemCellSize * visibleCols;
  const pageHeight = itemCellSize * visibleRows;

  return (
    <>
      <div className="fixed inset-0 z-[10000] flex items-center justify-center p-6">
        <div
          ref={backdropRef}
          className={`absolute inset-0 bg-black/28 backdrop-blur-[16px] ${
            isClosing ? 'pointer-events-none' : ''
          }`}
          onMouseDown={requestClose}
        />
        <div
          ref={modalBoxRef}
          className={`relative z-10 flex flex-col items-center max-w-[92vw] will-change-transform ${
            isClosing ? 'pointer-events-none' : ''
          }`}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
        >
          <input
            type="text"
            value={folder.title}
            onChange={(e) => updateFolderTitle(location, folderId, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            placeholder={t.folderTitle}
            className="mb-[2.4vmin] w-[36vmin] min-w-[200px] max-w-[80vw] rounded-full bg-transparent px-4 py-1 text-center text-[3.2vmin] font-light tracking-[-0.01em] text-white outline-none transition placeholder:text-white/55 hover:bg-white/8 focus:bg-white/14 focus:ring-1 focus:ring-white/25"
            style={{ textShadow: '0 2px 14px rgba(0, 0, 0, 0.38)' }}
          />

          <div className="relative max-w-full">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                borderRadius: '4.2vmin',
                boxShadow: '0 28px 64px rgba(0, 0, 0, 0.34)',
              }}
            />
            <div
              ref={folderGlassRef}
              onWheel={handleGlassWheel}
              className="relative overflow-hidden"
              style={{
                borderRadius: '4.2vmin',
                background:
                  'var(--glass-bg, linear-gradient(155deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.16) 100%))',
                backdropFilter: 'blur(38px) saturate(190%)',
                WebkitBackdropFilter: 'blur(38px) saturate(190%)',
                boxShadow: 'inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.4))',
              }}
            >
              <div
                className="overflow-hidden px-[3vmin] pt-[2.8vmin]"
                style={{
                  paddingBottom: pageCount > 1 ? '1.6vmin' : '2.8vmin',
                }}
              >
                <div className="overflow-hidden" style={{ width: `${pageWidth}px` }}>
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
                              const rect = folderGlassRef.current?.getBoundingClientRect();
                              if (
                                rect &&
                                (e.clientX < rect.left ||
                                  e.clientX > rect.right ||
                                  e.clientY < rect.top ||
                                  e.clientY > rect.bottom)
                              ) {
                                moveBookmarkOutOfFolder(location, folderId, child.id, 'screen');
                                onClose();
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
                              setEditMode(true);
                            }}
                            className={`relative [&_span]:[text-shadow:var(--glass-text-shadow,0_1px_5px_rgba(0,0,0,0.45))] ${
                              draggingId === child.id ? 'opacity-40' : ''
                            } ${editMode ? 'edit-jiggle-bookmark' : ''}`}
                          >
                            <BookmarkWidget
                              data={child.data}
                              editMode={editMode}
                              titleColor="#ffffff"
                              onEdit={() => setEditingChild({ id: child.id, data: child.data })}
                            />

                            {editMode && (
                              <button
                                type="button"
                                data-widget-editmode-button="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeBookmarkFromFolder(location, folderId, child.id);
                                }}
                                style={{
                                  width: '2.6vmin',
                                  height: '2.6vmin',
                                  right: '24%',
                                  top: '10%',
                                }}
                                className="absolute z-30 flex items-center justify-center rounded-full border border-white/50 bg-[#e5e5ea]/90 text-[#3a3a3c] backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.24)] transition hover:bg-white cursor-pointer"
                                aria-label="Remove"
                              >
                                <X className="h-[54%] w-[54%] stroke-[2.6]" />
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
                <div className="flex items-center justify-center gap-2 pb-[2vmin]">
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
            <div
              ref={folderBorderRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10"
            />
          </div>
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
    </>
  );
};
