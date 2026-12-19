import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BookmarkData, FolderData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import {
  getElementOriginRect,
  getFolderOriginElement,
  type OriginRect,
} from '../../utils/originRect';
import { BookmarkWidget } from '../widgets/BookmarkWidget';
import { BookmarkEditModal } from './BookmarkEditModal';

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
  const [editingChild, setEditingChild] = useState<{
    id: string;
    data: BookmarkData;
  } | null>(null);

  const resolveOriginRect = useCallback(
    () => getElementOriginRect(getFolderOriginElement(originKey)) ?? originRect,
    [originKey, originRect]
  );

  const { dialogRef: modalBoxRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open: Boolean(open && folder && folderId),
    onClose,
    originRect,
    resolveOriginRect,
    offsetDamp: 1,
    matchOriginScale: true,
    response: 0.3,
    dampingRatio: 1.0,
    exitDurationMs: 220,
    onExitStart,
  });

  useEffect(() => {
    if (!open) return;
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingChild) requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, editingChild, requestClose, registerModal, unregisterModal]);

  // Auto-close if folder dissolved (1 item left -> store turned folder back into bookmark)
  useEffect(() => {
    if (open && (!folder || folder.items.length <= 1)) {
      onClose();
    }
  }, [open, folder, onClose]);

  useEffect(() => {
    if (!open) setDraggingId(null);
  }, [open]);

  if (!open || !folder || !folderId) return null;

  const cols = Math.min(5, Math.max(3, folder.items.length));

  return (
    <>
      <div
        ref={backdropRef}
        className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/32 backdrop-blur-[12px] p-6 ${
          isClosing ? 'pointer-events-none' : ''
        }`}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
      >
        <div
          ref={modalBoxRef}
          className="flex flex-col rounded-[5vmin] bg-white/95 text-[#363636] shadow-[0_28px_72px_rgba(0,0,0,0.28),inset_0_0_0_1px_rgba(255,255,255,0.65)] overflow-hidden max-w-[94vw] will-change-transform"
          style={{
            maxHeight: '72vh',
            width: 'auto',
          }}
        >
          {/* Exact Tabrr FolderModal header: height 12vmin, padding-top 5vmin, title 30vmin wide, font-size 3vmin */}
          <div className="flex h-[12vmin] items-center justify-center pt-[5vmin] px-8 shrink-0">
            <input
              type="text"
              value={folder.title}
              onChange={(e) => updateFolderTitle(location, folderId, e.target.value)}
              placeholder={t.folderTitle}
              className="w-[30vmin] min-w-[180px] bg-transparent text-center text-[3vmin] font-normal text-[#363636] outline-none focus:bg-[#f4f7fc] rounded-xl py-1 transition"
            />
          </div>

          <div
            className="flex-1 overflow-y-auto px-[4vmin] pb-[4vmin] pt-[2vmin]"
            style={{ maxHeight: `${cellSize * 3 + 32}px` }}
          >
            <div
              className="grid"
              style={{
                gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
                gridAutoRows: `${cellSize}px`,
              }}
            >
              {folder.items.map((child) => (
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
                    const rect = modalBoxRef.current?.getBoundingClientRect();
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
                  className={`relative ${draggingId === child.id ? 'opacity-40' : ''} ${
                    editMode ? 'edit-jiggle-bookmark' : ''
                  }`}
                >
                  <BookmarkWidget
                    data={child.data}
                    editMode={editMode}
                    titleColor="#000000"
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
                        width: '3vmin',
                        height: '3vmin',
                        right: '24%',
                        top: '10%',
                      }}
                      className="absolute z-30 flex items-center justify-center rounded-full bg-[#f7f7f7] text-[#6946ff] shadow-md cursor-pointer"
                      aria-label="Remove"
                    >
                      <X className="h-[55%] w-[55%] stroke-[2.6]" />
                    </button>
                  )}
                </div>
              ))}
            </div>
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
