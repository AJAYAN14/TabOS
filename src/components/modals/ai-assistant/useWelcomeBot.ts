import { useCallback, useEffect, useRef, useState } from 'react';
import { createGrokBot, type GrokBotInstance } from '../../../engine/grokBotEngine';
import { prefersReducedMotion } from '../../../utils/spring';
import { BOT_VIEWBOX_SIZE, buildBotTheme } from '../../desktop/aiPet/petTypesAndUtils';

interface UseWelcomeBotParams {
  open: boolean;
  messagesCount: number;
  isFreshWelcome: boolean;
  aiReady: boolean;
  petColor: string;
}

export function useWelcomeBot({
  open,
  messagesCount,
  isFreshWelcome,
  aiReady,
  petColor,
}: UseWelcomeBotParams) {
  const [haloBurstKey, setHaloBurstKey] = useState(0);
  const welcomeBotHostRef = useRef<HTMLDivElement | null>(null);
  const welcomeBotRef = useRef<GrokBotInstance | null>(null);
  const welcomeExprTimerRef = useRef<number | null>(null);
  const welcomeHoverLeaveTimerRef = useRef<number | null>(null);
  const welcomePokeIndexRef = useRef(1);
  const hoveredPromptRef = useRef(false);
  const aiReadyRef = useRef(false);
  const isFreshWelcomeRef = useRef(true);

  isFreshWelcomeRef.current = isFreshWelcome;
  aiReadyRef.current = aiReady;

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

  const showWelcomeBot = open && messagesCount === 0;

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

  return {
    haloBurstKey,
    setHaloBurstKey,
    welcomeBotHostRef,
    welcomePokeIndexRef,
    hoveredPromptRef,
    clearWelcomeTimers,
    showWelcomeBot,
    handleWelcomeBotClick,
    handleQuickPromptEnter,
    handleQuickPromptLeave,
  };
}
