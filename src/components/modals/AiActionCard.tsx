import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Ban,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CloudSun,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Flame,
  Flag,
  FolderPlus,
  Globe,
  Inbox,
  LayoutGrid,
  ListTodo,
  Loader2,
  Mail,
  MailMinus,
  MailOpen,
  Paperclip,
  Pin,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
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
  AiCalendarActionCards,
  isCalendarProposedActionKind,
} from './ai-assistant/AiCalendarActionCards';
import {
  AiClockActionCards,
  isClockProposedActionKind,
} from './ai-assistant/AiClockActionCards';
import {
  AiCalculatorActionCards,
  isCalculatorProposedActionKind,
} from './ai-assistant/AiCalculatorActionCards';
import {
  AiNoteActionCards,
  getOpenableNoteIdFromAction,
  isNoteProposedActionKind,
} from './ai-assistant/AiNoteActionCards';
import {
  AiTodoActionCards,
  TodoBatchSummaryBadges,
  getOpenableTodoTargetFromAction,
  isExtendedTodoProposedActionKind,
} from './ai-assistant/AiTodoActionCards';
import { dispatchTodoUiCommand } from '../../engine/todoCommands';
import { APPLE_REMINDERS_COLORS, TODO_LIST_ICONS } from '../../engine/todo';
import { TodoListGlyph } from '../widgets/TodoWidget';
import { MacDatePicker, MacSelect, MacTimePicker } from '../ui/MacPickers';
import {
  fetchSiteMetadata,
  getFaviconUrl,
  isDomainLikeTitle,
  isFullBleedSvgIcon,
  isSafeHttpLikeUrl,
} from '../../platform/browser';
import type { MailAttachmentInput } from '../../platform/mail/types';
import type { CalendarGroup, HabitTimeframe, NoteFolder, TodoList, TodoPriority } from '../../types';
import { useT } from '../../i18n';

const MAX_MAIL_ATTACHMENT_BYTES = 3 * 1024 * 1024;
const MAX_MAIL_ATTACHMENTS_TOTAL_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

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
            : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e] hover:bg-black/[0.07]'
        }`}
      >
        {loading ? t.aiAssistantBookmarkFetchingMeta : t.aiAssistantBookmarkFetchMeta}
      </button>
      {failed && (
        <span className={`mt-1 text-[10.5px] ${isDark ? 'text-[#ffd60a]' : 'text-[#ffb340]'}`}>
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
  noteFolders?: NoteFolder[];
  isDark: boolean;
  busy?: boolean;
  onUpdate: (next: AiProposedAction) => void;
  onConfirm: (actionId: string, attachments?: MailAttachmentInput[]) => void;
  onCancel: (actionId: string) => void;
  onUndo: (actionId: string) => void;
  onOpenNote?: (noteId: string) => void;
}

export const AiActionCard: React.FC<AiActionCardProps> = ({
  action,
  calendars,
  todoLists,
  noteFolders = [],
  isDark,
  busy = false,
  onUpdate,
  onConfirm,
  onCancel,
  onUndo,
  onOpenNote,
}) => {
  const t = useT();
  const isPending = action.status === 'pending';
  const isEditable = isPending && !busy;
  const isConfirmed = action.status === 'confirmed';
  const isCancelled = action.status === 'cancelled';
  const isFailed = action.status === 'failed';
  const isReverted = action.status === 'reverted';
  const isDelete = isDeleteProposedAction(action);
  const supportsMailAttachments =
    action.kind === 'reply_email' ||
    action.kind === 'send_email' ||
    action.kind === 'create_draft' ||
    action.kind === 'forward_email';
  const [mailAttachments, setMailAttachments] = useState<MailAttachmentInput[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectMailAttachments = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachmentError(null);
    let currentTotal = mailAttachments.reduce((sum, item) => sum + item.size, 0);
    const nextItems: MailAttachmentInput[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_MAIL_ATTACHMENT_BYTES || currentTotal + file.size > MAX_MAIL_ATTACHMENTS_TOTAL_BYTES) {
        setAttachmentError(t.aiAssistantMailAttachmentTooLarge);
        continue;
      }
      try {
        const contentBase64 = await readFileAsBase64(file);
        nextItems.push({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          contentBase64,
          size: file.size,
        });
        currentTotal += file.size;
      } catch {
        setAttachmentError(t.aiAssistantMailAttachmentTooLarge);
      }
    }
    if (nextItems.length > 0) {
      setMailAttachments((prev) => [...prev, ...nextItems]);
    }
    if (attachmentInputRef.current) {
      attachmentInputRef.current.value = '';
    }
  };

  const cardBg = isDelete
    ? isDark
      ? 'bg-[#1c1c1e] border-[#ff453a]/28'
      : 'bg-[#ffffff] border-[#ff3b30]/22 shadow-[0_1px_3px_rgba(255,59,48,0.06)]'
    : isDark
    ? 'bg-[#1c1c1e] border-white/[0.09]'
    : 'bg-white border-black/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.03)]';

  const inputCls = isDark
    ? 'rounded-[8px] border border-white/[0.09] bg-white/[0.05] px-2.5 py-1.5 text-[12.5px] text-white/95 outline-none focus:border-white/28 disabled:opacity-60'
    : 'rounded-[8px] border border-black/[0.07] bg-[#f2f2f7] px-2.5 py-1.5 text-[12.5px] text-[#1c1c1e] outline-none focus:border-[#1c1c1e]/35 focus:bg-white disabled:opacity-60';

  const confirmBtnCls = isDelete
    ? 'bg-[#ff3b30] text-white hover:bg-[#df1125]'
    : isDark
    ? 'bg-[#f2f2f7] text-[#1c1c1e] hover:opacity-90'
    : 'bg-[#1c1c1e] text-white hover:bg-[#363638]';

  const selectCls = `${inputCls} cursor-pointer`;
  const mutedText = isDark ? 'text-white/55' : 'text-[#6c6c70]';

  const meta = (() => {
    switch (action.kind) {
      case 'add_calendar_event':
        return {
          label: t.aiAssistantActionCalendar,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/18 text-[#ff6961]' : 'bg-[#ff3b30]/10 text-[#ff3b30]',
        };
      case 'update_calendar_event':
        return {
          label: t.aiAssistantActionUpdateCalendarEvent,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'batch_update_calendar_events':
        return {
          label: t.aiAssistantActionBatchUpdateCalendarEvents,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'batch_delete_calendar_events':
        return {
          label: t.aiAssistantActionBatchDeleteCalendarEvents,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'add_calendar':
        return {
          label: t.aiAssistantActionAddCalendar,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#30d158]/18 text-[#30d158]' : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'update_calendar':
        return {
          label: t.aiAssistantActionUpdateCalendar,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'delete_calendar':
        return {
          label: t.aiAssistantActionDeleteCalendarGroup,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'update_calendar_prefs':
        return {
          label: t.aiAssistantActionUpdateCalendarPrefs,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'subscribe_calendar':
        return {
          label: t.aiAssistantActionSubscribeCalendar,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#bf5af2]/20 text-[#da8fff]' : 'bg-[#af52de]/12 text-[#8944ab]',
        };
      case 'refresh_calendar_subscriptions':
        return {
          label: t.aiAssistantActionRefreshCalendarSubs,
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#bf5af2]/20 text-[#da8fff]' : 'bg-[#af52de]/12 text-[#8944ab]',
        };
      case 'reschedule_calendar_events':
        return {
          label: t.aiAssistantActionRescheduleCalendarEvents,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'plan_time_blocks':
        return {
          label: t.aiAssistantActionPlanTimeBlocks,
          icon: <Calendar className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'respond_calendar_notification':
        return {
          label: t.aiAssistantActionRespondCalendarNotification,
          icon: <Inbox className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#bf5af2]/20 text-[#da8fff]' : 'bg-[#af52de]/12 text-[#8944ab]',
        };
      case 'manage_calendar_groups':
        return {
          label: t.aiAssistantActionManageCalendarGroups,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor:
            action.payload.operation === 'delete'
              ? isDark
                ? 'bg-[#ff453a]/22 text-[#ff6961]'
                : 'bg-[#ff3b30]/12 text-[#d70015]'
              : isDark
              ? 'bg-[#30d158]/18 text-[#30d158]'
              : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'focus_calendar':
        return {
          label: t.aiAssistantActionFocusCalendar,
          icon: <Eye className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'update_calendar_widget':
        return {
          label: t.aiAssistantActionUpdateCalendarWidget,
          icon: <LayoutGrid className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'export_calendar_ics':
        return {
          label: t.aiAssistantActionExportCalendarIcs,
          icon: <Download className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#30d158]/18 text-[#30d158]' : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'remove_calendar_event_attachment':
        return {
          label: t.aiAssistantActionRemoveCalendarAttachment,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'add_todo':
        return {
          label: t.aiAssistantActionTodo,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'update_todo':
        return {
          label: t.aiAssistantActionUpdateTodo,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'batch_update_todos':
        return {
          label: t.aiAssistantActionBatchUpdateTodos,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'batch_complete_todos':
        return {
          label: t.aiAssistantActionBatchCompleteTodos,
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#30d158]/18 text-[#30d158]' : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'batch_delete_todos':
        return {
          label: t.aiAssistantActionBatchDeleteTodos,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'reschedule_todos':
        return {
          label: t.aiAssistantActionRescheduleTodos,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'duplicate_todo':
        return {
          label: t.aiAssistantActionDuplicateTodo,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'reorder_todos':
        return {
          label: t.aiAssistantActionReorderTodos,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'focus_todo':
        return {
          label: t.aiAssistantActionFocusTodo,
          icon: <Eye className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'update_todo_widget':
        return {
          label: t.aiAssistantActionUpdateTodoWidget,
          icon: <LayoutGrid className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'add_todo_list':
        return {
          label: t.aiAssistantActionAddTodoList,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'update_todo_list':
        return {
          label: t.aiAssistantActionUpdateTodoList,
          icon: <ListTodo className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'delete_todo_list':
        return {
          label: t.aiAssistantActionDeleteTodoList,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'delete_todo_history':
        return {
          label: t.aiAssistantActionDeleteTodoHistory,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'clear_todo_history':
        return {
          label: t.aiAssistantActionClearTodoHistory,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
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
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'update_note':
        return {
          label: t.aiAssistantActionUpdateNote,
          icon: <FileText className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'append_note':
        return {
          label: t.aiAssistantActionAppendNote,
          icon: <FileText className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'toggle_checklist_item':
        return {
          label: t.aiAssistantActionToggleChecklist,
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'move_note':
      case 'batch_move_notes':
        return {
          label:
            action.kind === 'move_note'
              ? t.aiAssistantActionMoveNote
              : t.aiAssistantActionBatchMoveNotes,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'pin_note':
      case 'batch_pin_notes':
        return {
          label:
            action.kind === 'pin_note'
              ? action.payload.pinned
                ? t.aiAssistantActionPinNote
                : t.aiAssistantActionUnpinNote
              : t.aiAssistantActionBatchPinNotes,
          icon: <Pin className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'duplicate_note':
        return {
          label: t.aiAssistantActionDuplicateNote,
          icon: <FileText className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'restore_note':
        return {
          label: t.aiAssistantActionRestoreNote,
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#30d158]/18 text-[#30d158]' : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'add_note_folder':
        return {
          label: t.aiAssistantActionAddNoteFolder,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'rename_note_folder':
        return {
          label: t.aiAssistantActionRenameNoteFolder,
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'pin_note_to_widget':
        return {
          label: t.aiAssistantActionPinNoteToWidget,
          icon: <Pin className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'permanently_delete_note':
        return {
          label: t.aiAssistantActionPermanentDeleteNote,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'empty_notes_trash':
        return {
          label: t.aiAssistantActionEmptyNotesTrash,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'delete_note_folder':
        return {
          label: t.aiAssistantActionDeleteNoteFolder,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'batch_delete_notes':
        return {
          label: t.aiAssistantActionBatchDeleteNotes,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'add_habit':
      case 'checkin_habit':
        return {
          label:
            action.kind === 'add_habit'
              ? t.aiAssistantActionHabit
              : t.aiAssistantActionCheckinHabit,
          icon: <Flame className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/18 text-[#ff9f0a]' : 'bg-[#ff9500]/12 text-[#b25000]',
        };
      case 'uncheckin_habit':
        return {
          label: t.aiAssistantActionUncheckinHabit,
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/16 text-[#ffb340]' : 'bg-[#ff9500]/10 text-[#b25000]',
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
      case 'pin_countdown_widget':
        return {
          label: '固定为独立倒数日',
          icon: <Timer className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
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
      case 'add_weather_city':
        return {
          label: t.aiAssistantActionAddWeatherCity,
          icon: <CloudSun className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'remove_weather_city':
        return {
          label: t.aiAssistantActionRemoveWeatherCity,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/18 text-[#ff6961]' : 'bg-[#ff3b30]/10 text-[#ff3b30]',
        };
      case 'add_world_clock_city':
        return {
          label: t.aiAssistantActionAddWorldClockCity,
          icon: <Globe className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'remove_world_clock_city':
        return {
          label: t.aiAssistantActionRemoveWorldClockCity,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/18 text-[#ff6961]' : 'bg-[#ff3b30]/10 text-[#ff3b30]',
        };
      case 'batch_remove_world_clock_cities':
        return {
          label: t.aiAssistantActionBatchRemoveWorldClockCities,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'reorder_world_clock_cities':
        return {
          label: t.aiAssistantActionReorderWorldClockCities,
          icon: <Globe className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'update_clock_widget':
        return {
          label: t.aiAssistantActionUpdateClockWidget,
          icon: <Clock className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'focus_world_clock':
        return {
          label: t.aiAssistantActionFocusWorldClock,
          icon: <Globe className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'add_calculator_history':
        return {
          label: '记录计算历史',
          icon: <Calculator className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'update_calculator_state':
        return {
          label: '修改计算器设置',
          icon: <Calculator className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'delete_calculator_history':
        return {
          label: '删除计算历史',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'batch_delete_calculator_history':
        return {
          label: '批量删除计算历史',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'clear_calculator_history':
        return {
          label: '清空计算历史',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'focus_calculator':
        return {
          label: '打开计算器',
          icon: <Calculator className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'reply_email':
        return {
          label: t.aiAssistantActionReplyEmail,
          icon: <Mail className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'trash_email':
        return {
          label: t.aiAssistantActionTrashEmail,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'mark_emails_read':
        return {
          label: t.aiAssistantActionMarkEmailsRead,
          icon: <MailOpen className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'batch_trash_emails':
        return {
          label: t.aiAssistantActionBatchTrashEmails,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'send_email':
        return {
          label: t.aiAssistantActionSendEmail,
          icon: <Send className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'archive_emails':
        return {
          label: t.aiAssistantActionArchiveEmails,
          icon: <Archive className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#af52de]/20 text-[#da8fff]' : 'bg-[#af52de]/12 text-[#8944ab]',
        };
      case 'star_email':
        return {
          label: t.aiAssistantActionStarEmail,
          icon: <Star className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/18 text-[#ffb340]',
        };
      case 'restore_email':
        return {
          label: t.aiAssistantActionRestoreEmail,
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#30d158]/18 text-[#30d158]' : 'bg-[#34c759]/12 text-[#248a3d]',
        };
      case 'create_draft':
        return {
          label: t.aiAssistantActionCreateDraft,
          icon: <FileText className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]',
        };
      case 'forward_email':
        return {
          label: t.aiAssistantActionForwardEmail,
          icon: <Send className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
        };
      case 'mark_spam':
        return {
          label: t.aiAssistantActionMarkSpam,
          icon: <Flag className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/20 text-[#e99475]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'move_email':
        return {
          label: t.aiAssistantActionMoveEmail,
          icon: <Archive className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#af52de]/20 text-[#da8fff]' : 'bg-[#af52de]/12 text-[#8944ab]',
        };
      case 'block_sender':
        return {
          label: t.aiAssistantActionBlockSender,
          icon: <Ban className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff453a]/22 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]',
        };
      case 'unsubscribe_email':
        return {
          label: t.aiAssistantActionUnsubscribeEmail,
          icon: <MailMinus className="h-3.5 w-3.5" />,
          badgeColor: isDark ? 'bg-[#ff9f0a]/20 text-[#fecb4d]' : 'bg-[#ff9500]/14 text-[#b25000]',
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
                : action.kind === 'reply_email' ||
                  action.kind === 'send_email' ||
                  action.kind === 'forward_email'
                ? t.aiAssistantMailSent
                : action.kind === 'create_draft'
                ? t.aiAssistantMailDraftSaved
                : isDelete
                ? t.aiAssistantDeleted
                : t.aiAssistantConfirmed}
            </span>
            {(() => {
              const openNoteId = onOpenNote ? getOpenableNoteIdFromAction(action) : null;
              if (!openNoteId || !onOpenNote) return null;
              return (
                <button
                  type="button"
                  onClick={() => onOpenNote(openNoteId)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'border-[#ffd60a]/45 bg-[#ffd60a]/16 text-[#ffd60a] hover:bg-[#ffd60a]/26'
                      : 'border-[#ffb340]/45 bg-[#ffcc00]/16 text-[#a97d4f] hover:bg-[#ffcc00]/26'
                  }`}
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{t.aiAssistantNoteOpenInApp}</span>
                </button>
              );
            })()}
            {(() => {
              const openTodoTarget = getOpenableTodoTargetFromAction(action);
              if (!openTodoTarget) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    dispatchTodoUiCommand(openTodoTarget);
                    window.dispatchEvent(new CustomEvent('tabos:open-reminders'));
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    isDark
                      ? 'border-[#0a84ff]/45 bg-[#0a84ff]/16 text-[#1ea5fc] hover:bg-[#0a84ff]/26'
                      : 'border-[#007aff]/35 bg-[#007aff]/10 text-[#007aff] hover:bg-[#007aff]/18'
                  }`}
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{t.aiAssistantTodoOpenInApp}</span>
                </button>
              );
            })()}
            {action.undoData && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onUndo(action.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold shadow-xs transition cursor-pointer disabled:cursor-wait disabled:opacity-60 ${
                  isDark
                    ? 'border-[#ff9f0a]/55 bg-[#ff9f0a]/20 text-[#fecb4d] hover:bg-[#ff9f0a]/30'
                    : 'border-[#ff9500]/50 bg-[#ff9500]/14 text-[#b25000] hover:bg-[#ff9500]/22'
                }`}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.2} />
                )}
                <span>{busy ? t.aiAssistantMailProcessing : t.aiAssistantUndo}</span>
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

      {isCalendarProposedActionKind(action.kind) && (
        <AiCalendarActionCards
          action={action}
          calendars={calendars}
          isDark={isDark}
          isPending={isPending}
          inputCls={inputCls}
          mutedText={mutedText}
          t={t}
          onUpdate={onUpdate}
        />
      )}

      {action.kind === 'add_todo' && (
        <div className="space-y-2">
          {action.payload.parentTitle && (
            <div
              className={`text-[11.5px] ${
                isDark ? 'text-white/55' : 'text-[#6c6c70]'
              }`}
            >
              子任务 · 所属「{action.payload.parentTitle}」
            </div>
          )}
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
            <MacSelect
              disabled={!isPending}
              value={action.payload.listId}
              dark={isDark}
              size="sm"
              variant="bordered"
              className="w-full justify-between"
              options={todoLists.map((l) => ({ value: l.id, label: l.name }))}
              onChange={(listId) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, listId },
                })
              }
            />

            <MacSelect<TodoPriority>
              disabled={!isPending}
              value={action.payload.priority}
              dark={isDark}
              size="sm"
              variant="bordered"
              className="w-full justify-between"
              options={[
                { value: 'none', label: `${t.aiAssistantPriority}: ${t.aiAssistantPriorityNone}` },
                { value: 'low', label: `${t.aiAssistantPriority}: ${t.aiAssistantPriorityLow}` },
                { value: 'medium', label: `${t.aiAssistantPriority}: ${t.aiAssistantPriorityMedium}` },
                { value: 'high', label: `${t.aiAssistantPriority}: ${t.aiAssistantPriorityHigh}` },
              ]}
              onChange={(priority) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, priority },
                })
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <MacDatePicker
              disabled={!isPending}
              clearable
              value={action.payload.dueDate}
              dark={isDark}
              size="sm"
              variant="bordered"
              onChange={(nextDate) =>
                onUpdate({
                  ...action,
                  payload: {
                    ...action.payload,
                    dueDate: nextDate,
                    dueTime: nextDate ? action.payload.dueTime : '',
                  },
                })
              }
            />
            {action.payload.dueDate && (
              <MacTimePicker
                disabled={!isPending}
                clearable
                value={action.payload.dueTime}
                dark={isDark}
                size="sm"
                variant="bordered"
                onChange={(nextTime) =>
                  onUpdate({
                    ...action,
                    payload: { ...action.payload, dueTime: nextTime },
                  })
                }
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
                  : 'border-black/10 bg-[#f2f2f7] text-[#6c6c70]'
              }`}
            >
              <Flag className="h-3 w-3" />
              <span>{t.aiAssistantFlagged}</span>
            </button>
          </div>

          {(isPending || action.payload.icon || action.payload.color) && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {TODO_LIST_ICONS.map((iconKey) => {
                  const selected = action.payload.icon === iconKey;
                  const activeColor = action.payload.color || '#007aff';
                  return (
                    <button
                      key={iconKey}
                      type="button"
                      disabled={!isPending}
                      onClick={() =>
                        onUpdate({
                          ...action,
                          payload: {
                            ...action.payload,
                            icon: selected ? undefined : iconKey,
                          },
                        })
                      }
                      aria-label={iconKey}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer disabled:opacity-60 ${
                        selected
                          ? 'text-white shadow-sm'
                          : isDark
                          ? 'bg-white/[0.06] text-white/60 hover:bg-white/[0.12]'
                          : 'bg-black/[0.05] text-[#6c6c70] hover:bg-black/[0.09]'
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
              <div className="flex flex-wrap items-center gap-1.5">
                {APPLE_REMINDERS_COLORS.map((c) => {
                  const selected = action.payload.color?.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!isPending}
                      onClick={() =>
                        onUpdate({
                          ...action,
                          payload: {
                            ...action.payload,
                            color: selected ? undefined : c.hex,
                          },
                        })
                      }
                      aria-label={c.id}
                      className={`h-5 w-5 rounded-full transition cursor-pointer disabled:opacity-60 ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-[#007aff] scale-105'
                          : 'hover:scale-110'
                      } ${isDark ? 'ring-offset-[#1c1c1e]' : 'ring-offset-white'}`}
                      style={{ backgroundColor: c.hex }}
                    />
                  );
                })}
              </div>
            </div>
          )}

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

      {action.kind === 'update_todo' && (
        <div
          className={`space-y-1.5 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f2f2f7] text-[#1c1c1e]'
          }`}
        >
          <div className="font-medium">{action.payload.originalTitle}</div>
          <div className={`flex flex-wrap gap-1.5 text-[11.5px] ${isDark ? 'text-white/65' : 'text-[#6c6c70]'}`}>
            {action.payload.patch.title !== undefined && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                标题 → {action.payload.patch.title}
              </span>
            )}
            {action.payload.patch.text !== undefined && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                备注已更新
              </span>
            )}
            {action.payload.patch.listId !== undefined && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                清单 → {todoLists.find((l) => l.id === action.payload.patch.listId)?.name ?? action.payload.patch.listId}
              </span>
            )}
            {'parentId' in action.payload.patch && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                层级 → {action.payload.patch.parentId ? `子任务（${action.payload.parentTitle ?? action.payload.patch.parentId}）` : '顶级任务'}
              </span>
            )}
            {'dueDate' in action.payload.patch && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                日期 → {action.payload.patch.dueDate || '清除'}
              </span>
            )}
            {'dueTime' in action.payload.patch && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                时间 → {action.payload.patch.dueTime || '清除'}
              </span>
            )}
            {action.payload.patch.priority !== undefined && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                优先级 → {action.payload.patch.priority}
              </span>
            )}
            {action.payload.patch.flagged !== undefined && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                星标 → {action.payload.patch.flagged ? '开启' : '关闭'}
              </span>
            )}
            {action.payload.patch.repeat !== undefined && (
              <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                重复 → {action.payload.patch.repeat}
              </span>
            )}
            {'icon' in action.payload.patch && (
              <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                图标 →{' '}
                {action.payload.patch.icon ? (
                  <TodoListGlyph icon={action.payload.patch.icon} className="h-3 w-3" />
                ) : (
                  '清除'
                )}
              </span>
            )}
            {'color' in action.payload.patch && (
              <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                颜色 →{' '}
                {action.payload.patch.color ? (
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: action.payload.patch.color }}
                  />
                ) : (
                  '清除'
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {action.kind === 'batch_update_todos' && (
        <div
          className={`space-y-2 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f2f2f7] text-[#1c1c1e]'
          }`}
        >
          {action.payload.reason && (
            <div className={`text-[11.5px] ${isDark ? 'text-white/60' : 'text-[#6c6c70]'}`}>
              {action.payload.reason}
            </div>
          )}
          <div className={`flex flex-wrap gap-1.5 text-[11.5px] ${isDark ? 'text-white/70' : 'text-[#545456]'}`}>
            <TodoBatchSummaryBadges
              dateShiftDays={action.payload.dateShiftDays}
              patch={action.payload.patch}
              todoLists={todoLists}
            />
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {action.payload.items.map((it) => (
              <label key={it.todoId} className="flex items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={it.selected}
                  onChange={() =>
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        items: action.payload.items.map((row) =>
                          row.todoId === it.todoId ? { ...row, selected: !row.selected } : row
                        ),
                      },
                    })
                  }
                />
                <span className="truncate">{it.title}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {action.kind === 'batch_complete_todos' && (
        <div
          className={`space-y-1.5 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f2f2f7] text-[#1c1c1e]'
          }`}
        >
          {action.payload.reason && (
            <div className={`text-[11.5px] ${isDark ? 'text-white/60' : 'text-[#6c6c70]'}`}>
              {action.payload.reason}
            </div>
          )}
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {action.payload.items.map((it) => (
              <label key={it.todoId} className="flex items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={it.selected}
                  onChange={() =>
                    onUpdate({
                      ...action,
                      payload: {
                        ...action.payload,
                        items: action.payload.items.map((row) =>
                          row.todoId === it.todoId ? { ...row, selected: !row.selected } : row
                        ),
                      },
                    })
                  }
                />
                <span className="truncate">{it.title}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {action.kind === 'add_todo_list' && (
        <div className="flex items-center gap-2">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
            style={{ backgroundColor: action.payload.color }}
          >
            <TodoListGlyph icon={action.payload.icon} className="h-4 w-4" />
          </div>
          <input
            type="text"
            disabled={!isPending}
            value={action.payload.name}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, name: e.target.value },
              })
            }
            className={`min-w-0 flex-1 font-medium ${inputCls}`}
          />
        </div>
      )}

      {action.kind === 'update_todo_list' && (
        <div
          className={`flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-white/[0.05] text-white/88' : 'bg-[#f2f2f7] text-[#1c1c1e]'
          }`}
        >
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"
            style={{ backgroundColor: action.payload.color ?? action.payload.previous.color }}
          >
            <TodoListGlyph
              icon={action.payload.icon ?? action.payload.previous.icon}
              className="h-3.5 w-3.5"
            />
          </div>
          <div className="min-w-0 flex-1 truncate">
            {action.payload.originalName}
            {action.payload.name && action.payload.name !== action.payload.originalName
              ? ` → ${action.payload.name}`
              : ''}
          </div>
        </div>
      )}

      {action.kind === 'delete_todo_list' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-[#ff453a]/12 text-[#f29c98]' : 'bg-[#ff3b30]/8 text-[#d70015]'
          }`}
        >
          <div className="font-medium">删除清单「{action.payload.name}」</div>
          <div className="mt-0.5 text-[11.5px] opacity-85">
            受影响待办 {action.payload.affectedTodoCount} 条、已完成记录 {action.payload.affectedHistoryCount} 条（将自动迁移至默认清单，可撤销）
          </div>
        </div>
      )}

      {action.kind === 'delete_todo_history' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-[#ff453a]/12 text-[#f29c98]' : 'bg-[#ff3b30]/8 text-[#d70015]'
          }`}
        >
          删除已完成记录「{action.payload.title}」（确认后可撤销）
        </div>
      )}

      {action.kind === 'clear_todo_history' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[12.5px] ${
            isDark ? 'bg-[#ff453a]/12 text-[#f29c98]' : 'bg-[#ff3b30]/8 text-[#d70015]'
          }`}
        >
          清空{action.payload.listName ? `「${action.payload.listName}」` : '全部清单'}的已完成记录，共 {action.payload.count} 条（确认后可撤销）
        </div>
      )}

      {action.kind === 'complete_todo' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
            isDark ? 'bg-white/[0.05] text-white/90' : 'bg-[#f2f2f7] text-[#1c1c1e]'
          }`}
        >
          {action.payload.title}
        </div>
      )}

      {isExtendedTodoProposedActionKind(action.kind) && (
        <AiTodoActionCards
          action={action}
          todoLists={todoLists}
          isDark={isDark}
          isPending={isPending}
          inputCls={inputCls}
          mutedText={mutedText}
          t={t}
          onUpdate={onUpdate}
        />
      )}

      {isNoteProposedActionKind(action.kind) && (
        <AiNoteActionCards
          action={action}
          noteFolders={noteFolders}
          isDark={isDark}
          isPending={isPending}
          inputCls={inputCls}
          mutedText={mutedText}
          t={t}
          onUpdate={onUpdate}
        />
      )}

      {isClockProposedActionKind(action.kind) && (
        <AiClockActionCards
          action={action}
          isDark={isDark}
          isPending={isPending}
          mutedText={mutedText}
          t={t}
          onUpdate={onUpdate}
        />
      )}

      {isCalculatorProposedActionKind(action.kind) && (
        <AiCalculatorActionCards
          action={action}
          isDark={isDark}
          isPending={isPending}
          mutedText={mutedText}
          onUpdate={onUpdate}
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
          <MacSelect<HabitTimeframe>
            disabled={!isPending}
            value={action.payload.timeframe}
            dark={isDark}
            size="sm"
            variant="bordered"
            className="w-full justify-between"
            options={[
              { value: 'day', label: '按天重复' },
              { value: 'week', label: '按周重复' },
              { value: 'month', label: '按月重复' },
            ]}
            onChange={(timeframe) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, timeframe },
              })
            }
          />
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
              isDark ? 'text-white/92' : 'text-[#1c1c1e]'
            }`}
          >
            {action.payload.habitTitle}
          </span>
          <MacDatePicker
            disabled={!isPending}
            value={action.payload.dateKey}
            dark={isDark}
            size="sm"
            variant="bordered"
            onChange={(dateKey) => {
              if (!dateKey) return;
              onUpdate({
                ...action,
                payload: { ...action.payload, dateKey },
              });
            }}
          />
        </div>
      )}

      {action.kind === 'uncomplete_todo' && (
        <div
          className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
            isDark ? 'bg-white/[0.05] text-white/90' : 'bg-[#f2f2f7] text-[#1c1c1e]'
          }`}
        >
          {action.payload.title}
        </div>
      )}

      {action.kind === 'delete_todo' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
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
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff6961]' : 'text-[#bf3138]'}`}>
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
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
            }`}
          >
            {action.payload.title}
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff6961]' : 'text-[#bf3138]'}`}>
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
            repeat: 'none' | 'yearly';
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
                <MacSelect<'date' | 'timer'>
                  disabled={!isPending}
                  value={action.payload.mode}
                  dark={isDark}
                  size="sm"
                  variant="bordered"
                  className="w-full justify-between"
                  options={[
                    { value: 'date', label: t.aiAssistantCountdownDate },
                    { value: 'timer', label: t.aiAssistantCountdownTimer },
                  ]}
                  onChange={(mode) =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, mode },
                    })
                  }
                />
              ) : (
                <div
                  className={`flex items-center rounded-[8px] border px-2.5 py-1.5 text-[12px] ${
                    isDark
                      ? 'border-white/[0.08] bg-white/[0.04] text-white/70'
                      : 'border-black/[0.06] bg-[#f2f2f7] text-[#6c6c70]'
                  }`}
                >
                  {action.payload.mode === 'date'
                    ? t.aiAssistantCountdownDate
                    : t.aiAssistantCountdownTimer}
                </div>
              )}

              {action.payload.mode === 'date' ? (
                <MacDatePicker
                  disabled={!isPending}
                  value={action.payload.targetDate}
                  dark={isDark}
                  size="sm"
                  variant="bordered"
                  className="w-full justify-between"
                  onChange={(targetDate) => {
                    if (targetDate) patchCountdown({ targetDate });
                  }}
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
              {action.payload.mode === 'date' && (
                <div className="ml-auto">
                  <MacSelect<'none' | 'yearly'>
                    disabled={!isPending}
                    value={action.payload.repeat === 'yearly' ? 'yearly' : 'none'}
                    dark={isDark}
                    size="sm"
                    variant="bordered"
                    options={[
                      { value: 'none', label: t.countdownRepeatNone },
                      { value: 'yearly', label: t.countdownRepeatYearly },
                    ]}
                    onChange={(repeat) => patchCountdown({ repeat })}
                  />
                </div>
              )}
            </div>
            {action.kind === 'add_countdown' && action.payload.mode === 'date' && (
              <p className={`text-[11px] ${mutedText}`}>
                {action.payload.pinToDesktop
                  ? `将同时创建独立桌面小组件（${action.payload.width ?? 2}×${action.payload.height ?? 2}）`
                  : '将添加到目标日列表（会在全部/轮播小组件中显示）'}
              </p>
            )}
          </div>
        );
      })()}

      {action.kind === 'pin_countdown_widget' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
            }`}
          >
            <div>{action.payload.title}</div>
            <div className={`mt-0.5 text-[11.5px] font-normal tabular-nums ${mutedText}`}>
              {action.payload.targetDate} · 独立桌面小组件 {action.payload.width}×{action.payload.height}
            </div>
          </div>
        </div>
      )}

      {action.kind === 'delete_countdown' && (
        <div className="space-y-1.5">
          <div
            className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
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
            <p className={`text-[11.5px] ${isDark ? 'text-[#ff6961]' : 'text-[#bf3138]'}`}>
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
            <MacSelect<'desktop' | 'dock'>
              disabled={!isPending}
              ariaLabel={t.aiAssistantBookmarkTarget}
              value={action.payload.target}
              dark={isDark}
              size="sm"
              variant="bordered"
              className="w-full justify-between"
              options={[
                { value: 'desktop', label: t.aiAssistantBookmarkTargetDesktop },
                { value: 'dock', label: t.aiAssistantBookmarkTargetDock },
              ]}
              onChange={(target) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, target },
                })
              }
            />

            <MacSelect<'icon' | 'text'>
              disabled={!isPending}
              ariaLabel={t.aiAssistantBookmarkIconMode}
              value={action.payload.previewType}
              dark={isDark}
              size="sm"
              variant="bordered"
              className="w-full justify-between"
              options={[
                { value: 'icon', label: t.aiAssistantBookmarkIconAuto },
                { value: 'text', label: t.aiAssistantBookmarkIconText },
              ]}
              onChange={(previewType) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, previewType },
                })
              }
            />

            {action.payload.previewType === 'icon' && (
              <MacSelect<'cover' | 'contain'>
                disabled={!isPending}
                ariaLabel="Icon fit"
                value={action.payload.iconFit === 'contain' ? 'contain' : 'cover'}
                dark={isDark}
                size="sm"
                variant="bordered"
                className="w-full justify-between"
                options={[
                  { value: 'cover', label: t.aiAssistantBookmarkIconFitCover },
                  { value: 'contain', label: t.aiAssistantBookmarkIconFitContain },
                ]}
                onChange={(iconFit) =>
                  onUpdate({
                    ...action,
                    payload: { ...action.payload, iconFit },
                  })
                }
              />
            )}
          </div>

          {action.payload.previewType === 'text' && (
            <div className="flex items-center gap-1.5">
              <span className={`text-[11.5px] ${mutedText}`}>{t.aiAssistantCountdownColor}</span>
              {['#007aff', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#242426'].map((c) => {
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
            <p className={`text-[11.5px] ${isDark ? 'text-[#ffd60a]' : 'text-[#ffb340]'}`}>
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
                isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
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
              <p className={`text-[11.5px] ${isDark ? 'text-[#ff6961]' : 'text-[#bf3138]'}`}>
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
              <MacSelect<'desktop' | 'dock'>
                disabled={!isPending}
                ariaLabel={t.aiAssistantBookmarkTarget}
                value={action.payload.target}
                dark={isDark}
                size="sm"
                variant="bordered"
                className="w-full justify-between"
                options={[
                  { value: 'desktop', label: t.aiAssistantBookmarkTargetDesktop },
                  { value: 'dock', label: t.aiAssistantBookmarkTargetDock },
                ]}
                onChange={(target) =>
                  onUpdate({
                    ...action,
                    payload: { ...action.payload, target },
                  })
                }
              />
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
                    isDark ? 'text-[#1ea5fc] hover:text-white' : 'text-[#007aff] hover:text-[#4662b2]'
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
                isDark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-black/[0.07] bg-[#f2f2f7]'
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

      {action.kind === 'add_weather_city' && (() => {
        const p = action.payload;
        const region = [p.adm1, p.adm2 && p.adm2 !== p.name ? p.adm2 : '']
          .filter(Boolean)
          .join(' · ');
        const cannotConfirm = !p.locationId || p.lookupStatus === 'missing_config' || p.lookupStatus === 'not_found';
        return (
          <div className="space-y-1.5 text-[12px]">
            <div
              className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 ${
                isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
              }`}
            >
              <CloudSun className="h-4 w-4 shrink-0 text-[#007aff]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{p.name || p.query}</div>
                {region && (
                  <div className={`mt-0.5 truncate text-[11px] ${mutedText}`}>{region}</div>
                )}
              </div>
              {p.alreadySaved && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                    isDark ? 'bg-[#ffd60a]/16 text-[#ffd60a]' : 'bg-[#ffcc00]/20 text-[#a97d4f]'
                  }`}
                >
                  {t.aiAssistantWeatherCityAlreadySaved}
                </span>
              )}
            </div>
            {cannotConfirm && (
              <div
                className={`rounded-[8px] px-2.5 py-1.5 text-[11.5px] leading-relaxed ${
                  isDark
                    ? 'bg-[#ff9f0a]/12 text-[#fecb4d] ring-1 ring-inset ring-[#ff9f0a]/24'
                    : 'bg-[#ff9500]/10 text-[#b25000] ring-1 ring-inset ring-[#ff9500]/20'
                }`}
              >
                {p.lookupStatus === 'missing_config'
                  ? t.aiAssistantWeatherMissingConfigHint
                  : p.errorMessage || t.aiAssistantWeatherCityNotFoundHint}
              </div>
            )}
          </div>
        );
      })()}

      {action.kind === 'remove_weather_city' && (() => {
        const p = action.payload;
        const region = [p.adm1, p.adm2 && p.adm2 !== p.name ? p.adm2 : '']
          .filter(Boolean)
          .join(' · ');
        return (
          <div className="space-y-1.5 text-[12px]">
            <div
              className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 ${
                isDark ? 'bg-[#ff453a]/10 text-white/92' : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]'
              }`}
            >
              <CloudSun className="h-4 w-4 shrink-0 text-[#ff3b30]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{p.name}</div>
                {region && (
                  <div className={`mt-0.5 truncate text-[11px] ${mutedText}`}>{region}</div>
                )}
              </div>
            </div>
            <p className={`text-[11px] ${mutedText}`}>{t.aiAssistantDeleteHint}</p>
          </div>
        );
      })()}

      {action.kind === 'request_browser_permission' && (
        <div className="space-y-1.5">
          <div
            className={`flex items-start gap-2.5 rounded-[10px] px-3 py-2.5 ${
              isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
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

      {action.kind === 'reply_email' && (
        <div className="space-y-2 text-[12px]">
          <div
            className={`rounded-[10px] px-3 py-2 text-[11.5px] leading-relaxed ${
              isDark
                ? 'bg-[#ff9f0a]/12 text-[#fecb4d] ring-1 ring-inset ring-[#ff9f0a]/28'
                : 'bg-[#ff9500]/10 text-[#b25000] ring-1 ring-inset ring-[#ff9500]/22'
            }`}
          >
            {t.aiAssistantMailIrreversibleHint}
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <div className={`text-[11px] ${mutedText}`}>
              {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()}
              {action.payload.replyAll ? ` · ${t.aiAssistantMailReplyAll}` : ''}
              {action.payload.to ? ` · ${t.aiAssistantMailTo}: ${action.payload.to}` : ''}
              {action.payload.cc ? ` · ${t.aiAssistantMailCc}: ${action.payload.cc}` : ''}
              {action.payload.bcc ? ` · ${t.aiAssistantMailBcc}: ${action.payload.bcc}` : ''}
            </div>
            {action.payload.subject && (
              <div className="truncate font-medium">
                {t.aiAssistantMailSubject}: {action.payload.subject}
              </div>
            )}
            <textarea
              value={action.payload.body}
              disabled={!isEditable}
              rows={4}
              aria-label={t.aiAssistantMailBody}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, body: e.target.value },
                })
              }
              className={`w-full rounded-[9px] border px-2.5 py-2 text-[12px] leading-relaxed outline-none disabled:opacity-70 ${
                isDark
                  ? 'border-white/[0.12] bg-white/[0.06] text-white/92 focus:border-[#0a84ff]'
                  : 'border-black/[0.1] bg-black/[0.03] text-[#1c1c1e] focus:border-[#007aff]'
              }`}
            />
          </div>
        </div>
      )}

      {action.kind === 'trash_email' && (
        <div className="space-y-1.5 text-[12px]">
          <div
            className={`rounded-[10px] px-3 py-2 text-[11.5px] leading-relaxed ${
              isDark
                ? 'bg-[#ff453a]/14 text-[#e99475] ring-1 ring-inset ring-[#ff453a]/25'
                : 'bg-[#ff3b30]/[0.08] text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/20'
            }`}
          >
            {t.aiAssistantMailTrashHint}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()} ·{' '}
            {t.aiAssistantMailMessageIdLabel}: {action.payload.messageId}
          </div>
          {action.payload.subject && (
            <div className="font-medium">
              {t.aiAssistantMailSubject}: {action.payload.subject}
            </div>
          )}
          {action.payload.from && <div className={mutedText}>{action.payload.from}</div>}
        </div>
      )}

      {action.kind === 'mark_emails_read' && (
        <div className="space-y-1.5 text-[12px]">
          <div className="font-medium">
            {action.payload.markAllUnread
              ? t.aiAssistantMailMarkReadAllUnread
              : action.payload.read
              ? t.aiAssistantMailMarkReadTarget
              : t.aiAssistantMailMarkUnreadTarget}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()}
          </div>
          {action.payload.items.length > 0 && (
            <div
              className={`max-h-[160px] space-y-1 overflow-y-auto rounded-[10px] border p-2 ${
                isDark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-black/[0.07] bg-[#f2f2f7]'
              }`}
            >
              {action.payload.items.map((item) => (
                <div key={`${item.provider}:${item.messageId}`} className="truncate text-[11.5px]">
                  <span className={`mr-1.5 text-[10.5px] uppercase ${mutedText}`}>
                    {item.provider}
                  </span>
                  <span className="font-medium">{item.subject || item.messageId}</span>
                  {item.from && <span className={`ml-1.5 ${mutedText}`}>{item.from}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {action.kind === 'batch_trash_emails' && (
        <div className="space-y-1.5 text-[12px]">
          <div
            className={`rounded-[10px] px-3 py-2 text-[11.5px] leading-relaxed ${
              isDark
                ? 'bg-[#ff453a]/14 text-[#e99475] ring-1 ring-inset ring-[#ff453a]/25'
                : 'bg-[#ff3b30]/[0.08] text-[#d70015] ring-1 ring-inset ring-[#ff3b30]/20'
            }`}
          >
            {t.aiAssistantMailBatchTrashHint.replace('{count}', String(action.payload.items.length))}
          </div>
          <div
            className={`max-h-[180px] space-y-1.5 overflow-y-auto rounded-[10px] border p-2 ${
              isDark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-black/[0.07] bg-[#ffffff]'
            }`}
          >
            {action.payload.items.map((item) => (
              <div key={`${item.provider}:${item.messageId}`} className="min-w-0">
                <div className="truncate text-[12px] font-medium">
                  <span className={`mr-1.5 text-[10.5px] uppercase ${mutedText}`}>
                    {item.provider}
                  </span>
                  {item.subject || item.messageId}
                </div>
                {item.from && <div className={`truncate text-[11px] ${mutedText}`}>{item.from}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {action.kind === 'send_email' && (
        <div className="space-y-2 text-[12px]">
          <div
            className={`rounded-[10px] px-3 py-2 text-[11.5px] leading-relaxed ${
              isDark
                ? 'bg-[#ff9f0a]/12 text-[#fecb4d] ring-1 ring-inset ring-[#ff9f0a]/28'
                : 'bg-[#ff9500]/10 text-[#b25000] ring-1 ring-inset ring-[#ff9500]/22'
            }`}
          >
            {t.aiAssistantMailIrreversibleHint}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()}
            {action.payload.cc ? ` · ${t.aiAssistantMailCc}: ${action.payload.cc}` : ''}
            {action.payload.bcc ? ` · ${t.aiAssistantMailBcc}: ${action.payload.bcc}` : ''}
          </div>
          <input
            type="text"
            disabled={!isEditable}
            value={action.payload.to}
            aria-label={t.aiAssistantMailTo}
            placeholder={t.aiAssistantMailToPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, to: e.target.value },
              })
            }
            className={`w-full ${inputCls}`}
          />
          <input
            type="text"
            disabled={!isEditable}
            value={action.payload.subject}
            aria-label={t.aiAssistantMailSubject}
            placeholder={t.aiAssistantMailSubjectPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, subject: e.target.value },
              })
            }
            className={`w-full font-medium ${inputCls}`}
          />
          <textarea
            value={action.payload.body}
            disabled={!isEditable}
            rows={4}
            aria-label={t.aiAssistantMailNewBody}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, body: e.target.value },
              })
            }
            className={`w-full rounded-[9px] border px-2.5 py-2 text-[12px] leading-relaxed outline-none disabled:opacity-70 ${
              isDark
                ? 'border-white/[0.12] bg-white/[0.06] text-white/92 focus:border-[#0a84ff]'
                : 'border-black/[0.1] bg-black/[0.03] text-[#1c1c1e] focus:border-[#007aff]'
            }`}
          />
        </div>
      )}

      {action.kind === 'archive_emails' && (
        <div className="space-y-1.5 text-[12px]">
          <div className={mutedText}>
            {t.aiAssistantMailArchiveHint.replace('{count}', String(action.payload.items.length))}
          </div>
          <div
            className={`max-h-[180px] space-y-1.5 overflow-y-auto rounded-[10px] border p-2 ${
              isDark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-black/[0.07] bg-[#f2f2f7]'
            }`}
          >
            {action.payload.items.map((item) => (
              <div key={`${item.provider}:${item.messageId}`} className="min-w-0">
                <div className="truncate text-[12px] font-medium">
                  <span className={`mr-1.5 text-[10.5px] uppercase ${mutedText}`}>
                    {item.provider}
                  </span>
                  {item.subject || item.messageId}
                </div>
                {item.from && <div className={`truncate text-[11px] ${mutedText}`}>{item.from}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {action.kind === 'star_email' && (
        <div className="space-y-1.5 text-[12px]">
          <div className={mutedText}>
            {action.payload.starred
              ? t.aiAssistantMailStarAddHint
              : t.aiAssistantMailStarRemoveHint}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()} ·{' '}
            {t.aiAssistantMailMessageIdLabel}: {action.payload.messageId}
          </div>
          {action.payload.subject && (
            <div className="font-medium">
              {t.aiAssistantMailSubject}: {action.payload.subject}
            </div>
          )}
          {action.payload.from && <div className={mutedText}>{action.payload.from}</div>}
        </div>
      )}

      {action.kind === 'restore_email' && (
        <div className="space-y-1.5 text-[12px]">
          <div className={mutedText}>{t.aiAssistantMailRestoreHint}</div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()} ·{' '}
            {t.aiAssistantMailMessageIdLabel}: {action.payload.messageId}
          </div>
          {action.payload.subject && (
            <div className="font-medium">
              {t.aiAssistantMailSubject}: {action.payload.subject}
            </div>
          )}
          {action.payload.from && <div className={mutedText}>{action.payload.from}</div>}
        </div>
      )}

      {action.kind === 'create_draft' && (
        <div className="space-y-2 text-[12px]">
          <div className={mutedText}>{t.aiAssistantMailDraftHint}</div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()}
            {action.payload.cc ? ` · ${t.aiAssistantMailCc}: ${action.payload.cc}` : ''}
            {action.payload.bcc ? ` · ${t.aiAssistantMailBcc}: ${action.payload.bcc}` : ''}
          </div>
          <input
            type="text"
            disabled={!isEditable}
            value={action.payload.to}
            aria-label={t.aiAssistantMailTo}
            placeholder={t.aiAssistantMailToPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, to: e.target.value },
              })
            }
            className={`w-full ${inputCls}`}
          />
          <input
            type="text"
            disabled={!isEditable}
            value={action.payload.subject}
            aria-label={t.aiAssistantMailSubject}
            placeholder={t.aiAssistantMailSubjectPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, subject: e.target.value },
              })
            }
            className={`w-full font-medium ${inputCls}`}
          />
          <textarea
            value={action.payload.body}
            disabled={!isEditable}
            rows={4}
            aria-label={t.aiAssistantMailNewBody}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, body: e.target.value },
              })
            }
            className={`w-full rounded-[9px] border px-2.5 py-2 text-[12px] leading-relaxed outline-none disabled:opacity-70 ${
              isDark
                ? 'border-white/[0.12] bg-white/[0.06] text-white/92 focus:border-[#0a84ff]'
                : 'border-black/[0.1] bg-black/[0.03] text-[#1c1c1e] focus:border-[#007aff]'
            }`}
          />
        </div>
      )}

      {action.kind === 'forward_email' && (
        <div className="space-y-2 text-[12px]">
          <div
            className={`rounded-[10px] px-3 py-2 text-[11.5px] leading-relaxed ${
              isDark
                ? 'bg-[#ff9f0a]/12 text-[#fecb4d] ring-1 ring-inset ring-[#ff9f0a]/28'
                : 'bg-[#ff9500]/10 text-[#b25000] ring-1 ring-inset ring-[#ff9500]/22'
            }`}
          >
            {t.aiAssistantMailIrreversibleHint}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()}
            {action.payload.cc ? ` · ${t.aiAssistantMailCc}: ${action.payload.cc}` : ''}
          </div>
          {action.payload.subject && (
            <div className="truncate font-medium">
              {t.aiAssistantMailSubject}: {action.payload.subject}
            </div>
          )}
          <input
            type="text"
            disabled={!isEditable}
            value={action.payload.to}
            aria-label={t.aiAssistantMailTo}
            placeholder={t.aiAssistantMailToPlaceholder}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, to: e.target.value },
              })
            }
            className={`w-full ${inputCls}`}
          />
          <textarea
            value={action.payload.comment}
            disabled={!isEditable}
            rows={3}
            placeholder={t.aiAssistantMailForwardComment}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, comment: e.target.value },
              })
            }
            className={`w-full rounded-[9px] border px-2.5 py-2 text-[12px] leading-relaxed outline-none disabled:opacity-70 ${
              isDark
                ? 'border-white/[0.12] bg-white/[0.06] text-white/92 focus:border-[#0a84ff]'
                : 'border-black/[0.1] bg-black/[0.03] text-[#1c1c1e] focus:border-[#007aff]'
            }`}
          />
        </div>
      )}

      {action.kind === 'mark_spam' && (
        <div className="space-y-1.5 text-[12px]">
          <div className={mutedText}>
            {action.payload.spam
              ? t.aiAssistantMailSpamAddHint
              : t.aiAssistantMailSpamRemoveHint}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()} ·{' '}
            {t.aiAssistantMailMessageIdLabel}: {action.payload.messageId}
          </div>
          {action.payload.subject && (
            <div className="font-medium">
              {t.aiAssistantMailSubject}: {action.payload.subject}
            </div>
          )}
          {action.payload.from && <div className={mutedText}>{action.payload.from}</div>}
        </div>
      )}

      {action.kind === 'move_email' && (
        <div className="space-y-1.5 text-[12px]">
          <div className={mutedText}>
            {t.aiAssistantMailMoveHint.replace(
              '{folder}',
              action.payload.folderName || action.payload.folderId
            )}
          </div>
          <div className={`text-[11px] ${mutedText}`}>
            {t.aiAssistantMailProviderLabel}: {action.payload.provider.toUpperCase()} ·{' '}
            {t.aiAssistantMailMessageIdLabel}: {action.payload.messageId}
          </div>
          {action.payload.subject && (
            <div className="font-medium">
              {t.aiAssistantMailSubject}: {action.payload.subject}
            </div>
          )}
          {action.payload.from && <div className={mutedText}>{action.payload.from}</div>}
        </div>
      )}

      {action.kind === 'block_sender' && (
        <div className="space-y-2 text-[12px]">
          <div className={mutedText}>{t.aiAssistantMailBlockHint}</div>
          <div className="flex flex-wrap gap-1.5">
            {(['trash', 'spam', 'archive'] as const).map((mode) => {
              const active = action.payload.mode === mode;
              const label =
                mode === 'trash'
                  ? t.aiAssistantMailBlockModeTrash
                  : mode === 'spam'
                  ? t.aiAssistantMailBlockModeSpam
                  : t.aiAssistantMailBlockModeArchive;
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={!isEditable}
                  onClick={() =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, mode },
                    })
                  }
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer disabled:cursor-default disabled:opacity-65 ${
                    active
                      ? isDark
                        ? 'border-[#ff6961]/55 bg-[#ff453a]/24 text-[#f29c98]'
                        : 'border-[#ff3b30]/40 bg-[#ff3b30]/12 text-[#d70015]'
                      : isDark
                      ? 'border-white/[0.12] bg-white/[0.04] text-white/70 hover:bg-white/[0.1]'
                      : 'border-black/[0.08] bg-black/[0.03] text-[#6c6c70] hover:bg-black/[0.06]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="space-y-1">
            {action.payload.senders.map((sender) => (
              <div
                key={sender}
                className={`rounded-[8px] px-2.5 py-1 font-mono text-[11.5px] ${
                  isDark ? 'bg-white/[0.05] text-white/88' : 'bg-black/[0.035] text-[#1c1c1e]'
                }`}
              >
                {sender}
              </div>
            ))}
          </div>
          <div className={`text-[11px] ${mutedText}`}>{t.aiAssistantMailBlockScopeHint}</div>
        </div>
      )}

      {action.kind === 'unsubscribe_email' && (() => {
        const hasSelectedMailto = action.payload.items.some(
          (item) => item.selected && item.method === 'mailto'
        );
        const hasExecutableSelected = action.payload.items.some(
          (item) =>
            item.selected && (item.method === 'one_click' || item.method === 'mailto')
        );
        const hasOnlyManualLinks = action.payload.items.every(
          (item) => item.method === 'open_url'
        );
        return (
          <div className="space-y-2 text-[12px]">
            <div className={mutedText}>{t.aiAssistantMailUnsubHint}</div>
            <div className="space-y-1.5">
              {action.payload.items.map((item) => {
                const canToggle =
                  isEditable && (item.method === 'one_click' || item.method === 'mailto');
                const openUrl = item.fallbackOpenUrl || (item.method === 'open_url' ? item.httpsUrl : undefined);
                const methodLabel =
                  item.method === 'one_click'
                    ? t.aiAssistantMailUnsubMethodOneClick
                    : item.method === 'mailto'
                    ? t.aiAssistantMailUnsubMethodMailto
                    : t.aiAssistantMailUnsubMethodOpenUrl;
                return (
                  <div
                    key={item.id}
                    className={`flex items-start justify-between gap-2 rounded-[10px] border px-2.5 py-2 ${
                      isDark
                        ? 'border-white/[0.08] bg-white/[0.035]'
                        : 'border-black/[0.06] bg-black/[0.025]'
                    }`}
                  >
                    <label
                      className={`flex min-w-0 flex-1 items-start gap-2 ${
                        canToggle ? 'cursor-pointer' : ''
                      }`}
                    >
                      {(item.method === 'one_click' || item.method === 'mailto') && (
                        <input
                          type="checkbox"
                          checked={item.selected}
                          disabled={!canToggle}
                          onChange={(e) =>
                            onUpdate({
                              ...action,
                              payload: {
                                items: action.payload.items.map((entry) =>
                                  entry.id === item.id
                                    ? { ...entry, selected: e.target.checked }
                                    : entry
                                ),
                              },
                            })
                          }
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#007aff]"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-medium">
                            {item.from || item.subject || item.mailtoAddress || item.httpsUrl}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                              isDark
                                ? 'bg-white/[0.1] text-white/75'
                                : 'bg-black/[0.06] text-[#48484a]'
                            }`}
                          >
                            {methodLabel}
                          </span>
                          {item.resultStatus === 'ok' && (
                            <span className="rounded-full bg-[#34c759]/18 px-1.5 py-0.5 text-[10px] font-medium text-[#248a3d] dark:text-[#a2ec8e]">
                              {t.aiAssistantMailUnsubOk}
                            </span>
                          )}
                          {item.resultStatus === 'failed' && (
                            <span className="rounded-full bg-[#ff3b30]/14 px-1.5 py-0.5 text-[10px] font-medium text-[#d70015] dark:text-[#e99475]">
                              {t.aiAssistantMailUnsubFailed}
                            </span>
                          )}
                        </div>
                        {item.subject && item.from && (
                          <div className={`truncate text-[11px] ${mutedText}`}>{item.subject}</div>
                        )}
                        {item.method === 'mailto' && item.mailtoAddress && (
                          <div className={`truncate font-mono text-[10.5px] ${mutedText}`}>
                            {item.mailtoAddress}
                          </div>
                        )}
                        {item.errorMessage && (
                          <div className={`text-[10.5px] ${isDark ? 'text-[#e99475]' : 'text-[#d70015]'}`}>
                            {item.errorMessage}
                          </div>
                        )}
                      </div>
                    </label>
                    {openUrl && (
                      <button
                        type="button"
                        onClick={() => window.open(openUrl, '_blank', 'noopener,noreferrer')}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                          isDark
                            ? 'border-white/[0.14] bg-white/[0.06] text-white/85 hover:bg-white/[0.12]'
                            : 'border-black/[0.1] bg-white text-[#1c1c1e] hover:bg-black/[0.04]'
                        }`}
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{t.aiAssistantMailUnsubOpenPage}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {hasSelectedMailto && (
              <div className={`text-[11px] ${isDark ? 'text-[#fecb4d]' : 'text-[#b25000]'}`}>
                {t.aiAssistantMailUnsubMailtoHint}
              </div>
            )}
            {isPending && !hasExecutableSelected && hasOnlyManualLinks && (
              <div className={`text-[11px] ${mutedText}`}>
                {t.aiAssistantMailUnsubManualOnlyHint}
              </div>
            )}
          </div>
        );
      })()}

      {supportsMailAttachments && (isPending || mailAttachments.length > 0) && (
        <div className="mt-2 space-y-1.5 text-[11.5px]">
          {isPending && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={attachmentInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => void handleSelectMailAttachments(e.target.files)}
              />
              <button
                type="button"
                disabled={!isEditable}
                onClick={() => attachmentInputRef.current?.click()}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                  isDark
                    ? 'border-white/[0.12] bg-white/[0.06] text-white/80 hover:bg-white/[0.12]'
                    : 'border-black/[0.08] bg-[#f2f2f7] text-[#1c1c1e] hover:bg-black/[0.06]'
                }`}
              >
                <Paperclip className="h-3 w-3" />
                <span>{t.aiAssistantMailAddAttachment}</span>
              </button>
              <span className={`text-[10.5px] ${mutedText}`}>{t.aiAssistantMailAttachmentLimit}</span>
            </div>
          )}
          {attachmentError && (
            <div className={`text-[11px] ${isDark ? 'text-[#e99475]' : 'text-[#d70015]'}`}>
              {attachmentError}
            </div>
          )}
          {mailAttachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {mailAttachments.map((att, idx) => (
                <span
                  key={`${att.filename}:${idx}`}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] ${
                    isDark ? 'bg-white/[0.08] text-white/85' : 'bg-black/[0.05] text-[#1c1c1e]'
                  }`}
                >
                  <Paperclip className="h-2.5 w-2.5 shrink-0 opacity-70" />
                  <span className="max-w-[160px] truncate">{att.filename}</span>
                  <span className={`text-[10px] ${mutedText}`}>{formatBytes(att.size)}</span>
                  {isEditable && (
                    <button
                      type="button"
                      aria-label={t.aiAssistantCancel}
                      onClick={() =>
                        setMailAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {isPending && (
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onCancel(action.id)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
              isDark
                ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
                : 'bg-black/[0.05] text-[#6c6c70] hover:bg-black/[0.09]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
            <span>{t.aiAssistantCancel}</span>
          </button>
          <button
            type="button"
            disabled={
              busy ||
              (action.kind === 'subscribe_calendar' && !action.payload.url.trim()) ||
              (action.kind === 'batch_update_calendar_events' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_delete_calendar_events' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_update_todos' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_complete_todos' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_delete_todos' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'reschedule_todos' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'reschedule_calendar_events' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'plan_time_blocks' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'respond_calendar_notification' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_move_notes' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_delete_notes' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'batch_pin_notes' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'add_weather_city' && !action.payload.locationId) ||
              (action.kind === 'add_world_clock_city' && Boolean(action.payload.alreadySaved)) ||
              (action.kind === 'batch_remove_world_clock_cities' &&
                !action.payload.items.some((it) => it.selected)) ||
              (action.kind === 'reply_email' && !action.payload.body.trim()) ||
              (action.kind === 'send_email' &&
                (!action.payload.to.trim() || !action.payload.body.trim())) ||
              (action.kind === 'create_draft' && !action.payload.body.trim()) ||
              (action.kind === 'forward_email' && !action.payload.to.trim()) ||
              (action.kind === 'block_sender' && action.payload.senders.length === 0) ||
              (action.kind === 'unsubscribe_email' &&
                !action.payload.items.some(
                  (item) =>
                    item.selected && (item.method === 'one_click' || item.method === 'mailto')
                ))
            }
            onClick={() =>
              onConfirm(
                action.id,
                supportsMailAttachments && mailAttachments.length > 0
                  ? mailAttachments
                  : undefined
              )
            }
            className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
              busy ? 'disabled:cursor-wait disabled:opacity-75' : ''
            } ${confirmBtnCls}`}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : action.kind === 'request_browser_permission' ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : action.kind === 'reply_email' ||
              action.kind === 'send_email' ||
              action.kind === 'forward_email' ? (
              <Send className="h-3.5 w-3.5" />
            ) : isDelete ? (
              <Trash2 className="h-3.5 w-3.5" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>
              {busy
                ? t.aiAssistantMailProcessing
                : action.kind === 'request_browser_permission'
                ? t.aiAssistantPermissionConfirm
                : action.kind === 'reply_email'
                ? t.aiAssistantMailConfirmSend
                : action.kind === 'send_email'
                ? t.aiAssistantMailConfirmSendNew
                : action.kind === 'create_draft'
                ? t.aiAssistantMailConfirmDraft
                : action.kind === 'forward_email'
                ? t.aiAssistantMailConfirmForward
                : action.kind === 'block_sender'
                ? t.aiAssistantMailBlockConfirm
                : action.kind === 'subscribe_calendar'
                ? t.aiAssistantCalendarSubConfirm
                : action.kind === 'refresh_calendar_subscriptions'
                ? t.aiAssistantCalendarSubRefreshConfirm
                : action.kind === 'export_calendar_ics'
                ? t.aiAssistantCalendarExportConfirm
                : action.kind === 'focus_calendar'
                ? t.aiAssistantCalendarFocusConfirm
                : action.kind === 'focus_todo'
                ? t.aiAssistantTodoFocusConfirm
                : action.kind === 'unsubscribe_email'
                ? t.aiAssistantMailUnsubConfirm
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
