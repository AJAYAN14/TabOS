import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Flag,
  GripVertical,
  Info,
  ListPlus,
  Outdent,
  PanelLeft,
  Pencil,
  Plus,
  Repeat,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoRepeat,
  TodoSmartView,
  TodoWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { getIntlLocale, useT } from '../../i18n';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls } from '../ui/Modal';
import { MacDatePicker, MacSelect, MacTimePicker } from '../ui/MacPickers';
import { ContextMenu, type ContextMenuEntry } from '../ui/ContextMenu';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useSquircle } from '../../hooks/useSquircle';
import { GlassSurface } from '../ui/GlassSurface';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../hooks/motion/useGenieWindowManager';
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
  resolveTodoFilter,
  SMART_VIEW_META,
  TODO_LIST_ICONS,
} from '../../engine/todo';
import {
  TODO_COMMAND_EVENT,
  consumePendingTodoUiCommand,
  type TodoUiCommand,
} from '../../engine/todoCommands';
import { dispatchOpenAiAssistant } from '../../engine/calendarCommands';

interface TodoModalProps {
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
  pendingTargetNonce?: number;
  onConsumePendingTarget?: () => void;
  widgetData?: TodoWidgetData | null;
  onUpdateWidget?: (patch: Partial<TodoWidgetData>) => void;
  onClose: () => void;
}

type ActiveNav =
  | { kind: 'smart'; smartView: TodoSmartView }
  | { kind: 'list'; listId: string }
  | { kind: 'completed' };

type TodoSortMode = 'manual' | 'dueDate' | 'createdAt' | 'priority' | 'title';

type ContextMenuState =
  | {
      kind: 'item';
      x: number;
      y: number;
      itemId: string;
      canIndent: boolean;
      prevTopId: string | null;
    }
  | {
      kind: 'list';
      x: number;
      y: number;
      listId: string;
    }
  | {
      kind: 'smart';
      x: number;
      y: number;
      smartView: TodoSmartView;
    }
  | {
      kind: 'blank';
      x: number;
      y: number;
    };

interface CopiedTodoPayload {
  title: string;
  text?: string;
  icon?: TodoListIcon;
  color?: string;
  dueDate?: string;
  dueTime?: string;
  repeat?: TodoRepeat;
  priority?: TodoPriority;
  flagged?: boolean;
  listId?: string;
}

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

const SORT_OPTIONS: TodoSortMode[] = [
  'manual',
  'dueDate',
  'createdAt',
  'priority',
  'title',
];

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
  highlighted?: boolean;
  isDragging: boolean;
  completing: boolean;
  draggableEnabled: boolean;
  onToggleExpand: (anchorRect: DOMRect) => void;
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
  onContextMenuItem: (e: React.MouseEvent) => void;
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
  highlighted = false,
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
  onContextMenuItem,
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

  const rowBorder = isDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const titleText = isDark ? 'text-white/92' : 'text-[#1c1c1e]';
  const subText = isDark ? 'text-white/48' : 'text-[#8e8e93]';

  const hasMetaRow = Boolean(
    dueBadge ||
      repeatLabel ||
      (showListBadge && itemList && !isSubtask) ||
      subtaskCount > 0
  );

  return (
    <div
      data-todo-id={item.id}
      draggable={draggableEnabled}
      onDragStart={onDragStart}
      onDragOver={(e) => {
        if (!draggableEnabled) return;
        e.preventDefault();
        onDragOverItem();
      }}
      onDragEnd={onDragEnd}
      onContextMenu={onContextMenuItem}
      className={`group border-b py-2.5 transition-all ${
        isSubtask ? 'ml-8' : ''
      } ${rowBorder} ${isDragging ? 'opacity-45' : ''} ${
        highlighted
          ? isDark
            ? 'rounded-lg bg-[#0a84ff]/16 ring-1 ring-[#0a84ff]/50 px-2 -mx-2'
            : 'rounded-lg bg-[#007aff]/10 ring-1 ring-[#007aff]/40 px-2 -mx-2'
          : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onComplete}
          aria-label={completing ? t.todoRestore : t.todoMarkDone}
          className={`mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.6px] p-[2.5px] transition cursor-pointer ${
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
            {item.icon && (
              <span
                className="flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full text-white"
                style={{ backgroundColor: item.color || accentColor }}
              >
                <TodoListGlyph icon={item.icon} className="h-[11px] w-[11px]" />
              </span>
            )}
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
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
            onClick={(e) => onToggleExpand(e.currentTarget.getBoundingClientRect())}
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
    </div>
  );
};

interface TodoInspectorPopoverProps {
  item: TodoItem;
  anchorRect: DOMRect;
  isDark: boolean;
  lists: TodoList[];
  canIndent: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<Omit<TodoItem, 'id' | 'dateAdded'>>) => void;
  onStartAddSubtask: () => void;
  onIndent: (draftTitle: string) => void;
  onOutdent: (draftTitle: string) => void;
  onDelete: () => void;
}

const TodoInspectorPopover: React.FC<TodoInspectorPopoverProps> = ({
  item,
  anchorRect,
  isDark,
  lists,
  canIndent,
  onClose,
  onUpdate,
  onStartAddSubtask,
  onIndent,
  onOutdent,
  onDelete,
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

  const currentListId = resolveItemListId(item, lists);
  const popoverWidth = 286;
  const popoverMaxHeight = 420;
  const gap = 10;

  let left = anchorRect.right + gap;
  let arrowSide: 'left' | 'right' = 'left';
  if (typeof window !== 'undefined' && left + popoverWidth > window.innerWidth - 12) {
    left = Math.max(12, anchorRect.left - popoverWidth - gap);
    arrowSide = 'right';
  }
  const idealTop = anchorRect.top + anchorRect.height / 2 - 120;
  const maxTop =
    typeof window !== 'undefined'
      ? Math.max(12, window.innerHeight - popoverMaxHeight - 12)
      : idealTop;
  const top = Math.min(Math.max(12, idealTop), maxTop);

  const subText = isDark ? 'text-white/50' : 'text-[#8e8e93]';
  const sectionClass = isDark
    ? 'rounded-xl bg-white/[0.06] divide-y divide-white/[0.08]'
    : 'rounded-xl bg-[#f2f2f7] divide-y divide-black/[0.06]';

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(item.title);
      return;
    }
    if (trimmed !== item.title) onUpdate({ title: trimmed });
  };

  const commitNotes = () => {
    const trimmed = notesDraft.trim();
    if (trimmed !== (item.text ?? '')) onUpdate({ text: trimmed });
  };

  const dismissSnapshotRef = useRef({
    item,
    titleDraft,
    notesDraft,
    onUpdate,
    onClose,
  });
  dismissSnapshotRef.current = {
    item,
    titleDraft,
    notesDraft,
    onUpdate,
    onClose,
  };

  useEffect(() => {
    const onDismissTransients = () => {
      const latest = dismissSnapshotRef.current;
      const nextTitle = latest.titleDraft.trim();
      if (nextTitle && nextTitle !== latest.item.title) {
        latest.onUpdate({ title: nextTitle });
      }
      const nextNotes = latest.notesDraft.trim();
      if (nextNotes !== (latest.item.text ?? '')) {
        latest.onUpdate({ text: nextNotes });
      }
      latest.onClose();
    };
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
  }, []);

  const renderToggle = (checked: boolean, onToggle: () => void, label: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors cursor-pointer ${
        checked
          ? 'bg-[#007aff]'
          : isDark
          ? 'bg-white/20'
          : 'bg-black/[0.15]'
      }`}
    >
      <span
        className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow transition-transform ${
          checked ? 'left-[18px]' : 'left-[2px]'
        }`}
      />
    </button>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[10020]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          commitTitle();
          commitNotes();
          onClose();
        }
      }}
    >
      <div
        className={`fixed rounded-2xl border p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.28)] space-y-3 text-[12.5px] ${
          isDark
            ? 'border-white/[0.14] bg-[#2c2c2e] text-white'
            : 'border-black/[0.09] bg-white text-[#1c1c1e]'
        }`}
        style={{
          left,
          top,
          width: popoverWidth,
          maxHeight: popoverMaxHeight,
          overflowY: 'auto',
        }}
      >
        {arrowSide === 'left' && (
          <span
            aria-hidden="true"
            className={`absolute -left-[6px] top-[116px] h-3 w-3 rotate-45 border-l border-b ${
              isDark
                ? 'border-white/[0.14] bg-[#2c2c2e]'
                : 'border-black/[0.09] bg-white'
            }`}
          />
        )}
        {arrowSide === 'right' && (
          <span
            aria-hidden="true"
            className={`absolute -right-[6px] top-[116px] h-3 w-3 rotate-45 border-r border-t ${
              isDark
                ? 'border-white/[0.14] bg-[#2c2c2e]'
                : 'border-black/[0.09] bg-white'
            }`}
          />
        )}

        <div className="space-y-0.5">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            className="w-full bg-transparent text-[14.5px] font-semibold outline-none"
          />
          <input
            type="text"
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={commitNotes}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            placeholder={t.todoNotesPlaceholder}
            className={`w-full bg-transparent text-[12px] outline-none ${subText} ${
              isDark ? 'placeholder:text-white/30' : 'placeholder:text-[#aeaeb2]'
            }`}
          />
        </div>

        <div className="space-y-1.5">
          <div className={`px-1 text-[11px] font-semibold ${subText}`}>
            日期与时间
          </div>
          <div className={sectionClass}>
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium">{t.todoDueDate}</div>
                {item.dueDate && (
                  <div className="mt-0.5">
                    <MacDatePicker
                      value={item.dueDate}
                      onChange={(next) =>
                        onUpdate({
                          dueDate: next || undefined,
                          dueTime: next ? item.dueTime : undefined,
                        })
                      }
                      dark={isDark}
                      size="xs"
                      ariaLabel={t.todoDueDate}
                    />
                  </div>
                )}
              </div>
              {renderToggle(
                Boolean(item.dueDate),
                () =>
                  onUpdate(
                    item.dueDate
                      ? { dueDate: undefined, dueTime: undefined, repeat: 'none' }
                      : { dueDate: getLocalDateKey() }
                  ),
                t.todoDueDate
              )}
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium">{t.todoDueTime}</div>
                {item.dueTime && (
                  <div className="mt-0.5">
                    <MacTimePicker
                      value={item.dueTime}
                      onChange={(next) => onUpdate({ dueTime: next || undefined })}
                      clearable
                      dark={isDark}
                      size="xs"
                    />
                  </div>
                )}
              </div>
              {renderToggle(
                Boolean(item.dueTime),
                () =>
                  onUpdate(
                    item.dueTime
                      ? { dueTime: undefined }
                      : {
                          dueDate: item.dueDate ?? getLocalDateKey(),
                          dueTime: resolveTonightTime(),
                        }
                  ),
                t.todoDueTime
              )}
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="text-[12.5px] font-medium">{t.todoRepeat}</span>
              <MacSelect<TodoRepeat>
                value={item.repeat ?? 'none'}
                onChange={(repeat) => onUpdate({ repeat })}
                options={[
                  { value: 'none', label: t.todoRepeatNone },
                  { value: 'daily', label: t.todoRepeatDaily },
                  { value: 'weekdays', label: t.todoRepeatWeekdays },
                  { value: 'weekly', label: t.todoRepeatWeekly },
                  { value: 'monthly', label: t.todoRepeatMonthly },
                  { value: 'yearly', label: t.todoRepeatYearly },
                ]}
                ariaLabel={t.todoRepeat}
                dark={isDark}
                size="xs"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className={`px-1 text-[11px] font-semibold ${subText}`}>组织</div>
          <div className={sectionClass}>
            {!item.parentId && (
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="text-[12.5px] font-medium">{t.todoListField}</span>
                <MacSelect
                  value={currentListId}
                  onChange={(listId) => onUpdate({ listId })}
                  options={lists.map((l) => ({ value: l.id, label: l.name }))}
                  ariaLabel={t.todoListField}
                  dark={isDark}
                  size="xs"
                  className="max-w-[140px]"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="text-[12.5px] font-medium">{t.todoPriority}</span>
              <MacSelect<TodoPriority>
                value={item.priority ?? 'none'}
                onChange={(priority) => onUpdate({ priority })}
                options={[
                  { value: 'none', label: t.todoPriorityNone },
                  { value: 'low', label: t.todoPriorityLow },
                  { value: 'medium', label: t.todoPriorityMedium },
                  { value: 'high', label: t.todoPriorityHigh },
                ]}
                ariaLabel={t.todoPriority}
                dark={isDark}
                size="xs"
              />
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="text-[12.5px] font-medium">{t.todoFlag}</span>
              {renderToggle(
                Boolean(item.flagged),
                () => onUpdate({ flagged: !item.flagged }),
                t.todoFlag
              )}
            </div>

            <div className="px-3 py-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium">
                  {lang === 'en' ? 'Icon & Color' : '图标与颜色'}
                </span>
                {(item.icon || item.color) && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ icon: undefined, color: undefined })}
                    className={`text-[11px] transition cursor-pointer ${subText} ${
                      isDark ? 'hover:text-white/80' : 'hover:text-[#1c1c1e]'
                    }`}
                  >
                    {lang === 'en' ? 'Clear' : '清除'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-8 gap-1">
                {TODO_LIST_ICONS.map((iconKey) => {
                  const selected = item.icon === iconKey;
                  const activeColor = item.color || '#007aff';
                  return (
                    <button
                      key={iconKey}
                      type="button"
                      onClick={() =>
                        onUpdate({ icon: selected ? undefined : iconKey })
                      }
                      aria-label={iconKey}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
                        selected
                          ? 'text-white shadow-sm'
                          : isDark
                          ? 'bg-white/[0.06] text-white/65 hover:bg-white/[0.12]'
                          : 'bg-black/[0.04] text-[#3a3a3c] hover:bg-black/[0.08]'
                      }`}
                      style={
                        selected
                          ? { backgroundColor: activeColor }
                          : undefined
                      }
                    >
                      <TodoListGlyph icon={iconKey} className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between gap-1">
                {APPLE_REMINDERS_COLORS.map((c) => {
                  const selected = item.color?.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        onUpdate({ color: selected ? undefined : c.hex })
                      }
                      aria-label={c.id}
                      className={`h-5 w-5 rounded-full transition cursor-pointer ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-[#007aff] scale-105'
                          : 'hover:scale-110'
                      } ${isDark ? 'ring-offset-[#2c2c2e]' : 'ring-offset-white'}`}
                      style={{ backgroundColor: c.hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className={`px-1 text-[11px] font-semibold ${subText}`}>AI 助手</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {!item.parentId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  dispatchOpenAiAssistant(
                    `请将待办「${item.title}」（todoId=${item.id}）拆解为 3~5 个具体可执行的小步骤，并逐条使用 add_todo（设置 parentId=${item.id}）生成待确认卡片。`,
                    false
                  );
                }}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  isDark
                    ? 'bg-[#0a84ff]/18 text-[#1ea5fc] hover:bg-[#0a84ff]/28'
                    : 'bg-[#007aff]/10 text-[#007aff] hover:bg-[#007aff]/18'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>{t.todoAiBreakdownSubtasks}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                dispatchOpenAiAssistant(
                  `请先查询本周空闲时段，再把待办「${item.title}」（todoId=${item.id}）用 plan_time_blocks 排入合适的日历时间块，并考虑同步待办截止日期。`,
                  false
                );
              }}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]'
                  : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
              }`}
            >
              <Calendar className="h-3 w-3" />
              <span>{t.todoAiScheduleToCalendar}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                dispatchOpenAiAssistant(
                  `关于待办「${item.title}」（todoId=${item.id}${item.dueDate ? `，截止 ${item.dueDate}` : ''}），帮我`,
                  true
                );
              }}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]'
                  : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>{t.todoAiAdjustWithAi}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          <div className="flex items-center gap-1">
            {!item.parentId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartAddSubtask();
                }}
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
                onClick={() => {
                  onIndent(titleDraft);
                  onClose();
                }}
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
                onClick={() => {
                  onOutdent(titleDraft);
                  onClose();
                }}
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
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete();
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-[#ff3b30] hover:bg-[#ff3b30]/10 transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t.delete}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const TodoModal: React.FC<TodoModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  pendingTargetNonce = 0,
  onConsumePendingTarget,
  widgetData,
  onUpdateWidget,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const isDark = useSystemDark();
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
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [dateFilter, setDateFilter] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [inspectorRect, setInspectorRect] = useState<DOMRect | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [sortByView, setSortByView] = useState<Record<string, TodoSortMode>>({});
  const [groupTodayByTime, setGroupTodayByTime] = useState(true);
  const [clipboardTodo, setClipboardTodo] = useState<CopiedTodoPayload | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [completingIds, setCompletingIds] = useState<string[]>([]);
  const [collapsedParentIds, setCollapsedParentIds] = useState<string[]>([]);

  const [creatingInline, setCreatingInline] = useState(false);
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlineNotes, setInlineNotes] = useState('');
  const [inlineDueDate, setInlineDueDate] = useState<string | undefined>(undefined);
  const [inlineDueTime, setInlineDueTime] = useState<string | undefined>(undefined);

  const [subtaskParentId, setSubtaskParentId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState('');

  const [showListCompleted, setShowListCompleted] = useState(false);
  const [confirmClearListCompleted, setConfirmClearListCompleted] = useState(false);
  const [widgetConfigOpen, setWidgetConfigOpen] = useState(false);
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);
  const [highlightedTodoId, setHighlightedTodoId] = useState<string | null>(null);
  const [aiMenuRect, setAiMenuRect] = useState<{ left: number; top: number } | null>(null);
  const aiBtnRef = useRef<HTMLButtonElement | null>(null);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);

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
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const completedScrollRef = useRef<HTMLDivElement | null>(null);
  const savedMainScrollTopRef = useRef<number | null>(null);
  const savedCompletedScrollTopRef = useRef<number | null>(null);
  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);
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
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateBackdropOpacity: false,
  });

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: 20,
    enabled: open && !fullscreen,
  });
  const listDialogSurfaceRef = useSquircle<HTMLFormElement>(null, {
    radius: 16,
    enabled: open && Boolean(listDialog),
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
      if (mainScrollRef.current) {
        savedMainScrollTopRef.current = mainScrollRef.current.scrollTop;
      }
      if (completedScrollRef.current) {
        savedCompletedScrollTopRef.current = completedScrollRef.current.scrollTop;
      }
      setListDialog(null);
      setWidgetConfigOpen(false);
      setExpandedId(null);
      setInspectorRect(null);
      setContextMenu(null);
      setAiMenuRect(null);
      setConfirmClearListCompleted(false);
      setConfirmClearCompleted(false);
    },
    onClose,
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
        savedMainScrollTopRef.current = null;
        savedCompletedScrollTopRef.current = null;
        setFullscreen(false);
        setSidebarOpen(true);
        setSearchQuery('');
        setDateFilter('');
        setExpandedId(null);
        setInspectorRect(null);
        setContextMenu(null);
        setCreatingInline(false);
        setInlineTitle('');
        setInlineNotes('');
        setInlineDueDate(undefined);
        setInlineDueTime(undefined);
        setSubtaskParentId(null);
        setSubtaskTitle('');
        setShowListCompleted(false);
        setConfirmClearListCompleted(false);
        setWidgetConfigOpen(false);
        setConfirmClearCompleted(false);
        setListDialog(null);
        setAiMenuRect(null);

        const initial = resolveTodoFilter(widgetData, todoLists);
        if (initial.mode === 'list') {
          setNav({ kind: 'list', listId: initial.list.id });
        } else {
          setNav({ kind: 'smart', smartView: initial.smartView });
        }
      }
    }

    return () => unregisterModal();
  }, [open, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useLayoutEffect(() => {
    if (!open || !pendingTargetNonce) return;
    const initial = resolveTodoFilter(widgetData, todoLists);
    if (initial.mode === 'list') {
      setNav({ kind: 'list', listId: initial.list.id });
    } else {
      setNav({ kind: 'smart', smartView: initial.smartView });
    }
    setExpandedId(null);
    setInspectorRect(null);
    setWidgetConfigOpen(false);
    savedMainScrollTopRef.current = 0;
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    onConsumePendingTarget?.();
  }, [open, pendingTargetNonce, widgetData, todoLists, onConsumePendingTarget]);

  useLayoutEffect(() => {
    if (!open) return;
    if (mainScrollRef.current && savedMainScrollTopRef.current !== null) {
      mainScrollRef.current.scrollTop = savedMainScrollTopRef.current;
      savedMainScrollTopRef.current = null;
    }
    if (completedScrollRef.current && savedCompletedScrollTopRef.current !== null) {
      completedScrollRef.current.scrollTop = savedCompletedScrollTopRef.current;
      savedCompletedScrollTopRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open || !aiMenuRect) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (aiMenuRef.current?.contains(target) || aiBtnRef.current?.contains(target)) {
        return;
      }
      setAiMenuRect(null);
    };
    document.addEventListener('mousedown', handler, true);
    return () => document.removeEventListener('mousedown', handler, true);
  }, [open, aiMenuRect]);

  useEffect(() => {
    const applyCommand = (cmd: TodoUiCommand | null) => {
      if (!cmd) return;
      if (cmd.nav) {
        setNav(cmd.nav);
      }
      if (typeof cmd.searchQuery === 'string') {
        setSearchQuery(cmd.searchQuery);
      }
      if (cmd.todoId) {
        setHighlightedTodoId(cmd.todoId);
        window.setTimeout(() => {
          const escaped =
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(cmd.todoId!)
              : cmd.todoId!.replace(/"/g, '\\"');
          const el = document.querySelector<HTMLElement>(`[data-todo-id="${escaped}"]`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
        window.setTimeout(() => {
          setHighlightedTodoId((prev) => (prev === cmd.todoId ? null : prev));
        }, 2600);
      }
    };
    const onCommand = (e: Event) => {
      if (!open) return;
      const detail = (e as CustomEvent<TodoUiCommand>).detail;
      consumePendingTodoUiCommand();
      applyCommand(detail ?? null);
    };
    window.addEventListener(TODO_COMMAND_EVENT, onCommand);
    if (open) {
      applyCommand(consumePendingTodoUiCommand());
    }
    return () => window.removeEventListener(TODO_COMMAND_EVENT, onCommand);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'n') {
        if (!contextMenu && !listDialog && !widgetConfigOpen) {
          e.preventDefault();
          setCreatingInline(true);
          return;
        }
      }
      if (e.key !== 'Escape' || hiddenForGenieRef.current) return;
      if (aiMenuRect) {
        setAiMenuRect(null);
      } else if (contextMenu) {
        setContextMenu(null);
      } else if (listDialog) {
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
        setInspectorRect(null);
      } else {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    contextMenu,
    listDialog,
    widgetConfigOpen,
    subtaskParentId,
    creatingInline,
    expandedId,
    hiddenForGenieRef,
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

  const activeSortKey =
    nav.kind === 'list' && activeList
      ? `list:${activeList.id}`
      : nav.kind === 'smart'
      ? `smart:${nav.smartView}`
      : 'completed';
  const activeSortMode: TodoSortMode = sortByView[activeSortKey] ?? 'manual';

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

    if (activeSortMode !== 'manual') {
      const top = result.filter((it) => !it.parentId);
      const kids = result.filter((it) => Boolean(it.parentId));
      const sortedTop = [...top].sort((a, b) => {
        switch (activeSortMode) {
          case 'dueDate': {
            const da = a.dueDate
              ? `${a.dueDate}T${a.dueTime ?? '23:59'}`
              : '9999-99-99T99:99';
            const db = b.dueDate
              ? `${b.dueDate}T${b.dueTime ?? '23:59'}`
              : '9999-99-99T99:99';
            return da.localeCompare(db);
          }
          case 'createdAt':
            return b.dateAdded - a.dateAdded;
          case 'priority':
            return (
              (PRIORITY_RANK[b.priority ?? 'none'] ?? 0) -
              (PRIORITY_RANK[a.priority ?? 'none'] ?? 0)
            );
          case 'title':
            return a.title.localeCompare(b.title, getIntlLocale(lang));
          default:
            return 0;
        }
      });
      const kidsByParent = new Map<string, TodoItem[]>();
      for (const k of kids) {
        if (!k.parentId) continue;
        const arr = kidsByParent.get(k.parentId);
        if (arr) arr.push(k);
        else kidsByParent.set(k.parentId, [k]);
      }
      const merged: TodoItem[] = [];
      for (const item of sortedTop) {
        merged.push(item);
        const listKids = kidsByParent.get(item.id);
        if (listKids) merged.push(...listKids);
      }
      return merged;
    }

    return result;
  }, [nav, activeList, todos, todoLists, todayKey, searchQuery, activeSortMode, lang]);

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
    const locale = getIntlLocale(lang);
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

  if (!open && !minimized) return null;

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
      inlineDueDate !== undefined
        ? inlineDueDate || undefined
        : nav.kind === 'smart' &&
          (nav.smartView === 'today' || nav.smartView === 'scheduled')
        ? todayKey
        : undefined;
    const dueTime = dueDate ? inlineDueTime : undefined;
    const flagged = nav.kind === 'smart' && nav.smartView === 'flagged';

    addTodo(trimmed, inlineNotes, {
      listId,
      dueDate,
      dueTime,
      flagged,
    });
    setInlineTitle('');
    setInlineNotes('');
    if (!keepOpen) {
      setCreatingInline(false);
      setInlineDueDate(undefined);
      setInlineDueTime(undefined);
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

  const smartCards: {
    key: Exclude<TodoSmartView, 'flagged'>;
    label: string;
    count: number;
  }[] = [
    { key: 'today', label: t.todoSmartToday, count: counts.smart.today },
    { key: 'scheduled', label: t.todoSmartScheduled, count: counts.smart.scheduled },
    { key: 'all', label: t.todoSmartAll, count: counts.smart.all },
  ];

  const flaggedCardSelected = nav.kind === 'smart' && nav.smartView === 'flagged';
  const flaggedColor = isDark
    ? SMART_VIEW_META.flagged.darkColor
    : SMART_VIEW_META.flagged.color;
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
    ? 'bg-[#242426] border-white/[0.08]'
    : 'bg-[#f2f2f7] border-black/[0.07]';
  const subTextClass = isDark ? 'text-white/50' : 'text-[#8e8e93]';
  const cardIdleClass = isDark
    ? 'bg-[#363638] text-white hover:bg-[#3a3a3c]'
    : 'bg-white text-[#1c1c1e] shadow-[0_1px_4px_rgba(0,0,0,0.05)] hover:bg-[#ffffff]';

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
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c1e]/34 backdrop-blur-[10px] ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
    >
      <div
        ref={dialogRef}
        style={{
          boxShadow: fullscreen ? undefined : '0 24px 68px rgba(0, 0, 0, 0.34)',
        }}
        className={`relative flex will-change-transform ${genieDialogClassName} ${
          fullscreen
            ? 'h-screen w-screen rounded-none'
            : `${MAC_APP_WINDOW_SIZE_CLASS} rounded-[20px]`
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={isDark ? 'dark' : 'light'}
          className={`relative flex h-full w-full min-h-0 flex-1 overflow-hidden ${shellClass} ${
            fullscreen ? 'rounded-none' : 'rounded-[20px]'
          }`}
        >
        <MacWindowCornerControls
          positionClass="left-4 top-[24px]"
          variant={isDark ? 'dark' : 'light'}
          onClose={handleRequestClose}
          onMinimize={handleMinimizeClick}
          onToggleFullscreen={() => setFullscreen((v) => !v)}
          fullscreen={fullscreen}
        />

        <CollapsibleSidebar
          open={sidebarOpen}
          widthClass={fullscreen ? 'w-[280px]' : 'w-[248px]'}
          className={sidebarClass}
        >
            <div className="flex items-center justify-end gap-2 px-4 pt-4 pb-3 shrink-0">
              <div className="flex items-center gap-1 shrink-0">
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
                  title={t.todoNewList}
                  aria-label={t.todoNewList}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                    isDark
                      ? 'text-white/75 hover:bg-white/[0.1] hover:text-white'
                      : 'text-[#545456] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                  }`}
                >
                  <ListPlus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  title={t.calendarToggleSidebar}
                  aria-label={t.calendarToggleSidebar}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                    isDark
                      ? 'text-white/75 hover:bg-white/[0.1] hover:text-white'
                      : 'text-[#545456] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                  }`}
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3.5 pb-4 space-y-4">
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
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({
                          kind: 'smart',
                          x: e.clientX,
                          y: e.clientY,
                          smartView: card.key,
                        });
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
                  <button
                    type="button"
                    onClick={() => {
                      setNav({ kind: 'smart', smartView: 'flagged' });
                      setExpandedId(null);
                      setSubtaskParentId(null);
                      setConfirmClearListCompleted(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition cursor-pointer ${
                      flaggedCardSelected
                        ? isDark
                          ? 'bg-white/[0.14] text-white font-semibold'
                          : 'bg-[#ff9500]/14 text-[#b25000] font-semibold'
                        : isDark
                        ? 'text-white/88 hover:bg-white/[0.06]'
                        : 'text-[#1c1c1e] hover:bg-black/[0.04]'
                    }`}
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
                      style={{ backgroundColor: flaggedColor }}
                    >
                      <TodoSmartGlyph smartView="flagged" className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-left">
                      {t.todoSmartFlagged}
                    </span>
                    <span className={`text-[12px] tabular-nums ${subTextClass}`}>
                      {counts.smart.flagged}
                    </span>
                  </button>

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
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            kind: 'list',
                            x: e.clientX,
                            y: e.clientY,
                            listId: list.id,
                          });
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
        </CollapsibleSidebar>

        <main className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-3 px-6 pt-3.5 pb-1 shrink-0">
            <div
              aria-hidden={sidebarOpen}
              inert={sidebarOpen}
              className={`flex shrink-0 items-center justify-end gap-2 overflow-hidden transition-[width,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                sidebarOpen
                  ? 'w-0 pl-0 opacity-0 pointer-events-none'
                  : 'w-[120px] pl-[56px] opacity-100 pointer-events-auto'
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
                title={t.todoNewList}
                aria-label={t.todoNewList}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                  isDark
                    ? 'text-white/75 hover:bg-white/[0.1] hover:text-white'
                    : 'text-[#545456] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                }`}
              >
                <ListPlus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title={t.calendarToggleSidebar}
                aria-label={t.calendarToggleSidebar}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                  isDark
                    ? 'text-white/75 hover:bg-white/[0.1] hover:text-white'
                    : 'text-[#545456] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                }`}
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            </div>

            <div className="relative flex items-center gap-2 shrink-0">
              <button
                ref={aiBtnRef}
                type="button"
                onClick={() => {
                  if (aiMenuRect) {
                    setAiMenuRect(null);
                    return;
                  }
                  const r = aiBtnRef.current?.getBoundingClientRect();
                  if (!r) return;
                  const left = Math.max(12, Math.min(r.right - 216, window.innerWidth - 228));
                  const top = Math.max(12, Math.min(r.bottom + 8, window.innerHeight - 250));
                  setAiMenuRect({ left, top });
                }}
                aria-label={t.todoAiMenuTitle}
                title={t.todoAiMenuTitle}
                className={`flex h-9 items-center gap-1 rounded-full px-3 text-[12px] font-medium transition active:scale-95 cursor-pointer ${
                  isDark
                    ? 'bg-[#2c2c2e] text-white/90 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)] hover:bg-[#3a3a3c]'
                    : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)] hover:bg-[#f5f5f5]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#007aff]" />
                <span className="hidden sm:inline">AI</span>
              </button>
              {nav.kind !== 'completed' && (
                <button
                  type="button"
                  onClick={() => {
                    setSubtaskParentId(null);
                    setInlineDueDate(
                      nav.kind === 'smart' &&
                        (nav.smartView === 'today' || nav.smartView === 'scheduled')
                        ? todayKey
                        : undefined
                    );
                    setInlineDueTime(undefined);
                    setCreatingInline(true);
                  }}
                  title={t.todoNewReminder}
                  aria-label={t.todoNewReminder}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                    isDark
                      ? 'bg-[#2c2c2e] text-white/90 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)] hover:bg-[#3a3a3c]'
                      : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <Plus className="h-4 w-4 stroke-[2.2]" />
                </button>
              )}

              <div
                className={`flex h-9 w-[180px] items-center gap-2 rounded-full px-3 text-[12.5px] transition ${
                  isDark
                    ? 'bg-[#2c2c2e] text-white ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)] focus-within:ring-[2px] focus-within:ring-[#0a84ff]/45'
                    : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)] focus-within:ring-[2px] focus-within:ring-[#007aff]/35'
                }`}
              >
                <Search className={`h-3.5 w-3.5 shrink-0 ${subTextClass}`} />
                <input
                  ref={searchInputRef}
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

              {widgetData && onUpdateWidget && (
                <button
                  type="button"
                  onClick={() => setWidgetConfigOpen((v) => !v)}
                  title={t.todoWidgetAppearance}
                  aria-label={t.todoWidgetAppearance}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                    widgetConfigOpen
                      ? 'bg-[#007aff]/10 text-[#007aff] ring-1 ring-inset ring-[#007aff]/60 shadow-[0_2px_10px_rgba(0,122,255,0.12)]'
                      : isDark
                      ? 'bg-[#2c2c2e] text-white/85 ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)] hover:bg-[#3a3a3c]'
                      : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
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
                      {t.todoWidgetSource}
                    </div>
                    <MacSelect
                      value={
                        widgetFilter.mode === 'list'
                          ? `list:${widgetFilter.list.id}`
                          : `smart:${widgetFilter.smartView}`
                      }
                      onChange={(val) => {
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
                      options={[
                        { value: 'smart:today', label: t.todoSmartToday, group: t.todoTitle },
                        { value: 'smart:scheduled', label: t.todoSmartScheduled, group: t.todoTitle },
                        { value: 'smart:all', label: t.todoSmartAll, group: t.todoTitle },
                        { value: 'smart:flagged', label: t.todoSmartFlagged, group: t.todoTitle },
                        ...todoLists.map((l) => ({
                          value: `list:${l.id}`,
                          label: l.name,
                          group: t.todoMyLists,
                        })),
                      ]}
                      ariaLabel={t.todoWidgetSource}
                      dark={isDark}
                      size="sm"
                      className="w-full"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <header className="flex items-baseline justify-between gap-3 px-6 pt-1 pb-2 shrink-0">
            <h2
              className="truncate text-[30px] font-bold tracking-tight leading-tight"
              style={{ color: currentAccent }}
            >
              {currentHeading}
            </h2>
            {(nav.kind === 'list' || nav.kind === 'completed') && (
              <span
                className="shrink-0 text-[30px] font-medium leading-tight tabular-nums"
                style={{ color: currentAccent }}
              >
                {nav.kind === 'completed'
                  ? todosHistory.length
                  : displayedTodos.length}
              </span>
            )}
          </header>

          {((nav.kind === 'list' && activeList) ||
            (nav.kind === 'smart' &&
              (nav.smartView === 'all' || nav.smartView === 'scheduled'))) && (
            <div
              className={`mx-6 mb-1 flex items-center justify-between border-b pb-2 text-[12.5px] shrink-0 ${
                isDark ? 'border-white/[0.08]' : 'border-black/[0.08]'
              }`}
            >
              {(() => {
                const scopedCompletedCount =
                  nav.kind === 'list' && activeList
                    ? listCompletedItems.length
                    : todosHistory.length;
                const clearTargetListId =
                  nav.kind === 'list' && activeList ? activeList.id : undefined;
                const showClearBtn =
                  nav.kind === 'list' ||
                  (nav.kind === 'smart' && nav.smartView === 'all');
                const linkColor =
                  nav.kind === 'smart' && nav.smartView === 'scheduled'
                    ? isDark
                      ? '#ff453a'
                      : '#ff3b30'
                    : isDark
                    ? '#0a84ff'
                    : '#007aff';

                return (
                  <>
                    <div className="flex items-center gap-2">
                      <span className={`tabular-nums ${subTextClass}`}>
                        {scopedCompletedCount}
                        {t.todoCompletedCountSuffix}
                      </span>
                      {showClearBtn && (
                        <>
                          <span className={subTextClass}>•</span>
                          <button
                            type="button"
                            disabled={scopedCompletedCount === 0}
                            onClick={() => {
                              if (scopedCompletedCount === 0) return;
                              if (!confirmClearListCompleted) {
                                setConfirmClearListCompleted(true);
                                return;
                              }
                              clearTodoHistory(clearTargetListId);
                              setConfirmClearListCompleted(false);
                            }}
                            onMouseLeave={() => setConfirmClearListCompleted(false)}
                            className={`font-medium transition ${
                              scopedCompletedCount === 0
                                ? 'opacity-40 cursor-default'
                                : confirmClearListCompleted
                                ? 'text-[#ff3b30] cursor-pointer'
                                : 'hover:opacity-80 cursor-pointer'
                            }`}
                            style={
                              scopedCompletedCount === 0 || !confirmClearListCompleted
                                ? { color: linkColor }
                                : undefined
                            }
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
                      className="font-medium hover:opacity-80 transition cursor-pointer"
                      style={{ color: linkColor }}
                    >
                      {showListCompleted ? t.todoHideCompleted : t.todoShowCompleted}
                    </button>
                  </>
                );
              })()}
            </div>
          )}

          {nav.kind === 'completed' ? (
            <div className="flex flex-1 min-h-0 flex-col px-6 pb-5">
              <div
                className={`mb-3 flex items-center justify-between gap-2 border-b pb-2 text-[12.5px] shrink-0 ${
                  isDark ? 'border-white/[0.08]' : 'border-black/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`tabular-nums ${subTextClass}`}>
                    {todosHistory.length}
                    {t.todoCompletedCountSuffix}
                  </span>
                  <span className={subTextClass}>•</span>
                  <button
                    type="button"
                    disabled={todosHistory.length === 0}
                    onClick={() => {
                      if (todosHistory.length === 0) return;
                      if (!confirmClearCompleted) {
                        setConfirmClearCompleted(true);
                        return;
                      }
                      clearTodoHistory();
                      setConfirmClearCompleted(false);
                    }}
                    onMouseLeave={() => setConfirmClearCompleted(false)}
                    className={`font-medium transition ${
                      todosHistory.length === 0
                        ? 'opacity-40 cursor-default'
                        : confirmClearCompleted
                        ? 'text-[#ff3b30] cursor-pointer'
                        : 'hover:opacity-80 cursor-pointer'
                    }`}
                  >
                    {confirmClearCompleted
                      ? `${t.delete}?`
                      : t.todoClearListCompleted}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <MacDatePicker
                    value={dateFilter}
                    onChange={setDateFilter}
                    dark={isDark}
                    size="xs"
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
              </div>

              <div
                ref={completedScrollRef}
                className="flex flex-1 flex-col overflow-y-auto pr-1 space-y-5"
              >
                {completedGroups.length === 0 ? (
                  <div
                    className={`flex flex-1 items-center justify-center text-[19px] font-medium ${subTextClass}`}
                  >
                    {t.todoEmpty}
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
            <div
              ref={mainScrollRef}
              className="flex flex-1 flex-col overflow-y-auto px-6 pb-6"
              onContextMenu={(e) => {
                if (e.defaultPrevented) return;
                e.preventDefault();
                setContextMenu({
                  kind: 'blank',
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
            >
              {creatingInline && (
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
                      onBlur={(e) => {
                        const next = e.relatedTarget as HTMLElement | null;
                        if (next?.closest('[data-inline-creator]')) return;
                        if (inlineTitle.trim()) {
                          handleCreateInline(false);
                        } else {
                          setCreatingInline(false);
                          setInlineNotes('');
                          setInlineDueDate(undefined);
                          setInlineDueTime(undefined);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Enter' && e.shiftKey) {
                          e.preventDefault();
                          const trimmed = inlineTitle.trim();
                          if (!trimmed) return;
                          const scopeHint =
                            nav.kind === 'list' && activeList
                              ? `清单「${activeList.name}」（listId=${activeList.id}）`
                              : `智能视图「${currentHeading}」`;
                          const notesHint = inlineNotes.trim() ? `\n补充备注：${inlineNotes.trim()}` : '';
                          const dateHint = inlineDueDate ? `\n参考日期：${inlineDueDate}${inlineDueTime ? ` ${inlineDueTime}` : ''}` : '';
                          dispatchOpenAiAssistant(
                            `请解析并帮我新建提醒事项（默认归属${scopeHint}，今天是 ${todayKey}）：\n${trimmed}${notesHint}${dateHint}`,
                            false
                          );
                          setCreatingInline(false);
                          setInlineTitle('');
                          setInlineNotes('');
                          setInlineDueDate(undefined);
                          setInlineDueTime(undefined);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCreateInline(true);
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setCreatingInline(false);
                          setInlineTitle('');
                          setInlineNotes('');
                          setInlineDueDate(undefined);
                          setInlineDueTime(undefined);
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
                      data-inline-creator="true"
                      value={inlineNotes}
                      onChange={(e) => setInlineNotes(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCreateInline(true);
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setCreatingInline(false);
                          setInlineTitle('');
                          setInlineNotes('');
                          setInlineDueDate(undefined);
                          setInlineDueTime(undefined);
                        }
                      }}
                      placeholder={t.todoNotesPlaceholder}
                      className={`mt-0.5 w-full bg-transparent text-[12px] outline-none ${
                        isDark
                          ? 'text-white/60 placeholder:text-white/25'
                          : 'text-[#8e8e93] placeholder:text-[#c7c7cc]'
                      }`}
                    />
                    <div
                      data-inline-creator="true"
                      className="mt-2 flex flex-wrap items-center gap-1.5"
                    >
                      {inlineDueDate ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium ${
                            isDark
                              ? 'bg-white/[0.1] text-white/85'
                              : 'bg-black/[0.06] text-[#1c1c1e]'
                          }`}
                        >
                          <span>
                            {inlineDueDate === todayKey
                              ? t.todoTodayQuick
                              : inlineDueDate}
                          </span>
                          <button
                            type="button"
                            data-inline-creator="true"
                            onClick={() => {
                              setInlineDueDate('');
                              setInlineDueTime(undefined);
                            }}
                            className="opacity-60 hover:opacity-100 cursor-pointer"
                            aria-label={t.clearFilter}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-inline-creator="true"
                          onClick={() => setInlineDueDate(todayKey)}
                          className={`rounded-md px-2 py-0.5 text-[11.5px] transition cursor-pointer ${
                            isDark
                              ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14]'
                              : 'bg-black/[0.05] text-[#545456] hover:bg-black/[0.09]'
                          }`}
                        >
                          {t.todoTodayQuick}
                        </button>
                      )}
                      {inlineDueTime ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium tabular-nums ${
                            isDark
                              ? 'bg-white/[0.1] text-white/85'
                              : 'bg-black/[0.06] text-[#1c1c1e]'
                          }`}
                        >
                          <span>{inlineDueTime}</span>
                          <button
                            type="button"
                            data-inline-creator="true"
                            onClick={() => setInlineDueTime(undefined)}
                            className="opacity-60 hover:opacity-100 cursor-pointer"
                            aria-label={t.clearFilter}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-inline-creator="true"
                          onClick={() => {
                            if (!inlineDueDate) setInlineDueDate(todayKey);
                            setInlineDueTime(resolveTonightTime());
                          }}
                          className={`rounded-md px-2 py-0.5 text-[11.5px] transition cursor-pointer ${
                            isDark
                              ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14]'
                              : 'bg-black/[0.05] text-[#545456] hover:bg-black/[0.09]'
                          }`}
                        >
                          {t.todoAddTime}
                        </button>
                      )}
                      {inlineTitle.trim() && (
                        <button
                          type="button"
                          data-inline-creator="true"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            const trimmed = inlineTitle.trim();
                            if (!trimmed) return;
                            const scopeHint =
                              nav.kind === 'list' && activeList
                                ? `清单「${activeList.name}」（listId=${activeList.id}）`
                                : `智能视图「${currentHeading}」`;
                            const notesHint = inlineNotes.trim() ? `\n补充备注：${inlineNotes.trim()}` : '';
                            const dateHint = inlineDueDate ? `\n参考日期：${inlineDueDate}${inlineDueTime ? ` ${inlineDueTime}` : ''}` : '';
                            dispatchOpenAiAssistant(
                              `请解析并帮我新建提醒事项（默认归属${scopeHint}，今天是 ${todayKey}）：\n${trimmed}${notesHint}${dateHint}`,
                              false
                            );
                            setCreatingInline(false);
                            setInlineTitle('');
                            setInlineNotes('');
                            setInlineDueDate(undefined);
                            setInlineDueTime(undefined);
                          }}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium transition cursor-pointer ${
                            isDark
                              ? 'bg-[#0a84ff]/20 text-[#1ea5fc] hover:bg-[#0a84ff]/30'
                              : 'bg-[#007aff]/10 text-[#007aff] hover:bg-[#007aff]/18'
                          }`}
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>{t.todoAiParseInline}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {(() => {
                const renderRow = (
                  item: TodoItem,
                  isIndentedSubtask: boolean,
                  prevTopId: string | null,
                  subtaskCount: number,
                  canIndent: boolean
                ) => {
                  const parentCompletingCascade = Boolean(
                    item.parentId &&
                      completingIds.includes(item.parentId) &&
                      !todos.find((p) => p.id === item.parentId)?.repeat
                  );
                  const isItemCompleting =
                    completingIds.includes(item.id) || parentCompletingCascade;

                  return (
                    <TodoRow
                      key={item.id}
                      item={item}
                      circleColor={resolveItemCircleColor(item)}
                      accentColor={currentAccent}
                      isDark={isDark}
                      lists={todoLists}
                      showListBadge={nav.kind !== 'list' && !(nav.kind === 'smart' && nav.smartView === 'all')}
                      isSubtask={isIndentedSubtask}
                      subtaskCount={subtaskCount}
                      subtasksCollapsed={collapsedParentIds.includes(item.id)}
                      canIndent={canIndent}
                      expanded={expandedId === item.id}
                      highlighted={highlightedTodoId === item.id}
                      isDragging={draggingId === item.id}
                      completing={isItemCompleting}
                      draggableEnabled={draggableEnabled}
                      onToggleExpand={(rect) => {
                        if (expandedId === item.id) {
                          setExpandedId(null);
                          setInspectorRect(null);
                        } else {
                          setExpandedId(item.id);
                          setInspectorRect(rect);
                        }
                      }}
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
                        if (expandedId === item.id) {
                          setExpandedId(null);
                          setInspectorRect(null);
                        }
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
                      onContextMenuItem={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setContextMenu({
                          kind: 'item',
                          x: e.clientX,
                          y: e.clientY,
                          itemId: item.id,
                          canIndent,
                          prevTopId,
                        });
                      }}
                    />
                  );
                };

                const renderSectionHeader = (
                  key: string,
                  label: string,
                  color?: string,
                  muted = false
                ) => (
                  <div
                    key={key}
                    className={`border-b pt-3.5 pb-1.5 text-[12px] font-semibold ${
                      isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
                    } ${muted ? subTextClass : ''}`}
                    style={!muted && color ? { color } : undefined}
                  >
                    {label}
                  </div>
                );

                if (nav.kind === 'smart' && nav.smartView === 'today') {
                  if (!groupTodayByTime) {
                    return displayedTodos.map((item) =>
                      renderRow(item, false, null, 0, false)
                    );
                  }
                  const anytime: TodoItem[] = [];
                  const morning: TodoItem[] = [];
                  const afternoon: TodoItem[] = [];
                  const tonight: TodoItem[] = [];
                  for (const item of displayedTodos) {
                    if (!item.dueTime) {
                      anytime.push(item);
                    } else if (item.dueTime < '12:00') {
                      morning.push(item);
                    } else if (item.dueTime < '18:00') {
                      afternoon.push(item);
                    } else {
                      tonight.push(item);
                    }
                  }
                  return (
                    <>
                      {anytime.map((item) => renderRow(item, false, null, 0, false))}
                      {renderSectionHeader('sec-morning', t.todoSectionMorning, undefined, morning.length === 0)}
                      {morning.map((item) => renderRow(item, false, null, 0, false))}
                      {renderSectionHeader('sec-afternoon', t.todoSectionAfternoon, undefined, afternoon.length === 0)}
                      {afternoon.map((item) => renderRow(item, false, null, 0, false))}
                      {renderSectionHeader('sec-tonight', t.todoSectionTonight, undefined, tonight.length === 0)}
                      {tonight.map((item) => renderRow(item, false, null, 0, false))}
                    </>
                  );
                }

                if (nav.kind === 'smart' && nav.smartView === 'scheduled') {
                  const tomorrowKey = getOffsetDateKey(1);
                  const afterTomorrowKey = getOffsetDateKey(2);
                  const buckets = new Map<string, { label: string; color?: string; items: TodoItem[] }>();

                  const ensureBucket = (key: string, label: string, color?: string) => {
                    let b = buckets.get(key);
                    if (!b) {
                      b = { label, color, items: [] };
                      buckets.set(key, b);
                    }
                    return b;
                  };

                  for (const item of displayedTodos) {
                    const due = item.dueDate ?? todayKey;
                    if (due < todayKey) {
                      ensureBucket('0-overdue', t.todoSectionOverdue, '#ff3b30').items.push(item);
                    } else if (due === todayKey) {
                      ensureBucket('1-today', t.todoTodayQuick).items.push(item);
                    } else if (due === tomorrowKey) {
                      ensureBucket('2-tomorrow', t.todoTomorrowQuick).items.push(item);
                    } else if (due === afterTomorrowKey) {
                      ensureBucket('3-after', t.todoSectionIn2Days).items.push(item);
                    } else {
                      const monthKey = due.slice(0, 7);
                      const [y, m] = monthKey.split('-');
                      const label = new Intl.DateTimeFormat(getIntlLocale(lang), {
                        year: 'numeric',
                        month: 'short',
                      }).format(new Date(Number(y), Number(m) - 1, 1));
                      ensureBucket(`4-${monthKey}`, label).items.push(item);
                    }
                  }

                  const ordered = Array.from(buckets.entries()).sort(([a], [b]) =>
                    a.localeCompare(b)
                  );
                  return (
                    <>
                      {ordered.map(([key, bucket]) => (
                        <React.Fragment key={key}>
                          {renderSectionHeader(`hdr-${key}`, bucket.label, bucket.color, false)}
                          {bucket.items.map((item) => renderRow(item, false, null, 0, false))}
                        </React.Fragment>
                      ))}
                      {!buckets.has('1-today') &&
                        renderSectionHeader('hdr-empty-today', t.todoTodayQuick, undefined, true)}
                      {!buckets.has('2-tomorrow') &&
                        renderSectionHeader('hdr-empty-tomorrow', t.todoTomorrowQuick, undefined, true)}
                      {!buckets.has('3-after') &&
                        renderSectionHeader('hdr-empty-after', t.todoSectionIn2Days, undefined, true)}
                    </>
                  );
                }

                if (nav.kind === 'smart' && nav.smartView === 'all') {
                  const byList = new Map<string, TodoItem[]>();
                  for (const item of displayedTodos) {
                    const lid = resolveItemListId(item, todoLists);
                    const arr = byList.get(lid);
                    if (arr) arr.push(item);
                    else byList.set(lid, [item]);
                  }
                  return (
                    <>
                      {todoLists.map((list) => {
                        const listItems = byList.get(list.id) ?? [];
                        if (listItems.length === 0) return null;
                        return (
                          <React.Fragment key={list.id}>
                            {renderSectionHeader(`list-hdr-${list.id}`, list.name, list.color, false)}
                            {listItems.map((item) => {
                              const isSub = Boolean(item.parentId && visibleActiveIds.has(item.parentId));
                              if (isSub && item.parentId && collapsedParentIds.includes(item.parentId)) {
                                return null;
                              }
                              const sc = subtaskCountByParent.get(item.id) ?? 0;
                              return renderRow(item, isSub, null, sc, false);
                            })}
                          </React.Fragment>
                        );
                      })}
                    </>
                  );
                }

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

                  const nextItem = displayedTodos[idx + 1];
                  const isLastRowOfParentGroup =
                    subtaskParentId !== null &&
                    (item.id === subtaskParentId ||
                      item.parentId === subtaskParentId) &&
                    (!nextItem || nextItem.parentId !== subtaskParentId);

                  nodes.push(
                    renderRow(item, isIndentedSubtask, prevTopId, subtaskCount, canIndent)
                  );

                  if (isLastRowOfParentGroup && subtaskParentId) {
                    nodes.push(renderInlineSubtaskCreator(subtaskParentId));
                  }
                }

                return nodes;
              })()}

              {!creatingInline &&
                displayedTodos.length > 0 &&
                !(nav.kind === 'smart' && (nav.smartView === 'today' || nav.smartView === 'scheduled')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubtaskParentId(null);
                      setInlineDueDate(undefined);
                      setInlineDueTime(undefined);
                      setCreatingInline(true);
                    }}
                    className={`mt-2 flex w-full items-center gap-3 py-2 text-left text-[13.5px] transition cursor-pointer ${subTextClass} hover:opacity-80`}
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t.todoNewReminder}</span>
                  </button>
                )}

              {(nav.kind === 'list' ||
                (nav.kind === 'smart' &&
                  (nav.smartView === 'all' || nav.smartView === 'scheduled'))) &&
                showListCompleted &&
                (nav.kind === 'list' ? listCompletedItems : todosHistory).length > 0 && (
                  <div className="mt-4">
                    {(nav.kind === 'list' ? listCompletedItems : todosHistory).map((item) => (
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
                          style={{ borderColor: resolveItemCircleColor(item) }}
                        >
                          <span
                            className="h-full w-full rounded-full"
                            style={{ backgroundColor: resolveItemCircleColor(item) }}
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
                !(nav.kind === 'smart' && (nav.smartView === 'today' || nav.smartView === 'scheduled')) &&
                !(
                  (nav.kind === 'list' ||
                    (nav.kind === 'smart' && nav.smartView === 'all')) &&
                  showListCompleted &&
                  (nav.kind === 'list' ? listCompletedItems : todosHistory).length > 0
                ) && (
                  <div
                    className={`flex flex-1 items-center justify-center text-[19px] font-medium ${subTextClass}`}
                  >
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
            <div className="animate-fade w-full max-w-[360px] rounded-2xl shadow-2xl">
              <form
                ref={listDialogSurfaceRef}
                onSubmit={handleSaveListDialog}
                className={`w-full rounded-2xl border p-5 space-y-4 ${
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
                            : 'bg-[#f2f2f7] text-[#545456] hover:bg-[#e5e5ea]'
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
                  className="rounded-xl bg-[#007aff] px-5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#007aff] cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
              </form>
            </div>
          </div>
        )}

        {expandedId &&
          inspectorRect &&
          (() => {
            const inspectedItem = todos.find((x) => x.id === expandedId);
            if (!inspectedItem) return null;
            const idx = displayedTodos.findIndex((x) => x.id === inspectedItem.id);
            let prevTopId: string | null = null;
            for (let i = idx - 1; i >= 0; i--) {
              if (!displayedTodos[i].parentId) {
                prevTopId = displayedTodos[i].id;
                break;
              }
            }
            const sc = subtaskCountByParent.get(inspectedItem.id) ?? 0;
            const canIndent = Boolean(
              isHierarchicalView &&
                !inspectedItem.parentId &&
                sc === 0 &&
                prevTopId
            );

            return (
              <TodoInspectorPopover
                item={inspectedItem}
                anchorRect={inspectorRect}
                isDark={isDark}
                lists={todoLists}
                canIndent={canIndent}
                onClose={() => {
                  setExpandedId(null);
                  setInspectorRect(null);
                }}
                onUpdate={(patch) => updateTodo(inspectedItem.id, patch)}
                onStartAddSubtask={() => handleStartAddSubtask(inspectedItem.id)}
                onIndent={(draftTitle) => {
                  if (!prevTopId) return;
                  const trimmed = draftTitle.trim();
                  updateTodo(inspectedItem.id, {
                    ...(trimmed ? { title: trimmed } : {}),
                    parentId: prevTopId,
                  });
                  setCollapsedParentIds((prev) =>
                    prev.filter((x) => x !== prevTopId)
                  );
                }}
                onOutdent={(draftTitle) => {
                  const trimmed = draftTitle.trim();
                  updateTodo(inspectedItem.id, {
                    ...(trimmed ? { title: trimmed } : {}),
                    parentId: undefined,
                  });
                }}
                onDelete={() => {
                  const existingTimer = pendingTimersRef.current.get(inspectedItem.id);
                  if (existingTimer !== undefined) {
                    window.clearTimeout(existingTimer);
                    pendingTimersRef.current.delete(inspectedItem.id);
                    setCompletingIds((prev) =>
                      prev.filter((x) => x !== inspectedItem.id)
                    );
                  }
                  removeTodo(inspectedItem.id);
                  setExpandedId(null);
                  setInspectorRect(null);
                }}
              />
            );
          })()}

        {contextMenu &&
          (() => {
            const sortLabels: Record<TodoSortMode, string> = {
              manual: t.todoSortManual,
              dueDate: t.todoSortDueDate,
              createdAt: t.todoSortCreatedAt,
              priority: t.todoSortPriority,
              title: t.todoSortTitle,
            };
            const pasteIntoActiveView = () => {
              if (!clipboardTodo) return;
              const targetListId =
                nav.kind === 'list' && activeList
                  ? activeList.id
                  : clipboardTodo.listId ?? todoLists[0]?.id;
              const dueDate =
                nav.kind === 'smart' &&
                (nav.smartView === 'today' || nav.smartView === 'scheduled')
                  ? clipboardTodo.dueDate ?? todayKey
                  : clipboardTodo.dueDate;
              addTodo(clipboardTodo.title, clipboardTodo.text ?? '', {
                listId: targetListId,
                icon: clipboardTodo.icon,
                color: clipboardTodo.color,
                dueDate,
                dueTime: dueDate ? clipboardTodo.dueTime : undefined,
                flagged:
                  nav.kind === 'smart' && nav.smartView === 'flagged'
                    ? true
                    : clipboardTodo.flagged,
                priority: clipboardTodo.priority,
                repeat: clipboardTodo.repeat,
              });
            };

            const buildSortSubmenu = (sortKey: string): ContextMenuEntry[] => {
              const current = sortByView[sortKey] ?? 'manual';
              return SORT_OPTIONS.map((opt) => ({
                key: `sort-${opt}`,
                label: sortLabels[opt],
                checked: current === opt,
                onClick: () =>
                  setSortByView((prev) => ({ ...prev, [sortKey]: opt })),
              }));
            };

            let entries: ContextMenuEntry[] = [];

            if (contextMenu.kind === 'item') {
              const target = todos.find((x) => x.id === contextMenu.itemId);
              if (!target) return null;
              const targetListId = resolveItemListId(target, todoLists);
              const tomorrowKey = getOffsetDateKey(1);
              const weekendKey = getNextWeekendDateKey();
              const nextWeekKey = getNextWeekMondayDateKey();

              const copyPayload: CopiedTodoPayload = {
                title: target.title,
                text: target.text,
                icon: target.icon,
                color: target.color,
                dueDate: target.dueDate,
                dueTime: target.dueTime,
                repeat: target.repeat,
                priority: target.priority,
                flagged: target.flagged,
                listId: targetListId,
              };

              entries = [
                {
                  key: 'complete',
                  label: t.calendarMarkComplete,
                  onClick: () => handleToggleCompleteItem(target.id),
                },
                {
                  key: 'dueDate',
                  label: t.todoSortDueDate,
                  submenu: [
                    {
                      key: 'due-today',
                      label: t.todoTodayQuick,
                      checked: target.dueDate === todayKey,
                      onClick: () => updateTodo(target.id, { dueDate: todayKey }),
                    },
                    {
                      key: 'due-tomorrow',
                      label: t.todoTomorrowQuick,
                      checked: target.dueDate === tomorrowKey,
                      onClick: () => updateTodo(target.id, { dueDate: tomorrowKey }),
                    },
                    {
                      key: 'due-weekend',
                      label: t.todoWeekendQuick,
                      checked: target.dueDate === weekendKey,
                      onClick: () => updateTodo(target.id, { dueDate: weekendKey }),
                    },
                    {
                      key: 'due-nextweek',
                      label: t.todoNextWeekQuick,
                      checked: target.dueDate === nextWeekKey,
                      onClick: () => updateTodo(target.id, { dueDate: nextWeekKey }),
                    },
                    { key: 'due-sep', separator: true },
                    {
                      key: 'due-none',
                      label: t.todoCtxNoDate,
                      checked: !target.dueDate,
                      onClick: () =>
                        updateTodo(target.id, {
                          dueDate: undefined,
                          dueTime: undefined,
                          repeat: 'none',
                        }),
                    },
                  ],
                },
                { key: 'sep-1', separator: true },
                {
                  key: 'indent',
                  label: t.todoCtxIndent,
                  disabled: !contextMenu.canIndent || !contextMenu.prevTopId,
                  onClick: () => {
                    if (!contextMenu.prevTopId) return;
                    updateTodo(target.id, { parentId: contextMenu.prevTopId });
                    setCollapsedParentIds((prev) =>
                      prev.filter((x) => x !== contextMenu.prevTopId)
                    );
                  },
                },
                {
                  key: 'outdent',
                  label: t.todoCtxOutdent,
                  disabled: !target.parentId,
                  onClick: () => updateTodo(target.id, { parentId: undefined }),
                },
                { key: 'sep-2', separator: true },
                {
                  key: 'priority',
                  label: t.todoPriority,
                  submenu: (
                    [
                      { value: 'none', label: t.todoPriorityNone },
                      { value: 'low', label: t.todoPriorityLow },
                      { value: 'medium', label: t.todoPriorityMedium },
                      { value: 'high', label: t.todoPriorityHigh },
                    ] as const
                  ).map((p) => ({
                    key: `prio-${p.value}`,
                    label: p.label,
                    checked: (target.priority ?? 'none') === p.value,
                    onClick: () => updateTodo(target.id, { priority: p.value }),
                  })),
                },
                {
                  key: 'list',
                  label: t.todoListField,
                  submenu: todoLists.map((l) => ({
                    key: `mv-${l.id}`,
                    label: l.name,
                    checked: targetListId === l.id,
                    onClick: () =>
                      updateTodo(target.id, { listId: l.id, parentId: undefined }),
                  })),
                },
                { key: 'sep-ai', separator: true },
                {
                  key: 'ai-actions',
                  label: t.todoAiMenuTitle,
                  submenu: [
                    ...(!target.parentId
                      ? [
                          {
                            key: 'ai-breakdown',
                            label: t.todoAiBreakdownSubtasks,
                            onClick: () =>
                              dispatchOpenAiAssistant(
                                `请将待办「${target.title}」（todoId=${target.id}）拆解为 3~5 个具体可执行的小步骤，并逐条使用 add_todo（设置 parentId=${target.id}）生成待确认卡片。`,
                                false
                              ),
                          },
                        ]
                      : []),
                    {
                      key: 'ai-schedule',
                      label: t.todoAiScheduleToCalendar,
                      onClick: () =>
                        dispatchOpenAiAssistant(
                          `请先查询本周空闲时段，再把待办「${target.title}」（todoId=${target.id}）用 plan_time_blocks 排入合适的日历时间块。`,
                          false
                        ),
                    },
                    {
                      key: 'ai-adjust',
                      label: t.todoAiAdjustWithAi,
                      onClick: () =>
                        dispatchOpenAiAssistant(
                          `关于待办「${target.title}」（todoId=${target.id}${target.dueDate ? `，截止 ${target.dueDate}` : ''}），帮我`,
                          true
                        ),
                    },
                  ],
                },
                { key: 'sep-3', separator: true },
                {
                  key: 'cut',
                  label: t.todoCtxCut,
                  onClick: () => {
                    setClipboardTodo(copyPayload);
                    removeTodo(target.id);
                    if (expandedId === target.id) {
                      setExpandedId(null);
                      setInspectorRect(null);
                    }
                  },
                },
                {
                  key: 'copy',
                  label: t.todoCtxCopy,
                  onClick: () => setClipboardTodo(copyPayload),
                },
                {
                  key: 'paste',
                  label: t.todoCtxPaste,
                  disabled: !clipboardTodo,
                  onClick: pasteIntoActiveView,
                },
                {
                  key: 'delete',
                  label: t.delete,
                  danger: true,
                  onClick: () => {
                    removeTodo(target.id);
                    if (expandedId === target.id) {
                      setExpandedId(null);
                      setInspectorRect(null);
                    }
                  },
                },
              ];
            } else if (contextMenu.kind === 'list') {
              const targetList = todoLists.find((l) => l.id === contextMenu.listId);
              if (!targetList) return null;
              entries = [
                {
                  key: 'info',
                  label: t.todoCtxShowListInfo,
                  onClick: () =>
                    setListDialog({
                      mode: 'edit',
                      id: targetList.id,
                      name: targetList.name,
                      color: targetList.color,
                      icon: targetList.icon,
                    }),
                },
                {
                  key: 'rename',
                  label: t.todoCtxRename,
                  onClick: () =>
                    setListDialog({
                      mode: 'edit',
                      id: targetList.id,
                      name: targetList.name,
                      color: targetList.color,
                      icon: targetList.icon,
                    }),
                },
                { key: 'sep-l1', separator: true },
                {
                  key: 'sort',
                  label: t.todoCtxSortBy,
                  submenu: buildSortSubmenu(`list:${targetList.id}`),
                },
                { key: 'sep-l2', separator: true },
                {
                  key: 'ai-list-summarize',
                  label: t.todoAiSummarizeList,
                  onClick: () =>
                    dispatchOpenAiAssistant(
                      `请调用 summarize_todos（listId=${targetList.id}）和 query_todos 汇总清单「${targetList.name}」的进度、逾期项与优先级建议。`,
                      false
                    ),
                },
                {
                  key: 'ai-list-organize',
                  label: t.todoAiOrganizeList,
                  onClick: () =>
                    dispatchOpenAiAssistant(
                      `请查看清单「${targetList.name}」（listId=${targetList.id}）内的全部待办，帮我整理优先级、图标颜色与合理的截止日期（使用 reschedule_todos 或 batch_update_todos 卡片）。`,
                      false
                    ),
                },
                { key: 'sep-l3', separator: true },
                {
                  key: 'delete-list',
                  label: t.delete,
                  danger: true,
                  disabled: todoLists.length <= 1,
                  onClick: () => {
                    if (todoLists.length <= 1) return;
                    removeTodoList(targetList.id);
                    if (nav.kind === 'list' && nav.listId === targetList.id) {
                      setNav({ kind: 'smart', smartView: 'all' });
                    }
                  },
                },
              ];
            } else if (contextMenu.kind === 'smart') {
              const sortKey = `smart:${contextMenu.smartView}`;
              entries = [
                ...(contextMenu.smartView === 'today'
                  ? [
                      {
                        key: 'group-time',
                        label: t.todoCtxGroupByTime,
                        checked: groupTodayByTime,
                        onClick: () => setGroupTodayByTime((v) => !v),
                      },
                      { key: 'sep-s1', separator: true },
                    ]
                  : []),
                {
                  key: 'sort',
                  label: t.todoCtxSortBy,
                  submenu: buildSortSubmenu(sortKey),
                },
                { key: 'sep-s-ai', separator: true },
                {
                  key: 'ai-smart-analyze',
                  label: t.todoAiAnalyzeView,
                  onClick: () =>
                    dispatchOpenAiAssistant(
                      `请查看提醒事项「${contextMenu.smartView}」视图（view=${contextMenu.smartView}）的待办与 summarize_todos 统计，帮我分析轻重缓急并给出整理或排期建议。`,
                      false
                    ),
                },
              ];
            } else {
              entries = [
                {
                  key: 'new-reminder',
                  label: t.todoNewReminder,
                  onClick: () => {
                    setSubtaskParentId(null);
                    setInlineDueDate(
                      nav.kind === 'smart' &&
                        (nav.smartView === 'today' || nav.smartView === 'scheduled')
                        ? todayKey
                        : undefined
                    );
                    setInlineDueTime(undefined);
                    setCreatingInline(true);
                  },
                },
                {
                  key: 'paste',
                  label: t.todoCtxPaste,
                  disabled: !clipboardTodo,
                  onClick: pasteIntoActiveView,
                },
              ];
            }

            return (
              <ContextMenu
                x={contextMenu.x}
                y={contextMenu.y}
                isDark={isDark}
                entries={entries}
                onClose={() => setContextMenu(null)}
              />
            );
          })()}

        {aiMenuRect &&
          createPortal(
            <div
              ref={aiMenuRef}
              style={{
                left: `${Math.round(aiMenuRect.left)}px`,
                top: `${Math.round(aiMenuRect.top)}px`,
              }}
              className="fixed z-[10140] w-[216px] select-none"
            >
              <GlassSurface
                theme={isDark ? 'dark' : 'light'}
                radius={14}
                squircle
                blurPx={24}
                saturate={185}
                surfaceBackground={
                  isDark ? 'rgba(44, 44, 46, 0.94)' : 'rgba(255, 255, 255, 0.96)'
                }
                borderColor={
                  isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.10)'
                }
                shadow={
                  isDark
                    ? '0 18px 40px rgba(0, 0, 0, 0.55)'
                    : '0 16px 36px rgba(15, 23, 42, 0.18)'
                }
                contentClassName={`p-1.5 ${isDark ? 'text-white' : 'text-[#1c1c1e]'}`}
              >
              {(() => {
                const scopeHint =
                  nav.kind === 'list' && activeList
                    ? `清单「${activeList.name}」（listId=${activeList.id}）`
                    : nav.kind === 'completed'
                    ? '已完成历史'
                    : nav.kind === 'smart'
                    ? `智能视图「${currentHeading}」（view=${nav.smartView}）`
                    : `当前视图「${currentHeading}」`;
                const items: Array<{ label: string; prompt: string; draftOnly?: boolean }> = [
                  {
                    label: t.todoAiTriageOverdue,
                    prompt: `请调用 query_todos（view=overdue）查看我全部逾期待办，给出合理分摊方案，并用 reschedule_todos（差异化改期）或 batch_complete_todos 生成待确认卡片。`,
                  },
                  {
                    label: t.todoAiPlanToCalendar,
                    prompt: `请查看${scopeHint}内的未完成待办与本周 find_free_slots 空闲时段，用 plan_time_blocks 帮我排入日历时间块。`,
                  },
                  {
                    label: t.todoAiSummarize,
                    prompt: `请调用 summarize_todos${
                      nav.kind === 'list' && activeList ? `（listId=${activeList.id}）` : ''
                    }和 query_todos 汇总当前提醒事项负荷、逾期情况、未来 7 天分布与行动建议。`,
                  },
                  {
                    label: t.todoAiEnrichMeta,
                    prompt: `请查看${scopeHint}内的未完成待办，结合语义帮我检查并提议补全合适的优先级、图标、颜色或建议日期（优先使用 reschedule_todos / batch_update_todos 卡片）。`,
                  },
                  {
                    label: t.todoAiFreePrompt,
                    prompt: `关于提醒事项（当前处于${scopeHint}），帮我`,
                    draftOnly: true,
                  },
                ];
                return items.map((entry) => (
                  <button
                    key={entry.label}
                    type="button"
                    onClick={() => {
                      setAiMenuRect(null);
                      dispatchOpenAiAssistant(entry.prompt, Boolean(entry.draftOnly));
                    }}
                    className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[12px] font-medium transition-colors cursor-pointer ${
                      isDark ? 'hover:bg-white/[0.09]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{entry.label}</span>
                  </button>
                ));
              })()}
              </GlassSurface>
            </div>,
            document.body
          )}
        </div>
      </div>
    </div>
  );
};
