import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MoreHorizontal, Pin } from 'lucide-react';
import type { NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacTrafficLights } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';

interface NotepadModalProps {
  open: boolean;
  widgetData?: NotepadWidgetData | null;
  onUpdateWidget?: (patch: Partial<NotepadWidgetData>) => void;
  onClose: () => void;
}

export const NotepadModal: React.FC<NotepadModalProps> = ({
  open,
  widgetData,
  onUpdateWidget,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const notes = useAppStore((s) => s.notes);
  const addNote = useAppStore((s) => s.addNote);
  const editNote = useAppStore((s) => s.editNote);
  const removeNote = useAppStore((s) => s.removeNote);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
  });

  useEffect(() => {
    if (!open) return;
    registerModal();
    setFullscreen(false);
    setMenuOpen(false);
    setConfirmDelete(false);
    setSearchQuery('');
    if (notes.length > 0) {
      setActiveId(notes[0].id);
    } else {
      setActiveId(null);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, requestClose, registerModal, unregisterModal]);

  const filteredNotes = useMemo(() => {
    if (!searchQuery) return notes;
    try {
      const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, 'i');
      return notes.filter((n) => re.test(n.text));
    } catch {
      const lower = searchQuery.toLowerCase();
      return notes.filter((n) => n.text.toLowerCase().includes(lower));
    }
  }, [notes, searchQuery]);

  useEffect(() => {
    if (!open) return;
    if (filteredNotes.length === 0) {
      setActiveId(null);
    } else if (!filteredNotes.some((n) => n.id === activeId)) {
      setActiveId(filteredNotes[0].id);
    }
  }, [open, filteredNotes, activeId]);

  useEffect(() => {
    if (!open || !activeId || activeId.startsWith('default-note')) return;
    const id = setTimeout(() => textareaRef.current?.focus(), 40);
    return () => clearTimeout(id);
  }, [open, activeId]);

  if (!open) return null;

  const activeNote = filteredNotes.find((n) => n.id === activeId) ?? null;

  const handleNewNote = () => {
    const id = addNote('');
    setSearchQuery('');
    setActiveId(id);
    setMenuOpen(false);
  };

  const handleRemoveActive = () => {
    if (!activeNote) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    removeNote(activeNote.id);
    setMenuOpen(false);
    setConfirmDelete(false);
  };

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
        className={`flex bg-[#f9faff] text-[#363636] shadow-[0_24px_64px_rgba(0,0,0,0.3)] overflow-hidden will-change-transform ${
          fullscreen
            ? 'h-screen w-screen rounded-none'
            : 'w-[min(120vmin,94vw)] h-[min(80vmin,86vh)] min-w-[min(680px,94vw)] min-h-[min(460px,86vh)] max-w-[94vw] max-h-[86vh] rounded-[3vmin]'
        }`}
      >
        <aside
          className={`flex shrink-0 flex-col bg-white shadow-[4px_0_24px_rgba(15,23,42,0.06)] z-10 ${
            fullscreen ? 'w-[30vmin] min-w-[240px]' : 'w-[26vmin] min-w-[210px]'
          }`}
        >
          <div className="px-4 pt-4 pb-1 shrink-0">
            <MacTrafficLights
              onClose={requestClose}
              onMinimize={requestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>
          <div className="px-4 pt-2 pb-4 shrink-0">
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'zh-CN' ? '搜索笔记...' : 'Search...'}
                className="w-full rounded-xl bg-[#f4f7fc] pl-3.5 pr-9 py-2.5 text-xs text-[#363636] outline-none focus:ring-1 focus:ring-[#007aff]"
              />
              <img
                src="./static/svg/search.svg"
                alt=""
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 opacity-50"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3">
            {filteredNotes.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {lang === 'zh-CN' ? '暂无笔记' : 'No notes'}
              </div>
            ) : (
              filteredNotes.map((n) => {
                const isActive = n.id === activeNote?.id;
                const snippet = n.text.trim().slice(0, 30) || t.untitledNote;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setActiveId(n.id);
                      setMenuOpen(false);
                      setConfirmDelete(false);
                    }}
                    className={`w-full border-b border-dashed border-[#e4e7ee] px-3 py-3 text-left text-xs transition cursor-pointer ${
                      isActive
                        ? 'bg-[#007aff]/10 text-[#007aff] font-medium rounded-xl border-b-transparent'
                        : 'text-[#363636] hover:bg-slate-50'
                    }`}
                  >
                    <div className="truncate">{snippet}</div>
                  </button>
                );
              })
            )}
          </div>

          <footer className="p-4 shrink-0">
            <button
              type="button"
              onClick={handleNewNote}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#007aff] hover:bg-[#0066d6] py-2.5 text-xs font-medium text-white transition cursor-pointer"
            >
              <img
                src="./static/svg/annotation-plus.svg"
                alt=""
                className="h-4 w-4 brightness-0 invert"
              />
              <span>{t.newNote}</span>
            </button>
          </footer>
        </aside>

        <main className="flex flex-1 flex-col bg-[#f9faff] overflow-hidden">
          <header className="flex items-center justify-end gap-2 px-5 pt-4 pb-2 shrink-0">
            {activeNote && onUpdateWidget && (
              <button
                type="button"
                onClick={() => {
                  const isPinned = widgetData?.pinnedNoteId === activeNote.id;
                  onUpdateWidget(
                    isPinned
                      ? { pinnedNoteId: undefined, viewType: 'open' }
                      : { pinnedNoteId: activeNote.id, viewType: 'closed' }
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  widgetData?.pinnedNoteId === activeNote.id
                    ? 'bg-[#ff9f0a]/15 text-[#d97706]'
                    : 'bg-slate-200/70 text-[#555b70] hover:bg-slate-200'
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                <span>
                  {widgetData?.pinnedNoteId === activeNote.id
                    ? t.notepadPinnedBadge
                    : t.notepadPinNote}
                </span>
              </button>
            )}
            {activeNote && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen((v) => !v);
                    setConfirmDelete(false);
                  }}
                  className="flex h-[3.2vmin] w-[3.2vmin] min-h-[28px] min-w-[28px] items-center justify-center rounded-[1.1vmin] bg-slate-200/75 text-[#1d1d1f] hover:bg-slate-300/70 transition cursor-pointer"
                  aria-label="Note actions"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 z-20 min-w-[128px] rounded-xl bg-white py-1 shadow-lg border border-slate-200/80">
                    <button
                      type="button"
                      onClick={handleRemoveActive}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-xs text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <img src="./static/svg/trash.svg" alt="" className="h-3.5 w-3.5" />
                      <span>
                        {confirmDelete
                          ? lang === 'zh-CN' ? '确认删除？' : 'Confirm delete?'
                          : t.delete}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </header>

          <div className="flex-1 px-8 pb-6 pt-1 overflow-hidden">
            {activeNote ? (
              <textarea
                ref={textareaRef}
                value={activeNote.text}
                onChange={(e) => editNote(activeNote.id, e.target.value)}
                placeholder={t.notePlaceholder}
                className="h-full w-full resize-none bg-transparent text-[max(1.65vmin,14px)] leading-[2.2] text-[#363636] outline-none"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                {lang === 'zh-CN' ? '暂无笔记' : 'No notes'}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
