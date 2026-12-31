import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NoteFolder, NoteItem, NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls } from '../ui/Modal';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getNotepadModalRadius = () => getViewportVminPx(3);
import { NotesSidebar } from './notepad/NotesSidebar';
import { NotesListPane } from './notepad/NotesListPane';
import { NotesEditorPane } from './notepad/NotesEditorPane';
import {
  ALL_NOTES_FOLDER_ID,
  DEFAULT_NOTE_FOLDER_ID,
  TRASH_FOLDER_ID,
  extractNoteSummary,
  getNoteCreatedTime,
  getNoteFolderId,
  getNoteTime,
  isNoteDeleted,
  noteHasAttachment,
  noteHasChecklist,
  noteHasTable,
  resolveDateGroupLabel,
  type FocusPane,
  type NoteFilterTag,
  type NoteListRow,
  type NoteSortMode,
  type NoteViewMode,
} from './notepad/notesUtils';

interface NotepadModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  pendingNoteId?: string | null;
  onConsumePendingNoteId?: () => void;
  widgetData?: NotepadWidgetData | null;
  onUpdateWidget?: (patch: Partial<NotepadWidgetData>) => void;
  onOpenAiSettings?: () => void;
  onSendToAiAssistant?: (prompt: string) => void;
  onClose: () => void;
}

type ConfirmAction =
  | { kind: 'permanentDelete'; note: NoteItem }
  | { kind: 'deleteFolder'; folder: NoteFolder }
  | { kind: 'emptyTrash' };

export const NotepadModal: React.FC<NotepadModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  pendingNoteId = null,
  onConsumePendingNoteId,
  widgetData,
  onUpdateWidget,
  onOpenAiSettings,
  onSendToAiAssistant,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();

  const notes = useAppStore((s) => s.notes);
  const noteFolders = useAppStore((s) => s.noteFolders);
  const addNote = useAppStore((s) => s.addNote);
  const editNote = useAppStore((s) => s.editNote);
  const toggleNotePin = useAppStore((s) => s.toggleNotePin);
  const duplicateNote = useAppStore((s) => s.duplicateNote);
  const moveNoteToFolder = useAppStore((s) => s.moveNoteToFolder);
  const softDeleteNote = useAppStore((s) => s.softDeleteNote);
  const restoreDeletedNote = useAppStore((s) => s.restoreDeletedNote);
  const permanentlyDeleteNote = useAppStore((s) => s.permanentlyDeleteNote);
  const emptyTrashNotes = useAppStore((s) => s.emptyTrashNotes);
  const addNoteFolder = useAppStore((s) => s.addNoteFolder);
  const renameNoteFolder = useAppStore((s) => s.renameNoteFolder);
  const removeNoteFolder = useAppStore((s) => s.removeNoteFolder);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(DEFAULT_NOTE_FOLDER_ID);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTag, setFilterTag] = useState<NoteFilterTag | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [sortMode, setSortMode] = useState<NoteSortMode>('modified');
  const [groupByDate, setGroupByDate] = useState(true);
  const [viewMode, setViewMode] = useState<NoteViewMode>('list');
  const [focusPane, setFocusPane] = useState<FocusPane>('list');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [copied, setCopied] = useState(false);
  const [checklistSignal, setChecklistSignal] = useState(0);
  const [aiToggleSignal, setAiToggleSignal] = useState(0);

  const copyTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const commitEditorRef = useRef<((force?: boolean) => void) | null>(null);
  const savedListScrollTopRef = useRef<number | null>(null);
  const savedEditorScrollTopRef = useRef<number | null>(null);
  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getNotepadModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.92,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateBackdropOpacity: false,
  });

  const {
    isDormantMinimized,
    hiddenForGenieRef,
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
  } = useGenieWindowBinding({
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onBeforeMinimize: () => {
      commitEditorRef.current?.(false);
      if (listScrollRef.current) {
        savedListScrollTopRef.current = listScrollRef.current.scrollTop;
      }
      if (editorScrollRef.current) {
        savedEditorScrollTopRef.current = editorScrollRef.current.scrollTop;
      }
      setConfirmAction(null);
    },
    onClose,
  });

  useEffect(() => {
    if (!open) {
      wasMinimizedRef.current = Boolean(minimizedRef.current);
      prevOpenRef.current = false;
      return;
    }
    registerModal();
    if (!prevOpenRef.current) {
      prevOpenRef.current = true;
      const isRestoring =
        wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
      if (!isRestoring) {
        savedListScrollTopRef.current = null;
        savedEditorScrollTopRef.current = null;
        setFullscreen(false);
        setConfirmAction(null);
        setSearchQuery('');
        setFilterTag(null);
        setFocusPane('list');
        setCopied(false);

        const alive = notes.filter((n) => !isNoteDeleted(n));
        const sorted = [...alive].sort((a, b) => getNoteTime(b) - getNoteTime(a));
        if (widgetData?.pinnedNoteId) {
          const preferred = sorted.find((n) => n.id === widgetData.pinnedNoteId);
          if (preferred) {
            setSelectedFolderId(getNoteFolderId(preferred));
            setActiveId(preferred.id);
          } else {
            setSelectedFolderId(DEFAULT_NOTE_FOLDER_ID);
            setActiveId(sorted[0]?.id ?? null);
          }
        } else {
          setSelectedFolderId(DEFAULT_NOTE_FOLDER_ID);
          setActiveId(sorted[0]?.id ?? null);
        }
      }
    }

    return () => {
      unregisterModal();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [open, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useLayoutEffect(() => {
    if (!open || !pendingNoteId) return;
    const target = notes.find((n) => n.id === pendingNoteId && !isNoteDeleted(n));
    if (target) {
      setSearchQuery('');
      setFilterTag(null);
      setSelectedFolderId(getNoteFolderId(target));
      setActiveId(target.id);
      savedEditorScrollTopRef.current = 0;
      if (editorScrollRef.current) {
        editorScrollRef.current.scrollTop = 0;
      }
    }
    onConsumePendingNoteId?.();
  }, [open, pendingNoteId, notes, onConsumePendingNoteId]);

  useLayoutEffect(() => {
    if (!open) return;
    if (listScrollRef.current && savedListScrollTopRef.current !== null) {
      listScrollRef.current.scrollTop = savedListScrollTopRef.current;
      savedListScrollTopRef.current = null;
    }
    if (editorScrollRef.current && savedEditorScrollTopRef.current !== null) {
      editorScrollRef.current.scrollTop = savedEditorScrollTopRef.current;
      savedEditorScrollTopRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'f' && !e.shiftKey) {
          e.preventDefault();
          searchInputRef.current?.focus();
          return;
        }
        if (lower === 'n' && !e.shiftKey) {
          e.preventDefault();
          const targetFolder =
            selectedFolderId === ALL_NOTES_FOLDER_ID || selectedFolderId === TRASH_FOLDER_ID
              ? DEFAULT_NOTE_FOLDER_ID
              : selectedFolderId;
          if (selectedFolderId === TRASH_FOLDER_ID) {
            setSelectedFolderId(DEFAULT_NOTE_FOLDER_ID);
          }
          const id = addNote('', { folderId: targetFolder, bodyHtml: '<h1><br></h1>' });
          setSearchQuery('');
          setFilterTag(null);
          setActiveId(id);
          setFocusPane('editor');
          return;
        }
        if (lower === 'l' && e.shiftKey) {
          e.preventDefault();
          setChecklistSignal((v) => v + 1);
          return;
        }
        if (lower === 'j' && !e.shiftKey) {
          e.preventDefault();
          setAiToggleSignal((v) => v + 1);
          return;
        }
        if (lower === 'p' && e.shiftKey && activeId && selectedFolderId !== TRASH_FOLDER_ID) {
          e.preventDefault();
          toggleNotePin(activeId);
          return;
        }
      }
      if (e.key !== 'Escape' || hiddenForGenieRef.current) return;
      if (confirmAction) {
        setConfirmAction(null);
      } else if (searchQuery || filterTag) {
        setSearchQuery('');
        setFilterTag(null);
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmAction, searchQuery, filterTag, selectedFolderId, activeId, toggleNotePin, addNote, requestClose, hiddenForGenieRef]);

  const counts = useMemo(() => {
    const byFolder: Record<string, number> = {};
    let all = 0;
    let defaultFolder = 0;
    let trash = 0;

    for (const note of notes) {
      if (isNoteDeleted(note)) {
        trash += 1;
        continue;
      }
      all += 1;
      const fid = getNoteFolderId(note);
      if (fid === DEFAULT_NOTE_FOLDER_ID) {
        defaultFolder += 1;
      } else {
        byFolder[fid] = (byFolder[fid] ?? 0) + 1;
      }
    }
    return { all, defaultFolder, trash, byFolder };
  }, [notes]);

  useEffect(() => {
    if (selectedFolderId === TRASH_FOLDER_ID && counts.trash === 0) {
      setSelectedFolderId(DEFAULT_NOTE_FOLDER_ID);
    } else if (
      selectedFolderId !== ALL_NOTES_FOLDER_ID &&
      selectedFolderId !== DEFAULT_NOTE_FOLDER_ID &&
      selectedFolderId !== TRASH_FOLDER_ID &&
      !noteFolders.some((f) => f.id === selectedFolderId)
    ) {
      setSelectedFolderId(DEFAULT_NOTE_FOLDER_ID);
    }
  }, [selectedFolderId, counts.trash, noteFolders]);

  const isTrashView = selectedFolderId === TRASH_FOLDER_ID;
  const hasSearchOrFilter = Boolean(searchQuery.trim() || filterTag);

  const folderTitle = useMemo(() => {
    if (selectedFolderId === ALL_NOTES_FOLDER_ID) return t.notepadAllNotes;
    if (selectedFolderId === DEFAULT_NOTE_FOLDER_ID) return t.notepadDefaultFolder;
    if (selectedFolderId === TRASH_FOLDER_ID) return t.notepadRecentlyDeleted;
    return noteFolders.find((f) => f.id === selectedFolderId)?.name ?? t.notepadDefaultFolder;
  }, [selectedFolderId, noteFolders, t]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = notes.filter((n) => {
      const deleted = isNoteDeleted(n);
      if (isTrashView) {
        if (!deleted) return false;
      } else {
        if (deleted) return false;
        if (
          selectedFolderId !== ALL_NOTES_FOLDER_ID &&
          getNoteFolderId(n) !== selectedFolderId
        ) {
          return false;
        }
      }
      if (filterTag === 'checklist' && !noteHasChecklist(n)) return false;
      if (filterTag === 'table' && !noteHasTable(n)) return false;
      if (filterTag === 'attachment' && !noteHasAttachment(n)) return false;
      if (filterTag === 'pinned' && !n.pinned) return false;
      if (q) {
        const textMatch = n.text.toLowerCase().includes(q);
        const attMatch = (n.attachments ?? []).some((a) =>
          a.name.toLowerCase().includes(q)
        );
        if (!textMatch && !attMatch) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'title') {
        const ta = extractNoteSummary(a.text, t.untitledNote, t.notepadNoAdditionalText).title;
        const tb = extractNoteSummary(b.text, t.untitledNote, t.notepadNoAdditionalText).title;
        return ta.localeCompare(tb, lang);
      }
      if (sortMode === 'created') {
        return getNoteCreatedTime(b) - getNoteCreatedTime(a);
      }
      return getNoteTime(b) - getNoteTime(a);
    });
  }, [
    notes,
    selectedFolderId,
    isTrashView,
    searchQuery,
    filterTag,
    sortMode,
    lang,
    t.untitledNote,
    t.notepadNoAdditionalText,
  ]);

  const listRows = useMemo<NoteListRow[]>(() => {
    if (filteredNotes.length === 0) return [];
    const rows: NoteListRow[] = [];
    const pinnedItems = isTrashView ? [] : filteredNotes.filter((n) => n.pinned);
    const restItems = isTrashView ? filteredNotes : filteredNotes.filter((n) => !n.pinned);

    if (pinnedItems.length > 0) {
      rows.push({
        type: 'header',
        key: 'hdr-pinned',
        label: t.notepadGroupPinned,
        pinnedHeader: true,
      });
      for (const note of pinnedItems) {
        rows.push({ type: 'note', key: note.id, note });
      }
    }

    if (!groupByDate || sortMode === 'title') {
      if (pinnedItems.length > 0 && restItems.length > 0) {
        rows.push({
          type: 'header',
          key: 'hdr-all',
          label: folderTitle,
        });
      }
      for (const note of restItems) {
        rows.push({ type: 'note', key: note.id, note });
      }
      return rows;
    }

    let lastGroup = '';
    for (const note of restItems) {
      const ts = sortMode === 'created' ? getNoteCreatedTime(note) : getNoteTime(note);
      const groupLabel = resolveDateGroupLabel(ts, lang, {
        today: t.notepadGroupToday,
        yesterday: t.notepadGroupYesterday,
        prev7: t.notepadGroupPrev7Days,
        prev30: t.notepadGroupPrev30Days,
      });
      if (groupLabel !== lastGroup) {
        lastGroup = groupLabel;
        rows.push({
          type: 'header',
          key: `hdr-${groupLabel}`,
          label: groupLabel,
        });
      }
      rows.push({ type: 'note', key: note.id, note });
    }
    return rows;
  }, [
    filteredNotes,
    isTrashView,
    groupByDate,
    sortMode,
    folderTitle,
    lang,
    t.notepadGroupPinned,
    t.notepadGroupToday,
    t.notepadGroupYesterday,
    t.notepadGroupPrev7Days,
    t.notepadGroupPrev30Days,
  ]);

  useEffect(() => {
    if (!open) return;
    if (filteredNotes.length === 0) {
      setActiveId(null);
    } else if (!filteredNotes.some((n) => n.id === activeId)) {
      setActiveId(filteredNotes[0].id);
    }
  }, [open, filteredNotes, activeId]);

  const activeNote = filteredNotes.find((n) => n.id === activeId) ?? null;

  const handleNewNote = useCallback(() => {
    const targetFolder =
      selectedFolderId === ALL_NOTES_FOLDER_ID || selectedFolderId === TRASH_FOLDER_ID
        ? DEFAULT_NOTE_FOLDER_ID
        : selectedFolderId;
    if (isTrashView) {
      setSelectedFolderId(DEFAULT_NOTE_FOLDER_ID);
    }
    const id = addNote('', { folderId: targetFolder, bodyHtml: '<h1><br></h1>' });
    setSearchQuery('');
    setFilterTag(null);
    setActiveId(id);
    setFocusPane('editor');
  }, [selectedFolderId, isTrashView, addNote]);

  const handleCopyText = useCallback(async (note: NoteItem) => {
    try {
      await navigator.clipboard.writeText(note.text);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, []);

  const handleDeleteNote = useCallback(
    (note: NoteItem) => {
      if (isTrashView) {
        setConfirmAction({ kind: 'permanentDelete', note });
      } else {
        softDeleteNote(note.id);
        if (widgetData?.pinnedNoteId === note.id && onUpdateWidget) {
          onUpdateWidget({ pinnedNoteId: undefined, viewType: 'open' });
        }
      }
    },
    [isTrashView, softDeleteNote, widgetData?.pinnedNoteId, onUpdateWidget]
  );

  const handleConfirm = useCallback(() => {
    if (!confirmAction) return;
    if (confirmAction.kind === 'permanentDelete') {
      permanentlyDeleteNote(confirmAction.note.id);
    } else if (confirmAction.kind === 'deleteFolder') {
      removeNoteFolder(confirmAction.folder.id);
    } else if (confirmAction.kind === 'emptyTrash') {
      emptyTrashNotes();
    }
    setConfirmAction(null);
  }, [confirmAction, permanentlyDeleteNote, removeNoteFolder, emptyTrashNotes]);

  const confirmDialogCopy = useMemo(() => {
    if (!confirmAction) return null;
    if (confirmAction.kind === 'permanentDelete') {
      return { title: t.notepadDeleteTitle, desc: t.notepadDeleteDesc, btn: t.notepadDeletePermanently };
    }
    if (confirmAction.kind === 'deleteFolder') {
      return {
        title: t.notepadDeleteFolderConfirm,
        desc: t.notepadDeleteFolderDesc,
        btn: t.delete,
      };
    }
    return {
      title: t.notepadEmptyTrashConfirm,
      desc: t.notepadEmptyTrashDesc,
      btn: t.notepadEmptyTrash,
    };
  }, [confirmAction, t]);

  if (!open && !minimized) return null;

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[8px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]`
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            systemDark
              ? 'bg-[#1e1e1e] text-white/92 ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-3 top-[20px]"
            variant={systemDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            fullscreen={fullscreen}
          />

          <NotesSidebar
            open={sidebarOpen}
            systemDark={systemDark}
            fullscreen={fullscreen}
            folders={noteFolders}
            selectedFolderId={selectedFolderId}
            sortMode={sortMode}
            groupByDate={groupByDate}
            counts={counts}
            onCloseWindow={requestClose}
            onMinimizeWindow={handleMinimizeClick}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            onToggleSidebar={() => setSidebarOpen(false)}
            onSelectFolder={(fid) => {
              setSelectedFolderId(fid);
              setFocusPane('list');
            }}
            onChangeSortMode={setSortMode}
            onToggleGroupByDate={() => setGroupByDate((v) => !v)}
            onAddFolder={addNoteFolder}
            onRenameFolder={renameNoteFolder}
            onRequestDeleteFolder={(folder) =>
              setConfirmAction({ kind: 'deleteFolder', folder })
            }
          />

          <NotesListPane
            systemDark={systemDark}
            lang={lang}
            sidebarOpen={sidebarOpen}
            fullscreen={fullscreen}
            folderTitle={folderTitle}
            isTrashView={isTrashView}
            noteCount={filteredNotes.length}
            listRows={listRows}
            filteredNotes={filteredNotes}
            activeNoteId={activeNote?.id ?? null}
            focusPane={focusPane}
            sortMode={sortMode}
            groupByDate={groupByDate}
            viewMode={viewMode}
            hasSearchOrFilter={hasSearchOrFilter}
            folders={noteFolders}
            listScrollRef={listScrollRef}
            onCloseWindow={requestClose}
            onMinimizeWindow={handleMinimizeClick}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            onToggleSidebar={() => setSidebarOpen((v) => !v)}
            onFocusList={() => setFocusPane('list')}
            onSelectNote={setActiveId}
            onChangeSortMode={setSortMode}
            onToggleGroupByDate={() => setGroupByDate((v) => !v)}
            onChangeViewMode={setViewMode}
            onNewNote={handleNewNote}
            onTogglePinNote={toggleNotePin}
            onDuplicateNote={(id) => {
              const newId = duplicateNote(id);
              if (newId) setActiveId(newId);
            }}
            onMoveNoteToFolder={moveNoteToFolder}
            onCopyNoteText={(note) => void handleCopyText(note)}
            onDeleteNote={handleDeleteNote}
            onRestoreNote={restoreDeletedNote}
            onRequestEmptyTrash={() => setConfirmAction({ kind: 'emptyTrash' })}
          />

          <NotesEditorPane
            systemDark={systemDark}
            lang={lang}
            activeNote={activeNote}
            isTrashView={isTrashView}
            searchQuery={searchQuery}
            filterTag={filterTag}
            copied={copied}
            hasSearchOrFilter={hasSearchOrFilter}
            searchInputRef={searchInputRef}
            editorScrollRef={editorScrollRef}
            commitEditorRef={commitEditorRef}
            checklistSignal={checklistSignal}
            aiToggleSignal={aiToggleSignal}
            onFocusEditor={() => setFocusPane('editor')}
            onNewNote={handleNewNote}
            onTogglePinNote={toggleNotePin}
            onCopyNote={() => activeNote && void handleCopyText(activeNote)}
            onDeleteNote={() => activeNote && handleDeleteNote(activeNote)}
            onRestoreNote={restoreDeletedNote}
            onSearchChange={setSearchQuery}
            onFilterTagChange={setFilterTag}
            onEditNoteContent={editNote}
            onOpenAiSettings={onOpenAiSettings}
            onSendToAiAssistant={onSendToAiAssistant}
          />

          {confirmAction && confirmDialogCopy && (
            <div
              className={`absolute inset-0 z-50 flex items-start justify-center pt-[68px] ${
                systemDark ? 'bg-black/38' : 'bg-black/14'
              }`}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setConfirmAction(null);
              }}
            >
              <div
                className={`w-[296px] rounded-[16px] border px-5 pb-4 pt-5 text-center shadow-[0_20px_50px_rgba(0,0,0,0.34)] ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2e2e30] text-white/95'
                    : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e]'
                }`}
              >
                <div className="text-[14px] font-semibold">{confirmDialogCopy.title}</div>
                <p
                  className={`mt-1.5 text-[12px] leading-relaxed ${
                    systemDark ? 'text-white/62' : 'text-black/58'
                  }`}
                >
                  {confirmDialogCopy.desc}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className={`h-8 rounded-[8px] text-[13px] font-medium transition cursor-pointer ${
                      systemDark
                        ? 'bg-white/[0.14] text-white/90 hover:bg-white/[0.20]'
                        : 'bg-black/[0.07] text-[#1c1c1e] hover:bg-black/[0.12]'
                    }`}
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="h-8 rounded-[8px] bg-[#ff453a] text-[13px] font-medium text-white transition hover:bg-[#ff5a50] cursor-pointer"
                  >
                    {confirmDialogCopy.btn}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
