import React, { useMemo, useRef, useState } from 'react';
import {
  History,
  MessageSquarePlus,
  PanelLeft,
  Settings,
  Sparkles,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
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

  const prevOpenRef = useRef(false);
  const suppressFocusSweepRef = useRef(false);
  if (open && !prevOpenRef.current) {
    suppressFocusSweepRef.current = Boolean(skipEnterAnimation);
  } else if (!open) {
    suppressFocusSweepRef.current = false;
  }
  prevOpenRef.current = open;

  return (
    <Modal
      open={open}
      minimized={minimized}
      onClose={onClose}
      onMinimizeWindow={onMinimizeWindow}
      dialogElementRef={dialogElementRef}
      backdropElementRef={backdropElementRef}
      hiddenForGenie={hiddenForGenie}
      skipEnterAnimation={skipEnterAnimation}
      title={session.currentSessionTitle}
      maxWidthClass={session.isFullscreen ? 'max-w-none' : 'max-w-[920px]'}
      allowFullscreen
      onFullscreenChange={(fs) => {
        session.setIsFullscreen(fs);
        if (fs) {
          session.setSidebarOpen(true);
        } else {
          session.setHistoryOpen(false);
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
        session.isFullscreen
          ? '!p-0 flex flex-col flex-1 min-h-0'
          : '!p-0 flex flex-col !flex-none h-[min(calc(86vh-50px),780px)]'
      }
      headerLeftExtra={
        session.isFullscreen ? (
          <button
            type="button"
            onClick={() => session.setSidebarOpen((v) => !v)}
            title={t.aiAssistantHistory}
            className={`ml-1 flex h-7 w-7 items-center justify-center rounded-lg transition active:scale-95 cursor-pointer ${
              session.sidebarOpen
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
          title={messages.length === 0 ? undefined : session.currentSessionTitle}
          style={{ animationDelay: '40ms' }}
          className={`ai-assistant-fade inline-flex min-w-0 items-center gap-1.5 ${
            session.isFullscreen ? 'max-w-[520px]' : 'max-w-[240px] sm:max-w-[300px]'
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
            {messages.length === 0 ? t.aiAssistantTitle : session.currentSessionTitle}
          </span>
        </div>
      }
      headerRight={
        <div
          style={{ animationDelay: '60ms' }}
          className="ai-assistant-fade flex shrink-0 items-center gap-0.5 whitespace-nowrap"
        >
          {!session.isFullscreen && (
            <button
              type="button"
              onClick={() => session.setHistoryOpen((v) => !v)}
              title={t.aiAssistantHistory}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium transition active:scale-[0.97] cursor-pointer ${
                session.historyOpen
                  ? isDark
                    ? 'bg-white/[0.12] text-white'
                    : 'bg-black/[0.07] text-[#1d1d1f]'
                  : iconBtnClass
              }`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.aiAssistantHistory}</span>
              {session.sessions.length > 0 && (
                <span
                  className={`shrink-0 rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                    isDark ? 'bg-white/12 text-white/85' : 'bg-black/[0.06] text-[#1d1d1f]'
                  }`}
                >
                  {session.sessions.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={session.handleNewChat}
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
          onClearHistory={() => void session.handleClearHistory()}
          onSelectSession={session.handleSelectSession}
          onDeleteSession={(e, id) => void session.handleDeleteSession(e, id)}
          onOpenAiSettings={onOpenAiSettings}
        />

        <div className="flex flex-1 min-w-0 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="mx-auto flex min-h-full w-full max-w-[740px] flex-col">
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
    </Modal>
  );
};
