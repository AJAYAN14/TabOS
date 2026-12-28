import React, { useEffect, useRef } from 'react';
import { ChevronRight, Settings } from 'lucide-react';
import {
  JellyActivity,
  JellyCalendar,
  JellyFile,
  JellyPlan,
  type JellyHandle,
  type JellyIcon,
} from 'madeofjelly';
import { buildAssistantWelcomeTitle } from '../../desktop/aiPet/petIdentity';
import type { AiQuickPromptCategory } from '../../../engine/aiQuickPrompts';
import type { useT } from '../../../i18n';
import { prefersReducedMotion } from '../../../utils/spring';
import type { QuickPromptItem } from './aiAssistantUtils';

const QUICK_PROMPT_JELLY_CONFIG: Record<
  AiQuickPromptCategory,
  { component: JellyIcon; color: string }
> = {
  calendar: { component: JellyCalendar, color: '#FF602D' },
  todo: { component: JellyPlan, color: '#977AFF' },
  note: { component: JellyFile, color: '#339CFF' },
  habit: { component: JellyActivity, color: '#22CA91' },
};

interface AiWelcomeViewProps {
  isFreshWelcome: boolean;
  welcomeWaveKey: string;
  haloBurstKey: number;
  petRgb: string;
  isDark: boolean;
  aiReady: boolean;
  petName: string;
  userCallName: string;
  missingConfigText: string;
  t: ReturnType<typeof useT>;
  textPrimary: string;
  textSecondary: string;
  textSubtle: string;
  borderClass: string;
  dividerClass: string;
  hoverRowClass: string;
  primaryBtnClass: string;
  welcomeBotHostRef: React.RefObject<HTMLDivElement | null>;
  onWelcomeBotClick: () => void;
  onOpenAiSettings: () => void;
  quickPromptItems: QuickPromptItem[];
  onSendPrompt: (prompt: string) => void;
  onQuickPromptEnter: () => void;
  onQuickPromptLeave: () => void;
}

export const AiWelcomeView: React.FC<AiWelcomeViewProps> = ({
  isFreshWelcome,
  welcomeWaveKey,
  haloBurstKey,
  petRgb,
  isDark,
  aiReady,
  petName,
  userCallName,
  missingConfigText,
  t,
  textPrimary,
  textSecondary,
  textSubtle,
  borderClass,
  dividerClass,
  hoverRowClass,
  primaryBtnClass,
  welcomeBotHostRef,
  onWelcomeBotClick,
  onOpenAiSettings,
  quickPromptItems,
  onSendPrompt,
  onQuickPromptEnter,
  onQuickPromptLeave,
}) => {
  const jellyRefs = useRef<Partial<Record<AiQuickPromptCategory, JellyHandle | null>>>({});
  const waveCategoriesRef = useRef<AiQuickPromptCategory[]>([]);
  waveCategoriesRef.current = quickPromptItems.map((item) => item.category);
  const isFreshWelcomeRef = useRef(isFreshWelcome);
  isFreshWelcomeRef.current = isFreshWelcome;

  useEffect(() => {
    if (!welcomeWaveKey || prefersReducedMotion()) return;
    const baseDelay = isFreshWelcomeRef.current ? 220 : 120;
    const stepDelay = isFreshWelcomeRef.current ? 85 : 75;
    const timers = waveCategoriesRef.current.map((category, idx) =>
      window.setTimeout(() => {
        jellyRefs.current[category]?.play();
      }, baseDelay + idx * stepDelay)
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [welcomeWaveKey]);

  const handleRowEnter = (category: AiQuickPromptCategory) => {
    if (aiReady) {
      jellyRefs.current[category]?.play();
    }
    onQuickPromptEnter();
  };

  return (
    <div className="mx-auto flex w-full max-w-[620px] flex-1 flex-col items-center justify-center py-6">
      <div
        style={{ animationDelay: isFreshWelcome ? '25ms' : '0ms' }}
        className={`relative mb-3.5 flex h-[72px] w-[72px] items-center justify-center ${
          isFreshWelcome ? 'ai-assistant-bot-enter' : 'ai-assistant-fade'
        }`}
      >
        {(isFreshWelcome || haloBurstKey > 0) && (
          <span
            key={haloBurstKey}
            aria-hidden="true"
            style={{
              borderColor: `rgba(${petRgb}, ${isDark ? 0.42 : 0.34})`,
              backgroundColor: `rgba(${petRgb}, ${isDark ? 0.11 : 0.07})`,
            }}
            className="ai-assistant-bot-halo pointer-events-none absolute inset-0 rounded-full"
          />
        )}
        <button
          type="button"
          onClick={onWelcomeBotClick}
          aria-label={t.aiPetActionPoke}
          className="relative flex h-[72px] w-[72px] items-center justify-center rounded-full transition-transform duration-150 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60"
        >
          <div ref={welcomeBotHostRef} className="h-[72px] w-[72px]" />
        </button>
      </div>
      <h3
        style={{ animationDelay: isFreshWelcome ? '60ms' : '0ms' }}
        className={`${
          isFreshWelcome ? 'ai-assistant-reveal' : 'ai-assistant-fade'
        } text-[22px] font-semibold tracking-[-0.02em] text-center ${textPrimary}`}
      >
        {aiReady
          ? buildAssistantWelcomeTitle({ petName, userCallName, t })
          : t.aiAssistantConfigRequiredTitle}
      </h3>
      <p
        style={{ animationDelay: isFreshWelcome ? '96ms' : '24ms' }}
        className={`${
          isFreshWelcome ? 'ai-assistant-reveal' : 'ai-assistant-fade'
        } mt-1.5 max-w-[460px] text-[14px] leading-relaxed text-center ${textSecondary}`}
      >
        {aiReady ? t.aiAssistantSubtitle : missingConfigText}
      </p>

      {!aiReady && (
        <button
          type="button"
          onClick={onOpenAiSettings}
          style={{ animationDelay: isFreshWelcome ? '130ms' : '40ms' }}
          className={`${
            isFreshWelcome ? 'ai-assistant-reveal' : 'ai-assistant-fade'
          } mt-5 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-medium transition active:scale-[0.97] cursor-pointer ${primaryBtnClass}`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>{t.aiAssistantConfigGoSetup}</span>
        </button>
      )}

      <div
        style={{ animationDelay: isFreshWelcome ? '110ms' : undefined }}
        className={`${
          isFreshWelcome ? 'ai-assistant-fade' : ''
        } mt-7 w-full divide-y border-y ${dividerClass} ${borderClass} ${
          aiReady ? '' : 'opacity-45'
        }`}
      >
        {quickPromptItems.map((item, idx) => {
          const jellyConfig = QUICK_PROMPT_JELLY_CONFIG[item.category];
          const JellyIconComponent = jellyConfig.component;
          return (
            <button
              key={`${item.category}-${item.id}`}
              type="button"
              disabled={!aiReady}
              onClick={() => onSendPrompt(item.prompt)}
              onPointerEnter={() => handleRowEnter(item.category)}
              onPointerLeave={onQuickPromptLeave}
              onFocus={() => handleRowEnter(item.category)}
              onBlur={onQuickPromptLeave}
              style={{
                animationDelay: isFreshWelcome
                  ? `${120 + idx * 38}ms`
                  : `${idx * 24}ms`,
              }}
              className={`${
                isFreshWelcome ? 'ai-assistant-reveal' : 'ai-assistant-fade'
              } group flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left transition ${
                aiReady
                  ? `active:scale-[0.99] cursor-pointer ${hoverRowClass}`
                  : 'cursor-not-allowed'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                <JellyIconComponent
                  ref={(handle) => {
                    jellyRefs.current[item.category] = handle;
                  }}
                  size={24}
                  color={jellyConfig.color}
                  speed={1}
                  trigger="manual"
                  sound="off"
                  aria-hidden="true"
                />
              </span>
              <span className={`min-w-0 flex-1 truncate text-[14px] ${textPrimary}`}>
                {item.prompt}
              </span>
              <span
                className={`hidden shrink-0 items-center gap-1 text-[12px] transition-colors sm:inline-flex ${textSubtle} ${
                  aiReady
                    ? isDark
                      ? 'group-hover:text-white/75'
                      : 'group-hover:text-[#1d1d1f]/75'
                    : ''
                }`}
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
  );
};
