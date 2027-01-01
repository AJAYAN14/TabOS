import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../../store/useAppStore';
import { useToastStore } from '../../../store/useToastStore';
import type { useT } from '../../../i18n';
import type { SupportedLang } from '../../../i18n/types';
import type { AiSettings } from '../../../types';
import {
  generateAiSessionTitle,
  type AiErrorCode,
} from '../../../platform/ai';
import {
  buildAttachmentPlaceholderLine,
  buildTextAttachmentPromptBlock,
  type AiPendingAttachment,
} from '../../../platform/aiAttachments';
import {
  collectBookmarkSummaries,
  collectCalendarWidgets,
  collectClockWidgets,
  collectCalculatorWidgets,
  collectTodoWidgets,
  collectCountdownWidgets,
  collectLibrarySummaries,
  collectNotepadWidgets,
  collectRssWidgets,
  collectWeatherWidgets,
  executeProposedAction,
  isSafeAutoApproveCalendarAction,
  isSafeAutoApproveTodoAction,
  readScreenTimeSummary,
  revertProposedAction,
  runAiAssistantTurn,
  type AiActionUndoData,
  type AiProposedAction,
} from '../../../engine/aiTools';
import { getAllMailAccountStatuses } from '../../../platform/mail/service';
import { getStandaloneCalculatorData } from '../../../engine/calculatorCommands';
import {
  clearAiSessions,
  createAiMessageId,
  createAiSessionId,
  deleteAiSession,
  deriveSessionTitle,
  loadAiDraft,
  loadAiSessions,
  renameAiSession,
  saveAiDraft,
  upsertAiSession,
  type AiChatSession,
  type AiMessageAttachmentMeta,
  type AiUiMessage,
} from '../../../platform/aiSessions';
import { loadImageFromDB, saveImageToDB } from '../../../platform/storage';
import { normalizeAiPetCallName } from '../../../store/slices/persistence';
import { prefersReducedMotion } from '../../../utils/spring';
import { formatMessageContentForHistory } from './aiAssistantUtils';

export interface PendingLaunchFlight {
  msgId: string;
  startRect: DOMRect;
}

interface UseAiSessionControllerParams {
  open: boolean;
  minimized?: boolean;
  initialPrompt?: string;
  initialDraftOnly: boolean;
  onConsumeInitialPrompt?: () => void;
  initialSessionId?: string;
  onConsumeInitialSessionId?: () => void;
  aiSettings: AiSettings | undefined;
  aiReady: boolean;
  lang: SupportedLang;
  t: ReturnType<typeof useT>;
  messages: AiUiMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiUiMessage[]>>;
  messagesRef: React.MutableRefObject<AiUiMessage[]>;
  setIsFreshWelcome: React.Dispatch<React.SetStateAction<boolean>>;
  clearWelcomeTimers: () => void;
  hoveredPromptRef: React.MutableRefObject<boolean>;
  welcomePokeIndexRef: React.MutableRefObject<number>;
  setHaloBurstKey: React.Dispatch<React.SetStateAction<number>>;
  pendingAttachments: AiPendingAttachment[];
  setPendingAttachments: React.Dispatch<React.SetStateAction<AiPendingAttachment[]>>;
  sessionAttachmentsByMsgId: Record<string, AiPendingAttachment[]>;
  setSessionAttachmentsByMsgId: React.Dispatch<
    React.SetStateAction<Record<string, AiPendingAttachment[]>>
  >;
}

export function useAiSessionController({
  open,
  minimized = false,
  initialPrompt,
  initialDraftOnly,
  onConsumeInitialPrompt,
  initialSessionId,
  onConsumeInitialSessionId,
  aiSettings,
  aiReady,
  lang,
  t,
  messages,
  setMessages,
  messagesRef,
  setIsFreshWelcome,
  clearWelcomeTimers,
  hoveredPromptRef,
  welcomePokeIndexRef,
  setHaloBurstKey,
  pendingAttachments,
  setPendingAttachments,
  sessionAttachmentsByMsgId,
  setSessionAttachmentsByMsgId,
}: UseAiSessionControllerParams) {
  const [sessionId, setSessionId] = useState<string>(() => createAiSessionId());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [statusHint, setStatusHint] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [sessions, setSessions] = useState<AiChatSession[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [openSessionReady, setOpenSessionReady] = useState(false);
  const [promptSeed, setPromptSeed] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const hasOpenedOnceRef = useRef(false);
  const wasMinimizedRef = useRef(false);
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const composerBoxRef = useRef<HTMLDivElement | null>(null);
  const pendingLaunchRef = useRef<PendingLaunchFlight | null>(null);
  const skipSmoothScrollOnceRef = useRef(false);
  const createdAtRef = useRef<number>(Date.now());
  const summarizedSessionIdsRef = useRef<Set<string>>(new Set());
  const sessionTitlesRef = useRef<Record<string, string>>({});

  const draftLoadedRef = useRef(false);
  const draftDirtyRef = useRef(false);
  const inputValueRef = useRef('');
  inputValueRef.current = input;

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

  // 每次打开弹窗默认呈现干净新对话；若为最小化恢复则保留当前会话与后台请求状态
  useEffect(() => {
    if (!open) {
      if (draftLoadedRef.current && draftDirtyRef.current) {
        void saveAiDraft(inputValueRef.current);
      }
      if (minimizedRef.current) {
        wasMinimizedRef.current = true;
        clearWelcomeTimers();
        hoveredPromptRef.current = false;
        setOpenSessionReady(false);
        return;
      }
      wasMinimizedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      pendingLaunchRef.current = null;
      skipSmoothScrollOnceRef.current = false;
      clearWelcomeTimers();
      hoveredPromptRef.current = false;
      setSending(false);
      setStatusHint('');
      setHistoryOpen(false);
      setOpenSessionReady(false);
      setIsFreshWelcome(true);
      setHaloBurstKey(0);
      welcomePokeIndexRef.current = 1;
      return;
    }

    const isRestoring = wasMinimizedRef.current;
    wasMinimizedRef.current = false;

    if (!isRestoring) {
      setSessionId(createAiSessionId());
      createdAtRef.current = Date.now();
      setMessages([]);
      setHistoryQuery('');
      setSidebarOpen(true);
      setStatusHint('');
      if (hasOpenedOnceRef.current) {
        setPromptSeed((s) => s + 1);
      } else {
        hasOpenedOnceRef.current = true;
      }
    }
    setOpenSessionReady(true);
    void loadAiSessions().then(setSessions);

    let cancelled = false;
    if (!draftLoadedRef.current) {
      void loadAiDraft().then((savedDraft) => {
        draftLoadedRef.current = true;
        if (!cancelled && !draftDirtyRef.current && savedDraft && !inputValueRef.current) {
          setInput(savedDraft);
        }
      });
    }

    const timer = window.setTimeout(() => {
      if (isRestoring) {
        scrollEndRef.current?.scrollIntoView({ block: 'end' });
      }
      const el = inputRef.current;
      if (el && !el.disabled) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!draftLoadedRef.current && !draftDirtyRef.current) return;
    const timer = window.setTimeout(() => {
      void saveAiDraft(input);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 280;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [input, open]);

  useEffect(() => {
    if (skipSmoothScrollOnceRef.current) {
      skipSmoothScrollOnceRef.current = false;
      const scroller = scrollContainerRef.current;
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
      }
      return;
    }
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, statusHint]);

  const persistSession = useCallback(
    async (sid: string, nextMessages: AiUiMessage[], explicitTitle?: string) => {
      if (nextMessages.length === 0) return;
      const title =
        explicitTitle?.trim() ||
        sessionTitlesRef.current[sid] ||
        deriveSessionTitle(nextMessages, t.aiAssistantNewChat);
      const updated = await upsertAiSession({
        id: sid,
        title,
        createdAt: createdAtRef.current,
        updatedAt: Date.now(),
        messages: nextMessages,
      });
      setSessions(updated);
    },
    [t.aiAssistantNewChat]
  );

  const runAssistantForBase = useCallback(
    async (
      baseMessages: AiUiMessage[],
      turnAttachments?: AiPendingAttachment[]
    ) => {
      const assistantMsgId = createAiMessageId();
      const placeholderAssistant: AiUiMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
      };

      setIsFreshWelcome(false);
      setMessages([...baseMessages, placeholderAssistant]);
      setSending(true);
      setStatusHint('');

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const currentImages = (turnAttachments ?? [])
        .filter((a) => a.kind === 'image' && a.dataBase64)
        .map((a) => ({ mimeType: a.mimeType, dataBase64: a.dataBase64! }));
      const currentTextAttachmentsBlock = buildTextAttachmentPromptBlock(
        turnAttachments ?? []
      );

      const storeState = useAppStore.getState();
      const weatherWidgets = collectWeatherWidgets(storeState.screens);
      const countdownWidgets = collectCountdownWidgets(storeState.screens);
      const calendarWidgets = collectCalendarWidgets(storeState.screens);
      const clockWidgets = collectClockWidgets(storeState.screens);
      const calculatorWidgets = collectCalculatorWidgets(storeState.screens);
      const standaloneCalculatorData = getStandaloneCalculatorData();
      const todoWidgets = collectTodoWidgets(storeState.screens);
      const rssWidgets = collectRssWidgets(storeState.screens);
      const notepadWidgets = collectNotepadWidgets(storeState.screens);
      const bookmarks = collectBookmarkSummaries(storeState.screens, storeState.dock);
      const libraryEntries = collectLibrarySummaries(
        storeState.libraryItems,
        storeState.libraryGroups,
        lang
      );
      const screenTime = readScreenTimeSummary();
      const mailStatuses = await getAllMailAccountStatuses();
      const res = await runAiAssistantTurn({
        ai: aiSettings,
        history: baseMessages.map((m) => ({
          role: m.role,
          content: formatMessageContentForHistory(m),
        })),
        currentImages: currentImages.length > 0 ? currentImages : undefined,
        currentTextAttachmentsBlock: currentTextAttachmentsBlock || undefined,
        snapshot: {
          calendars: storeState.calendars,
          calendarEvents: storeState.calendarEvents,
          calendarPrefs: storeState.calendarPrefs,
          todoLists: storeState.todoLists,
          todos: storeState.todos,
          todosHistory: storeState.todosHistory,
          notes: storeState.notes,
          noteFolders: storeState.noteFolders,
          notepadWidgets,
          habits: storeState.habits,
          weatherWidgets,
          weatherCities: storeState.weatherCities,
          worldClockCities: storeState.worldClockCities,
          clockWidgets,
          calculatorWidgets,
          standaloneCalculatorData,
          timeFormat: storeState.settings.timeFormat,
          countdownWidgets,
          countdownItems: storeState.countdownItems,
          calendarWidgets,
          todoWidgets,
          rssWidgets,
          bookmarks,
          libraryEntries,
          searchHistory: storeState.searchHistory,
          screenTime,
          mailSettings: storeState.settings.mail,
          mailStatus: {
            gmailConnected: mailStatuses.gmail.connected && !mailStatuses.gmail.expired,
            outlookConnected: mailStatuses.outlook.connected && !mailStatuses.outlook.expired,
          },
          lang,
          petName: normalizeAiPetCallName(storeState.settings.aiPetName),
          userCallName: normalizeAiPetCallName(storeState.settings.aiPetUserCallName),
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
        onWeatherUpdated: (event) => {
          const latestStore = useAppStore.getState();
          if (event.kind === 'widget') {
            latestStore.syncWeatherWidgets({ cached: event.snapshot }, event.widget);
          } else {
            latestStore.updateWeatherCityCache(
              event.locationId,
              event.snapshot,
              event.snapshot.coord
            );
            const matchedWidgets = collectWeatherWidgets(latestStore.screens).filter(
              (w) => w.locationMode === 'custom' && w.customLocationId === event.locationId
            );
            for (const widget of matchedWidgets) {
              latestStore.syncWeatherWidgets({ cached: event.snapshot }, widget);
            }
          }
        },
        onRssUpdated: (event) => {
          const latestStore = useAppStore.getState();
          const { ref, items, updatedAt } = event;
          if (typeof ref.stackIndex === 'number') {
            const screen = latestStore.screens.find((sc) => sc.id === ref.screenId);
            if (!screen) return;
            const nextLayout = screen.layout.map((it) => {
              if (it.id !== ref.itemId || it.data.type !== 'stack') return it;
              const nextItems = it.data.items.map((child, idx) =>
                idx === ref.stackIndex && child.type === 'rss'
                  ? { ...child, cachedItems: items, updatedAt }
                  : child
              );
              return { ...it, data: { ...it.data, items: nextItems } };
            });
            latestStore.commitGridLayout(screen.id, nextLayout);
          } else {
            latestStore.updateScreenItem(ref.screenId, ref.itemId, {
              cachedItems: items,
              updatedAt,
            });
          }
        },
        onHolidaysUpdated: (event) => {
          const latestStore = useAppStore.getState();
          const prevCache = latestStore.calendarPrefs.cachedCnHolidays ?? {};
          latestStore.updateCalendarPrefs({
            cachedCnHolidays: {
              ...prevCache,
              [String(event.year)]: event.cache,
            },
          });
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

      let finalActions = res.actions;
      const allowCalendarAuto = Boolean(useAppStore.getState().settings.calendarAiAutoApproveSafe);
      const allowTodoAuto = Boolean(useAppStore.getState().settings.todoAiAutoApproveSafe);
      if (res.ok && res.actions.length > 0 && (allowCalendarAuto || allowTodoAuto)) {
        const autoUndoEntries: Array<{ actionId: string; undoData: AiActionUndoData }> = [];
        let autoExecutedCount = 0;
        finalActions = res.actions.map((act): AiProposedAction => {
          const canAuto =
            (allowCalendarAuto && isSafeAutoApproveCalendarAction(act)) ||
            (allowTodoAuto && isSafeAutoApproveTodoAction(act));
          if (act.status !== 'pending' || !canAuto) {
            return act;
          }
          const execRes = executeProposedAction(
            act,
            useAppStore.getState(),
            useAppStore.getState
          );
          if (execRes.ok) {
            autoExecutedCount += 1;
            if (execRes.undoData) {
              autoUndoEntries.push({ actionId: act.id, undoData: execRes.undoData });
            }
            return {
              ...act,
              status: 'confirmed',
              undoData: execRes.undoData,
              errorMessage: undefined,
            };
          }
          return { ...act, status: 'failed', errorMessage: execRes.error };
        });

        if (autoExecutedCount > 0) {
          useToastStore.getState().showToast({
            message: (allowTodoAuto && !allowCalendarAuto
              ? t.aiAssistantTodoAutoApplied
              : t.aiAssistantCalendarAutoApplied
            ).replace('{count}', String(autoExecutedCount)),
            variant: 'success',
            undoLabel: autoUndoEntries.length > 0 ? t.aiAssistantUndo : undefined,
            onUndo:
              autoUndoEntries.length > 0
                ? () => {
                    const revertedIds = new Set<string>();
                    for (let i = autoUndoEntries.length - 1; i >= 0; i -= 1) {
                      const entry = autoUndoEntries[i];
                      const rev = revertProposedAction(
                        entry.undoData,
                        useAppStore.getState(),
                        useAppStore.getState
                      );
                      if (rev.ok) revertedIds.add(entry.actionId);
                    }
                    if (revertedIds.size > 0) {
                      setMessages((prev) => {
                        const next = prev.map((m) =>
                          m.id !== assistantMsgId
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
                      useToastStore
                        .getState()
                        .showToast({ message: t.aiAssistantToastReverted, variant: 'default' });
                    }
                  }
                : undefined,
          });
        }
      }

      const finalAssistant: AiUiMessage = res.ok
        ? {
            id: assistantMsgId,
            role: 'assistant',
            content: res.text,
            actions: finalActions.length > 0 ? finalActions : undefined,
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
      await persistSession(sessionId, nextList);

      // Only summarize once after the first successful turn to avoid extra token cost.
      if (
        res.ok &&
        baseMessages.length === 1 &&
        (res.text.trim() || res.actions.length > 0) &&
        !summarizedSessionIdsRef.current.has(sessionId)
      ) {
        const targetSid = sessionId;
        const firstUserMsg = baseMessages[0]?.content ?? '';
        const actionSummaries = res.actions
          .map((act) => {
            const p = act.payload as unknown as {
              title?: string;
              habitTitle?: string;
              content?: string;
            };
            return (p.title || p.habitTitle || p.content || '').trim().slice(0, 30);
          })
          .filter(Boolean);
        const replyForTitle =
          actionSummaries.length > 0
            ? `已提取事项：${actionSummaries.join('、')}`
            : res.text;
        summarizedSessionIdsRef.current.add(targetSid);
        void generateAiSessionTitle({
          ai: aiSettings,
          userMessage: firstUserMsg,
          assistantReply: replyForTitle,
          lang,
        }).then(async (generated) => {
          if (!generated) return;
          sessionTitlesRef.current[targetSid] = generated;
          const renamed = await renameAiSession(targetSid, generated);
          setSessions(renamed);
        });
      }
    },
    [aiSettings, lang, mapError, persistSession, sessionId, setIsFreshWelcome, setMessages, t.aiAssistantCalendarAutoApplied, t.aiAssistantToastReverted, t.aiAssistantUndo]
  );

  const handleSend = useCallback(
    async (rawText?: string) => {
      const activeAttachments = rawText !== undefined ? [] : pendingAttachments;
      const textContent = (rawText ?? input).trim();
      const placeholderLine = buildAttachmentPlaceholderLine(activeAttachments);
      const content = [placeholderLine, textContent].filter(Boolean).join('\n');
      if (!content || sending || !aiReady) return;

      const userMsgId = createAiMessageId();
      const attachmentMetas: AiMessageAttachmentMeta[] = [];
      if (rawText === undefined && activeAttachments.length > 0) {
        await Promise.all(
          activeAttachments.map(async (att, idx) => {
            if (att.kind === 'image' && att.previewUrl) {
              const mediaKey = `aiatt_${userMsgId}_${idx}`;
              try {
                await saveImageToDB(mediaKey, att.previewUrl);
                attachmentMetas.push({
                  id: att.id,
                  kind: 'image',
                  name: att.name,
                  mimeType: att.mimeType,
                  mediaKey,
                });
                return;
              } catch {
                // Fall back to metadata without persisted mediaKey if IndexedDB write fails.
              }
            }
            attachmentMetas.push({
              id: att.id,
              kind: att.kind,
              name: att.name,
              mimeType: att.mimeType,
            });
          })
        );
      }

      const composerEl = composerBoxRef.current;
      if (rawText === undefined && composerEl && !prefersReducedMotion()) {
        pendingLaunchRef.current = {
          msgId: userMsgId,
          startRect: composerEl.getBoundingClientRect(),
        };
        skipSmoothScrollOnceRef.current = true;
        composerEl.classList.remove('ai-composer-send-dip');
        void composerEl.offsetWidth;
        composerEl.classList.add('ai-composer-send-dip');
      } else {
        pendingLaunchRef.current = null;
      }

      const userMsg: AiUiMessage = {
        id: userMsgId,
        role: 'user',
        content,
        ...(attachmentMetas.length > 0 ? { attachments: attachmentMetas } : {}),
        createdAt: Date.now(),
      };
      draftDirtyRef.current = true;
      setInput('');
      if (rawText === undefined && activeAttachments.length > 0) {
        setSessionAttachmentsByMsgId((prev) => ({
          ...prev,
          [userMsg.id]: activeAttachments,
        }));
        setPendingAttachments([]);
      }
      void saveAiDraft('');
      await runAssistantForBase([...messages, userMsg], activeAttachments);
    },
    [
      aiReady,
      input,
      messages,
      pendingAttachments,
      runAssistantForBase,
      sending,
      setPendingAttachments,
      setSessionAttachmentsByMsgId,
    ]
  );

  const handleRegenerate = useCallback(
    async (assistantMsgId: string) => {
      if (sending || !aiReady) return;
      const targetIdx = messagesRef.current.findIndex((m) => m.id === assistantMsgId);
      if (targetIdx <= 0) return;
      const targetMsg = messagesRef.current[targetIdx];
      if (!targetMsg || targetMsg.role !== 'assistant') return;
      const baseSlice = messagesRef.current.slice(0, targetIdx);
      const lastUser = baseSlice[baseSlice.length - 1];
      const turnAttachments =
        lastUser?.role === 'user' ? sessionAttachmentsByMsgId[lastUser.id] : undefined;
      await runAssistantForBase(baseSlice, turnAttachments);
    },
    [aiReady, messagesRef, runAssistantForBase, sending, sessionAttachmentsByMsgId]
  );

  useEffect(() => {
    if (!open || !openSessionReady || !initialPrompt?.trim()) return;
    const rawText = initialPrompt;
    const trimmed = initialPrompt.trim();
    const draftOnly = Boolean(initialDraftOnly);
    onConsumeInitialPrompt?.();
    if (draftOnly || !aiReady) {
      draftDirtyRef.current = true;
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
    pendingLaunchRef.current = null;
    setSending(false);
    setStatusHint('');
    setIsFreshWelcome(false);
    setHaloBurstKey(0);
    setSessionId(createAiSessionId());
    createdAtRef.current = Date.now();
    setMessages([]);
    inputRef.current?.focus();
  };

  const handleSelectSession = useCallback((sess: AiChatSession) => {
    abortRef.current?.abort();
    abortRef.current = null;
    pendingLaunchRef.current = null;
    setSending(false);
    setStatusHint('');
    setIsFreshWelcome(false);
    setHaloBurstKey(0);
    setSessionId(sess.id);
    createdAtRef.current = sess.createdAt;
    setMessages(sess.messages);
    setHistoryOpen(false);

    const msgsWithAttachments = sess.messages.filter(
      (m) => m.role === 'user' && Array.isArray(m.attachments) && m.attachments.length > 0
    );
    if (msgsWithAttachments.length > 0) {
      void (async () => {
        const hydratedMap: Record<string, AiPendingAttachment[]> = {};
        for (const msg of msgsWithAttachments) {
          const items: AiPendingAttachment[] = [];
          for (const meta of msg.attachments ?? []) {
            if (meta.kind === 'image' && meta.mediaKey) {
              const dataUrl = await loadImageFromDB(meta.mediaKey);
              if (!dataUrl) continue;
              const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
              items.push({
                id: meta.id,
                kind: 'image',
                name: meta.name,
                size: 0,
                mimeType: match?.[1] || meta.mimeType || 'image/png',
                previewUrl: dataUrl,
                dataBase64: match?.[2],
              });
            } else if (meta.kind === 'text') {
              items.push({
                id: meta.id,
                kind: 'text',
                name: meta.name,
                size: 0,
                mimeType: meta.mimeType || 'text/plain',
              });
            }
          }
          if (items.length > 0) {
            hydratedMap[msg.id] = items;
          }
        }
        if (Object.keys(hydratedMap).length > 0) {
          setSessionAttachmentsByMsgId((prev) => ({ ...prev, ...hydratedMap }));
        }
      })();
    }
  }, [setHaloBurstKey, setIsFreshWelcome, setMessages, setSessionAttachmentsByMsgId]);

  useEffect(() => {
    if (!open || !openSessionReady || !initialSessionId) return;
    let cancelled = false;
    const targetId = initialSessionId;
    onConsumeInitialSessionId?.();
    const existing = sessions.find((s) => s.id === targetId);
    if (existing) {
      handleSelectSession(existing);
      return;
    }
    void loadAiSessions().then((loaded) => {
      if (cancelled) return;
      setSessions(loaded);
      const found = loaded.find((s) => s.id === targetId);
      if (found) {
        handleSelectSession(found);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialSessionId, onConsumeInitialSessionId, open, openSessionReady, sessions, handleSelectSession]);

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

  const filteredSessions = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q));
  }, [historyQuery, sessions]);

  const currentSessionTitle = useMemo(() => {
    if (messages.length === 0) return t.aiAssistantTitle;
    const saved = sessions.find((s) => s.id === sessionId)?.title?.trim();
    if (saved) return saved;
    const cached = sessionTitlesRef.current[sessionId]?.trim();
    if (cached) return cached;
    return deriveSessionTitle(messages, t.aiAssistantNewChat);
  }, [messages, sessionId, sessions, t.aiAssistantNewChat, t.aiAssistantTitle]);

  const clearPendingLaunch = useCallback((msgId: string) => {
    if (pendingLaunchRef.current?.msgId === msgId) {
      pendingLaunchRef.current = null;
    }
  }, []);

  return {
    sessionId,
    input,
    setInput,
    sending,
    statusHint,
    historyOpen,
    setHistoryOpen,
    historyQuery,
    setHistoryQuery,
    sessions,
    filteredSessions,
    currentSessionTitle,
    isFullscreen,
    setIsFullscreen,
    sidebarOpen,
    setSidebarOpen,
    promptSeed,
    scrollEndRef,
    scrollContainerRef,
    inputRef,
    composerBoxRef,
    pendingLaunchRef,
    clearPendingLaunch,
    draftDirtyRef,
    inputValueRef,
    persistSession,
    handleSend,
    handleRegenerate,
    handleStop,
    handleNewChat,
    handleSelectSession,
    handleDeleteSession,
    handleClearHistory,
  };
}
