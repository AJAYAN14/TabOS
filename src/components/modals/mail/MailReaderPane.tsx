import React, { useMemo } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  Archive,
  ExternalLink,
  Forward,
  Loader2,
  Mail,
  MailOpen,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Reply,
  ReplyAll,
  RotateCcw,
  SquarePen,
  Star,
  Trash2,
} from 'lucide-react';
import type { MailMessageSummary } from '../../../types';
import type {
  MailFolder,
  MailMessageDetail,
  MailThreadDetail,
} from '../../../platform/mail/types';
import { getIntlLocale, useT } from '../../../i18n';
import { useAppStore } from '../../../store/useAppStore';
import {
  formatAttachmentSize,
  getSenderAvatarColor,
  getSenderInitial,
} from './mailModalTypes';

interface MailReaderPaneProps {
  isDark: boolean;
  folder: MailFolder;
  summary: MailMessageSummary | null;
  detail: MailMessageDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  thread: MailThreadDetail | null;
  threadExpanded: boolean;
  threadLoading: boolean;
  isStarred: boolean;
  actionBusy: boolean;
  unsubscribing: boolean;
  onComposeNew: () => void;
  onReply: (replyAll?: boolean) => void;
  onForward: () => void;
  onArchive: () => void;
  onToggleRead: () => void;
  onToggleStar: () => void;
  onToggleSpam: () => void;
  onTrashOrRestore: () => void;
  onRetryDetail: () => void;
  onToggleThread: () => void;
  onUnsubscribe: (detail: MailMessageDetail) => void;
}

const HTTPS_URL_SPLIT_RE = /(https:\/\/[^\s<>"')]+)/g;

function isSafeHttpsLink(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const SafeLineWithLinks: React.FC<{ line: string; isDark: boolean }> = ({ line, isDark }) => {
  const parts = useMemo(() => line.split(HTTPS_URL_SPLIT_RE), [line]);
  if (!line) return <br />;
  return (
    <>
      {parts.map((part, idx) => {
        if (idx % 2 === 1 && isSafeHttpsLink(part)) {
          return (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline decoration-1 underline-offset-2 break-all ${
                isDark
                  ? 'text-[#6ab4ff] hover:text-[#8cc6ff]'
                  : 'text-[#007aff] hover:text-[#005ecb]'
              }`}
            >
              {part}
            </a>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};

const SafeMailTextBody: React.FC<{ text: string; isDark: boolean }> = ({ text, isDark }) => {
  const lines = useMemo(() => text.split(/\r?\n/), [text]);
  return (
    <div className="space-y-1 text-[13.5px] leading-[1.68] break-words">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trimStart();
        const isQuote = trimmed.startsWith('>');
        return (
          <div
            key={idx}
            className={
              isQuote
                ? `border-l-2 pl-3 text-[12.5px] ${
                    isDark
                      ? 'border-white/20 text-white/54'
                      : 'border-black/15 text-[#6c6c70]'
                  }`
                : isDark
                ? 'text-white/90'
                : 'text-[#1c1c1e]'
            }
          >
            <SafeLineWithLinks line={rawLine} isDark={isDark} />
          </div>
        );
      })}
    </div>
  );
};

export const MailReaderPane: React.FC<MailReaderPaneProps> = ({
  isDark,
  folder,
  summary,
  detail,
  detailLoading,
  detailError,
  thread,
  threadExpanded,
  threadLoading,
  isStarred,
  actionBusy,
  unsubscribing,
  onComposeNew,
  onReply,
  onForward,
  onArchive,
  onToggleRead,
  onToggleStar,
  onToggleSpam,
  onTrashOrRestore,
  onRetryDetail,
  onToggleThread,
  onUnsubscribe,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);

  const formattedFullDate = useMemo(() => {
    const ts = detail?.timestamp ?? summary?.timestamp;
    if (!ts || !Number.isFinite(ts)) return '';
    try {
      return new Date(ts).toLocaleString(getIntlLocale(lang), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return new Date(ts).toLocaleString();
    }
  }, [detail?.timestamp, lang, summary?.timestamp]);

  if (!summary) {
    return (
      <div
        className={`flex h-full min-w-0 flex-1 flex-col items-center justify-center px-6 text-center ${
          isDark ? 'bg-[#232328]' : 'bg-white'
        }`}
      >
        <div
          className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
            isDark ? 'bg-white/[0.06] text-white/35' : 'bg-black/[0.04] text-[#8e8e93]'
          }`}
        >
          <Mail className="h-6 w-6" strokeWidth={1.7} />
        </div>
        <div
          className={`text-[14px] font-semibold ${
            isDark ? 'text-white/82' : 'text-[#1c1c1e]'
          }`}
        >
          {t.mailAppNoSelectionTitle}
        </div>
        <p
          className={`mt-1 max-w-[300px] text-[12.5px] leading-relaxed ${
            isDark ? 'text-white/46' : 'text-[#8e8e93]'
          }`}
        >
          {t.mailAppNoSelectionDesc}
        </p>
        <button
          type="button"
          onClick={onComposeNew}
          className={`mt-4 inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
            isDark
              ? 'bg-white/[0.09] text-white/90 hover:bg-white/[0.15]'
              : 'bg-black/[0.055] text-[#1c1c1e] hover:bg-black/[0.09]'
          }`}
        >
          <SquarePen className="h-3.5 w-3.5" />
          <span>{t.mailAppCompose}</span>
        </button>
      </div>
    );
  }

  const effective = detail ?? summary;
  const isTrash = folder === 'trash';
  const isSpam = folder === 'spam';
  const avatarBg = getSenderAvatarColor(effective.fromEmail || effective.from);

  const toolbarBtnClass = `inline-flex h-7 items-center justify-center gap-1 rounded-[7px] px-2 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-45 ${
    isDark
      ? 'text-white/75 hover:bg-white/[0.09] hover:text-white'
      : 'text-[#3a3a3c] hover:bg-black/[0.055] hover:text-[#1c1c1e]'
  }`;

  const iconOnlyBtnClass = `flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer disabled:opacity-45 ${
    isDark
      ? 'text-white/70 hover:bg-white/[0.09] hover:text-white'
      : 'text-[#6c6c70] hover:bg-black/[0.055] hover:text-[#1c1c1e]'
  }`;

  const dividerNode = (
    <span
      aria-hidden="true"
      className={`mx-1 h-3.5 w-px ${isDark ? 'bg-white/[0.10]' : 'bg-black/[0.08]'}`}
    />
  );

  return (
    <div
      className={`flex h-full min-w-0 flex-1 flex-col overflow-hidden ${
        isDark ? 'bg-[#232328]' : 'bg-white'
      }`}
    >
      <div
        className={`flex h-[52px] shrink-0 items-center justify-between gap-2 border-b px-4 ${
          isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => onReply(false)}
            title={t.mailAppReply}
            className={toolbarBtnClass}
          >
            <Reply className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t.mailAppReply}</span>
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => onReply(true)}
            title={t.mailAppReplyAll}
            className={toolbarBtnClass}
          >
            <ReplyAll className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{t.mailAppReplyAll}</span>
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={onForward}
            title={t.mailAppForward}
            className={toolbarBtnClass}
          >
            <Forward className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t.mailAppForward}</span>
          </button>

          {dividerNode}

          {folder === 'inbox' && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={onArchive}
              title={t.mailAppArchive}
              aria-label={t.mailAppArchive}
              className={iconOnlyBtnClass}
            >
              <Archive className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            disabled={actionBusy}
            onClick={onToggleRead}
            title={summary.unread ? t.mailAppMarkRead : t.mailAppMarkUnread}
            aria-label={summary.unread ? t.mailAppMarkRead : t.mailAppMarkUnread}
            className={iconOnlyBtnClass}
          >
            {summary.unread ? (
              <MailOpen className="h-3.5 w-3.5" />
            ) : (
              <Mail className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            disabled={actionBusy}
            onClick={onToggleStar}
            title={isStarred ? t.mailAppUnstar : t.mailAppStar}
            aria-label={isStarred ? t.mailAppUnstar : t.mailAppStar}
            className={`${iconOnlyBtnClass} ${isStarred ? '!text-[#ffcc00]' : ''}`}
          >
            <Star className="h-3.5 w-3.5" fill={isStarred ? 'currentColor' : 'none'} />
          </button>

          <button
            type="button"
            disabled={actionBusy}
            onClick={onToggleSpam}
            title={isSpam ? t.mailAppNotSpam : t.mailAppMarkSpam}
            aria-label={isSpam ? t.mailAppNotSpam : t.mailAppMarkSpam}
            className={iconOnlyBtnClass}
          >
            <AlertOctagon className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={actionBusy}
            onClick={onTrashOrRestore}
            title={isTrash ? t.mailAppRestoreFromTrash : t.mailAppMoveToTrash}
            aria-label={isTrash ? t.mailAppRestoreFromTrash : t.mailAppMoveToTrash}
            className={`${iconOnlyBtnClass} ${
              !isTrash
                ? isDark
                  ? 'hover:!text-[#ff453a]'
                  : 'hover:!text-[#ff3b30]'
                : ''
            }`}
          >
            {isTrash ? (
              <RotateCcw className="h-3.5 w-3.5" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {summary.threadId && (
            <button
              type="button"
              disabled={threadLoading}
              onClick={onToggleThread}
              className={toolbarBtnClass}
            >
              {threadLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MessageSquare className="h-3.5 w-3.5" />
              )}
              <span className="hidden md:inline">
                {threadExpanded ? t.mailAppCollapseThread : t.mailAppLoadThread}
              </span>
            </button>
          )}
          {effective.webUrl && (
            <a
              href={effective.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t.mailAppOpenInWeb}
              className={toolbarBtnClass}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.mailAppOpenInWeb}</span>
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-[780px] space-y-5">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h1
                className={`text-[18px] font-semibold leading-snug tracking-tight ${
                  isDark ? 'text-white/95' : 'text-[#1c1c1e]'
                }`}
              >
                {effective.subject}
              </h1>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  effective.provider === 'gmail'
                    ? isDark
                      ? 'bg-[#ea4335]/18 text-[#ff8a80]'
                      : 'bg-[#ea4335]/10 text-[#c5221f]'
                    : isDark
                    ? 'bg-[#0078d4]/20 text-[#7cc4ff]'
                    : 'bg-[#0078d4]/10 text-[#006cbe]'
                }`}
              >
                {effective.provider === 'gmail' ? 'Gmail' : 'Outlook'}
              </span>
            </div>

            <div className="mt-3.5 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  style={{ backgroundColor: avatarBg }}
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13.5px] font-semibold text-white"
                >
                  {getSenderInitial(effective.from)}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="text-[13.5px] font-semibold">{effective.from}</span>
                    {effective.fromEmail && effective.fromEmail !== effective.from && (
                      <span
                        className={`truncate text-[12px] ${
                          isDark ? 'text-white/48' : 'text-[#6c6c70]'
                        }`}
                      >
                        &lt;{effective.fromEmail}&gt;
                      </span>
                    )}
                  </div>
                  {detail?.to && (
                    <div
                      className={`truncate text-[11.5px] ${
                        isDark ? 'text-white/48' : 'text-[#6c6c70]'
                      }`}
                    >
                      {t.aiAssistantMailTo}: {detail.to}
                    </div>
                  )}
                  {detail?.cc && (
                    <div
                      className={`truncate text-[11.5px] ${
                        isDark ? 'text-white/44' : 'text-[#8e8e93]'
                      }`}
                    >
                      {t.aiAssistantMailCc}: {detail.cc}
                    </div>
                  )}
                </div>
              </div>

              <span
                className={`shrink-0 pt-0.5 text-[11.5px] tabular-nums ${
                  isDark ? 'text-white/45' : 'text-[#8e8e93]'
                }`}
              >
                {formattedFullDate}
              </span>
            </div>
          </div>

          {detail?.unsubscribe && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3.5 py-2 text-[12px] ${
                isDark
                  ? 'bg-white/[0.05] text-white/75 ring-1 ring-inset ring-white/[0.08]'
                  : 'bg-black/[0.03] text-[#48484a] ring-1 ring-inset ring-black/[0.06]'
              }`}
            >
              <span>{t.mailAppUnsubscribeBanner}</span>
              <button
                type="button"
                disabled={unsubscribing}
                onClick={() => onUnsubscribe(detail)}
                className={`inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-white/[0.10] text-white hover:bg-white/[0.16]'
                    : 'bg-white text-[#1c1c1e] shadow-2xs hover:bg-black/[0.04]'
                }`}
              >
                {unsubscribing && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{t.mailAppUnsubscribeBtn}</span>
              </button>
            </div>
          )}

          {detail?.attachments && detail.attachments.length > 0 && (
            <div className="space-y-1.5">
              <div
                className={`text-[11.5px] font-medium ${
                  isDark ? 'text-white/50' : 'text-[#6c6c70]'
                }`}
              >
                {t.mailAppAttachments.replace('{count}', String(detail.attachments.length))}
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.attachments.map((att, idx) => (
                  <a
                    key={`${att.filename}-${idx}`}
                    href={effective.webUrl || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex max-w-[260px] items-center gap-2 rounded-[9px] px-3 py-1.5 text-[12px] transition ${
                      isDark
                        ? 'bg-white/[0.06] text-white/88 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.10]'
                        : 'bg-[#f5f5f7] text-[#1c1c1e] ring-1 ring-inset ring-black/[0.06] hover:bg-black/[0.06]'
                    }`}
                  >
                    <Paperclip className="h-3.5 w-3.5 shrink-0 opacity-65" />
                    <span className="truncate font-medium">{att.filename}</span>
                    {typeof att.size === 'number' && (
                      <span className="shrink-0 text-[11px] opacity-55 tabular-nums">
                        {formatAttachmentSize(att.size)}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}

          <div
            className={`border-t pt-4 ${
              isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'
            }`}
          >
            {threadExpanded && thread && thread.messages.length > 1 ? (
              <div className="space-y-4">
                <div
                  className={`text-[11.5px] font-semibold ${
                    isDark ? 'text-white/50' : 'text-[#6c6c70]'
                  }`}
                >
                  {t.mailAppThreadCount.replace('{count}', String(thread.messages.length))}
                </div>
                {thread.messages.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-[12px] p-4 ${
                      isDark
                        ? 'bg-white/[0.04] ring-1 ring-inset ring-white/[0.08]'
                        : 'bg-[#fafafa] ring-1 ring-inset ring-black/[0.06]'
                    }`}
                  >
                    <div className="mb-2.5 flex items-baseline justify-between gap-2">
                      <span className="text-[12.5px] font-semibold">{item.from}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          isDark ? 'text-white/44' : 'text-[#8e8e93]'
                        }`}
                      >
                        {new Date(item.timestamp).toLocaleString(getIntlLocale(lang))}
                      </span>
                    </div>
                    <SafeMailTextBody text={item.bodyText || item.snippet} isDark={isDark} />
                  </div>
                ))}
              </div>
            ) : detail ? (
              <div className="space-y-4">
                <SafeMailTextBody
                  text={detail.bodyText || detail.snippet || ''}
                  isDark={isDark}
                />
                {detail.truncated && (
                  <div
                    className={`rounded-[9px] px-3 py-2 text-[11.5px] ${
                      isDark
                        ? 'bg-white/[0.05] text-white/58'
                        : 'bg-black/[0.035] text-[#6c6c70]'
                    }`}
                  >
                    {t.mailAppTruncatedNotice}
                  </div>
                )}
              </div>
            ) : detailLoading ? (
              <div className="space-y-4">
                {summary.snippet && (
                  <SafeMailTextBody text={summary.snippet} isDark={isDark} />
                )}
                <div className="space-y-2 pt-1 animate-pulse">
                  <div className={`h-3 w-5/6 rounded ${isDark ? 'bg-white/10' : 'bg-black/8'}`} />
                  <div className={`h-3 w-3/4 rounded ${isDark ? 'bg-white/8' : 'bg-black/6'}`} />
                  <div className={`h-3 w-2/3 rounded ${isDark ? 'bg-white/6' : 'bg-black/5'}`} />
                </div>
              </div>
            ) : detailError ? (
              <div className="space-y-3">
                {summary.snippet && (
                  <SafeMailTextBody text={summary.snippet} isDark={isDark} />
                )}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3.5 py-2.5 text-[12px] ${
                    isDark
                      ? 'bg-[#ff9f0a]/12 text-[#ffd479] ring-1 ring-inset ring-[#ff9f0a]/25'
                      : 'bg-[#ff9500]/10 text-[#9a5700] ring-1 ring-inset ring-[#ff9500]/22'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.mailWidgetErrorHint.replace('{msg}', detailError)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={onRetryDetail}
                    className="inline-flex items-center gap-1 rounded-[7px] bg-black/10 px-2.5 py-1 text-[11.5px] font-medium hover:bg-black/15 cursor-pointer dark:bg-white/12 dark:hover:bg-white/18"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{t.mailAppRetryBtn}</span>
                  </button>
                </div>
              </div>
            ) : (
              <SafeMailTextBody text={summary.snippet || ''} isDark={isDark} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
