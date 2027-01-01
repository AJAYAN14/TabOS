import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanelLeft,
  Settings,
} from 'lucide-react';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls } from '../ui/Modal';
import { Tooltip } from '../ui/Tooltip';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { useAppStore } from '../../store/useAppStore';
import { useAccountDisplay } from '../../hooks/useAccountDisplay';
import { useToastStore } from '../../store/useToastStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useT } from '../../i18n';
import {
  getMissingAiConfigItems,
  hasUsableAiConfig,
  type MissingAiConfigItem,
} from '../../platform/ai';
import { inferAiPlatformFromBaseUrl } from '../../platform/aiPlatformConfig';
import type { AiPlatformId } from '../../types';
import type { AiPendingAttachment } from '../../platform/aiAttachments';
import type { AiUiMessage } from '../../platform/aiSessions';
import { buildDynamicQuickPrompts } from '../../engine/aiQuickPrompts';
import {
  normalizeAiPetCallName,
  normalizeAiPetColor,
  normalizeAiSettings,
} from '../../store/slices/persistence';
import { hexToRgbTuple } from '../desktop/aiPet/petTypesAndUtils';
import { AiAssistantMenus } from './ai-assistant/AiAssistantMenus';
import { AiAssistantSidebar } from './ai-assistant/AiAssistantSidebar';
import { AiComposer } from './ai-assistant/AiComposer';
import { AiMessageItem } from './ai-assistant/AiMessageItem';
import { AiWelcomeView } from './ai-assistant/AiWelcomeView';
import { useAiActionHandlers } from './ai-assistant/useAiActionHandlers';
import { useAiAttachments } from './ai-assistant/useAiAttachments';
import { useAiMenusAndClipboard } from './ai-assistant/useAiMenusAndClipboard';
import { useAiSessionController } from './ai-assistant/useAiSessionController';
import { useWelcomeBot } from './ai-assistant/useWelcomeBot';

const getAiModalRadius = () => getViewportVminPx(3);

interface AiAssistantModalProps {
  open: boolean;
  minimized?: boolean;
  initialPrompt?: string;
  initialDraftOnly?: boolean;
  onConsumeInitialPrompt?: () => void;
  initialSessionId?: string;
  onConsumeInitialSessionId?: () => void;
  onOpenAiSettings: () => void;
  onOpenNote?: (noteId: string) => void;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  onClose: () => void;
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  open,
  minimized = false,
  initialPrompt,
  initialDraftOnly = false,
  onConsumeInitialPrompt,
  initialSessionId,
  onConsumeInitialSessionId,
  onOpenAiSettings,
  onOpenNote,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  onClose,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const aiSettings = useAppStore((s) => s.settings.ai);
  const updateAiSettings = useAppStore((s) => s.updateAiSettings);
  const normalizedAi = useMemo(() => normalizeAiSettings(aiSettings), [aiSettings]);
  const modelConfigs = normalizedAi.configs ?? [];
  const usableModelConfigs = useMemo(
    () => modelConfigs.filter((cfg) => hasUsableAiConfig(cfg)),
    [modelConfigs]
  );
  const canSwitchModel = usableModelConfigs.length >= 2;
  const activeConfigId = normalizedAi.activeConfigId ?? '';
  const activeModelConfig = useMemo(
    () =>
      usableModelConfigs.find((c) => c.id === activeConfigId) ??
      modelConfigs.find((c) => c.id === activeConfigId) ??
      usableModelConfigs[0] ??
      modelConfigs[0],
    [activeConfigId, modelConfigs, usableModelConfigs]
  );
  const activePlatform: AiPlatformId =
    activeModelConfig?.platform ??
    normalizedAi.platform ??
    inferAiPlatformFromBaseUrl(normalizedAi.baseUrl);
  const activeModelLabel =
    activeModelConfig?.model?.trim() ||
    normalizedAi.model?.trim() ||
    activeModelConfig?.name?.trim() ||
    t.aiAssistantSwitchModel;
  const activeSupportsVision = activeModelConfig?.supportsVision;
  const allowImageAttachments = activeSupportsVision !== false;
  const rawPetColor = useAppStore((s) => s.settings.aiPetColor);
  const rawPetName = useAppStore((s) => s.settings.aiPetName);
  const rawUserCallName = useAppStore((s) => s.settings.aiPetUserCallName);
  const petColor = normalizeAiPetColor(rawPetColor);
  const petName = normalizeAiPetCallName(rawPetName);
  const userCallName = normalizeAiPetCallName(rawUserCallName);
  const lang = useAppStore((s) => s.settings.lang);
  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const todoLists = useAppStore((s) => s.todoLists);
  const todos = useAppStore((s) => s.todos);
  const habits = useAppStore((s) => s.habits);
  const notes = useAppStore((s) => s.notes);
  const noteFolders = useAppStore((s) => s.noteFolders);
  const accountDisplay = useAccountDisplay();
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const showToast = useToastStore((s) => s.showToast);

  const [messages, setMessages] = useState<AiUiMessage[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<AiPendingAttachment[]>([]);
  const [sessionAttachmentsByMsgId, setSessionAttachmentsByMsgId] = useState<
    Record<string, AiPendingAttachment[]>
  >({});
  const [isFreshWelcome, setIsFreshWelcome] = useState(true);
  const messagesRef = useRef<AiUiMessage[]>([]);
  messagesRef.current = messages;

  const petRgb = useMemo(() => {
    const [r, g, b] = hexToRgbTuple(petColor);
    return `${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}`;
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

  const welcomeBot = useWelcomeBot({
    open,
    messagesCount: messages.length,
    isFreshWelcome,
    aiReady,
    petColor,
  });

  const session = useAiSessionController({
    open,
    minimized,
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
    clearWelcomeTimers: welcomeBot.clearWelcomeTimers,
    hoveredPromptRef: welcomeBot.hoveredPromptRef,
    welcomePokeIndexRef: welcomeBot.welcomePokeIndexRef,
    setHaloBurstKey: welcomeBot.setHaloBurstKey,
    pendingAttachments,
    setPendingAttachments,
    sessionAttachmentsByMsgId,
    setSessionAttachmentsByMsgId,
  });

  const menus = useAiMenusAndClipboard({
    open,
    minimized,
    canSwitchModel,
    modelConfigs,
    updateAiSettings,
    setPendingAttachments,
    setSessionAttachmentsByMsgId,
  });

  const attachments = useAiAttachments({
    allowImageAttachments,
    pendingAttachments,
    setPendingAttachments,
    showToast,
    t,
  });

  const actions = useAiActionHandlers({
    sessionId: session.sessionId,
    messagesRef,
    setMessages,
    persistSession: session.persistSession,
    showToast,
    t,
    onPermissionGrantedContinue: (msgId) => void session.handleRegenerate(msgId),
  });

  const quickPromptItems = useMemo(() => {
    if (!welcomeBot.showWelcomeBot) return [];
    return buildDynamicQuickPrompts({
      calendars,
      calendarEvents,
      todos,
      habits,
      notes,
      sessions: session.sessions,
      lang,
      t,
      seed: session.promptSeed,
    });
  }, [
    calendarEvents,
    calendars,
    habits,
    lang,
    notes,
    session.promptSeed,
    session.sessions,
    welcomeBot.showWelcomeBot,
    t,
    todos,
  ]);

  const showSidebar = session.isFullscreen ? session.sidebarOpen : session.historyOpen;
  const setFullscreen = session.setIsFullscreen;

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getAiModalRadius,
    enabled: open && !session.isFullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen: session.isFullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.91,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateBackdropOpacity: false,
  });

  const {
    isDormantMinimized,
    hiddenForGenieRef,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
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
    if (!open) return;
    registerModal();
    return () => unregisterModal();
  }, [open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'o') {
          e.preventDefault();
          session.handleNewChat();
          requestAnimationFrame(() => session.inputRef.current?.focus());
          return;
        }
        if (lower === 's') {
          e.preventDefault();
          if (session.isFullscreen) {
            session.setSidebarOpen((v) => !v);
          } else {
            session.setHistoryOpen((v) => !v);
          }
          return;
        }
      }
      if (e.key === 'Escape' && !hiddenForGenieRef.current) {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, requestClose, hiddenForGenieRef, session]);

  const handleToggleFullscreen = () => {
    const next = !session.isFullscreen;
    setFullscreen(next);
    if (next) {
      session.setSidebarOpen(true);
    } else {
      session.setHistoryOpen(false);
    }
  };

  const handleToggleSidebar = () => {
    if (session.isFullscreen) {
      session.setSidebarOpen((v) => !v);
    } else {
      session.setHistoryOpen((v) => !v);
    }
  };

  const textPrimary = isDark ? 'text-[#f2f2f7]' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-[#98989d]' : 'text-[#6c6c70]';
  const textSubtle = isDark ? 'text-white/40' : 'text-[#8e8e93]';
  const borderClass = isDark ? 'border-white/[0.08]' : 'border-black/[0.06]';
  const dividerClass = isDark ? 'divide-white/[0.07]' : 'divide-black/[0.06]';
  const hoverRowClass = isDark ? 'hover:bg-white/[0.05]' : 'hover:bg-[#f2f2f7]';
  const primaryBtnClass = isDark
    ? 'bg-[#0A84FF] text-white hover:bg-[#1A8DFF]'
    : 'bg-[#007AFF] text-white hover:bg-[#0070EA]';
  const iconBtnClass = isDark
    ? 'hover:bg-white/[0.08] text-white/70 hover:text-white'
    : 'hover:bg-black/[0.05] text-[#6c6c70] hover:text-[#1c1c1e]';

  const prevOpenRef = useRef(false);
  const suppressFocusSweepRef = useRef(false);
  if (open && !prevOpenRef.current) {
    suppressFocusSweepRef.current = Boolean(skipEnterAnimation);
  } else if (!open) {
    suppressFocusSweepRef.current = false;
  }
  prevOpenRef.current = open;

  if (!open && !minimized) return null;

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[10px] ${
        session.isFullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${genieDialogClassName} ${
          session.isFullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]`
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={isDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            isDark
              ? 'bg-[#1e1e1e] text-[#f2f2f7] ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${session.isFullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-3 top-[20px]"
            variant={isDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={handleToggleFullscreen}
            fullscreen={session.isFullscreen}
          />

          <AiAssistantSidebar
            showSidebar={showSidebar}
            isDark={isDark}
            lang={lang}
            t={t}
            borderClass={borderClass}
            textSecondary={textSecondary}
            textSubtle={textSubtle}
            iconBtnClass={iconBtnClass}
            historyQuery={session.historyQuery}
            onHistoryQueryChange={session.setHistoryQuery}
            sessions={session.sessions}
            filteredSessions={session.filteredSessions}
            sessionId={session.sessionId}
            onToggleSidebar={handleToggleSidebar}
            onClearHistory={() => void session.handleClearHistory()}
            onSelectSession={session.handleSelectSession}
            onDeleteSession={(e, id) => void session.handleDeleteSession(e, id)}
            onOpenAiSettings={onOpenAiSettings}
          />

          <div className="flex min-w-0 flex-1 flex-col">
            <header
              className={`grid h-[52px] shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 ${
                messages.length === 0
                  ? 'border-b-0 bg-transparent'
                  : isDark
                  ? 'border-b-0 bg-[#1e1e1e]'
                  : 'border-b-0 bg-white'
              }`}
            >
              <div className={`flex items-center justify-start gap-1 ${showSidebar ? '' : 'pl-[68px]'}`}>
                {!showSidebar && (
                  <Tooltip content={t.aiAssistantHistory}>
                    <button
                      type="button"
                      onClick={handleToggleSidebar}
                      aria-label={t.aiAssistantHistory}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition active:scale-95 cursor-pointer ${iconBtnClass}`}
                    >
                      <PanelLeft className="h-3.5 w-3.5" />
                    </button>
                  </Tooltip>
                )}

                <Tooltip content={t.aiAssistantNewChat}>
                  <button
                    type="button"
                    onClick={session.handleNewChat}
                    aria-label={t.aiAssistantNewChat}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition active:scale-95 cursor-pointer ${
                      isDark
                        ? 'text-white hover:bg-white/[0.08]'
                        : 'text-black hover:bg-black/[0.05]'
                    }`}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    >
                      <path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.99L3 20l.99-4.5A8.5 8.5 0 1 1 20 11.5Z" />
                      <path d="M11.5 8v7" />
                      <path d="M8 11.5h7" />
                    </svg>
                  </button>
                </Tooltip>
              </div>

              <div
                title={messages.length === 0 ? undefined : session.currentSessionTitle}
                style={{ animationDelay: '40ms' }}
                className={`ai-assistant-fade inline-flex min-w-0 items-center ${
                  session.isFullscreen ? 'max-w-[520px]' : 'max-w-[240px] sm:max-w-[300px]'
                }`}
              >
                <span
                  className={`truncate text-[13px] font-semibold tracking-[-0.015em] ${textPrimary}`}
                >
                  {messages.length === 0 ? t.aiAssistantTitle : session.currentSessionTitle}
                </span>
              </div>

              <div
                style={{ animationDelay: '60ms' }}
                className="ai-assistant-fade flex shrink-0 items-center justify-end gap-0.5 whitespace-nowrap"
              >
                <Tooltip content={t.aiSettingsTab}>
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    aria-label={t.aiSettingsTab}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${iconBtnClass}`}
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                </Tooltip>
              </div>
            </header>

            <div
              ref={session.scrollContainerRef}
              className="relative flex-1 overflow-y-auto px-5 pb-5 pt-2"
            >
            <div className="mx-auto flex min-h-full w-full max-w-[1060px] flex-col">
              {messages.length === 0 ? (
                <AiWelcomeView
                  isFreshWelcome={isFreshWelcome}
                  welcomeWaveKey={session.sessionId}
                  haloBurstKey={welcomeBot.haloBurstKey}
                  petRgb={petRgb}
                  isDark={isDark}
                  aiReady={aiReady}
                  petName={petName}
                  userCallName={userCallName}
                  missingConfigText={missingConfigText}
                  t={t}
                  textPrimary={textPrimary}
                  textSecondary={textSecondary}
                  textSubtle={textSubtle}
                  borderClass={borderClass}
                  dividerClass={dividerClass}
                  hoverRowClass={hoverRowClass}
                  primaryBtnClass={primaryBtnClass}
                  welcomeBotHostRef={welcomeBot.welcomeBotHostRef}
                  onWelcomeBotClick={welcomeBot.handleWelcomeBotClick}
                  onOpenAiSettings={onOpenAiSettings}
                  quickPromptItems={quickPromptItems}
                  onSendPrompt={(prompt) => void session.handleSend(prompt)}
                  onQuickPromptEnter={welcomeBot.handleQuickPromptEnter}
                  onQuickPromptLeave={welcomeBot.handleQuickPromptLeave}
                />
              ) : (
                <div className="space-y-6 pb-2">
                  {!aiReady && (
                    <div
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${borderClass} ${
                        isDark ? 'bg-white/[0.04]' : 'bg-[#f2f2f7]'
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
                  {messages.map((msg, idx) => (
                    <AiMessageItem
                      key={msg.id}
                      msg={msg}
                      idx={idx}
                      isLastMessage={idx === messages.length - 1}
                      sending={session.sending}
                      aiReady={aiReady}
                      statusHint={session.statusHint}
                      copiedMsgId={menus.copiedMsgId}
                      memAttachments={
                        msg.role === 'user'
                          ? sessionAttachmentsByMsgId[msg.id] ?? []
                          : []
                      }
                      petColor={petColor}
                      isDark={isDark}
                      isFullscreen={session.isFullscreen}
                      calendars={calendars}
                      todoLists={todoLists}
                      noteFolders={noteFolders}
                      pendingActionIds={actions.pendingActionIds}
                      accountDisplay={accountDisplay}
                      textSecondary={textSecondary}
                      primaryBtnClass={primaryBtnClass}
                      t={t}
                      onOpenMsgContextMenu={menus.setMsgContextMenu}
                      onCopyMessage={(msgId, text) => void menus.handleCopyMessage(msgId, text)}
                      onRegenerate={(msgId) => void session.handleRegenerate(msgId)}
                      onUpdateAction={actions.updateActionInMessage}
                      onConfirmAction={actions.handleConfirmAction}
                      onCancelAction={actions.handleCancelAction}
                      onUndoAction={actions.handleUndoAction}
                      onConfirmAll={actions.handleConfirmAllInMessage}
                      onOpenNote={onOpenNote}
                      launchRect={
                        session.pendingLaunchRef.current?.msgId === msg.id
                          ? session.pendingLaunchRef.current.startRect
                          : null
                      }
                      scrollContainerRef={session.scrollContainerRef}
                      onConsumeLaunch={session.clearPendingLaunch}
                    />
                  ))}
                </div>
              )}
              <div ref={session.scrollEndRef} />
            </div>
          </div>

          <AiComposer
            isDark={isDark}
            aiReady={aiReady}
            suppressFocusSweep={suppressFocusSweepRef.current}
            sending={session.sending}
            petRgb={petRgb}
            input={session.input}
            onInputChange={(val) => {
              session.draftDirtyRef.current = true;
              session.setInput(val);
            }}
            inputRef={session.inputRef}
            composerBoxRef={session.composerBoxRef}
            fileInputRef={attachments.fileInputRef}
            modelMenuBtnRef={menus.modelMenuBtnRef}
            pendingAttachments={pendingAttachments}
            allowImageAttachments={allowImageAttachments}
            onAddFiles={attachments.handleAddFiles}
            onRemoveAttachment={attachments.handleRemoveAttachment}
            onSend={() => void session.handleSend()}
            onStop={session.handleStop}
            onOpenComposerContextMenu={menus.handleOpenComposerContextMenu}
            canSwitchModel={canSwitchModel}
            usableModelConfigsCount={usableModelConfigs.length}
            activePlatform={activePlatform}
            activeModelLabel={activeModelLabel}
            modelMenuAnchor={menus.modelMenuAnchor}
            onToggleModelMenu={menus.handleToggleModelMenu}
            textSubtle={textSubtle}
            primaryBtnClass={primaryBtnClass}
            t={t}
          />
        </div>
      </div>

      {open && (
        <AiAssistantMenus
          isDark={isDark}
          t={t}
          textSubtle={textSubtle}
          msgContextMenu={menus.msgContextMenu}
          setMsgContextMenu={menus.setMsgContextMenu}
          messagesRef={messagesRef}
          handleCopyMessage={menus.handleCopyMessage}
          handleRegenerate={session.handleRegenerate}
          composerContextMenu={menus.composerContextMenu}
          setComposerContextMenu={menus.setComposerContextMenu}
          inputValueRef={session.inputValueRef}
          inputRef={session.inputRef}
          draftDirtyRef={session.draftDirtyRef}
          setInput={session.setInput}
          canSwitchModel={canSwitchModel}
          modelMenuAnchor={menus.modelMenuAnchor}
          setModelMenuAnchor={menus.setModelMenuAnchor}
          usableModelConfigs={usableModelConfigs}
          activeModelConfig={activeModelConfig}
          activeConfigId={activeConfigId}
          handleSelectModelConfig={menus.handleSelectModelConfig}
          onOpenAiSettings={onOpenAiSettings}
        />
      )}
        </div>
      </div>
  );
};
