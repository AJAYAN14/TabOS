import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  FileText,
  Flame,
  Flag,
  FolderPlus,
  Globe,
  ListTodo,
  RotateCcw,
  ShieldCheck,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  isDeleteProposedAction,
  matchPresetBookmarkMeta,
  resolvePresetBookmarkIconSrc,
  stripEmojiFromText,
  type AiProposedAction,
} from '../../engine/aiTools';
import {
  fetchSiteMetadata,
  getFaviconUrl,
  isDomainLikeTitle,
  isFullBleedSvgIcon,
  isSafeHttpLikeUrl,
} from '../../platform/browser';
import type { CalendarGroup, HabitTimeframe, TodoList, TodoPriority } from '../../types';
import { useT } from '../../i18n';

const BookmarkActionPreview: React.FC<{
  title: string;
  url: string;
  previewType: 'icon' | 'text';
  iconFit?: 'cover' | 'contain';
  icon?: string;
  iconBg?: string;
  background: string;
  size?: 'md' | 'sm';
}> = ({ title, url, previewType, iconFit, icon, iconBg, background, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [url, icon, previewType]);

  const resolvedLocalIcon = resolvePresetBookmarkIconSrc(icon);
  const src =
    previewType === 'icon'
      ? resolvedLocalIcon || (isSafeHttpLikeUrl(url) ? getFaviconUrl(url) : '')
      : '';
  const showLetter = previewType === 'text' || imgFailed || !src;
  const isCover = iconFit ? iconFit === 'cover' : Boolean(icon);
  const fullBleedSvg = !showLetter && isFullBleedSvgIcon(icon);
  const bg = showLetter
    ? background || '#007aff'
    : fullBleedSvg || isCover
    ? 'transparent'
    : iconBg || '#ffffff';
  const letter = (title || url || '?').trim().slice(0, 1).toUpperCase();
  const isSmall = size === 'sm';

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-black/[0.08] ${
        isSmall ? 'h-6 w-6 rounded-[6px]' : 'h-11 w-11 rounded-[11px]'
      }`}
      style={{ backgroundColor: bg }}
    >
      {showLetter ? (
        <span
          className={`font-semibold text-white select-none ${
            isSmall ? 'text-[11px]' : 'text-[18px]'
          }`}
        >
          {letter}
        </span>
      ) : (
        <img
          src={src}
          alt={title}
          onError={() => setImgFailed(true)}
          className={isCover ? 'h-full w-full object-cover' : 'h-[62%] w-[62%] object-contain'}
        />
      )}
    </div>
  );
};

const BookmarkFetchTitleButton: React.FC<{
  url: string;
  disabled: boolean;
  isDark: boolean;
  onFetched: (meta: { title?: string; icon?: string }) => void;
}> = ({ url, disabled, isDark, onFetched }) => {
  const t = useT();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const handleFetch = async () => {
    if (loading || disabled || !isSafeHttpLikeUrl(url)) return;
    setLoading(true);
    setFailed(false);
    try {
      const meta = await fetchSiteMetadata(url, {
        requestPermissionIfNeeded: true,
        timeoutMs: 5000,
      });
      const cleanTitle = meta.title ? stripEmojiFromText(meta.title) : '';
      const validTitle = cleanTitle && !isDomainLikeTitle(cleanTitle, url) ? cleanTitle : undefined;
      if (validTitle || meta.icon) {
        onFetched({ title: validTitle, icon: meta.icon });
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        disabled={disabled || loading || !isSafeHttpLikeUrl(url)}
        onClick={handleFetch}
        className={`shrink-0 rounded-[8px] border px-2 py-1.5 text-[11.5px] font-medium transition cursor-pointer disabled:opacity-50 ${
          isDark
            ? 'border-white/[0.1] bg-white/[0.06] text-white/82 hover:bg-white/[0.12]'
            : 'border-black/[0.08] bg-[#f7f7f8] text-[#1d1d1f] hover:bg-black/[0.07]'
        }`}
      >
        {loading ? t.aiAssistantBookmarkFetchingMeta : t.aiAssistantBookmarkFetchMeta}
      </button>
      {failed && (
        <span className={`mt-1 text-[10.5px] ${isDark ? 'text-[#ffd60a]' : 'text-[#b27b00]'}`}>
          {t.aiAssistantBookmarkFetchMetaFailed}
        </span>
      )}
    </div>
  );
};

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
      case 'add_bookmark':
        return {
          label: t.aiAssistantActionAddBookmark,
          icon: <Globe className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'delete_bookmark':
        return {
          label: t.aiAssistantActionDeleteBookmark,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'create_bookmark_folder':
        return {
          label: t.aiAssistantActionCreateBookmarkFolder,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'request_browser_permission':
        return {
          label: t.aiAssistantActionRequestPermission,
          icon: <ShieldCheck className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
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
              {action.kind === 'request_browser_permission'
                ? t.aiAssistantPermissionConfirmed
                : isDelete
                ? t.aiAssistantDeleted
                : t.aiAssistantConfirmed}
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

      {action.kind === 'add_bookmark' && (
        <div className="space-y-2">
          <div className="flex items-start gap-2.5">
            <BookmarkActionPreview
              title={action.payload.title}
              url={action.payload.url}
              previewType={action.payload.previewType}
              iconFit={action.payload.iconFit}
              icon={action.payload.icon}
              iconBg={action.payload.iconBg}
              background={action.payload.background}
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-start gap-1.5">
                <input
                  type="text"
                  disabled={!isPending}
                  value={action.payload.title}
                  placeholder={t.aiAssistantBookmarkTitlePlaceholder}
                  onChange={(e) =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, title: e.target.value },
                    })
                  }
                  className={`min-w-0 flex-1 font-medium ${inputCls}`}
                />
                {isPending && (
                  <BookmarkFetchTitleButton
                    url={action.payload.url}
                    disabled={!isPending}
                    isDark={isDark}
                    onFetched={(meta) =>
                      onUpdate({
                        ...action,
                        payload: {
                          ...action.payload,
                          ...(meta.title ? { title: meta.title } : {}),
                          ...(meta.icon && !action.payload.icon ? { icon: meta.icon } : {}),
                          needsSitePermission: undefined,
                        },
                      })
                    }
                  />
                )}
              </div>
              <input
                type="text"
                disabled={!isPending}
                value={action.payload.url}
                placeholder={t.aiAssistantBookmarkUrlPlaceholder}
                onChange={(e) => {
                  const nextUrl = e.target.value;
                  if (isSafeHttpLikeUrl(nextUrl)) {
                    const matched = matchPresetBookmarkMeta(nextUrl);
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        url: nextUrl,
                        icon: matched.icon,
                        iconBg: matched.iconBg,
                        duplicateLocation: undefined,
                        needsSitePermission: undefined,
                      },
                    });
                  } else {
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        url: nextUrl,
                        icon: undefined,
                        iconBg: undefined,
                        duplicateLocation: undefined,
                        needsSitePermission: undefined,
                      },
                    });
                  }
                }}
                className={`w-full text-[12px] ${inputCls}`}
              />
            </div>
          </div>

          <div
            className={`grid gap-2 ${
              action.payload.previewType === 'icon' ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <select
              disabled={!isPending}
              aria-label={t.aiAssistantBookmarkTarget}
              value={action.payload.target}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: {
                    ...action.payload,
                    target: e.target.value === 'dock' ? 'dock' : 'desktop',
                  },
                })
              }
              className={selectCls}
            >
              <option value="desktop" className="text-black">
                {t.aiAssistantBookmarkTargetDesktop}
              </option>
              <option value="dock" className="text-black">
                {t.aiAssistantBookmarkTargetDock}
              </option>
            </select>

            <select
              disabled={!isPending}
              aria-label={t.aiAssistantBookmarkIconMode}
              value={action.payload.previewType}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: {
                    ...action.payload,
                    previewType: e.target.value === 'text' ? 'text' : 'icon',
                  },
                })
              }
              className={selectCls}
            >
              <option value="icon" className="text-black">
                {t.aiAssistantBookmarkIconAuto}
              </option>
              <option value="text" className="text-black">
                {t.aiAssistantBookmarkIconText}
              </option>
            </select>

            {action.payload.previewType === 'icon' && (
              <select
                disabled={!isPending}
                aria-label="Icon fit"
                value={action.payload.iconFit === 'contain' ? 'contain' : 'cover'}
                onChange={(e) =>
                  onUpdate({
                    ...action,
                    payload: {
                      ...action.payload,
                      iconFit: e.target.value === 'contain' ? 'contain' : 'cover',
                    },
                  })
                }
                className={selectCls}
              >
                <option value="cover" className="text-black">
                  {t.aiAssistantBookmarkIconFitCover}
                </option>
                <option value="contain" className="text-black">
                  {t.aiAssistantBookmarkIconFitContain}
                </option>
              </select>
            )}
          </div>

          {action.payload.previewType === 'text' && (
            <div className="flex items-center gap-1.5">
              <span className={`text-[11.5px] ${mutedText}`}>{t.aiAssistantCountdownColor}</span>
              {['#007aff', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#1e272e'].map((c) => {
                const selected = action.payload.background.toLowerCase() === c;
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={!isPending}
                    onClick={() =>
                      onUpdate({
                        ...action,
                        payload: { ...action.payload, background: c },
                      })
                    }
                    className={`h-4 w-4 rounded-full transition cursor-pointer disabled:cursor-default ${
                      selected ? 'ring-2 ring-offset-1 ring-[#007aff]' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                );
              })}
            </div>
          )}

          {isPending && action.payload.duplicateLocation && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ffd60a]' : 'text-[#b27b00]'}`}>
              {t.aiAssistantBookmarkDuplicateHint.replace(
                '{location}',
                action.payload.duplicateLocation
              )}
            </p>
          )}
        </div>
      )}

      {action.kind === 'delete_bookmark' && (() => {
        const locParts: string[] = [];
        if (action.payload.location === 'dock') {
          locParts.push(t.aiAssistantBookmarkTargetDock);
        } else {
          if (typeof action.payload.screenIndex === 'number') {
            locParts.push(
              t.aiAssistantBookmarkScreenIndex.replace(
                '{index}',
                String(action.payload.screenIndex)
              )
            );
          } else {
            locParts.push(t.aiAssistantBookmarkTargetDesktop);
          }
        }
        if (action.payload.folderTitle) {
          locParts.push(action.payload.folderTitle);
        }
        const previewType = action.payload.previewType === 'text' ? 'text' : 'icon';
        return (
          <div className="space-y-1.5">
            <div
              className={`flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 ${
                isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1d1d1f]'
              }`}
            >
              <BookmarkActionPreview
                title={action.payload.title}
                url={action.payload.url}
                previewType={previewType}
                iconFit={action.payload.iconFit}
                icon={action.payload.icon}
                iconBg={action.payload.iconBg}
                background={action.payload.background || '#007aff'}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{action.payload.title}</div>
                <div className={`truncate text-[11.5px] ${mutedText}`}>{action.payload.url}</div>
                <div className={`mt-0.5 truncate text-[11px] ${mutedText}`}>
                  {locParts.join(' · ')}
                </div>
              </div>
            </div>
            {isPending && (
              <p className={`text-[11.5px] ${isDark ? 'text-[#ff857d]' : 'text-[#b42318]'}`}>
                {t.aiAssistantDeleteHint}
              </p>
            )}
          </div>
        );
      })()}

      {action.kind === 'create_bookmark_folder' && (() => {
        const totalCount = action.payload.items.length;
        const selectedCount = action.payload.items.filter((it) => it.selected).length;
        const allSelected = selectedCount === totalCount && totalCount > 0;
        return (
          <div className="space-y-2">
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input
                type="text"
                disabled={!isPending}
                value={action.payload.title}
                placeholder={t.aiAssistantBookmarkFolderNamePlaceholder}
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
                aria-label={t.aiAssistantBookmarkTarget}
                value={action.payload.target}
                onChange={(e) =>
                  onUpdate({
                    ...action,
                    payload: {
                      ...action.payload,
                      target: e.target.value === 'dock' ? 'dock' : 'desktop',
                    },
                  })
                }
                className={selectCls}
              >
                <option value="desktop" className="text-black">
                  {t.aiAssistantBookmarkTargetDesktop}
                </option>
                <option value="dock" className="text-black">
                  {t.aiAssistantBookmarkTargetDock}
                </option>
              </select>
            </div>

            <div className="flex items-center justify-between text-[11.5px]">
              <span className={mutedText}>
                {t.aiAssistantBookmarkFolderSelectedCount
                  .replace('{selected}', String(selectedCount))
                  .replace('{total}', String(totalCount))}
              </span>
              {isPending && totalCount > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        items: action.payload.items.map((it) => ({
                          ...it,
                          selected: !allSelected,
                        })),
                      },
                    })
                  }
                  className={`font-medium transition cursor-pointer ${
                    isDark ? 'text-[#6cb4ff] hover:text-white' : 'text-[#007aff] hover:text-[#0056b3]'
                  }`}
                >
                  {allSelected
                    ? t.aiAssistantBookmarkFolderClearSelection
                    : t.aiAssistantBookmarkFolderSelectAll}
                </button>
              )}
            </div>

            <div
              className={`max-h-[220px] space-y-1 overflow-y-auto rounded-[10px] border p-1.5 ${
                isDark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-black/[0.07] bg-[#f7f7f8]'
              }`}
            >
              {action.payload.items.map((item) => (
                <label
                  key={item.id}
                  className={`flex items-center gap-2 rounded-[8px] px-2 py-1.5 transition ${
                    isPending ? 'cursor-pointer hover:bg-black/[0.04]' : 'cursor-default'
                  } ${item.selected ? '' : 'opacity-50'}`}
                >
                  <input
                    type="checkbox"
                    disabled={!isPending}
                    checked={item.selected}
                    onChange={(e) =>
                      onUpdate({
                        ...action,
                        payload: {
                          ...action.payload,
                          items: action.payload.items.map((it) =>
                            it.id === item.id ? { ...it, selected: e.target.checked } : it
                          ),
                        },
                      })
                    }
                    className="accent-[#007aff]"
                  />
                  <BookmarkActionPreview
                    size="sm"
                    title={item.title}
                    url={item.url}
                    previewType={item.previewType}
                    iconFit={item.iconFit}
                    icon={item.icon}
                    iconBg={item.iconBg}
                    background={item.background}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium">{item.title}</div>
                    <div className={`truncate text-[10.5px] ${mutedText}`}>{item.url}</div>
                  </div>
                </label>
              ))}
            </div>

            {isPending && (
              <p className={`text-[11px] ${mutedText}`}>
                {t.aiAssistantBookmarkFolderReadonlyNote}
              </p>
            )}
          </div>
        );
      })()}

      {action.kind === 'request_browser_permission' && (
        <div className="space-y-1.5">
          <div
            className={`flex items-start gap-2.5 rounded-[10px] px-3 py-2.5 ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1d1d1f]'
            }`}
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#007aff]" />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium">{action.payload.label}</div>
              <div className={`mt-0.5 text-[11.5px] leading-relaxed ${mutedText}`}>
                {action.payload.description}
              </div>
            </div>
          </div>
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
            {action.kind === 'request_browser_permission' ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : isDelete ? (
              <Trash2 className="h-3.5 w-3.5" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>
              {action.kind === 'request_browser_permission'
                ? t.aiAssistantPermissionConfirm
                : isDelete
                ? t.aiAssistantConfirmDelete
                : t.aiAssistantConfirm}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
