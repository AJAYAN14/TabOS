import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, GripVertical, Plus, X } from 'lucide-react';
import type { TodoItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacTrafficLights } from '../ui/Modal';

interface TodoModalProps {
  open: boolean;
  onClose: () => void;
}

export const TodoModal: React.FC<TodoModalProps> = ({ open, onClose }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const todos = useAppStore((s) => s.todos);
  const todosHistory = useAppStore((s) => s.todosHistory);
  const addTodo = useAppStore((s) => s.addTodo);
  const editTodo = useAppStore((s) => s.editTodo);
  const completeTodo = useAppStore((s) => s.completeTodo);
  const uncompleteTodo = useAppStore((s) => s.uncompleteTodo);
  const removeTodo = useAppStore((s) => s.removeTodo);
  const reorderTodos = useAppStore((s) => s.reorderTodos);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [view, setView] = useState<'main' | 'history'>('main');
  const [quickTitle, setQuickTitle] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const [editor, setEditor] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    title: string;
    text: string;
  } | null>(null);

  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    registerModal();
    setFullscreen(false);
    setView('main');
    setQuickTitle('');
    setDateFilter('');
    setEditor(null);
    return () => unregisterModal();
  }, [open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editor) setEditor(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, editor, onClose]);

  useEffect(() => {
    if (!editor) return;
    const id = setTimeout(() => {
      if (editor.title.trim()) textAreaRef.current?.focus();
      else titleInputRef.current?.focus();
    }, 40);
    return () => clearTimeout(id);
  }, [editor?.mode, editor?.id]);

  const historyGroups = useMemo(() => {
    const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';
    const sorted = [...todosHistory].sort(
      (a, b) => (b.dateCompleted ?? b.dateAdded) - (a.dateCompleted ?? a.dateAdded)
    );
    const filtered = dateFilter
      ? sorted.filter((item) => {
          const d = new Date(item.dateCompleted ?? item.dateAdded);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          return key === dateFilter;
        })
      : sorted;

    const groups: { dayKey: string; label: string; items: TodoItem[] }[] = [];
    for (const item of filtered) {
      const d = new Date(item.dateCompleted ?? item.dateAdded);
      const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      let g = groups.find((x) => x.dayKey === dayKey);
      if (!g) {
        g = {
          dayKey,
          label: d.toLocaleDateString(locale, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          }),
          items: [],
        };
        groups.push(g);
      }
      g.items.push(item);
    }
    return groups;
  }, [todosHistory, dateFilter, lang]);

  if (!open) return null;

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (trimmed) {
      addTodo(trimmed, '');
      setQuickTitle('');
      return;
    }
    setEditor({ mode: 'create', title: '', text: '' });
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor || !editor.title.trim()) return;
    if (editor.mode === 'create') {
      addTodo(editor.title.trim(), editor.text);
    } else if (editor.id) {
      editTodo(editor.id, editor.title.trim(), editor.text);
    }
    setEditor(null);
  };

  return (
    <div
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#303030]/42 ${
        fullscreen ? 'p-0' : 'p-4'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-fade relative flex flex-col bg-[#282828] text-white shadow-[0_24px_64px_rgba(0,0,0,0.45)] overflow-hidden ${
          fullscreen
            ? 'h-screen w-screen rounded-none'
            : 'w-[min(80vmin,94vw)] h-[min(74vmin,86vh)] min-w-[min(520px,94vw)] min-h-[min(460px,86vh)] max-w-[94vw] max-h-[86vh] rounded-[3vmin]'
        }`}
      >
        <header className="grid grid-cols-[1fr_auto_1fr] items-center px-5 py-3.5 shrink-0 border-b border-white/6">
          <div className="flex items-center justify-start">
            <MacTrafficLights
              variant="dark"
              onClose={onClose}
              onMinimize={onClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>
          <h2 className="text-[14px] font-semibold text-white/90">{t.todoTitle}</h2>
          <div />
        </header>

        <div className="flex flex-1 min-h-0 flex-col p-[3.2vmin]">
        {view === 'main' ? (
          <>
            <div className="mb-5 flex items-center gap-3 shrink-0">
              <form onSubmit={handleQuickSubmit} className="flex flex-1 items-center gap-2">
                <input
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder={t.addNewTask}
                  className="h-[5.6vmin] min-h-[42px] flex-1 rounded-[1.4vmin] bg-[#32343c] px-4 text-sm text-white placeholder:text-white/40 outline-none focus:ring-1 focus:ring-[#777bf7]"
                />
                <button
                  type="submit"
                  className="flex h-[5.6vmin] w-[5.6vmin] min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-[1.4vmin] bg-[#6946ff] hover:bg-[#5835ec] text-white transition cursor-pointer"
                  aria-label="Add task"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </form>

              <button
                type="button"
                onClick={() => setView('history')}
                title={lang === 'zh-CN' ? '历史记录' : 'History'}
                className="flex h-[5.6vmin] w-[5.6vmin] min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-[1.4vmin] bg-[#32343c] text-[#777bf7] hover:bg-[#3d404a] transition cursor-pointer"
              >
                <Check className="h-5 w-5 stroke-[2.5]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {todos.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-white/35">
                  {lang === 'zh-CN' ? '暂无待办任务' : 'No tasks yet'}
                </div>
              ) : (
                todos.map((item) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDraggingId(item.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (draggingId && draggingId !== item.id) {
                        reorderTodos(draggingId, item.id);
                      }
                    }}
                    onDragEnd={() => setDraggingId(null)}
                    onClick={() =>
                      setEditor({
                        mode: 'edit',
                        id: item.id,
                        title: item.title,
                        text: item.text || '',
                      })
                    }
                    className={`flex items-center gap-3.5 rounded-[1.6vmin] bg-[#32343c] px-4 py-3.5 hover:bg-[#393c46] transition cursor-pointer ${
                      draggingId === item.id ? 'opacity-50' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        completeTodo(item.id);
                      }}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[#777bf7] hover:bg-[#777bf7]/20 transition cursor-pointer"
                      aria-label="Complete"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-white/95">{item.title}</div>
                      {item.text?.trim() && (
                        <div className="mt-0.5 truncate text-xs text-white/45">{item.text}</div>
                      )}
                    </div>
                    <GripVertical className="h-4 w-4 shrink-0 text-white/35 cursor-grab" />
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mb-5 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-xl bg-[#32343c] px-3.5 py-2 text-xs text-white outline-none focus:ring-1 focus:ring-[#777bf7]"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter('')}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#32343c] text-white/70 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setView('main')}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#32343c] text-white/80 hover:bg-[#3d404a] transition cursor-pointer"
                aria-label="Back to tasks"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-5 pr-1">
              {historyGroups.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-white/35">
                  {lang === 'zh-CN' ? '暂无已完成记录' : 'History is empty'}
                </div>
              ) : (
                historyGroups.map((group) => (
                  <div key={group.dayKey} className="space-y-2">
                    <div className="text-xs font-medium text-white/45 px-1">{group.label}</div>
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3.5 rounded-[1.6vmin] bg-[#32343c]/80 px-4 py-3"
                      >
                        <button
                          type="button"
                          onClick={() => uncompleteTodo(item.id)}
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#777bf7] text-white cursor-pointer"
                          aria-label="Uncomplete"
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </button>
                        <span className="flex-1 truncate text-sm text-white/60 line-through">
                          {item.title}
                        </span>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          </>
        )}
        </div>

        {editor && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-6"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setEditor(null);
            }}
          >
            <form
              onSubmit={handleSaveEditor}
              className="animate-fade w-full max-w-[480px] rounded-[2.4vmin] bg-[#202328] p-6 space-y-4 shadow-2xl"
            >
              <input
                ref={titleInputRef}
                type="text"
                required
                value={editor.title}
                onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                placeholder={lang === 'zh-CN' ? '任务名称' : 'Task name'}
                className="w-full rounded-xl bg-[#32343c] px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none focus:ring-1 focus:ring-[#777bf7]"
              />
              <textarea
                ref={textAreaRef}
                rows={6}
                value={editor.text}
                onChange={(e) => setEditor({ ...editor, text: e.target.value })}
                placeholder={lang === 'zh-CN' ? '任务详情...' : 'Task description...'}
                className="w-full resize-none rounded-xl bg-[#32343c] px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none focus:ring-1 focus:ring-[#777bf7]"
              />
              <div className="flex items-center justify-between pt-2">
                <div>
                  {editor.mode === 'edit' && editor.id && (
                    <button
                      type="button"
                      onClick={() => {
                        removeTodo(editor.id!);
                        setEditor(null);
                      }}
                      className="rounded-xl bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2 text-xs font-medium text-rose-400 transition cursor-pointer"
                    >
                      {t.delete}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditor(null)}
                    className="rounded-xl bg-[#32343c] hover:bg-[#3e414b] px-5 py-2 text-xs font-medium text-white/80 transition cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-6 py-2 text-xs font-medium text-white transition cursor-pointer"
                  >
                    {t.save}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
