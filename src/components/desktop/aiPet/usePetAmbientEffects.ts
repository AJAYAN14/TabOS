import { useCallback, useEffect, useRef, useState } from 'react';
import { toDateKey } from '../../../engine/calendar';
import type { GrokBotInstance } from '../../../engine/grokBotEngine';
import { isHabitScheduledToday } from '../../../engine/habits';
import type { LocaleMessages } from '../../../i18n';
import { loadAiSessions } from '../../../platform/aiSessions';
import type {
  CalendarEvent,
  CalendarGroup,
  HabitItem,
  TodoItem,
  WeatherSnapshot,
} from '../../../types';
import { buildDynamicPetMessages } from './petDialogue';
import {
  detectIdentityChange,
  type PetCallScene,
  type PetIdentityChange,
  type PetIdentityMemory,
} from './petIdentity';
import {
  applyPetAction,
  resolvePetCircadianProfile,
  stepPetLife,
  type PetEmotion,
  type PetFoodKind,
  type PetLifeState,
} from './petLife';
import {
  createInitialPetProgressSnapshot,
  type PetCelebrationKind,
  type PetDynamicMessageInput,
  type PetIdentitySnapshot,
  type PetMotionState,
  type PetProgressSnapshot,
  type PetSpeakOptions,
} from './petRuntimeTypes';
import {
  FOCUS_SESSION_CARE_MIN_MS,
  POST_CHAT_ECHO_WINDOW_MS,
  SELF_SNACK_COOLDOWN_MS,
  SELF_SNACK_EMERGENCY_FULLNESS,
  formatTemplate,
  isTypingFlowActive,
  pruneKeyTimestamps,
  shouldSuppressAmbientChatter,
  type PetDanmakuInlineAction,
  type PetMessageEntry,
  type PetSleepDepth,
  type RestMoodStage,
} from './petTypesAndUtils';

export interface UsePetAmbientEffectsParams {
  visible: boolean;
  interactionSuppressed: boolean;
  petName: string;
  userCallName: string;
  todos: TodoItem[];
  habits: HabitItem[];
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  latestWeather: WeatherSnapshot | null;
  t: LocaleMessages;
  tRef: React.RefObject<LocaleMessages>;
  petNameRef: React.RefObject<string>;
  userCallNameRef: React.RefObject<string>;
  visibleRef: React.RefObject<boolean>;
  suppressedRef: React.RefObject<boolean>;
  draggingRef: React.RefObject<boolean>;
  menuOpenRef: React.RefObject<boolean>;
  motionRef: React.RefObject<PetMotionState>;
  botRef: React.RefObject<GrokBotInstance | null>;
  wakePhysicsRef: React.RefObject<(() => void) | null>;
  lifeStateRef: React.RefObject<PetLifeState>;
  emotionRef: React.RefObject<PetEmotion>;
  sleepDepthRef: React.RefObject<PetSleepDepth>;
  manualNapRef: React.RefObject<boolean>;
  groggyRelapseAtRef: React.RefObject<number>;
  grumpyUntilRef: React.RefObject<number>;
  identityMemoryRef: React.RefObject<PetIdentityMemory>;
  identityReadyRef: React.RefObject<boolean>;
  reunionPendingRef: React.RefObject<boolean>;
  lastSelfActionAtRef: React.RefObject<number>;
  lastSelfSnackAtRef: React.RefObject<number>;
  lastUserActivityRef: React.RefObject<number>;
  keyTimestampsRef: React.RefObject<number[]>;
  inTypingFlowRef: React.RefObject<boolean>;
  focusFlowStartedAtRef: React.RefObject<number>;
  commitLifeUpdate: (next: PetLifeState) => PetEmotion;
  emitAmbientBurst: (kind: 'heart' | 'star' | 'note') => void;
  impulseSquash: (targetSx: number, targetSy: number) => void;
  lookTowardCursor: () => void;
  performIdentityReaction: (change: PetIdentityChange) => void;
  pickFreshEntry: (entries: readonly PetMessageEntry[]) => PetMessageEntry | null;
  pickFreshLine: (
    lines: readonly string[],
    vars?: Record<string, string | number>
  ) => string;
  pushDanmaku: (
    text: string,
    prompt?: string,
    durationMs?: number,
    inlineAction?: PetDanmakuInlineAction
  ) => void;
  scheduleIdentitySave: (next: PetIdentityMemory) => void;
  spawnConfetti: (count?: number) => void;
  speakWithPresence: (rawText: string, opts?: PetSpeakOptions) => void;
  syncRestMoodStage: (stage: RestMoodStage, depth?: PetSleepDepth) => void;
  triggerCelebration: (kind: PetCelebrationKind) => void;
  triggerFoodSequence: (
    source: 'feed' | 'self-snack',
    preferredKind?: PetFoodKind
  ) => void;
  triggerPlaySequence: (source: 'play' | 'self-play') => void;
}

export function usePetAmbientEffects({
  visible,
  interactionSuppressed,
  petName,
  userCallName,
  todos,
  habits,
  calendars,
  calendarEvents,
  latestWeather,
  t,
  tRef,
  petNameRef,
  userCallNameRef,
  visibleRef,
  suppressedRef,
  draggingRef,
  menuOpenRef,
  motionRef,
  botRef,
  wakePhysicsRef,
  lifeStateRef,
  emotionRef,
  sleepDepthRef,
  manualNapRef,
  groggyRelapseAtRef,
  grumpyUntilRef,
  identityMemoryRef,
  identityReadyRef,
  reunionPendingRef,
  lastSelfActionAtRef,
  lastSelfSnackAtRef,
  lastUserActivityRef,
  keyTimestampsRef,
  inTypingFlowRef,
  focusFlowStartedAtRef,
  commitLifeUpdate,
  emitAmbientBurst,
  impulseSquash,
  lookTowardCursor,
  performIdentityReaction,
  pickFreshEntry,
  pickFreshLine,
  pushDanmaku,
  scheduleIdentitySave,
  spawnConfetti,
  speakWithPresence,
  syncRestMoodStage,
  triggerCelebration,
  triggerFoodSequence,
  triggerPlaySequence,
}: UsePetAmbientEffectsParams) {
  const [timeBucketTick, setTimeBucketTick] = useState(0);
  useEffect(() => {
    const bump = () => setTimeBucketTick((prev) => prev + 1);
    const timer = window.setInterval(bump, 60 * 1000);
    const onVisibility = () => {
      if (!document.hidden) bump();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const lastDownLineAtRef = useRef(0);
  const lastHungryLineAtRef = useRef(0);
  const lastTiredLineAtRef = useRef(0);
  const lastPlayInviteAtRef = useRef(0);
  const lastFulfilledAtRef = useRef(0);
  const lastFocusBreakAtRef = useRef(0);
  const lastEchoedSessionAtRef = useRef<number>(Date.now());
  const lastAmbientGreetingAtRef = useRef(0);
  const prevVisibleForEchoRef = useRef(visible);
  const initialGreetingDoneRef = useRef(false);
  const prevIdentityRef = useRef<PetIdentitySnapshot>({
    petName,
    userCallName,
  });
  const pendingIdentityChangeRef = useRef<PetIdentityChange | null>(null);
  const mountedAtRef = useRef<number>(performance.now());
  const pendingCelebrationRef = useRef<PetCelebrationKind | null>(null);
  const prevProgressRef = useRef<PetProgressSnapshot>(
    createInitialPetProgressSnapshot()
  );

  const dynamicInputRef = useRef<PetDynamicMessageInput>({
    todos,
    habits,
    calendars,
    calendarEvents,
    latestWeather,
    t,
  });
  dynamicInputRef.current = {
    todos,
    habits,
    calendars,
    calendarEvents,
    latestWeather,
    t,
  };

  const getFreshDynamicMessages = useCallback(() => {
    return buildDynamicPetMessages({
      ...dynamicInputRef.current,
      now: new Date(),
    });
  }, []);

  useEffect(() => {
    const wasVisible = prevVisibleForEchoRef.current;
    prevVisibleForEchoRef.current = visible;
    if (!visible) return;

    const justReturnedFromOverlay = !wasVisible;
    const pending = pendingCelebrationRef.current;
    if (pending) {
      pendingCelebrationRef.current = null;
      const timer = window.setTimeout(() => {
        if (!visibleRef.current || document.hidden || suppressedRef.current) return;
        triggerCelebration(pending);
      }, 450);
      return () => window.clearTimeout(timer);
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        if (cancelled || !visibleRef.current || document.hidden || suppressedRef.current) {
          return;
        }
        if (pendingIdentityChangeRef.current) return;

        if (justReturnedFromOverlay) {
          const sessions = await loadAiSessions();
          if (cancelled || !visibleRef.current) return;
          const latest = sessions[0];
          const nowMs = Date.now();
          if (
            latest &&
            latest.updatedAt > lastEchoedSessionAtRef.current &&
            nowMs - latest.updatedAt <= POST_CHAT_ECHO_WINDOW_MS
          ) {
            lastEchoedSessionAtRef.current = latest.updatedAt;
            grumpyUntilRef.current = 0;
            groggyRelapseAtRef.current = 0;
            if (motionRef.current.restMood !== 'active') {
              syncRestMoodStage('active');
              motionRef.current.sleepAnnounced = false;
            }
            commitLifeUpdate(applyPetAction(lifeStateRef.current, 'chat-echo', nowMs));
            const hasActions = latest.messages
              .slice(-4)
              .some((msg) => Array.isArray(msg.actions) && msg.actions.length > 0);
            lookTowardCursor();
            botRef.current?.setState(hasActions ? 'approving' : 'happy');
            botRef.current?.setExpression('happy', { throughBlink: true });
            botRef.current?.poke('nod');
            emitAmbientBurst(hasActions ? 'star' : 'heart');
            impulseSquash(0.9, 1.11);
            speakWithPresence(
              pickFreshLine(
                hasActions
                  ? tRef.current.aiPetLines.chatActionEcho
                  : tRef.current.aiPetLines.chatEcho
              ),
              {
                durationMs: 4800,
                scene: 'normal',
              }
            );
            return;
          }
        }

        const todayKey = toDateKey(new Date());
        if (
          reunionPendingRef.current &&
          (petNameRef.current !== '' || userCallNameRef.current !== '')
        ) {
          reunionPendingRef.current = false;
          initialGreetingDoneRef.current = true;
          lastAmbientGreetingAtRef.current = performance.now();
          const nowMs = Date.now();
          const updatedMemory: PetIdentityMemory = {
            ...identityMemoryRef.current,
            lastGreetedDate: todayKey,
            lastNameSpokenAt: userCallNameRef.current
              ? nowMs
              : identityMemoryRef.current.lastNameSpokenAt,
          };
          identityMemoryRef.current = updatedMemory;
          scheduleIdentitySave(updatedMemory);
          const reunionText = userCallNameRef.current
            ? formatTemplate(tRef.current.aiPetReunionLine, {
                userName: userCallNameRef.current,
              })
            : formatTemplate(tRef.current.aiPetReunionPetOnlyLine, {
                petName: petNameRef.current,
              });
          lookTowardCursor();
          botRef.current?.setState('excited');
          botRef.current?.poke('bounce');
          emitAmbientBurst('heart');
          impulseSquash(0.88, 1.14);
          pushDanmaku(reunionText, undefined, 5400);
          return;
        }

        const perfNow = performance.now();
        if (
          initialGreetingDoneRef.current &&
          (perfNow - lastAmbientGreetingAtRef.current < 4 * 60 * 1000 ||
            shouldSuppressAmbientChatter({
              emotion: emotionRef.current,
              sleepDepth: sleepDepthRef.current,
              restMood: motionRef.current.restMood,
              inTypingFlow: inTypingFlowRef.current,
            }))
        ) {
          return;
        }

        const { priority, all } = getFreshDynamicMessages();
        const chosen = pickFreshEntry(priority.length > 0 ? priority : all);
        if (chosen) {
          const shouldGreetWithName =
            identityReadyRef.current &&
            !initialGreetingDoneRef.current &&
            identityMemoryRef.current.lastGreetedDate !== todayKey;
          initialGreetingDoneRef.current = true;
          lastAmbientGreetingAtRef.current = perfNow;
          if (shouldGreetWithName) {
            const updatedMemory: PetIdentityMemory = {
              ...identityMemoryRef.current,
              lastGreetedDate: todayKey,
            };
            identityMemoryRef.current = updatedMemory;
            scheduleIdentitySave(updatedMemory);
          }
          speakWithPresence(chosen.text, {
            prompt: chosen.prompt,
            durationMs: 5200,
            scene: shouldGreetWithName ? 'greet' : 'normal',
            bypassCooldown: shouldGreetWithName,
          });
          if (chosen.state) {
            botRef.current?.setState(chosen.state === 'celebrate' ? 'excited' : chosen.state);
          }
          impulseSquash(0.9, 1.12);
          botRef.current?.poke('bounce');
        }
      })();
    }, justReturnedFromOverlay ? 680 : 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    botRef,
    commitLifeUpdate,
    emitAmbientBurst,
    emotionRef,
    getFreshDynamicMessages,
    groggyRelapseAtRef,
    grumpyUntilRef,
    identityMemoryRef,
    identityReadyRef,
    impulseSquash,
    inTypingFlowRef,
    lifeStateRef,
    lookTowardCursor,
    motionRef,
    petNameRef,
    pickFreshEntry,
    pickFreshLine,
    pushDanmaku,
    reunionPendingRef,
    scheduleIdentitySave,
    sleepDepthRef,
    speakWithPresence,
    suppressedRef,
    syncRestMoodStage,
    tRef,
    triggerCelebration,
    userCallNameRef,
    visible,
    visibleRef,
  ]);

  useEffect(() => {
    const prev = prevIdentityRef.current;
    if (prev.petName === petName && prev.userCallName === userCallName) return;
    const change = detectIdentityChange({
      prevPetName: prev.petName,
      prevUserCallName: prev.userCallName,
      nextPetName: petName,
      nextUserCallName: userCallName,
    });
    prevIdentityRef.current = { petName, userCallName };
    if (change.kind === 'none') return;

    const updatedMemory: PetIdentityMemory = {
      ...identityMemoryRef.current,
      lastKnownPetName: petName,
      lastKnownUserCallName: userCallName,
    };
    identityMemoryRef.current = updatedMemory;
    scheduleIdentitySave(updatedMemory);

    if (!visible || suppressedRef.current) {
      pendingIdentityChangeRef.current = change;
      return;
    }
    performIdentityReaction(change);
  }, [
    identityMemoryRef,
    performIdentityReaction,
    petName,
    scheduleIdentitySave,
    suppressedRef,
    userCallName,
    visible,
  ]);

  useEffect(() => {
    if (!visible || interactionSuppressed) return;
    const pending = pendingIdentityChangeRef.current;
    if (!pending) return;
    pendingIdentityChangeRef.current = null;
    const timer = window.setTimeout(() => {
      if (!visibleRef.current || suppressedRef.current) {
        pendingIdentityChangeRef.current = pending;
        return;
      }
      performIdentityReaction(pending);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [
    interactionSuppressed,
    performIdentityReaction,
    suppressedRef,
    visible,
    visibleRef,
  ]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      if (!visibleRef.current || document.hidden || suppressedRef.current) return;
      const perfNow = performance.now();
      const nowMs = Date.now();
      const m = motionRef.current;

      if (inTypingFlowRef.current) {
        keyTimestampsRef.current = pruneKeyTimestamps(keyTimestampsRef.current, perfNow);
        if (!isTypingFlowActive(keyTimestampsRef.current, perfNow)) {
          inTypingFlowRef.current = false;
          const focusedMs =
            focusFlowStartedAtRef.current > 0
              ? perfNow - focusFlowStartedAtRef.current
              : 0;
          focusFlowStartedAtRef.current = 0;
          if (
            m.restMood !== 'sleeping' &&
            focusedMs >= FOCUS_SESSION_CARE_MIN_MS &&
            perfNow - lastFocusBreakAtRef.current > 10 * 60 * 1000
          ) {
            lastFocusBreakAtRef.current = perfNow;
            lookTowardCursor();
            botRef.current?.setState('happy');
            botRef.current?.poke('nod');
            speakWithPresence(pickFreshLine(tRef.current.aiPetLines.focusBreak), {
              durationMs: 5000,
              scene: 'comfort',
            });
          } else if (
            m.restMood === 'active' &&
            emotionRef.current !== 'down' &&
            emotionRef.current !== 'grumpy'
          ) {
            botRef.current?.setState('idle');
          }
        }
      }

      const sleeping = m.restMood === 'sleeping';
      const circadian = resolvePetCircadianProfile(new Date(nowMs));
      const isIdleLong = perfNow - lastUserActivityRef.current > 150_000;
      const stepped = stepPetLife(lifeStateRef.current, nowMs, {
        isSleeping: sleeping,
        isIdleLong,
      });
      const nextEmotion = commitLifeUpdate(stepped);

      if (draggingRef.current || menuOpenRef.current) return;

      if (
        !sleeping &&
        groggyRelapseAtRef.current > 0 &&
        perfNow >= groggyRelapseAtRef.current
      ) {
        groggyRelapseAtRef.current = 0;
        if (circadian.allowAutoDeepSleep || manualNapRef.current) {
          syncRestMoodStage('sleeping', 'deep-sleep');
          m.sleepAnnounced = true;
          m.mode = 'rest';
          m.modeStart = perfNow;
          m.restGlances = [];
          m.morphPlayUntil = 0;
          botRef.current?.setGaze(null);
          botRef.current?.setState('sleeping');
          wakePhysicsRef.current?.();
          return;
        }
      }

      if (
        sleeping &&
        (stepped.energy >= circadian.napFullEnergy ||
          (stepped.fullness < 26 && stepped.energy >= 68))
      ) {
        syncRestMoodStage('active');
        m.sleepAnnounced = false;
        m.mode = 'rest';
        m.modeStart = perfNow;
        m.modeUntil = perfNow + 4400;
        botRef.current?.setState('waking');
        botRef.current?.setExpression('happy', { throughBlink: true });
        botRef.current?.poke('bounce');
        emitAmbientBurst('star');
        if (stepped.fullness < 26) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.hungry), {
            durationMs: 4800,
            scene: 'selfAction',
            inlineAction: {
              kind: 'feed',
              label: tRef.current.aiPetChipFeed,
            },
          });
        } else {
          speakWithPresence(
            pickFreshLine(
              circadian.phase === 'lateNight'
                ? tRef.current.aiPetLines.napFull
                : tRef.current.aiPetLines.daytimeWakeUp
            ),
            {
              durationMs: 4200,
              scene: 'selfAction',
            }
          );
        }
        wakePhysicsRef.current?.();
        return;
      }

      if (!sleeping && stepped.energy < 26 && m.restMood !== 'sleeping') {
        const nextDepth: PetSleepDepth = circadian.allowAutoDeepSleep
          ? 'deep-sleep'
          : 'light-nap';
        syncRestMoodStage('sleeping', nextDepth);
        m.sleepAnnounced = true;
        m.mode = 'rest';
        m.modeStart = perfNow;
        m.restGlances = [];
        m.morphPlayUntil = 0;
        botRef.current?.setGaze(null);
        botRef.current?.setState('sleeping');
        const tiredPool = circadian.allowAutoDeepSleep
          ? tRef.current.aiPetLines.lateNightSleep
          : circadian.phase === 'midday'
          ? tRef.current.aiPetLines.middayNap
          : tRef.current.aiPetLines.sleepy;
        speakWithPresence(pickFreshLine(tiredPool), {
          durationMs: 4200,
          scene: circadian.allowAutoDeepSleep ? 'lateNight' : 'selfAction',
        });
        wakePhysicsRef.current?.();
        return;
      }

      if (sleeping || inTypingFlowRef.current) return;

      if (nextEmotion === 'grumpy') {
        botRef.current?.setState('angry');
        return;
      }

      if (nextEmotion === 'down') {
        botRef.current?.setState(Math.random() < 0.65 ? 'sad' : 'blocked');
        if (perfNow - lastDownLineAtRef.current > 70_000) {
          lastDownLineAtRef.current = perfNow;
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.sadDown), {
            durationMs: 5000,
            scene: 'down',
            inlineAction: {
              kind: 'comfort',
              label: tRef.current.aiPetChipComfort,
            },
          });
        }
        return;
      }

      if (nextEmotion === 'tired') {
        botRef.current?.setState('drowsy');
        if (perfNow - lastTiredLineAtRef.current > 75_000) {
          lastTiredLineAtRef.current = perfNow;
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.tiredSigh), {
            durationMs: 5000,
            scene: 'selfAction',
            inlineAction: {
              kind: 'nap',
              label: tRef.current.aiPetChipNap,
            },
          });
        }
        return;
      }

      if (
        stepped.fullness < SELF_SNACK_EMERGENCY_FULLNESS &&
        perfNow - lastSelfSnackAtRef.current > SELF_SNACK_COOLDOWN_MS &&
        perfNow - lastHungryLineAtRef.current > 45_000
      ) {
        triggerFoodSequence('self-snack');
        return;
      }

      if (stepped.fullness < 45 && perfNow - lastHungryLineAtRef.current > 68_000) {
        lastHungryLineAtRef.current = perfNow;
        lookTowardCursor();
        botRef.current?.setState('confused');
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.hungry), {
          durationMs: 5000,
          scene: 'selfAction',
          inlineAction: {
            kind: 'feed',
            label: tRef.current.aiPetChipFeed,
          },
        });
        return;
      }

      if (
        (nextEmotion === 'happy' || nextEmotion === 'fulfilled') &&
        stepped.energy >= 72 &&
        perfNow - lastPlayInviteAtRef.current > 115_000 &&
        perfNow - lastSelfActionAtRef.current > 50_000 &&
        Math.random() < 0.26
      ) {
        lastPlayInviteAtRef.current = perfNow;
        lookTowardCursor();
        botRef.current?.setState('playful');
        botRef.current?.poke('bounce');
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.playInvite), {
          durationMs: 5000,
          scene: 'play',
          inlineAction: {
            kind: 'play',
            label: tRef.current.aiPetChipPlay,
          },
        });
        return;
      }

      if (
        perfNow - lastSelfActionAtRef.current > 54_000 &&
        stepped.energy >= 50 &&
        stepped.fullness >= 48 &&
        stepped.mood >= 48 &&
        Math.random() < 0.34
      ) {
        triggerPlaySequence('self-play');
        return;
      }

      if (nextEmotion === 'fulfilled' && perfNow - lastFulfilledAtRef.current > 68_000) {
        lastFulfilledAtRef.current = perfNow;
        emitAmbientBurst(Math.random() < 0.5 ? 'note' : 'star');
        botRef.current?.setState(Math.random() < 0.5 ? 'proud' : 'finished');
        if (Math.random() < 0.45) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.fulfilled), {
            durationMs: 4400,
            scene: 'celebrate',
          });
        }
      }
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [
    botRef,
    commitLifeUpdate,
    draggingRef,
    emitAmbientBurst,
    emotionRef,
    focusFlowStartedAtRef,
    groggyRelapseAtRef,
    inTypingFlowRef,
    keyTimestampsRef,
    lastSelfActionAtRef,
    lastSelfSnackAtRef,
    lastUserActivityRef,
    lifeStateRef,
    lookTowardCursor,
    manualNapRef,
    menuOpenRef,
    motionRef,
    pickFreshLine,
    speakWithPresence,
    suppressedRef,
    syncRestMoodStage,
    tRef,
    triggerFoodSequence,
    triggerPlaySequence,
    visible,
    visibleRef,
    wakePhysicsRef,
  ]);

  useEffect(() => {
    if (!visible) return;
    let timerId = 0;

    const scheduleNext = () => {
      const delay = 28000 + Math.random() * 16000;
      timerId = window.setTimeout(() => {
        if (
          visibleRef.current &&
          !document.hidden &&
          !suppressedRef.current &&
          !draggingRef.current &&
          !menuOpenRef.current &&
          !shouldSuppressAmbientChatter({
            emotion: emotionRef.current,
            sleepDepth: sleepDepthRef.current,
            restMood: motionRef.current.restMood,
            inTypingFlow: inTypingFlowRef.current,
          })
        ) {
          const { all } = getFreshDynamicMessages();
          const chosen = pickFreshEntry(all);
          if (chosen) {
            const hour = new Date().getHours();
            const ambientScene: PetCallScene =
              hour >= 22 || hour < 5
                ? 'lateNight'
                : chosen.state === 'celebrate'
                ? 'celebrate'
                : 'normal';
            speakWithPresence(chosen.text, {
              prompt: chosen.prompt,
              durationMs: 5600,
              scene: ambientScene,
            });
            if (chosen.state) {
              const safeState = chosen.state === 'celebrate' ? 'excited' : chosen.state;
              botRef.current?.setState(safeState);
              if (
                safeState === 'excited' ||
                safeState === 'proud' ||
                safeState === 'laughing'
              ) {
                spawnConfetti(12);
                impulseSquash(0.89, 1.13);
              }
            }
            if (Math.random() < 0.52) {
              botRef.current?.poke('nod');
            } else {
              botRef.current?.blink();
            }
          }
        }
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => window.clearTimeout(timerId);
  }, [
    botRef,
    draggingRef,
    emotionRef,
    getFreshDynamicMessages,
    impulseSquash,
    inTypingFlowRef,
    menuOpenRef,
    motionRef,
    pickFreshEntry,
    sleepDepthRef,
    spawnConfetti,
    speakWithPresence,
    suppressedRef,
    visible,
    visibleRef,
  ]);

  useEffect(() => {
    const todayKey = toDateKey(new Date());
    const topLevelTodos = todos.filter((item) => !item.parentId);
    const completedTodos = topLevelTodos.filter((item) =>
      Boolean(item.dateCompleted)
    ).length;
    const pendingTopTodos = topLevelTodos.length - completedTodos;
    const scheduledTodayHabits = habits.filter((h) =>
      isHabitScheduledToday(h, new Date())
    );
    const completedHabitsToday = scheduledTodayHabits.filter((h) =>
      (h.completedDates ?? []).includes(todayKey)
    ).length;
    const pendingHabitsToday = scheduledTodayHabits.length - completedHabitsToday;

    const prev = prevProgressRef.current;
    prevProgressRef.current = {
      ready: true,
      completedTodos,
      pendingTopTodos,
      completedHabitsToday,
      pendingHabitsToday,
    };

    if (
      !prev.ready ||
      document.hidden ||
      performance.now() - mountedAtRef.current < 1500
    ) {
      return;
    }

    const todoDelta = completedTodos - prev.completedTodos;
    const habitDelta = completedHabitsToday - prev.completedHabitsToday;
    let celebration: PetCelebrationKind | null = null;
    if (todoDelta >= 1 && todoDelta <= 2) {
      celebration =
        topLevelTodos.length > 0 && pendingTopTodos === 0 ? 'allTodos' : 'todo';
    } else if (habitDelta >= 1 && habitDelta <= 2) {
      celebration =
        scheduledTodayHabits.length > 0 && pendingHabitsToday === 0
          ? 'allHabits'
          : 'habit';
    }
    if (!celebration) return;

    if (!visibleRef.current || suppressedRef.current) {
      pendingCelebrationRef.current = celebration;
      return;
    }
    triggerCelebration(celebration);
  }, [habits, suppressedRef, todos, triggerCelebration, visibleRef]);

  return {
    timeBucketTick,
  };
}
