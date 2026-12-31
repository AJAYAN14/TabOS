import React from 'react';
import { Check } from 'lucide-react';
import { CALENDAR_COLORS } from '../../../engine/calendar';
import type { AiProposedAction } from '../../../engine/aiTools';
import type { CalendarGroup } from '../../../types';
import { MacDatePicker, MacSelect, MacTimePicker } from '../../ui/MacPickers';
import type { LocaleMessages } from '../../../i18n';

interface AiCalendarActionCardsProps {
  action: AiProposedAction;
  calendars: CalendarGroup[];
  isDark: boolean;
  isPending: boolean;
  inputCls: string;
  mutedText: string;
  t: LocaleMessages;
  onUpdate: (next: AiProposedAction) => void;
}

export function isCalendarProposedActionKind(kind: AiProposedAction['kind']): boolean {
  switch (kind) {
    case 'subscribe_calendar':
    case 'add_calendar_event':
    case 'update_calendar_event':
    case 'delete_calendar_event':
    case 'batch_update_calendar_events':
    case 'batch_delete_calendar_events':
    case 'reschedule_calendar_events':
    case 'plan_time_blocks':
    case 'respond_calendar_notification':
    case 'manage_calendar_groups':
    case 'focus_calendar':
    case 'update_calendar_widget':
    case 'export_calendar_ics':
    case 'remove_calendar_event_attachment':
    case 'add_calendar':
    case 'update_calendar':
    case 'delete_calendar':
    case 'update_calendar_prefs':
    case 'refresh_calendar_subscriptions':
      return true;
    default:
      return false;
  }
}

export const AiCalendarActionCards: React.FC<AiCalendarActionCardsProps> = ({
  action,
  calendars,
  isDark,
  isPending,
  inputCls,
  mutedText,
  t,
  onUpdate,
}) => {
  const scopeLabel = (scope?: 'series' | 'single' | 'future', occDate?: string) => {
    if (!scope || scope === 'series') return '';
    if (scope === 'single') return occDate ? `仅 ${occDate}` : '仅此次';
    return occDate ? `自 ${occDate} 起及以后` : '此日程及以后';
  };

  if (action.kind === 'subscribe_calendar') {
    return (
      <div className="space-y-2">
        <input
          type="text"
          disabled={!isPending}
          value={action.payload.url}
          placeholder={t.aiAssistantCalendarSubUrlPlaceholder}
          onChange={(e) =>
            onUpdate({ ...action, payload: { ...action.payload, url: e.target.value } })
          }
          className={`w-full font-mono text-[11.5px] ${inputCls}`}
        />
        <input
          type="text"
          disabled={!isPending}
          value={action.payload.name}
          placeholder={t.aiAssistantCalendarSubNamePlaceholder}
          onChange={(e) =>
            onUpdate({ ...action, payload: { ...action.payload, name: e.target.value } })
          }
          className={`w-full font-medium ${inputCls}`}
        />
        <div className="flex items-center gap-1.5 pt-0.5">
          {CALENDAR_COLORS.map((col) => {
            const hex = isDark ? col.darkHex : col.lightHex;
            const active = action.payload.color === col.id;
            return (
              <button
                key={col.id}
                type="button"
                disabled={!isPending}
                onClick={() =>
                  onUpdate({ ...action, payload: { ...action.payload, color: col.id } })
                }
                style={{ backgroundColor: hex }}
                className={`flex h-4.5 w-4.5 items-center justify-center rounded-full transition-transform ${
                  isPending ? 'cursor-pointer' : 'cursor-default opacity-70'
                } ${active ? 'scale-110 ring-2 ring-offset-1 ring-white/80' : ''}`}
              >
                {active && <Check className="h-2.5 w-2.5 text-white stroke-[3]" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (action.kind === 'add_calendar_event') {
    return (
      <div className="space-y-2">
        <input
          type="text"
          disabled={!isPending}
          value={action.payload.title}
          onChange={(e) =>
            onUpdate({ ...action, payload: { ...action.payload, title: e.target.value } })
          }
          className={`w-full font-medium ${inputCls}`}
        />
        <div className="grid grid-cols-2 gap-2">
          <MacDatePicker
            disabled={!isPending}
            value={action.payload.startDate}
            dark={isDark}
            size="sm"
            variant="bordered"
            className="w-full justify-between"
            onChange={(startDate) => {
              if (!startDate) return;
              const endDate =
                action.payload.endDate < startDate ? startDate : action.payload.endDate;
              onUpdate({ ...action, payload: { ...action.payload, startDate, endDate } });
            }}
          />
          <MacSelect
            disabled={!isPending}
            value={action.payload.calendarId}
            dark={isDark}
            size="sm"
            variant="bordered"
            className="w-full justify-between"
            options={calendars.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(calendarId) =>
              onUpdate({ ...action, payload: { ...action.payload, calendarId } })
            }
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`inline-flex items-center gap-1.5 text-[12px] cursor-pointer select-none ${mutedText}`}>
            <input
              type="checkbox"
              disabled={!isPending}
              checked={action.payload.allDay}
              onChange={(e) =>
                onUpdate({ ...action, payload: { ...action.payload, allDay: e.target.checked } })
              }
              className="accent-[#007aff]"
            />
            <span>{t.aiAssistantAllDay}</span>
          </label>
          {!action.payload.allDay && (
            <div className="flex items-center gap-1.5">
              <MacTimePicker
                disabled={!isPending}
                value={action.payload.startTime}
                dark={isDark}
                size="sm"
                variant="bordered"
                onChange={(startTime) =>
                  onUpdate({ ...action, payload: { ...action.payload, startTime } })
                }
              />
              <span className={`text-[12px] ${mutedText}`}>-</span>
              <MacTimePicker
                disabled={!isPending}
                value={action.payload.endTime}
                dark={isDark}
                size="sm"
                variant="bordered"
                onChange={(endTime) =>
                  onUpdate({ ...action, payload: { ...action.payload, endTime } })
                }
              />
            </div>
          )}
        </div>
        {(isPending || action.payload.location) && (
          <input
            type="text"
            disabled={!isPending}
            value={action.payload.location ?? ''}
            placeholder={t.aiAssistantCalendarLocationPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, location: e.target.value || undefined },
              })
            }
            className={`w-full ${inputCls}`}
          />
        )}
        {(action.payload.url ||
          action.payload.travelTimeMinutes !== undefined ||
          action.payload.alertMinutes !== undefined ||
          action.payload.status) && (
          <div className={`flex flex-wrap gap-1.5 text-[11px] ${mutedText}`}>
            {action.payload.travelTimeMinutes !== undefined && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                行程 {action.payload.travelTimeMinutes} 分钟
              </span>
            )}
            {action.payload.alertMinutes !== undefined && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                {action.payload.alertMinutes === null
                  ? '无提醒'
                  : action.payload.alertMinutes === 0
                  ? '发生时提醒'
                  : `提前 ${action.payload.alertMinutes} 分钟提醒`}
              </span>
            )}
            {action.payload.status && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                {action.payload.status === 'free' ? '空闲' : '忙碌'}
              </span>
            )}
            {action.payload.url && (
              <span className={`truncate max-w-full rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                {action.payload.url}
              </span>
            )}
          </div>
        )}
        {(isPending || action.payload.notes) && (
          <input
            type="text"
            disabled={!isPending}
            value={action.payload.notes}
            placeholder={t.aiAssistantNotesPlaceholder}
            onChange={(e) =>
              onUpdate({ ...action, payload: { ...action.payload, notes: e.target.value } })
            }
            className={`w-full ${inputCls}`}
          />
        )}
      </div>
    );
  }

  if (action.kind === 'update_calendar_event') {
    const scopeText = scopeLabel(action.payload.scope, action.payload.occurrenceDate);
    return (
      <div
        className={`space-y-1.5 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
          isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium truncate">{action.payload.originalTitle}</span>
          {scopeText && (
            <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium ${isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]'}`}>
              {scopeText}
            </span>
          )}
        </div>
        <div className={`text-[11.5px] tabular-nums ${mutedText}`}>
          {action.payload.originalDate}
          {!action.payload.originalAllDay && action.payload.originalTime
            ? ` ${action.payload.originalTime}`
            : ''}
        </div>
        <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px]">
          {action.payload.patch.title && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              标题 → {action.payload.patch.title}
            </span>
          )}
          {action.payload.patch.startDate && (
            <span className={`rounded px-1.5 py-0.5 tabular-nums ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              日期 → {action.payload.patch.startDate}
            </span>
          )}
          {action.payload.patch.endDate && action.payload.patch.endDate !== action.payload.patch.startDate && (
            <span className={`rounded px-1.5 py-0.5 tabular-nums ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              结束 → {action.payload.patch.endDate}
            </span>
          )}
          {(action.payload.patch.startTime || action.payload.patch.endTime) && (
            <span className={`rounded px-1.5 py-0.5 tabular-nums ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              时间 → {action.payload.patch.startTime ?? ''}
              {action.payload.patch.endTime ? `–${action.payload.patch.endTime}` : ''}
            </span>
          )}
          {action.payload.patch.calendarId && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              日历 → {calendars.find((c) => c.id === action.payload.patch.calendarId)?.name ?? action.payload.patch.calendarId}
            </span>
          )}
          {'location' in action.payload.patch && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              地点 → {action.payload.patch.location || '（清空）'}
            </span>
          )}
          {'travelTimeMinutes' in action.payload.patch && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              行程 → {action.payload.patch.travelTimeMinutes === null ? '（清空）' : `${action.payload.patch.travelTimeMinutes} 分钟`}
            </span>
          )}
          {'alertMinutes' in action.payload.patch && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              提醒 → {action.payload.patch.alertMinutes === null ? '关闭' : `${action.payload.patch.alertMinutes} 分钟前`}
            </span>
          )}
          {action.payload.patch.status && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              状态 → {action.payload.patch.status === 'free' ? '空闲' : '忙碌'}
            </span>
          )}
          {action.payload.patch.repeat && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              重复 → {action.payload.patch.repeat}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (action.kind === 'delete_calendar_event') {
    const scopeText = scopeLabel(action.payload.scope, action.payload.occurrenceDate);
    return (
      <div className="space-y-1.5">
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
            isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{action.payload.title}</span>
            {scopeText && (
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium ${isDark ? 'bg-[#ff453a]/25 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#bf3138]'}`}>
                {scopeText}
              </span>
            )}
          </div>
          <div className={`mt-0.5 text-[11.5px] font-normal tabular-nums ${mutedText}`}>
            {action.payload.startDate}
            {action.payload.endDate && action.payload.endDate !== action.payload.startDate
              ? ` ~ ${action.payload.endDate}`
              : ''}
            {!action.payload.allDay && action.payload.startTime
              ? ` · ${action.payload.startTime}${action.payload.endTime ? `-${action.payload.endTime}` : ''}`
              : ` · ${t.aiAssistantAllDay}`}
          </div>
        </div>
        {isPending && (
          <p className={`text-[11.5px] ${isDark ? 'text-[#ff6961]' : 'text-[#bf3138]'}`}>
            {t.aiAssistantDeleteHint}
          </p>
        )}
      </div>
    );
  }

  if (action.kind === 'batch_update_calendar_events' || action.kind === 'batch_delete_calendar_events') {
    return (
      <div
        className={`space-y-2 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
          isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'
        }`}
      >
        {action.payload.reason && <div className={`text-[11.5px] ${mutedText}`}>{action.payload.reason}</div>}
        {action.kind === 'batch_update_calendar_events' && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {action.payload.dateShiftDays !== undefined && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
                日期平移 {action.payload.dateShiftDays > 0 ? `+${action.payload.dateShiftDays}` : action.payload.dateShiftDays} 天
              </span>
            )}
            {action.payload.patch.calendarId && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
                日历 → {calendars.find((c) => c.id === action.payload.patch.calendarId)?.name ?? action.payload.patch.calendarId}
              </span>
            )}
            {action.payload.patch.status && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
                状态 → {action.payload.patch.status === 'free' ? '空闲' : '忙碌'}
              </span>
            )}
            {'alertMinutes' in action.payload.patch && (
              <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
                提醒 → {action.payload.patch.alertMinutes === null ? '关闭' : `${action.payload.patch.alertMinutes} 分钟前`}
              </span>
            )}
          </div>
        )}
        <div className="max-h-36 space-y-1 overflow-y-auto">
          {action.payload.items.map((it) => (
            <label key={it.eventId} className="flex cursor-pointer items-center justify-between gap-2 text-[12px]">
              <span className="flex min-w-0 items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={it.selected}
                  onChange={(e) => {
                    const nextItems = action.payload.items.map((row) =>
                      row.eventId === it.eventId ? { ...row, selected: e.target.checked } : row
                    );
                    onUpdate({ ...action, payload: { ...action.payload, items: nextItems } } as AiProposedAction);
                  }}
                  className="accent-[#007aff]"
                />
                <span className="truncate">{it.title}</span>
              </span>
              <span className={`shrink-0 text-[11px] tabular-nums ${mutedText}`}>
                {it.startDate}
                {!it.allDay && it.startTime ? ` ${it.startTime}` : ''}
              </span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'reschedule_calendar_events') {
    return (
      <div className={`space-y-2 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {action.payload.reason && <div className={`text-[11.5px] ${mutedText}`}>{action.payload.reason}</div>}
        <div className="max-h-48 space-y-1.5 overflow-y-auto">
          {action.payload.items.map((it) => (
            <label key={it.eventId} className="flex cursor-pointer flex-col gap-0.5 rounded-[7px] px-1.5 py-1 hover:bg-black/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <input
                    type="checkbox"
                    disabled={!isPending}
                    checked={it.selected}
                    onChange={(e) => {
                      const nextItems = action.payload.items.map((row) =>
                        row.eventId === it.eventId ? { ...row, selected: e.target.checked } : row
                      );
                      onUpdate({ ...action, payload: { ...action.payload, items: nextItems } });
                    }}
                    className="accent-[#007aff]"
                  />
                  <span className="truncate font-medium">{it.title}</span>
                </span>
              </div>
              <div className={`pl-5 text-[11px] tabular-nums ${mutedText}`}>
                {it.originalDate}
                {!it.originalAllDay && it.originalStartTime ? ` ${it.originalStartTime}` : ''}
                {' → '}
                <span className={isDark ? 'text-[#409cff]' : 'text-[#007aff]'}>
                  {it.startDate}
                  {!(it.allDay ?? it.originalAllDay) && it.startTime
                    ? ` ${it.startTime}${it.endTime ? `–${it.endTime}` : ''}`
                    : ` (${t.aiAssistantAllDay})`}
                </span>
              </div>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'plan_time_blocks') {
    return (
      <div className={`space-y-2 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {action.payload.reason && <div className={`text-[11.5px] ${mutedText}`}>{action.payload.reason}</div>}
        <div className="max-h-52 space-y-1.5 overflow-y-auto">
          {action.payload.items.map((it) => (
            <label key={it.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-[7px] px-1.5 py-1 hover:bg-black/[0.03]">
              <span className="flex min-w-0 items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={it.selected}
                  onChange={(e) => {
                    const nextItems = action.payload.items.map((row) =>
                      row.id === it.id ? { ...row, selected: e.target.checked } : row
                    );
                    onUpdate({ ...action, payload: { ...action.payload, items: nextItems } });
                  }}
                  className="accent-[#007aff]"
                />
                <span className="truncate font-medium">{it.title}</span>
                {it.sourceType === 'todo' && (
                  <span className={`shrink-0 rounded px-1 py-0.2 text-[10px] ${isDark ? 'bg-[#0a84ff]/20 text-[#1ea5fc]' : 'bg-[#007aff]/10 text-[#007aff]'}`}>
                    待办
                  </span>
                )}
              </span>
              <span className={`shrink-0 text-[11px] tabular-nums ${mutedText}`}>
                {it.date.slice(5)} {it.startTime}–{it.endTime}
              </span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'respond_calendar_notification') {
    const actionLabelMap: Record<typeof action.payload.action, string> = {
      accepted: '接受邀请',
      tentative: '标记待定',
      declined: '拒绝邀请',
      acknowledged: '确认已读',
      pending: '重置为待处理',
      clear_processed: '清理已处理通知',
    };
    return (
      <div className={`space-y-1.5 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        <div className="font-medium">{actionLabelMap[action.payload.action]}</div>
        <div className="max-h-36 space-y-1 overflow-y-auto">
          {action.payload.items.map((it) => (
            <label key={it.notificationId} className="flex cursor-pointer items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={it.selected}
                  onChange={(e) => {
                    const nextItems = action.payload.items.map((row) =>
                      row.notificationId === it.notificationId ? { ...row, selected: e.target.checked } : row
                    );
                    onUpdate({ ...action, payload: { ...action.payload, items: nextItems } });
                  }}
                  className="accent-[#007aff]"
                />
                <span className="truncate">{it.title}</span>
              </span>
              <span className={`shrink-0 text-[11px] tabular-nums ${mutedText}`}>{it.dateKey}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'manage_calendar_groups') {
    return (
      <div className={`rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {action.payload.operation === 'add' && <div>新建分组：{action.payload.name}</div>}
        {action.payload.operation === 'rename' && (
          <div>
            重命名分组：{action.payload.name} → {action.payload.newName}
          </div>
        )}
        {action.payload.operation === 'delete' && (
          <div>
            删除分组：{action.payload.name}
            {typeof action.payload.affectedCalendarCount === 'number' && action.payload.affectedCalendarCount > 0 && (
              <span className={`ml-1.5 text-[11px] ${mutedText}`}>
                （涉及 {action.payload.affectedCalendarCount} 个日历）
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (action.kind === 'focus_calendar') {
    const viewNameMap: Record<string, string> = {
      day: '日视图',
      week: '周视图',
      month: '月视图',
      year: '年视图',
    };
    return (
      <div className={`flex flex-wrap gap-1.5 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {action.payload.viewMode && (
          <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
            视图 → {viewNameMap[action.payload.viewMode] ?? action.payload.viewMode}
          </span>
        )}
        {action.payload.dateKey && (
          <span className={`rounded px-1.5 py-0.5 tabular-nums ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
            日期 → {action.payload.dateKey}
          </span>
        )}
        {action.payload.eventTitle && (
          <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
            定位 → {action.payload.eventTitle}
          </span>
        )}
      </div>
    );
  }

  if (action.kind === 'update_calendar_widget') {
    return (
      <div className={`flex flex-wrap gap-1.5 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {action.payload.viewType && (
          <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
            样式 → {action.payload.viewType}
          </span>
        )}
        {action.payload.weekStartsOn !== undefined && (
          <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
            每周起始 → {action.payload.weekStartsOn === 0 ? '周日' : '周一'}
          </span>
        )}
      </div>
    );
  }

  if (action.kind === 'export_calendar_ics') {
    return (
      <div className={`space-y-1 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        <div className="font-mono text-[11.5px] truncate">{action.payload.filename}</div>
        <div className={`text-[11px] ${mutedText}`}>
          {action.payload.calendarName ? `${action.payload.calendarName} · ` : ''}
          共 {action.payload.eventCount} 条日程
          {action.payload.startDate ? ` · ${action.payload.startDate} ~ ${action.payload.endDate ?? ''}` : ''}
        </div>
      </div>
    );
  }

  if (action.kind === 'remove_calendar_event_attachment') {
    return (
      <div className={`rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-[#ff453a]/10' : 'bg-[#ff3b30]/[0.06]'}`}>
        <div className="font-medium truncate">{action.payload.attachmentName}</div>
        <div className={`text-[11px] ${mutedText}`}>所属日程：{action.payload.eventTitle}</div>
      </div>
    );
  }

  if (action.kind === 'add_calendar') {
    return (
      <div className="space-y-2">
        <input
          type="text"
          disabled={!isPending}
          value={action.payload.name}
          onChange={(e) =>
            onUpdate({ ...action, payload: { ...action.payload, name: e.target.value } })
          }
          className={`w-full font-medium ${inputCls}`}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {CALENDAR_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={!isPending}
              onClick={() =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, color: c.id, customColorHex: undefined },
                })
              }
              className={`h-5 w-5 rounded-full cursor-pointer transition ${
                action.payload.color === c.id && !action.payload.customColorHex
                  ? 'ring-2 ring-offset-1 ring-[#007aff]'
                  : 'opacity-80 hover:opacity-100'
              }`}
              style={{ backgroundColor: isDark ? c.darkHex : c.lightHex }}
              aria-label={c.id}
            />
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'update_calendar') {
    return (
      <div className={`space-y-1.5 rounded-[8px] px-2.5 py-2 text-[12.5px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        <div className="font-medium">{action.payload.originalName}</div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {action.payload.patch.name && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              名称 → {action.payload.patch.name}
            </span>
          )}
          {action.payload.patch.visible !== undefined && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              {action.payload.patch.visible ? '设为显示' : '设为隐藏'}
            </span>
          )}
          {action.payload.patch.color && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              颜色 → {action.payload.patch.color}
            </span>
          )}
          {action.payload.patch.ignoreAlerts !== undefined && (
            <span className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              {action.payload.patch.ignoreAlerts ? '忽略提醒' : '恢复提醒'}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (action.kind === 'delete_calendar') {
    return (
      <div className={`rounded-[8px] px-2.5 py-2 text-[12.5px] ${isDark ? 'bg-[#ff453a]/10 text-white/90' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'}`}>
        <div className="font-medium">{action.payload.name}</div>
        <div className={`mt-0.5 text-[11.5px] ${mutedText}`}>
          将同时移除该日历下的 {action.payload.eventCount} 条日程（确认后可撤销恢复）
        </div>
      </div>
    );
  }

  if (action.kind === 'update_calendar_prefs') {
    const labelMap: Record<string, string> = {
      showHolidays: '节假日',
      showReminders: '提醒事项',
      showAllDayEvents: '全天日程',
      showCompletedReminders: '已完成提醒',
      showTravelTime: '行程时间',
      defaultDurationMinutes: '默认时长',
      dayStartHour: '工作日开始',
      dayEndHour: '工作日结束',
      holidayRegion: '节假日地区',
    };
    return (
      <div className={`flex flex-wrap gap-1.5 rounded-[8px] px-2.5 py-2 text-[11.5px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {Object.entries(action.payload.patch).map(([k, v]) => {
          const valueText =
            typeof v === 'boolean'
              ? v
                ? '开启'
                : '关闭'
              : k === 'defaultDurationMinutes'
              ? `${v} 分钟`
              : k === 'dayStartHour' || k === 'dayEndHour'
              ? `${v}:00`
              : String(v);
          return (
            <span key={k} className={`rounded px-1.5 py-0.5 ${isDark ? 'bg-white/[0.09]' : 'bg-black/[0.06]'}`}>
              {labelMap[k] ?? k} → {valueText}
            </span>
          );
        })}
      </div>
    );
  }

  if (action.kind === 'refresh_calendar_subscriptions') {
    return (
      <div className={`space-y-1 rounded-[8px] px-2.5 py-2 text-[12px] ${isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'}`}>
        {action.payload.targets.map((sub) => (
          <div key={sub.id} className="truncate font-medium">
            {sub.name}
          </div>
        ))}
      </div>
    );
  }

  return null;
};
