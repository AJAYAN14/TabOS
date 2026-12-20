import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Flag,
  GripVertical,
  Info,
  Outdent,
  Pencil,
  Plus,
  Repeat,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  TodoAppearance,
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoRepeat,
  TodoSmartView,
  TodoWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacTrafficLights } from '../ui/Modal';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { TodoListGlyph, TodoSmartGlyph } from '../widgets/TodoWidget';
import {
  APPLE_REMINDERS_COLORS,
  computeTodoCounts,
  filterTodos,
  formatDueBadge,
  getLocalDateKey,
  getNextWeekendDateKey,
  getNextWeekMondayDateKey,
  getOffsetDateKey,
  getPriorityMarker,
  resolveItemListId,
  resolveTodoAppearance,
  resolveTodoFilter,
  SMART_VIEW_META,
  TODO_LIST_ICONS,
} from '../../engine/todo';

interface TodoModalProps {
  open: boolean;
  widgetData?: TodoWidgetData | null;
  onUpdateWidget?: (patch: Partial<TodoWidgetData>) => void;
  onClose: () => void;
}

type ActiveNav =
  | { kind: 'smart'; smartView: TodoSmartView }
  | { kind: 'list'; listId: string }
  | { kind: 'completed' };

const COMPLETE_DELAY_MS = 1600;

function resolveTonightTime(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 18) {
    return '18:00';
  }
  if (hour < 23) {
    return `${String(hour + 1).padStart(2, '0')}:00`;
  }
  return '23:59';
}

interface TodoRowProps {
  item: TodoItem;
  circleColor: string;
  accentColor: string;
  isDark: boolean;
  lists: TodoList[];
  showListBadge: boolean;
  isSubtask: boolean;
  subtaskCount: number;
  subtasksCollapsed: boolean;
  canIndent: boolean;
  expanded: boolean;
  isDragging: boolean;
  completing: boolean;
  draggableEnabled: boolean;
  onToggleExpand: () => void;
  onToggleCollapseSubtasks: () => void;
  onStartAddSubtask: () => void;
  onIndent: (currentTitle: string) => void;
  onOutdent: (currentTitle: string) => void;
  onComplete: () => void;
  onUpdate: (patch: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>) => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragOverItem: () => void;
  onDragEnd: () => void;
}

const TodoRow: React.FC<TodoRowProps> = ({
  item,
  circleColor,
  accentColor,
  isDark,
  lists,
  showListBadge,
  isSubtask,
  subtaskCount,
  subtasksCollapsed,
  canIndent,
  expanded,
  isDragging,
  completing,
  draggableEnabled,
  onToggleExpand,
  onToggleCollapseSubtasks,
  onStartAddSubtask,
  onIndent,
  onOutdent,
  onComplete,
  onUpdate,
  onDelete,
  onDragStart,
  onDragOverItem,
  onDragEnd,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const [titleDraft, setTitleDraft] = useState(item.title);
  const [notesDraft, setNotesDraft] = useState(item.text ?? '');

  useEffect(() => {
    setTitleDraft(item.title);
  }, [item.title]);

  useEffect(() => {
    setNotesDraft(item.text ?? '');
  }, [item.text]);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(item.title);
      return;
    }
    if (trimmed !== item.title) {
      onUpdate({ title: trimmed });
    }
  };

  const commitNotes = () => {
    const trimmed = notesDraft.trim();
    if (trimmed !== (item.text ?? '')) {
      onUpdate({ text: trimmed });
    }
  };

  const getRepeatLabel = (repeat?: TodoRepeat): string => {
    switch (repeat) {
      case 'daily':
        return t.todoRepeatDaily;
      case 'weekdays':
        return t.todoRepeatWeekdays;
      case 'weekly':
        return t.todoRepeatWeekly;
      case 'monthly':
        return t.todoRepeatMonthly;
      case 'yearly':
        return t.todoRepeatYearly;
      default:
        return '';
    }
  };

  const currentListId = resolveItemListId(item, lists);
  const itemList = lists.find((l) => l.id === currentListId);
  const dueBadge = formatDueBadge(item.dueDate, item.dueTime, lang);
  const repeatLabel = getRepeatLabel(item.repeat);
  const priorityStr = getPriorityMarker(item.priority);

  const todayKey = getLocalDateKey();
  const tomorrowKey = getOffsetDateKey(1);
  const weekendKey = getNextWeekendDateKey();
  const nextWeekKey = getNextWeekMondayDateKey();
  const tonightTime = resolveTonightTime();
  const isTonightActive =
    item.dueDate === todayKey && item.dueTime === '18:00';

  const rowBorder = isDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const titleText = isDark ? 'text-white/92' : 'text-[#1c1c1e]';
  const subText = isDark ? 'text-white/48' : 'text-[#8e8e93]';
  const surfaceControl = isDark
    ? 'bg-white/[0.07] text-white/90 border-white/10'
    : 'bg-[#f2f2f7] text-[#1c1c1e] border-black/[0.06]';

  const hasMetaRow = Boolean(
    dueBadge ||
      repeatLabel ||
      (showListBadge && itemList && !isSubtask) ||
      subtaskCount > 0
  );

  return (
    <div
      draggable={draggableEnabled}
      onDragStart={onDragStart}
      onDragOver={(e) => {
        if (!draggableEnabled) return;
        e.preventDefault();
        onDragOverItem();
      }}
      onDragEnd={onDragEnd}
      className={`group border-b py-2.5 transition-opacity ${
        isSubtask ? 'ml-8' : ''
      } ${rowBorder} ${isDragging ? 'opacity-45' : ''}`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onComplete}
          aria-label={completing ? t.todoRestore : t.todoMarkDone}
          className={`mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.6px] p-[2.5px] transition-all cursor-pointer ${
            completing
              ? ''
              : isDark
              ? 'border-white/32 hover:border-white/60'
              : 'border-[#c7c7cc] hover:border-[#8e8e93]'
          }`}
          style={completing ? { borderColor: circleColor } : undefined}
        >
          {completing && (
            <span
              className="h-full w-full rounded-full"
              style={{ backgroundColor: circleColor }}
            />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {priorityStr && (
              <span
                className="shrink-0 text-[13px] font-bold"
                style={{ color: accentColor }}
              >
                {priorityStr}
              </span>
            )}
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Tab') {
                  if (e.shiftKey && isSubtask) {
                    e.preventDefault();
                    onOutdent(titleDraft);
                  } else if (!e.shiftKey && canIndent) {
                    e.preventDefault();
                    onIndent(titleDraft);
                  }
                }
              }}
              className={`min-w-0 flex-1 bg-transparent text-[14px] font-medium outline-none transition-opacity ${titleText} ${
                completing ? 'opacity-50' : ''
              }`}
            />
          </div>

          {(expanded || item.text?.trim()) && (
            <input
              type="text"
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              onBlur={commitNotes}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder={t.todoNotesPlaceholder}
              className={`mt-0.5 w-full bg-transparent text-[12px] outline-none ${subText} ${
                isDark ? 'placeholder:text-white/25' : 'placeholder:text-[#aeaeb2]'
              }`}
            />
          )}

          {hasMetaRow && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px]">
              {dueBadge && (
                <span
                  className={`tabular-nums ${
                    dueBadge.overdue ? 'font-medium text-[#ff3b30]' : subText
                  }`}
                >
                  {dueBadge.label}
                </span>
              )}
              {repeatLabel && (
                <span className={`inline-flex items-center gap-0.5 ${subText}`}>
                  <Repeat className="h-3 w-3" />
                  <span>{repeatLabel}</span>
                </span>
              )}
              {showListBadge && itemList && !isSubtask && (
                <span className={`inline-flex items-center gap-1 ${subText}`}>
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: itemList.color }}
                  />
                  <span>{itemList.name}</span>
                </span>
              )}
              {subtaskCount > 0 && (
                <button
                  type="button"
                  onClick={onToggleCollapseSubtasks}
                  className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 transition cursor-pointer hover:opacity-80 ${subText}`}
                >
                  {subtasksCollapsed ? (
                    <ChevronRight className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                  <span className="tabular-nums">
                    {subtaskCount} {t.todoSubtasksCount}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 pt-0.5">
          {!isSubtask && (
            <button
              type="button"
              onClick={onStartAddSubtask}
              title={t.todoAddSubtask}
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${subText} opacity-0 group-hover:opacity-100 ${
                isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <CornerDownRight className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdate({ flagged: !item.flagged })}
            title={t.todoFlag}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
              item.flagged
                ? 'text-[#ff9500]'
                : `${subText} opacity-0 group-hover:opacity-100 ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
                  }`
            }`}
          >
            <Flag
              className={`h-3.5 w-3.5 ${item.flagged ? 'fill-[#ff9500]' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={onToggleExpand}
            title={t.todoDetails}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
              expanded
                ? 'text-[#007aff] bg-[#007aff]/12'
                : `${subText} opacity-0 group-hover:opacity-100 ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
                  }`
            }`}
          >
            <Info className="h-3.5 w-3.5" />
          </button>

          {draggableEnabled && (
            <span
              className={`flex h-7 w-6 items-center justify-center cursor-grab opacity-0 group-hover:opacity-70 ${subText}`}
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <div
          className={`mt-2.5 ml-7 rounded-xl border p-3 space-y-2.5 text-[12px] ${
            isDark
              ? 'border-white/[0.08] bg-white/[0.04]'
              : 'border-black/[0.06] bg-[#f8f8fb]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`mr-1 font-medium ${subText}`}>{t.todoDueDate}:</span>
            {[
              {
                key: 'today',
                label: t.todoTodayQuick,
                active: item.dueDate === todayKey && item.dueTime !== '18:00',
                apply: () =>
                  onUpdate({
                    dueDate:
                      item.dueDate === todayKey && item.dueTime !== '18:00'
                        ? undefined
                        : todayKey,
                    dueTime:
                      item.dueDate === todayKey && item.dueTime !== '18:00'
                        ? undefined
                        : item.dueTime,
                  }),
              },
              {
                key: 'tonight',
                label: t.todoTonightQuick,
                active: isTonightActive,
                apply: () =>
                  onUpdate({
                    dueDate: isTonightActive ? undefined : todayKey,
                    dueTime: isTonightActive ? undefined : tonightTime,
                  }),
              },
              {
                key: 'tomorrow',
                label: t.todoTomorrowQuick,
                active: item.dueDate === tomorrowKey,
                apply: () =>
                  onUpdate({
                    dueDate: item.dueDate === tomorrowKey ? undefined : tomorrowKey,
                  }),
              },
              {
                key: 'weekend',
                label: t.todoWeekendQuick,
                active: item.dueDate === weekendKey,
                apply: () =>
                  onUpdate({
                    dueDate: item.dueDate === weekendKey ? undefined : weekendKey,
                  }),
              },
              {
                key: 'nextweek',
                label: t.todoNextWeekQuick,
                active: item.dueDate === nextWeekKey,
                apply: () =>
                  onUpdate({
                    dueDate: item.dueDate === nextWeekKey ? undefined : nextWeekKey,
                  }),
              },
            ].map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.apply}
                className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                  chip.active
                    ? 'bg-[#007aff] text-white'
                    : isDark
                    ? 'bg-white/[0.08] text-white/80 hover:bg-white/[0.14]'
                    : 'bg-white text-[#1c1c1e] shadow-2xs hover:bg-slate-100'
                }`}
              >
                {chip.label}
              </button>
            ))}

            <input
              type="date"
              value={item.dueDate ?? ''}
              onChange={(e) =>
                onUpdate({
                  dueDate: e.target.value || undefined,
                  dueTime: e.target.value ? item.dueTime : undefined,
                })
              }
              className={`rounded-lg border px-2 py-1 text-[11.5px] outline-none ${surfaceControl}`}
            />
            {item.dueDate && (
              <>
                <input
                  type="time"
                  value={item.dueTime ?? ''}
                  onChange={(e) =>
                    onUpdate({ dueTime: e.target.value || undefined })
                  }
                  className={`rounded-lg border px-2 py-1 text-[11.5px] outline-none ${surfaceControl}`}
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      dueDate: undefined,
                      dueTime: undefined,
                      repeat: 'none',
                    })
                  }
                  className={`rounded-lg p-1 ${subText} hover:text-[#ff3b30] cursor-pointer`}
                  aria-label={t.clearFilter}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5">
                <span className={`font-medium ${subText}`}>{t.todoRepeat}:</span>
                <select
                  value={item.repeat ?? 'none'}
                  onChange={(e) =>
                    onUpdate({ repeat: e.target.value as TodoRepeat })
                  }
                  className={`rounded-lg border px-2 py-1 text-[11.5px] outline-none cursor-pointer ${surfaceControl}`}
                >
                  <option value="none">{t.todoRepeatNone}</option>
                  <option value="daily">{t.todoRepeatDaily}</option>
                  <option value="weekdays">{t.todoRepeatWeekdays}</option>
                  <option value="weekly">{t.todoRepeatWeekly}</option>
                  <option value="monthly">{t.todoRepeatMonthly}</option>
                  <option value="yearly">{t.todoRepeatYearly}</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5">
                <span className={`font-medium ${subText}`}>{t.todoPriority}:</span>
                <select
                  value={item.priority ?? 'none'}
                  onChange={(e) =>
                    onUpdate({ priority: e.target.value as TodoPriority })
                  }
                  className={`rounded-lg border px-2 py-1 text-[11.5px] outline-none cursor-pointer ${surfaceControl}`}
                >
                  <option value="none">{t.todoPriorityNone}</option>
                  <option value="low">{t.todoPriorityLow}</option>
                  <option value="medium">{t.todoPriorityMedium}</option>
                  <option value="high">{t.todoPriorityHigh}</option>
                </select>
              </label>

              {!item.parentId && (
                <label className="flex items-center gap-1.5">
                  <span className={`font-medium ${subText}`}>{t.todoListField}:</span>
                  <select
                    value={currentListId}
                    onChange={(e) => onUpdate({ listId: e.target.value })}
                    className={`rounded-lg border px-2 py-1 text-[11.5px] outline-none cursor-pointer ${surfaceControl}`}
                  >
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {!item.parentId && (
                <button
                  type="button"
                  onClick={onStartAddSubtask}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'text-white/80 hover:bg-white/10'
                      : 'text-[#1c1c1e] hover:bg-black/5'
                  }`}
                >
                  <CornerDownRight className="h-3.5 w-3.5" />
                  <span>{t.todoAddSubtask}</span>
                </button>
              )}

              {canIndent && (
                <button
                  type="button"
                  onClick={() => onIndent(titleDraft)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'text-white/80 hover:bg-white/10'
                      : 'text-[#1c1c1e] hover:bg-black/5'
                  }`}
                >
                  <span>{t.todoIndentSubtask}</span>
                </button>
              )}

              {Boolean(item.parentId) && (
                <button
                  type="button"
                  onClick={() => onOutdent(titleDraft)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'text-white/80 hover:bg-white/10'
                      : 'text-[#1c1c1e] hover:bg-black/5'
                  }`}
                >
                  <Outdent className="h-3.5 w-3.5" />
                  <span>{t.todoOutdentSubtask}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-[#ff3b30] hover:bg-[#ff3b30]/10 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.delete}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const TodoModal: React.FC<TodoModalProps> = ({
  open,
  widgetData,
  onUpdateWidget,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const globalTheme = useAppStore((s) => s.settings.theme);
  const todos = useAppStore((s) => s.todos);
  const todosHistory = useAppStore((s) => s.todosHistory);
  const todoLists = useAppStore((s) => s.todoLists);
  const addTodo = useAppStore((s) => s.addTodo);
  const updateTodo = useAppStore((s) => s.updateTodo);
  const completeTodo = useAppStore((s) => s.completeTodo);
  const uncompleteTodo = useAppStore((s) => s.uncompleteTodo);
  const removeTodo = useAppStore((s) => s.removeTodo);
  const removeTodoHistory = useAppStore((s) => s.removeTodoHistory);
  const clearTodoHistory = useAppStore((s) => s.clearTodoHistory);
  const reorderTodos = useAppStore((s) => s.reorderTodos);
  const addTodoList = useAppStore((s) => s.addTodoList);
  const editTodoList = useAppStore((s) => s.editTodoList);
  const removeTodoList = useAppStore((s) => s.removeTodoList);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [nav, setNav] = useState<ActiveNav>({ kind: 'smart', smartView: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [completingIds, setCompletingIds] = useState<string[]>([]);
  const [collapsedParentIds, setCollapsedParentIds] = useState<string[]>([]);

  const [creatingInline, setCreatingInline] = useState(false);
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlineNotes, setInlineNotes] = useState('');

  const [subtaskParentId, setSubtaskParentId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState('');

  const [showListCompleted, setShowListCompleted] = useState(false);
  const [confirmClearListCompleted, setConfirmClearListCompleted] = useState(false);
  const [widgetConfigOpen, setWidgetConfigOpen] = useState(false);
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);

  const [listDialog, setListDialog] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    name: string;
    color: string;
    icon: TodoListIcon;
  } | null>(null);

  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const subtaskInputRef = useRef<HTMLInputElement | null>(null);
  const listNameRef = useRef<HTMLInputElement | null>(null);
  const pendingTimersRef = useRef<Map<string, number>>(new Map());

  const flushPendingCompletions = () => {
    if (pendingTimersRef.current.size === 0) return;
    const ids = Array.from(pendingTimersRef.current.keys());
    for (const timerId of pendingTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    pendingTimersRef.current.clear();
    setCompletingIds([]);
    for (const id of ids) {
      useAppStore.getState().completeTodo(id);
    }
  };

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose: () => {
      flushPendingCompletions();
      onClose();
    },
    fullscreen,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
  });

  const handleRequestClose = () => {
    flushPendingCompletions();
    requestClose();
  };

  useEffect(() => {
    window.addEventListener('beforeunload', flushPendingCompletions);
    return () => {
      window.removeEventListener('beforeunload', flushPendingCompletions);
      flushPendingCompletions();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    registerModal();
    setFullscreen(false);
    setSearchQuery('');
    setDateFilter('');
    setExpandedId(null);
    setCreatingInline(false);
    setInlineTitle('');
    setInlineNotes('');
    setSubtaskParentId(null);
    setSubtaskTitle('');
    setShowListCompleted(false);
    setConfirmClearListCompleted(false);
    setWidgetConfigOpen(false);
    setConfirmClearCompleted(false);
    setListDialog(null);

    const initial = resolveTodoFilter(widgetData, todoLists);
    if (initial.mode === 'list') {
      setNav({ kind: 'list', listId: initial.list.id });
    } else {
      setNav({ kind: 'smart', smartView: initial.smartView });
    }

    return () => unregisterModal();
  }, [open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (listDialog) {
        setListDialog(null);
      } else if (widgetConfigOpen) {
        setWidgetConfigOpen(false);
      } else if (subtaskParentId) {
        setSubtaskParentId(null);
        setSubtaskTitle('');
      } else if (creatingInline) {
        setCreatingInline(false);
        setInlineTitle('');
        setInlineNotes('');
      } else if (expandedId) {
        setExpandedId(null);
      } else {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    listDialog,
    widgetConfigOpen,
    subtaskParentId,
    creatingInline,
    expandedId,
  ]);

  useEffect(() => {
    if (creatingInline) {
      const id = window.setTimeout(() => inlineInputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [creatingInline]);

  useEffect(() => {
    if (subtaskParentId) {
      const id = window.setTimeout(() => subtaskInputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [subtaskParentId]);

  useEffect(() => {
    if (listDialog) {
      const id = window.setTimeout(() => listNameRef.current?.focus(), 30);
      return () => window.clearTimeout(id);
    }
  }, [listDialog?.mode, listDialog?.id]);

  const widgetAppearance: TodoAppearance = widgetData
    ? resolveTodoAppearance(widgetData)
    : globalTheme === 'dark'
    ? 'dark'
    : 'light';
  const isDark = widgetAppearance === 'dark';

  const todayKey = getLocalDateKey();
  const counts = useMemo(
    () => computeTodoCounts(todos, todoLists, todayKey),
    [todos, todoLists, todayKey]
  );

  const activeList =
    nav.kind === 'list'
      ? todoLists.find((l) => l.id === nav.listId) ?? todoLists[0]
      : null;

  const isHierarchicalView =
    nav.kind === 'list' ||
    (nav.kind === 'smart' &&
      (nav.smartView === 'all' || nav.smartView === 'flagged'));

  const displayedTodos = useMemo(() => {
    if (nav.kind === 'completed') return [];
    const filter =
      nav.kind === 'list' && activeList
        ? ({ mode: 'list', list: activeList } as const)
        : ({
            mode: 'smart',
            smartView: nav.kind === 'smart' ? nav.smartView : 'all',
          } as const);

    let result = filterTodos(todos, filter, todoLists, todayKey);
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          (it.text ?? '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [nav, activeList, todos, todoLists, todayKey, searchQuery]);

  const subtaskCountByParent = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of todos) {
      if (item.parentId) {
        map.set(item.parentId, (map.get(item.parentId) ?? 0) + 1);
      }
    }
    return map;
  }, [todos]);

  const listCompletedItems = useMemo(() => {
    if (nav.kind !== 'list' || !activeList) return [];
    const q = searchQuery.trim().toLowerCase();
    return [...todosHistory]
      .filter((it) => {
        if (resolveItemListId(it, todoLists) !== activeList.id) return false;
        if (!q) return true;
        return (
          it.title.toLowerCase().includes(q) ||
          (it.text ?? '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          (b.dateCompleted ?? b.dateAdded) - (a.dateCompleted ?? a.dateAdded)
      );
  }, [nav.kind, activeList, todosHistory, todoLists, searchQuery]);

  const completedGroups = useMemo(() => {
    if (nav.kind !== 'completed') return [];
    const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...todosHistory]
      .filter((it) => {
        if (!q) return true;
        return (
          it.title.toLowerCase().includes(q) ||
          (it.text ?? '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          (b.dateCompleted ?? b.dateAdded) - (a.dateCompleted ?? a.dateAdded)
      );

    const filtered = dateFilter
      ? sorted.filter((item) => {
          const d = new Date(item.dateCompleted ?? item.dateAdded);
          const key = getLocalDateKey(d);
          return key === dateFilter;
        })
      : sorted;

    const groups: { dayKey: string; label: string; items: TodoItem[] }[] = [];
    for (const item of filtered) {
      const d = new Date(item.dateCompleted ?? item.dateAdded);
      const dayKey = getLocalDateKey(d);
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
  }, [nav.kind, todosHistory, dateFilter, searchQuery, lang]);

  if (!open) return null;

  const currentHeading = (() => {
    if (nav.kind === 'completed') return t.todoCompleted;
    if (nav.kind === 'list' && activeList) return activeList.name;
    if (nav.kind === 'smart') {
      switch (nav.smartView) {
        case 'today':
          return t.todoSmartToday;
        case 'scheduled':
          return t.todoSmartScheduled;
        case 'flagged':
          return t.todoSmartFlagged;
        case 'all':
        default:
          return t.todoSmartAll;
      }
    }
    return t.todoTitle;
  })();

  const currentAccent = (() => {
    if (nav.kind === 'completed') return isDark ? '#98989d' : '#636366';
    if (nav.kind === 'list' && activeList) return activeList.color;
    if (nav.kind === 'smart') {
      return isDark
        ? SMART_VIEW_META[nav.smartView].darkColor
        : SMART_VIEW_META[nav.smartView].color;
    }
    return '#007aff';
  })();

  const resolveItemCircleColor = (item: TodoItem): string => {
    if (nav.kind === 'list' && activeList) return activeList.color;
    const lid = resolveItemListId(item, todoLists);
    return todoLists.find((l) => l.id === lid)?.color ?? currentAccent;
  };

  const handleToggleCompleteItem = (id: string) => {
    const existingTimer = pendingTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      pendingTimersRef.current.delete(id);
      setCompletingIds((prev) => prev.filter((x) => x !== id));
      return;
    }

    setCompletingIds((prev) => [...prev, id]);
    const timerId = window.setTimeout(() => {
      pendingTimersRef.current.delete(id);
      completeTodo(id);
      setCompletingIds((prev) => prev.filter((x) => x !== id));
      if (expandedId === id) setExpandedId(null);
      if (subtaskParentId === id) {
        setSubtaskParentId(null);
        setSubtaskTitle('');
      }
    }, COMPLETE_DELAY_MS);
    pendingTimersRef.current.set(id, timerId);
  };

  const handleCreateInline = (keepOpen: boolean) => {
    const trimmed = inlineTitle.trim();
    if (!trimmed) {
      if (!keepOpen) {
        setCreatingInline(false);
        setInlineNotes('');
      }
      return;
    }
    const listId =
      nav.kind === 'list' && activeList ? activeList.id : todoLists[0]?.id;
    const dueDate =
      nav.kind === 'smart' &&
      (nav.smartView === 'today' || nav.smartView === 'scheduled')
        ? todayKey
        : undefined;
    const flagged = nav.kind === 'smart' && nav.smartView === 'flagged';

    addTodo(trimmed, inlineNotes, {
      listId,
      dueDate,
      flagged,
    });
    setInlineTitle('');
    setInlineNotes('');
    if (!keepOpen) {
      setCreatingInline(false);
    } else {
      window.setTimeout(() => inlineInputRef.current?.focus(), 10);
    }
  };

  const handleCreateSubtask = (parentId: string, keepOpen: boolean) => {
    const trimmed = subtaskTitle.trim();
    if (!trimmed) {
      if (!keepOpen) {
        setSubtaskParentId(null);
      }
      return;
    }
    const flagged = nav.kind === 'smart' && nav.smartView === 'flagged';
    addTodo(trimmed, '', {
      parentId,
      flagged,
    });
    setSubtaskTitle('');
    if (!keepOpen) {
      setSubtaskParentId(null);
    } else {
      window.setTimeout(() => subtaskInputRef.current?.focus(), 10);
    }
  };

  const handleStartAddSubtask = (parentId: string) => {
    setCollapsedParentIds((prev) => prev.filter((id) => id !== parentId));
    setCreatingInline(false);
    setSubtaskParentId(parentId);
    setSubtaskTitle('');
  };

  const handleSaveListDialog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!listDialog) return;
    const trimmed = listDialog.name.trim();
    if (!trimmed) return;
    if (listDialog.mode === 'create') {
      const newId = addTodoList(trimmed, listDialog.color, listDialog.icon);
      if (newId) setNav({ kind: 'list', listId: newId });
    } else if (listDialog.id) {
      editTodoList(listDialog.id, {
        name: trimmed,
        color: listDialog.color,
        icon: listDialog.icon,
      });
    }
    setListDialog(null);
  };

  const smartCards: { key: TodoSmartView; label: string; count: number }[] = [
    { key: 'today', label: t.todoSmartToday, count: counts.smart.today },
    { key: 'scheduled', label: t.todoSmartScheduled, count: counts.smart.scheduled },
    { key: 'all', label: t.todoSmartAll, count: counts.smart.all },
    { key: 'flagged', label: t.todoSmartFlagged, count: counts.smart.flagged },
  ];

  const completedCardSelected = nav.kind === 'completed';
  const completedCardColor = isDark ? '#636366' : '#8e8e93';

  const widgetFilter = resolveTodoFilter(widgetData, todoLists);
  const draggableEnabled =
    nav.kind !== 'completed' &&
    !(nav.kind === 'smart' && nav.smartView === 'scheduled') &&
    !(nav.kind === 'smart' && nav.smartView === 'today') &&
    !searchQuery.trim();

  const visibleActiveIds = new Set(displayedTodos.map((it) => it.id));

  const shellClass = isDark
    ? 'bg-[#1c1c1e] text-white'
    : 'bg-white text-[#1c1c1e]';
  const sidebarClass = isDark
    ? 'bg-[#262629] border-white/[0.08]'
    : 'bg-[#f2f2f7] border-black/[0.07]';
  const subTextClass = isDark ? 'text-white/50' : 'text-[#8e8e93]';
  const cardIdleClass = isDark
    ? 'bg-[#323236] text-white hover:bg-[#3a3a3f]'
    : 'bg-white text-[#1c1c1e] shadow-[0_1px_4px_rgba(0,0,0,0.05)] hover:bg-[#fafafa]';

  const renderInlineSubtaskCreator = (parentId: string) => (
    <div
      key={`subtask-creator-${parentId}`}
      className={`ml-8 flex items-center gap-3 border-b py-2 ${
        isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
      }`}
    >
      <span
        className={`h-[17px] w-[17px] shrink-0 rounded-full border-[1.6px] ${
          isDark ? 'border-white/30' : 'border-[#c7c7cc]'
        }`}
      />
      <input
        ref={subtaskInputRef}
        type="text"
        value={subtaskTitle}
        onChange={(e) => setSubtaskTitle(e.target.value)}
        onBlur={() => {
          if (subtaskTitle.trim()) {
            handleCreateSubtask(parentId, false);
          } else {
            setSubtaskParentId(null);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleCreateSubtask(parentId, true);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setSubtaskParentId(null);
            setSubtaskTitle('');
          }
        }}
        placeholder={t.todoAddSubtask}
        className={`min-w-0 flex-1 bg-transparent text-[13.5px] font-medium outline-none ${
          isDark
            ? 'text-white placeholder:text-white/35'
            : 'text-[#1c1c1e] placeholder:text-[#aeaeb2]'
        }`}
      />
    </div>
  );

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`relative flex overflow-hidden shadow-[0_24px_68px_rgba(0,0,0,0.34)] will-change-transform ${shellClass} ${
          fullscreen
            ? 'h-screen w-screen rounded-none'
            : 'w-[min(118vmin,94vw)] h-[min(80vmin,86vh)] min-w-[min(680px,94vw)] min-h-[min(480px,86vh)] max-w-[94vw] max-h-[86vh] rounded-[20px]'
        }`}
      >
        <aside
          className={`flex shrink-0 flex-col border-r ${sidebarClass} ${
            fullscreen ? 'w-[280px]' : 'w-[248px]'
          }`}
        >
          <div className="flex items-center justify-between px-4 pt-4 pb-3 shrink-0">
            <MacTrafficLights
              variant={isDark ? 'dark' : 'light'}
              onClose={handleRequestClose}
              onMinimize={handleRequestClose}
              onToggleFullscreen={() => setFullscreen((v) => !v)}
              fullscreen={fullscreen}
            />
          </div>

          <div className="px-3.5 pb-3 shrink-0">
            <div
              className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] ${
                isDark
                  ? 'bg-white/[0.08] text-white'
                  : 'bg-black/[0.06] text-[#1c1c1e]'
              }`}
            >
              <Search className={`h-3.5 w-3.5 shrink-0 ${subTextClass}`} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.todoSearchPlaceholder}
                className={`min-w-0 flex-1 bg-transparent outline-none ${
                  isDark
                    ? 'placeholder:text-white/40'
                    : 'placeholder:text-[#8e8e93]'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={`${subTextClass} hover:opacity-80 cursor-pointer`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3.5 pb-3 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {smartCards.map((card) => {
                const selected =
                  nav.kind === 'smart' && nav.smartView === card.key;
                const color = isDark
                  ? SMART_VIEW_META[card.key].darkColor
                  : SMART_VIEW_META[card.key].color;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => {
                      setNav({ kind: 'smart', smartView: card.key });
                      setExpandedId(null);
                      setSubtaskParentId(null);
                      setConfirmClearListCompleted(false);
                    }}
                    className={`flex flex-col justify-between rounded-xl p-2.5 text-left transition cursor-pointer ${
                      selected ? 'text-white shadow-sm' : cardIdleClass
                    }`}
                    style={selected ? { backgroundColor: color } : undefined}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div
                        className="flex h-7 w-7 items-center justify-center rounded-full"
                        style={
                          selected
                            ? { backgroundColor: 'rgba(255,255,255,0.25)', color: '#fff' }
                            : { backgroundColor: color, color: '#fff' }
                        }
                      >
                        <TodoSmartGlyph smartView={card.key} className="h-3.5 w-3.5" />
                      </div>
                      <span
                        className={`text-[18px] font-bold leading-none tabular-nums ${
                          selected
                            ? 'text-white'
                            : isDark
                            ? 'text-white/90'
                            : 'text-[#1c1c1e]'
                        }`}
                      >
                        {card.count}
                      </span>
                    </div>
                    <div
                      className={`mt-2 truncate text-[12px] font-semibold ${
                        selected ? 'text-white/95' : subTextClass
                      }`}
                    >
                      {card.label}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setNav({ kind: 'completed' });
                  setExpandedId(null);
                  setSubtaskParentId(null);
                }}
                className={`flex flex-col justify-between rounded-xl p-2.5 text-left transition cursor-pointer ${
                  completedCardSelected ? 'text-white shadow-sm' : cardIdleClass
                }`}
                style={
                  completedCardSelected
                    ? { backgroundColor: completedCardColor }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-1">
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={
                      completedCardSelected
                        ? { backgroundColor: 'rgba(255,255,255,0.25)', color: '#fff' }
                        : { backgroundColor: '#8e8e93', color: '#fff' }
                    }
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                  </div>
                  <span
                    className={`text-[18px] font-bold leading-none tabular-nums ${
                      completedCardSelected
                        ? 'text-white'
                        : isDark
                        ? 'text-white/90'
                        : 'text-[#1c1c1e]'
                    }`}
                  >
                    {todosHistory.length}
                  </span>
                </div>
                <div
                  className={`mt-2 truncate text-[12px] font-semibold ${
                    completedCardSelected ? 'text-white/95' : subTextClass
                  }`}
                >
                  {t.todoCompleted}
                </div>
              </button>
            </div>

            <div>
              <div
                className={`px-1.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide ${subTextClass}`}
              >
                {t.todoMyLists}
              </div>
              <div className="space-y-0.5">
                {todoLists.map((list) => {
                  const selected =
                    nav.kind === 'list' && activeList?.id === list.id;
                  const count = counts.byList[list.id] ?? 0;
                  return (
                    <div
                      key={list.id}
                      onClick={() => {
                        setNav({ kind: 'list', listId: list.id });
                        setExpandedId(null);
                        setSubtaskParentId(null);
                        setConfirmClearListCompleted(false);
                      }}
                      className={`group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition cursor-pointer ${
                        selected
                          ? isDark
                            ? 'bg-white/[0.14] text-white font-semibold'
                            : 'bg-[#007aff]/12 text-[#007aff] font-semibold'
                          : isDark
                          ? 'text-white/88 hover:bg-white/[0.06]'
                          : 'text-[#1c1c1e] hover:bg-black/[0.04]'
                      }`}
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: list.color }}
                      >
                        <TodoListGlyph icon={list.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{list.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setListDialog({
                              mode: 'edit',
                              id: list.id,
                              name: list.name,
                              color: list.color,
                              icon: list.icon,
                            });
                          }}
                          title={t.todoEditList}
                          className={`hidden group-hover:flex h-5 w-5 items-center justify-center rounded ${subTextClass} hover:opacity-100 cursor-pointer`}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        {todoLists.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeTodoList(list.id);
                              if (nav.kind === 'list' && nav.listId === list.id) {
                                setNav({ kind: 'smart', smartView: 'all' });
                              }
                            }}
                            title={t.delete}
                            className={`hidden group-hover:flex h-5 w-5 items-center justify-center rounded ${subTextClass} hover:text-[#ff3b30] cursor-pointer`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                        <span
                          className={`text-[12px] tabular-nums group-hover:hidden ${subTextClass}`}
                        >
                          {count}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className={`border-t px-3.5 py-2.5 shrink-0 ${
              isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
            }`}
          >
            <button
              type="button"
              onClick={() =>
                setListDialog({
                  mode: 'create',
                  name: '',
                  color: '#007aff',
                  icon: 'list',
                })
              }
              className={`flex items-center gap-2 text-[13px] font-medium transition cursor-pointer ${
                isDark
                  ? 'text-white/80 hover:text-white'
                  : 'text-[#555558] hover:text-[#1c1c1e]'
              }`}
            >
              <Plus className="h-4 w-4" />
              <span>{t.todoNewList}</span>
            </button>
          </div>
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between gap-3 px-6 pt-5 pb-2.5 shrink-0">
            <div className="flex items-baseline gap-3 min-w-0">
              <h2
                className="truncate text-[26px] font-bold tracking-tight leading-tight"
                style={{ color: currentAccent }}
              >
                {currentHeading}
              </h2>
              <span className={`text-[18px] font-semibold tabular-nums ${subTextClass}`}>
                {nav.kind === 'completed'
                  ? todosHistory.length
                  : displayedTodos.length}
              </span>
            </div>

            <div className="relative flex items-center gap-2 shrink-0">
              {nav.kind !== 'completed' && (
                <button
                  type="button"
                  onClick={() => {
                    setSubtaskParentId(null);
                    setCreatingInline(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-white transition cursor-pointer"
                  style={{ backgroundColor: currentAccent }}
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                  <span>{t.todoNewReminder}</span>
                </button>
              )}

              {widgetData && onUpdateWidget && (
                <button
                  type="button"
                  onClick={() => setWidgetConfigOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition cursor-pointer ${
                    widgetConfigOpen
                      ? 'border-[#007aff] bg-[#007aff]/10 text-[#007aff]'
                      : isDark
                      ? 'border-white/12 bg-white/[0.06] text-white/85 hover:bg-white/[0.12]'
                      : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e] hover:bg-[#e5e5ea]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{t.todoWidgetAppearance}</span>
                </button>
              )}

              {widgetConfigOpen && widgetData && onUpdateWidget && (
                <div
                  className={`absolute right-0 top-11 z-30 w-64 rounded-2xl border p-3.5 shadow-2xl space-y-3 ${
                    isDark
                      ? 'border-white/12 bg-[#2c2c2e] text-white'
                      : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                  }`}
                >
                  <div>
                    <div className={`mb-1.5 text-[11px] font-semibold ${subTextClass}`}>
                      {t.todoWidgetAppearance}
                    </div>
                    <div
                      className={`grid grid-cols-4 gap-1 rounded-lg p-1 ${
                        isDark ? 'bg-white/[0.06]' : 'bg-[#f2f2f7]'
                      }`}
                    >
                      {(
                        [
                          { id: 'auto', label: t.widgetAppearanceAuto },
                          { id: 'light', label: t.todoAppearanceLight },
                          { id: 'dark', label: t.todoAppearanceDark },
                          { id: 'glass', label: t.todoAppearanceGlass },
                        ] as { id: TodoAppearance; label: string }[]
                      ).map((opt) => {
                        const active = widgetAppearance === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onUpdateWidget({
                                appearance: opt.id,
                                name: opt.id === 'glass' ? 'glass' : undefined,
                              })
                            }
                            className={`rounded-md py-1 text-[11.5px] font-medium transition cursor-pointer ${
                              active
                                ? isDark
                                  ? 'bg-[#636366] text-white shadow-xs'
                                  : 'bg-white text-[#1c1c1e] shadow-xs'
                                : subTextClass
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className={`mb-1.5 text-[11px] font-semibold ${subTextClass}`}>
                      {t.todoWidgetSource}
                    </div>
                    <select
                      value={
                        widgetFilter.mode === 'list'
                          ? `list:${widgetFilter.list.id}`
                          : `smart:${widgetFilter.smartView}`
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.startsWith('list:')) {
                          onUpdateWidget({
                            filterMode: 'list',
                            listId: val.slice(5),
                          });
                        } else {
                          onUpdateWidget({
                            filterMode: 'smart',
                            smartView: val.slice(6) as TodoSmartView,
                            listId: undefined,
                          });
                        }
                      }}
                      className={`w-full rounded-lg border px-2.5 py-1.5 text-[12px] outline-none cursor-pointer ${
                        isDark
                          ? 'border-white/12 bg-white/[0.08] text-white'
                          : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e]'
                      }`}
                    >
                      <optgroup label={t.todoTitle}>
                        <option value="smart:today">{t.todoSmartToday}</option>
                        <option value="smart:scheduled">{t.todoSmartScheduled}</option>
                        <option value="smart:all">{t.todoSmartAll}</option>
                        <option value="smart:flagged">{t.todoSmartFlagged}</option>
                      </optgroup>
                      <optgroup label={t.todoMyLists}>
                        {todoLists.map((l) => (
                          <option key={l.id} value={`list:${l.id}`}>
                            {l.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </header>

          {nav.kind === 'list' && activeList && (
            <div
              className={`mx-6 mb-1 flex items-center justify-between border-b pb-2 text-[12.5px] shrink-0 ${
                isDark ? 'border-white/[0.08]' : 'border-black/[0.08]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={`tabular-nums ${subTextClass}`}>
                  {listCompletedItems.length} {t.todoCompletedCountSuffix}
                </span>
                {listCompletedItems.length > 0 && (
                  <>
                    <span className={subTextClass}>•</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirmClearListCompleted) {
                          setConfirmClearListCompleted(true);
                          return;
                        }
                        clearTodoHistory(activeList.id);
                        setConfirmClearListCompleted(false);
                      }}
                      onMouseLeave={() => setConfirmClearListCompleted(false)}
                      className={`font-medium transition cursor-pointer ${
                        confirmClearListCompleted
                          ? 'text-[#ff3b30]'
                          : 'text-[#007aff] hover:opacity-80'
                      }`}
                    >
                      {confirmClearListCompleted
                        ? `${t.delete}?`
                        : t.todoClearListCompleted}
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowListCompleted((v) => !v)}
                className="font-medium text-[#007aff] hover:opacity-80 transition cursor-pointer"
              >
                {showListCompleted ? t.todoHideCompleted : t.todoShowCompleted}
              </button>
            </div>
          )}

          {nav.kind === 'completed' ? (
            <div className="flex flex-1 min-h-0 flex-col px-6 pb-5">
              <div className="mb-3 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className={`rounded-lg border px-2.5 py-1 text-[12px] outline-none ${
                      isDark
                        ? 'border-white/12 bg-white/[0.06] text-white'
                        : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e]'
                    }`}
                  />
                  {dateFilter && (
                    <button
                      type="button"
                      onClick={() => setDateFilter('')}
                      className={`text-[12px] ${subTextClass} hover:opacity-80 cursor-pointer`}
                    >
                      {t.clearFilter}
                    </button>
                  )}
                </div>

                {todosHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmClearCompleted) {
                        setConfirmClearCompleted(true);
                        return;
                      }
                      clearTodoHistory();
                      setConfirmClearCompleted(false);
                    }}
                    onMouseLeave={() => setConfirmClearCompleted(false)}
                    className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition cursor-pointer ${
                      confirmClearCompleted
                        ? 'bg-[#ff3b30] text-white'
                        : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                    }`}
                  >
                    {confirmClearCompleted
                      ? `${t.delete}?`
                      : t.todoClearCompleted}
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-5">
                {completedGroups.length === 0 ? (
                  <div
                    className={`flex h-full items-center justify-center text-[13.5px] ${subTextClass}`}
                  >
                    {t.todoNoCompleted}
                  </div>
                ) : (
                  completedGroups.map((group) => (
                    <div key={group.dayKey} className="space-y-1">
                      <div className={`text-[12px] font-semibold pb-1 ${subTextClass}`}>
                        {group.label}
                      </div>
                      {group.items.map((item) => {
                        const itemColor = resolveItemCircleColor(item);
                        return (
                          <div
                            key={item.id}
                            className={`group flex items-center gap-3 border-b py-2.5 ${
                              isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => uncompleteTodo(item.id)}
                              title={t.todoRestore}
                              className="flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.6px] p-[2.5px] cursor-pointer"
                              style={{ borderColor: itemColor }}
                            >
                              <span
                                className="h-full w-full rounded-full"
                                style={{ backgroundColor: itemColor }}
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className={`truncate text-[13.5px] ${subTextClass}`}>
                                {item.title}
                              </div>
                              {item.text?.trim() && (
                                <div
                                  className={`truncate text-[11.5px] opacity-70 ${subTextClass}`}
                                >
                                  {item.text}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => removeTodoHistory(item.id)}
                              className={`opacity-0 group-hover:opacity-100 rounded p-1 ${subTextClass} hover:text-[#ff3b30] cursor-pointer`}
                              aria-label={t.delete}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto px-6 pb-6">
              {(() => {
                const nodes: React.ReactNode[] = [];
                let lastTopTaskId: string | null = null;

                for (let idx = 0; idx < displayedTodos.length; idx++) {
                  const item = displayedTodos[idx];
                  const isIndentedSubtask = Boolean(
                    isHierarchicalView &&
                      item.parentId &&
                      visibleActiveIds.has(item.parentId)
                  );

                  if (
                    isIndentedSubtask &&
                    item.parentId &&
                    collapsedParentIds.includes(item.parentId)
                  ) {
                    continue;
                  }

                  const prevTopId = !isIndentedSubtask ? lastTopTaskId : null;
                  if (!isIndentedSubtask && !item.parentId) {
                    lastTopTaskId = item.id;
                  }

                  const subtaskCount = isHierarchicalView
                    ? subtaskCountByParent.get(item.id) ?? 0
                    : 0;
                  const canIndent = Boolean(
                    isHierarchicalView &&
                      !item.parentId &&
                      subtaskCount === 0 &&
                      prevTopId
                  );

                  const parentCompletingCascade = Boolean(
                    item.parentId &&
                      completingIds.includes(item.parentId) &&
                      !todos.find((p) => p.id === item.parentId)?.repeat
                  );
                  const isItemCompleting =
                    completingIds.includes(item.id) || parentCompletingCascade;

                  const nextItem = displayedTodos[idx + 1];
                  const isLastRowOfParentGroup =
                    subtaskParentId !== null &&
                    (item.id === subtaskParentId ||
                      item.parentId === subtaskParentId) &&
                    (!nextItem || nextItem.parentId !== subtaskParentId);

                  nodes.push(
                    <TodoRow
                      key={item.id}
                      item={item}
                      circleColor={resolveItemCircleColor(item)}
                      accentColor={currentAccent}
                      isDark={isDark}
                      lists={todoLists}
                      showListBadge={nav.kind !== 'list'}
                      isSubtask={isIndentedSubtask}
                      subtaskCount={subtaskCount}
                      subtasksCollapsed={collapsedParentIds.includes(item.id)}
                      canIndent={canIndent}
                      expanded={expandedId === item.id}
                      isDragging={draggingId === item.id}
                      completing={isItemCompleting}
                      draggableEnabled={draggableEnabled}
                      onToggleExpand={() =>
                        setExpandedId((prev) => (prev === item.id ? null : item.id))
                      }
                      onToggleCollapseSubtasks={() =>
                        setCollapsedParentIds((prev) =>
                          prev.includes(item.id)
                            ? prev.filter((x) => x !== item.id)
                            : [...prev, item.id]
                        )
                      }
                      onStartAddSubtask={() => handleStartAddSubtask(item.id)}
                      onIndent={(draftTitle) => {
                        if (!prevTopId) return;
                        const trimmed = draftTitle.trim();
                        updateTodo(item.id, {
                          ...(trimmed ? { title: trimmed } : {}),
                          parentId: prevTopId,
                        });
                        setCollapsedParentIds((prev) =>
                          prev.filter((x) => x !== prevTopId)
                        );
                      }}
                      onOutdent={(draftTitle) => {
                        const trimmed = draftTitle.trim();
                        updateTodo(item.id, {
                          ...(trimmed ? { title: trimmed } : {}),
                          parentId: undefined,
                        });
                      }}
                      onComplete={() => handleToggleCompleteItem(item.id)}
                      onUpdate={(patch) => updateTodo(item.id, patch)}
                      onDelete={() => {
                        const existingTimer = pendingTimersRef.current.get(item.id);
                        if (existingTimer !== undefined) {
                          window.clearTimeout(existingTimer);
                          pendingTimersRef.current.delete(item.id);
                          setCompletingIds((prev) => prev.filter((x) => x !== item.id));
                        }
                        removeTodo(item.id);
                        if (expandedId === item.id) setExpandedId(null);
                        if (subtaskParentId === item.id) {
                          setSubtaskParentId(null);
                          setSubtaskTitle('');
                        }
                      }}
                      onDragStart={() => setDraggingId(item.id)}
                      onDragOverItem={() => {
                        if (!draggingId || draggingId === item.id) return;
                        const dragged = todos.find((x) => x.id === draggingId);
                        if (!dragged) return;
                        if ((dragged.parentId ?? null) !== (item.parentId ?? null)) {
                          return;
                        }
                        reorderTodos(draggingId, item.id);
                      }}
                      onDragEnd={() => setDraggingId(null)}
                    />
                  );

                  if (isLastRowOfParentGroup && subtaskParentId) {
                    nodes.push(renderInlineSubtaskCreator(subtaskParentId));
                  }
                }

                return nodes;
              })()}

              {creatingInline ? (
                <div
                  className={`flex items-start gap-3 border-b py-2.5 ${
                    isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
                  }`}
                >
                  <span
                    className={`mt-0.5 h-[19px] w-[19px] shrink-0 rounded-full border-[1.6px] ${
                      isDark ? 'border-white/30' : 'border-[#c7c7cc]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      ref={inlineInputRef}
                      type="text"
                      value={inlineTitle}
                      onChange={(e) => setInlineTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCreateInline(true);
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setCreatingInline(false);
                          setInlineTitle('');
                          setInlineNotes('');
                        }
                      }}
                      placeholder={t.todoNewReminder}
                      className={`w-full bg-transparent text-[14px] font-medium outline-none ${
                        isDark
                          ? 'text-white placeholder:text-white/35'
                          : 'text-[#1c1c1e] placeholder:text-[#aeaeb2]'
                      }`}
                    />
                    <input
                      type="text"
                      value={inlineNotes}
                      onChange={(e) => setInlineNotes(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCreateInline(true);
                        }
                      }}
                      placeholder={t.todoNotesPlaceholder}
                      className={`mt-0.5 w-full bg-transparent text-[12px] outline-none ${
                        isDark
                          ? 'text-white/60 placeholder:text-white/25'
                          : 'text-[#8e8e93] placeholder:text-[#c7c7cc]'
                      }`}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCreateInline(false)}
                      className="rounded-lg px-2.5 py-1 text-[12px] font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: currentAccent }}
                    >
                      {t.save}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingInline(false);
                        setInlineTitle('');
                        setInlineNotes('');
                      }}
                      className={`rounded-lg px-2 py-1 text-[12px] ${subTextClass} cursor-pointer`}
                    >
                      {t.cancel}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSubtaskParentId(null);
                    setCreatingInline(true);
                  }}
                  className={`mt-2 flex w-full items-center gap-3 py-2 text-left text-[13.5px] transition cursor-pointer ${subTextClass} hover:opacity-80`}
                >
                  <Plus className="h-4 w-4" />
                  <span>{t.todoNewReminder}</span>
                </button>
              )}

              {nav.kind === 'list' &&
                showListCompleted &&
                listCompletedItems.length > 0 && (
                  <div className="mt-4">
                    {listCompletedItems.map((item) => (
                      <div
                        key={item.id}
                        className={`group flex items-center gap-3 border-b py-2.5 ${
                          isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => uncompleteTodo(item.id)}
                          title={t.todoRestore}
                          className="flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.6px] p-[2.5px] cursor-pointer"
                          style={{ borderColor: currentAccent }}
                        >
                          <span
                            className="h-full w-full rounded-full"
                            style={{ backgroundColor: currentAccent }}
                          />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className={`truncate text-[13.5px] ${subTextClass}`}>
                            {item.title}
                          </div>
                          {item.text?.trim() && (
                            <div
                              className={`truncate text-[11.5px] opacity-70 ${subTextClass}`}
                            >
                              {item.text}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeTodoHistory(item.id)}
                          className={`opacity-0 group-hover:opacity-100 rounded p-1 ${subTextClass} hover:text-[#ff3b30] cursor-pointer`}
                          aria-label={t.delete}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

              {displayedTodos.length === 0 &&
                !creatingInline &&
                !(
                  nav.kind === 'list' &&
                  showListCompleted &&
                  listCompletedItems.length > 0
                ) && (
                  <div className={`py-16 text-center text-[13.5px] ${subTextClass}`}>
                    {t.todoEmpty}
                  </div>
                )}
            </div>
          )}
        </main>

        {listDialog && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setListDialog(null);
            }}
          >
            <form
              onSubmit={handleSaveListDialog}
              className={`animate-fade w-full max-w-[360px] rounded-2xl border p-5 shadow-2xl space-y-4 ${
                isDark
                  ? 'border-white/12 bg-[#2c2c2e] text-white'
                  : 'border-black/[0.08] bg-white text-[#1c1c1e]'
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-semibold">
                  {listDialog.mode === 'create' ? t.todoNewList : t.todoEditList}
                </h3>
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-full text-white shadow-sm"
                  style={{ backgroundColor: listDialog.color }}
                >
                  <TodoListGlyph icon={listDialog.icon} className="h-5 w-5" />
                </div>
              </div>

              <input
                ref={listNameRef}
                type="text"
                required
                value={listDialog.name}
                onChange={(e) =>
                  setListDialog({ ...listDialog, name: e.target.value })
                }
                placeholder={t.todoListNamePlaceholder}
                className={`w-full rounded-xl border px-3.5 py-2 text-[13.5px] outline-none ${
                  isDark
                    ? 'border-white/12 bg-white/[0.08] text-white placeholder:text-white/35'
                    : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e] placeholder:text-[#8e8e93]'
                }`}
              />

              <div>
                <div className={`mb-2 text-[11.5px] font-medium ${subTextClass}`}>
                  {t.todoListColor}
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {APPLE_REMINDERS_COLORS.map((c) => {
                    const active = listDialog.color === c.hex;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setListDialog({ ...listDialog, color: c.hex })}
                        className={`h-7 w-7 rounded-full transition cursor-pointer ${
                          active ? 'ring-2 ring-offset-2 ring-[#007aff] scale-105' : ''
                        }`}
                        style={{ backgroundColor: c.hex }}
                        aria-label={c.id}
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <div className={`mb-2 text-[11.5px] font-medium ${subTextClass}`}>
                  {t.todoListIcon}
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {TODO_LIST_ICONS.map((ic) => {
                    const active = listDialog.icon === ic;
                    return (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setListDialog({ ...listDialog, icon: ic })}
                        className={`flex h-8 w-8 items-center justify-center rounded-full transition cursor-pointer ${
                          active
                            ? 'text-white'
                            : isDark
                            ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                            : 'bg-[#f2f2f7] text-[#555558] hover:bg-[#e5e5ea]'
                        }`}
                        style={active ? { backgroundColor: listDialog.color } : undefined}
                      >
                        <TodoListGlyph icon={ic} className="h-4 w-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setListDialog(null)}
                  className={`rounded-xl px-4 py-1.5 text-[12.5px] font-medium cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.1] text-white/80 hover:bg-white/[0.16]'
                      : 'bg-[#f2f2f7] text-[#1c1c1e] hover:bg-[#e5e5ea]'
                  }`}
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#007aff] px-5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#0066d6] cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
