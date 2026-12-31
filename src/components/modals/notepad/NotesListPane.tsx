import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronRight,
  Copy,
  FolderInput,
  LayoutGrid,
  List,
  MoreHorizontal,
  PanelLeft,
  Pin,
  RotateCcw,
  SquarePen,
  Trash2,
} from 'lucide-react';
import type { NoteFolder, NoteItem } from '../../../types';
import { useT } from '../../../i18n';
import { loadImageFromDB } from '../../../platform/storage';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../../hooks/motion/useGenieWindowManager';
import {
  DEFAULT_NOTE_FOLDER_ID,
  extractNoteSummary,
  formatListTime,
  getNoteCreatedTime,
  getNoteFolderId,
  getNoteTime,
  type FocusPane,
  type NoteListRow,
  type NoteSortMode,
  type NoteViewMode,
} from './notesUtils';

interface NotesListPaneProps {
  systemDark: boolean;
  lang: string;
  sidebarOpen: boolean;
  fullscreen: boolean;
  folderTitle: string;
  isTrashView: boolean;
  noteCount: number;
  listRows: NoteListRow[];
  filteredNotes: NoteItem[];
  activeNoteId: string | null;
  focusPane: FocusPane;
  sortMode: NoteSortMode;
  groupByDate: boolean;
  viewMode: NoteViewMode;
  hasSearchOrFilter: boolean;
  folders: NoteFolder[];
  listScrollRef?: React.RefObject<HTMLDivElement | null>;
  onCloseWindow: () => void;
  onMinimizeWindow?: () => void;
  onToggleFullscreen: () => void;
  onToggleSidebar: () => void;
  onFocusList: () => void;
  onSelectNote: (id: string) => void;
  onChangeSortMode: (mode: NoteSortMode) => void;
  onToggleGroupByDate: () => void;
  onChangeViewMode: (mode: NoteViewMode) => void;
  onNewNote: () => void;
  onTogglePinNote: (id: string) => void;
  onDuplicateNote: (id: string) => void;
  onMoveNoteToFolder: (id: string, folderId: string) => void;
  onCopyNoteText: (note: NoteItem) => void;
  onDeleteNote: (note: NoteItem) => void;
  onRestoreNote: (id: string) => void;
  onRequestEmptyTrash: () => void;
}

export const NotesListPane: React.FC<NotesListPaneProps> = ({
  systemDark,
  lang,
  sidebarOpen,
  fullscreen,
  folderTitle,
  isTrashView,
  noteCount,
  listRows,
  filteredNotes,
  activeNoteId,
  focusPane,
  sortMode,
  groupByDate,
  viewMode,
  hasSearchOrFilter,
  folders,
  listScrollRef,
  onCloseWindow,
  onMinimizeWindow,
  onToggleFullscreen,
  onToggleSidebar,
  onFocusList,
  onSelectNote,
  onChangeSortMode,
  onToggleGroupByDate,
  onChangeViewMode,
  onNewNote,
  onTogglePinNote,
  onDuplicateNote,
  onMoveNoteToFolder,
  onCopyNoteText,
  onDeleteNote,
  onRestoreNote,
  onRequestEmptyTrash,
}) => {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ note: NoteItem | null; x: number; y: number } | null>(null);
  const [moveSubmenuOpen, setMoveSubmenuOpen] = useState(false);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const toggleSidebarWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sidebarOpen) return;
    const el = toggleSidebarWrapRef.current;
    const active = document.activeElement;
    if (el && active instanceof HTMLElement && el.contains(active)) {
      active.blur();
    }
  }, [sidebarOpen]);

  const thumbEntries = useMemo(
    () =>
      filteredNotes
        .map((n) => {
          const imgAtt = (n.attachments ?? []).find((a) => a.mimeType.startsWith('image/'));
          return imgAtt ? { noteId: n.id, attId: imgAtt.id } : null;
        })
        .filter((item): item is { noteId: string; attId: string } => Boolean(item)),
    [filteredNotes]
  );

  const thumbKey = thumbEntries.map((e) => `${e.noteId}:${e.attId}`).join('|');

  useEffect(() => {
    if (thumbEntries.length === 0) {
      setThumbUrls({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      thumbEntries.map(async ({ noteId, attId }) => {
        const url = await loadImageFromDB(attId);
        return [noteId, url] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [noteId, url] of pairs) {
        if (url) next[noteId] = url;
      }
      setThumbUrls(next);
    });
    return () => {
      cancelled = true;
    };
  }, [thumbKey]);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onDismissTransients = () => setMenuOpen(false);
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!ctxMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
        setCtxMenu(null);
        setMoveSubmenuOpen(false);
      }
    };
    const onDismissTransients = () => {
      setCtxMenu(null);
      setMoveSubmenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    };
  }, [ctxMenu]);

  const accentColor = systemDark ? '#ffcc00' : '#ffb340';
  const countText =
    noteCount === 1
      ? t.notepadCountSingular
      : t.notepadCountPlural.replace('{count}', String(noteCount));

  const iconBtnClass = systemDark
    ? 'text-white/75 hover:bg-white/[0.1] hover:text-white/95'
    : 'text-black/62 hover:bg-black/[0.06] hover:text-black/88';

  const groupRuleClass = systemDark ? 'bg-white/[0.07]' : 'bg-black/[0.05]';
  const rowRuleClass = systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]';

  const getDisplayTime = (note: NoteItem) =>
    sortMode === 'created' ? getNoteCreatedTime(note) : getNoteTime(note);

  const renderNoteItemRow = (note: NoteItem, showDivider: boolean) => {
    const isActive = note.id === activeNoteId;
    const isFocusedSelected = isActive && focusPane === 'list';
    const summary = extractNoteSummary(
      note.text,
      t.untitledNote,
      t.notepadNoAdditionalText
    );
    const shortDate = formatListTime(
      getDisplayTime(note),
      lang,
      t.notepadGroupYesterday
    );

    const selectedBg = isFocusedSelected
      ? systemDark
        ? 'bg-[#a97d4f]'
        : 'bg-[#f7f6af]'
      : isActive
      ? systemDark
        ? 'bg-white/[0.13]'
        : 'bg-black/[0.08]'
      : systemDark
      ? 'hover:bg-white/[0.05]'
      : 'hover:bg-black/[0.035]';

    const titleColor = isFocusedSelected
      ? systemDark
        ? 'text-white/[0.98]'
        : 'text-black/[0.88]'
      : systemDark
      ? 'text-white/[0.90]'
      : 'text-[#1c1c1e]';

    const dateColor = isFocusedSelected
      ? systemDark
        ? 'text-white/[0.92]'
        : 'text-black/[0.82]'
      : systemDark
      ? 'text-white/[0.70]'
      : 'text-black/[0.64]';

    const previewColor = isFocusedSelected
      ? systemDark
        ? 'text-white/[0.70]'
        : 'text-black/[0.54]'
      : systemDark
      ? 'text-white/[0.48]'
      : 'text-black/[0.48]';

    return (
      <div
        key={note.id}
        className="relative"
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelectNote(note.id);
          onFocusList();
          setMoveSubmenuOpen(false);
          setCtxMenu({ note, x: e.clientX, y: e.clientY });
        }}
      >
        <button
          type="button"
          onClick={() => {
            onSelectNote(note.id);
            onFocusList();
            setMenuOpen(false);
          }}
          className={`flex w-full items-center justify-between gap-2.5 rounded-[11px] px-3.5 py-[9.5px] text-left transition-colors cursor-pointer ${selectedBg}`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {note.pinned && !isTrashView && (
                <Pin
                  className="h-3 w-3 shrink-0"
                  style={{ color: isFocusedSelected ? undefined : accentColor }}
                />
              )}
              <div className={`truncate text-[13px] font-semibold leading-[1.3] ${titleColor}`}>
                {summary.title}
              </div>
            </div>
            <div className="mt-[2px] flex items-center gap-1.5 text-[11.5px] leading-[1.35]">
              {shortDate && (
                <span className={`shrink-0 tabular-nums ${dateColor}`}>{shortDate}</span>
              )}
              <span className={`truncate ${previewColor}`}>
                {summary.preview === t.notepadNoAdditionalText && (note.attachments?.length ?? 0) > 0
                  ? lang === 'zh-CN'
                    ? `${note.attachments!.length}个附件`
                    : note.attachments!.length === 1
                    ? '1 attachment'
                    : `${note.attachments!.length} attachments`
                  : summary.preview}
              </span>
            </div>
          </div>
          {thumbUrls[note.id] && (
            <img
              src={thumbUrls[note.id]}
              alt=""
              className="h-9 w-9 shrink-0 rounded-[7px] object-cover ring-1 ring-black/[0.08]"
            />
          )}
        </button>
        {showDivider && (
          <div className={`pointer-events-none mx-3.5 h-px ${rowRuleClass}`} />
        )}
      </div>
    );
  };

  return (
    <section
      className={`relative flex shrink-0 flex-col border-r ${
        systemDark
          ? 'border-white/[0.07] bg-[#242426]'
          : 'border-black/[0.055] bg-white'
      } ${
        fullscreen
          ? viewMode === 'gallery'
            ? 'w-[340px]'
            : 'w-[280px]'
          : viewMode === 'gallery'
          ? 'w-[clamp(260px,33%,320px)]'
          : 'w-[clamp(220px,28%,272px)]'
      }`}
      onMouseDown={onFocusList}
    >
      <header className="flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 select-none">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            ref={toggleSidebarWrapRef}
            style={{ width: !sidebarOpen ? '92px' : '0px' }}
            className={`flex shrink-0 items-center justify-end gap-2 overflow-hidden transition-[width,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              !sidebarOpen ? 'pl-[64px] opacity-100 pointer-events-auto' : 'pl-0 opacity-0 pointer-events-none -mr-2.5'
            }`}
            inert={sidebarOpen || undefined}
          >
            <button
              type="button"
              onClick={onToggleSidebar}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${iconBtnClass}`}
              aria-label={t.notepadToggleSidebar}
              title={t.notepadToggleSidebar}
            >
              <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
            </button>
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13.5px] font-semibold">{folderTitle}</div>
            <div
              className={`truncate text-[11px] tabular-nums ${
                systemDark ? 'text-white/46' : 'text-black/44'
              }`}
            >
              {countText}
            </div>
          </div>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
              systemDark
                ? 'bg-[#2c2c2e] text-white/85 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)] hover:bg-white/[0.14]'
                : 'bg-white text-[#1c1c1e]/82 ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)] hover:bg-black/[0.03]'
            }`}
            aria-label={t.notepadMore}
            title={t.notepadMore}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div
              className={`absolute right-0 top-full z-30 mt-1 min-w-[172px] rounded-[10px] border p-1 shadow-xl ${
                systemDark
                  ? 'border-white/[0.12] bg-[#2c2c2e] text-white/90'
                  : 'border-black/[0.08] bg-white text-[#1c1c1e]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onChangeViewMode(viewMode === 'gallery' ? 'list' : 'gallery');
                  setMenuOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                {viewMode === 'gallery' ? (
                  <>
                    <List className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadListView}</span>
                  </>
                ) : (
                  <>
                    <LayoutGrid className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadGalleryView}</span>
                  </>
                )}
              </button>

              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
              <div
                className={`px-2.5 py-1 text-[10.5px] font-semibold ${
                  systemDark ? 'text-white/40' : 'text-black/42'
                }`}
              >
                {t.notepadSortLabel}
              </div>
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
                    setMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <span>{label}</span>
                  {sortMode === mode && (
                    <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />
                  )}
                </button>
              ))}

              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
              <button
                type="button"
                onClick={() => {
                  onToggleGroupByDate();
                  setMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <span>{t.notepadGroupByDate}</span>
                {groupByDate && <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />}
              </button>

              {isTrashView && noteCount > 0 && (
                <>
                  <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onRequestEmptyTrash();
                    }}
                    className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] font-medium cursor-pointer ${
                      systemDark
                        ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                        : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.notepadEmptyTrash}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <div
        ref={listScrollRef}
        className="flex-1 overflow-y-auto px-2 pb-3"
        onContextMenu={(e) => {
          e.preventDefault();
          onFocusList();
          setMoveSubmenuOpen(false);
          setCtxMenu({ note: null, x: e.clientX, y: e.clientY });
        }}
      >
        {filteredNotes.length === 0 ? (
          <div
            className={`flex h-full items-center justify-center text-[13px] ${
              systemDark ? 'text-white/32' : 'text-black/30'
            }`}
          >
            {hasSearchOrFilter ? t.notepadNoResults : t.notepadNoNotes}
          </div>
        ) : viewMode === 'gallery' ? (
          <div className="grid grid-cols-2 gap-2 pt-1.5 px-1">
            {filteredNotes.map((note) => {
              const isActive = note.id === activeNoteId;
              const isFocusedSelected = isActive && focusPane === 'list';
              const summary = extractNoteSummary(
                note.text,
                t.untitledNote,
                t.notepadNoAdditionalText
              );
              const shortDate = formatListTime(
                getDisplayTime(note),
                lang,
                t.notepadGroupYesterday
              );
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => {
                    onSelectNote(note.id);
                    onFocusList();
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectNote(note.id);
                    onFocusList();
                    setMoveSubmenuOpen(false);
                    setCtxMenu({ note, x: e.clientX, y: e.clientY });
                  }}
                  className={`flex h-[112px] flex-col rounded-[10px] border p-2.5 text-left transition cursor-pointer ${
                    isFocusedSelected
                      ? systemDark
                        ? 'border-[#ffcc00]/75 bg-[#a97d4f]/35'
                        : 'border-[#ffb340] bg-[#ffe0ab]'
                      : isActive
                      ? systemDark
                        ? 'border-white/[0.16] bg-white/[0.1]'
                        : 'border-black/[0.12] bg-black/[0.05]'
                      : systemDark
                      ? 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
                      : 'border-black/[0.07] bg-[#ffffff] hover:bg-[#f2f2f7]'
                  }`}
                >
                  <div
                    className={`line-clamp-3 flex-1 text-[11px] leading-[1.45] ${
                      systemDark ? 'text-white/70' : 'text-black/62'
                    }`}
                  >
                    {summary.preview}
                  </div>
                  <div
                    className={`mt-1.5 pt-1.5 border-t ${
                      systemDark ? 'border-white/[0.07]' : 'border-black/[0.05]'
                    }`}
                  >
                    <div className="truncate text-[11.5px] font-semibold leading-tight">
                      {summary.title}
                    </div>
                    <div
                      className={`mt-0.5 text-[10px] tabular-nums ${
                        systemDark ? 'text-white/44' : 'text-black/42'
                      }`}
                    >
                      {shortDate}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          listRows.map((row, idx) => {
            if (row.type === 'header') {
              return (
                <div key={row.key} className={idx === 0 ? 'pt-1' : 'pt-3.5'}>
                  <div className="flex items-center gap-1.5 px-3 pb-1.5">
                    {row.pinnedHeader && (
                      <Pin
                        className="h-3 w-3 shrink-0"
                        style={{
                          color: systemDark ? 'rgba(255,255,255,0.52)' : 'rgba(0,0,0,0.48)',
                        }}
                      />
                    )}
                    <span
                      className={`text-[12.5px] font-bold tracking-[-0.01em] ${
                        systemDark ? 'text-white/88' : 'text-[#1c1c1e]'
                      }`}
                    >
                      {row.label}
                    </span>
                  </div>
                  <div className={`mx-1.5 mb-1 h-px ${groupRuleClass}`} />
                </div>
              );
            }

            const note = row.note!;
            const isActive = note.id === activeNoteId;
            const nextRow = listRows[idx + 1];
            const nextIsActive = nextRow?.type === 'note' && nextRow.note?.id === activeNoteId;
            const nextIsHeader = !nextRow || nextRow.type === 'header';
            const showDivider = !isActive && !nextIsActive && !nextIsHeader;
            return renderNoteItemRow(note, showDivider);
          })
        )}
      </div>

      {ctxMenu && createPortal(
        <div
          ref={ctxMenuRef}
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 200),
            top: Math.min(ctxMenu.y, window.innerHeight - 260),
          }}
          className={`fixed z-[10050] min-w-[176px] rounded-[10px] border p-1 shadow-xl ${
            systemDark
              ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
              : 'border-black/[0.08] bg-white text-[#1c1c1e]'
          }`}
        >
          {!ctxMenu.note ? (
            <>
              {!isTrashView && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCtxMenu(null);
                      onNewNote();
                    }}
                    className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <SquarePen className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.newNote}</span>
                  </button>
                  <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  onChangeViewMode(viewMode === 'gallery' ? 'list' : 'gallery');
                  setCtxMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                {viewMode === 'gallery' ? (
                  <>
                    <List className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadListView}</span>
                  </>
                ) : (
                  <>
                    <LayoutGrid className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadGalleryView}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleGroupByDate();
                  setCtxMenu(null);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <span>{t.notepadGroupByDate}</span>
                {groupByDate && <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />}
              </button>
            </>
          ) : isTrashView ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const id = ctxMenu.note!.id;
                  setCtxMenu(null);
                  onRestoreNote(id);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 opacity-75" />
                <span>{t.notepadRestoreNote}</span>
              </button>
              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.note!;
                  setCtxMenu(null);
                  onDeleteNote(target);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark
                    ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                    : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.notepadDeletePermanently}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  const id = ctxMenu.note!.id;
                  setCtxMenu(null);
                  onTogglePinNote(id);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <Pin className="h-3.5 w-3.5 opacity-75" />
                <span>{ctxMenu.note!.pinned ? t.notepadUnpinInList : t.notepadPinInList}</span>
              </button>
              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  onNewNote();
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <SquarePen className="h-3.5 w-3.5 opacity-75" />
                <span>{t.newNote}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = ctxMenu.note!.id;
                  setCtxMenu(null);
                  onDuplicateNote(id);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <Copy className="h-3.5 w-3.5 opacity-75" />
                <span>{t.notepadDuplicate}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.note!;
                  setCtxMenu(null);
                  onCopyNoteText(target);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <Copy className="h-3.5 w-3.5 opacity-75" />
                <span>{t.notepadCopyNote}</span>
              </button>

              <div
                className="relative"
                onMouseEnter={() => setMoveSubmenuOpen(true)}
                onMouseLeave={() => setMoveSubmenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setMoveSubmenuOpen((v) => !v)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <FolderInput className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadMoveTo}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 opacity-55" />
                </button>
                {moveSubmenuOpen && (
                  <div
                    className={`absolute left-full top-0 ml-1 min-w-[140px] rounded-[10px] border p-1 shadow-xl ${
                      systemDark
                        ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                        : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                    }`}
                  >
                    {[
                      { id: DEFAULT_NOTE_FOLDER_ID, name: t.notepadDefaultFolder },
                      ...folders.map((f) => ({ id: f.id, name: f.name })),
                    ].map((folder) => {
                      const isCurrent = getNoteFolderId(ctxMenu.note!) === folder.id;
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => {
                            const id = ctxMenu.note!.id;
                            setCtxMenu(null);
                            setMoveSubmenuOpen(false);
                            onMoveNoteToFolder(id, folder.id);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                            systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                          }`}
                        >
                          <span className="truncate">{folder.name}</span>
                          {isCurrent && (
                            <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accentColor }} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.note!;
                  setCtxMenu(null);
                  onDeleteNote(target);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark
                    ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                    : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.delete}</span>
              </button>
            </>
          )}
        </div>,
        document.body
      )}
    </section>
  );
};
