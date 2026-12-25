import React from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  FileText,
  Flame,
  Flag,
  ListTodo,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { isDeleteProposedAction, type AiProposedAction } from '../../engine/aiTools';
import type { CalendarGroup, HabitTimeframe, TodoList, TodoPriority } from '../../types';
import { useT } from '../../i18n';

interface AiActionCardProps {
  action: AiProposedAction;
  calendars: CalendarGroup[];
  todoLists: TodoList[];
  isDark: boolean;
  onUpdate: (next: AiProposedAction) => void;
  onConfirm: (actionId: string) => void;
  onCancel: (actionId: string) => void;
  onUndo: (actionId: string) => void;
}

export const AiActionCard: React.FC<AiActionCardProps> = ({
  action,
  calendars,
  todoLists,
  isDark,
  onUpdate,
  onConfirm,
  onCancel,
  onUndo,
}) => {
  const t = useT();
  const isPending = action.status === 'pending';
  const isConfirmed = action.status === 'confirmed';
  const isCancelled = action.status === 'cancelled';
  const isFailed = action.status === 'failed';
  const isReverted = action.status === 'reverted';
  const isDelete = isDeleteProposedAction(action);

  const cardBg = isDelete
    ? isDark
      ? 'bg-[#23191a] border-[#ff453a]/28'
      : 'bg-[#fffafa] border-[#ff3b30]/22 shadow-[0_1px_3px_rgba(255,59,48,0.06)]'
    : isDark
    ? 'bg-[#1e1e21] border-white/[0.09]'
    : 'bg-white border-black/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.03)]';

  const inputCls = isDark
    ? 'rounded-[8px] border border-white/[0.09] bg-white/[0.05] px-2.5 py-1.5 text-[12.5px] text-white/95 outline-none focus:border-white/28 disabled:opacity-60'
    : 'rounded-[8px] border border-black/[0.07] bg-[#f7f7f8] px-2.5 py-1.5 text-[12.5px] text-[#1d1d1f] outline-none focus:border-[#1d1d1f]/35 focus:bg-white disabled:opacity-60';

  const confirmBtnCls = isDelete
    ? 'bg-[#ff3b30] text-white hover:bg-[#e03127]'
    : isDark
    ? 'bg-[#f5f5f7] text-[#1d1d1f] hover:opacity-90'
    : 'bg-[#1d1d1f] text-white hover:bg-[#323234]';

  const selectCls = `${inputCls} cursor-pointer`;
  const mutedText = isDark ? 'text-white/55' : 'text-[#6e6e73]';

  const meta = (() => {
    switch (action.kind) {
      case 'add_calendar_event':
        return {
          label: t.aiAssistantActionCalendar,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/18 text-[#ff6961]' : 'bg-[#ff3b30]/10 text-[#ff3b30]',
        };
      case 'add_todo':
        return {
          label: t.aiAssistantActionTodo,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'complete_todo':
        return {
          label: t.aiAssistantActionCompleteTodo,
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#30d158]/18 text-[#30d158]' : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'uncomplete_todo':
        return {
          label: t.aiAssistantActionUncompleteTodo,
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'add_note':
        return {
          label: t.aiAssistantActionNote,
          icon: <FileText className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#b27b00]',
        };
      case 'add_habit':
      case 'checkin_habit':
        return {
          label:
            action.kind === 'add_habit'
              ? t.aiAssistantActionHabit
              : t.aiAssistantActionCheckinHabit,
          icon: <Flame className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#c96a00]',
        };
      case 'uncheckin_habit':
        return {
          label: t.aiAssistantActionUncheckinHabit,
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/16 text-[#ffb340]' : 'bg-[#ff9500]/10 text-[#b25e00]',
        };
      case 'delete_todo':
        return {
          label: t.aiAssistantActionDeleteTodo,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'delete_habit':
        return {
          label: t.aiAssistantActionDeleteHabit,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'delete_note':
        return {
          label: t.aiAssistantActionDeleteNote,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'delete_calendar_event':
        return {
          label: t.aiAssistantActionDeleteCalendar,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'add_countdown':
        return {
          label: t.aiAssistantActionAddCountdown,
          icon: <Timer className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'update_countdown':
        return {
          label: t.aiAssistantActionUpdateCountdown,
          icon: <Timer className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#af52de]/20 text-[#da8fff]' : 'bg-[#af52de]/12 text-[#8944ab]',
        };
      case 'delete_countdown':
        return {
          label: t.aiAssistantActionDeleteCountdown,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
    }
  })();

  return (
    <div
      className={`rounded-[14px] border p-3 transition ${cardBg} ${
        isCancelled || isReverted ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${meta.badgeColor}`}
        >
          {meta.icon}
          <span>{meta.label}</span>
        </span>

        {isConfirmed && (
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 text-[11.5px] font-semibold ${
                isDelete ? 'text-[#ff453a]' : 'text-[#34c759]'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              {isDelete ? t.aiAssistantDeleted : t.aiAssistantConfirmed}
            </span>
            {action.undoData && (
              <button
                type="button"
                onClick={() => onUndo(action.id)}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                  isDark
                    ? 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
                    : 'bg-black/[0.06] text-[#1d1d1f] hover:bg-black/[0.1]'
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.aiAssistantUndo}</span>
              </button>
            )}
          </div>
        )}
        {isReverted && (
          <span className={`inline-flex items-center gap-1 text-[11.5px] font-medium ${mutedText}`}>
            <RotateCcw className="h-3 w-3" />
            <span>{t.aiAssistantReverted}</span>
          </span>
        )}
        {isCancelled && (
          <span className={`text-[11.5px] font-medium ${mutedText}`}>{t.aiAssistantCancelled}</span>
        )}
        {isFailed && (
          <span className="text-[11.5px] font-medium text-[#ff453a]">
            {action.errorMessage || t.aiAssistantFailed}
          </span>
        )}
      </div>

      {action.kind === 'add_calendar_event' && (
        <div className="space-y-2">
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

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              disabled={!isPending}
              value={action.payload.startDate}
              onChange={(e) => {
                const startDate = e.target.value;
                const endDate =
                  action.payload.endDate < startDate ? startDate : action.payload.endDate;
                onUpdate({
                  ...action,
                  payload: { ...action.payload, startDate, endDate },
                });
              }}
              className={inputCls}
            />
            <select
              disabled={!isPending}
              value={action.payload.calendarId}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, calendarId: e.target.value },
                })
              }
              className={selectCls}
            >
              {calendars.map((c) => (
                <option key={c.id} value={c.id} className="text-black">
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className={`inline-flex items-center gap-1.5 text-[12px] cursor-pointer select-none ${mutedText}`}>
              <input
                type="checkbox"
                disabled={!isPending}
                checked={action.payload.allDay}
                onChange={(e) =>
                  onUpdate({
                    ...action,
                    payload: { ...action.payload, allDay: e.target.checked },
                  })
                }
                className="accent-[#007aff]"
              />
              <span>{t.aiAssistantAllDay}</span>
            </label>

            {!action.payload.allDay && (
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  disabled={!isPending}
                  value={action.payload.startTime}
                  onChange={(e) =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, startTime: e.target.value },
                    })
                  }
                  className={inputCls}
                />
                <span className={`text-[12px] ${mutedText}`}>-</span>
                <input
                  type="time"
                  disabled={!isPending}
                  value={action.payload.endTime}
                  onChange={(e) =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, endTime: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>
            )}
          </div>

          {(isPending || action.payload.notes) && (
            <input
              type="text"
              disabled={!isPending}
              value={action.payload.notes}
              placeholder={t.aiAssistantNotesPlaceholder}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, notes: e.target.value },
                })
              }
              className={`w-full ${inputCls}`}
            />
          )}
        </div>
      )}

      {action.kind === 'add_todo' && (
        <div className="space-y-2">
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

          <div className="grid grid-cols-2 gap-2">
            <select
              disabled={!isPending}
              value={action.payload.listId}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, listId: e.target.value },
                })
              }
              className={selectCls}
            >
              {todoLists.map((l) => (
                <option key={l.id} value={l.id} className="text-black">
                  {l.name}
                </option>
              ))}
            </select>

            <select
              disabled={!isPending}
              value={action.payload.priority}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, priority: e.target.value as TodoPriority },
                })
              }
              className={selectCls}
            >
              <option value="none" className="text-black">
                {t.aiAssistantPriority}: {t.aiAssistantPriorityNone}
              </option>
              <option value="low" className="text-black">
                {t.aiAssistantPriority}: {t.aiAssistantPriorityLow}
              </option>
              <option value="medium" className="text-black">
                {t.aiAssistantPriority}: {t.aiAssistantPriorityMedium}
              </option>
              <option value="high" className="text-black">
                {t.aiAssistantPriority}: {t.aiAssistantPriorityHigh}
              </option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              disabled={!isPending}
              value={action.payload.dueDate}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: {
                    ...action.payload,
                    dueDate: e.target.value,
                    dueTime: e.target.value ? action.payload.dueTime : '',
                  },
                })
              }
              className={inputCls}
            />
            {action.payload.dueDate && (
              <input
                type="time"
                disabled={!isPending}
                value={action.payload.dueTime}
                onChange={(e) =>
                  onUpdate({
                    ...action,
                    payload: { ...action.payload, dueTime: e.target.value },
                  })
                }
                className={inputCls}
              />
            )}
            <button
              type="button"
              disabled={!isPending}
              onClick={() =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, flagged: !action.payload.flagged },
                })
              }
              className={`inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-1.5 text-[12px] font-medium transition cursor-pointer disabled:opacity-60 ${
                action.payload.flagged
                  ? 'border-[#ff9500]/40 bg-[#ff9500]/15 text-[#ff9500]'
                  : isDark
                  ? 'border-white/12 bg-white/[0.04] text-white/60'
                  : 'border-black/10 bg-[#f7f7f9] text-[#6e6e73]'
              }`}
            >
              <Flag className="h-3 w-3" />
              <span>{t.aiAssistantFlagged}</span>
            </button>
          </div>

          {(isPending || action.payload.text) && (
            <input
              type="text"
              disabled={!isPending}
              value={action.payload.text}
              placeholder={t.aiAssistantNotesPlaceholder}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, text: e.target.value },
                })
              }
              className={`w-full ${inputCls}`}
            />
          )}
        </div>
      )}

      {action.kind === 'complete_todo' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
            isDark ? 'bg-white/[0.05] text-white/90' : 'bg-[#f5f5f7] text-[#1d1d1f]'
          }`}
        >
          {action.payload.title}
        </div>
      )}

      {action.kind === 'add_note' && (
        <textarea
          rows={3}
          disabled={!isPending}
          value={action.payload.text}
          onChange={(e) =>
            onUpdate({
              ...action,
              payload: { ...action.payload, text: e.target.value },
            })
          }
          className={`w-full resize-none leading-relaxed ${inputCls}`}
        />
      )}

      {action.kind === 'add_habit' && (
        <div className="space-y-2">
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
          <select
            disabled={!isPending}
            value={action.payload.timeframe}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, timeframe: e.target.value as HabitTimeframe },
              })
            }
            className={`w-full ${selectCls}`}
          >
            <option value="day" className="text-black">
              按天重复
            </option>
            <option value="week" className="text-black">
              按周重复
            </option>
            <option value="month" className="text-black">
              按月重复
            </option>
          </select>
          <input
            type="text"
            disabled={!isPending}
            value={action.payload.description}
            placeholder={t.aiAssistantNotesPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, description: e.target.value },
              })
            }
            className={`w-full ${inputCls}`}
          />
        </div>
      )}

      {(action.kind === 'checkin_habit' || action.kind === 'uncheckin_habit') && (
        <div className="flex items-center justify-between gap-2">
          <span
            className={`truncate text-[13px] font-medium ${
              isDark ? 'text-white/92' : 'text-[#1d1d1f]'
            }`}
          >
            {action.payload.habitTitle}
          </span>
          <input
            type="date"
            disabled={!isPending}
            value={action.payload.dateKey}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, dateKey: e.target.value },
              })
            }
            className={inputCls}
          />
        </div>
      )}

      {action.kind === 'uncomplete_todo' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
            isDark ? 'bg-white/[0.05] text-white/90' : 'bg-[#f5f5f7] text-[#1d1d1f]'
          }`}
        >
          {action.payload.title}
        </div>
      )}

      {action.kind === 'delete_todo' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
            }`}
          >
            <div>{action.payload.title}</div>
            {action.payload.dueDate && (
              <div className={`mt-0.5 text-[11.5px] font-normal tabular-nums ${mutedText}`}>
                {action.payload.dueDate}
                {action.payload.dueTime ? ` ${action.payload.dueTime}` : ''}
              </div>
            )}
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
              {action.payload.childCount && action.payload.childCount > 0
                ? t.aiAssistantDeleteWithChildrenHint.replace(
                    '{count}',
                    String(action.payload.childCount)
                  )
                : t.aiAssistantDeleteHint}
            </p>
          )}
        </div>
      )}

      {action.kind === 'delete_habit' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
            }`}
          >
            {action.payload.title}
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
              {t.aiAssistantDeleteHint}
            </p>
          )}
        </div>
      )}

      {action.kind === 'delete_note' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap break-words ${
              isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
            }`}
          >
            {action.payload.preview}
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
              {t.aiAssistantDeleteHint}
            </p>
          )}
        </div>
      )}

      {action.kind === 'delete_calendar_event' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
            }`}
          >
            <div>{action.payload.title}</div>
            <div className={`mt-0.5 text-[11.5px] font-normal tabular-nums ${mutedText}`}>
              {action.payload.startDate}
              {action.payload.endDate && action.payload.endDate !== action.payload.startDate
                ? ` ~ ${action.payload.endDate}`
                : ''}
              {!action.payload.allDay && action.payload.startTime
                ? ` · ${action.payload.startTime}${
                    action.payload.endTime ? `-${action.payload.endTime}` : ''
                  }`
                : ` · ${t.aiAssistantAllDay}`}
            </div>
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
              {t.aiAssistantDeleteHint}
            </p>
          )}
        </div>
      )}

      {(action.kind === 'add_countdown' || action.kind === 'update_countdown') && (() => {
        const patchCountdown = (
          patch: Partial<{
            title: string;
            targetDate: string;
            durationSec: number;
            accentColor: string;
          }>
        ) => {
          if (action.kind === 'add_countdown') {
            onUpdate({ ...action, payload: { ...action.payload, ...patch } });
          } else {
            onUpdate({ ...action, payload: { ...action.payload, ...patch } });
          }
        };
        return (
          <div className="space-y-2">
            <input
              type="text"
              disabled={!isPending}
              value={action.payload.title}
              onChange={(e) => patchCountdown({ title: e.target.value })}
              className={`w-full font-medium ${inputCls}`}
            />

            <div className="grid grid-cols-2 gap-2">
              {action.kind === 'add_countdown' ? (
                <select
                  disabled={!isPending}
                  value={action.payload.mode}
                  onChange={(e) =>
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        mode: e.target.value === 'timer' ? 'timer' : 'date',
                      },
                    })
                  }
                  className={selectCls}
                >
                  <option value="date" className="text-black">
                    {t.aiAssistantCountdownDate}
                  </option>
                  <option value="timer" className="text-black">
                    {t.aiAssistantCountdownTimer}
                  </option>
                </select>
              ) : (
                <div
                  className={`flex items-center rounded-[8px] border px-2.5 py-1.5 text-[12px] ${
                    isDark
                      ? 'border-white/[0.08] bg-white/[0.04] text-white/70'
                      : 'border-black/[0.06] bg-[#f7f7f8] text-[#6e6e73]'
                  }`}
                >
                  {action.payload.mode === 'date'
                    ? t.aiAssistantCountdownDate
                    : t.aiAssistantCountdownTimer}
                </div>
              )}

              {action.payload.mode === 'date' ? (
                <input
                  type="date"
                  disabled={!isPending}
                  value={action.payload.targetDate}
                  onChange={(e) => patchCountdown({ targetDate: e.target.value })}
                  className={inputCls}
                />
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    disabled={!isPending}
                    value={Math.max(1, Math.round(action.payload.durationSec / 60))}
                    onChange={(e) => {
                      const mins = Math.max(1, Math.min(1440, Number(e.target.value) || 25));
                      patchCountdown({ durationSec: mins * 60 });
                    }}
                    className={`w-full tabular-nums ${inputCls}`}
                  />
                  <span className={`shrink-0 text-[12px] ${mutedText}`}>
                    {t.aiAssistantCountdownDurationMin}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className={`text-[11.5px] ${mutedText}`}>{t.aiAssistantCountdownColor}</span>
              {['#007aff', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#ff2d55'].map((c) => {
                const selected = action.payload.accentColor.toLowerCase() === c;
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={!isPending}
                    onClick={() => patchCountdown({ accentColor: c })}
                    className={`h-4 w-4 rounded-full transition cursor-pointer disabled:cursor-default ${
                      selected ? 'ring-2 ring-offset-1 ring-[#007aff]' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                );
              })}
            </div>
          </div>
        );
      })()}

      {action.kind === 'delete_countdown' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
            }`}
          >
            <div>{action.payload.title}</div>
            <div className={`mt-0.5 text-[11.5px] font-normal tabular-nums ${mutedText}`}>
              {action.payload.mode === 'date'
                ? action.payload.targetDate || t.aiAssistantCountdownDate
                : `${Math.max(1, Math.round((action.payload.durationSec ?? 1500) / 60))} ${t.aiAssistantCountdownDurationMin}`}
            </div>
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
              {t.aiAssistantDeleteHint}
            </p>
          )}
        </div>
      )}

      {isPending && (
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onCancel(action.id)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
              isDark
                ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.09]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
            <span>{t.aiAssistantCancel}</span>
          </button>
          <button
            type="button"
            onClick={() => onConfirm(action.id)}
            className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${confirmBtnCls}`}
          >
            {isDelete ? <Trash2 className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
            <span>{isDelete ? t.aiAssistantConfirmDelete : t.aiAssistantConfirm}</span>
          </button>
        </div>
      )}
    </div>
  );
};
