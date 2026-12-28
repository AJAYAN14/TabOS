import React from 'react';
import { Check, CheckCheck, Copy, FileText, Loader2, RotateCcw } from 'lucide-react';
import {
  buildAttachmentPlaceholderLine,
  type AiPendingAttachment,
} from '../../../platform/aiAttachments';
import type { AiUiMessage } from '../../../platform/aiSessions';
import type { AiProposedAction } from '../../../engine/aiTools';
import type { CalendarGroup, TodoList } from '../../../types';
import type { DisplayAccountState } from '../../../services/supabase/accountPreview';
import type { useT } from '../../../i18n';
import type { MailAttachmentInput } from '../../../platform/mail/types';
import { AiActionCard } from '../AiActionCard';
import { AiMarkdownContent } from '../AiMarkdownContent';
import {
  stripUserAttachmentPlaceholders,
  type MsgContextMenuState,
} from './aiAssistantUtils';
import { GrokBotAvatar } from './GrokBotAvatar';
import { UserChatAvatar } from './UserChatAvatar';

interface AiMessageItemProps {
  msg: AiUiMessage;
  idx: number;
  isLastMessage: boolean;
  sending: boolean;
  aiReady: boolean;
  statusHint: string;
  copiedMsgId: string | null;
  memAttachments: AiPendingAttachment[];
  petColor: string;
  isDark: boolean;
  isFullscreen: boolean;
  calendars: CalendarGroup[];
  todoLists: TodoList[];
  accountDisplay: DisplayAccountState;
  textSecondary: string;
  primaryBtnClass: string;
  t: ReturnType<typeof useT>;
  onOpenMsgContextMenu: (menu: MsgContextMenuState) => void;
  onCopyMessage: (msgId: string, text: string) => void;
  onRegenerate: (assistantMsgId: string) => void;
  onUpdateAction: (msgId: string, nextAction: AiProposedAction) => void;
  onConfirmAction: (msgId: string, actionId: string, attachments?: MailAttachmentInput[]) => void;
  onCancelAction: (msgId: string, actionId: string) => void;
  onUndoAction: (msgId: string, actionId: string) => void;
  onConfirmAll: (msgId: string) => void;
}

export const AiMessageItem: React.FC<AiMessageItemProps> = ({
  msg,
  idx,
  isLastMessage,
  sending,
  aiReady,
  statusHint,
  copiedMsgId,
  memAttachments,
  petColor,
  isDark,
  isFullscreen,
  calendars,
  todoLists,
  accountDisplay,
  textSecondary,
  primaryBtnClass,
  t,
  onOpenMsgContextMenu,
  onCopyMessage,
  onRegenerate,
  onUpdateAction,
  onConfirmAction,
  onCancelAction,
  onUndoAction,
  onConfirmAll,
}) => {
  const isUser = msg.role === 'user';
  const isLatestAssistant = !isUser && isLastMessage;
  const isStreamingThis = isLatestAssistant && sending;
  const pendingCount =
    msg.actions?.filter((a) => a.status === 'pending').length ?? 0;
  const isCopied = copiedMsgId === msg.id;
  const placeholderPrefix =
    memAttachments.length > 0
      ? buildAttachmentPlaceholderLine(memAttachments)
      : '';
  const displayUserText =
    isUser && placeholderPrefix && msg.content.startsWith(placeholderPrefix)
      ? msg.content.slice(placeholderPrefix.length).trimStart()
      : msg.content;
  const copyableText = isUser ? stripUserAttachmentPlaceholders(msg.content) : msg.content;
  const showCopyBtn = Boolean(copyableText) && !isStreamingThis;
  const showRegenerateBtn =
    isLatestAssistant && !sending && aiReady && idx > 0;
  const msgActionBtnCls = isDark
    ? 'text-[#8e8e93] hover:bg-white/[0.08] hover:text-white'
    : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1d1d1f]';

  const showBubble =
    Boolean(displayUserText) ||
    msg.error ||
    (!isUser && sending && isLastMessage);

  return (
    <div
      className={`group flex items-start ${isUser ? 'justify-end gap-3' : 'gap-0.5'}`}
    >
      {!isUser && (
        <GrokBotAvatar
          color={petColor}
          scribbling={isStreamingThis}
          fastWriting={isStreamingThis && Boolean(displayUserText)}
          hasError={Boolean(msg.error)}
          isDark={isDark}
          animated
        />
      )}

      <div className={`min-w-0 ${isUser ? 'max-w-[82%]' : 'flex-1'}`}>
        <>
          {isUser && memAttachments.length > 0 && (
            <div className="mb-1.5 flex flex-wrap justify-end gap-2">
              {memAttachments.map((att) =>
                att.kind === 'image' && att.previewUrl ? (
                  <img
                    key={att.id}
                    src={att.previewUrl}
                    alt={att.name}
                    className={`max-h-[220px] max-w-[260px] rounded-2xl object-cover border ${
                      isDark ? 'border-white/[0.12]' : 'border-black/[0.08]'
                    }`}
                  />
                ) : (
                  <div
                    key={att.id}
                    className={`inline-flex max-w-[220px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12.5px] font-medium ${
                      isDark
                        ? 'border-white/[0.14] bg-white/[0.08] text-white/88'
                        : 'border-black/[0.08] bg-black/[0.04] text-[#1d1d1f]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{att.name}</span>
                  </div>
                )
              )}
            </div>
          )}
          {showBubble && (
            <div
              onContextMenu={(e) => {
                if (!showCopyBtn && !showRegenerateBtn) return;
                const selection = window.getSelection()?.toString() ?? '';
                if (selection.length > 0) return;
                e.preventDefault();
                e.stopPropagation();
                onOpenMsgContextMenu({
                  msgId: msg.id,
                  x: e.clientX,
                  y: e.clientY,
                  canCopy: showCopyBtn,
                  canRegenerate: showRegenerateBtn,
                });
              }}
              className={`text-[15.5px] leading-[27px] break-words select-text cursor-text ${
                isUser
                  ? `whitespace-pre-wrap rounded-2xl rounded-br-md px-4 py-2.5 ${
                      isDark
                        ? 'bg-[#f5f5f7] text-[#1d1d1f]'
                        : 'bg-[#1d1d1f] text-white'
                    }`
                  : isDark
                  ? 'text-[#e5e5ea]'
                  : 'text-[#2c2c2e]'
              }`}
            >
              {displayUserText ? (
                isUser ? (
                  displayUserText
                ) : (
                  <AiMarkdownContent content={displayUserText} isDark={isDark} />
                )
              ) : (
                <span className={`inline-flex items-center gap-1.5 ${textSecondary}`}>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{statusHint || '…'}</span>
                </span>
              )}
              {msg.error && (
                <p
                  className={`mt-1.5 text-[13px] ${
                    isDark ? 'text-[#ff6961]' : 'text-[#ff3b30]'
                  }`}
                >
                  {msg.error}
                </p>
              )}
            </div>
          )}
        </>

        {msg.actions && msg.actions.length > 0 && (
          <div className="mt-3 space-y-2.5">
            {pendingCount > 1 && (
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => onConfirmAll(msg.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${primaryBtnClass}`}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>
                    {t.aiAssistantConfirmAll} ({pendingCount})
                  </span>
                </button>
              </div>
            )}
            <div
              className={`grid grid-cols-1 gap-2.5 ${
                isFullscreen && msg.actions.length > 1 ? 'sm:grid-cols-2' : ''
              }`}
            >
              {msg.actions.map((act) => (
                <AiActionCard
                  key={act.id}
                  action={act}
                  calendars={calendars}
                  todoLists={todoLists}
                  isDark={isDark}
                  onUpdate={(nextAct) => onUpdateAction(msg.id, nextAct)}
                  onConfirm={(actId, attachments) => onConfirmAction(msg.id, actId, attachments)}
                  onCancel={(actId) => onCancelAction(msg.id, actId)}
                  onUndo={(actId) => onUndoAction(msg.id, actId)}
                />
              ))}
            </div>
          </div>
        )}

        {(showCopyBtn || showRegenerateBtn) && (
          <div
            className={`mt-1.5 flex items-center gap-1 transition-opacity duration-150 ${
              isUser ? 'justify-end' : 'justify-start'
            } ${
              isCopied
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
            }`}
          >
            {showCopyBtn && (
              <button
                type="button"
                onClick={() => onCopyMessage(msg.id, copyableText)}
                title={isCopied ? t.aiAssistantCopied : t.aiAssistantCopy}
                aria-label={isCopied ? t.aiAssistantCopied : t.aiAssistantCopy}
                className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] transition active:scale-[0.96] cursor-pointer ${
                  isCopied
                    ? isDark
                      ? 'text-[#30d158]'
                      : 'text-[#16a34a]'
                    : msgActionBtnCls
                }`}
              >
                {isCopied ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {isCopied && <span>{t.aiAssistantCopied}</span>}
              </button>
            )}
            {showRegenerateBtn && (
              <button
                type="button"
                onClick={() => onRegenerate(msg.id)}
                title={t.aiAssistantRegenerate}
                aria-label={t.aiAssistantRegenerate}
                className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] transition active:scale-[0.96] cursor-pointer ${msgActionBtnCls}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <UserChatAvatar
          display={accountDisplay}
          fallbackLabel={t.settingsNavAccount}
          isDark={isDark}
        />
      )}
    </div>
  );
};
