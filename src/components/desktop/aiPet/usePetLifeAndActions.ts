import { useCallback, useEffect, useRef, useState } from 'react';
import type { GrokBotInstance } from '../../../engine/grokBotEngine';
import type { LocaleMessages } from '../../../i18n';
import {
  REUNION_GAP_MS,
  buildIdentityReactionLine,
  loadPetIdentityMemory,
  personalizePetLine,
  savePetIdentityMemory,
  type PetIdentityChange,
  type PetIdentityMemory,
} from './petIdentity';
import {
  applyPetAction,
  applyPetFood,
  canAcceptFeed,
  canAcceptPlay,
  createDefaultPetLifeState,
  derivePetEmotion,
  isGroggyWakeUp,
  loadPetLifeState,
  pickBestPetFood,
  resolvePetCircadianProfile,
  savePetLifeState,
  type PetEmotion,
  type PetFoodKind,
  type PetLifeAction,
  type PetLifeState,
} from './petLife';
import type {
  PetCelebrationKind,
  PetMotionState,
  PetSpeakOptions,
} from './petRuntimeTypes';
import type {
  PetDanmakuInlineAction,
  PetFoodFlight,
  PetSleepDepth,
  RestMoodStage,
} from './petTypesAndUtils';

export interface UsePetLifeAndActionsParams {
  reducedMotion: boolean;
  tRef: React.RefObject<LocaleMessages>;
  petNameRef: React.RefObject<string>;
  userCallNameRef: React.RefObject<string>;
  isEnRef: React.RefObject<boolean>;
  visibleRef: React.RefObject<boolean>;
  draggingRef: React.RefObject<boolean>;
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
  stateSeqRef: React.RefObject<number>;
  lookTowardCursor: () => void;
  impulseSquash: (targetSx: number, targetSy: number) => void;
  scheduleTransient: (fn: () => void, delayMs: number) => number;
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
  spawnConfetti: (count?: number) => void;
  emitAmbientBurst: (kind: 'heart' | 'star' | 'note') => void;
}

export function usePetLifeAndActions({
  reducedMotion,
  tRef,
  petNameRef,
  userCallNameRef,
  isEnRef,
  visibleRef,
  draggingRef,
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
  stateSeqRef,
  lookTowardCursor,
  impulseSquash,
  scheduleTransient,
  pickFreshLine,
  pushDanmaku,
  spawnConfetti,
  emitAmbientBurst,
}: UsePetLifeAndActionsParams) {
  const [petEmotion, setPetEmotion] = useState<PetEmotion>(() =>
    derivePetEmotion(createDefaultPetLifeState())
  );
  const [lifeSnapshot, setLifeSnapshot] = useState<PetLifeState>(() =>
    createDefaultPetLifeState()
  );
  const [restMoodUi, setRestMoodUi] = useState<RestMoodStage>('active');
  const [isSleepingUi, setIsSleepingUi] = useState(false);
  const [juggling, setJuggling] = useState(false);
  const [foodFlight, setFoodFlight] = useState<PetFoodFlight | null>(null);

  const foodSeqRef = useRef(0);
  const lifeSaveTimerRef = useRef<number | null>(null);
  const identitySaveTimerRef = useRef<number | null>(null);

  const scheduleIdentitySave = useCallback((next: PetIdentityMemory) => {
    if (identitySaveTimerRef.current !== null) {
      window.clearTimeout(identitySaveTimerRef.current);
    }
    identitySaveTimerRef.current = window.setTimeout(() => {
      identitySaveTimerRef.current = null;
      void savePetIdentityMemory(next);
    }, 600);
  }, []);

  const speakWithPresence = useCallback(
    (rawText: string, opts?: PetSpeakOptions) => {
      if (!rawText.trim()) return;
      const nowMs = Date.now();
      const result = personalizePetLine({
        text: rawText,
        petName: petNameRef.current,
        userCallName: userCallNameRef.current,
        isEn: isEnRef.current,
        scene: opts?.scene ?? 'normal',
        lastNameSpokenAt: identityMemoryRef.current.lastNameSpokenAt,
        nowMs,
        bypassCooldown: opts?.bypassCooldown,
      });
      if (result.spokeUserName) {
        const updatedMemory: PetIdentityMemory = {
          ...identityMemoryRef.current,
          lastNameSpokenAt: nowMs,
        };
        identityMemoryRef.current = updatedMemory;
        scheduleIdentitySave(updatedMemory);
        const bot = botRef.current;
        if (bot && motionRef.current.restMood !== 'sleeping') {
          lookTowardCursor();
          bot.poke('nod');
        }
        if (!reducedMotion && visibleRef.current) {
          scheduleTransient(() => {
            if (!visibleRef.current) return;
            pushDanmaku(result.text, opts?.prompt, opts?.durationMs, opts?.inlineAction);
          }, 200);
          return;
        }
      }
      pushDanmaku(result.text, opts?.prompt, opts?.durationMs, opts?.inlineAction);
    },
    [
      botRef,
      identityMemoryRef,
      isEnRef,
      lookTowardCursor,
      motionRef,
      petNameRef,
      pushDanmaku,
      reducedMotion,
      scheduleIdentitySave,
      scheduleTransient,
      userCallNameRef,
      visibleRef,
    ]
  );

  const syncRestMoodStage = useCallback(
    (stage: RestMoodStage, depth?: PetSleepDepth) => {
      motionRef.current.restMood = stage;
      setRestMoodUi(stage);
      if (stage === 'sleeping') {
        sleepDepthRef.current = depth ?? 'light-nap';
        setIsSleepingUi(true);
      } else {
        sleepDepthRef.current = 'none';
        manualNapRef.current = false;
        setIsSleepingUi(false);
      }
    },
    [manualNapRef, motionRef, sleepDepthRef]
  );

  const performIdentityReaction = useCallback(
    (change: PetIdentityChange) => {
      if (change.kind === 'none') return;
      const line = buildIdentityReactionLine(change, tRef.current);
      if (!line) return;

      const nowPerf = performance.now();
      lastUserActivityRef.current = nowPerf;
      grumpyUntilRef.current = 0;
      groggyRelapseAtRef.current = 0;
      const m = motionRef.current;
      if (m.restMood !== 'active') {
        syncRestMoodStage('active');
        m.sleepAnnounced = false;
      }
      m.mode = 'rest';
      m.modeStart = nowPerf;
      m.modeUntil = nowPerf + 4800;
      m.morphPlayUntil = nowPerf + 1800;
      stateSeqRef.current += 1;

      const nowMs = Date.now();
      const updatedMemory: PetIdentityMemory = {
        ...identityMemoryRef.current,
        lastKnownPetName: petNameRef.current,
        lastKnownUserCallName: userCallNameRef.current,
        lastNameSpokenAt:
          change.kind === 'user-named' || change.kind === 'user-renamed'
            ? nowMs
            : identityMemoryRef.current.lastNameSpokenAt,
      };
      identityMemoryRef.current = updatedMemory;
      scheduleIdentitySave(updatedMemory);

      const bot = botRef.current;
      if (change.kind === 'pet-named' || change.kind === 'pet-renamed') {
        bot?.setState('curious');
        impulseSquash(0.92, 1.09);
        scheduleTransient(() => {
          if (!visibleRef.current) return;
          botRef.current?.setState('excited');
          botRef.current?.setExpression('happy', { throughBlink: true });
          botRef.current?.poke('bounce');
          emitAmbientBurst('star');
          pushDanmaku(line, undefined, 5000);
        }, reducedMotion ? 0 : 220);
        return;
      }

      if (change.kind === 'user-named' || change.kind === 'user-renamed') {
        lookTowardCursor();
        bot?.setState('happy');
        bot?.setExpression('happy', { throughBlink: true });
        bot?.poke('nod');
        emitAmbientBurst('heart');
        impulseSquash(0.91, 1.1);
        scheduleTransient(() => {
          if (!visibleRef.current) return;
          pushDanmaku(line, undefined, 4800);
        }, reducedMotion ? 0 : 200);
        return;
      }

      bot?.setState('curious');
      bot?.poke('nod');
      pushDanmaku(line, undefined, 4400);
    },
    [
      botRef,
      emitAmbientBurst,
      groggyRelapseAtRef,
      grumpyUntilRef,
      identityMemoryRef,
      impulseSquash,
      lastUserActivityRef,
      lookTowardCursor,
      motionRef,
      petNameRef,
      pushDanmaku,
      reducedMotion,
      scheduleIdentitySave,
      scheduleTransient,
      stateSeqRef,
      syncRestMoodStage,
      tRef,
      userCallNameRef,
      visibleRef,
    ]
  );

  const scheduleLifeSave = useCallback((next: PetLifeState) => {
    if (lifeSaveTimerRef.current !== null) {
      window.clearTimeout(lifeSaveTimerRef.current);
    }
    lifeSaveTimerRef.current = window.setTimeout(() => {
      lifeSaveTimerRef.current = null;
      void savePetLifeState(next);
    }, 1200);
  }, []);

  const commitLifeUpdate = useCallback(
    (next: PetLifeState) => {
      lifeStateRef.current = next;
      setLifeSnapshot(next);
      const perfNow = performance.now();
      const derived =
        grumpyUntilRef.current > perfNow ? 'grumpy' : derivePetEmotion(next);
      emotionRef.current = derived;
      setPetEmotion(derived);
      scheduleLifeSave(next);
      return derived;
    },
    [emotionRef, grumpyUntilRef, lifeStateRef, scheduleLifeSave]
  );

  useEffect(() => {
    let active = true;
    void Promise.all([loadPetLifeState(), loadPetIdentityMemory()]).then(
      ([loadedLife, loadedIdentity]) => {
        if (!active) return;
        const prevInteractionAt = loadedLife.lastInteractionAt;
        if (
          Date.now() - prevInteractionAt >= REUNION_GAP_MS &&
          (petNameRef.current !== '' || userCallNameRef.current !== '')
        ) {
          reunionPendingRef.current = true;
        }
        lifeStateRef.current = loadedLife;
        setLifeSnapshot(loadedLife);
        const derived = derivePetEmotion(loadedLife);
        emotionRef.current = derived;
        setPetEmotion(derived);

        identityMemoryRef.current = {
          ...loadedIdentity,
          lastKnownPetName: petNameRef.current,
          lastKnownUserCallName: userCallNameRef.current,
        };
        identityReadyRef.current = true;
      }
    );
    return () => {
      active = false;
      if (lifeSaveTimerRef.current !== null) {
        window.clearTimeout(lifeSaveTimerRef.current);
        lifeSaveTimerRef.current = null;
        void savePetLifeState(lifeStateRef.current);
      }
      if (identitySaveTimerRef.current !== null) {
        window.clearTimeout(identitySaveTimerRef.current);
        identitySaveTimerRef.current = null;
        void savePetIdentityMemory(identityMemoryRef.current);
      }
    };
  }, [
    emotionRef,
    identityMemoryRef,
    identityReadyRef,
    lifeStateRef,
    petNameRef,
    reunionPendingRef,
    userCallNameRef,
  ]);

  const triggerFoodSequence = useCallback(
    (source: 'feed' | 'self-snack', preferredKind?: PetFoodKind) => {
      const nowPerf = performance.now();
      if (source === 'feed' && !canAcceptFeed(lifeStateRef.current)) {
        lastUserActivityRef.current = nowPerf;
        groggyRelapseAtRef.current = 0;
        if (motionRef.current.restMood === 'sleeping') {
          syncRestMoodStage('active');
          motionRef.current.sleepAnnounced = false;
        }
        impulseSquash(1.12, 0.9);
        const bot = botRef.current;
        if (bot) {
          lookTowardCursor();
          bot.setState('shy');
          bot.setExpression('happy', { throughBlink: true });
          bot.poke('nod');
        }
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.stuffed), {
          durationMs: 4000,
          scene: 'fed',
        });
        wakePhysicsRef.current?.();
        return;
      }

      lastSelfActionAtRef.current = nowPerf;
      if (source === 'self-snack') {
        lastSelfSnackAtRef.current = nowPerf;
      }
      if (source === 'feed') {
        lastUserActivityRef.current = nowPerf;
        grumpyUntilRef.current = 0;
        groggyRelapseAtRef.current = 0;
      }
      const m = motionRef.current;
      if (m.restMood === 'sleeping' || m.restMood === 'drowsy') {
        syncRestMoodStage('active');
        m.sleepAnnounced = false;
      }
      m.mode = 'rest';
      m.modeStart = nowPerf;
      m.modeUntil = nowPerf + 5600;
      m.morphPlayUntil = nowPerf + 2200;
      stateSeqRef.current += 1;

      const kind = preferredKind ?? pickBestPetFood(lifeStateRef.current);
      const id = ++foodSeqRef.current;
      const fromLeft = Math.random() < 0.5;
      setFoodFlight({ id, kind, fromLeft });

      const bot = botRef.current;
      if (bot) {
        if (source === 'feed') {
          lookTowardCursor();
        }
        bot.setState('receiving');
        bot.setExpression('happy', { throughBlink: true });
      }
      impulseSquash(0.92, 1.09);

      scheduleTransient(() => {
        if (!visibleRef.current) return;
        const nextLife =
          source === 'feed'
            ? applyPetFood(lifeStateRef.current, kind)
            : applyPetAction(lifeStateRef.current, 'self-snack');
        commitLifeUpdate(nextLife);
        impulseSquash(1.13, 0.88);
        botRef.current?.poke('bounce');
        emitAmbientBurst(source === 'feed' ? 'heart' : 'star');
        speakWithPresence(
          pickFreshLine(
            source === 'feed'
              ? tRef.current.aiPetLines.fed
              : tRef.current.aiPetLines.selfSnack
          ),
          {
            durationMs: 4200,
            scene: source === 'feed' ? 'fed' : 'selfAction',
          }
        );
      }, 620);

      scheduleTransient(() => {
        setFoodFlight((prev) => (prev?.id === id ? null : prev));
      }, 900);

      scheduleTransient(() => {
        if (
          visibleRef.current &&
          !draggingRef.current &&
          motionRef.current.restMood === 'active'
        ) {
          botRef.current?.setState(source === 'feed' ? 'proud' : 'happy');
        }
      }, 1900);
      wakePhysicsRef.current?.();
    },
    [
      botRef,
      commitLifeUpdate,
      draggingRef,
      emitAmbientBurst,
      groggyRelapseAtRef,
      grumpyUntilRef,
      impulseSquash,
      lastSelfActionAtRef,
      lastSelfSnackAtRef,
      lastUserActivityRef,
      lifeStateRef,
      lookTowardCursor,
      motionRef,
      pickFreshLine,
      scheduleTransient,
      speakWithPresence,
      stateSeqRef,
      syncRestMoodStage,
      tRef,
      visibleRef,
      wakePhysicsRef,
    ]
  );

  const triggerPlaySequence = useCallback(
    (source: 'play' | 'self-play') => {
      const nowPerf = performance.now();
      if (source === 'play') {
        lastUserActivityRef.current = nowPerf;
        const gate = canAcceptPlay(lifeStateRef.current);
        if (!gate.ok) {
          impulseSquash(1.09, 0.92);
          const bot = botRef.current;
          if (gate.reason === 'tired') {
            bot?.setState('drowsy');
            bot?.setExpression('sleepy', { throughBlink: true });
            speakWithPresence(pickFreshLine(tRef.current.aiPetLines.tooTiredToPlay), {
              durationMs: 4600,
              scene: 'selfAction',
              inlineAction: {
                kind: 'nap',
                label: tRef.current.aiPetChipNap,
              },
            });
          } else {
            bot?.setState('confused');
            bot?.setExpression('sad', { throughBlink: true });
            speakWithPresence(pickFreshLine(tRef.current.aiPetLines.tooHungryToPlay), {
              durationMs: 4600,
              scene: 'selfAction',
              inlineAction: {
                kind: 'feed',
                label: tRef.current.aiPetChipFeed,
              },
            });
          }
          wakePhysicsRef.current?.();
          return;
        }
        grumpyUntilRef.current = 0;
        groggyRelapseAtRef.current = 0;
      }

      lastSelfActionAtRef.current = nowPerf;
      const m = motionRef.current;
      if (m.restMood === 'sleeping' || m.restMood === 'drowsy') {
        syncRestMoodStage('active');
        m.sleepAnnounced = false;
      }
      m.mode = 'rest';
      m.modeStart = nowPerf;
      m.modeUntil = nowPerf + 5400;
      m.morphPlayUntil = nowPerf + 2400;
      stateSeqRef.current += 1;

      setJuggling(true);
      scheduleTransient(() => setJuggling(false), 2350);

      commitLifeUpdate(applyPetAction(lifeStateRef.current, source));
      emitAmbientBurst('note');
      if (source === 'play') {
        spawnConfetti(10);
      }
      impulseSquash(0.89, 1.13);
      const bot = botRef.current;
      if (bot) {
        if (source === 'play') {
          lookTowardCursor();
        }
        bot.setState(Math.random() < 0.5 ? 'bouncing' : 'orbit');
        bot.poke('bounce');
      }
      if (source === 'play' || Math.random() < 0.45) {
        speakWithPresence(
          pickFreshLine(
            source === 'play'
              ? tRef.current.aiPetLines.playTogether
              : tRef.current.aiPetLines.selfPlay
          ),
          {
            durationMs: 4200,
            scene: source === 'play' ? 'play' : 'selfAction',
          }
        );
      }
      wakePhysicsRef.current?.();
    },
    [
      botRef,
      commitLifeUpdate,
      emitAmbientBurst,
      groggyRelapseAtRef,
      grumpyUntilRef,
      impulseSquash,
      lastSelfActionAtRef,
      lastUserActivityRef,
      lifeStateRef,
      lookTowardCursor,
      motionRef,
      pickFreshLine,
      scheduleTransient,
      spawnConfetti,
      speakWithPresence,
      stateSeqRef,
      syncRestMoodStage,
      tRef,
      wakePhysicsRef,
    ]
  );

  const triggerNapSequence = useCallback(() => {
    const nowPerf = performance.now();
    const circadian = resolvePetCircadianProfile(new Date());
    lastUserActivityRef.current = nowPerf;
    grumpyUntilRef.current = 0;
    groggyRelapseAtRef.current = 0;
    const m = motionRef.current;
    syncRestMoodStage('sleeping', 'deep-sleep');
    manualNapRef.current = true;
    m.sleepAnnounced = true;
    m.mode = 'rest';
    m.modeStart = nowPerf;
    m.modeUntil = nowPerf + 12000;
    m.restGlances = [];
    m.morphPlayUntil = 0;
    m.peekSide = null;
    stateSeqRef.current += 1;

    commitLifeUpdate(applyPetAction(lifeStateRef.current, 'nap'));
    impulseSquash(1.09, 0.92);
    const bot = botRef.current;
    if (bot) {
      bot.setGaze(null);
      bot.setExpression('sleepy', { throughBlink: true });
      bot.setState('sleeping');
    }
    const napPool =
      circadian.phase === 'midday'
        ? tRef.current.aiPetLines.middayNap
        : circadian.phase === 'lateNight'
        ? tRef.current.aiPetLines.lateNightSleep
        : tRef.current.aiPetLines.napStart;
    speakWithPresence(pickFreshLine(napPool), {
      durationMs: 4200,
      scene: circadian.phase === 'lateNight' ? 'lateNight' : 'selfAction',
    });
    wakePhysicsRef.current?.();
  }, [
    botRef,
    commitLifeUpdate,
    groggyRelapseAtRef,
    grumpyUntilRef,
    impulseSquash,
    lastUserActivityRef,
    lifeStateRef,
    manualNapRef,
    motionRef,
    pickFreshLine,
    speakWithPresence,
    stateSeqRef,
    syncRestMoodStage,
    tRef,
    wakePhysicsRef,
  ]);

  const triggerManualWake = useCallback(() => {
    const nowPerf = performance.now();
    const circadian = resolvePetCircadianProfile(new Date());
    lastUserActivityRef.current = nowPerf;
    const m = motionRef.current;
    const groggy =
      sleepDepthRef.current === 'deep-sleep' &&
      isGroggyWakeUp(lifeStateRef.current) &&
      (circadian.allowAutoDeepSleep || manualNapRef.current);

    m.sleepAnnounced = false;
    m.mode = 'rest';
    m.modeStart = nowPerf;
    m.restGlances = [];
    m.morphPlayUntil = 0;
    stateSeqRef.current += 1;

    if (groggy) {
      syncRestMoodStage('drowsy');
      m.modeUntil = nowPerf + 8000;
      groggyRelapseAtRef.current = nowPerf + 25_000;
      impulseSquash(1.06, 0.95);
      const bot = botRef.current;
      if (bot) {
        bot.setState('drowsy');
        bot.setExpression('sleepy', { throughBlink: true });
      }
      speakWithPresence(pickFreshLine(tRef.current.aiPetLines.groggyWake), {
        durationMs: 4800,
        scene: 'selfAction',
        inlineAction: {
          kind: 'nap',
          label: tRef.current.aiPetChipNap,
        },
      });
    } else {
      syncRestMoodStage('active');
      groggyRelapseAtRef.current = 0;
      m.modeUntil = nowPerf + 4200;
      impulseSquash(0.88, 1.14);
      const bot = botRef.current;
      if (bot) {
        lookTowardCursor();
        bot.setState('waking');
        bot.setExpression('happy', { throughBlink: true });
        bot.poke('bounce');
      }
      const wakePool =
        circadian.phase === 'lateNight'
          ? tRef.current.aiPetLines.wakeUp
          : tRef.current.aiPetLines.daytimeWakeUp;
      speakWithPresence(pickFreshLine(wakePool), {
        durationMs: 3800,
        scene: 'normal',
      });
    }
    wakePhysicsRef.current?.();
  }, [
    botRef,
    groggyRelapseAtRef,
    impulseSquash,
    lastUserActivityRef,
    lifeStateRef,
    lookTowardCursor,
    manualNapRef,
    motionRef,
    pickFreshLine,
    sleepDepthRef,
    speakWithPresence,
    stateSeqRef,
    syncRestMoodStage,
    tRef,
    wakePhysicsRef,
  ]);

  const triggerComfortSequence = useCallback(() => {
    const nowPerf = performance.now();
    lastUserActivityRef.current = nowPerf;
    const wasDown = emotionRef.current === 'down' || emotionRef.current === 'grumpy';
    grumpyUntilRef.current = 0;
    groggyRelapseAtRef.current = 0;
    const m = motionRef.current;
    syncRestMoodStage('active');
    m.sleepAnnounced = false;
    m.morphPlayUntil = nowPerf + 1800;
    stateSeqRef.current += 1;

    const nextEmotion = commitLifeUpdate(applyPetAction(lifeStateRef.current, 'comfort'));
    const recoveredFromDown = wasDown && nextEmotion !== 'down' && nextEmotion !== 'grumpy';
    const stillHungry = nextEmotion === 'hungry';
    emitAmbientBurst(recoveredFromDown ? 'heart' : stillHungry ? 'star' : 'heart');
    spawnConfetti(recoveredFromDown ? 12 : stillHungry ? 6 : 10);
    impulseSquash(0.86, 1.15);
    const bot = botRef.current;
    if (bot) {
      lookTowardCursor();
      bot.setState(
        stillHungry
          ? 'confused'
          : recoveredFromDown
          ? 'happy'
          : nextEmotion === 'down'
          ? 'sad'
          : 'laughing'
      );
      bot.setExpression(nextEmotion === 'down' ? 'sad' : 'happy', { throughBlink: true });
      bot.poke('bounce');
    }
    const linePool =
      stillHungry
        ? tRef.current.aiPetLines.hungry
        : recoveredFromDown
        ? tRef.current.aiPetLines.comforted
        : nextEmotion === 'down'
        ? tRef.current.aiPetLines.sadDown
        : tRef.current.aiPetLines.longPress;
    speakWithPresence(pickFreshLine(linePool), {
      durationMs: 4400,
      scene: stillHungry ? 'selfAction' : nextEmotion === 'down' ? 'down' : 'comfort',
      inlineAction: stillHungry
        ? { kind: 'feed', label: tRef.current.aiPetChipFeed }
        : undefined,
    });
  }, [
    botRef,
    commitLifeUpdate,
    emitAmbientBurst,
    emotionRef,
    groggyRelapseAtRef,
    grumpyUntilRef,
    impulseSquash,
    lastUserActivityRef,
    lifeStateRef,
    lookTowardCursor,
    motionRef,
    pickFreshLine,
    spawnConfetti,
    speakWithPresence,
    stateSeqRef,
    syncRestMoodStage,
    tRef,
  ]);

  const triggerCelebration = useCallback(
    (kind: PetCelebrationKind) => {
      const now = performance.now();
      lastUserActivityRef.current = now;
      grumpyUntilRef.current = 0;
      groggyRelapseAtRef.current = 0;
      const m = motionRef.current;
      if (m.restMood !== 'active') {
        syncRestMoodStage('active');
        m.sleepAnnounced = false;
      }
      m.morphPlayUntil = now + 2200;
      stateSeqRef.current += 1;

      const lifeAction: PetLifeAction =
        kind === 'allTodos'
          ? 'all-tasks-done'
          : kind === 'todo'
          ? 'task-done'
          : kind === 'allHabits'
          ? 'all-habits-done'
          : 'habit-done';
      commitLifeUpdate(applyPetAction(lifeStateRef.current, lifeAction));
      emitAmbientBurst(kind === 'allTodos' || kind === 'allHabits' ? 'heart' : 'star');

      const bot = botRef.current;
      if (kind === 'allTodos' || kind === 'todo') {
        const allCleared = kind === 'allTodos';
        spawnConfetti(allCleared ? 18 : 11);
        impulseSquash(allCleared ? 0.84 : 0.89, allCleared ? 1.18 : 1.13);
        if (bot) {
          bot.setState(allCleared ? 'excited' : 'bouncing');
          bot.setExpression('happy', { throughBlink: true });
          bot.poke('bounce');
        }
        speakWithPresence(
          pickFreshLine(
            allCleared
              ? tRef.current.aiPetLines.allTodosDone
              : tRef.current.aiPetLines.todoCompleted
          ),
          {
            durationMs: allCleared ? 5200 : 4200,
            scene: allCleared ? 'celebrate' : 'normal',
            bypassCooldown: allCleared,
          }
        );
        return;
      }

      const allHabitsCleared = kind === 'allHabits';
      spawnConfetti(allHabitsCleared ? 18 : 11);
      impulseSquash(allHabitsCleared ? 0.85 : 0.9, allHabitsCleared ? 1.17 : 1.12);
      if (bot) {
        bot.setState(allHabitsCleared ? 'proud' : 'excited');
        bot.setExpression('happy', { throughBlink: true });
        bot.poke('bounce');
      }
      speakWithPresence(
        pickFreshLine(
          allHabitsCleared
            ? tRef.current.aiPetLines.allHabitsDone
            : tRef.current.aiPetLines.habitCompleted
        ),
        {
          durationMs: allHabitsCleared ? 5200 : 4200,
          scene: allHabitsCleared ? 'celebrate' : 'normal',
          bypassCooldown: allHabitsCleared,
        }
      );
    },
    [
      botRef,
      commitLifeUpdate,
      emitAmbientBurst,
      groggyRelapseAtRef,
      grumpyUntilRef,
      impulseSquash,
      lastUserActivityRef,
      lifeStateRef,
      motionRef,
      pickFreshLine,
      spawnConfetti,
      speakWithPresence,
      stateSeqRef,
      syncRestMoodStage,
      tRef,
    ]
  );

  const resetLifeOverlays = useCallback(() => {
    setFoodFlight(null);
    setJuggling(false);
  }, []);

  return {
    petEmotion,
    setPetEmotion,
    lifeSnapshot,
    restMoodUi,
    isSleepingUi,
    juggling,
    foodFlight,
    resetLifeOverlays,
    scheduleIdentitySave,
    speakWithPresence,
    syncRestMoodStage,
    commitLifeUpdate,
    performIdentityReaction,
    triggerFoodSequence,
    triggerPlaySequence,
    triggerNapSequence,
    triggerManualWake,
    triggerComfortSequence,
    triggerCelebration,
  };
}
