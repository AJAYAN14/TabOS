import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GrokBotInstance } from '../../engine/grokBotEngine';
import {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetCallName,
  normalizeAiPetColor,
} from '../../store/slices/persistence';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useT } from '../../i18n';
import { prefersReducedMotion } from '../../utils/spring';
import { getElementOriginRect, primeRecentOriginRect } from '../../utils/originRect';
import {
  POKE_KINDS,
  clamp,
  computeGrumpyAvoidGaze,
  computePetQuickMenuLayout,
  extractLatestWeatherSnapshot,
  getSafeBounds,
  pickOne,
  type PetInlineActionKind,
  type PetQuickMenuLayout,
  type PetSleepDepth,
} from './aiPet/petTypesAndUtils';
import {
  applyPetAction,
  createDefaultPetLifeState,
  derivePetEmotion,
  resolveContextualPetCareAction,
  type PetEmotion,
  type PetLifeState,
} from './aiPet/petLife';
import {
  createDefaultPetIdentityMemory,
  type PetIdentityMemory,
} from './aiPet/petIdentity';
import { SLINGSHOT_SPARK_POOL } from '../ui/Slingshot';
import {
  createInitialPetMotionState,
  createInitialPetPointerState,
  createInitialPetPokeStreak,
  type PetMotionState,
  type PetPointerState,
  type PetPokeStreak,
} from './aiPet/petRuntimeTypes';
import { usePetTimersAndOverlays } from './aiPet/usePetTimersAndOverlays';
import { usePetBotInstance } from './aiPet/usePetBotInstance';
import { usePetLifeAndActions } from './aiPet/usePetLifeAndActions';
import { usePetAmbientEffects } from './aiPet/usePetAmbientEffects';
import { usePetGlobalInput } from './aiPet/usePetGlobalInput';
import { usePetPhysicsLoop } from './aiPet/usePetPhysicsLoop';
import { usePetPointerController } from './aiPet/usePetPointerController';
import {
  PetAmbientOverlay,
  PetConfettiOverlay,
  PetDanmakuOverlay,
  PetQuickBar,
} from './aiPet/PetQuickBar';

export {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
};

export interface AiPetCompanionProps {
  visible: boolean;
  isDark: boolean;
  interactionSuppressed?: boolean;
  onOpenAssistant: (initialPrompt?: string, options?: { draftOnly?: boolean }) => void;
  onNextWallpaper: () => void;
}

export const AiPetCompanion: React.FC<AiPetCompanionProps> = ({
  visible,
  isDark,
  interactionSuppressed = false,
  onOpenAssistant,
  onNextWallpaper,
}) => {
  const t = useT();
  const rawPetSize = useAppStore((s) => s.settings.aiPetSize);
  const rawPetColor = useAppStore((s) => s.settings.aiPetColor);
  const rawPetName = useAppStore((s) => s.settings.aiPetName);
  const rawUserCallName = useAppStore((s) => s.settings.aiPetUserCallName);
  const lang = useAppStore((s) => s.settings.lang);
  const savedRoamPaused = useAppStore((s) => s.settings.aiPetRoamPaused);
  const savedPetPosition = useAppStore((s) => s.settings.aiPetPosition);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const todos = useAppStore((s) => s.todos);
  const habits = useAppStore((s) => s.habits);
  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const screens = useAppStore((s) => s.screens);
  const showToast = useToastStore((s) => s.showToast);

  const latestWeather = useMemo(
    () => extractLatestWeatherSnapshot(screens),
    [screens]
  );

  const petSize = clampAiPetSize(rawPetSize);
  const petColor = normalizeAiPetColor(rawPetColor);
  const petName = normalizeAiPetCallName(rawPetName);
  const userCallName = normalizeAiPetCallName(rawUserCallName);
  const petSizeRef = useRef(petSize);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const petNameRef = useRef(petName);

  useEffect(() => {
    if (visible) return;
    const el = rootRef.current;
    const active = document.activeElement;
    if (el && active instanceof HTMLElement && el.contains(active)) {
      active.blur();
    }
  }, [visible]);
  const userCallNameRef = useRef(userCallName);
  const isEnRef = useRef(lang === 'en');
  petNameRef.current = petName;
  userCallNameRef.current = userCallName;
  isEnRef.current = lang === 'en';

  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const reducedMotion = prefersReducedMotion();
  const roamPaused = reducedMotion || savedRoamPaused === true;

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const slingshotSvgRef = useRef<SVGSVGElement | null>(null);
  const slingshotBandRef = useRef<SVGPathElement | null>(null);
  const slingshotDustRef = useRef<SVGGElement | null>(null);
  const bodyTiltRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const botMountRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<GrokBotInstance | null>(null);
  const wakePhysicsRef = useRef<(() => void) | null>(null);

  const [engaged, setEngaged] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuHover, setMenuHover] = useState(false);
  const [sizeEditorOpen, setSizeEditorOpen] = useState(false);
  const [colorEditorOpen, setColorEditorOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [slingshotFlying, setSlingshotFlying] = useState(false);

  const lifeStateRef = useRef<PetLifeState>(createDefaultPetLifeState());
  const emotionRef = useRef<PetEmotion>(derivePetEmotion(lifeStateRef.current));
  const sleepDepthRef = useRef<PetSleepDepth>('none');
  const manualNapRef = useRef(false);
  const groggyRelapseAtRef = useRef(0);
  const grumpyUntilRef = useRef(0);
  const lastSelfActionAtRef = useRef(0);
  const lastSelfSnackAtRef = useRef(0);
  const keyTimestampsRef = useRef<number[]>([]);
  const inTypingFlowRef = useRef(false);
  const focusFlowStartedAtRef = useRef(0);
  const identityMemoryRef = useRef<PetIdentityMemory>(createDefaultPetIdentityMemory());
  const identityReadyRef = useRef(false);
  const reunionPendingRef = useRef(false);

  const engagedRef = useRef(false);
  const menuOpenRef = useRef(false);
  const menuHoverRef = useRef(false);
  const draggingRef = useRef(false);
  const roamPausedRef = useRef(roamPaused);
  const visibleRef = useRef(visible);
  const suppressedRef = useRef(interactionSuppressed);
  const bodyHoverRef = useRef(false);
  const stateSeqRef = useRef(0);
  const lastNuzzleAtRef = useRef<number>(0);
  const engagedSinceRef = useRef<number>(0);
  const lastUserActivityRef = useRef<number>(performance.now());
  const pokeStreakRef = useRef<PetPokeStreak>(createInitialPetPokeStreak());

  const motionRef = useRef<PetMotionState>(
    createInitialPetMotionState(petSize, savedPetPosition, performance.now())
  );

  const [menuLayout, setMenuLayout] = useState<PetQuickMenuLayout>(() =>
    computePetQuickMenuLayout({
      x: motionRef.current.x,
      y: motionRef.current.y,
      petSize,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
      reducedMotion,
    })
  );

  const pointerRef = useRef<PetPointerState>(createInitialPetPointerState());

  const overlays = usePetTimersAndOverlays({
    reducedMotion,
    visibleRef,
    petSizeRef,
  });

  const { impulseSquash, lookTowardCursor } = usePetBotInstance({
    botMountRef,
    botRef,
    petColor,
    reducedMotion,
    petSizeRef,
    motionRef,
    pointerRef,
    emotionRef,
    wakePhysicsRef,
  });

  // petSizeRef 仅在 effect 内更新，确保读取到上一帧尺寸以按中心点补偿位置
  useEffect(() => {
    const prevSize = petSizeRef.current;
    petSizeRef.current = petSize;
    if (prevSize !== petSize) {
      const m = motionRef.current;
      const delta = (petSize - prevSize) / 2;
      const bounds = getSafeBounds(petSize);
      m.x = clamp(m.x - delta, bounds.minX, bounds.maxX);
      m.y = clamp(m.y - delta, bounds.minY, bounds.maxY);
      m.targetX = clamp(m.targetX, bounds.minX, bounds.maxX);
      m.targetY = clamp(m.targetY, bounds.minY, bounds.maxY);
      wakePhysicsRef.current?.();
    }
  }, [petSize]);

  useEffect(() => {
    engagedRef.current = engaged;
    if (engaged) {
      engagedSinceRef.current = performance.now();
    }
    wakePhysicsRef.current?.();
  }, [engaged]);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
    if (!menuOpen && !menuHoverRef.current) {
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
    }
    wakePhysicsRef.current?.();
  }, [menuOpen]);

  useEffect(() => {
    draggingRef.current = dragging;
    wakePhysicsRef.current?.();
  }, [dragging]);

  useEffect(() => {
    roamPausedRef.current = roamPaused;
    wakePhysicsRef.current?.();
  }, [roamPaused]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    suppressedRef.current = interactionSuppressed;
  }, [interactionSuppressed]);

  const lifeActions = usePetLifeAndActions({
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
    scheduleTransient: overlays.scheduleTransient,
    pickFreshLine: overlays.pickFreshLine,
    pushDanmaku: overlays.pushDanmaku,
    spawnConfetti: overlays.spawnConfetti,
    emitAmbientBurst: overlays.emitAmbientBurst,
  });

  const pointerCtrl = usePetPointerController({
    t,
    reducedMotion,
    visibleRef,
    suppressedRef,
    draggingRef,
    engagedRef,
    menuOpenRef,
    menuHoverRef,
    bodyHoverRef,
    petSizeRef,
    anchorRef,
    slingshotSvgRef,
    slingshotBandRef,
    slingshotDustRef,
    bodyTiltRef,
    shadowRef,
    botRef,
    wakePhysicsRef,
    motionRef,
    groggyRelapseAtRef,
    lastUserActivityRef,
    setEngaged,
    setMenuOpen,
    setDragging,
    setSlingshotFlying,
    setSizeEditorOpen,
    setColorEditorOpen,
    impulseSquash,
    pickFreshLine: overlays.pickFreshLine,
    scheduleTransient: overlays.scheduleTransient,
    speakWithPresence: lifeActions.speakWithPresence,
    syncRestMoodStage: lifeActions.syncRestMoodStage,
    triggerComfortSequence: lifeActions.triggerComfortSequence,
    updateSettings,
    onOpenAssistant,
  });

  useEffect(() => {
    menuHoverRef.current = menuHover;
    if (menuHover) {
      pointerCtrl.cancelMenuCloseTimer();
    } else if (menuOpenRef.current && !bodyHoverRef.current) {
      pointerCtrl.scheduleMenuClose();
    }
    wakePhysicsRef.current?.();
  }, [menuHover, pointerCtrl.cancelMenuCloseTimer, pointerCtrl.scheduleMenuClose]);

  useEffect(() => {
    if (interactionSuppressed) {
      pointerCtrl.clearMenuTimers();
      bodyHoverRef.current = false;
      engagedRef.current = false;
      menuOpenRef.current = false;
      menuHoverRef.current = false;
      setEngaged(false);
      setMenuOpen(false);
      setMenuHover(false);
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
      botRef.current?.setEmphasis(false);
      botRef.current?.setGaze(null);
    }
  }, [interactionSuppressed, pointerCtrl.clearMenuTimers]);

  useEffect(() => {
    const bot = botRef.current;
    if (bot) {
      bot.setResting(!visible);
      if (!visible) {
        bot.setEmphasis(false);
        bot.setGaze(null);
      }
    }
    if (!visible) {
      const m = motionRef.current;
      pointerCtrl.clearMenuTimers();
      bodyHoverRef.current = false;
      m.mode = 'rest';
      m.targetX = m.x;
      m.targetY = m.y;
      m.vx = 0;
      m.vy = 0;
      m.tiltDeg = 0;
      m.scaleX = 1;
      m.scaleY = 1;
      m.vScaleX = 0;
      m.vScaleY = 0;
      m.peekSide = null;
      m.restGlances = [];
      m.morphPlayUntil = 0;
      m.pendingPersistAfterSlide = false;
      pointerRef.current.active = false;
      engagedRef.current = false;
      menuOpenRef.current = false;
      menuHoverRef.current = false;
      setEngaged(false);
      setMenuOpen(false);
      setMenuHover(false);
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
      overlays.clearOverlayDisplays();
      lifeActions.resetLifeOverlays();
    }
  }, [
    lifeActions.resetLifeOverlays,
    overlays.clearOverlayDisplays,
    pointerCtrl.clearMenuTimers,
    visible,
  ]);

  useEffect(() => {
    return () => {
      overlays.clearDanmakuTimers();
      overlays.clearTransientTimers();
      pointerCtrl.clearMenuTimers();
      pointerCtrl.clearCurrentDragPressTimers();
    };
  }, [
    overlays.clearDanmakuTimers,
    overlays.clearTransientTimers,
    pointerCtrl.clearCurrentDragPressTimers,
    pointerCtrl.clearMenuTimers,
  ]);

  const { timeBucketTick } = usePetAmbientEffects({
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
    commitLifeUpdate: lifeActions.commitLifeUpdate,
    emitAmbientBurst: overlays.emitAmbientBurst,
    impulseSquash,
    lookTowardCursor,
    performIdentityReaction: lifeActions.performIdentityReaction,
    pickFreshEntry: overlays.pickFreshEntry,
    pickFreshLine: overlays.pickFreshLine,
    pushDanmaku: overlays.pushDanmaku,
    scheduleIdentitySave: lifeActions.scheduleIdentitySave,
    spawnConfetti: overlays.spawnConfetti,
    speakWithPresence: lifeActions.speakWithPresence,
    syncRestMoodStage: lifeActions.syncRestMoodStage,
    triggerCelebration: lifeActions.triggerCelebration,
    triggerFoodSequence: lifeActions.triggerFoodSequence,
    triggerPlaySequence: lifeActions.triggerPlaySequence,
  });

  usePetGlobalInput({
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
    setPetEmotion: lifeActions.setPetEmotion,
    commitLifeUpdate: lifeActions.commitLifeUpdate,
    emitAmbientBurst: overlays.emitAmbientBurst,
    impulseSquash,
    pickFreshLine: overlays.pickFreshLine,
    scheduleTransient: overlays.scheduleTransient,
    speakWithPresence: lifeActions.speakWithPresence,
    syncRestMoodStage: lifeActions.syncRestMoodStage,
    triggerComfortSequence: lifeActions.triggerComfortSequence,
  });

  usePetPhysicsLoop({
    visible,
    reducedMotion,
    tRef,
    petSizeRef,
    visibleRef,
    draggingRef,
    engagedRef,
    menuHoverRef,
    roamPausedRef,
    anchorRef,
    bodyTiltRef,
    shadowRef,
    botRef,
    wakePhysicsRef,
    motionRef,
    pointerRef,
    lifeStateRef,
    emotionRef,
    inTypingFlowRef,
    lastUserActivityRef,
    setMenuLayout,
    setSlingshotFlying,
    emitAmbientBurst: overlays.emitAmbientBurst,
    pickFreshLine: overlays.pickFreshLine,
    speakWithPresence: lifeActions.speakWithPresence,
    syncRestMoodStage: lifeActions.syncRestMoodStage,
    updateSettings,
  });

  const careAction = useMemo(
    () =>
      resolveContextualPetCareAction({
        state: lifeActions.lifeSnapshot,
        emotion: lifeActions.petEmotion,
        isSleeping: lifeActions.isSleepingUi,
        restMood: lifeActions.restMoodUi,
        hour: new Date().getHours(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      lifeActions.isSleepingUi,
      lifeActions.lifeSnapshot,
      lifeActions.petEmotion,
      lifeActions.restMoodUi,
      timeBucketTick,
    ]
  );

  const handleInlineDanmakuAction = useCallback(
    (itemId: number, kind: PetInlineActionKind) => {
      overlays.dismissDanmaku(itemId);
      switch (kind) {
        case 'feed':
          lifeActions.triggerFoodSequence('feed');
          break;
        case 'play':
          lifeActions.triggerPlaySequence('play');
          break;
        case 'nap':
          lifeActions.triggerNapSequence();
          break;
        case 'comfort':
          lifeActions.triggerComfortSequence();
          break;
      }
    },
    [
      lifeActions.triggerComfortSequence,
      lifeActions.triggerFoodSequence,
      lifeActions.triggerNapSequence,
      lifeActions.triggerPlaySequence,
      overlays.dismissDanmaku,
    ]
  );

  const handleContextualCare = useCallback(() => {
    const now = performance.now();
    lastUserActivityRef.current = now;

    if (careAction.kind === 'wake') {
      pokeStreakRef.current = { count: 0, lastAt: 0 };
      lifeActions.triggerManualWake();
      return;
    }
    if (careAction.kind === 'feed') {
      pokeStreakRef.current = { count: 0, lastAt: 0 };
      lifeActions.triggerFoodSequence('feed');
      return;
    }
    if (careAction.kind === 'comfort') {
      pokeStreakRef.current = { count: 0, lastAt: 0 };
      lifeActions.triggerComfortSequence();
      return;
    }
    if (careAction.kind === 'nap') {
      pokeStreakRef.current = { count: 0, lastAt: 0 };
      lifeActions.triggerNapSequence();
      return;
    }

    const streak = pokeStreakRef.current;
    const nextCount = now - streak.lastAt < 4000 ? streak.count + 1 : 1;
    streak.count = nextCount;
    streak.lastAt = now;

    if (nextCount === 1) {
      lifeActions.triggerPlaySequence('play');
      return;
    }

    if (nextCount >= 3) {
      streak.count = 0;
      const updated = applyPetAction(lifeStateRef.current, 'poke-dizzy');
      const shouldGrump = updated.mood < 74 || Math.random() < 0.65;
      if (shouldGrump) {
        grumpyUntilRef.current = now + 18_000;
      }
      lifeActions.commitLifeUpdate(updated);
      impulseSquash(1.18, 0.84);
      if (shouldGrump) {
        const p = pointerRef.current;
        if (p.active) {
          const curSize = petSizeRef.current;
          const m = motionRef.current;
          botRef.current?.setGaze(
            computeGrumpyAvoidGaze(
              p.x - (m.x + curSize / 2),
              p.y - (m.y + curSize / 2)
            )
          );
        }
      }
      botRef.current?.setState(
        shouldGrump ? 'angry' : Math.random() < 0.5 ? 'shy' : 'laughing'
      );
      botRef.current?.setExpression('squinted', { throughBlink: true });
      botRef.current?.poke('spin', 2);
      lifeActions.speakWithPresence(
        overlays.pickFreshLine(
          shouldGrump ? t.aiPetLines.grumpy : t.aiPetLines.pokeDizzy
        ),
        {
          durationMs: 4400,
          scene: shouldGrump ? 'grumpy' : 'pokeDizzy',
          inlineAction: shouldGrump
            ? { kind: 'comfort', label: t.aiPetChipComfort }
            : undefined,
        }
      );
      return;
    }

    lifeActions.commitLifeUpdate(applyPetAction(lifeStateRef.current, 'poke'));
    const kind = nextCount === 2 ? 'spin' : pickOne(POKE_KINDS);
    impulseSquash(kind === 'bounce' ? 0.88 : 1.12, kind === 'bounce' ? 1.14 : 0.89);
    botRef.current?.setState(kind === 'spin' ? 'excited' : 'happy');
    botRef.current?.poke(kind, 1);
    lifeActions.speakWithPresence(overlays.pickFreshLine(t.aiPetLines.poke), {
      durationMs: 3800,
      scene: 'normal',
    });
  }, [
    careAction.kind,
    impulseSquash,
    lifeActions.commitLifeUpdate,
    lifeActions.speakWithPresence,
    lifeActions.triggerComfortSequence,
    lifeActions.triggerFoodSequence,
    lifeActions.triggerManualWake,
    lifeActions.triggerNapSequence,
    lifeActions.triggerPlaySequence,
    overlays.pickFreshLine,
    t,
  ]);

  const handleQuickWallpaper = useCallback(() => {
    impulseSquash(0.88, 1.13);
    overlays.spawnConfetti(12);
    botRef.current?.setState('excited');
    botRef.current?.poke('bounce');
    onNextWallpaper();
    overlays.pushDanmaku(t.aiPetWallpaperChanged, undefined, 3600);
  }, [
    impulseSquash,
    onNextWallpaper,
    overlays.pushDanmaku,
    overlays.spawnConfetti,
    t,
  ]);

  const primePetBodyOrigin = useCallback(() => {
    primeRecentOriginRect(getElementOriginRect(bodyTiltRef.current));
  }, []);

  const handleQuickTodo = useCallback(() => {
    primePetBodyOrigin();
    botRef.current?.poke('nod');
    onOpenAssistant(t.aiPetDraftTodoPrefix, { draftOnly: true });
  }, [onOpenAssistant, primePetBodyOrigin, t]);

  const handleToggleRoam = useCallback(() => {
    const nextPaused = !roamPausedRef.current;
    const now = performance.now();
    const m = motionRef.current;
    lastUserActivityRef.current = now;
    m.mode = 'rest';
    m.modeStart = now;
    m.targetX = m.x;
    m.targetY = m.y;
    m.peekSide = null;
    lifeActions.syncRestMoodStage('active');
    groggyRelapseAtRef.current = 0;
    m.morphPlayUntil = 0;
    m.sleepAnnounced = false;
    updateSettings({
      aiPetRoamPaused: nextPaused,
      aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
    });
    if (nextPaused) {
      botRef.current?.setState('idle');
      overlays.pushDanmaku(t.aiPetRoamPausedMsg, undefined, 3400);
    } else {
      m.modeUntil = now + 750;
      impulseSquash(0.89, 1.12);
      botRef.current?.setState('playful');
      botRef.current?.poke('bounce');
      overlays.pushDanmaku(t.aiPetRoamResumedMsg, undefined, 3400);
    }
  }, [
    impulseSquash,
    lifeActions.syncRestMoodStage,
    overlays.pushDanmaku,
    t,
    updateSettings,
  ]);

  const handleHidePet = useCallback(() => {
    const m = motionRef.current;
    updateSettings({
      aiPetEnabled: false,
      aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
    });
    showToast({
      message: t.aiPetHiddenToast,
      undoLabel: t.undo,
      onUndo: () => updateSettings({ aiPetEnabled: true }),
    });
  }, [showToast, t, updateSettings]);

  const danmakuAlignClass =
    menuLayout.horizontalAlign === 'left'
      ? 'left-0 items-start'
      : menuLayout.horizontalAlign === 'right'
      ? 'right-0 items-end'
      : 'left-1/2 -translate-x-1/2 items-center';

  const showQuickBar =
    visible && !interactionSuppressed && (menuOpen || menuHover) && !dragging;

  const anySubEditorOpen = sizeEditorOpen || colorEditorOpen;
  const danmakuGapPx = showQuickBar
    ? anySubEditorOpen
      ? menuLayout.danmakuOffsetWithSubPx
      : menuLayout.danmakuOffsetPx
    : 10;

  const danmakuPositionClass =
    menuLayout.danmakuSide === 'above' ? 'bottom-full' : 'top-full';
  const danmakuStyle: React.CSSProperties =
    menuLayout.danmakuSide === 'above'
      ? { marginBottom: `${danmakuGapPx}px` }
      : { marginTop: `${danmakuGapPx}px` };

  return (
    <div
      ref={rootRef}
      data-ai-pet-layer="true"
      inert={!visible || undefined}
      className={`pointer-events-none fixed inset-0 z-40 overflow-hidden select-none ${
        visible ? '' : 'hidden'
      }`}
    >
      <svg
        ref={slingshotSvgRef}
        aria-hidden="true"
        className="sls-svg pointer-events-none fixed inset-0 h-full w-full"
        style={
          {
            display: 'none',
            '--fill-on': isDark ? '#ffffff' : '#1c1c1e',
          } as React.CSSProperties
        }
      >
        <path ref={slingshotBandRef} className="sls-band" />
        <g ref={slingshotDustRef} className="sls-dust">
          {Array.from({ length: SLINGSHOT_SPARK_POOL }, (_, i) => (
            <line key={i} opacity="0" />
          ))}
        </g>
      </svg>
      <div
        ref={anchorRef}
        className="pointer-events-none absolute top-0 left-0 will-change-transform"
        style={{ width: petSize, height: petSize }}
      >
        {!dragging && !slingshotFlying && (
          <PetDanmakuOverlay
            items={overlays.danmakuList}
            isDark={isDark}
            danmakuPositionClass={danmakuPositionClass}
            danmakuAlignClass={danmakuAlignClass}
            danmakuStyle={danmakuStyle}
            onOpenAssistant={(prompt) => {
              primePetBodyOrigin();
              onOpenAssistant(prompt);
            }}
            onInlineAction={handleInlineDanmakuAction}
          />
        )}

        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-1/2 rounded-full bg-black/28 blur-[5px]"
          style={{
            width: `${Math.round(petSize * 0.56)}px`,
            height: `${Math.max(8, Math.round(petSize * 0.13))}px`,
            transform: 'translateX(-50%)',
            opacity: dragging ? 0.14 : 0.42,
          }}
        />

        <PetConfettiOverlay bursts={overlays.confettiBursts} />

        <PetAmbientOverlay
          isDark={isDark}
          isSleeping={lifeActions.isSleepingUi}
          showDownCloud={
            lifeActions.petEmotion === 'down' || lifeActions.petEmotion === 'grumpy'
          }
          juggling={lifeActions.juggling}
          foodFlight={lifeActions.foodFlight}
          bursts={overlays.ambientBursts}
        />

        <div
          ref={bodyTiltRef}
          role="button"
          tabIndex={0}
          data-ai-floating-trigger="true"
          aria-label={petName || t.aiWidget}
          onPointerEnter={pointerCtrl.handleBodyPointerEnter}
          onPointerLeave={pointerCtrl.handleBodyPointerLeave}
          onPointerDown={pointerCtrl.handlePetPointerDown}
          onPointerMove={pointerCtrl.handlePetPointerMove}
          onPointerUp={pointerCtrl.handlePetPointerUp}
          onPointerCancel={pointerCtrl.handlePetPointerCancel}
          onContextMenu={pointerCtrl.handlePetContextMenu}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              primePetBodyOrigin();
              onOpenAssistant();
            }
          }}
          className={`pointer-events-auto relative flex h-full w-full items-center justify-center rounded-full outline-none transition-[filter] duration-200 focus-visible:ring-2 focus-visible:ring-[#007aff]/70 ${
            dragging ? 'cursor-grabbing' : 'cursor-pointer'
          }`}
          style={{
            transformOrigin: 'center bottom',
            filter: 'drop-shadow(0 10px 20px rgba(15, 23, 42, 0.24))',
          }}
        >
          <div
            ref={botMountRef}
            className="pointer-events-none h-full w-full"
            style={{ width: petSize, height: petSize }}
          />
        </div>

        {showQuickBar && (
          <PetQuickBar
            isDark={isDark}
            t={t}
            petColor={petColor}
            petSize={petSize}
            menuLayout={menuLayout}
            sizeEditorOpen={sizeEditorOpen}
            colorEditorOpen={colorEditorOpen}
            reducedMotion={reducedMotion}
            roamPaused={roamPaused}
            careKind={careAction.kind}
            careUrgent={careAction.urgent}
            onMenuHoverChange={setMenuHover}
            onToggleSizeEditor={() => {
              setSizeEditorOpen((v) => !v);
              setColorEditorOpen(false);
            }}
            onToggleColorEditor={() => {
              setColorEditorOpen((v) => !v);
              setSizeEditorOpen(false);
            }}
            onChangeColor={(aiPetColor) => updateSettings({ aiPetColor })}
            onChangeSize={(aiPetSize) => updateSettings({ aiPetSize })}
            onQuickTodo={handleQuickTodo}
            onQuickWallpaper={handleQuickWallpaper}
            onContextualCare={handleContextualCare}
            onToggleRoam={handleToggleRoam}
            onHidePet={handleHidePet}
          />
        )}
      </div>
    </div>
  );
};
