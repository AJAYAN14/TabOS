import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Calendar,
  CheckCheck,
  ChevronRight,
  Clock,
  FileText,
  Flame,
  History,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  PanelLeft,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useT } from '../../i18n';
import {
  getMissingAiConfigItems,
  type AiErrorCode,
  type MissingAiConfigItem,
} from '../../platform/ai';
import {
  executeProposedAction,
  isDeleteProposedAction,
  revertProposedAction,
  runAiAssistantTurn,
  type AiActionUndoData,
  type AiProposedAction,
} from '../../engine/aiTools';
import {
  clearAiSessions,
  createAiMessageId,
  createAiSessionId,
  deleteAiSession,
  deriveSessionTitle,
  loadAiSessions,
  upsertAiSession,
  type AiChatSession,
  type AiUiMessage,
} from '../../platform/aiSessions';
import { AiActionCard } from './AiActionCard';
import { createGrokBot, type GrokBotInstance, type GrokBotState } from '../../engine/grokBotEngine';
import { normalizeAiPetColor } from '../../store/slices/persistence';
import { prefersReducedMotion } from '../../utils/spring';
import { BOT_VIEWBOX_SIZE, buildBotTheme } from '../desktop/aiPet/petTypesAndUtils';

interface GrokBotAvatarProps {
  color: string;
  state: GrokBotState;
  animated: boolean;
}

const GrokBotAvatar: React.FC<GrokBotAvatarProps> = React.memo(({ color, state, animated }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<GrokBotInstance | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const bot = createGrokBot(host, {
      size: BOT_VIEWBOX_SIZE,
      zoomMul: 1.15,
      state,
      seed: 42,
      follow: false,
      gazeAlways: false,
      compact: true,
      staticMode: !animated,
      reducedMotion: prefersReducedMotion() || !animated,
      theme: buildBotTheme(color),
      glow: null,
      recipesUrl: './static/grok-recipes.json',
    });

    botRef.current = bot;
    void bot.ready.then(() => {
      const svg = bot.el;
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
      }
    });

    return () => {
      bot.destroy();
      if (botRef.current === bot) {
        botRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animated]);

  useEffect(() => {
    botRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    botRef.current?.setTheme(buildBotTheme(color));
  }, [color]);

  return <div ref={hostRef} className="-mt-[4px] h-[30px] w-[30px] shrink-0" aria-hidden="true" />;
});
GrokBotAvatar.displayName = 'GrokBotAvatar';

interface AiAssistantModalProps {
  open: boolean;
  initialPrompt?: string;
  initialDraftOnly?: boolean;
  onConsumeInitialPrompt?: () => void;
  onOpenAiSettings: () => void;
  onClose: () => void;
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  open,
  initialPrompt,
  initialDraftOnly = false,
  onConsumeInitialPrompt,
  onOpenAiSettings,
  onClose,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const aiSettings = useAppStore((s) => s.settings.ai);
  const rawPetColor = useAppStore((s) => s.settings.aiPetColor);
  const petColor = normalizeAiPetColor(rawPetColor);
  const lang = useAppStore((s) => s.settings.lang);
  const calendars = useAppStore((s) => s.calendars);
  const todoLists = useAppStore((s) => s.todoLists);
  const showToast = useToastStore((s) => s.showToast);

  const [sessionId, setSessionId] = useState<string>(() => createAiSessionId());
  const [messages, setMessages] = useState<AiUiMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [statusHint, setStatusHint] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [sessions, setSessions] = useState<AiChatSession[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [openSessionReady, setOpenSessionReady] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const welcomeBotHostRef = useRef<HTMLDivElement | null>(null);
  const welcomeBotRef = useRef<GrokBotInstance | null>(null);
  const createdAtRef = useRef<number>(Date.now());
  const messagesRef = useRef<AiUiMessage[]>([]);
  messagesRef.current = messages;

  const showWelcomeBot = open && messages.length === 0;

  useEffect(() => {
    if (!showWelcomeBot) {
      welcomeBotRef.current?.destroy();
      welcomeBotRef.current = null;
      return;
    }

    const host = welcomeBotHostRef.current;
    if (!host) return;

    const bot = createGrokBot(host, {
      size: BOT_VIEWBOX_SIZE,
      zoomMul: 1.08,
      state: 'idle',
      seed: 42,
      follow: true,
      gazeAlways: true,
      reducedMotion: prefersReducedMotion(),
      theme: buildBotTheme(petColor),
      glow: null,
      recipesUrl: './static/grok-recipes.json',
    });

    welcomeBotRef.current = bot;
    void bot.ready.then(() => {
      const svg = bot.el;
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
      }
    });

    return () => {
      bot.destroy();
      if (welcomeBotRef.current === bot) {
        welcomeBotRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWelcomeBot]);

  useEffect(() => {
    welcomeBotRef.current?.setTheme(buildBotTheme(petColor));
  }, [petColor]);

  const missingConfigItems = useMemo(
    () => getMissingAiConfigItems(aiSettings),
    [aiSettings]
  );
  const aiReady = missingConfigItems.length === 0;

  const missingConfigText = useMemo(() => {
    const labelMap: Record<MissingAiConfigItem, string> = {
      baseUrl: t.aiAssistantConfigMissingBaseUrl,
      invalidUrl: t.aiAssistantConfigMissingInvalidUrl,
      model: t.aiAssistantConfigMissingModel,
      apiKey: t.aiAssistantConfigMissingApiKey,
    };
    const sep = lang.startsWith('zh') ? '、' : ', ';
    const items = missingConfigItems.map((item) => labelMap[item]).join(sep);
    return t.aiAssistantConfigMissingDesc.replace('{items}', items);
  }, [lang, missingConfigItems, t]);

  const mapError = useCallback(
    (code?: AiErrorCode, detail?: string): string => {
      switch (code) {
        case 'missing_config':
          return t.translateMissingKeyTip;
        case 'invalid_url':
          return t.translateErrorInvalidUrl;
        case 'permission_denied':
          return t.translateErrorPermissionDenied;
        case 'unauthorized':
          return t.translateErrorUnauthorized;
        case 'rate_limited':
          return t.translateErrorRateLimited;
        case 'network_or_cors':
          return t.translateErrorNetwork;
        case 'empty_response':
          return t.translateErrorEmpty;
        case 'api_error':
          return detail ? `${t.translateErrorApi}: ${detail}` : t.translateErrorApi;
        default:
          return t.translateErrorNetwork;
      }
    },
    [t]
  );

  // 每次打开弹窗默认呈现干净新对话，同时后台加载最近 10 次暂存历史
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setSending(false);
      setStatusHint('');
      setHistoryOpen(false);
      setOpenSessionReady(false);
      return;
    }

    setSessionId(createAiSessionId());
    createdAtRef.current = Date.now();
    setMessages([]);
    setInput('');
    setHistoryQuery('');
    setSidebarOpen(true);
    setStatusHint('');
    setOpenSessionReady(true);
    void loadAiSessions().then(setSessions);

    const timer = window.setTimeout(() => {
      const el = inputRef.current;
      if (el && !el.disabled) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, statusHint]);

  const persistSession = useCallback(
    async (sid: string, nextMessages: AiUiMessage[]) => {
      if (nextMessages.length === 0) return;
      const updated = await upsertAiSession({
        id: sid,
        title: deriveSessionTitle(nextMessages, t.aiAssistantNewChat),
        createdAt: createdAtRef.current,
        updatedAt: Date.now(),
        messages: nextMessages,
      });
      setSessions(updated);
    },
    [t.aiAssistantNewChat]
  );

  const handleSend = useCallback(
    async (rawText?: string) => {
      const content = (rawText ?? input).trim();
      if (!content || sending) return;

      if (!aiReady) {
        return;
      }

      const userMsg: AiUiMessage = {
        id: createAiMessageId(),
        role: 'user',
        content,
        createdAt: Date.now(),
      };
      const assistantMsgId = createAiMessageId();
      const placeholderAssistant: AiUiMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
      };

      const baseMessages = [...messages, userMsg];
      setMessages([...baseMessages, placeholderAssistant]);
      setInput('');
      setSending(true);
      setStatusHint('');

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const storeState = useAppStore.getState();
      const res = await runAiAssistantTurn({
        ai: aiSettings,
        history: baseMessages.map((m) => ({ role: m.role, content: m.content })),
        snapshot: {
          calendars: storeState.calendars,
          calendarEvents: storeState.calendarEvents,
          todoLists: storeState.todoLists,
          todos: storeState.todos,
          todosHistory: storeState.todosHistory,
          notes: storeState.notes,
          habits: storeState.habits,
          lang,
        },
        signal: controller.signal,
        onStreamText: (fullText) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, content: fullText } : m))
          );
        },
        onStatusHint: (hint) => {
          setStatusHint(hint);
        },
      });

      if (abortRef.current !== controller) return;
      abortRef.current = null;
      setSending(false);
      setStatusHint('');

      if (res.error === 'aborted') {
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId || m.content.trim()));
        return;
      }

      const finalAssistant: AiUiMessage = res.ok
        ? {
            id: assistantMsgId,
            role: 'assistant',
            content: res.text,
            actions: res.actions.length > 0 ? res.actions : undefined,
            createdAt: Date.now(),
          }
        : {
            id: assistantMsgId,
            role: 'assistant',
            content: res.text,
            error: mapError(res.error, res.detail),
            createdAt: Date.now(),
          };

      const nextList = [...baseMessages, finalAssistant];
      setMessages(nextList);
      void persistSession(sessionId, nextList);
    },
    [aiReady, aiSettings, input, lang, mapError, messages, onOpenAiSettings, persistSession, sending, sessionId]
  );

  useEffect(() => {
    if (!open || !openSessionReady || !initialPrompt?.trim()) return;
    const rawText = initialPrompt;
    const trimmed = initialPrompt.trim();
    const draftOnly = Boolean(initialDraftOnly);
    onConsumeInitialPrompt?.();
    if (draftOnly || !aiReady) {
      setInput(draftOnly ? rawText : trimmed);
      if (aiReady) {
        window.setTimeout(() => {
          const el = inputRef.current;
          if (el && !el.disabled) {
            el.focus();
            const len = el.value.length;
            el.setSelectionRange(len, len);
          }
        }, 130);
      }
      return;
    }
    void handleSend(trimmed);
  }, [
    aiReady,
    handleSend,
    initialDraftOnly,
    initialPrompt,
    onConsumeInitialPrompt,
    open,
    openSessionReady,
  ]);

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setStatusHint('');
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setStatusHint('');
    setSessionId(createAiSessionId());
    createdAtRef.current = Date.now();
    setMessages([]);
    setInput('');
    inputRef.current?.focus();
  };

  const handleSelectSession = (sess: AiChatSession) => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setStatusHint('');
    setSessionId(sess.id);
    createdAtRef.current = sess.createdAt;
    setMessages(sess.messages);
    setHistoryOpen(false);
  };

  const handleDeleteSession = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = await deleteAiSession(id);
    setSessions(updated);
    if (id === sessionId) {
      handleNewChat();
    }
  };

  const handleClearHistory = async () => {
    const updated = await clearAiSessions();
    setSessions(updated);
  };

  const updateActionInMessage = (msgId: string, nextAction: AiProposedAction) => {
    setMessages((prev) => {
      const next = prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a) => (a.id === nextAction.id ? nextAction : a)),
            }
      );
      void persistSession(sessionId, next);
      return next;
    });
  };

  const handleUndoAction = (msgId: string, actionId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'confirmed' || !targetAction.undoData) return;

    const result = revertProposedAction(targetAction.undoData, useAppStore.getState());
    if (!result.ok) {
      showToast({ message: result.error || t.aiAssistantFailed, variant: 'error' });
      return;
    }

    updateActionInMessage(msgId, { ...targetAction, status: 'reverted', undoData: undefined });
    showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
  };

  const handleConfirmAction = (msgId: string, actionId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;

    const result = executeProposedAction(
      targetAction,
      useAppStore.getState(),
      useAppStore.getState
    );
    const nextStatus: AiProposedAction = result.ok
      ? {
          ...targetAction,
          status: 'confirmed',
          undoData: result.undoData,
          errorMessage: undefined,
        }
      : { ...targetAction, status: 'failed', errorMessage: result.error };

    updateActionInMessage(msgId, nextStatus);
    if (result.ok) {
      const isDelete = isDeleteProposedAction(targetAction);
      showToast({
        message: isDelete ? t.aiAssistantToastDeleted : t.aiAssistantToastAdded,
        variant: 'success',
        undoLabel: result.undoData ? t.aiAssistantUndo : undefined,
        onUndo: result.undoData ? () => handleUndoAction(msgId, actionId) : undefined,
      });
    }
  };

  const handleCancelAction = (msgId: string, actionId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;
    updateActionInMessage(msgId, { ...targetAction, status: 'cancelled' });
  };

  const handleConfirmAllInMessage = (msgId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === msgId);
    if (!targetMsg?.actions?.length) return;
    let successCount = 0;
    let deleteCount = 0;
    const undoEntries: Array<{ actionId: string; undoData: AiActionUndoData }> = [];

    const updatedActions = targetMsg.actions.map((act): AiProposedAction => {
      if (act.status !== 'pending') return act;
      const res = executeProposedAction(act, useAppStore.getState(), useAppStore.getState);
      if (res.ok) {
        successCount += 1;
        if (isDeleteProposedAction(act)) deleteCount += 1;
        if (res.undoData) {
          undoEntries.push({ actionId: act.id, undoData: res.undoData });
        }
        return {
          ...act,
          status: 'confirmed',
          undoData: res.undoData,
          errorMessage: undefined,
        };
      }
      return { ...act, status: 'failed', errorMessage: res.error };
    });

    setMessages((prev) => {
      const next = prev.map((m) => (m.id === msgId ? { ...m, actions: updatedActions } : m));
      void persistSession(sessionId, next);
      return next;
    });

    if (successCount > 0) {
      const baseMsg =
        deleteCount === successCount ? t.aiAssistantToastDeleted : t.aiAssistantToastAdded;
      showToast({
        message: `${baseMsg} (${successCount})`,
        variant: 'success',
        undoLabel: undoEntries.length > 0 ? t.aiAssistantUndo : undefined,
        onUndo:
          undoEntries.length > 0
            ? () => {
                const revertedIds = new Set<string>();
                for (let i = undoEntries.length - 1; i >= 0; i -= 1) {
                  const entry = undoEntries[i];
                  const res = revertProposedAction(entry.undoData, useAppStore.getState());
                  if (res.ok) revertedIds.add(entry.actionId);
                }
                if (revertedIds.size > 0) {
                  setMessages((prev) => {
                    const next = prev.map((m) =>
                      m.id !== msgId
                        ? m
                        : {
                            ...m,
                            actions: m.actions?.map((a) =>
                              revertedIds.has(a.id)
                                ? { ...a, status: 'reverted' as const, undoData: undefined }
                                : a
                            ),
                          }
                    );
                    void persistSession(sessionId, next);
                    return next;
                  });
                  showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
                }
              }
            : undefined,
      });
    }
  };

  const quickPromptItems = useMemo(
    () => [
      {
        prompt: t.aiAssistantPrompt1,
        tag: t.aiAssistantActionCalendar,
        icon: Calendar,
        tone: isDark ? 'bg-blue-500/15 text-blue-300' : 'bg-[#eff6ff] text-[#2563eb]',
      },
      {
        prompt: t.aiAssistantPrompt2,
        tag: t.aiAssistantHistory,
        icon: Clock,
        tone: isDark ? 'bg-violet-500/15 text-violet-300' : 'bg-[#f5f3ff] text-[#7c3aed]',
      },
      {
        prompt: t.aiAssistantPrompt3,
        tag: t.aiAssistantActionNote,
        icon: FileText,
        tone: isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-[#fffbeb] text-[#b45309]',
      },
      {
        prompt: t.aiAssistantPrompt4,
        tag: t.aiAssistantActionHabit,
        icon: Flame,
        tone: isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-[#ecfdf5] text-[#059669]',
      },
    ],
    [isDark, t]
  );

  const filteredSessions = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q));
  }, [historyQuery, sessions]);

  const currentSessionTitle = useMemo(() => {
    if (messages.length === 0) return t.aiAssistantTitle;
    return deriveSessionTitle(messages, t.aiAssistantNewChat);
  }, [messages, t.aiAssistantNewChat, t.aiAssistantTitle]);

  const showSidebar = isFullscreen ? sidebarOpen : historyOpen;

  const textPrimary = isDark ? 'text-[#f5f5f7]' : 'text-[#1d1d1f]';
  const textSecondary = isDark ? 'text-[#98989d]' : 'text-[#6e6e73]';
  const textSubtle = isDark ? 'text-white/40' : 'text-[#8e8e93]';
  const borderClass = isDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const dividerClass = isDark ? 'divide-white/[0.07]' : 'divide-black/[0.06]';
  const hoverRowClass = isDark ? 'hover:bg-white/[0.05]' : 'hover:bg-[#f7f7f8]';
  const primaryBtnClass = isDark
    ? 'bg-[#f5f5f7] text-[#1d1d1f] hover:opacity-90'
    : 'bg-[#1d1d1f] text-white hover:bg-[#323234]';
  const iconBtnClass = isDark
    ? 'hover:bg-white/[0.08] text-white/70 hover:text-white'
    : 'hover:bg-black/[0.05] text-[#6e6e73] hover:text-[#1d1d1f]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={currentSessionTitle}
      maxWidthClass={isFullscreen ? 'max-w-none' : 'max-w-[920px]'}
      allowFullscreen
      onFullscreenChange={(fs) => {
        setIsFullscreen(fs);
        if (fs) {
          setSidebarOpen(true);
        } else {
          setHistoryOpen(false);
        }
      }}
      surfaceClassName={
        isDark
          ? 'bg-[#161618] text-[#f5f5f7] ring-1 ring-inset ring-white/[0.09]'
          : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.08]'
      }
      headerClassName={
        isDark
          ? 'border-b border-white/[0.08] bg-[#161618]'
          : 'border-b border-black/[0.06] bg-white'
      }
      bodyClassName={
        isFullscreen
          ? '!p-0 flex flex-col flex-1 min-h-0'
          : '!p-0 flex flex-col !flex-none h-[min(calc(86vh-50px),780px)]'
      }
      headerLeftExtra={
        isFullscreen ? (
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={t.aiAssistantHistory}
            className={`ml-1 flex h-7 w-7 items-center justify-center rounded-lg transition active:scale-95 cursor-pointer ${
              sidebarOpen
                ? isDark
                  ? 'bg-white/[0.1] text-white'
                  : 'bg-black/[0.06] text-[#1d1d1f]'
                : iconBtnClass
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        ) : undefined
      }
      headerCenter={
        <div
          title={messages.length === 0 ? undefined : currentSessionTitle}
          className={`inline-flex min-w-0 items-center gap-1.5 ${
            isFullscreen ? 'max-w-[520px]' : 'max-w-[240px] sm:max-w-[300px]'
          }`}
        >
          {messages.length === 0 && (
            <Sparkles className={`h-3.5 w-3.5 shrink-0 ${textSecondary}`} />
          )}
          <span
            className={`truncate text-[13px] font-medium tracking-tight ${
              messages.length === 0 ? textSecondary : textPrimary
            }`}
          >
            {messages.length === 0 ? t.aiAssistantTitle : currentSessionTitle}
          </span>
        </div>
      }
      headerRight={
        <div className="flex shrink-0 items-center gap-0.5 whitespace-nowrap">
          {!isFullscreen && (
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              title={t.aiAssistantHistory}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
                historyOpen
                  ? isDark
                    ? 'bg-white/[0.12] text-white'
                    : 'bg-black/[0.07] text-[#1d1d1f]'
                  : iconBtnClass
              }`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.aiAssistantHistory}</span>
              {sessions.length > 0 && (
                <span
                  className={`shrink-0 rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                    isDark ? 'bg-white/12 text-white/85' : 'bg-black/[0.06] text-[#1d1d1f]'
                  }`}
                >
                  {sessions.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleNewChat}
            title={t.aiAssistantNewChat}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${iconBtnClass}`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.aiAssistantNewChat}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAiSettings}
            title={t.aiSettingsTab}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${iconBtnClass}`}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      <div className={`relative flex flex-1 min-h-0 overflow-hidden ${isDark ? 'bg-[#161618]' : 'bg-white'}`}>
        <div
          aria-hidden={!showSidebar}
          className={`shrink-0 overflow-hidden transition-[width,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            showSidebar
              ? `w-[248px] opacity-100 border-r ${borderClass}`
              : 'w-0 opacity-0 border-r-0 pointer-events-none'
          }`}
        >
          <aside
            className={`flex h-full w-[248px] flex-col transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              showSidebar ? 'translate-x-0' : '-translate-x-2'
            } ${isDark ? 'bg-[#1c1c1f]' : 'bg-[#f7f7f8]'}`}
          >
            <div className="p-3 pb-2">
              <div className="relative">
                <Search
                  className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${textSubtle}`}
                />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder={`${t.aiAssistantHistory}…`}
                  className={`w-full rounded-lg border py-1.5 pl-8 pr-2.5 text-[12px] outline-none transition ${borderClass} ${
                    isDark
                      ? 'bg-white/[0.04] text-white/90 placeholder:text-white/35 focus:border-white/25'
                      : 'bg-white text-[#1d1d1f] placeholder:text-[#8e8e93] focus:border-[#1d1d1f]/30'
                  }`}
                />
              </div>
            </div>

            <div className={`flex items-center justify-between px-3.5 py-1.5 text-[11.5px] ${textSubtle}`}>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <History className="h-3 w-3" />
                <span>
                  {t.aiAssistantHistory} ({sessions.length}/10)
                </span>
              </span>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  title={t.aiAssistantClearHistory}
                  className={`inline-flex items-center gap-1 rounded-md p-1 transition cursor-pointer ${
                    isDark ? 'text-white/45 hover:text-[#ff6961]' : 'text-[#8e8e93] hover:text-[#ff3b30]'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
              {filteredSessions.length === 0 ? (
                <p className={`px-2 py-8 text-center text-[12px] leading-relaxed ${textSecondary}`}>
                  {t.aiAssistantHistoryEmpty}
                </p>
              ) : (
                filteredSessions.map((sess) => {
                  const active = sess.id === sessionId;
                  return (
                    <div
                      key={sess.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectSession(sess)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectSession(sess);
                        }
                      }}
                      className={`group flex items-start gap-2 rounded-[10px] px-2.5 py-2 text-left transition active:scale-[0.985] cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-white/[0.1] text-white'
                            : 'bg-white text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05]'
                          : isDark
                          ? 'text-white/72 hover:bg-white/[0.05]'
                          : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                      }`}
                    >
                      <MessageSquare
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          active ? (isDark ? 'text-white' : 'text-[#1d1d1f]') : textSubtle
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium">{sess.title}</div>
                        <div className={`mt-0.5 text-[11px] tabular-nums ${textSubtle}`}>
                          {new Date(sess.updatedAt).toLocaleString(lang, {
                            month: 'numeric',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => void handleDeleteSession(e, sess.id)}
                        className="opacity-0 group-hover:opacity-100 rounded-full p-1 text-[#8e8e93] hover:text-[#ff3b30] transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className={`flex items-center justify-between border-t px-3.5 py-2 text-[11.5px] ${borderClass} ${textSubtle}`}>
              <span>{t.aiAssistantShortcutHint}</span>
              <button
                type="button"
                onClick={onOpenAiSettings}
                title={t.aiSettingsTab}
                className={`flex h-6 w-6 items-center justify-center rounded-md transition cursor-pointer ${iconBtnClass}`}
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </div>
          </aside>
        </div>

        <div className="flex flex-1 min-w-0 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="mx-auto flex min-h-full w-full max-w-[740px] flex-col">
              {messages.length === 0 ? (
                <div className="mx-auto flex w-full max-w-[580px] flex-1 flex-col items-center justify-center py-6">
                  <button
                    type="button"
                    onClick={() => welcomeBotRef.current?.poke('bounce')}
                    aria-label={t.aiPetActionPoke}
                    className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-full transition-transform active:scale-95 cursor-pointer"
                  >
                    <div ref={welcomeBotHostRef} className="h-14 w-14" />
                  </button>
                  <h3 className={`text-[19px] font-semibold tracking-[-0.02em] text-center ${textPrimary}`}>
                    {aiReady ? t.aiAssistantTitle : t.aiAssistantConfigRequiredTitle}
                  </h3>
                  <p className={`mt-1.5 max-w-[420px] text-[13px] leading-relaxed text-center ${textSecondary}`}>
                    {aiReady ? t.aiAssistantSubtitle : missingConfigText}
                  </p>

                  {!aiReady && (
                    <button
                      type="button"
                      onClick={onOpenAiSettings}
                      className={`mt-5 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-medium transition active:scale-[0.97] cursor-pointer ${primaryBtnClass}`}
                    >
                      <Settings className="h-3.5 w-3.5" />
                      <span>{t.aiAssistantConfigGoSetup}</span>
                    </button>
                  )}

                  <div
                    className={`mt-7 w-full divide-y border-y ${dividerClass} ${borderClass} ${
                      aiReady ? '' : 'opacity-45'
                    }`}
                  >
                    {quickPromptItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.prompt}
                          type="button"
                          disabled={!aiReady}
                          onClick={() => void handleSend(item.prompt)}
                          className={`group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition ${
                            aiReady
                              ? `active:scale-[0.99] cursor-pointer ${hoverRowClass}`
                              : 'cursor-not-allowed'
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${item.tone}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className={`min-w-0 flex-1 truncate text-[13px] ${textPrimary}`}>
                            {item.prompt}
                          </span>
                          <span
                            className={`hidden shrink-0 items-center gap-1 text-[11.5px] sm:inline-flex ${textSubtle}`}
                          >
                            <span>{item.tag}</span>
                            <ChevronRight
                              className={`h-3.5 w-3.5 transition-transform ${
                                aiReady ? 'group-hover:translate-x-0.5' : ''
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-5 pb-2">
                  {!aiReady && (
                    <div
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${borderClass} ${
                        isDark ? 'bg-white/[0.04]' : 'bg-[#f7f7f8]'
                      }`}
                    >
                      <span className={`text-[12.5px] leading-snug ${textSecondary}`}>
                        {missingConfigText}
                      </span>
                      <button
                        type="button"
                        onClick={onOpenAiSettings}
                        className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${primaryBtnClass}`}
                      >
                        {t.aiAssistantConfigGoSetup}
                      </button>
                    </div>
                  )}
                  {messages.map((msg, idx) => {
                    const isUser = msg.role === 'user';
                    const isLatestAssistant = !isUser && idx === messages.length - 1;
                    const botState: GrokBotState = msg.error
                      ? 'sad'
                      : isLatestAssistant && sending
                      ? 'thinking'
                      : 'idle';
                    const pendingCount =
                      msg.actions?.filter((a) => a.status === 'pending').length ?? 0;

                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isUser ? 'justify-end' : 'items-start gap-2.5'}`}
                      >
                        {!isUser && (
                          <GrokBotAvatar
                            color={petColor}
                            state={botState}
                            animated={isLatestAssistant}
                          />
                        )}

                        <div className={`min-w-0 ${isUser ? 'max-w-[82%]' : 'flex-1'}`}>
                          {(msg.content ||
                            msg.error ||
                            (!isUser && sending && msg === messages[messages.length - 1])) && (
                            <div
                              className={`text-[13.5px] leading-[22px] whitespace-pre-wrap break-words ${
                                isUser
                                  ? `rounded-2xl rounded-br-md px-3.5 py-2.5 ${
                                      isDark
                                        ? 'bg-[#f5f5f7] text-[#1d1d1f]'
                                        : 'bg-[#1d1d1f] text-white'
                                    }`
                                  : textPrimary
                              }`}
                            >
                              {msg.content || (
                                <span className={`inline-flex items-center gap-1.5 ${textSecondary}`}>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>{statusHint || '…'}</span>
                                </span>
                              )}
                              {msg.error && (
                                <p
                                  className={`mt-1.5 text-[12.5px] ${
                                    isDark ? 'text-[#ff6961]' : 'text-[#ff3b30]'
                                  }`}
                                >
                                  {msg.error}
                                </p>
                              )}
                            </div>
                          )}

                          {msg.actions && msg.actions.length > 0 && (
                            <div className="mt-3 space-y-2.5">
                              {pendingCount > 1 && (
                                <div className="flex items-center justify-end">
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmAllInMessage(msg.id)}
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
                                    onUpdate={(nextAct) => updateActionInMessage(msg.id, nextAct)}
                                    onConfirm={(actId) => handleConfirmAction(msg.id, actId)}
                                    onCancel={(actId) => handleCancelAction(msg.id, actId)}
                                    onUndo={(actId) => handleUndoAction(msg.id, actId)}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>
          </div>

          <div className={`shrink-0 px-5 pb-4 pt-2 ${isDark ? 'bg-[#161618]' : 'bg-white'}`}>
            <div
              className={`mx-auto flex max-w-[740px] items-end gap-2.5 rounded-2xl border px-3.5 py-2 transition-colors ${
                aiReady
                  ? isDark
                    ? 'border-white/[0.11] bg-[#1c1c1f] focus-within:border-white/[0.28]'
                    : 'border-black/[0.1] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] focus-within:border-[#1d1d1f]/35'
                  : isDark
                  ? 'border-white/[0.07] bg-white/[0.03] opacity-65'
                  : 'border-black/[0.06] bg-[#f7f7f8] opacity-75'
              }`}
            >
              <Sparkles className={`mb-1.5 h-4 w-4 shrink-0 ${textSubtle}`} />
              <textarea
                ref={inputRef}
                rows={1}
                disabled={!aiReady}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  aiReady ? t.aiAssistantPlaceholder : t.aiAssistantConfigDisabledPlaceholder
                }
                className={`max-h-[120px] flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-snug outline-none disabled:cursor-not-allowed ${
                  isDark
                    ? 'text-white placeholder:text-white/38'
                    : 'text-[#1d1d1f] placeholder:text-[#8e8e93]'
                }`}
              />

              {sending ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label={t.aiAssistantStop}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ff3b30] text-white transition hover:opacity-90 active:scale-95 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!aiReady || !input.trim()}
                  onClick={() => void handleSend()}
                  aria-label={t.aiAssistantSend}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer ${primaryBtnClass}`}
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.4]" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
