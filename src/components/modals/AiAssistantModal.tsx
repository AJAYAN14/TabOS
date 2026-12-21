import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  CheckCheck,
  History,
  Loader2,
  MessageSquarePlus,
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
import { hasUsableAiConfig, type AiErrorCode } from '../../platform/ai';
import {
  executeProposedAction,
  runAiAssistantTurn,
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
  const [sessions, setSessions] = useState<AiChatSession[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openSessionReady, setOpenSessionReady] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const createdAtRef = useRef<number>(Date.now());

  const aiReady = hasUsableAiConfig(aiSettings);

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
    setStatusHint('');
    setOpenSessionReady(true);
    void loadAiSessions().then(setSessions);

    const timer = window.setTimeout(() => {
      const el = inputRef.current;
      if (el) {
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
        onOpenAiSettings();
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
      window.setTimeout(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      }, 130);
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

  const handleConfirmAction = (msgId: string, actionId: string) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;

    const result = executeProposedAction(targetAction, useAppStore.getState());
    const nextStatus: AiProposedAction = result.ok
      ? { ...targetAction, status: 'confirmed', errorMessage: undefined }
      : { ...targetAction, status: 'failed', errorMessage: result.error };

    updateActionInMessage(msgId, nextStatus);
    if (result.ok) {
      showToast({ message: t.aiAssistantToastAdded, variant: 'success' });
    }
  };

  const handleCancelAction = (msgId: string, actionId: string) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    const targetAction = targetMsg?.actions?.find((a) => a.id === actionId);
    if (!targetAction || targetAction.status !== 'pending') return;
    updateActionInMessage(msgId, { ...targetAction, status: 'cancelled' });
  };

  const handleConfirmAllInMessage = (msgId: string) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    if (!targetMsg?.actions?.length) return;
    const store = useAppStore.getState();
    let successCount = 0;

    const updatedActions = targetMsg.actions.map((act): AiProposedAction => {
      if (act.status !== 'pending') return act;
      const res = executeProposedAction(act, store);
      if (res.ok) {
        successCount += 1;
        return { ...act, status: 'confirmed', errorMessage: undefined };
      }
      return { ...act, status: 'failed', errorMessage: res.error };
    });

    setMessages((prev) => {
      const next = prev.map((m) => (m.id === msgId ? { ...m, actions: updatedActions } : m));
      void persistSession(sessionId, next);
      return next;
    });

    if (successCount > 0) {
      showToast({ message: `${t.aiAssistantToastAdded} (${successCount})`, variant: 'success' });
    }
  };

  const quickPrompts = useMemo(
    () => [t.aiAssistantPrompt1, t.aiAssistantPrompt2, t.aiAssistantPrompt3, t.aiAssistantPrompt4],
    [t]
  );

  const textPrimary = isDark ? 'text-[#f5f5f7]' : 'text-[#1d1d1f]';
  const textSecondary = isDark ? 'text-[#98989d]' : 'text-[#6e6e73]';
  const borderClass = isDark ? 'border-white/[0.09]' : 'border-black/[0.07]';
  const iconBtnClass = isDark
    ? 'hover:bg-white/[0.1] text-white/75 hover:text-white'
    : 'hover:bg-black/[0.06] text-[#6e6e73] hover:text-[#1d1d1f]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.aiAssistantTitle}
      maxWidthClass={isFullscreen ? 'max-w-[94vw]' : 'max-w-[780px]'}
      allowFullscreen
      onFullscreenChange={setIsFullscreen}
      bodyClassName="!p-0 flex flex-col h-[min(76vh,680px)]"
      headerRight={
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            title={t.aiAssistantHistory}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition cursor-pointer ${
              historyOpen
                ? isDark
                  ? 'bg-white/[0.14] text-white'
                  : 'bg-black/[0.08] text-[#1d1d1f]'
                : iconBtnClass
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>{t.aiAssistantHistory}</span>
            {sessions.length > 0 && (
              <span className="rounded-full bg-[#007aff]/15 px-1.5 text-[11px] font-semibold text-[#007aff]">
                {sessions.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            title={t.aiAssistantNewChat}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition cursor-pointer ${iconBtnClass}`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.aiAssistantNewChat}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAiSettings}
            title={t.aiSettingsTab}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${iconBtnClass}`}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* 左侧暂存历史抽屉 */}
        {historyOpen && (
          <aside
            className={`flex w-[240px] shrink-0 flex-col border-r ${borderClass} ${
              isDark ? 'bg-[#1c1c1e]/90' : 'bg-[#f5f5f7]/90'
            }`}
          >
            <div className={`flex items-center justify-between border-b px-3 py-2.5 ${borderClass}`}>
              <span className={`text-[12px] font-semibold ${textSecondary}`}>
                {t.aiAssistantHistory} ({sessions.length}/10)
              </span>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className={`text-[11.5px] font-medium transition cursor-pointer ${
                    isDark ? 'text-white/50 hover:text-[#ff6961]' : 'text-[#8e8e93] hover:text-[#ff3b30]'
                  }`}
                >
                  {t.aiAssistantClearHistory}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sessions.length === 0 ? (
                <p className={`px-2 py-6 text-center text-[12px] leading-relaxed ${textSecondary}`}>
                  {t.aiAssistantHistoryEmpty}
                </p>
              ) : (
                sessions.map((sess) => {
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
                      className={`group flex items-center justify-between gap-1.5 rounded-[10px] px-2.5 py-2 text-left transition cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-white/[0.12] text-white'
                            : 'bg-white text-[#1d1d1f] shadow-xs'
                          : isDark
                          ? 'text-white/75 hover:bg-white/[0.06]'
                          : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium">{sess.title}</div>
                        <div className={`text-[11px] ${textSecondary}`}>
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
          </aside>
        )}

        {/* 主对话区 */}
        <div className="flex flex-1 min-w-0 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {!aiReady && (
              <div
                className={`flex items-center justify-between gap-3 rounded-[14px] border px-4 py-3 ${
                  isDark
                    ? 'border-[#ff9f0a]/30 bg-[#ff9f0a]/10 text-[#ffd60a]'
                    : 'border-[#ff9500]/25 bg-[#ff9500]/8 text-[#9a5700]'
                }`}
              >
                <span className="text-[13px] font-medium">{t.translateMissingKeyTip}</span>
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="shrink-0 rounded-full bg-[#007aff] px-3.5 py-1 text-[12px] font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  {t.translateGoSettings}
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                <div
                  className={`mb-3 flex h-12 w-12 items-center justify-center rounded-[14px] ${
                    isDark ? 'bg-[#0a84ff]/18 text-[#409cff]' : 'bg-[#007aff]/10 text-[#007aff]'
                  }`}
                >
                  <Sparkles className="h-6 w-6" />
                </div>
                <h3 className={`text-[17px] font-semibold tracking-[-0.015em] ${textPrimary}`}>
                  {t.aiAssistantTitle}
                </h3>
                <p className={`mt-1 text-[13px] ${textSecondary}`}>{t.aiAssistantSubtitle}</p>

                <div className="mt-5 grid w-full max-w-[540px] grid-cols-1 gap-2 sm:grid-cols-2">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className={`rounded-[12px] border px-3.5 py-2.5 text-left text-[12.5px] leading-snug transition cursor-pointer ${
                        isDark
                          ? 'border-white/[0.09] bg-white/[0.04] text-white/85 hover:bg-white/[0.09]'
                          : 'border-black/[0.07] bg-black/[0.025] text-[#1d1d1f] hover:bg-black/[0.055]'
                      }`}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const pendingCount =
                  msg.actions?.filter((a) => a.status === 'pending').length ?? 0;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    {(msg.content || msg.error || (!isUser && sending && msg === messages[messages.length - 1])) && (
                      <div
                        className={`max-w-[85%] rounded-[16px] px-3.5 py-2.5 text-[13.5px] leading-[1.55] whitespace-pre-wrap break-words ${
                          isUser
                            ? 'bg-[#007aff] text-white'
                            : isDark
                            ? 'bg-white/[0.08] text-white/92'
                            : 'bg-[#f2f2f7] text-[#1d1d1f]'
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
                      <div className="mt-2.5 w-full max-w-[92%] space-y-2">
                        {pendingCount > 1 && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleConfirmAllInMessage(msg.id)}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#007aff] px-3.5 py-1 text-[12px] font-semibold text-white shadow-xs transition hover:opacity-90 cursor-pointer"
                            >
                              <CheckCheck className="h-3.5 w-3.5" />
                              <span>
                                {t.aiAssistantConfirmAll} ({pendingCount})
                              </span>
                            </button>
                          </div>
                        )}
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
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* 底部输入栏 */}
          <div className={`border-t px-4 py-3 ${borderClass}`}>
            <div
              className={`flex items-end gap-2 rounded-[16px] border px-3 py-2 transition ${
                isDark
                  ? 'border-white/[0.12] bg-white/[0.06] focus-within:border-[#0a84ff]'
                  : 'border-black/[0.1] bg-[#f5f5f7] focus-within:border-[#007aff] focus-within:bg-white'
              }`}
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={aiReady ? t.aiAssistantPlaceholder : t.translateMissingKeyTip}
                className={`max-h-[120px] flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-snug outline-none ${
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
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ff3b30] text-white transition hover:opacity-90 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim()}
                  onClick={() => void handleSend()}
                  aria-label={t.aiAssistantSend}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#007aff] text-white transition hover:opacity-90 active:scale-95 disabled:opacity-35 cursor-pointer"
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
