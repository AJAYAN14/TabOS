import { useCallback, useEffect } from 'react';
import {
  createGrokBot,
  type GrokBotInstance,
} from '../../../engine/grokBotEngine';
import type { PetMotionState, PetPointerState } from './petRuntimeTypes';
import type { PetEmotion } from './petLife';
import {
  BOT_VIEWBOX_SIZE,
  buildBotTheme,
  clamp,
  computeGrumpyAvoidGaze,
} from './petTypesAndUtils';

export interface UsePetBotInstanceParams {
  botMountRef: React.RefObject<HTMLDivElement | null>;
  botRef: React.RefObject<GrokBotInstance | null>;
  petColor: string;
  reducedMotion: boolean;
  petSizeRef: React.RefObject<number>;
  motionRef: React.RefObject<PetMotionState>;
  pointerRef: React.RefObject<PetPointerState>;
  emotionRef: React.RefObject<PetEmotion>;
  wakePhysicsRef: React.RefObject<(() => void) | null>;
}

export function usePetBotInstance({
  botMountRef,
  botRef,
  petColor,
  reducedMotion,
  petSizeRef,
  motionRef,
  pointerRef,
  emotionRef,
  wakePhysicsRef,
}: UsePetBotInstanceParams) {
  const impulseSquash = useCallback(
    (targetSx: number, targetSy: number) => {
      const m = motionRef.current;
      m.scaleX = clamp(m.scaleX + (targetSx - 1) * 0.62, 0.78, 1.24);
      m.scaleY = clamp(m.scaleY + (targetSy - 1) * 0.62, 0.78, 1.24);
      m.vScaleX = clamp(m.vScaleX + (targetSx - 1) * 4.8, -4.5, 4.5);
      m.vScaleY = clamp(m.vScaleY + (targetSy - 1) * 4.8, -4.5, 4.5);
      wakePhysicsRef.current?.();
    },
    [motionRef, wakePhysicsRef]
  );

  const lookTowardCursor = useCallback(() => {
    const bot = botRef.current;
    const p = pointerRef.current;
    if (!bot || !p.active) return;
    const m = motionRef.current;
    const curSize = petSizeRef.current;
    const dx = p.x - (m.x + curSize / 2);
    const dy = p.y - (m.y + curSize / 2);
    if (emotionRef.current === 'grumpy') {
      bot.setGaze(computeGrumpyAvoidGaze(dx, dy));
      return;
    }
    const span = Math.max(curSize * 1.9, 120);
    bot.setGaze([
      clamp(dx / span, -0.9, 0.9),
      clamp(-dy / span, -0.75, 0.75),
    ]);
  }, [botRef, emotionRef, motionRef, petSizeRef, pointerRef]);

  useEffect(() => {
    const host = botMountRef.current;
    if (!host) return;

    const bot = createGrokBot(host, {
      size: BOT_VIEWBOX_SIZE,
      zoomMul: 1.05,
      state: 'idle',
      seed: 42,
      follow: false,
      gazeAlways: true,
      reducedMotion,
      theme: buildBotTheme(petColor),
      glow: null,
      recipesUrl: './static/grok-recipes.json',
    });
    void bot.ready.then(() => {
      const svg = bot.el;
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
      }
    });
    botRef.current = bot;

    return () => {
      bot.destroy();
      botRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  useEffect(() => {
    botRef.current?.setTheme(buildBotTheme(petColor));
  }, [botRef, petColor]);

  return {
    impulseSquash,
    lookTowardCursor,
  };
}
