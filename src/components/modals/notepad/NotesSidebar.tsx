import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronRight,
  Folder,
  FolderPlus,
  PanelLeft,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { NoteFolder } from '../../../types';
import { useT } from '../../../i18n';
import { MacTrafficLights } from '../../ui/Modal';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../../hooks/motion/useGenieWindowManager';
import {
  ALL_NOTES_FOLDER_ID,
  DEFAULT_NOTE_FOLDER_ID,
  TRASH_FOLDER_ID,
  type NoteSortMode,
} from './notesUtils';

interface NotesSidebarProps {
  open: boolean;
  systemDark: boolean;
  fullscreen: boolean;
  folders: NoteFolder[];
  selectedFolderId: string;
  sortMode: NoteSortMode;
  groupByDate: boolean;
  counts: {
    all: number;
    defaultFolder: number;
    trash: number;
    byFolder: Record<string, number>;
  };
  onCloseWindow: () => void;
  onMinimizeWindow?: () => void;
  onToggleFullscreen: () => void;
  onToggleSidebar: () => void;
  onSelectFolder: (folderId: string) => void;
  onChangeSortMode: (mode: NoteSortMode) => void;
  onToggleGroupByDate: () => void;
  onAddFolder: (name: string) => string;
  onRenameFolder: (id: string, name: string) => void;
  onRequestDeleteFolder: (folder: NoteFolder) => void;
}

export const NotesSidebar: React.FC<NotesSidebarProps> = ({
  open,
  systemDark,
  fullscreen,
  folders,
  selectedFolderId,
  sortMode,
  groupByDate,
  counts,
  onCloseWindow,
  onMinimizeWindow,
  onToggleFullscreen,
  onToggleSidebar,
  onSelectFolder,
  onChangeSortMode,
  onToggleGroupByDate,
  onAddFolder,
  onRenameFolder,
  onRequestDeleteFolder,
}) => {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [sortSubmenuOpen, setSortSubmenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    folder: NoteFolder | null;
    kind: 'all' | 'default' | 'custom' | 'empty';
    x: number;
    y: number;
  } | null>(null);

  const createInputRef = useRef<HTMLInputElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (creating) {
      window.setTimeout(() => createInputRef.current?.focus(), 0);
    }
  }, [creating]);

  useEffect(() => {
    if (editingFolderId) {
      window.setTimeout(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      }, 0);
    }
  }, [editingFolderId]);

  useEffect(() => {
    if (!contextMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onDismissTransients = () => {
      setSortSubmenuOpen(false);
      setContextMenu(null);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    };
  }, [contextMenu]);

  const accentColor = systemDark ? '#ffcc0a' : '#d49400';

  const commitCreate = () => {
    const trimmed = newFolderName.trim();
    if (trimmed) {
      const id = onAddFolder(trimmed);
      if (id) onSelectFolder(id);
    }
    setCreating(false);
    setNewFolderName('');
  };

  const commitRename = () => {
    if (editingFolderId) {
      const trimmed = editingFolderName.trim();
      if (trimmed) onRenameFolder(editingFolderId, trimmed);
    }
    setEditingFolderId(null);
    setEditingFolderName('');
  };

  const iconBtnClass = systemDark
    ? 'text-white/70 hover:bg-white/[0.1] hover:text-white/95'
    : 'text-black/58 hover:bg-black/[0.06] hover:text-black/85';

  const renderFolderRow = (
    id: string,
    label: string,
    count: number,
    icon: React.ReactNode,
    options?: {
      customFolder?: NoteFolder;
      isTrash?: boolean;
    }
  ) => {
    const active = selectedFolderId === id;
    const isEditing = options?.customFolder && editingFolderId === options.customFolder.id;

    return (
      <div
        key={id}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setSortSubmenuOpen(false);
          if (options?.customFolder) {
            setContextMenu({ folder: options.customFolder, kind: 'custom', x: e.clientX, y: e.clientY });
          } else if (id === ALL_NOTES_FOLDER_ID) {
            setContextMenu({ folder: null, kind: 'all', x: e.clientX, y: e.clientY });
          } else if (id === DEFAULT_NOTE_FOLDER_ID) {
            setContextMenu({ folder: null, kind: 'default', x: e.clientX, y: e.clientY });
          } else {
            setContextMenu({ folder: null, kind: 'empty', x: e.clientX, y: e.clientY });
          }
        }}
      >
        {isEditing ? (
          <div
            className={`flex items-center gap-2 rounded-[8px] px-2.5 py-[6px] ${
              systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.06]'
            }`}
          >
            <span style={{ color: accentColor }}>{icon}</span>
            <input
              ref={editInputRef}
              type="text"
              value={editingFolderName}
              onChange={(e) => setEditingFolderName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') {
                  setEditingFolderId(null);
                  setEditingFolderName('');
                }
              }}
              className={`min-w-0 flex-1 bg-transparent text-[12.5px] outline-none ${
                systemDark ? 'text-white/95' : 'text-[#1d1d1f]'
              }`}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onSelectFolder(id)}
            className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-[6.5px] text-left transition-colors cursor-pointer ${
              active
                ? systemDark
                  ? 'bg-white/[0.13] text-white/95'
                  : 'bg-black/[0.075] text-[#1d1d1f]'
                : systemDark
                ? 'text-white/82 hover:bg-white/[0.06]'
                : 'text-[#1d1d1f]/82 hover:bg-black/[0.04]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="shrink-0"
                style={{
                  color: active
                    ? options?.isTrash
                      ? systemDark
                        ? '#ff6961'
                        : '#d70015'
                      : accentColor
                    : systemDark
                    ? 'rgba(255,255,255,0.56)'
                    : 'rgba(0,0,0,0.48)',
                }}
              >
                {icon}
              </span>
              <span
                className={`truncate text-[12.5px] ${active ? 'font-semibold' : 'font-normal'}`}
              >
                {label}
              </span>
            </div>
            <span
              className={`shrink-0 text-[11.5px] tabular-nums ${
                systemDark ? 'text-white/44' : 'text-black/40'
              }`}
            >
              {count}
            </span>
          </button>
        )}
      </div>
    );
  };

  const sidebarWidth = fullscreen ? '228px' : '212px';

  return (
    <div
      style={{
        width: open ? sidebarWidth : '0px',
      }}
      className={`shrink-0 overflow-hidden transition-[width,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      aria-hidden={!open}
    >
      <aside
        style={{ width: sidebarWidth }}
        className={`relative flex h-full shrink-0 flex-col select-none border-r transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'translate-x-0' : '-translate-x-3'
        } ${
          systemDark
            ? 'border-white/[0.07] bg-[#252629]'
            : 'border-black/[0.055] bg-[#f5f5f7]'
        }`}
      >
      <header className="flex h-[52px] shrink-0 items-center justify-between gap-2 px-3">
        <MacTrafficLights
          variant={systemDark ? 'dark' : 'light'}
          onClose={onCloseWindow}
          onMinimize={onMinimizeWindow}
          onToggleFullscreen={onToggleFullscreen}
          fullscreen={fullscreen}
        />
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setNewFolderName('');
              setCreating(true);
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${iconBtnClass}`}
            aria-label={t.notepadNewFolder}
            title={t.notepadNewFolder}
          >
            <FolderPlus className="h-[15px] w-[15px] stroke-[1.75]" />
          </button>
          <button
            type="button"
            onClick={onToggleSidebar}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${iconBtnClass}`}
            aria-label={t.notepadToggleSidebar}
            title={t.notepadToggleSidebar}
          >
            <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
          </button>
        </div>
      </header>

      <div
        className="flex-1 overflow-y-auto px-2 pb-3 pt-1.5"
        onContextMenu={(e) => {
          e.preventDefault();
          setSortSubmenuOpen(false);
          setContextMenu({ folder: null, kind: 'empty', x: e.clientX, y: e.clientY });
        }}
      >
        <div className="space-y-0.5">
          {renderFolderRow(
            ALL_NOTES_FOLDER_ID,
            t.notepadAllNotes,
            counts.all,
            <Folder className="h-[14.5px] w-[14.5px] stroke-[1.8]" />
          )}
          {renderFolderRow(
            DEFAULT_NOTE_FOLDER_ID,
            t.notepadDefaultFolder,
            counts.defaultFolder,
            <Folder className="h-[14.5px] w-[14.5px] stroke-[1.8]" />
          )}
          {folders.map((folder) =>
            renderFolderRow(
              folder.id,
              folder.name,
              counts.byFolder[folder.id] ?? 0,
              <Folder className="h-[14.5px] w-[14.5px] stroke-[1.8]" />,
              { customFolder: folder }
            )
          )}
          {creating && (
            <div
              className={`flex items-center gap-2 rounded-[8px] px-2.5 py-[6px] ${
                systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.06]'
              }`}
            >
              <Folder className="h-[14.5px] w-[14.5px] shrink-0 stroke-[1.8]" style={{ color: accentColor }} />
              <input
                ref={createInputRef}
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onBlur={commitCreate}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitCreate();
                  if (e.key === 'Escape') {
                    setCreating(false);
                    setNewFolderName('');
                  }
                }}
                placeholder={t.notepadFolderPlaceholder}
                className={`min-w-0 flex-1 bg-transparent text-[12.5px] outline-none ${
                  systemDark
                    ? 'text-white/95 placeholder:text-white/36'
                    : 'text-[#1d1d1f] placeholder:text-black/34'
                }`}
              />
            </div>
          )}
        </div>

        {counts.trash > 0 && (
          <div
            className={`mt-3 pt-2 border-t ${
              systemDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
            }`}
          >
            {renderFolderRow(
              TRASH_FOLDER_ID,
              t.notepadRecentlyDeleted,
              counts.trash,
              <Trash2 className="h-[14px] w-[14px] stroke-[1.8]" />,
              { isTrash: true }
            )}
          </div>
        )}
      </div>

      {contextMenu && createPortal(
        <div
          ref={menuRef}
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 200),
            top: Math.min(contextMenu.y, window.innerHeight - 220),
          }}
          className={`fixed z-[10050] min-w-[168px] rounded-[11px] border p-1 shadow-xl ${
            systemDark
              ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
              : 'border-black/[0.08] bg-white text-[#1d1d1f]'
          }`}
        >
          {contextMenu.kind === 'custom' && contextMenu.folder && (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.folder!;
                  setEditingFolderId(target.id);
                  setEditingFolderName(target.name);
                  setContextMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <Pencil className="h-3.5 w-3.5 opacity-75" />
                <span>{t.notepadRenameFolder}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.folder!;
                  setContextMenu(null);
                  onRequestDeleteFolder(target);
                }}
                className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark
                    ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                    : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.notepadDeleteFolder}</span>
              </button>
              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
            </>
          )}
          {contextMenu.kind !== 'default' && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                setNewFolderName('');
                setCreating(true);
              }}
              className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
              }`}
            >
              <FolderPlus className="h-3.5 w-3.5 opacity-75" />
              <span>{t.notepadNewFolder}</span>
            </button>
          )}

          {contextMenu.kind !== 'all' && (
            <>
              <div
                className="relative"
                onMouseEnter={() => setSortSubmenuOpen(true)}
                onMouseLeave={() => setSortSubmenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setSortSubmenuOpen((v) => !v)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <span>{t.notepadSortLabel}</span>
                  <ChevronRight className="h-3.5 w-3.5 opacity-55" />
                </button>
                {sortSubmenuOpen && (
                  <div
                    className={`absolute left-full top-0 ml-1 min-w-[144px] rounded-[11px] border p-1 shadow-xl ${
                      systemDark
                        ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                        : 'border-black/[0.08] bg-white text-[#1d1d1f]'
                    }`}
                  >
                    {(
                      [
                        ['modified', t.notepadSortModified],
                        ['created', t.notepadSortCreated],
                        ['title', t.notepadSortTitle],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          onChangeSortMode(mode);
                          setSortSubmenuOpen(false);
                          setContextMenu(null);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                          systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                        }`}
                      >
                        <span>{label}</span>
                        {sortMode === mode && (
                          <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onToggleGroupByDate();
                  setContextMenu(null);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <span>{t.notepadGroupByDate}</span>
                {groupByDate && <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />}
              </button>
            </>
          )}
        </div>,
        document.body
      )}
      </aside>
    </div>
  );
};
