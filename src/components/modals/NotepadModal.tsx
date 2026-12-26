import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  MoreHorizontal,
  Pin,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type { NoteItem, NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacTrafficLights } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getNotepadModalRadius = () => getViewportVminPx(3);
const DAY_MS = 86_400_000;

type NoteSortMode = 'modified' | 'title';
type FocusPane = 'list' | 'editor';

interface NoteListRow {
  type: 'header' | 'note';
  key: string;
  label?: string;
  pinnedHeader?: boolean;
  note?: NoteItem;
}

interface NotepadModalProps {
  open: boolean;
  widgetData?: NotepadWidgetData | null;
  onUpdateWidget?: (patch: Partial<NotepadWidgetData>) => void;
  onClose: () => void;
}

function getNoteTime(note: NoteItem): number {
  return note.dateModified ?? note.dateAdded ?? 0;
}

function splitNoteEditable(raw: string): { title: string; body: string; hasNewline: boolean } {
  const nlIndex = raw.indexOf('\n');
  if (nlIndex === -1) {
    return { title: raw, body: '', hasNewline: false };
  }
  return {
    title: raw.slice(0, nlIndex),
    body: raw.slice(nlIndex + 1),
    hasNewline: true,
  };
}

function extractNoteSummary(
  raw: string,
  untitledFallback: string,
  noExtraFallback: string
): { title: string; preview: string; isUntitled: boolean } {
  const nonEmpty = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (nonEmpty.length === 0) {
    return { title: untitledFallback, preview: noExtraFallback, isUntitled: true };
  }
  return {
    title: nonEmpty[0],
    preview: nonEmpty[1] ?? noExtraFallback,
    isUntitled: false,
  };
}

function formatListTime(ts: number, lang: string, yesterdayLabel: string): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / DAY_MS);

  if (diffDays <= 0) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  if (diffDays === 1) {
    return yesterdayLabel;
  }
  if (diffDays < 7) {
    return new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', {
      weekday: 'long',
    }).format(date);
  }
  const yy = String(date.getFullYear()).slice(-2);
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}/${yy}`;
}

function formatLongDateTime(ts: number, lang: string): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (lang === 'zh-CN') {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hh}:${mm}`;
  }
  const datePart = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  return `${datePart} at ${hh}:${mm}`;
}

function resolveDateGroupLabel(
  ts: number,
  lang: string,
  labels: {
    today: string;
    yesterday: string;
    prev7: string;
    prev30: string;
  }
): string {
  if (!ts) return labels.prev30;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return labels.prev30;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / DAY_MS);

  if (diffDays <= 0) return labels.today;
  if (diffDays === 1) return labels.yesterday;
  if (diffDays <= 7) return labels.prev7;
  if (diffDays <= 30) return labels.prev30;
  if (date.getFullYear() === now.getFullYear()) {
    return new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', {
      month: 'long',
    }).format(date);
  }
  return String(date.getFullYear());
}

export const NotepadModal: React.FC<NotepadModalProps> = ({
  open,
  widgetData,
  onUpdateWidget,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const notes = useAppStore((s) => s.notes);
  const addNote = useAppStore((s) => s.addNote);
  const editNote = useAppStore((s) => s.editNote);
  const removeNote = useAppStore((s) => s.removeNote);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [sortMode, setSortMode] = useState<NoteSortMode>('modified');
  const [focusPane, setFocusPane] = useState<FocusPane>('list');
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteSheetOpen, setDeleteSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getNotepadModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateBackdropOpacity: false,
  });

  useEffect(() => {
    if (!open) return;
    registerModal();
    setFullscreen(false);
    setMenuOpen(false);
    setDeleteSheetOpen(false);
    setSearchQuery('');
    setFocusPane('list');
    setCopied(false);

    const sorted = [...notes].sort((a, b) => getNoteTime(b) - getNoteTime(a));
    if (sorted.length > 0) {
      const preferred = widgetData?.pinnedNoteId
        ? sorted.find((n) => n.id === widgetData.pinnedNoteId)
        : undefined;
      setActiveId(preferred ? preferred.id : sorted[0].id);
    } else {
      setActiveId(null);
    }

    return () => {
      unregisterModal();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteSheetOpen) {
        setDeleteSheetOpen(false);
      } else if (menuOpen) {
        setMenuOpen(false);
      } else if (searchQuery) {
        setSearchQuery('');
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, deleteSheetOpen, menuOpen, searchQuery, requestClose]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [menuOpen]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q ? notes.filter((n) => n.text.toLowerCase().includes(q)) : notes;
    return [...list].sort((a, b) => {
      if (sortMode === 'title') {
        const ta = extractNoteSummary(a.text, t.untitledNote, t.notepadNoAdditionalText).title;
        const tb = extractNoteSummary(b.text, t.untitledNote, t.notepadNoAdditionalText).title;
        return ta.localeCompare(tb, lang);
      }
      return getNoteTime(b) - getNoteTime(a);
    });
  }, [notes, searchQuery, sortMode, lang, t.untitledNote, t.notepadNoAdditionalText]);

  const pinnedNoteId = widgetData?.pinnedNoteId;

  const listRows = useMemo<NoteListRow[]>(() => {
    if (filteredNotes.length === 0) return [];
    const rows: NoteListRow[] = [];
    const pinnedItems = pinnedNoteId
      ? filteredNotes.filter((n) => n.id === pinnedNoteId)
      : [];
    const restItems = pinnedNoteId
      ? filteredNotes.filter((n) => n.id !== pinnedNoteId)
      : filteredNotes;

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

    if (sortMode === 'title') {
      if (pinnedItems.length > 0 && restItems.length > 0) {
        rows.push({
          type: 'header',
          key: 'hdr-all',
          label: t.notepadTitle,
        });
      }
      for (const note of restItems) {
        rows.push({ type: 'note', key: note.id, note });
      }
      return rows;
    }

    let lastGroup = '';
    for (const note of restItems) {
      const groupLabel = resolveDateGroupLabel(getNoteTime(note), lang, {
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
    pinnedNoteId,
    sortMode,
    lang,
    t.notepadGroupPinned,
    t.notepadGroupToday,
    t.notepadGroupYesterday,
    t.notepadGroupPrev7Days,
    t.notepadGroupPrev30Days,
    t.notepadTitle,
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
  const parsedActive = activeNote ? splitNoteEditable(activeNote.text) : null;
  const isActivePinned = Boolean(activeNote && pinnedNoteId === activeNote.id);

  const handleNewNote = useCallback(() => {
    const id = addNote('');
    setSearchQuery('');
    setActiveId(id);
    setMenuOpen(false);
    setDeleteSheetOpen(false);
    setFocusPane('editor');
    window.setTimeout(() => titleInputRef.current?.focus(), 40);
  }, [addNote]);

  const handleConfirmDelete = useCallback(() => {
    if (!activeNote) return;
    removeNote(activeNote.id);
    if (pinnedNoteId === activeNote.id && onUpdateWidget) {
      onUpdateWidget({ pinnedNoteId: undefined, viewType: 'open' });
    }
    setDeleteSheetOpen(false);
    setMenuOpen(false);
  }, [activeNote, removeNote, pinnedNoteId, onUpdateWidget]);

  const handleTogglePin = useCallback(() => {
    if (!activeNote || !onUpdateWidget) return;
    onUpdateWidget(
      isActivePinned
        ? { pinnedNoteId: undefined, viewType: 'open' }
        : { pinnedNoteId: activeNote.id, viewType: 'closed' }
    );
    setMenuOpen(false);
  }, [activeNote, onUpdateWidget, isActivePinned]);

  const handleCopyNote = useCallback(async () => {
    if (!activeNote) return;
    try {
      await navigator.clipboard.writeText(activeNote.text);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, [activeNote]);

  const handleTitleChange = (nextTitle: string) => {
    if (!activeNote || !parsedActive) return;
    const nextText =
      parsedActive.hasNewline || parsedActive.body.length > 0
        ? `${nextTitle}\n${parsedActive.body}`
        : nextTitle;
    editNote(activeNote.id, nextText);
  };

  const handleBodyChange = (nextBody: string) => {
    if (!activeNote || !parsedActive) return;
    const nextText = nextBody.length > 0 ? `${parsedActive.title}\n${nextBody}` : parsedActive.title;
    editNote(activeNote.id, nextText);
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (activeNote && parsedActive && !parsedActive.hasNewline && e.key === 'Enter') {
        editNote(activeNote.id, `${parsedActive.title}\n${parsedActive.body}`);
      }
      const el = bodyTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(0, 0);
      }
    }
  };

  const handleTitlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text/plain');
    if (!pasted.includes('\n') && !pasted.includes('\r')) return;
    if (!activeNote || !parsedActive) return;
    e.preventDefault();
    const input = e.currentTarget;
    const start = input.selectionStart ?? parsedActive.title.length;
    const end = input.selectionEnd ?? parsedActive.title.length;
    const mergedTitle =
      parsedActive.title.slice(0, start) + pasted.replace(/\r\n?/g, '\n') + parsedActive.title.slice(end);
    const nl = mergedTitle.indexOf('\n');
    const firstLine = nl === -1 ? mergedTitle : mergedTitle.slice(0, nl);
    const restLines = nl === -1 ? '' : mergedTitle.slice(nl + 1);
    const nextBody = parsedActive.body ? `${restLines}\n${parsedActive.body}` : restLines;
    editNote(activeNote.id, `${firstLine}\n${nextBody}`);
    window.setTimeout(() => {
      const el = bodyTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(restLines.length, restLines.length);
      }
    }, 0);
  };

  const handleBodyKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      e.key === 'Backspace' &&
      e.currentTarget.selectionStart === 0 &&
      e.currentTarget.selectionEnd === 0 &&
      activeNote &&
      parsedActive
    ) {
      e.preventDefault();
      const prevTitleLen = parsedActive.title.length;
      editNote(activeNote.id, `${parsedActive.title}${parsedActive.body}`);
      window.setTimeout(() => {
        const el = titleInputRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(prevTitleLen, prevTitleLen);
        }
      }, 0);
    }
  };

  if (!open) return null;

  const countText =
    filteredNotes.length === 1
      ? t.notepadCountSingular
      : t.notepadCountPlural.replace('{count}', String(filteredNotes.length));

  const glassButtonClass = systemDark
    ? 'bg-white/[0.13] text-white/88 ring-1 ring-inset ring-white/[0.10] shadow-[0_1px_4px_rgba(0,0,0,0.28)] hover:bg-white/[0.19]'
    : 'bg-[#f5f6f8]/95 text-[#1d1d1f]/80 ring-1 ring-inset ring-black/[0.06] shadow-[0_1px_4px_rgba(0,0,0,0.06)] hover:bg-[#ebedf0]';

  const glassCapsuleClass = systemDark
    ? 'bg-white/[0.13] ring-1 ring-inset ring-white/[0.10] shadow-[0_1px_4px_rgba(0,0,0,0.28)]'
    : 'bg-[#f5f6f8]/95 ring-1 ring-inset ring-black/[0.06] shadow-[0_1px_4px_rgba(0,0,0,0.06)]';

  const dividerClass = systemDark ? 'bg-white/[0.07]' : 'bg-black/[0.055]';
  const groupRuleClass = systemDark ? 'bg-white/[0.06]' : 'bg-black/[0.045]';
  const rowRuleClass = systemDark ? 'bg-white/[0.09]' : 'bg-black/[0.08]';
  const accentColor = systemDark ? '#ffcc0a' : '#c99000';

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${
          fullscreen
            ? 'h-screen w-screen'
            : 'w-[min(120vmin,94vw)] h-[min(80vmin,86vh)] min-w-[min(680px,94vw)] min-h-[min(460px,86vh)] max-w-[94vw] max-h-[86vh] drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]'
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mac-modal-glass relative flex min-h-0 flex-1 overflow-hidden ${
            systemDark
              ? 'bg-[#1e1e1e] text-white/92 ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <aside
            className={`relative flex shrink-0 flex-col ${
              systemDark ? 'bg-[#222427]' : 'bg-[#f6f6f8]'
            } ${fullscreen ? 'w-[300px]' : 'w-[clamp(250px,36%,320px)]'}`}
            onMouseDown={() => setFocusPane('list')}
          >
            <header className="flex h-[52px] shrink-0 items-center justify-between gap-2 px-3.5 select-none">
              <div className="flex min-w-0 items-center gap-3.5">
                <MacTrafficLights
                  variant={systemDark ? 'dark' : 'light'}
                  onClose={requestClose}
                  onToggleFullscreen={() => setFullscreen((v) => !v)}
                  fullscreen={fullscreen}
                />
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-[13.5px] font-semibold">
                    {t.notepadTitle}
                  </div>
                  <div
                    className={`truncate text-[11px] tabular-nums ${
                      systemDark ? 'text-white/50' : 'text-black/48'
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
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${glassButtonClass}`}
                  aria-label={t.notepadMore}
                  title={t.notepadMore}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuOpen && (
                  <div
                    className={`absolute right-0 top-full z-30 mt-1.5 min-w-[168px] rounded-[12px] border p-1.5 shadow-2xl backdrop-blur-2xl ${
                      systemDark
                        ? 'border-white/[0.12] bg-[#2a2c30]/96 text-white/90'
                        : 'border-black/[0.08] bg-white/96 text-[#1d1d1f]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleNewNote}
                      className={`flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12.5px] transition cursor-pointer ${
                        systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                      }`}
                    >
                      <SquarePen className="h-3.5 w-3.5 opacity-75" />
                      <span>{t.newNote}</span>
                    </button>
                    {activeNote && onUpdateWidget && (
                      <button
                        type="button"
                        onClick={handleTogglePin}
                        className={`flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12.5px] transition cursor-pointer ${
                          systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" style={{ color: isActivePinned ? accentColor : undefined }} />
                        <span>{isActivePinned ? t.notepadUnpin : t.notepadPinNote}</span>
                      </button>
                    )}
                    <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                    <div
                      className={`px-2.5 py-1 text-[10.5px] font-semibold ${
                        systemDark ? 'text-white/40' : 'text-black/42'
                      }`}
                    >
                      {t.notepadSortLabel}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode('modified');
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12.5px] transition cursor-pointer ${
                        systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                      }`}
                    >
                      <span>{t.notepadSortModified}</span>
                      {sortMode === 'modified' && (
                        <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode('title');
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12.5px] transition cursor-pointer ${
                        systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                      }`}
                    >
                      <span>{t.notepadSortTitle}</span>
                      {sortMode === 'title' && (
                        <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />
                      )}
                    </button>
                    {activeNote && (
                      <>
                        <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setDeleteSheetOpen(true);
                          }}
                          className={`flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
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
                  </div>
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-2.5 pb-3">
              {listRows.length === 0 ? (
                <div
                  className={`flex h-full items-center justify-center text-[13px] ${
                    systemDark ? 'text-white/32' : 'text-black/30'
                  }`}
                >
                  {searchQuery.trim() ? t.notepadNoResults : t.notepadNoNotes}
                </div>
              ) : (
                listRows.map((row, idx) => {
                  if (row.type === 'header') {
                    return (
                      <div key={row.key} className={idx === 0 ? 'pt-1.5' : 'pt-4'}>
                        <div className="flex items-center gap-1.5 px-2.5 pb-2">
                          {row.pinnedHeader && (
                            <Pin
                              className="h-3 w-3 shrink-0"
                              style={{ color: systemDark ? 'rgba(255,255,255,0.52)' : 'rgba(0,0,0,0.48)' }}
                            />
                          )}
                          <span
                            className={`text-[13.5px] font-bold tracking-[-0.01em] ${
                              systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
                            }`}
                          >
                            {row.label}
                          </span>
                        </div>
                        <div className={`mx-1 mb-1 h-px ${groupRuleClass}`} />
                      </div>
                    );
                  }

                  const note = row.note!;
                  const isActive = note.id === activeNote?.id;
                  const nextRow = listRows[idx + 1];
                  const nextIsActive = nextRow?.type === 'note' && nextRow.note?.id === activeNote?.id;
                  const nextIsHeader = !nextRow || nextRow.type === 'header';
                  const showDivider = !isActive && !nextIsActive && !nextIsHeader;

                  const summary = extractNoteSummary(
                    note.text,
                    t.untitledNote,
                    t.notepadNoAdditionalText
                  );
                  const shortDate = formatListTime(
                    getNoteTime(note),
                    lang,
                    t.notepadGroupYesterday
                  );

                  const isFocusedSelected = isActive && focusPane === 'list';
                  const selectedBg = isFocusedSelected
                    ? systemDark
                      ? 'bg-[#9f832e]'
                      : 'bg-[#ffe38f]'
                    : isActive
                    ? systemDark
                      ? 'bg-white/[0.13]'
                      : 'bg-black/[0.085]'
                    : systemDark
                    ? 'hover:bg-white/[0.055]'
                    : 'hover:bg-black/[0.04]';

                  const titleColor = isFocusedSelected
                    ? systemDark
                      ? 'text-white/[0.98]'
                      : 'text-black/[0.88]'
                    : systemDark
                    ? 'text-white/[0.90]'
                    : 'text-[#1d1d1f]';

                  const dateColor = isFocusedSelected
                    ? systemDark
                      ? 'text-white/[0.94]'
                      : 'text-black/[0.82]'
                    : systemDark
                    ? 'text-white/[0.72]'
                    : 'text-black/[0.66]';

                  const previewColor = isFocusedSelected
                    ? systemDark
                      ? 'text-white/[0.68]'
                      : 'text-black/[0.52]'
                    : systemDark
                    ? 'text-white/[0.48]'
                    : 'text-black/[0.48]';

                  return (
                    <div key={row.key} className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(note.id);
                          setFocusPane('list');
                          setMenuOpen(false);
                        }}
                        className={`w-full rounded-[11px] px-4 py-[10px] text-left transition-colors cursor-pointer ${selectedBg}`}
                      >
                        <div className={`truncate text-[13.5px] font-semibold leading-[1.3] ${titleColor}`}>
                          {summary.title}
                        </div>
                        <div className="mt-[2px] flex items-center gap-1.5 text-[12px] leading-[1.35]">
                          {shortDate && (
                            <span className={`shrink-0 tabular-nums ${dateColor}`}>
                              {shortDate}
                            </span>
                          )}
                          <span className={`truncate ${previewColor}`}>
                            {summary.preview}
                          </span>
                        </div>
                      </button>
                      {showDivider && (
                        <div className={`pointer-events-none mx-4 h-px ${rowRuleClass}`} />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          <div className={`w-px shrink-0 ${dividerClass}`} />

          <main
            className={`relative flex min-w-0 flex-1 flex-col overflow-hidden ${
              systemDark ? 'bg-[#1e1e1e]' : 'bg-white'
            }`}
          >
            <header className="flex h-[52px] shrink-0 items-center justify-between gap-2.5 px-3 select-none">
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleNewNote}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${glassButtonClass}`}
                  aria-label={t.newNote}
                  title={t.newNote}
                >
                  <SquarePen className="h-[16px] w-[16px] stroke-[1.85]" />
                </button>
              </div>

              <div className="flex min-w-0 items-center gap-2">
                <div className={`flex h-9 shrink-0 items-center rounded-full px-1 ${glassCapsuleClass}`}>
                  {onUpdateWidget && (
                    <button
                      type="button"
                      disabled={!activeNote}
                      onClick={handleTogglePin}
                      className={`flex h-7 w-8 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-35 disabled:cursor-default cursor-pointer ${
                        isActivePinned
                          ? systemDark
                            ? 'bg-[#ffcc0a]/22 text-[#ffcc0a]'
                            : 'bg-[#ff9f0a]/16 text-[#c99000]'
                          : systemDark
                          ? 'text-white/80 hover:bg-white/[0.12]'
                          : 'text-[#1d1d1f]/75 hover:bg-black/[0.06]'
                      }`}
                      aria-label={isActivePinned ? t.notepadPinnedBadge : t.notepadPinNote}
                      title={isActivePinned ? t.notepadPinnedBadge : t.notepadPinNote}
                    >
                      <Pin className="h-[15px] w-[15px] stroke-[1.85]" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!activeNote}
                    onClick={handleCopyNote}
                    className={`flex h-7 w-8 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-35 disabled:cursor-default cursor-pointer ${
                      copied
                        ? systemDark
                          ? 'text-[#30d158]'
                          : 'text-[#248a3d]'
                        : systemDark
                        ? 'text-white/80 hover:bg-white/[0.12]'
                        : 'text-[#1d1d1f]/75 hover:bg-black/[0.06]'
                    }`}
                    aria-label={copied ? t.notepadCopied : t.notepadCopyNote}
                    title={copied ? t.notepadCopied : t.notepadCopyNote}
                  >
                    {copied ? (
                      <Check className="h-[15px] w-[15px] stroke-[2.2]" />
                    ) : (
                      <Copy className="h-[14.5px] w-[14.5px] stroke-[1.85]" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!activeNote}
                    onClick={() => setDeleteSheetOpen(true)}
                    className={`flex h-7 w-8 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-35 disabled:cursor-default cursor-pointer ${
                      systemDark
                        ? 'text-white/80 hover:bg-[#ff453a]/18 hover:text-[#ff453a]'
                        : 'text-[#1d1d1f]/75 hover:bg-[#ff3b30]/12 hover:text-[#ff3b30]'
                    }`}
                    aria-label={t.delete}
                    title={t.delete}
                  >
                    <Trash2 className="h-[14.5px] w-[14.5px] stroke-[1.85]" />
                  </button>
                </div>

                <div
                  className={`relative flex h-9 w-[clamp(140px,38%,210px)] min-w-[120px] items-center rounded-full px-3 transition ${glassCapsuleClass} ${
                    systemDark
                      ? 'focus-within:ring-[2px] focus-within:ring-[#ffcc0a]/55'
                      : 'focus-within:ring-[2px] focus-within:ring-[#d99b00]/45'
                  }`}
                >
                  <Search
                    className={`mr-2 h-[14px] w-[14px] shrink-0 ${
                      systemDark ? 'text-white/48' : 'text-black/45'
                    }`}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.notepadSearchPlaceholder}
                    className={`w-full min-w-0 bg-transparent text-[13px] outline-none ${
                      systemDark
                        ? 'text-white/92 placeholder:text-white/42'
                        : 'text-[#1d1d1f] placeholder:text-black/38'
                    }`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className={`ml-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                        systemDark
                          ? 'bg-white/24 text-[#1e1e1e] hover:bg-white/36'
                          : 'bg-black/22 text-white hover:bg-black/34'
                      }`}
                      aria-label={t.notepadClearSearch}
                    >
                      <X className="h-2.5 w-2.5 stroke-[2.5]" />
                    </button>
                  )}
                </div>
              </div>
            </header>

            <div className="flex flex-1 min-h-0 flex-col px-7 pb-6 pt-1 overflow-hidden">
              {activeNote && parsedActive ? (
                <>
                  <div
                    className={`mb-3.5 shrink-0 text-center text-[12px] font-medium tabular-nums select-none ${
                      systemDark ? 'text-white/44' : 'text-black/42'
                    }`}
                  >
                    {formatLongDateTime(getNoteTime(activeNote), lang)}
                  </div>
                  <input
                    ref={titleInputRef}
                    type="text"
                    value={parsedActive.title}
                    onFocus={() => setFocusPane('editor')}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    onKeyDown={handleTitleKeyDown}
                    onPaste={handleTitlePaste}
                    placeholder={t.notepadTitlePlaceholder}
                    className={`w-full shrink-0 bg-transparent text-[22px] font-bold leading-[1.35] tracking-[-0.015em] outline-none ${
                      systemDark
                        ? 'text-white/95 placeholder:text-white/28 caret-[#ffcc0a]'
                        : 'text-[#1d1d1f] placeholder:text-black/24 caret-[#c99000]'
                    }`}
                  />
                  <textarea
                    ref={bodyTextareaRef}
                    value={parsedActive.body}
                    onFocus={() => setFocusPane('editor')}
                    onChange={(e) => handleBodyChange(e.target.value)}
                    onKeyDown={handleBodyKeyDown}
                    placeholder={t.notePlaceholder}
                    className={`mt-2 w-full flex-1 resize-none bg-transparent text-[14px] leading-[1.72] outline-none ${
                      systemDark
                        ? 'text-white/88 placeholder:text-white/28 caret-[#ffcc0a]'
                        : 'text-[#1d1d1f]/90 placeholder:text-black/26 caret-[#c99000]'
                    }`}
                  />
                </>
              ) : (
                <div
                  className={`flex h-full flex-col items-center justify-center gap-3 text-[13.5px] ${
                    systemDark ? 'text-white/34' : 'text-black/32'
                  }`}
                >
                  <span>{searchQuery.trim() ? t.notepadNoResults : t.notepadNoNotes}</span>
                  {!searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={handleNewNote}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition active:scale-95 cursor-pointer ${
                        systemDark
                          ? 'bg-[#ffcc0a]/90 text-black hover:bg-[#ffd60a]'
                          : 'bg-[#f5b700] text-black hover:bg-[#eab000]'
                      }`}
                    >
                      <SquarePen className="h-3.5 w-3.5" />
                      <span>{t.newNote}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </main>

          {deleteSheetOpen && activeNote && (
            <div
              className={`absolute inset-0 z-40 flex items-start justify-center pt-[62px] ${
                systemDark ? 'bg-black/34' : 'bg-black/14'
              }`}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setDeleteSheetOpen(false);
              }}
            >
              <div
                className={`w-[290px] rounded-[14px] border px-5 pb-4 pt-5 text-center shadow-[0_20px_50px_rgba(0,0,0,0.36)] backdrop-blur-2xl ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#303134]/96 text-white/95'
                    : 'border-black/[0.08] bg-[#f7f7f8]/96 text-[#1d1d1f]'
                }`}
              >
                <div className="text-[14px] font-semibold">{t.notepadDeleteTitle}</div>
                <p
                  className={`mt-1.5 text-[12px] leading-relaxed ${
                    systemDark ? 'text-white/62' : 'text-black/58'
                  }`}
                >
                  {t.notepadDeleteDesc}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeleteSheetOpen(false)}
                    className={`h-8 rounded-[8px] text-[13px] font-medium transition active:scale-[0.98] cursor-pointer ${
                      systemDark
                        ? 'bg-white/[0.14] text-white/90 hover:bg-white/[0.20]'
                        : 'bg-black/[0.07] text-[#1d1d1f] hover:bg-black/[0.12]'
                    }`}
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    className="h-8 rounded-[8px] bg-[#ff453a] text-[13px] font-medium text-white transition hover:bg-[#ff5a50] active:scale-[0.98] cursor-pointer"
                  >
                    {t.delete}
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
