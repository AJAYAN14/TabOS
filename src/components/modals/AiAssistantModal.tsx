import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUp,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  FileText,
  Flame,
  History,
  ListTodo,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  PanelLeft,
  Plug,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAppStore } from '../../store/useAppStore';
import { useAccountDisplay } from '../../hooks/useAccountDisplay';
import {
  getAccountAvatarInitialStyle,
  type DisplayAccountState,
} from '../../services/supabase/accountPreview';
import { AccountAvatar, AccountAvatarSkeleton } from '../ui/AccountAvatar';
import { useToastStore } from '../../store/useToastStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useT } from '../../i18n';
import {
  AI_ATTACHMENT_ACCEPT,
  MAX_AI_ATTACHMENTS,
  buildAttachmentPlaceholderLine,
  buildTextAttachmentPromptBlock,
  isImageFile,
  readAiAttachment,
  type AiPendingAttachment,
} from '../../platform/aiAttachments';
import {
  generateAiSessionTitle,
  getMissingAiConfigItems,
  hasUsableAiConfig,
  type AiErrorCode,
  type MissingAiConfigItem,
} from '../../platform/ai';
import {
  getAiPlatformMeta,
  inferAiPlatformFromBaseUrl,
} from '../../platform/aiPlatformConfig';
import type { AiConfigItem, AiPlatformId } from '../../types';
import {
  collectBookmarkSummaries,
  collectCountdownWidgets,
  collectRssWidgets,
  collectWeatherWidgets,
  executeProposedAction,
  isDeleteProposedAction,
  readScreenTimeSummary,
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
  loadAiDraft,
  loadAiSessions,
  renameAiSession,
  saveAiDraft,
  upsertAiSession,
  type AiChatSession,
  type AiMessageAttachmentMeta,
  type AiUiMessage,
} from '../../platform/aiSessions';
import { loadImageFromDB, saveImageToDB } from '../../platform/storage';
import { AiActionCard } from './AiActionCard';
import { AiMarkdownContent } from './AiMarkdownContent';
import {
  buildDynamicQuickPrompts,
  type AiQuickPromptCategory,
} from '../../engine/aiQuickPrompts';
import { createGrokBot, type GrokBotInstance, type GrokBotState } from '../../engine/grokBotEngine';
import {
  normalizeAiPetCallName,
  normalizeAiPetColor,
  normalizeAiSettings,
} from '../../store/slices/persistence';
import { prefersReducedMotion } from '../../utils/spring';
import {
  BOT_VIEWBOX_SIZE,
  buildBotTheme,
  hexToRgbTuple,
} from '../desktop/aiPet/petTypesAndUtils';
import { buildAssistantWelcomeTitle } from '../desktop/aiPet/petIdentity';
import { MAC_ROUNDED_FONT } from '../widgets/widgetTheme';

const ACTION_STATUS_LABELS: Record<AiProposedAction['status'], string> = {
  pending: '待用户确认',
  confirmed: '用户已确认写入',
  cancelled: '用户已取消',
  reverted: '用户已撤销',
  failed: '执行失败',
};

function getActionPayloadSummary(action: AiProposedAction): string {
  const payload = action.payload as unknown as Record<string, unknown>;
  const raw =
    payload.title ?? payload.name ?? payload.text ?? payload.targetTitle ?? '';
  const summary = typeof raw === 'string' ? raw.trim() : '';
  return summary ? `${action.kind}（${summary}）` : action.kind;
}

function formatMessageContentForHistory(msg: {
  role: 'user' | 'assistant';
  content: string;
  actions?: AiProposedAction[];
}): string {
  if (msg.role !== 'assistant' || !Array.isArray(msg.actions) || msg.actions.length === 0) {
    return msg.content;
  }
  const items = msg.actions.map(
    (act) => `${getActionPayloadSummary(act)} - ${ACTION_STATUS_LABELS[act.status] ?? act.status}`
  );
  return [msg.content, `[本轮操作卡片状态：${items.join('；')}]`].filter(Boolean).join('\n');
}

interface GrokBotAvatarProps {
  color: string;
  scribbling: boolean;
  fastWriting: boolean;
  hasError: boolean;
  isDark: boolean;
  animated: boolean;
}

const GrokBotAvatar: React.FC<GrokBotAvatarProps> = React.memo(
  ({ color, scribbling, fastWriting, hasError, isDark, animated }) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const botRef = useRef<GrokBotInstance | null>(null);
    const penGroupRef = useRef<SVGGElement | null>(null);
    const inkUnderlayRef = useRef<SVGPathElement | null>(null);
    const inkStrokeRef = useRef<SVGPathElement | null>(null);
    const sweatGroupRef = useRef<SVGGElement | null>(null);
    const fastWritingRef = useRef(fastWriting);
    const wasScribblingRef = useRef(false);
    fastWritingRef.current = fastWriting;

    const reducedMotion = prefersReducedMotion() || !animated;
    const useSync = !scribbling && !hasError;

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const initialState: GrokBotState = hasError ? 'sad' : 'idle';
      const bot = createGrokBot(host, {
        size: BOT_VIEWBOX_SIZE,
        zoomMul: 1.15,
        state: initialState,
        seed: 42,
        follow: false,
        gazeAlways: true,
        compact: true,
        staticMode: !animated,
        reducedMotion,
        theme: buildBotTheme(color),
        glow: null,
        recipesUrl: './static/grok-recipes.json',
        syncKey: useSync ? 'ai-assistant-idle' : undefined,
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
    }, [animated, reducedMotion, useSync]);

    useEffect(() => {
      const bot = botRef.current;
      if (!bot) return;

      if (scribbling) {
        wasScribblingRef.current = true;
        bot.setState('idle');
        bot.setExpression('squinted', { throughBlink: true });
        if (reducedMotion) {
          bot.setGaze([0.45, -0.42]);
        }
        return;
      }

      bot.setGaze(null);
      if (hasError) {
        wasScribblingRef.current = false;
        bot.setState('sad');
        return;
      }

      if (wasScribblingRef.current) {
        wasScribblingRef.current = false;
        bot.setState('finished');
      } else {
        bot.setState('idle');
      }
    }, [hasError, reducedMotion, scribbling]);

    useEffect(() => {
      botRef.current?.setTheme(buildBotTheme(color));
    }, [color]);

    useEffect(() => {
      if (!scribbling || reducedMotion) return;

      let rafId = 0;
      let lastTs = performance.now();
      let linePhase = 0;
      let strokeOsc = 0;
      let sweatPhase = 0;

      const step = (now: number) => {
        const dt = Math.min(0.08, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;

        if (!document.hidden) {
          const fast = fastWritingRef.current;
          linePhase = (linePhase + dt * (fast ? 1.04 : 0.72)) % 1;
          strokeOsc += dt * (fast ? 16.5 : 11.2);
          sweatPhase = (sweatPhase + dt * (fast ? 1.25 : 0.92)) % 1;

          const isWritingStroke = linePhase < 0.78;
          const returnFrac = isWritingStroke ? 0 : (linePhase - 0.78) / 0.22;
          const u = isWritingStroke ? linePhase / 0.78 : 1 - returnFrac;
          const penWave = Math.sin(strokeOsc);

          const tipX = 28.5 + u * 19.5;
          const tipY =
            50.5 +
            (isWritingStroke
              ? penWave * 1.65
              : -3.4 * Math.sin(returnFrac * Math.PI));
          const penRot = 25 + (isWritingStroke ? penWave * 6.8 : -9);

          if (penGroupRef.current) {
            penGroupRef.current.setAttribute(
              'transform',
              `translate(${tipX.toFixed(2)} ${tipY.toFixed(2)}) rotate(${penRot.toFixed(2)})`
            );
          }

          const inkEnd = isWritingStroke ? tipX : 28.5 + 19.5;
          const inkOpacity = isWritingStroke ? 0.92 : Math.max(0, 1 - returnFrac * 1.25) * 0.92;
          let inkD = 'M 28.0 51.4';
          for (let x = 29.5; x <= inkEnd; x += 2.1) {
            const wy = 51.4 + Math.sin(x * 1.35 + strokeOsc * 0.55) * 1.1;
            inkD += ` L ${x.toFixed(1)} ${wy.toFixed(1)}`;
          }
          if (inkEnd > 28.3) {
            const endY = 51.4 + Math.sin(inkEnd * 1.35 + strokeOsc * 0.55) * 1.1;
            inkD += ` L ${inkEnd.toFixed(1)} ${endY.toFixed(1)}`;
          }

          const opacityStr = inkOpacity.toFixed(2);
          if (inkUnderlayRef.current) {
            inkUnderlayRef.current.setAttribute('d', inkD);
            inkUnderlayRef.current.setAttribute('opacity', opacityStr);
          }
          if (inkStrokeRef.current) {
            inkStrokeRef.current.setAttribute('d', inkD);
            inkStrokeRef.current.setAttribute('opacity', opacityStr);
          }

          if (sweatGroupRef.current) {
            const activeSweat = sweatPhase < 0.68 ? sweatPhase / 0.68 : -1;
            if (activeSweat >= 0) {
              const sx = 13.2 - activeSweat * 4.6;
              const sy = 17.5 - Math.sin(activeSweat * Math.PI) * 2.2 + activeSweat * 4.2;
              const sop = Math.sin(activeSweat * Math.PI) * 0.88;
              sweatGroupRef.current.setAttribute(
                'transform',
                `translate(${sx.toFixed(2)} ${sy.toFixed(2)}) rotate(-18)`
              );
              sweatGroupRef.current.setAttribute('opacity', sop.toFixed(2));
            } else {
              sweatGroupRef.current.setAttribute('opacity', '0');
            }
          }

          const gazeX = 0.24 + u * 0.56;
          const gazeY = -0.44 + (isWritingStroke ? penWave * 0.06 : 0.1);
          botRef.current?.setGaze([gazeX, gazeY]);
        }

        rafId = window.requestAnimationFrame(step);
      };

      rafId = window.requestAnimationFrame(step);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [reducedMotion, scribbling]);

    const penOutline = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.9)';
    const inkUnderlayColor = isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.88)';

    return (
      <div className="relative -mt-[10px] -ml-[10px] h-[64px] w-[64px] shrink-0" aria-hidden="true">
        <div ref={hostRef} className="h-full w-full" />
        {scribbling && (
          <svg
            viewBox="0 0 64 64"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            {!reducedMotion && (
              <g ref={sweatGroupRef} transform="translate(13.2 17.5) rotate(-18)" opacity="0">
                <path
                  d="M 0 -2.6 C 1.4 -0.9 1.95 0.35 1.95 1.25 A 1.95 1.95 0 1 1 -1.95 1.25 C -1.95 0.35 -1.4 -0.9 0 -2.6 Z"
                  fill="#38bdf8"
                  stroke={penOutline}
                  strokeWidth="0.6"
                />
              </g>
            )}
            <path
              ref={inkUnderlayRef}
              d={reducedMotion ? 'M 28 51.4 Q 33 49.9 38 51.4 T 47 51.4' : 'M 28.0 51.4'}
              fill="none"
              stroke={inkUnderlayColor}
              strokeWidth="3.1"
              strokeLinecap="round"
            />
            <path
              ref={inkStrokeRef}
              d={reducedMotion ? 'M 28 51.4 Q 33 49.9 38 51.4 T 47 51.4' : 'M 28.0 51.4'}
              fill="none"
              stroke={color}
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <g
              ref={penGroupRef}
              transform={reducedMotion ? 'translate(45 50.5) rotate(25)' : 'translate(28.5 50.5) rotate(25)'}
            >
              <g stroke={penOutline} strokeWidth="0.7" strokeLinejoin="round">
                <polygon points="0,0 -2.2,-5.0 2.2,-5.0" fill="#fde68a" />
                <polygon points="0,0 -1.0,-2.3 1.0,-2.3" fill="#1f2937" stroke="none" />
                <rect x="-2.2" y="-15.6" width="4.4" height="10.6" rx="0.6" fill="#fbbf24" />
                <rect x="-2.2" y="-17.1" width="4.4" height="1.7" fill="#e2e8f0" />
                <rect x="-2.2" y="-19.8" width="4.4" height="2.9" rx="1.1" fill="#fb7185" />
              </g>
            </g>
          </svg>
        )}
      </div>
    );
  }
);
GrokBotAvatar.displayName = 'GrokBotAvatar';

const DEFAULT_GUEST_AVATAR_URL = './static/images/avatars/preset_avatar_01.webp';
const USER_CHAT_AVATAR_BASE_CLASS = '-mt-[1px] h-[44px] w-[44px] shrink-0 rounded-full';

const AI_PLATFORM_ICON_SRC: Partial<Record<AiPlatformId, string>> = {
  deepseek: './static/images/bookmarks/deepseek.svg',
  doubao: './static/images/bookmarks/doubao.svg',
  glm: './static/images/bookmarks/zhipuai.webp',
  kimi: './static/images/bookmarks/kimi.svg',
  mimo: './static/images/bookmarks/xiaomi.svg',
  qwen: './static/images/bookmarks/qwen.svg',
  claude: './static/images/bookmarks/claude.svg',
  openai: './static/images/bookmarks/chatgpt.webp',
  gemini: './static/images/bookmarks/gemini.webp',
};

const ModelPlatformIcon: React.FC<{
  platform: AiPlatformId;
  className?: string;
}> = ({ platform, className = 'h-3.5 w-3.5' }) => {
  const src = AI_PLATFORM_ICON_SRC[platform];
  if (!src) {
    return (
      <Plug
        className={`${className} shrink-0`}
        style={{ color: getAiPlatformMeta('custom').accentColor }}
      />
    );
  }
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} shrink-0 rounded-[3px] object-contain select-none`}
    />
  );
};

interface UserChatAvatarProps {
  display: DisplayAccountState;
  fallbackLabel: string;
  isDark: boolean;
}

const UserChatAvatar: React.FC<UserChatAvatarProps> = React.memo(
  ({ display, fallbackLabel, isDark }) => {
    const [presetLoadFailed, setPresetLoadFailed] = useState(false);

    const ringClass = isDark ? 'ring-1 ring-inset ring-white/[0.14]' : 'ring-1 ring-inset ring-black/[0.08]';

    if (display.mode === 'account') {
      return (
        <div
          aria-label={display.displayName || fallbackLabel}
          className={`${USER_CHAT_AVATAR_BASE_CLASS} relative overflow-hidden ${ringClass}`}
        >
          <AccountAvatar
            src={display.avatarUrl}
            alt={display.displayName || fallbackLabel}
            isDark={isDark}
            fallback={
              <div
                style={{
                  ...getAccountAvatarInitialStyle(
                    display.userId || display.initial,
                    isDark
                  ),
                  fontFamily: MAC_ROUNDED_FONT,
                }}
                className="flex h-full w-full items-center justify-center text-[18px] font-medium"
              >
                {display.initial}
              </div>
            }
          />
        </div>
      );
    }

    if (display.mode === 'pending') {
      return (
        <div
          aria-hidden="true"
          className={`${USER_CHAT_AVATAR_BASE_CLASS} overflow-hidden ${ringClass}`}
        >
          <AccountAvatarSkeleton isDark={isDark} />
        </div>
      );
    }

    if (!presetLoadFailed) {
      return (
        <img
          src={DEFAULT_GUEST_AVATAR_URL}
          alt={fallbackLabel}
          draggable={false}
          onError={() => setPresetLoadFailed(true)}
          className={`${USER_CHAT_AVATAR_BASE_CLASS} object-cover ${ringClass}`}
        />
      );
    }

    return (
      <div
        aria-label={fallbackLabel}
        className={`${USER_CHAT_AVATAR_BASE_CLASS} flex items-center justify-center ${
          isDark ? 'bg-white/[0.14] text-white/80' : 'bg-black/[0.10] text-[#48484a]'
        }`}
      >
        <User className="h-[21px] w-[21px]" strokeWidth={2.1} />
      </div>
    );
  }
);
UserChatAvatar.displayName = 'UserChatAvatar';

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
  const accountDisplay = useAccountDisplay();
  const showToast = useToastStore((s) => s.showToast);

  const [sessionId, setSessionId] = useState<string>(() => createAiSessionId());
  const [messages, setMessages] = useState<AiUiMessage[]>([]);
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<AiPendingAttachment[]>([]);
  const [sessionAttachmentsByMsgId, setSessionAttachmentsByMsgId] = useState<
    Record<string, AiPendingAttachment[]>
  >({});
  const [sending, setSending] = useState(false);
  const [statusHint, setStatusHint] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [sessions, setSessions] = useState<AiChatSession[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [openSessionReady, setOpenSessionReady] = useState(false);
  const [promptSeed, setPromptSeed] = useState(0);
  const [isFreshWelcome, setIsFreshWelcome] = useState(true);
  const [haloBurstKey, setHaloBurstKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const hasOpenedOnceRef = useRef(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const welcomeBotHostRef = useRef<HTMLDivElement | null>(null);
  const welcomeBotRef = useRef<GrokBotInstance | null>(null);
  const welcomeExprTimerRef = useRef<number | null>(null);
  const welcomeHoverLeaveTimerRef = useRef<number | null>(null);
  const welcomePokeIndexRef = useRef(1);
  const hoveredPromptRef = useRef(false);
  const aiReadyRef = useRef(false);
  const isFreshWelcomeRef = useRef(true);
  const createdAtRef = useRef<number>(Date.now());
  const messagesRef = useRef<AiUiMessage[]>([]);
  const summarizedSessionIdsRef = useRef<Set<string>>(new Set());
  const sessionTitlesRef = useRef<Record<string, string>>({});
  messagesRef.current = messages;
  isFreshWelcomeRef.current = isFreshWelcome;

  const petRgb = useMemo(() => {
    const [r, g, b] = hexToRgbTuple(petColor);
    return `${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}`;
  }, [petColor]);

  const clearWelcomeTimers = useCallback(() => {
    if (welcomeExprTimerRef.current !== null) {
      window.clearTimeout(welcomeExprTimerRef.current);
      welcomeExprTimerRef.current = null;
    }
    if (welcomeHoverLeaveTimerRef.current !== null) {
      window.clearTimeout(welcomeHoverLeaveTimerRef.current);
      welcomeHoverLeaveTimerRef.current = null;
    }
  }, []);

  const showWelcomeBot = open && messages.length === 0;

  useEffect(() => {
    if (!showWelcomeBot) {
      clearWelcomeTimers();
      hoveredPromptRef.current = false;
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
      if (welcomeBotRef.current !== bot) return;
      const svg = bot.el;
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
      }
      if (isFreshWelcomeRef.current && !prefersReducedMotion()) {
        if (welcomeExprTimerRef.current !== null) {
          window.clearTimeout(welcomeExprTimerRef.current);
        }
        if (aiReadyRef.current) {
          bot.poke('bounce');
          bot.setExpression('happy', { throughBlink: true });
        } else {
          bot.poke('nod');
          bot.setExpression('inspecting', { throughBlink: true });
        }
        welcomeExprTimerRef.current = window.setTimeout(() => {
          welcomeExprTimerRef.current = null;
          if (welcomeBotRef.current === bot && !hoveredPromptRef.current) {
            bot.setExpression('neutral', { throughBlink: true });
          }
        }, aiReadyRef.current ? 1450 : 1550);
      }
    });

    return () => {
      clearWelcomeTimers();
      hoveredPromptRef.current = false;
      bot.destroy();
      if (welcomeBotRef.current === bot) {
        welcomeBotRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearWelcomeTimers, showWelcomeBot]);

  useEffect(() => {
    welcomeBotRef.current?.setTheme(buildBotTheme(petColor));
  }, [petColor]);

  const missingConfigItems = useMemo(
    () => getMissingAiConfigItems(aiSettings),
    [aiSettings]
  );
  const aiReady = missingConfigItems.length === 0;
  aiReadyRef.current = aiReady;

  const handleWelcomeBotClick = useCallback(() => {
    const bot = welcomeBotRef.current;
    if (!bot || prefersReducedMotion()) return;
    const kinds = ['bounce', 'nod', 'spin'] as const;
    const kind = kinds[welcomePokeIndexRef.current % kinds.length];
    welcomePokeIndexRef.current += 1;
    setHaloBurstKey((k) => k + 1);
    bot.poke(kind, 1);
    bot.setExpression('happy', { throughBlink: true });
    if (welcomeExprTimerRef.current !== null) {
      window.clearTimeout(welcomeExprTimerRef.current);
    }
    welcomeExprTimerRef.current = window.setTimeout(() => {
      welcomeExprTimerRef.current = null;
      if (welcomeBotRef.current === bot && !hoveredPromptRef.current) {
        bot.setExpression('neutral', { throughBlink: true });
      }
    }, 1150);
  }, []);

  const handleQuickPromptEnter = useCallback(() => {
    if (!aiReadyRef.current || prefersReducedMotion()) return;
    if (welcomeHoverLeaveTimerRef.current !== null) {
      window.clearTimeout(welcomeHoverLeaveTimerRef.current);
      welcomeHoverLeaveTimerRef.current = null;
    }
    if (welcomeExprTimerRef.current !== null) {
      window.clearTimeout(welcomeExprTimerRef.current);
      welcomeExprTimerRef.current = null;
    }
    if (!hoveredPromptRef.current) {
      hoveredPromptRef.current = true;
      welcomeBotRef.current?.setExpression('inspecting', { throughBlink: true });
    }
  }, []);

  const handleQuickPromptLeave = useCallback(() => {
    if (!hoveredPromptRef.current) return;
    if (welcomeHoverLeaveTimerRef.current !== null) {
      window.clearTimeout(welcomeHoverLeaveTimerRef.current);
    }
    welcomeHoverLeaveTimerRef.current = window.setTimeout(() => {
      welcomeHoverLeaveTimerRef.current = null;
      hoveredPromptRef.current = false;
      welcomeBotRef.current?.setExpression('neutral', { throughBlink: true });
    }, 160);
  }, []);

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

  // 每次打开弹窗默认呈现干净新对话，同时后台加载最近 10 次暂存历史并恢复未发送草稿
  const draftLoadedRef = useRef(false);
  const draftDirtyRef = useRef(false);
  const inputValueRef = useRef('');
  inputValueRef.current = input;

  useEffect(() => {
    if (!open) {
      if (draftLoadedRef.current && draftDirtyRef.current) {
        void saveAiDraft(inputValueRef.current);
      }
      abortRef.current?.abort();
      abortRef.current = null;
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

    setSessionId(createAiSessionId());
    createdAtRef.current = Date.now();
    setMessages([]);
    setHistoryQuery('');
    setSidebarOpen(true);
    setStatusHint('');
    setOpenSessionReady(true);
    if (hasOpenedOnceRef.current) {
      setPromptSeed((s) => s + 1);
    } else {
      hasOpenedOnceRef.current = true;
    }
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

  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [msgContextMenu, setMsgContextMenu] = useState<{
    msgId: string;
    x: number;
    y: number;
    canCopy: boolean;
    canRegenerate: boolean;
  } | null>(null);
  const [composerContextMenu, setComposerContextMenu] = useState<{
    x: number;
    y: number;
    selStart: number;
    selEnd: number;
    hasSelection: boolean;
    hasText: boolean;
  } | null>(null);
  const [modelMenuAnchor, setModelMenuAnchor] = useState<{
    left: number;
    bottom: number;
  } | null>(null);
  const modelMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleSelectModelConfig = useCallback(
    (cfg: AiConfigItem) => {
      setModelMenuAnchor(null);
      updateAiSettings({
        configs: modelConfigs,
        activeConfigId: cfg.id,
        platform: cfg.platform,
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey,
        model: cfg.model,
      });
    },
    [modelConfigs, updateAiSettings]
  );

  useEffect(() => {
    if (!open || !canSwitchModel) {
      setModelMenuAnchor(null);
    }
    if (!open) {
      setMsgContextMenu(null);
      setComposerContextMenu(null);
      setPendingAttachments([]);
      setSessionAttachmentsByMsgId({});
    }
  }, [canSwitchModel, open]);

  useEffect(() => {
    if (!allowImageAttachments) {
      setPendingAttachments((prev) => {
        const next = prev.filter((item) => item.kind !== 'image');
        if (next.length !== prev.length) {
          showToast({ message: t.aiAssistantImageNotSupported, variant: 'default' });
          return next;
        }
        return prev;
      });
    }
  }, [allowImageAttachments, showToast, t.aiAssistantImageNotSupported]);

  const handleAddFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const remainingSlots = MAX_AI_ATTACHMENTS - pendingAttachments.length;
      if (remainingSlots <= 0) {
        showToast({
          message: t.aiAssistantAttachmentLimit.replace('{count}', String(MAX_AI_ATTACHMENTS)),
          variant: 'default',
        });
        return;
      }

      const added: AiPendingAttachment[] = [];
      for (const file of list) {
        if (added.length >= remainingSlots) {
          showToast({
            message: t.aiAssistantAttachmentLimit.replace('{count}', String(MAX_AI_ATTACHMENTS)),
            variant: 'default',
          });
          break;
        }
        if (isImageFile(file) && !allowImageAttachments) {
          showToast({ message: t.aiAssistantImageNotSupported, variant: 'default' });
          continue;
        }
        const res = await readAiAttachment(file);
        if (!res.ok) {
          const msg =
            res.reason === 'too_large'
              ? t.aiAssistantAttachmentTooLarge
              : res.reason === 'unsupported'
              ? t.aiAssistantAttachmentUnsupported
              : t.aiAssistantAttachmentReadFailed;
          showToast({ message: msg, variant: 'error' });
          continue;
        }
        added.push(res.attachment);
      }

      if (added.length > 0) {
        setPendingAttachments((prev) => [...prev, ...added].slice(0, MAX_AI_ATTACHMENTS));
      }
    },
    [
      allowImageAttachments,
      pendingAttachments.length,
      showToast,
      t.aiAssistantAttachmentLimit,
      t.aiAssistantAttachmentReadFailed,
      t.aiAssistantAttachmentTooLarge,
      t.aiAssistantAttachmentUnsupported,
      t.aiAssistantImageNotSupported,
    ]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    if (!msgContextMenu && !composerContextMenu && !modelMenuAnchor) return;
    const closeMenu = () => {
      setMsgContextMenu(null);
      setComposerContextMenu(null);
      setModelMenuAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
      }
    };
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [msgContextMenu, composerContextMenu, modelMenuAnchor]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyMessage = useCallback(async (msgId: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1600);
    } catch {
      setCopiedMsgId(null);
    }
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
      const rssWidgets = collectRssWidgets(storeState.screens);
      const bookmarks = collectBookmarkSummaries(storeState.screens, storeState.dock);
      const screenTime = readScreenTimeSummary();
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
          todoLists: storeState.todoLists,
          todos: storeState.todos,
          todosHistory: storeState.todosHistory,
          notes: storeState.notes,
          habits: storeState.habits,
          weatherWidgets,
          weatherCities: storeState.weatherCities,
          countdownWidgets,
          rssWidgets,
          bookmarks,
          screenTime,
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
    [aiSettings, lang, mapError, persistSession, sessionId]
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
    [aiReady, input, messages, pendingAttachments, runAssistantForBase, sending]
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
    [aiReady, runAssistantForBase, sending, sessionAttachmentsByMsgId]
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
    setSending(false);
    setStatusHint('');
    setIsFreshWelcome(false);
    setHaloBurstKey(0);
    setSessionId(createAiSessionId());
    createdAtRef.current = Date.now();
    setMessages([]);
    inputRef.current?.focus();
  };

  const handleSelectSession = (sess: AiChatSession) => {
    abortRef.current?.abort();
    abortRef.current = null;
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

  const quickPromptItems = useMemo(() => {
    if (!showWelcomeBot) return [];
    const iconByCategory: Record<AiQuickPromptCategory, typeof Calendar> = {
      calendar: Calendar,
      todo: ListTodo,
      note: FileText,
      habit: Flame,
    };
    const toneByCategory: Record<AiQuickPromptCategory, string> = {
      calendar: isDark ? 'bg-blue-500/15 text-blue-300' : 'bg-[#eff6ff] text-[#2563eb]',
      todo: isDark ? 'bg-violet-500/15 text-violet-300' : 'bg-[#f5f3ff] text-[#7c3aed]',
      note: isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-[#fffbeb] text-[#b45309]',
      habit: isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-[#ecfdf5] text-[#059669]',
    };
    return buildDynamicQuickPrompts({
      calendars,
      calendarEvents,
      todos,
      habits,
      notes,
      sessions,
      lang,
      t,
      seed: promptSeed,
    }).map((item) => ({
      ...item,
      icon: iconByCategory[item.category],
      tone: toneByCategory[item.category],
    }));
  }, [
    calendarEvents,
    calendars,
    habits,
    isDark,
    lang,
    notes,
    promptSeed,
    sessions,
    showWelcomeBot,
    t,
    todos,
  ]);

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
          style={{ animationDelay: '40ms' }}
          className={`ai-assistant-fade inline-flex min-w-0 items-center gap-1.5 ${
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
        <div
          style={{ animationDelay: '60ms' }}
          className="ai-assistant-fade flex shrink-0 items-center gap-0.5 whitespace-nowrap"
        >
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
                      onClick={handleWelcomeBotClick}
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
                      const Icon = item.icon;
                      return (
                        <button
                          key={`${item.category}-${item.id}`}
                          type="button"
                          disabled={!aiReady}
                          onClick={() => void handleSend(item.prompt)}
                          onPointerEnter={handleQuickPromptEnter}
                          onPointerLeave={handleQuickPromptLeave}
                          onFocus={handleQuickPromptEnter}
                          onBlur={handleQuickPromptLeave}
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
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${item.tone} ${
                              aiReady ? 'group-hover:scale-[1.08]' : ''
                            }`}
                          >
                            <Icon className="h-4 w-4" />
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
                  {messages.map((msg, idx) => {
                    const isUser = msg.role === 'user';
                    const isLatestAssistant = !isUser && idx === messages.length - 1;
                    const isStreamingThis = isLatestAssistant && sending;
                    const pendingCount =
                      msg.actions?.filter((a) => a.status === 'pending').length ?? 0;
                    const isCopied = copiedMsgId === msg.id;
                    const memAttachments = isUser
                      ? sessionAttachmentsByMsgId[msg.id] ?? []
                      : [];
                    const placeholderPrefix =
                      memAttachments.length > 0
                        ? buildAttachmentPlaceholderLine(memAttachments)
                        : '';
                    const stripUserPlaceholders = (raw: string) =>
                      raw
                        .replace(/\[(?:图片|文件):[^\]]*\]/g, '')
                        .trim();
                    const displayUserText =
                      isUser && placeholderPrefix && msg.content.startsWith(placeholderPrefix)
                        ? msg.content.slice(placeholderPrefix.length).trimStart()
                        : msg.content;
                    const copyableText = isUser ? stripUserPlaceholders(msg.content) : msg.content;
                    const showCopyBtn = Boolean(copyableText) && !isStreamingThis;
                    const showRegenerateBtn =
                      isLatestAssistant && !sending && aiReady && idx > 0;
                    const msgActionBtnCls = isDark
                      ? 'text-[#8e8e93] hover:bg-white/[0.08] hover:text-white'
                      : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1d1d1f]';

                    return (
                      <div
                        key={msg.id}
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

                        <div className={`min-w-0 ${isUser ? 'max-w-[82%]' : 'flex-1'}`}>
                          {(() => {
                            const showBubble =
                              Boolean(displayUserText) ||
                              msg.error ||
                              (!isUser && sending && msg === messages[messages.length - 1]);

                            return (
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
                                        <div
                                          key={att.id}
                                          className={`inline-flex max-w-[220px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12.5px] font-medium ${
                                            isDark
                                              ? 'border-white/[0.14] bg-white/[0.08] text-white/88'
                                              : 'border-black/[0.08] bg-black/[0.04] text-[#1d1d1f]'
                                          }`}
                                        >
                                          <FileText className="h-3.5 w-3.5 shrink-0 opacity-75" />
                                          <span className="truncate">{att.name}</span>
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}
                                {showBubble && (
                                  <div
                                    onContextMenu={(e) => {
                                      if (!showCopyBtn && !showRegenerateBtn) return;
                                      const selection = window.getSelection()?.toString() ?? '';
                                      if (selection.length > 0) return;
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setMsgContextMenu({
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
                                              ? 'bg-[#f5f5f7] text-[#1d1d1f]'
                                              : 'bg-[#1d1d1f] text-white'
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
                            );
                          })()}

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
                                  onClick={() => void handleCopyMessage(msg.id, copyableText)}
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
                                  onClick={() => void handleRegenerate(msg.id)}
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
                  })}
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>
          </div>

          <div className={`shrink-0 px-5 pb-4 pt-2 ${isDark ? 'bg-[#161618]' : 'bg-white'}`}>
            <div
              style={{ animationDelay: '105ms' }}
              className={`ai-assistant-composer-enter relative mx-auto flex max-w-[740px] flex-col gap-1.5 rounded-2xl border pl-3.5 pr-2 pb-2 pt-2.5 transition-colors ${
                aiReady
                  ? isDark
                    ? 'border-white/[0.11] bg-[#1c1c1f] focus-within:border-white/[0.28]'
                    : 'border-black/[0.1] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] focus-within:border-[#1d1d1f]/35'
                  : isDark
                  ? 'border-white/[0.07] bg-white/[0.03] opacity-65'
                  : 'border-black/[0.06] bg-[#f7f7f8] opacity-75'
              }`}
            >
              {aiReady && (
                <span
                  aria-hidden="true"
                  style={{
                    boxShadow: `0 0 0 2px rgba(${petRgb}, ${
                      isDark ? 0.34 : 0.24
                    }), 0 0 0 6px rgba(${petRgb}, ${isDark ? 0.08 : 0.06})`,
                  }}
                  className="ai-assistant-focus-sweep pointer-events-none absolute -inset-[1px] rounded-2xl"
                />
              )}
              {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pb-1 pr-1.5">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className={`group/att relative flex items-center gap-1.5 rounded-xl border p-1 pr-2 text-[12px] ${
                        isDark
                          ? 'border-white/[0.12] bg-white/[0.06] text-white/85'
                          : 'border-black/[0.08] bg-black/[0.03] text-[#1d1d1f]'
                      }`}
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="h-9 w-9 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            isDark ? 'bg-white/[0.08] text-white/75' : 'bg-black/[0.06] text-[#48484a]'
                          }`}
                        >
                          <FileText className="h-4 w-4" />
                        </span>
                      )}
                      <span className="max-w-[140px] truncate font-medium">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        aria-label={t.aiAssistantRemoveAttachment}
                        className={`ml-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                          isDark
                            ? 'text-white/50 hover:bg-white/[0.15] hover:text-white'
                            : 'text-[#8e8e93] hover:bg-black/[0.1] hover:text-[#1d1d1f]'
                        }`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <textarea
                ref={inputRef}
                rows={1}
                disabled={!aiReady}
                value={input}
                onChange={(e) => {
                  draftDirtyRef.current = true;
                  setInput(e.target.value);
                }}
                onPaste={(e) => {
                  if (!aiReady) return;
                  const files = e.clipboardData?.files;
                  if (files && files.length > 0) {
                    const hasSupported = Array.from(files).some(
                      (f) => f.type.startsWith('image/') || f.type.startsWith('text/')
                    );
                    if (hasSupported) {
                      e.preventDefault();
                      void handleAddFiles(files);
                    }
                  }
                }}
                onContextMenu={(e) => {
                  if (!aiReady) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const el = e.currentTarget;
                  const selStart = el.selectionStart ?? 0;
                  const selEnd = el.selectionEnd ?? selStart;
                  setMsgContextMenu(null);
                  setComposerContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    selStart,
                    selEnd,
                    hasSelection: selEnd > selStart,
                    hasText: el.value.length > 0,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  aiReady ? t.aiAssistantPlaceholder : t.aiAssistantConfigDisabledPlaceholder
                }
                className={`max-h-[280px] w-full resize-none bg-transparent py-0.5 pr-1.5 text-[13.5px] leading-snug outline-none disabled:cursor-not-allowed ${
                  isDark
                    ? 'text-white placeholder:text-white/38'
                    : 'text-[#1d1d1f] placeholder:text-[#8e8e93]'
                }`}
              />

              <div className="flex items-center justify-between gap-2 pr-0.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={
                      allowImageAttachments
                        ? AI_ATTACHMENT_ACCEPT
                        : '.txt,.md,.csv,.json,.log,.xml,.yaml,.yml'
                    }
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleAddFiles(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={!aiReady || sending}
                    onClick={() => fileInputRef.current?.click()}
                    title={
                      allowImageAttachments
                        ? t.aiAssistantAddAttachment
                        : t.aiAssistantAddTextFileOnly
                    }
                    aria-label={
                      allowImageAttachments
                        ? t.aiAssistantAddAttachment
                        : t.aiAssistantAddTextFileOnly
                    }
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                      isDark
                        ? 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14] hover:text-white'
                        : 'bg-black/[0.05] text-[#48484a] hover:bg-black/[0.09] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <Plus className="h-4 w-4 stroke-[2.2]" />
                  </button>
                  {canSwitchModel ? (
                    <button
                      ref={modelMenuBtnRef}
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        if (modelMenuAnchor) {
                          setModelMenuAnchor(null);
                          return;
                        }
                        const rect = modelMenuBtnRef.current?.getBoundingClientRect();
                        if (!rect) return;
                        setMsgContextMenu(null);
                        setComposerContextMenu(null);
                        setModelMenuAnchor({
                          left: Math.max(12, Math.min(rect.left, window.innerWidth - 264)),
                          bottom: Math.max(12, window.innerHeight - rect.top + 8),
                        });
                      }}
                      aria-label={t.aiAssistantSwitchModel}
                      aria-expanded={Boolean(modelMenuAnchor)}
                      aria-haspopup="menu"
                      className={`inline-flex max-w-[240px] items-center gap-1.5 rounded-full px-2 py-1 text-[12.5px] font-medium transition active:scale-[0.97] cursor-pointer ${
                        modelMenuAnchor
                          ? isDark
                            ? 'bg-white/[0.1] text-white'
                            : 'bg-black/[0.06] text-[#1d1d1f]'
                          : isDark
                          ? 'text-white/72 hover:bg-white/[0.08] hover:text-white'
                          : 'text-[#48484a] hover:bg-black/[0.05] hover:text-[#1d1d1f]'
                      }`}
                    >
                      <ModelPlatformIcon platform={activePlatform} className="h-3.5 w-3.5" />
                      <span className="truncate">{activeModelLabel}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-150 ${
                          modelMenuAnchor ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  ) : usableModelConfigs.length === 1 ? (
                    <div
                      className={`inline-flex max-w-[240px] items-center gap-1.5 px-2 py-1 text-[12.5px] font-medium ${
                        isDark ? 'text-white/62' : 'text-[#6e6e73]'
                      }`}
                    >
                      <ModelPlatformIcon platform={activePlatform} className="h-3.5 w-3.5" />
                      <span className="truncate">{activeModelLabel}</span>
                    </div>
                  ) : (
                    <Sparkles className={`h-4 w-4 shrink-0 ${textSubtle}`} />
                  )}
                </div>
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
                    disabled={!aiReady || (!input.trim() && pendingAttachments.length === 0)}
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
      </div>
      {msgContextMenu &&
        createPortal(
          <div
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${Math.max(12, Math.min(msgContextMenu.x, window.innerWidth - 180))}px`,
              top: `${Math.max(12, Math.min(msgContextMenu.y, window.innerHeight - 108))}px`,
            }}
            className={`fixed z-[10140] min-w-[160px] rounded-[14px] border p-1.5 backdrop-blur-2xl select-none ${
              isDark
                ? 'bg-[#2a2a2e]/96 border-white/[0.15] text-white/92 shadow-[0_18px_36px_rgba(0,0,0,0.52)]'
                : 'bg-[#f5f5f7]/95 border-black/[0.09] text-[#1d1d1f] shadow-[0_14px_32px_rgba(15,23,42,0.18)]'
            }`}
          >
            {msgContextMenu.canCopy && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = messagesRef.current.find((m) => m.id === msgContextMenu.msgId);
                  setMsgContextMenu(null);
                  if (target?.content) {
                    const textToCopy =
                      target.role === 'user'
                        ? target.content.replace(/\[(?:图片|文件):[^\]]*\]/g, '').trim()
                        : target.content;
                    if (textToCopy) {
                      void handleCopyMessage(target.id, textToCopy);
                    }
                  }
                }}
                className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
                }`}
              >
                <Copy className="h-3.5 w-3.5 opacity-75" />
                <span>{t.aiAssistantCopyMessage}</span>
              </button>
            )}
            {msgContextMenu.canRegenerate && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetId = msgContextMenu.msgId;
                  setMsgContextMenu(null);
                  void handleRegenerate(targetId);
                }}
                className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 opacity-75" />
                <span>{t.aiAssistantRegenerate}</span>
              </button>
            )}
          </div>,
          document.body
        )}
      {composerContextMenu &&
        createPortal(
          <div
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${Math.max(12, Math.min(composerContextMenu.x, window.innerWidth - 176))}px`,
              top: `${Math.max(12, Math.min(composerContextMenu.y, window.innerHeight - 216))}px`,
            }}
            className={`fixed z-[10140] min-w-[156px] rounded-[14px] border p-1.5 backdrop-blur-2xl select-none ${
              isDark
                ? 'bg-[#2a2a2e]/96 border-white/[0.15] text-white/92 shadow-[0_18px_36px_rgba(0,0,0,0.52)]'
                : 'bg-[#f5f5f7]/95 border-black/[0.09] text-[#1d1d1f] shadow-[0_14px_32px_rgba(15,23,42,0.18)]'
            }`}
          >
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasSelection}
              onClick={() => {
                const { selStart, selEnd } = composerContextMenu;
                setComposerContextMenu(null);
                const selected = inputValueRef.current.slice(selStart, selEnd);
                if (selected) {
                  void navigator.clipboard.writeText(selected).catch(() => undefined);
                }
                inputRef.current?.focus();
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark ? 'enabled:hover:bg-white/[0.1]' : 'enabled:hover:bg-black/[0.06]'
              }`}
            >
              <Copy className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantCopy}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasSelection}
              onClick={() => {
                const { selStart, selEnd } = composerContextMenu;
                setComposerContextMenu(null);
                const current = inputValueRef.current;
                const selected = current.slice(selStart, selEnd);
                if (!selected) return;
                void navigator.clipboard.writeText(selected).catch(() => undefined);
                const next = current.slice(0, selStart) + current.slice(selEnd);
                draftDirtyRef.current = true;
                setInput(next);
                window.requestAnimationFrame(() => {
                  const el = inputRef.current;
                  if (el) {
                    el.focus();
                    el.setSelectionRange(selStart, selStart);
                  }
                });
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark ? 'enabled:hover:bg-white/[0.1]' : 'enabled:hover:bg-black/[0.06]'
              }`}
            >
              <Scissors className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantCut}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                const { selStart, selEnd } = composerContextMenu;
                setComposerContextMenu(null);
                try {
                  const pasted = await navigator.clipboard.readText();
                  if (!pasted) {
                    inputRef.current?.focus();
                    return;
                  }
                  const current = inputValueRef.current;
                  const next = current.slice(0, selStart) + pasted + current.slice(selEnd);
                  const nextCursor = selStart + pasted.length;
                  draftDirtyRef.current = true;
                  setInput(next);
                  window.requestAnimationFrame(() => {
                    const el = inputRef.current;
                    if (el) {
                      el.focus();
                      el.setSelectionRange(nextCursor, nextCursor);
                    }
                  });
                } catch {
                  inputRef.current?.focus();
                }
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.06]'
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantPaste}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasText}
              onClick={() => {
                setComposerContextMenu(null);
                const el = inputRef.current;
                if (el) {
                  el.focus();
                  el.select();
                }
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark ? 'enabled:hover:bg-white/[0.1]' : 'enabled:hover:bg-black/[0.06]'
              }`}
            >
              <CheckCheck className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantSelectAll}</span>
            </button>
            <div className={`my-1 h-px ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`} />
            <button
              type="button"
              role="menuitem"
              disabled={!composerContextMenu.hasText}
              onClick={() => {
                setComposerContextMenu(null);
                draftDirtyRef.current = true;
                setInput('');
                void saveAiDraft('');
                inputRef.current?.focus();
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[13px] font-medium transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDark
                  ? 'text-[#ff6961] enabled:hover:bg-[#ff453a]/15'
                  : 'text-[#d92d20] enabled:hover:bg-[#ff3b30]/10'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5 opacity-85" />
              <span>{t.aiAssistantClearInput}</span>
            </button>
          </div>,
          document.body
        )}
      {canSwitchModel &&
        modelMenuAnchor &&
        createPortal(
          <div
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${modelMenuAnchor.left}px`,
              bottom: `${modelMenuAnchor.bottom}px`,
            }}
            className={`fixed z-[10140] w-[252px] max-w-[calc(100vw-24px)] rounded-[14px] border p-1.5 backdrop-blur-2xl select-none ${
              isDark
                ? 'bg-[#2a2a2e]/96 border-white/[0.15] text-white/92 shadow-[0_18px_36px_rgba(0,0,0,0.52)]'
                : 'bg-[#f5f5f7]/95 border-black/[0.09] text-[#1d1d1f] shadow-[0_14px_32px_rgba(15,23,42,0.18)]'
            }`}
          >
            <div className="max-h-[260px] overflow-y-auto space-y-0.5">
              {usableModelConfigs.map((cfg) => {
                  const isActive = cfg.id === (activeModelConfig?.id ?? activeConfigId);
                  const displayModel = cfg.model?.trim() || cfg.name;
                  return (
                    <button
                      key={cfg.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      onClick={() => handleSelectModelConfig(cfg)}
                      className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left transition cursor-pointer ${
                        isActive
                          ? isDark
                            ? 'bg-white/[0.11] text-white'
                            : 'bg-black/[0.07] text-[#1d1d1f]'
                          : isDark
                          ? 'hover:bg-white/[0.08] text-white/82'
                          : 'hover:bg-black/[0.05] text-[#2c2c2e]'
                      }`}
                    >
                      <ModelPlatformIcon platform={cfg.platform} className="h-4 w-4" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium leading-tight">
                          {displayModel}
                        </div>
                        {cfg.name && cfg.name.trim() !== displayModel && (
                          <div className={`truncate text-[11px] leading-tight mt-0.5 ${textSubtle}`}>
                            {cfg.name}
                          </div>
                        )}
                      </div>
                      {isActive && <Check className="h-3.5 w-3.5 shrink-0 opacity-85" />}
                    </button>
                );
              })}
            </div>
            <div className={`my-1 h-px ${isDark ? 'bg-white/[0.1]' : 'bg-black/[0.08]'}`} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setModelMenuAnchor(null);
                onOpenAiSettings();
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.1] text-white/85' : 'hover:bg-black/[0.06] text-[#3a3a3c]'
              }`}
            >
              <Settings className="h-3.5 w-3.5 opacity-75" />
              <span>{t.aiAssistantManageModels}</span>
            </button>
          </div>,
          document.body
        )}
    </Modal>
  );
};
