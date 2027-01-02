import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Mail, RefreshCw, Settings } from 'lucide-react';
import type {
  MailFilterMode,
  MailMessageSummary,
  MailProvider,
  MailWidgetData,
} from '../../types';
import type {
  MailAccountStatus,
  MailFolder,
  MailMessageDetail,
  MailThreadDetail,
} from '../../platform/mail/types';
import { isMailOAuthSupported } from '../../platform/mail/oauth';
import {
  archiveMailMessages,
  batchRestoreMailMessages,
  batchTrashMailMessages,
  createMailDraft,
  forwardMailMessage,
  getAllMailAccountStatuses,
  markMailMessageSpam,
  markMailMessagesRead,
  queryMailMessages,
  readMailMessage,
  readMailThread,
  sendMailReply,
  sendNewMail,
  starMailMessage,
  subscribeMailDataChange,
  unsubscribeMailTargets,
} from '../../platform/mail/service';
import { subscribeMailTokenChange } from '../../platform/mail/tokenStore';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MacWindowCornerControls, MacWindowShell } from '../ui/Modal';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { MailSidebar } from './mail/MailSidebar';
import { MailListPane } from './mail/MailListPane';
import { MailReaderPane } from './mail/MailReaderPane';
import { MailComposeSheet } from './mail/MailComposeSheet';
import {
  makeMailItemKey,
  type MailAccountScope,
  type MailComposeDraftState,
  type MailFocusRequest,
} from './mail/mailModalTypes';

const getMailModalRadius = () => getViewportVminPx(3);

interface MailModalProps {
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
  focusRequest?: MailFocusRequest | null;
  onConsumeFocusRequest?: () => void;
  widgetData?: MailWidgetData | null;
  onOpenMailSettings?: () => void;
  onClose: () => void;
}

export const MailModal: React.FC<MailModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  focusRequest = null,
  onConsumeFocusRequest,
  widgetData,
  onOpenMailSettings,
  onClose,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const oauthSupported = isMailOAuthSupported();
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [accountScope, setAccountScope] = useState<MailAccountScope>(
    widgetData?.provider ?? 'all'
  );
  const [selectedFolder, setSelectedFolder] = useState<MailFolder>('inbox');
  const [filterMode, setFilterMode] = useState<MailFilterMode>(
    widgetData?.filter ?? 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [statuses, setStatuses] = useState<Record<MailProvider, MailAccountStatus>>({
    gmail: { provider: 'gmail', connected: false, expired: false },
    outlook: { provider: 'outlook', connected: false, expired: false },
  });
  const [hasCheckedStatus, setHasCheckedStatus] = useState(false);

  const [messages, setMessages] = useState<MailMessageSummary[]>(
    widgetData?.cachedMessages ?? []
  );
  const [loading, setLoading] = useState(false);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const activeKeyRef = useRef<string | null>(null);
  activeKeyRef.current = activeKey;
  const [detailCache, setDetailCache] = useState<Record<string, MailMessageDetail>>({});
  const detailCacheRef = useRef<Record<string, MailMessageDetail>>({});
  const [detailLoadingKey, setDetailLoadingKey] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [threadCache, setThreadCache] = useState<Record<string, MailThreadDetail>>({});
  const [threadExpanded, setThreadExpanded] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);

  const [starredKeys, setStarredKeys] = useState<Set<string>>(() => new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [actionBusy, setActionBusy] = useState(false);
  const [unsubscribing, setUnsubscribing] = useState(false);

  const [composeDraft, setComposeDraft] = useState<MailComposeDraftState | null>(null);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const messagesRef = useRef<MailMessageSummary[]>(messages);
  messagesRef.current = messages;
  const pendingFocusMsgRef = useRef<{ provider: MailProvider; messageId: string } | null>(
    null
  );
  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);
  const querySeqRef = useRef(0);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getMailModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
  });

  const {
    hiddenForGenieRef,
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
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
    onClose,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const connectedProviders = useMemo<MailProvider[]>(
    () =>
      (['gmail', 'outlook'] as const).filter((provider) => statuses[provider].connected),
    [statuses]
  );

  const defaultSendProvider: MailProvider = useMemo(() => {
    if (accountScope !== 'all' && statuses[accountScope].connected) {
      return accountScope;
    }
    return connectedProviders[0] ?? 'gmail';
  }, [accountScope, connectedProviders, statuses]);

  const loadMessageDetail = useCallback(
    async (provider: MailProvider, messageId: string, force = false) => {
      const key = makeMailItemKey(provider, messageId);
      const cached = detailCacheRef.current[key];
      if (!force && cached) {
        setDetailError(null);
        return cached;
      }
      setDetailLoadingKey(key);
      setDetailError(null);
      try {
        const fetched = await readMailMessage(
          provider,
          messageId,
          useAppStore.getState().settings.mail
        );
        detailCacheRef.current = { ...detailCacheRef.current, [key]: fetched };
        setDetailCache(detailCacheRef.current);
        return fetched;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (activeKeyRef.current === key) setDetailError(msg);
        return null;
      } finally {
        setDetailLoadingKey((prev) => (prev === key ? null : prev));
      }
    },
    []
  );

  const fetchMailbox = useCallback(
    async (opts?: {
      scope?: MailAccountScope;
      folder?: MailFolder;
      filter?: MailFilterMode;
      query?: string;
    }) => {
      const scope = opts?.scope ?? accountScope;
      const folder = opts?.folder ?? selectedFolder;
      const filter = opts?.filter ?? filterMode;
      const q = opts?.query ?? debouncedQuery;

      querySeqRef.current += 1;
      const seq = querySeqRef.current;

      setLoading(true);
      try {
        const nextStatuses = await getAllMailAccountStatuses();
        if (seq !== querySeqRef.current) return;
        setStatuses(nextStatuses);
        setHasCheckedStatus(true);

        const anyConnected = Object.values(nextStatuses).some((s) => s.connected);
        if (!anyConnected) {
          setMessages([]);
          messagesRef.current = [];
          setSyncWarning(null);
          return;
        }

        const result = await queryMailMessages(
          {
            provider: scope,
            folder,
            unreadOnly: filter === 'unread',
            query: q || undefined,
            maxResults: 30,
          },
          useAppStore.getState().settings.mail
        );
        if (seq !== querySeqRef.current) return;

        if (result.errors.length > 0 && result.messages.length === 0) {
          setSyncWarning(result.errors[0].message);
          // SWR 保底：不覆盖当前已渲染的有效列表
          return;
        }

        setSyncWarning(result.errors.length > 0 ? result.errors[0].message : null);
        setMessages(result.messages);
        messagesRef.current = result.messages;

        setStarredKeys((prev) => {
          const next = new Set(prev);
          for (const m of result.messages) {
            const k = makeMailItemKey(m.provider, m.id);
            if (folder === 'starred' || m.starred) {
              next.add(k);
            }
          }
          return next;
        });

        const focusTarget = pendingFocusMsgRef.current;
        if (focusTarget) {
          pendingFocusMsgRef.current = null;
          const focusKey = makeMailItemKey(focusTarget.provider, focusTarget.messageId);
          setActiveKey(focusKey);
          void loadMessageDetail(focusTarget.provider, focusTarget.messageId);
        } else if (result.messages.length > 0) {
          const prevKey = activeKeyRef.current;
          const stillVisible =
            prevKey !== null &&
            result.messages.some((m) => makeMailItemKey(m.provider, m.id) === prevKey);
          if (!stillVisible) {
            const first = result.messages[0];
            setActiveKey(makeMailItemKey(first.provider, first.id));
            void loadMessageDetail(first.provider, first.id);
          }
        } else {
          setActiveKey(null);
        }
      } finally {
        if (seq === querySeqRef.current) {
          setLoading(false);
        }
      }
    },
    [accountScope, debouncedQuery, filterMode, loadMessageDetail, selectedFolder]
  );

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
        setFullscreen(false);
        setSelectMode(false);
        setSelectedKeys(new Set());
        setComposeDraft(null);
        setThreadExpanded(false);
        if (!focusRequest) {
          const initScope = widgetData?.provider ?? 'all';
          const initFilter = widgetData?.filter ?? 'all';
          setAccountScope(initScope);
          setSelectedFolder('inbox');
          setFilterMode(initFilter);
          setSearchQuery('');
          setDebouncedQuery('');
          if (widgetData?.cachedMessages?.length && messagesRef.current.length === 0) {
            setMessages(widgetData.cachedMessages);
            messagesRef.current = widgetData.cachedMessages;
          }
        }
      }
    }
    return () => {
      unregisterModal();
    };
  }, [
    focusRequest,
    minimizedRef,
    open,
    registerModal,
    skipEnterAnimationRef,
    unregisterModal,
    widgetData?.cachedMessages,
    widgetData?.filter,
    widgetData?.provider,
  ]);

  useLayoutEffect(() => {
    if (!open || !focusRequest) return;
    const nextScope = focusRequest.provider ?? widgetData?.provider ?? 'all';
    const nextFolder = focusRequest.folder ?? 'inbox';
    const nextFilter = focusRequest.filter ?? 'all';
    setAccountScope(nextScope);
    setSelectedFolder(nextFolder);
    setFilterMode(nextFilter);
    setSearchQuery('');
    setDebouncedQuery('');
    setSelectMode(false);
    setSelectedKeys(new Set());
    setThreadExpanded(false);

    if (focusRequest.composeNew) {
      setComposeDraft({
        mode: 'new',
        provider:
          nextScope !== 'all' ? nextScope : defaultSendProvider,
        to: '',
        cc: '',
        bcc: '',
        subject: '',
        body: '',
        attachments: [],
      });
    } else {
      setComposeDraft(null);
    }

    if (focusRequest.focusMessage) {
      pendingFocusMsgRef.current = focusRequest.focusMessage;
      const targetKey = makeMailItemKey(
        focusRequest.focusMessage.provider,
        focusRequest.focusMessage.messageId
      );
      setActiveKey(targetKey);
      void loadMessageDetail(
        focusRequest.focusMessage.provider,
        focusRequest.focusMessage.messageId
      );
    }

    onConsumeFocusRequest?.();
  }, [
    defaultSendProvider,
    focusRequest,
    loadMessageDetail,
    onConsumeFocusRequest,
    open,
    widgetData?.provider,
  ]);

  useEffect(() => {
    if (!open) return;
    void fetchMailbox();
  }, [open, accountScope, selectedFolder, filterMode, debouncedQuery, fetchMailbox]);

  useEffect(() => {
    if (!open) return;
    const unsubToken = subscribeMailTokenChange(() => {
      void fetchMailbox();
    });
    let timer: number | null = null;
    const unsubData = subscribeMailDataChange(() => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        void fetchMailbox();
      }, 400);
    });
    return () => {
      unsubToken();
      unsubData();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [fetchMailbox, open]);

  const handleOpenComposeNew = useCallback(() => {
    setComposeDraft({
      mode: 'new',
      provider: defaultSendProvider,
      to: '',
      cc: '',
      bcc: '',
      subject: '',
      body: '',
      attachments: [],
    });
  }, [defaultSendProvider]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'f' && !e.shiftKey) {
          e.preventDefault();
          searchInputRef.current?.focus();
          return;
        }
        if (lower === 'n' && !e.shiftKey && connectedProviders.length > 0) {
          e.preventDefault();
          handleOpenComposeNew();
          return;
        }
        if (lower === 'r' && !e.shiftKey) {
          e.preventDefault();
          void fetchMailbox();
          return;
        }
      }
      if (
        !composeDraft &&
        !selectMode &&
        (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
        !(
          e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.isContentEditable)
        )
      ) {
        const list = messagesRef.current;
        if (list.length > 0) {
          e.preventDefault();
          const curIdx = list.findIndex(
            (m) => makeMailItemKey(m.provider, m.id) === activeKeyRef.current
          );
          const nextIdx =
            e.key === 'ArrowDown'
              ? Math.min(list.length - 1, curIdx < 0 ? 0 : curIdx + 1)
              : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1);
          const nextMsg = list[nextIdx];
          if (nextMsg) {
            const nextKey = makeMailItemKey(nextMsg.provider, nextMsg.id);
            setActiveKey(nextKey);
            setThreadExpanded(false);
            void loadMessageDetail(nextMsg.provider, nextMsg.id);
          }
        }
        return;
      }
      if (e.key !== 'Escape' || hiddenForGenieRef.current) return;
      if (composeDraft) {
        setComposeDraft(null);
      } else if (selectMode) {
        setSelectMode(false);
        setSelectedKeys(new Set());
      } else if (searchQuery) {
        setSearchQuery('');
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    composeDraft,
    connectedProviders.length,
    fetchMailbox,
    handleOpenComposeNew,
    hiddenForGenieRef,
    loadMessageDetail,
    open,
    requestClose,
    searchQuery,
    selectMode,
  ]);

  const activeSummary = useMemo<MailMessageSummary | null>(() => {
    if (!activeKey) return null;
    const inList = messages.find(
      (m) => makeMailItemKey(m.provider, m.id) === activeKey
    );
    if (inList) return inList;
    return detailCache[activeKey] ?? null;
  }, [activeKey, detailCache, messages]);

  const activeDetail = activeKey ? detailCache[activeKey] ?? null : null;
  const activeThread =
    activeSummary?.threadId
      ? threadCache[`${activeSummary.provider}:${activeSummary.threadId}`] ?? null
      : null;

  const inboxUnreadCount = useMemo(
    () => (selectedFolder === 'inbox' ? messages.filter((m) => m.unread).length : 0),
    [messages, selectedFolder]
  );

  const folderTitle = useMemo(() => {
    switch (selectedFolder) {
      case 'inbox':
        return t.mailAppFolderInbox;
      case 'starred':
        return t.mailAppFolderStarred;
      case 'sent':
        return t.mailAppFolderSent;
      case 'drafts':
        return t.mailAppFolderDrafts;
      case 'spam':
        return t.mailAppFolderSpam;
      case 'trash':
        return t.mailAppFolderTrash;
      case 'all':
        return t.mailAppFolderAll;
    }
  }, [selectedFolder, t]);

  const showToast = useCallback(
    (message: string, variant: 'default' | 'success' | 'error' = 'default') => {
      useToastStore.getState().showToast({
        message,
        variant,
        durationMs: 2600,
      });
    },
    []
  );

  const handleSelectMessage = useCallback(
    (msg: MailMessageSummary) => {
      const key = makeMailItemKey(msg.provider, msg.id);
      setComposeDraft(null);
      setActiveKey(key);
      setThreadExpanded(false);
      void loadMessageDetail(msg.provider, msg.id);

      if (msg.unread) {
        setMessages((prev) =>
          prev.map((item) =>
            item.provider === msg.provider && item.id === msg.id
              ? { ...item, unread: false }
              : item
          )
        );
        void markMailMessagesRead(
          {
            items: [
              {
                provider: msg.provider,
                messageId: msg.id,
                previousUnread: true,
              },
            ],
            read: true,
          },
          useAppStore.getState().settings.mail
        );
      }
    },
    [loadMessageDetail]
  );

  const handleStartReply = useCallback(
    (target: MailMessageSummary, replyAll = false) => {
      const key = makeMailItemKey(target.provider, target.id);
      const det = detailCache[key];
      const toAddr = target.fromEmail || target.from;
      const reSubject = /^re:/i.test(target.subject)
        ? target.subject
        : `Re: ${target.subject}`;
      setComposeDraft({
        mode: replyAll ? 'replyAll' : 'reply',
        provider: target.provider,
        to: toAddr,
        cc: replyAll && det?.cc ? det.cc : '',
        bcc: '',
        subject: reSubject,
        body: '',
        attachments: [],
        replyMessageId: target.id,
        originalSummary: det ?? target,
      });
    },
    [detailCache]
  );

  const handleStartForward = useCallback(
    (target: MailMessageSummary) => {
      const key = makeMailItemKey(target.provider, target.id);
      const det = detailCache[key];
      const fwdSubject = /^fwd:/i.test(target.subject)
        ? target.subject
        : `Fwd: ${target.subject}`;
      setComposeDraft({
        mode: 'forward',
        provider: target.provider,
        to: '',
        cc: '',
        bcc: '',
        subject: fwdSubject,
        body: '',
        attachments: [],
        replyMessageId: target.id,
        originalSummary: det ?? target,
      });
    },
    [detailCache]
  );

  const handleMarkMessagesRead = useCallback(
    async (items: MailMessageSummary[], read: boolean) => {
      if (items.length === 0) return;
      const keySet = new Set(items.map((m) => makeMailItemKey(m.provider, m.id)));
      setMessages((prev) =>
        prev.map((m) =>
          keySet.has(makeMailItemKey(m.provider, m.id)) ? { ...m, unread: !read } : m
        )
      );
      setActionBusy(true);
      try {
        const res = await markMailMessagesRead(
          {
            items: items.map((m) => ({
              provider: m.provider,
              messageId: m.id,
              previousUnread: m.unread,
            })),
            read,
          },
          useAppStore.getState().settings.mail
        );
        if (res.updated.length > 0) {
          showToast(
            t.aiAssistantToastMailMarkedRead.replace('{count}', String(res.updated.length)),
            'success'
          );
        }
        if (selectMode) {
          setSelectedKeys(new Set());
          setSelectMode(false);
        }
      } catch (err) {
        showToast(
          t.aiAssistantMailActionFailed.replace(
            '{msg}',
            err instanceof Error ? err.message : String(err)
          ),
          'error'
        );
      } finally {
        setActionBusy(false);
      }
    },
    [selectMode, showToast, t]
  );

  const handleArchiveMessages = useCallback(
    async (items: MailMessageSummary[]) => {
      if (items.length === 0) return;
      const keySet = new Set(items.map((m) => makeMailItemKey(m.provider, m.id)));
      setActionBusy(true);
      try {
        const res = await archiveMailMessages(
          items.map((m) => ({ provider: m.provider, messageId: m.id })),
          useAppStore.getState().settings.mail
        );
        if (res.archived.length > 0) {
          setMessages((prev) =>
            prev.filter((m) => !keySet.has(makeMailItemKey(m.provider, m.id)))
          );
          showToast(
            t.aiAssistantToastMailArchived.replace('{count}', String(res.archived.length)),
            'success'
          );
        }
        if (selectMode) {
          setSelectedKeys(new Set());
          setSelectMode(false);
        }
      } catch (err) {
        showToast(
          t.aiAssistantMailActionFailed.replace(
            '{msg}',
            err instanceof Error ? err.message : String(err)
          ),
          'error'
        );
      } finally {
        setActionBusy(false);
      }
    },
    [selectMode, showToast, t]
  );

  const handleTrashMessages = useCallback(
    async (items: MailMessageSummary[]) => {
      if (items.length === 0) return;
      const keySet = new Set(items.map((m) => makeMailItemKey(m.provider, m.id)));
      setActionBusy(true);
      try {
        const res = await batchTrashMailMessages(
          items.map((m) => ({ provider: m.provider, messageId: m.id })),
          useAppStore.getState().settings.mail
        );
        if (res.trashed.length > 0) {
          setMessages((prev) =>
            prev.filter((m) => !keySet.has(makeMailItemKey(m.provider, m.id)))
          );
          showToast(
            res.trashed.length === 1
              ? t.aiAssistantToastMailTrashed
              : t.aiAssistantToastMailBatchTrashed.replace(
                  '{count}',
                  String(res.trashed.length)
                ),
            'success'
          );
        }
        if (selectMode) {
          setSelectedKeys(new Set());
          setSelectMode(false);
        }
      } catch (err) {
        showToast(
          t.aiAssistantMailTrashFailed.replace(
            '{msg}',
            err instanceof Error ? err.message : String(err)
          ),
          'error'
        );
      } finally {
        setActionBusy(false);
      }
    },
    [selectMode, showToast, t]
  );

  const handleRestoreMessages = useCallback(
    async (items: MailMessageSummary[]) => {
      if (items.length === 0) return;
      const keySet = new Set(items.map((m) => makeMailItemKey(m.provider, m.id)));
      setActionBusy(true);
      try {
        const res = await batchRestoreMailMessages(
          items.map((m) => ({ provider: m.provider, messageId: m.id })),
          useAppStore.getState().settings.mail
        );
        if (res.restored.length > 0) {
          setMessages((prev) =>
            prev.filter((m) => !keySet.has(makeMailItemKey(m.provider, m.id)))
          );
          showToast(t.aiAssistantToastMailRestored, 'success');
        }
        if (selectMode) {
          setSelectedKeys(new Set());
          setSelectMode(false);
        }
      } catch (err) {
        showToast(
          t.aiAssistantMailRestoreFailed.replace(
            '{msg}',
            err instanceof Error ? err.message : String(err)
          ),
          'error'
        );
      } finally {
        setActionBusy(false);
      }
    },
    [selectMode, showToast, t]
  );

  const handleToggleStar = useCallback(
    async (msg: MailMessageSummary) => {
      const key = makeMailItemKey(msg.provider, msg.id);
      const current = starredKeys.has(key) || selectedFolder === 'starred';
      const nextStarred = !current;
      setStarredKeys((prev) => {
        const next = new Set(prev);
        if (nextStarred) next.add(key);
        else next.delete(key);
        return next;
      });
      try {
        await starMailMessage(
          { provider: msg.provider, messageId: msg.id, starred: nextStarred },
          useAppStore.getState().settings.mail
        );
        if (!nextStarred && selectedFolder === 'starred') {
          setMessages((prev) =>
            prev.filter((m) => makeMailItemKey(m.provider, m.id) !== key)
          );
        }
      } catch (err) {
        setStarredKeys((prev) => {
          const next = new Set(prev);
          if (current) next.add(key);
          else next.delete(key);
          return next;
        });
        showToast(
          t.aiAssistantMailActionFailed.replace(
            '{msg}',
            err instanceof Error ? err.message : String(err)
          ),
          'error'
        );
      }
    },
    [selectedFolder, showToast, starredKeys, t]
  );

  const handleToggleSpam = useCallback(async () => {
    if (!activeSummary) return;
    const targetSpam = selectedFolder !== 'spam';
    setActionBusy(true);
    try {
      await markMailMessageSpam(
        {
          provider: activeSummary.provider,
          messageId: activeSummary.id,
          spam: targetSpam,
        },
        useAppStore.getState().settings.mail
      );
      const key = makeMailItemKey(activeSummary.provider, activeSummary.id);
      setMessages((prev) =>
        prev.filter((m) => makeMailItemKey(m.provider, m.id) !== key)
      );
      showToast(t.aiAssistantToastMailSpamUpdated, 'success');
    } catch (err) {
      showToast(
        t.aiAssistantMailActionFailed.replace(
          '{msg}',
          err instanceof Error ? err.message : String(err)
        ),
        'error'
      );
    } finally {
      setActionBusy(false);
    }
  }, [activeSummary, selectedFolder, showToast, t]);

  const handleToggleThread = useCallback(async () => {
    if (!activeSummary?.threadId) return;
    if (threadExpanded) {
      setThreadExpanded(false);
      return;
    }
    const cacheKey = `${activeSummary.provider}:${activeSummary.threadId}`;
    if (threadCache[cacheKey]) {
      setThreadExpanded(true);
      return;
    }
    setThreadLoading(true);
    try {
      const fetched = await readMailThread(
        activeSummary.provider,
        activeSummary.threadId,
        useAppStore.getState().settings.mail
      );
      setThreadCache((prev) => ({ ...prev, [cacheKey]: fetched }));
      setThreadExpanded(true);
    } catch (err) {
      showToast(
        t.aiAssistantMailActionFailed.replace(
          '{msg}',
          err instanceof Error ? err.message : String(err)
        ),
        'error'
      );
    } finally {
      setThreadLoading(false);
    }
  }, [activeSummary, showToast, t, threadCache, threadExpanded]);

  const handleUnsubscribe = useCallback(
    async (det: MailMessageDetail) => {
      if (!det.unsubscribe) return;
      const { oneClick, httpsUrl, mailtoAddress, mailtoSubject, mailtoBody } =
        det.unsubscribe;
      if (!oneClick && !(mailtoAddress && det.provider === 'gmail') && httpsUrl) {
        window.open(httpsUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      setUnsubscribing(true);
      try {
        const method = oneClick
          ? 'one_click'
          : mailtoAddress && det.provider === 'gmail'
          ? 'mailto'
          : 'open_url';
        const [res] = await unsubscribeMailTargets(
          [
            {
              provider: det.provider,
              messageId: det.id,
              from: det.from,
              subject: det.subject,
              method,
              httpsUrl,
              mailtoAddress,
              mailtoSubject,
              mailtoBody,
            },
          ],
          useAppStore.getState().settings.mail
        );
        if (res?.ok) {
          showToast(t.aiAssistantMailUnsubOk, 'success');
        } else if (res?.fallbackOpenUrl) {
          window.open(res.fallbackOpenUrl, '_blank', 'noopener,noreferrer');
        } else if (res?.error) {
          showToast(res.error, 'error');
        }
      } finally {
        setUnsubscribing(false);
      }
    },
    [showToast, t.aiAssistantMailUnsubOk]
  );

  const handleSendCompose = useCallback(async () => {
    if (!composeDraft) return;
    setSending(true);
    const mailSettings = useAppStore.getState().settings.mail;
    try {
      if (composeDraft.mode === 'new') {
        await sendNewMail(
          {
            provider: composeDraft.provider,
            to: composeDraft.to.trim(),
            cc: composeDraft.cc.trim() || undefined,
            bcc: composeDraft.bcc.trim() || undefined,
            subject: composeDraft.subject.trim(),
            body: composeDraft.body,
            attachments: composeDraft.attachments.length
              ? composeDraft.attachments
              : undefined,
          },
          mailSettings
        );
        showToast(t.aiAssistantToastMailSentNew, 'success');
      } else if (composeDraft.mode === 'forward' && composeDraft.replyMessageId) {
        await forwardMailMessage(
          {
            provider: composeDraft.provider,
            messageId: composeDraft.replyMessageId,
            to: composeDraft.to.trim(),
            cc: composeDraft.cc.trim() || undefined,
            comment: composeDraft.body,
            attachments: composeDraft.attachments.length
              ? composeDraft.attachments
              : undefined,
          },
          mailSettings
        );
        showToast(t.aiAssistantToastMailForwarded, 'success');
      } else if (composeDraft.replyMessageId) {
        await sendMailReply(
          {
            provider: composeDraft.provider,
            messageId: composeDraft.replyMessageId,
            to: composeDraft.to.trim() || undefined,
            cc: composeDraft.cc.trim() || undefined,
            bcc: composeDraft.bcc.trim() || undefined,
            replyAll: composeDraft.mode === 'replyAll',
            subject: composeDraft.subject.trim() || undefined,
            body: composeDraft.body,
            attachments: composeDraft.attachments.length
              ? composeDraft.attachments
              : undefined,
          },
          mailSettings
        );
        showToast(t.aiAssistantToastMailSent, 'success');
      }
      setComposeDraft(null);
    } catch (err) {
      showToast(
        t.aiAssistantMailSendFailed.replace(
          '{msg}',
          err instanceof Error ? err.message : String(err)
        ),
        'error'
      );
    } finally {
      setSending(false);
    }
  }, [composeDraft, showToast, t]);

  const handleSaveDraft = useCallback(async () => {
    if (!composeDraft) return;
    setSavingDraft(true);
    try {
      await createMailDraft(
        {
          provider: composeDraft.provider,
          to: composeDraft.to.trim() || undefined,
          cc: composeDraft.cc.trim() || undefined,
          bcc: composeDraft.bcc.trim() || undefined,
          subject: composeDraft.subject.trim(),
          body: composeDraft.body,
          attachments: composeDraft.attachments.length
            ? composeDraft.attachments
            : undefined,
        },
        useAppStore.getState().settings.mail
      );
      showToast(t.aiAssistantToastMailDraftCreated, 'success');
      setComposeDraft(null);
    } catch (err) {
      showToast(
        t.aiAssistantMailActionFailed.replace(
          '{msg}',
          err instanceof Error ? err.message : String(err)
        ),
        'error'
      );
    } finally {
      setSavingDraft(false);
    }
  }, [composeDraft, showToast, t]);

  if (!open && !minimized) return null;

  const showDisconnectedOnboarding =
    hasCheckedStatus && connectedProviders.length === 0 && messages.length === 0;

  return (
    <MacWindowShell
      portal
      open={open}
      minimized={minimized}
      fullscreen={fullscreen}
      hiddenForGenie={hiddenForGenie}
      isClosing={isClosing}
      dialogRef={dialogRef}
      backdropRef={backdropRef}
      onBackdropDismiss={requestClose}
      theme={isDark ? 'dark' : 'light'}
      backdropClassName="bg-[#1c1c20]/34 backdrop-blur-[10px]"
      shadow="0 24px 56px rgba(0, 0, 0, 0.34)"
      dialogClassName=""
      ariaLabel={t.mailAppTitle}
    >
        <div
          ref={surfaceRef}
          data-theme={isDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            isDark
              ? 'bg-[#1e1e22] text-white/92 ring-1 ring-inset ring-white/[0.13]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-4 top-[20px]"
            variant={isDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            fullscreen={fullscreen}
          />

          {showDisconnectedOnboarding ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[18px] bg-gradient-to-b from-[#2294ff] to-[#0066e6] text-white shadow-[0_10px_24px_rgba(0,122,255,0.28)]">
                <Mail className="h-8 w-8" strokeWidth={2} />
              </div>
              <h2 className="text-[18px] font-semibold tracking-tight">
                {t.mailWidgetDisconnectedTitle}
              </h2>
              <p
                className={`mt-2 max-w-[420px] text-[13px] leading-relaxed ${
                  isDark ? 'text-white/56' : 'text-[#6c6c70]'
                }`}
              >
                {oauthSupported ? t.mailWidgetDisconnectedDesc : t.mailWidgetWebHint}
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                {onOpenMailSettings && (
                  <button
                    type="button"
                    onClick={onOpenMailSettings}
                    className={`inline-flex items-center gap-1.5 rounded-[10px] px-4 py-2 text-[13px] font-medium text-white transition active:scale-[0.98] cursor-pointer ${
                      isDark
                        ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                        : 'bg-[#007aff] hover:bg-[#0a84ff]'
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                    <span>{t.mailWidgetOpenSettings}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void fetchMailbox()}
                  disabled={loading}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-medium transition cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]'
                      : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>{t.mailWidgetRefresh}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <MailSidebar
                open={sidebarOpen}
                isDark={isDark}
                accountScope={accountScope}
                selectedFolder={selectedFolder}
                statuses={statuses}
                inboxUnreadCount={inboxUnreadCount}
                onToggleSidebar={() => setSidebarOpen(false)}
                onSelectAccountScope={(scope) => {
                  setAccountScope(scope);
                  setSelectMode(false);
                  setSelectedKeys(new Set());
                }}
                onSelectFolder={(folder) => {
                  setSelectedFolder(folder);
                  setSelectMode(false);
                  setSelectedKeys(new Set());
                }}
                onComposeNew={handleOpenComposeNew}
                onOpenMailSettings={onOpenMailSettings}
              />

              <MailListPane
                isDark={isDark}
                fullscreen={fullscreen}
                sidebarOpen={sidebarOpen}
                folder={selectedFolder}
                folderTitle={folderTitle}
                filterMode={filterMode}
                searchQuery={searchQuery}
                messages={messages}
                activeKey={activeKey}
                starredKeys={starredKeys}
                loading={loading}
                batchBusy={actionBusy}
                syncWarning={syncWarning}
                selectMode={selectMode}
                selectedKeys={selectedKeys}
                searchInputRef={searchInputRef}
                onToggleSidebar={() => setSidebarOpen((v) => !v)}
                onComposeNew={handleOpenComposeNew}
                onSearchChange={setSearchQuery}
                onFilterModeChange={setFilterMode}
                onRefresh={() => void fetchMailbox()}
                onToggleSelectMode={() => {
                  setSelectMode((prev) => {
                    if (prev) setSelectedKeys(new Set());
                    return !prev;
                  });
                }}
                onToggleSelectItem={(key) => {
                  setSelectedKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                }}
                onSelectAll={() =>
                  setSelectedKeys(
                    new Set(messages.map((m) => makeMailItemKey(m.provider, m.id)))
                  )
                }
                onClearSelection={() => setSelectedKeys(new Set())}
                onSelectMessage={handleSelectMessage}
                onReplyMessage={handleStartReply}
                onForwardMessage={handleStartForward}
                onToggleStarMessage={(msg) => void handleToggleStar(msg)}
                onMarkMessagesRead={(items, read) =>
                  void handleMarkMessagesRead(items, read)
                }
                onArchiveMessages={(items) => void handleArchiveMessages(items)}
                onTrashMessages={(items) => void handleTrashMessages(items)}
                onRestoreMessages={(items) => void handleRestoreMessages(items)}
              />

              {composeDraft ? (
                <MailComposeSheet
                  isDark={isDark}
                  draft={composeDraft}
                  connectedProviders={connectedProviders}
                  sending={sending}
                  savingDraft={savingDraft}
                  onChangeDraft={(patch) =>
                    setComposeDraft((prev) => (prev ? { ...prev, ...patch } : null))
                  }
                  onSend={() => void handleSendCompose()}
                  onSaveDraft={() => void handleSaveDraft()}
                  onClose={() => setComposeDraft(null)}
                  onErrorToast={(msg) => showToast(msg, 'error')}
                />
              ) : (
                <MailReaderPane
                  isDark={isDark}
                  folder={selectedFolder}
                  summary={activeSummary}
                  detail={activeDetail}
                  detailLoading={
                    activeKey !== null && detailLoadingKey === activeKey
                  }
                  detailError={detailError}
                  thread={activeThread}
                  threadExpanded={threadExpanded}
                  threadLoading={threadLoading}
                  isStarred={
                    Boolean(activeKey && starredKeys.has(activeKey)) ||
                    selectedFolder === 'starred'
                  }
                  actionBusy={actionBusy}
                  unsubscribing={unsubscribing}
                  onComposeNew={handleOpenComposeNew}
                  onReply={(replyAll) =>
                    activeSummary && handleStartReply(activeSummary, replyAll)
                  }
                  onForward={() =>
                    activeSummary && handleStartForward(activeSummary)
                  }
                  onArchive={() =>
                    activeSummary && void handleArchiveMessages([activeSummary])
                  }
                  onToggleRead={() =>
                    activeSummary &&
                    void handleMarkMessagesRead([activeSummary], activeSummary.unread)
                  }
                  onToggleStar={() =>
                    activeSummary && void handleToggleStar(activeSummary)
                  }
                  onToggleSpam={() => void handleToggleSpam()}
                  onTrashOrRestore={() => {
                    if (!activeSummary) return;
                    if (selectedFolder === 'trash') {
                      void handleRestoreMessages([activeSummary]);
                    } else {
                      void handleTrashMessages([activeSummary]);
                    }
                  }}
                  onRetryDetail={() => {
                    if (activeSummary) {
                      void loadMessageDetail(activeSummary.provider, activeSummary.id, true);
                    }
                  }}
                  onToggleThread={() => void handleToggleThread()}
                  onUnsubscribe={(det) => void handleUnsubscribe(det)}
                />
              )}
            </>
          )}
        </div>
    </MacWindowShell>
  );
};
