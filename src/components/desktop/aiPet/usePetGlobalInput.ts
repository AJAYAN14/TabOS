import { useEffect } from 'react';
import type { GrokBotInstance } from '../../../engine/grokBotEngine';
import type { LocaleMessages } from '../../../i18n';
import {
  applyPetAction,
  derivePetEmotion,
  resolvePetCircadianProfile,
  type PetEmotion,
  type PetLifeState,
} from './petLife';
import type {
  PetMotionState,
  PetPointerState,
  PetSpeakOptions,
} from './petRuntimeTypes';
import {
  NOTICE_MIN_RADIUS,
  STARTLE_COOLDOWN_MS,
  STARTLE_SPEED_PX_S,
  clamp,
  computeGrumpyAvoidGaze,
  getSafeBounds,
  isTypingFlowActive,
  pruneKeyTimestamps,
  shouldAutoWakeFromSleep,
  type PetSleepDepth,
  type RestMoodStage,
} from './petTypesAndUtils';

export interface UsePetGlobalInputParams {
  visible: boolean;
  reducedMotion: boolean;
  tRef: React.RefObject<LocaleMessages>;
  petSizeRef: React.RefObject<number>;
  visibleRef: React.RefObject<boolean>;
  suppressedRef: React.RefObject<boolean>;
  draggingRef: React.RefObject<boolean>;
  engagedRef: React.RefObject<boolean>;
  menuOpenRef: React.RefObject<boolean>;
  menuHoverRef: React.RefObject<boolean>;
  motionRef: React.RefObject<PetMotionState>;
  pointerRef: React.RefObject<PetPointerState>;
  botRef: React.RefObject<GrokBotInstance | null>;
  wakePhysicsRef: React.RefObject<(() => void) | null>;
  lifeStateRef: React.RefObject<PetLifeState>;
  emotionRef: React.RefObject<PetEmotion>;
  sleepDepthRef: React.RefObject<PetSleepDepth>;
  groggyRelapseAtRef: React.RefObject<number>;
  grumpyUntilRef: React.RefObject<number>;
  lastUserActivityRef: React.RefObject<number>;
  keyTimestampsRef: React.RefObject<number[]>;
  inTypingFlowRef: React.RefObject<boolean>;
  focusFlowStartedAtRef: React.RefObject<number>;
  lastNuzzleAtRef: React.RefObject<number>;
  engagedSinceRef: React.RefObject<number>;
  stateSeqRef: React.RefObject<number>;
  setEngaged: React.Dispatch<React.SetStateAction<boolean>>;
  setPetEmotion: React.Dispatch<React.SetStateAction<PetEmotion>>;
  commitLifeUpdate: (next: PetLifeState) => PetEmotion;
  emitAmbientBurst: (kind: 'heart' | 'star' | 'note') => void;
  impulseSquash: (targetSx: number, targetSy: number) => void;
  pickFreshLine: (
    lines: readonly string[],
    vars?: Record<string, string | number>
  ) => string;
  scheduleTransient: (fn: () => void, delayMs: number) => number;
  speakWithPresence: (rawText: string, opts?: PetSpeakOptions) => void;
  syncRestMoodStage: (stage: RestMoodStage, depth?: PetSleepDepth) => void;
  triggerComfortSequence: () => void;
}

export function usePetGlobalInput({
  visible,
  reducedMotion,
  tRef,
  petSizeRef,
  visibleRef,
  suppressedRef,
  draggingRef,
  engagedRef,
  menuOpenRef,
  menuHoverRef,
  motionRef,
  pointerRef,
  botRef,
  wakePhysicsRef,
  lifeStateRef,
  emotionRef,
  sleepDepthRef,
  groggyRelapseAtRef,
  grumpyUntilRef,
  lastUserActivityRef,
  keyTimestampsRef,
  inTypingFlowRef,
  focusFlowStartedAtRef,
  lastNuzzleAtRef,
  engagedSinceRef,
  stateSeqRef,
  setEngaged,
  setPetEmotion,
  commitLifeUpdate,
  emitAmbientBurst,
  impulseSquash,
  pickFreshLine,
  scheduleTransient,
  speakWithPresence,
  syncRestMoodStage,
  triggerComfortSequence,
}: UsePetGlobalInputParams) {
  useEffect(() => {
    if (!visible) return;

    const wakeFromLightNap = (now: number) => {
      const m = motionRef.current;
      syncRestMoodStage('active');
      groggyRelapseAtRef.current = 0;
      m.sleepAnnounced = false;
      m.mode = 'rest';
      m.modeStart = now;
      m.modeUntil = now + 3800;
      m.restGlances = [];
      m.morphPlayUntil = 0;
      stateSeqRef.current += 1;
      const bot = botRef.current;
      if (bot) {
        bot.setState('waking');
        bot.poke('bounce');
      }
      impulseSquash(0.88, 1.14);
      const wakePool =
        resolvePetCircadianProfile(new Date()).phase === 'lateNight'
          ? tRef.current.aiPetLines.wakeUp
          : tRef.current.aiPetLines.daytimeWakeUp;
      speakWithPresence(pickFreshLine(wakePool), {
        durationMs: 3600,
        scene: 'normal',
      });
      wakePhysicsRef.current?.();
    };

    const handleUserKeyDown = () => {
      const now = performance.now();
      const idleBeforeMoveMs = now - lastUserActivityRef.current;
      lastUserActivityRef.current = now;

      const updatedKeys = pruneKeyTimestamps([...keyTimestampsRef.current, now], now);
      keyTimestampsRef.current = updatedKeys;
      if (!inTypingFlowRef.current && isTypingFlowActive(updatedKeys, now)) {
        inTypingFlowRef.current = true;
        if (focusFlowStartedAtRef.current <= 0) {
          focusFlowStartedAtRef.current = now;
        }
        if (
          motionRef.current.restMood !== 'sleeping' &&
          emotionRef.current !== 'down' &&
          emotionRef.current !== 'grumpy'
        ) {
          motionRef.current.mode = 'rest';
          motionRef.current.modeStart = now;
          motionRef.current.modeUntil = now + 14_000;
          botRef.current?.setState(Math.random() < 0.5 ? 'reading' : 'working');
        }
      }

      if (
        motionRef.current.restMood === 'sleeping' &&
        shouldAutoWakeFromSleep({
          sleepDepth: sleepDepthRef.current,
          pointerDist: Infinity,
          enterRadius: Math.max(132, petSizeRef.current * 1.55),
          idleBeforeMoveMs,
          source: 'keydown',
          isDaytime: !resolvePetCircadianProfile(new Date()).allowAutoDeepSleep,
        })
      ) {
        wakeFromLightNap(now);
      }
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      const idleBeforeMoveMs = now - lastUserActivityRef.current;
      lastUserActivityRef.current = now;
      if (draggingRef.current || suppressedRef.current) return;

      const p = pointerRef.current;
      const dtMs = Math.max(8, now - p.lastMoveAt);
      const speedPxS = p.active
        ? (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) / dtMs) * 1000
        : 0;
      p.x = ev.clientX;
      p.y = ev.clientY;
      p.lastMoveAt = now;
      p.active = true;

      const m = motionRef.current;
      const curSize = petSizeRef.current;
      const enterRadius = Math.max(132, curSize * 1.55);
      const leaveRadius = Math.max(182, curSize * 2.15);
      const noticeRadius = Math.max(NOTICE_MIN_RADIUS, curSize * 4.2);
      const cx = m.x + curSize / 2;
      const cy = m.y + curSize / 2;
      const dx = ev.clientX - cx;
      const dy = ev.clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (m.restMood === 'sleeping') {
        if (
          shouldAutoWakeFromSleep({
            sleepDepth: sleepDepthRef.current,
            pointerDist: dist,
            enterRadius,
            idleBeforeMoveMs,
            source: 'pointermove',
            isDaytime: !resolvePetCircadianProfile(new Date()).allowAutoDeepSleep,
          })
        ) {
          wakeFromLightNap(now);
        } else {
          return;
        }
      } else if (
        (m.restMood === 'bored' || m.restMood === 'drowsy') &&
        groggyRelapseAtRef.current <= 0 &&
        dist <= enterRadius * 1.35
      ) {
        syncRestMoodStage('active');
        m.modeUntil = Math.min(m.modeUntil, now + 2600);
        botRef.current?.setState('curious');
        botRef.current?.blink();
      }

      if (grumpyUntilRef.current > 0 && now >= grumpyUntilRef.current) {
        grumpyUntilRef.current = 0;
        const recovered = derivePetEmotion(lifeStateRef.current);
        emotionRef.current = recovered;
        setPetEmotion(recovered);
      }
      const isGrumpyNow = emotionRef.current === 'grumpy';

      const computeGazeToPointer = (): [number, number] => {
        if (isGrumpyNow) {
          return computeGrumpyAvoidGaze(dx, dy);
        }
        const span = Math.max(curSize * 1.9, 120);
        return [clamp(dx / span, -0.95, 0.95), clamp(-dy / span, -0.8, 0.8)];
      };

      if (
        !reducedMotion &&
        !engagedRef.current &&
        !menuOpenRef.current &&
        !menuHoverRef.current &&
        dist < Math.max(158, curSize * 1.95) &&
        speedPxS > STARTLE_SPEED_PX_S &&
        now - p.lastStartleAt > STARTLE_COOLDOWN_MS
      ) {
        p.lastStartleAt = now;
        const invDist = dist > 1 ? 1 / dist : 1;
        m.vx = clamp((-dx * invDist) * 145, -160, 160);
        m.vy = clamp((-dy * invDist) * 115 - 35, -150, 120);
        m.mode = 'rest';
        m.modeStart = now;
        m.modeUntil = now + 2600;
        m.restGlances = [];
        m.morphPlayUntil = 0;
        const seq = ++stateSeqRef.current;
        impulseSquash(1.16, 0.85);
        const bot = botRef.current;
        if (bot) {
          bot.setGaze(computeGazeToPointer());
          bot.setState('surprised');
          bot.setExpression('surprised');
          bot.setEmphasis(true);
          bot.poke('bounce');
          scheduleTransient(() => {
            botRef.current?.setEmphasis(false);
          }, 850);
          scheduleTransient(() => {
            if (
              stateSeqRef.current === seq &&
              visibleRef.current &&
              !draggingRef.current &&
              !menuOpenRef.current &&
              motionRef.current.restMood === 'active'
            ) {
              botRef.current?.setState('curious');
              botRef.current?.setExpression('neutral', { throughBlink: true });
            }
          }, 1700);
        }
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.startled), {
          durationMs: 3600,
          scene: 'normal',
        });
        wakePhysicsRef.current?.();
      }

      if (!engagedRef.current && dist <= enterRadius) {
        engagedRef.current = true;
        engagedSinceRef.current = now;
        setEngaged(true);
        if (m.mode !== 'rest') {
          m.mode = 'rest';
          m.modeStart = now;
          m.modeUntil = now + 4200;
          m.targetX = m.x;
          m.targetY = m.y;
          m.peekSide = null;
          m.restGlances = [];
        }
        m.morphPlayUntil = 0;
        stateSeqRef.current += 1;
        impulseSquash(0.92, 1.09);
        const bot = botRef.current;
        if (bot) {
          bot.setGaze(computeGazeToPointer());
          if (isGrumpyNow) {
            bot.setState('angry');
            bot.setExpression('squinted', { throughBlink: true });
          } else {
            bot.setState(Math.random() < 0.56 ? 'happy' : 'curious');
            bot.poke(Math.random() < 0.45 ? 'bounce' : 'nod');
          }
        }
      } else if (engagedRef.current) {
        if (!menuOpenRef.current && !menuHoverRef.current && dist > leaveRadius) {
          engagedRef.current = false;
          setEngaged(false);
          const bot = botRef.current;
          if (bot) {
            bot.setGaze(null);
            bot.setState(isGrumpyNow ? 'angry' : 'idle');
          }
        } else {
          botRef.current?.setGaze(computeGazeToPointer());
          if (
            !isGrumpyNow &&
            !reducedMotion &&
            !menuOpenRef.current &&
            now - engagedSinceRef.current > 2400 &&
            now - lastNuzzleAtRef.current > 6500 &&
            speedPxS > 40 &&
            speedPxS < 650
          ) {
            lastNuzzleAtRef.current = now;
            if (emotionRef.current === 'down') {
              triggerComfortSequence();
            } else {
              commitLifeUpdate(applyPetAction(lifeStateRef.current, 'nuzzle'));
              emitAmbientBurst('heart');
              impulseSquash(0.93, 1.08);
              botRef.current?.setState(Math.random() < 0.55 ? 'happy' : 'shy');
              botRef.current?.poke('nod');
            }
          }
        }
      } else if (dist <= noticeRadius) {
        botRef.current?.setGaze(computeGazeToPointer());
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('keydown', handleUserKeyDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('keydown', handleUserKeyDown);
    };
  }, [
    botRef,
    commitLifeUpdate,
    draggingRef,
    emitAmbientBurst,
    emotionRef,
    engagedRef,
    engagedSinceRef,
    focusFlowStartedAtRef,
    groggyRelapseAtRef,
    grumpyUntilRef,
    impulseSquash,
    inTypingFlowRef,
    keyTimestampsRef,
    lastNuzzleAtRef,
    lastUserActivityRef,
    lifeStateRef,
    menuHoverRef,
    menuOpenRef,
    motionRef,
    petSizeRef,
    pickFreshLine,
    pointerRef,
    reducedMotion,
    scheduleTransient,
    setEngaged,
    setPetEmotion,
    sleepDepthRef,
    speakWithPresence,
    stateSeqRef,
    suppressedRef,
    syncRestMoodStage,
    tRef,
    triggerComfortSequence,
    visible,
    visibleRef,
    wakePhysicsRef,
  ]);

  useEffect(() => {
    const handleResize = () => {
      const bounds = getSafeBounds(petSizeRef.current);
      const m = motionRef.current;
      m.x = clamp(m.x, bounds.minX, bounds.maxX);
      m.y = clamp(m.y, bounds.minY, bounds.maxY);
      m.targetX = clamp(m.targetX, bounds.minX, bounds.maxX);
      m.targetY = clamp(m.targetY, bounds.minY, bounds.maxY);
      wakePhysicsRef.current?.();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
}
