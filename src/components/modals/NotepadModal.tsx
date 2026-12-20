import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MoreHorizontal, Pin } from 'lucide-react';
import type { NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacTrafficLights, macFieldClass } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSystemDark } from '../../hooks/useSystemDark';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getNotepadModalRadius = () => getViewportVminPx(3);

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
  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getNotepadModalRadius,
    enabled: open && !fullscreen,
  });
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
          className={`mac-modal-glass flex min-h-0 flex-1 backdrop-blur-2xl overflow-hidden ${
            systemDark
              ? 'bg-[#1c1c1e]/92 text-white/95 ring-1 ring-inset ring-white/[0.12]'
              : 'bg-[#f5f5f7]/92 text-[#1d1d1f] ring-1 ring-inset ring-black/[0.07]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
        <aside
          className={`flex shrink-0 flex-col border-r z-10 ${
            systemDark
              ? 'border-white/[0.08] bg-[#26262a]/82'
              : 'border-black/[0.07] bg-white/82'
          } ${fullscreen ? 'w-[280px]' : 'w-[240px]'}`}
        >
          <div className="px-4 pt-4 pb-1 shrink-0">
            <MacTrafficLights
              variant={systemDark ? 'dark' : 'light'}
              onClose={requestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>
          <div className="px-4 pt-2 pb-3 shrink-0">
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'zh-CN' ? '搜索笔记...' : 'Search...'}
                className={`w-full pl-3 pr-8 py-2 text-[12.5px] ${macFieldClass(systemDark)}`}
              />
              <img
                src="./static/svg/search.svg"
                alt=""
                className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 opacity-50 ${
                  systemDark ? 'brightness-0 invert' : ''
                }`}
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 space-y-0.5">
            {filteredNotes.length === 0 ? (
              <div
                className={`py-10 text-center text-xs ${
                  systemDark ? 'text-white/40' : 'text-[#8e8e93]'
                }`}
              >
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
                    className={`w-full rounded-[10px] px-3 py-2.5 text-left text-[12.5px] transition cursor-pointer ${
                      isActive
                        ? systemDark
                          ? 'bg-[#0a84ff]/20 text-[#64b5ff] font-medium'
                          : 'bg-[#007aff]/12 text-[#007aff] font-medium'
                        : systemDark
                        ? 'text-white/82 hover:bg-white/[0.06]'
                        : 'text-[#1d1d1f] hover:bg-black/[0.04]'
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
              className={`flex w-full items-center justify-center gap-2 rounded-[10px] py-2 text-[12.5px] font-medium text-white transition active:scale-[0.98] cursor-pointer ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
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

        <main className="flex flex-1 flex-col overflow-hidden">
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
                  widgetData?.pinnedNoteId === activeNote.id
                    ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]'
                    : systemDark
                    ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                    : 'bg-black/[0.06] text-[#3a3a3c] hover:bg-black/[0.1]'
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
                  className={`flex h-7 w-7 items-center justify-center rounded-lg transition active:scale-95 cursor-pointer ${
                    systemDark
                      ? 'bg-white/[0.08] text-white/80 hover:bg-white/[0.14]'
                      : 'bg-black/[0.06] text-[#1d1d1f] hover:bg-black/[0.1]'
                  }`}
                  aria-label="Note actions"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuOpen && (
                  <div
                    className={`absolute right-0 top-full mt-1.5 z-20 min-w-[128px] rounded-[11px] border py-1 shadow-xl backdrop-blur-xl ${
                      systemDark
                        ? 'border-white/12 bg-[#2c2c30]/95'
                        : 'border-black/[0.08] bg-white/95'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleRemoveActive}
                      className={`flex w-full items-center gap-2 px-3.5 py-2 text-[12px] font-medium transition cursor-pointer ${
                        systemDark
                          ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                          : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                      }`}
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
                className={`h-full w-full resize-none bg-transparent text-[14.5px] leading-[1.9] outline-none ${
                  systemDark
                    ? 'text-white/92 placeholder:text-white/32'
                    : 'text-[#1d1d1f] placeholder:text-[#8e8e93]'
                }`}
              />
            ) : (
              <div
                className={`flex h-full items-center justify-center text-sm ${
                  systemDark ? 'text-white/40' : 'text-[#8e8e93]'
                }`}
              >
                {lang === 'zh-CN' ? '暂无笔记' : 'No notes'}
              </div>
            )}
          </div>
        </main>
        </div>
      </div>
    </div>
  );
};
