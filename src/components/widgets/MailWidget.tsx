import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Mail,
  Maximize2,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type {
  MailFilterMode,
  MailMessageSummary,
  MailProvider,
  MailWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { isMailOAuthSupported } from '../../platform/mail/oauth';
import {
  getAllMailAccountStatuses,
  queryMailMessages,
  subscribeMailDataChange,
} from '../../platform/mail/service';
import { subscribeMailTokenChange } from '../../platform/mail/tokenStore';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

export interface MailWidgetOpenTarget {
  provider?: MailProvider | 'all';
  filter?: MailFilterMode;
  focusMessage?: {
    provider: MailProvider;
    messageId: string;
  };
}

interface MailWidgetProps {
  data: MailWidgetData;
  widthCells: number;
  heightCells: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<MailWidgetData>) => void;
  onOpenModal?: (target?: MailWidgetOpenTarget) => void;
  onOpenMailSettings?: () => void;
}

const MAIL_WIDGET_SOFT_TTL_MS = 45_000;

function formatMailTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export const MailWidget: React.FC<MailWidgetProps> = ({
  data,
  widthCells: _widthCells,
  heightCells,
  preview = false,
  onUpdate,
  onOpenModal,
  onOpenMailSettings,
}) => {
  const t = useT();
  const surface = useWidgetSurface();
  const isDark = surface.isDark;
  const oauthSupported = isMailOAuthSupported();

  const [filter, setFilter] = useState<MailFilterMode>(data.filter ?? 'all');
  const [messages, setMessages] = useState<MailMessageSummary[]>(data.cachedMessages ?? []);
  const [loading, setLoading] = useState(false);
  const [connectedCount, setConnectedCount] = useState<number>(
    data.cachedMessages && data.cachedMessages.length > 0 ? 1 : 0
  );
  const [hasCheckedStatus, setHasCheckedStatus] = useState<boolean>(
    Boolean(data.cachedMessages && data.cachedMessages.length > 0)
  );
  const [expiredAny, setExpiredAny] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const pendingRefreshRef = useRef<{ filter?: MailFilterMode; force?: boolean } | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const filterRef = useRef<MailFilterMode>(filter);
  filterRef.current = filter;
  const messagesRef = useRef<MailMessageSummary[]>(messages);
  messagesRef.current = messages;
  const updatedAtRef = useRef<number>(data.updatedAt ?? 0);
  if (typeof data.updatedAt === 'number' && data.updatedAt > updatedAtRef.current) {
    updatedAtRef.current = data.updatedAt;
  }

  useEffect(() => {
    setFilter(data.filter ?? 'all');
  }, [data.filter]);

  useEffect(() => {
    if (
      data.cachedMessages &&
      data.cachedMessages.length > 0 &&
      messagesRef.current.length === 0
    ) {
      setMessages(data.cachedMessages);
      messagesRef.current = data.cachedMessages;
    }
  }, [data.cachedMessages]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(
    async (opts?: { targetFilter?: MailFilterMode; force?: boolean }) => {
      if (preview) return;
      if (inFlightRef.current) {
        pendingRefreshRef.current = {
          filter: opts?.targetFilter ?? pendingRefreshRef.current?.filter,
          force: Boolean(opts?.force || pendingRefreshRef.current?.force),
        };
        return;
      }

      const effectiveFilter = opts?.targetFilter ?? filterRef.current;
      const force = Boolean(opts?.force);
      inFlightRef.current = true;

      try {
        const statuses = await getAllMailAccountStatuses();
        const targetProvider = data.provider ?? 'all';
        const relevantStatuses =
          targetProvider === 'all' ? Object.values(statuses) : [statuses[targetProvider]];
        const connected = relevantStatuses.filter((s) => s.connected);
        if (!mountedRef.current) return;
        setConnectedCount(connected.length);
        setHasCheckedStatus(true);

        if (connected.length === 0) {
          setExpiredAny(false);
          setErrorMsg(null);
          setSyncWarning(null);
          setMessages([]);
          messagesRef.current = [];
          return;
        }

        const isCacheFresh =
          !force &&
          messagesRef.current.length > 0 &&
          updatedAtRef.current > 0 &&
          Date.now() - updatedAtRef.current < MAIL_WIDGET_SOFT_TTL_MS;
        if (isCacheFresh) {
          return;
        }

        setLoading(true);
        const result = await queryMailMessages(
          {
            provider: targetProvider,
            unreadOnly: effectiveFilter === 'unread',
            maxResults: heightCells >= 2 ? 15 : 8,
          },
          useAppStore.getState().settings.mail
        );
        if (!mountedRef.current) return;

        const hasErrors = result.errors.length > 0;
        const firstError = result.errors[0];

        if (hasErrors && result.messages.length === 0) {
          // SWR 保底：后台偶发错误时绝不清空本地已有缓存邮件
          if (messagesRef.current.length > 0) {
            setExpiredAny(false);
            setErrorMsg(null);
            setSyncWarning(
              firstError.code === 'TOKEN_EXPIRED'
                ? t.mailWidgetExpiredHint
                : firstError.message
            );
          } else if (firstError.code === 'TOKEN_EXPIRED') {
            setExpiredAny(true);
            setErrorMsg(null);
            setSyncWarning(null);
          } else {
            setExpiredAny(false);
            setErrorMsg(firstError.message);
            setSyncWarning(null);
          }
          return;
        }

        const now = Date.now();
        updatedAtRef.current = now;
        messagesRef.current = result.messages;
        setMessages(result.messages);
        setExpiredAny(false);
        setErrorMsg(null);
        setSyncWarning(
          hasErrors
            ? firstError.code === 'TOKEN_EXPIRED'
              ? t.mailWidgetExpiredHint
              : firstError.message
            : null
        );
        onUpdateRef.current?.({
          cachedMessages: result.messages,
          updatedAt: now,
        });
      } catch (err) {
        if (!mountedRef.current) return;
        setHasCheckedStatus(true);
        const msg = err instanceof Error ? err.message : String(err);
        if (messagesRef.current.length > 0) {
          setSyncWarning(msg);
          setErrorMsg(null);
        } else {
          setErrorMsg(msg);
        }
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setLoading(false);
          const pending = pendingRefreshRef.current;
          if (pending) {
            pendingRefreshRef.current = null;
            void refresh({
              targetFilter: pending.filter ?? filterRef.current,
              force: pending.force,
            });
          }
        }
      }
    },
    [data.provider, heightCells, preview, t.mailWidgetExpiredHint]
  );

  useEffect(() => {
    if (preview) return;
    void refresh({ targetFilter: filter, force: false });
  }, [filter, preview, refresh]);

  useEffect(() => {
    if (preview) return;
    return subscribeMailTokenChange(() => {
      void refresh({ force: true });
    });
  }, [preview, refresh]);

  useEffect(() => {
    if (preview) return;
    let debounceTimer: number | null = null;
    const unsubscribe = subscribeMailDataChange((provider) => {
      if (provider && data.provider && data.provider !== 'all' && data.provider !== provider) {
        return;
      }
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refresh({ force: true });
      }, 350);
    });
    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      unsubscribe();
    };
  }, [data.provider, preview, refresh]);

  const handleToggleFilter = useCallback(
    (next: MailFilterMode) => {
      if (next === filterRef.current) return;
      setFilter(next);
      filterRef.current = next;
      onUpdateRef.current?.({ filter: next });
      void refresh({ targetFilter: next, force: true });
    },
    [refresh]
  );

  const visibleMessages = useMemo(() => {
    const cap = heightCells >= 2 ? 15 : 2;
    if (preview) {
      return [
        {
          id: 'preview-1',
          provider: 'gmail' as const,
          subject: 'Weekly Product Digest',
          from: 'TabOS Team',
          snippet: 'Your workspace summary is ready.',
          date: '',
          timestamp: Date.now(),
          unread: true,
          webUrl: '',
        },
        {
          id: 'preview-2',
          provider: 'outlook' as const,
          subject: 'Design Review Tomorrow',
          from: 'Alex',
          snippet: 'Updated prototype links inside.',
          date: '',
          timestamp: Date.now() - 3600_000,
          unread: false,
          webUrl: '',
        },
        {
          id: 'preview-3',
          provider: 'gmail' as const,
          subject: 'Invoice Receipt',
          from: 'Cloud Services',
          snippet: 'Monthly statement attached.',
          date: '',
          timestamp: Date.now() - 7200_000,
          unread: false,
          webUrl: '',
        },
      ].slice(0, cap);
    }
    const providerScope = data.provider ?? 'all';
    const providerFiltered =
      providerScope === 'all'
        ? messages
        : messages.filter((m) => m.provider === providerScope);
    const base =
      filter === 'unread' ? providerFiltered.filter((m) => m.unread) : providerFiltered;
    return base.slice(0, cap);
  }, [data.provider, filter, heightCells, messages, preview]);

  const unreadCount = useMemo(() => {
    if (preview) return 1;
    const providerScope = data.provider ?? 'all';
    return messages.filter(
      (m) => m.unread && (providerScope === 'all' || m.provider === providerScope)
    ).length;
  }, [data.provider, messages, preview]);

  const headerTitle = useMemo(() => {
    if (data.provider === 'gmail') return `${t.mailWidgetTitle} · Gmail`;
    if (data.provider === 'outlook') return `${t.mailWidgetTitle} · Outlook`;
    return t.mailWidgetTitle;
  }, [data.provider, t.mailWidgetTitle]);

  const handleOpenWindow = useCallback(() => {
    if (preview || !onOpenModal) return;
    onOpenModal({
      provider: data.provider ?? 'all',
      filter,
    });
  }, [data.provider, filter, onOpenModal, preview]);

  const handleMessageClick = useCallback(
    (e: React.MouseEvent, msg: MailMessageSummary) => {
      if (preview) {
        e.preventDefault();
        return;
      }
      if (onOpenModal) {
        e.preventDefault();
        onOpenModal({
          provider: data.provider ?? 'all',
          filter,
          focusMessage: {
            provider: msg.provider,
            messageId: msg.id,
          },
        });
      }
    },
    [data.provider, filter, onOpenModal, preview]
  );

  const surfaceStyle = getWidgetSurfaceStyle(surface);
  const isCompact = heightCells === 1;
  const hasCachedAny = messages.length > 0;

  return (
    <div
      className={`h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS}`}
      style={{
        ...surfaceStyle,
        containerType: 'size',
        fontFamily: MAC_SYSTEM_FONT,
      }}
    >
      <div
        className={`flex h-full w-full flex-col justify-between overflow-hidden ${
          isDark ? 'text-white/92' : 'text-[#1c1c1e]'
        }`}
        style={{
          padding: 'clamp(10px, 7cqh, 16px) clamp(12px, 5.5cqw, 18px)',
          gap: 'clamp(6px, 3cqh, 10px)',
        }}
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleOpenWindow}
            disabled={preview || !onOpenModal}
            className={`flex min-w-0 items-center gap-1.5 text-left ${
              !preview && onOpenModal ? 'cursor-pointer hover:opacity-80 transition-opacity' : 'cursor-default'
            }`}
          >
            <span
              className="flex shrink-0 items-center justify-center rounded-[7px] bg-[#007aff] text-white"
              style={{
                width: 'clamp(20px, 11cqh, 26px)',
                height: 'clamp(20px, 11cqh, 26px)',
              }}
            >
              <Mail className="h-[58%] w-[58%]" strokeWidth={2.2} />
            </span>
            <span
              className="truncate font-semibold tracking-[-0.01em]"
              style={{ fontSize: 'clamp(12px, 7.5cqh, 15px)' }}
            >
              {headerTitle}
            </span>
            {unreadCount > 0 && (
              <span
                className="shrink-0 rounded-full bg-[#ff3b30] px-1.5 font-semibold text-white tabular-nums"
                style={{ fontSize: 'clamp(10px, 5.2cqh, 11px)' }}
              >
                {unreadCount}
              </span>
            )}
          </button>

          <div className="flex shrink-0 items-center gap-1">
            {!preview && (
              <>
                <div
                  className={`flex items-center rounded-full p-0.5 ${
                    isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleFilter('all')}
                    className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                      filter === 'all'
                        ? isDark
                          ? 'bg-white/[0.2] text-white'
                          : 'bg-white text-[#1c1c1e] shadow-xs'
                        : isDark
                        ? 'text-white/55 hover:text-white/80'
                        : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                    }`}
                  >
                    {t.mailWidgetTabAll}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleFilter('unread')}
                    className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                      filter === 'unread'
                        ? isDark
                          ? 'bg-white/[0.2] text-white'
                          : 'bg-white text-[#1c1c1e] shadow-xs'
                        : isDark
                        ? 'text-white/55 hover:text-white/80'
                        : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                    }`}
                  >
                    {t.mailWidgetTabUnread}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void refresh({ targetFilter: filter, force: true })}
                  disabled={loading}
                  aria-label={t.mailWidgetRefresh}
                  title={
                    syncWarning
                      ? t.mailAppSyncCachedWarning.replace('{msg}', syncWarning)
                      : t.mailWidgetRefresh
                  }
                  className={`relative flex h-6 w-6 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-45 ${
                    isDark
                      ? 'text-white/65 hover:bg-white/[0.1] hover:text-white'
                      : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {syncWarning && !loading && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[#ff9f0a]"
                    />
                  )}
                </button>

                {onOpenModal && (
                  <button
                    type="button"
                    onClick={handleOpenWindow}
                    aria-label={t.mailAppOpenWindow}
                    title={t.mailAppOpenWindow}
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                      isDark
                        ? 'text-white/65 hover:bg-white/[0.1] hover:text-white'
                        : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                    }`}
                  >
                    <Maximize2 className="h-3 w-3" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden">
          {!preview && !hasCheckedStatus && visibleMessages.length === 0 ? (
            <div
              className={`text-center text-[12px] ${
                isDark ? 'text-white/48' : 'text-[#8e8e93]'
              }`}
            >
              {t.mailWidgetLoading}
            </div>
          ) : !preview && connectedCount === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 text-center">
              <div
                className="font-medium"
                style={{ fontSize: 'clamp(12px, 6.8cqh, 13.5px)' }}
              >
                {t.mailWidgetDisconnectedTitle}
              </div>
              {!isCompact && (
                <p
                  className={`max-w-[90%] leading-snug ${
                    isDark ? 'text-white/52' : 'text-[#6c6c70]'
                  }`}
                  style={{ fontSize: 'clamp(10.5px, 5cqh, 12px)' }}
                >
                  {oauthSupported ? t.mailWidgetDisconnectedDesc : t.mailWidgetWebHint}
                </p>
              )}
              {onOpenMailSettings && (
                <button
                  type="button"
                  onClick={onOpenMailSettings}
                  className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-[#0a84ff]/22 text-[#6ab4ff] hover:bg-[#0a84ff]/32'
                      : 'bg-[#007aff]/12 text-[#007aff] hover:bg-[#007aff]/20'
                  }`}
                >
                  <Settings className="h-3 w-3" />
                  <span>{t.mailWidgetOpenSettings}</span>
                </button>
              )}
            </div>
          ) : !preview && expiredAny && !hasCachedAny ? (
            <div className="flex flex-col items-center justify-center gap-1.5 text-center">
              <p
                className={`leading-snug ${isDark ? 'text-[#ffd479]' : 'text-[#9a5700]'}`}
                style={{ fontSize: 'clamp(11px, 5.8cqh, 12.5px)' }}
              >
                {t.mailWidgetExpiredHint}
              </p>
              {onOpenMailSettings && (
                <button
                  type="button"
                  onClick={onOpenMailSettings}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.12] text-white/90 hover:bg-white/[0.18]'
                      : 'bg-black/[0.07] text-[#1c1c1e] hover:bg-black/[0.12]'
                  }`}
                >
                  <Settings className="h-3 w-3" />
                  <span>{t.mailWidgetOpenSettings}</span>
                </button>
              )}
            </div>
          ) : !preview && errorMsg && !hasCachedAny ? (
            <div className="flex flex-col items-center justify-center gap-1.5 px-2 text-center">
              <div
                className={`inline-flex max-w-full items-center gap-1 text-[11.5px] ${
                  isDark ? 'text-white/70' : 'text-[#6c6c70]'
                }`}
                title={errorMsg}
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#ff9f0a]" />
                <span className="truncate">
                  {t.mailWidgetErrorHint.replace('{msg}', errorMsg)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void refresh({ targetFilter: filter, force: true })}
                disabled={loading}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-white/[0.10] text-white/88 hover:bg-white/[0.16]'
                    : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
                }`}
              >
                <RefreshCw className={`h-2.5 w-2.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{t.mailAppRetryBtn}</span>
              </button>
            </div>
          ) : visibleMessages.length === 0 ? (
            <div
              onClick={!preview && onOpenModal ? handleOpenWindow : undefined}
              className={`text-center text-[12px] ${
                isDark ? 'text-white/48' : 'text-[#8e8e93]'
              } ${!preview && onOpenModal ? 'cursor-pointer' : ''}`}
            >
              {loading && !hasCachedAny
                ? t.mailWidgetLoading
                : filter === 'unread'
                ? t.mailWidgetEmptyUnread
                : t.mailWidgetEmptyAll}
            </div>
          ) : (
            <div
              onWheel={(e) => {
                if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                  e.stopPropagation();
                }
              }}
              className="flex h-full flex-col divide-y divide-black/[0.06] overflow-y-auto [scrollbar-width:none] dark:divide-white/[0.08]"
            >
              {visibleMessages.map((msg) => (
                <div
                  key={`${msg.provider}:${msg.id}`}
                  role={preview ? undefined : 'button'}
                  tabIndex={preview ? undefined : 0}
                  onClick={(e) => {
                    if (preview) return;
                    if (onOpenModal) {
                      handleMessageClick(e, msg);
                    } else if (msg.webUrl) {
                      window.open(msg.webUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (preview) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (onOpenModal) {
                        onOpenModal({
                          provider: data.provider ?? 'all',
                          filter,
                          focusMessage: { provider: msg.provider, messageId: msg.id },
                        });
                      } else if (msg.webUrl) {
                        window.open(msg.webUrl, '_blank', 'noopener,noreferrer');
                      }
                    }
                  }}
                  className={`group flex min-w-0 items-start justify-between gap-2 py-1.5 transition-opacity first:pt-0 last:pb-0 ${
                    preview ? 'cursor-default' : 'cursor-pointer hover:opacity-80'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        msg.unread
                          ? 'bg-[#007aff]'
                          : isDark
                          ? 'bg-white/18'
                          : 'bg-black/14'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate ${
                            msg.unread ? 'font-semibold' : 'font-medium'
                          }`}
                          style={{ fontSize: 'clamp(11px, 6cqh, 12.5px)' }}
                        >
                          {msg.subject}
                        </span>
                      </div>
                      <div
                        className={`truncate ${
                          isDark ? 'text-white/52' : 'text-[#6c6c70]'
                        }`}
                        style={{ fontSize: 'clamp(10px, 4.8cqh, 11.5px)' }}
                      >
                        {msg.from}
                        {!isCompact && msg.snippet ? ` · ${msg.snippet}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pt-0.5">
                    <span
                      className={`text-[10px] tabular-nums ${
                        isDark ? 'text-white/42' : 'text-[#8e8e93]'
                      }`}
                    >
                      {formatMailTime(msg.timestamp)}
                    </span>
                    {!preview && msg.webUrl && (
                      <a
                        href={msg.webUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={t.mailAppOpenInWeb}
                        title={t.mailAppOpenInWeb}
                        className={`flex h-4 w-4 items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-70 hover:!opacity-100 ${
                          isDark ? 'text-white' : 'text-[#1c1c1e]'
                        }`}
                      >
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
