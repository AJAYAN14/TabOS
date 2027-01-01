import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { Check, CheckCheck, Copy, Loader2, RotateCcw } from 'lucide-react';
import { alignSeriesLength, sampleAnalyticSpring } from '../../../utils/spring';
import {
  buildAttachmentPlaceholderLine,
  type AiPendingAttachment,
} from '../../../platform/aiAttachments';
import type { AiUiMessage } from '../../../platform/aiSessions';
import type { AiProposedAction } from '../../../engine/aiTools';
import type { CalendarGroup, NoteFolder, TodoList } from '../../../types';
import type { DisplayAccountState } from '../../../services/supabase/accountPreview';
import type { useT } from '../../../i18n';
import type { MailAttachmentInput } from '../../../platform/mail/types';
import { AiActionCard } from '../AiActionCard';
import { AiMarkdownContent } from '../AiMarkdownContent';
import {
  formatAttachmentSize,
  getFileBadgeGradient,
  getFileBadgeLabel,
  middleTruncateFileName,
  stripUserAttachmentPlaceholders,
  type MsgContextMenuState,
} from './aiAssistantUtils';
import { GrokBotAvatar } from './GrokBotAvatar';
import { UserChatAvatar } from './UserChatAvatar';

interface AiFilePaperIconProps {
  name: string;
  isDark: boolean;
  width?: number;
  height?: number;
}

export const AiFilePaperIcon: React.FC<AiFilePaperIconProps> = ({
  name,
  isDark,
  width = 36,
  height = 42,
}) => {
  const reactId = useId();
  const gradId = `ai-file-grad-${reactId.replace(/:/g, '')}`;
  const extLabel = getFileBadgeLabel(name);
  const gradient = getFileBadgeGradient(name);

  const paperFill = isDark ? '#2c2c30' : '#ffffff';
  const foldFill = isDark ? '#3f3f46' : '#ebebef';
  const paperStroke = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.11)';
  const lineStroke = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)';

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 36 42"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
      style={{
        filter: isDark ? undefined : 'drop-shadow(0 1px 2px rgba(0,0,0,0.06))',
      }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={gradient.start} />
          <stop offset="100%" stopColor={gradient.end} />
        </linearGradient>
      </defs>
      <path
        d="M6 1.5H23L33 11.5V37C33 38.657 31.657 40 30 40H6C4.343 40 3 38.657 3 37V4.5C3 2.843 4.343 1.5 6 1.5Z"
        fill={paperFill}
        stroke={paperStroke}
        strokeWidth={1}
      />
      <path
        d="M23 1.5V9.5C23 10.605 23.895 11.5 25 11.5H33L23 1.5Z"
        fill={foldFill}
        stroke={paperStroke}
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      <line
        x1="8"
        y1="13.5"
        x2="19"
        y2="13.5"
        stroke={lineStroke}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <line
        x1="8"
        y1="18"
        x2="27"
        y2="18"
        stroke={lineStroke}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <rect x="6" y="23.5" width="24" height="12.5" rx="3.5" fill={`url(#${gradId})`} />
      <text
        x="18"
        y="32.4"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize={extLabel.length >= 4 ? '6.8' : '7.6'}
        fontWeight="700"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        letterSpacing="0.03em"
      >
        {extLabel}
      </text>
    </svg>
  );
};

interface AiFileAttachmentCardProps {
  attachment: AiPendingAttachment;
  isDark: boolean;
}

const AiFileAttachmentCard: React.FC<AiFileAttachmentCardProps> = ({
  attachment,
  isDark,
}) => {
  const extLabel = getFileBadgeLabel(attachment.name);
  const displayName = middleTruncateFileName(attachment.name);
  const sizeLabel = formatAttachmentSize(attachment.size);

  return (
    <div
      title={attachment.name}
      className={`flex w-[262px] max-w-full items-center gap-2.5 rounded-2xl rounded-br-md border px-3 py-2 ${
        isDark
          ? 'border-white/[0.11] bg-[#222225]'
          : 'border-black/[0.08] bg-[#f2f2f7]'
      }`}
    >
      <AiFilePaperIcon name={attachment.name} isDark={isDark} />

      <div className="min-w-0 flex-1 text-left">
        <div
          className={`truncate text-[13px] font-medium leading-[18px] ${
            isDark ? 'text-[#f2f2f7]' : 'text-[#1c1c1e]'
          }`}
        >
          {displayName}
        </div>
        <div
          className={`mt-0.5 flex items-center gap-1.5 text-[11.5px] leading-[15px] tabular-nums ${
            isDark ? 'text-white/48' : 'text-[#6c6c70]'
          }`}
        >
          <span>{extLabel}</span>
          <span className="opacity-50">·</span>
          <span>{sizeLabel}</span>
        </div>
      </div>
    </div>
  );
};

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
  noteFolders?: NoteFolder[];
  pendingActionIds?: ReadonlySet<string>;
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
  onOpenNote?: (noteId: string) => void;
  launchRect?: DOMRect | null;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onConsumeLaunch?: (msgId: string) => void;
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
  noteFolders,
  pendingActionIds,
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
  onOpenNote,
  launchRect,
  scrollContainerRef,
  onConsumeLaunch,
}) => {
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const launchedRef = useRef(false);
  const activeAnimRef = useRef<Animation | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const isUser = msg.role === 'user';

  useEffect(() => {
    return () => {
      activeAnimRef.current?.cancel();
      activeCleanupRef.current?.();
    };
  }, []);

  useLayoutEffect(() => {
    if (!isUser || !launchRect || launchedRef.current) return;
    const bubbleEl = bubbleRef.current;
    if (!bubbleEl || typeof bubbleEl.animate !== 'function') {
      onConsumeLaunch?.(msg.id);
      return;
    }
    launchedRef.current = true;
    onConsumeLaunch?.(msg.id);

    const scroller = scrollContainerRef?.current ?? null;
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
    }

    const endRect = bubbleEl.getBoundingClientRect();
    if (endRect.width === 0 || endRect.height === 0) return;

    const startRight = launchRect.right - 12;
    const dx = (startRight - endRect.right) * 0.45;
    const startBottom = Math.min(launchRect.top + 36, launchRect.bottom - 10);
    const dy = Math.max(0, startBottom - endRect.bottom);

    const clone = bubbleEl.cloneNode(true) as HTMLDivElement;
    clone.setAttribute('aria-hidden', 'true');
    clone.style.margin = '0';
    clone.style.width = `${endRect.width}px`;
    clone.style.height = `${endRect.height}px`;
    clone.style.pointerEvents = 'none';
    clone.style.transformOrigin = 'bottom right';
    clone.style.willChange = 'transform, opacity, border-radius';

    if (scroller) {
      const scrollerRect = scroller.getBoundingClientRect();
      clone.style.position = 'absolute';
      clone.style.left = `${endRect.left - scrollerRect.left + scroller.scrollLeft}px`;
      clone.style.top = `${endRect.top - scrollerRect.top + scroller.scrollTop}px`;
      clone.style.zIndex = '40';
      scroller.appendChild(clone);
    } else {
      clone.style.position = 'fixed';
      clone.style.left = `${endRect.left}px`;
      clone.style.top = `${endRect.top}px`;
      clone.style.zIndex = '10020';
      document.body.appendChild(clone);
    }

    const prevVisibility = bubbleEl.style.visibility;
    bubbleEl.style.visibility = 'hidden';

    const moveSpring = sampleAnalyticSpring(0, 1, 0, {
      response: 0.36,
      dampingRatio: 0.78,
      maxDurationMs: 560,
    });
    const scaleSpring = sampleAnalyticSpring(0, 1, 0, {
      response: 0.34,
      dampingRatio: 0.74,
      maxDurationMs: 560,
    });
    const frameCount = Math.max(moveSpring.values.length, scaleSpring.values.length);
    const moveValues = alignSeriesLength(moveSpring.values, frameCount, 1);
    const scaleValues = alignSeriesLength(scaleSpring.values, frameCount, 1);
    const durationMs = Math.max(moveSpring.durationMs, scaleSpring.durationMs);

    const keyframes: Keyframe[] = moveValues.map((p, i) => {
      const sp = scaleValues[i] ?? 1;
      const t = i / Math.max(1, frameCount - 1);
      const tx = dx * (1 - p);
      const ty = dy * (1 - p);
      const sx = 0.88 + 0.12 * sp;
      const sy = 0.82 + 0.18 * sp;
      const opacity = t < 0.25 ? 0.65 + (t / 0.25) * 0.35 : 1;
      const br =
        t < 0.35
          ? '22px'
          : '16px 16px 6px 16px';
      return {
        transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
        opacity,
        borderRadius: br,
      };
    });

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      bubbleEl.style.visibility = prevVisibility;
      clone.remove();
      activeAnimRef.current = null;
      activeCleanupRef.current = null;
    };
    activeCleanupRef.current = cleanup;

    const anim = clone.animate(keyframes, {
      duration: durationMs,
      easing: 'linear',
      fill: 'forwards',
    });
    activeAnimRef.current = anim;
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
  }, [isUser, launchRect, msg.id, onConsumeLaunch, scrollContainerRef]);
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
    : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]';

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

      <div className={`min-w-0 ${isUser ? 'max-w-[82%] sm:max-w-[72%]' : 'flex-1 max-w-[86%] sm:max-w-[72%]'}`}>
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
                  <AiFileAttachmentCard
                    key={att.id}
                    attachment={att}
                    isDark={isDark}
                  />
                )
              )}
            </div>
          )}
          {showBubble && (
            <div
              ref={isUser ? bubbleRef : undefined}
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
                        ? 'bg-[#f2f2f7] text-[#1c1c1e]'
                        : 'bg-[#1c1c1e] text-white'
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
                  noteFolders={noteFolders}
                  isDark={isDark}
                  busy={pendingActionIds?.has(act.id) ?? false}
                  onUpdate={(nextAct) => onUpdateAction(msg.id, nextAct)}
                  onConfirm={(actId, attachments) => onConfirmAction(msg.id, actId, attachments)}
                  onCancel={(actId) => onCancelAction(msg.id, actId)}
                  onUndo={(actId) => onUndoAction(msg.id, actId)}
                  onOpenNote={onOpenNote}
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
