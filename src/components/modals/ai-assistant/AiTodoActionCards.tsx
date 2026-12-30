import React from 'react';
import { Check, Flag, Repeat } from 'lucide-react';
import { APPLE_REMINDERS_COLORS, TODO_LIST_ICONS } from '../../../engine/todo';
import { TodoListGlyph } from '../../widgets/TodoWidget';
import type { AiProposedAction } from '../../../engine/aiTools';
import type { TodoList, TodoPriority, TodoRepeat, TodoSmartView } from '../../../types';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import type { LocaleMessages } from '../../../i18n';

interface AiTodoActionCardsProps {
  action: AiProposedAction;
  todoLists: TodoList[];
  isDark: boolean;
  isPending: boolean;
  inputCls: string;
  mutedText: string;
  t: LocaleMessages;
  onUpdate: (next: AiProposedAction) => void;
}

const TODO_NEW_OR_EXTRA_ACTION_KINDS = new Set<AiProposedAction['kind']>([
  'batch_delete_todos',
  'reschedule_todos',
  'duplicate_todo',
  'reorder_todos',
  'focus_todo',
  'update_todo_widget',
]);

export function isExtendedTodoProposedActionKind(kind: AiProposedAction['kind']): boolean {
  return TODO_NEW_OR_EXTRA_ACTION_KINDS.has(kind);
}

export function getOpenableTodoTargetFromAction(action: AiProposedAction): {
  nav?: { kind: 'smart'; smartView: TodoSmartView } | { kind: 'list'; listId: string } | { kind: 'completed' };
  todoId?: string;
} | null {
  switch (action.kind) {
    case 'add_todo':
      if (action.undoData?.type === 'remove_created_todo') {
        return {
          nav: action.payload.listId ? { kind: 'list', listId: action.payload.listId } : undefined,
          todoId: action.undoData.id,
        };
      }
      return action.payload.listId
        ? { nav: { kind: 'list', listId: action.payload.listId } }
        : null;
    case 'update_todo':
      return {
        nav: action.payload.patch.listId
          ? { kind: 'list', listId: action.payload.patch.listId }
          : undefined,
        todoId: action.payload.todoId,
      };
    case 'duplicate_todo': {
      const createdId =
        action.undoData?.type === 'remove_created_todo'
          ? action.undoData.id
          : action.undoData?.type === 'remove_created_todos'
          ? action.undoData.ids[0]
          : undefined;
      return {
        nav: action.payload.listId ? { kind: 'list', listId: action.payload.listId } : undefined,
        todoId: createdId,
      };
    }
    case 'add_todo_list':
      if (action.undoData?.type === 'remove_created_todo_list') {
        return { nav: { kind: 'list', listId: action.undoData.id } };
      }
      return null;
    case 'update_todo_list':
      return { nav: { kind: 'list', listId: action.payload.listId } };
    case 'complete_todo':
      return { nav: { kind: 'completed' } };
    case 'uncomplete_todo':
      return { todoId: action.payload.todoId };
    case 'focus_todo':
      return {
        nav:
          action.payload.navKind === 'completed'
            ? { kind: 'completed' }
            : action.payload.navKind === 'list' && action.payload.listId
            ? { kind: 'list', listId: action.payload.listId }
            : action.payload.navKind === 'smart' && action.payload.smartView
            ? { kind: 'smart', smartView: action.payload.smartView }
            : undefined,
        todoId: action.payload.todoId,
      };
    default:
      return null;
  }
}

const SMART_VIEW_LABELS: Record<TodoSmartView, string> = {
  today: '今天',
  scheduled: '计划',
  all: '全部',
  flagged: '旗标',
};

const PRIORITY_LABELS: Record<TodoPriority, string> = {
  none: '无',
  low: '低',
  medium: '中',
  high: '高',
};

const REPEAT_LABELS: Record<TodoRepeat, string> = {
  none: '不重复',
  daily: '每天',
  weekdays: '工作日',
  weekly: '每周',
  monthly: '每月',
  yearly: '每年',
};

export const AiTodoActionCards: React.FC<AiTodoActionCardsProps> = ({
  action,
  todoLists,
  isDark,
  isPending,
  inputCls,
  mutedText,
  t,
  onUpdate,
}) => {
  const listNameOf = (id?: string) =>
    (id && todoLists.find((l) => l.id === id)?.name) || id || '';

  if (action.kind === 'batch_delete_todos') {
    const { items, reason } = action.payload;
    const selectedCount = items.filter((it) => it.selected).length;
    return (
      <div
        className={`space-y-2 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
          isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
        }`}
      >
        {reason && <div className={`text-[11.5px] ${mutedText}`}>{reason}</div>}
        <div className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
          {t.aiAssistantBatchDeleteTodosHint.replace('{count}', String(selectedCount))}
        </div>
        <div className="max-h-40 space-y-1 overflow-y-auto">
          {items.map((it) => (
            <label key={it.todoId} className="flex items-center gap-2 text-[12px] cursor-pointer">
              <input
                type="checkbox"
                disabled={!isPending}
                checked={it.selected}
                onChange={() =>
                  onUpdate({
                    ...action,
                    payload: {
                      ...action.payload,
                      items: items.map((row) =>
                        row.todoId === it.todoId ? { ...row, selected: !row.selected } : row
                      ),
                    },
                  })
                }
              />
              <span className="min-w-0 flex-1 truncate font-medium">{it.title}</span>
              {it.dueDate && (
                <span className={`shrink-0 text-[11px] tabular-nums ${mutedText}`}>
                  {it.dueDate}
                  {it.dueTime ? ` ${it.dueTime}` : ''}
                </span>
              )}
              {it.childCount && it.childCount > 0 ? (
                <span className={`shrink-0 text-[10.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
                  +{it.childCount}
                </span>
              ) : null}
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'reschedule_todos') {
    const { items, reason } = action.payload;
    return (
      <div
        className={`space-y-2 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
          isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f5f5f7] text-[#1d1d1f]'
        }`}
      >
        {reason && <div className={`text-[11.5px] ${mutedText}`}>{reason}</div>}
        <div className="max-h-48 space-y-1.5 overflow-y-auto">
          {items.map((it) => {
            const origSchedule = it.originalDueDate
              ? `${it.originalDueDate}${it.originalDueTime ? ` ${it.originalDueTime}` : ''}`
              : '无日期';
            const nextSchedule =
              'dueDate' in it
                ? it.dueDate
                  ? `${it.dueDate}${it.dueTime ? ` ${it.dueTime}` : ''}`
                  : '清除日期'
                : 'dueTime' in it
                ? it.dueTime || '清除时间'
                : '';
            return (
              <label
                key={it.todoId}
                className={`flex items-start gap-2 rounded-[7px] px-2 py-1.5 text-[12px] cursor-pointer ${
                  isDark ? 'bg-white/[0.04]' : 'bg-white/80'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={it.selected}
                  className="mt-0.5"
                  onChange={() =>
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        items: items.map((row) =>
                          row.todoId === it.todoId ? { ...row, selected: !row.selected } : row
                        ),
                      },
                    })
                  }
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="truncate font-medium">{it.title}</div>
                  <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums ${mutedText}`}>
                    {nextSchedule && (
                      <span>
                        {origSchedule} → <span className={isDark ? 'text-[#66b2ff]' : 'text-[#007aff]'}>{nextSchedule}</span>
                      </span>
                    )}
                    {it.listId && (
                      <span>清单 → {listNameOf(it.listId)}</span>
                    )}
                    {it.priority && (
                      <span>优先级 → {PRIORITY_LABELS[it.priority]}</span>
                    )}
                    {it.flagged !== undefined && (
                      <span>星标 → {it.flagged ? '开启' : '关闭'}</span>
                    )}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  if (action.kind === 'duplicate_todo') {
    return (
      <div className="space-y-2">
        <div className={`text-[11.5px] ${mutedText}`}>
          {t.aiAssistantDuplicateTodoSource.replace('{title}', action.payload.originalTitle)}
          {action.payload.childCount && action.payload.childCount > 0
            ? `（含 ${action.payload.childCount} 个子任务）`
            : ''}
        </div>
        <input
          type="text"
          disabled={!isPending}
          value={action.payload.title}
          onChange={(e) =>
            onUpdate({
              ...action,
              payload: { ...action.payload, title: e.target.value },
            })
          }
          className={`w-full font-medium ${inputCls}`}
        />
        <div className="flex flex-wrap items-center gap-2">
          <MacSelect
            disabled={!isPending}
            value={action.payload.listId ?? todoLists[0]?.id ?? ''}
            dark={isDark}
            size="sm"
            variant="bordered"
            options={todoLists.map((l) => ({ value: l.id, label: l.name }))}
            onChange={(listId) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, listId },
              })
            }
          />
          <MacDatePicker
            disabled={!isPending}
            clearable
            value={action.payload.dueDate ?? ''}
            dark={isDark}
            size="sm"
            variant="bordered"
            onChange={(dueDate) =>
              onUpdate({
                ...action,
                payload: {
                  ...action.payload,
                  dueDate: dueDate || undefined,
                  dueTime: dueDate ? action.payload.dueTime : undefined,
                },
              })
            }
          />
          {action.payload.dueDate && (
            <MacTimePicker
              disabled={!isPending}
              clearable
              value={action.payload.dueTime ?? ''}
              dark={isDark}
              size="sm"
              variant="bordered"
              onChange={(dueTime) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, dueTime: dueTime || undefined },
                })
              }
            />
          )}
        </div>
      </div>
    );
  }

  if (action.kind === 'reorder_todos') {
    return (
      <div
        className={`space-y-1 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
          isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f5f5f7] text-[#1d1d1f]'
        }`}
      >
        <div className="font-medium">
          将「{action.payload.fromTitle}」移动到「{action.payload.toTitle}」的位置
        </div>
        {action.payload.reason && <div className={`text-[11.5px] ${mutedText}`}>{action.payload.reason}</div>}
      </div>
    );
  }

  if (action.kind === 'focus_todo') {
    const targetParts: string[] = [];
    if (action.payload.navKind === 'completed') targetParts.push('已完成');
    else if (action.payload.navKind === 'list') targetParts.push(`清单「${action.payload.listName || listNameOf(action.payload.listId)}」`);
    else if (action.payload.navKind === 'smart' && action.payload.smartView) {
      targetParts.push(`智能视图「${SMART_VIEW_LABELS[action.payload.smartView]}」`);
    }
    if (action.payload.todoTitle) targetParts.push(`定位「${action.payload.todoTitle}」`);
    if (action.payload.searchQuery) targetParts.push(`搜索「${action.payload.searchQuery}」`);
    return (
      <div
        className={`rounded-[8px] px-2.5 py-2 text-[12.5px] ${
          isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f5f5f7] text-[#1d1d1f]'
        }`}
      >
        打开提醒事项：{targetParts.join(' · ') || '默认视图'}
      </div>
    );
  }

  if (action.kind === 'update_todo_widget') {
    return (
      <div className="space-y-2">
        <div className={`text-[11.5px] ${mutedText}`}>
          小组件：{action.payload.refId}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MacSelect<'smart' | 'list'>
            disabled={!isPending}
            value={action.payload.filterMode}
            dark={isDark}
            size="sm"
            variant="bordered"
            options={[
              { value: 'smart', label: '智能视图' },
              { value: 'list', label: '指定清单' },
            ]}
            onChange={(filterMode) =>
              onUpdate({
                ...action,
                payload:
                  filterMode === 'list'
                    ? {
                        ...action.payload,
                        filterMode: 'list',
                        listId: action.payload.listId ?? todoLists[0]?.id,
                        listName: listNameOf(action.payload.listId ?? todoLists[0]?.id),
                      }
                    : {
                        ...action.payload,
                        filterMode: 'smart',
                        smartView: action.payload.smartView ?? 'all',
                        listId: undefined,
                        listName: undefined,
                      },
              })
            }
          />
          {action.payload.filterMode === 'smart' ? (
            <MacSelect<TodoSmartView>
              disabled={!isPending}
              value={action.payload.smartView ?? 'all'}
              dark={isDark}
              size="sm"
              variant="bordered"
              options={[
                { value: 'today', label: '今天' },
                { value: 'scheduled', label: '计划' },
                { value: 'all', label: '全部' },
                { value: 'flagged', label: '旗标' },
              ]}
              onChange={(smartView) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, smartView },
                })
              }
            />
          ) : (
            <MacSelect
              disabled={!isPending}
              value={action.payload.listId ?? todoLists[0]?.id ?? ''}
              dark={isDark}
              size="sm"
              variant="bordered"
              options={todoLists.map((l) => ({ value: l.id, label: l.name }))}
              onChange={(listId) =>
                onUpdate({
                  ...action,
                  payload: {
                    ...action.payload,
                    listId,
                    listName: listNameOf(listId),
                  },
                })
              }
            />
          )}
        </div>
      </div>
    );
  }

  return null;
};

export const TodoBatchSummaryBadges: React.FC<{
  dateShiftDays?: number;
  patch: {
    listId?: string;
    dueDate?: string | null;
    dueTime?: string | null;
    priority?: TodoPriority;
    flagged?: boolean;
    repeat?: TodoRepeat;
    icon?: string | null;
    color?: string | null;
  };
  todoLists: TodoList[];
}> = ({ dateShiftDays, patch, todoLists }) => (
  <>
    {dateShiftDays !== undefined && dateShiftDays !== 0 && (
      <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        <Check className="h-3 w-3" />
        日期平移 → {dateShiftDays > 0 ? `顺延 ${dateShiftDays} 天` : `提前 ${Math.abs(dateShiftDays)} 天`}
      </span>
    )}
    {patch.listId !== undefined && (
      <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        清单 → {todoLists.find((l) => l.id === patch.listId)?.name ?? patch.listId}
      </span>
    )}
    {'dueDate' in patch && (
      <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        日期 → {patch.dueDate || '清除'}
      </span>
    )}
    {'dueTime' in patch && (
      <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        时间 → {patch.dueTime || '清除'}
      </span>
    )}
    {patch.priority !== undefined && (
      <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        优先级 → {PRIORITY_LABELS[patch.priority]}
      </span>
    )}
    {patch.flagged !== undefined && (
      <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        <Flag className="h-2.5 w-2.5" />
        星标 → {patch.flagged ? '开启' : '关闭'}
      </span>
    )}
    {patch.repeat !== undefined && (
      <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        <Repeat className="h-2.5 w-2.5" />
        重复 → {REPEAT_LABELS[patch.repeat]}
      </span>
    )}
    {'icon' in patch && (
      <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        图标 →{' '}
        {patch.icon && TODO_LIST_ICONS.includes(patch.icon as (typeof TODO_LIST_ICONS)[number]) ? (
          <TodoListGlyph icon={patch.icon as (typeof TODO_LIST_ICONS)[number]} className="h-3 w-3" />
        ) : (
          '清除'
        )}
      </span>
    )}
    {'color' in patch && (
      <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
        颜色 →{' '}
        {patch.color &&
        (APPLE_REMINDERS_COLORS.some((c) => c.hex.toLowerCase() === patch.color?.toLowerCase()) ||
          /^#[0-9a-fA-F]{6}$/.test(patch.color)) ? (
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: patch.color }}
          />
        ) : (
          '清除'
        )}
      </span>
    )}
  </>
);
