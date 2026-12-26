import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createGrokBot,
  type GrokBotInstance,
  type GrokBotState,
} from '../../engine/grokBotEngine';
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
  APPROACH_COOLDOWN_MS,
  BOT_VIEWBOX_SIZE,
  CONFETTI_COLORS,
  DRAG_THRESHOLD_PX,
  IDLE_BORED_MS,
  IDLE_DROWSY_MS,
  IDLE_SLEEP_MS,
  MENU_CLOSE_DELAY_MS,
  MENU_HOVER_DELAY_MS,
  MORPH_PLAY_STATES,
  NOTICE_MIN_RADIUS,
  POKE_KINDS,
  REST_STATES,
  STARTLE_COOLDOWN_MS,
  STARTLE_SPEED_PX_S,
  buildBotTheme,
  buildRestGlanceScript,
  clamp,
  computePetQuickMenuLayout,
  easeInOutSine,
  extractLatestWeatherSnapshot,
  formatTemplate,
  getSafeBounds,
  isSamePetQuickMenuLayout,
  pickEdgePeekTarget,
  pickOne,
  pickRandomWaypoint,
  resolveInitialPos,
  type PetAmbientBurst,
  type PetBehaviorMode,
  type PetConfettiBurst,
  type PetConfettiPiece,
  type PetDanmakuItem,
  type PetFoodFlight,
  type PetMessageEntry,
  type PetQuickMenuLayout,
  type RestGlanceStep,
  type RestMoodStage,
} from './aiPet/petTypesAndUtils';
import {
  PET_FOOD_KINDS,
  applyPetAction,
  createDefaultPetLifeState,
  derivePetEmotion,
  loadPetLifeState,
  savePetLifeState,
  stepPetLife,
  type PetEmotion,
  type PetLifeAction,
  type PetLifeState,
} from './aiPet/petLife';
import {
  REUNION_GAP_MS,
  buildIdentityReactionLine,
  createDefaultPetIdentityMemory,
  detectIdentityChange,
  loadPetIdentityMemory,
  personalizePetLine,
  savePetIdentityMemory,
  type PetCallScene,
  type PetIdentityChange,
  type PetIdentityMemory,
} from './aiPet/petIdentity';
import { buildDynamicPetMessages } from './aiPet/petDialogue';
import { toDateKey } from '../../engine/calendar';
import { isHabitScheduledToday } from '../../engine/habits';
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

  const latestWeather = useMemo(
    () => extractLatestWeatherSnapshot(screens),
    [screens]
  );

  const petSize = clampAiPetSize(rawPetSize);
  const petColor = normalizeAiPetColor(rawPetColor);
  const petName = normalizeAiPetCallName(rawPetName);
  const userCallName = normalizeAiPetCallName(rawUserCallName);
  const petSizeRef = useRef(petSize);
  const petNameRef = useRef(petName);
  const userCallNameRef = useRef(userCallName);
  const isEnRef = useRef(lang === 'en');
  petNameRef.current = petName;
  userCallNameRef.current = userCallName;
  isEnRef.current = lang === 'en';

  const reducedMotion = prefersReducedMotion();
  const roamPaused = reducedMotion || savedRoamPaused === true;

  const anchorRef = useRef<HTMLDivElement | null>(null);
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
  const [danmakuList, setDanmakuList] = useState<PetDanmakuItem[]>([]);
  const [confettiBursts, setConfettiBursts] = useState<PetConfettiBurst[]>([]);
  const [petEmotion, setPetEmotion] = useState<PetEmotion>(() =>
    derivePetEmotion(createDefaultPetLifeState())
  );
  const [isSleepingUi, setIsSleepingUi] = useState(false);
  const [juggling, setJuggling] = useState(false);
  const [foodFlight, setFoodFlight] = useState<PetFoodFlight | null>(null);
  const [ambientBursts, setAmbientBursts] = useState<PetAmbientBurst[]>([]);
  const confettiSeqRef = useRef(0);
  const foodSeqRef = useRef(0);
  const ambientSeqRef = useRef(0);
  const lifeStateRef = useRef<PetLifeState>(createDefaultPetLifeState());
  const emotionRef = useRef<PetEmotion>(petEmotion);
  const grumpyUntilRef = useRef(0);
  const lifeSaveTimerRef = useRef<number | null>(null);
  const lastSelfActionAtRef = useRef(0);
  const lastDownLineAtRef = useRef(0);
  const lastHungryLineAtRef = useRef(0);
  const lastFulfilledAtRef = useRef(0);
  const identityMemoryRef = useRef<PetIdentityMemory>(createDefaultPetIdentityMemory());
  const identitySaveTimerRef = useRef<number | null>(null);
  const identityReadyRef = useRef(false);
  const reunionPendingRef = useRef(false);
  const initialGreetingDoneRef = useRef(false);
  const prevIdentityRef = useRef<{ petName: string; userCallName: string }>({
    petName,
    userCallName,
  });
  const pendingIdentityChangeRef = useRef<PetIdentityChange | null>(null);

  const engagedRef = useRef(false);
  const menuOpenRef = useRef(false);
  const menuHoverRef = useRef(false);
  const draggingRef = useRef(false);
  const roamPausedRef = useRef(roamPaused);
  const visibleRef = useRef(visible);
  const suppressedRef = useRef(interactionSuppressed);
  const bodyHoverRef = useRef(false);
  const menuHoverTimerRef = useRef<number | null>(null);
  const menuCloseTimerRef = useRef<number | null>(null);
  const stateSeqRef = useRef(0);
  const mountedAtRef = useRef<number>(performance.now());
  const lastNuzzleAtRef = useRef<number>(0);
  const engagedSinceRef = useRef<number>(0);
  const pendingCelebrationRef = useRef<'todo' | 'allTodos' | 'habit' | 'allHabits' | null>(null);
  const prevProgressRef = useRef<{
    ready: boolean;
    completedTodos: number;
    pendingTopTodos: number;
    completedHabitsToday: number;
    pendingHabitsToday: number;
  }>({
    ready: false,
    completedTodos: 0,
    pendingTopTodos: 0,
    completedHabitsToday: 0,
    pendingHabitsToday: 0,
  });

  const motionRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    mode: PetBehaviorMode;
    modeStart: number;
    modeUntil: number;
    moveDuration: number;
    arcAmp: number;
    hopCount: number;
    hopHeight: number;
    lastHopIndex: number;
    orbitCenterX: number;
    orbitCenterY: number;
    orbitRx: number;
    orbitRy: number;
    orbitDir: number;
    orbitTurns: number;
    peekSide: 'left' | 'right' | null;
    restMood: RestMoodStage;
    restGlances: RestGlanceStep[];
    morphPlayUntil: number;
    sleepAnnounced: boolean;
    pendingPersistAfterSlide: boolean;
    bobPhase: number;
    tiltDeg: number;
    scaleX: number;
    scaleY: number;
    vScaleX: number;
    vScaleY: number;
    lastAlignCheck: number;
  }>({
    ...(() => {
      const start = resolveInitialPos(petSize, savedPetPosition);
      const now = performance.now();
      return {
        x: start.x,
        y: start.y,
        vx: 0,
        vy: 0,
        startX: start.x,
        startY: start.y,
        targetX: start.x,
        targetY: start.y,
        modeStart: now,
        modeUntil: now + 4200,
        orbitCenterX: start.x,
        orbitCenterY: start.y,
      };
    })(),
    mode: 'rest',
    moveDuration: 2200,
    arcAmp: 0,
    hopCount: 4,
    hopHeight: 18,
    lastHopIndex: -1,
    orbitRx: 34,
    orbitRy: 22,
    orbitDir: 1,
    orbitTurns: 1,
    peekSide: null,
    restMood: 'active',
    restGlances: [],
    morphPlayUntil: 0,
    sleepAnnounced: false,
    pendingPersistAfterSlide: false,
    bobPhase: 0,
    tiltDeg: 0,
    scaleX: 1,
    scaleY: 1,
    vScaleX: 0,
    vScaleY: 0,
    lastAlignCheck: 0,
  });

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

  const pointerRef = useRef<{
    x: number;
    y: number;
    lastMoveAt: number;
    lastStartleAt: number;
    lastApproachAt: number;
    active: boolean;
  }>({
    x: -9999,
    y: -9999,
    lastMoveAt: 0,
    lastStartleAt: 0,
    lastApproachAt: 0,
    active: false,
  });

  const lastUserActivityRef = useRef<number>(performance.now());
  const pokeStreakRef = useRef<{ count: number; lastAt: number }>({
    count: 0,
    lastAt: 0,
  });
  const transientTimersRef = useRef<Set<number>>(new Set());

  const scheduleTransient = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      transientTimersRef.current.delete(id);
      fn();
    }, delayMs);
    transientTimersRef.current.add(id);
    return id;
  }, []);

  const clearTransientTimers = useCallback(() => {
    for (const id of transientTimersRef.current) {
      window.clearTimeout(id);
    }
    transientTimersRef.current.clear();
  }, []);

  const clearMenuTimers = useCallback(() => {
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
      menuHoverTimerRef.current = null;
    }
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
  }, []);

  const scheduleMenuClose = useCallback(() => {
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
    }
    menuCloseTimerRef.current = window.setTimeout(() => {
      menuCloseTimerRef.current = null;
      if (!menuHoverRef.current && !bodyHoverRef.current) {
        menuOpenRef.current = false;
        setMenuOpen(false);
        setSizeEditorOpen(false);
        setColorEditorOpen(false);
      }
    }, MENU_CLOSE_DELAY_MS);
  }, []);

  const impulseSquash = useCallback((targetSx: number, targetSy: number) => {
    const m = motionRef.current;
    m.scaleX = clamp(m.scaleX + (targetSx - 1) * 0.62, 0.78, 1.24);
    m.scaleY = clamp(m.scaleY + (targetSy - 1) * 0.62, 0.78, 1.24);
    m.vScaleX = clamp(m.vScaleX + (targetSx - 1) * 4.8, -4.5, 4.5);
    m.vScaleY = clamp(m.vScaleY + (targetSy - 1) * 4.8, -4.5, 4.5);
    wakePhysicsRef.current?.();
  }, []);

  const spawnConfetti = useCallback(
    (count = 15) => {
      if (reducedMotion || !visibleRef.current) return;
      const burstId = ++confettiSeqRef.current;
      const baseRadius = Math.max(46, petSizeRef.current * 0.72);
      const pieces: PetConfettiPiece[] = Array.from({ length: count }, (_, idx) => {
        const angle =
          (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.34;
        const dist = baseRadius * (0.68 + Math.random() * 0.62);
        const shapeRoll = Math.random();
        const round = shapeRoll < 0.36;
        const width = round ? 5 + Math.round(Math.random() * 2) : 4 + Math.round(Math.random() * 2);
        const height = round ? width : 7 + Math.round(Math.random() * 4);
        return {
          id: idx,
          dx: Math.round(Math.cos(angle) * dist),
          dy: Math.round(Math.sin(angle) * dist - 14),
          rot: Math.round((Math.random() < 0.5 ? -1 : 1) * (150 + Math.random() * 210)),
          width,
          height,
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          round,
          delayMs: Math.round(Math.random() * 70),
        };
      });
      setConfettiBursts((prev) => [...prev.slice(-1), { id: burstId, pieces }]);
      scheduleTransient(() => {
        setConfettiBursts((prev) => prev.filter((b) => b.id !== burstId));
      }, 940);
    },
    [reducedMotion, scheduleTransient]
  );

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
    menuHoverRef.current = menuHover;
    if (menuHover && menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    } else if (!menuHover && menuOpenRef.current && !bodyHoverRef.current) {
      scheduleMenuClose();
    }
    wakePhysicsRef.current?.();
  }, [menuHover, scheduleMenuClose]);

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
    if (interactionSuppressed) {
      clearMenuTimers();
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
  }, [clearMenuTimers, interactionSuppressed]);

  const dragSessionRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    lastClientX: number;
    lastClientY: number;
    lastTime: number;
    vx: number;
    vy: number;
    moved: boolean;
    longPressed: boolean;
    chargeTriggered: boolean;
    chargeTimer: number | null;
    longPressTimer: number | null;
  } | null>(null);

  const clearDragPressTimers = useCallback(
    (session: NonNullable<typeof dragSessionRef.current> | null) => {
      if (!session) return;
      if (session.chargeTimer !== null) {
        window.clearTimeout(session.chargeTimer);
        session.chargeTimer = null;
      }
      if (session.longPressTimer !== null) {
        window.clearTimeout(session.longPressTimer);
        session.longPressTimer = null;
      }
    },
    []
  );

  const danmakuSeqRef = useRef(0);
  const danmakuTimersRef = useRef<Map<number, number>>(new Map());
  const recentTextsRef = useRef<string[]>([]);

  const recordSpokenText = useCallback((text: string) => {
    const recent = recentTextsRef.current;
    const next = recent.filter((item) => item !== text);
    next.push(text);
    if (next.length > 14) {
      next.splice(0, next.length - 14);
    }
    recentTextsRef.current = next;
  }, []);

  const pickFreshLine = useCallback(
    (lines: readonly string[], vars?: Record<string, string | number>): string => {
      if (lines.length === 0) return '';
      const rendered = vars
        ? lines.map((tpl) => formatTemplate(tpl, vars))
        : [...lines];
      const recent = recentTextsRef.current;
      const fresh = rendered.filter((item) => !recent.includes(item));
      const pool = fresh.length > 0 ? fresh : rendered;
      const chosen = pickOne(pool);
      recordSpokenText(chosen);
      return chosen;
    },
    [recordSpokenText]
  );

  const pickFreshEntry = useCallback(
    (entries: readonly PetMessageEntry[]): PetMessageEntry | null => {
      if (entries.length === 0) return null;
      const recent = recentTextsRef.current;
      const fresh = entries.filter((entry) => !recent.includes(entry.text));
      const pool = fresh.length > 0 ? fresh : entries;
      const chosen = pickOne(pool);
      recordSpokenText(chosen.text);
      return chosen;
    },
    [recordSpokenText]
  );

  const pushDanmaku = useCallback((text: string, prompt?: string, durationMs = 5600) => {
    if (!text.trim()) return;
    const id = ++danmakuSeqRef.current;
    setDanmakuList((prev) => [...prev.slice(-1), { id, text, prompt }]);
    const timer = window.setTimeout(() => {
      setDanmakuList((prev) => prev.filter((item) => item.id !== id));
      danmakuTimersRef.current.delete(id);
    }, durationMs);
    danmakuTimersRef.current.set(id, timer);
  }, []);

  const scheduleIdentitySave = useCallback((next: PetIdentityMemory) => {
    if (identitySaveTimerRef.current !== null) {
      window.clearTimeout(identitySaveTimerRef.current);
    }
    identitySaveTimerRef.current = window.setTimeout(() => {
      identitySaveTimerRef.current = null;
      void savePetIdentityMemory(next);
    }, 600);
  }, []);

  const lookTowardCursor = useCallback(() => {
    const bot = botRef.current;
    const p = pointerRef.current;
    if (!bot || !p.active) return;
    const m = motionRef.current;
    const curSize = petSizeRef.current;
    const span = Math.max(curSize * 1.9, 120);
    bot.setGaze([
      clamp((p.x - (m.x + curSize / 2)) / span, -0.9, 0.9),
      clamp(-(p.y - (m.y + curSize / 2)) / span, -0.75, 0.75),
    ]);
  }, []);

  const speakWithPresence = useCallback(
    (
      rawText: string,
      opts?: {
        prompt?: string;
        durationMs?: number;
        scene?: PetCallScene;
        bypassCooldown?: boolean;
      }
    ) => {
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
            pushDanmaku(result.text, opts?.prompt, opts?.durationMs);
          }, 200);
          return;
        }
      }
      pushDanmaku(result.text, opts?.prompt, opts?.durationMs);
    },
    [lookTowardCursor, pushDanmaku, reducedMotion, scheduleIdentitySave, scheduleTransient]
  );

  useEffect(() => {
    return () => {
      for (const timer of danmakuTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      danmakuTimersRef.current.clear();
      clearTransientTimers();
      clearMenuTimers();
      clearDragPressTimers(dragSessionRef.current);
    };
  }, [clearDragPressTimers, clearMenuTimers, clearTransientTimers]);

  const dynamicInputRef = useRef({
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

  const dynamicMessages = useMemo(() => {
    void timeBucketTick;
    return buildDynamicPetMessages({
      todos,
      habits,
      calendars,
      calendarEvents,
      latestWeather,
      t,
      now: new Date(),
    });
  }, [calendarEvents, calendars, habits, latestWeather, t, timeBucketTick, todos]);

  const dynamicMessagesRef = useRef(dynamicMessages);
  useEffect(() => {
    dynamicMessagesRef.current = dynamicMessages;
  }, [dynamicMessages]);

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
  }, [petColor]);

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
      clearMenuTimers();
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
      setDanmakuList([]);
      setConfettiBursts([]);
      setFoodFlight(null);
      setJuggling(false);
      setAmbientBursts([]);
      for (const timer of danmakuTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      danmakuTimersRef.current.clear();
      clearTransientTimers();
    }
  }, [clearMenuTimers, clearTransientTimers, visible]);

  const emitAmbientBurst = useCallback(
    (kind: 'heart' | 'star' | 'note') => {
      if (reducedMotion || !visibleRef.current) return;
      const id = ++ambientSeqRef.current;
      setAmbientBursts((prev) => [...prev.slice(-2), { id, kind }]);
      scheduleTransient(() => {
        setAmbientBursts((prev) => prev.filter((item) => item.id !== id));
      }, 1200);
    },
    [reducedMotion, scheduleTransient]
  );

  const performIdentityReaction = useCallback(
    (change: PetIdentityChange) => {
      if (change.kind === 'none') return;
      const line = buildIdentityReactionLine(change, tRef.current);
      if (!line) return;

      const nowPerf = performance.now();
      lastUserActivityRef.current = nowPerf;
      grumpyUntilRef.current = 0;
      const m = motionRef.current;
      if (m.restMood !== 'active') {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        setIsSleepingUi(false);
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
      emitAmbientBurst,
      impulseSquash,
      lookTowardCursor,
      pushDanmaku,
      reducedMotion,
      scheduleIdentitySave,
      scheduleTransient,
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
      const perfNow = performance.now();
      const derived =
        grumpyUntilRef.current > perfNow ? 'grumpy' : derivePetEmotion(next);
      emotionRef.current = derived;
      setPetEmotion(derived);
      scheduleLifeSave(next);
      return derived;
    },
    [scheduleLifeSave]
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
  }, []);

  const triggerFoodSequence = useCallback(
    (source: 'feed' | 'self-snack') => {
      const nowPerf = performance.now();
      lastSelfActionAtRef.current = nowPerf;
      if (source === 'feed') {
        lastUserActivityRef.current = nowPerf;
        grumpyUntilRef.current = 0;
      }
      const m = motionRef.current;
      if (m.restMood === 'sleeping') {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        setIsSleepingUi(false);
      }
      m.mode = 'rest';
      m.modeStart = nowPerf;
      m.modeUntil = nowPerf + 5600;
      m.morphPlayUntil = nowPerf + 2200;
      stateSeqRef.current += 1;

      const kind = pickOne(PET_FOOD_KINDS);
      const id = ++foodSeqRef.current;
      const fromLeft = Math.random() < 0.5;
      setFoodFlight({ id, kind, fromLeft });

      const bot = botRef.current;
      if (bot) {
        bot.setState('receiving');
        bot.setExpression('happy', { throughBlink: true });
      }
      impulseSquash(0.92, 1.09);

      scheduleTransient(() => {
        if (!visibleRef.current) return;
        commitLifeUpdate(applyPetAction(lifeStateRef.current, source));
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
        if (visibleRef.current && !draggingRef.current && motionRef.current.restMood === 'active') {
          botRef.current?.setState(source === 'feed' ? 'proud' : 'happy');
        }
      }, 1900);
    },
    [commitLifeUpdate, emitAmbientBurst, impulseSquash, pickFreshLine, scheduleTransient, speakWithPresence]
  );

  const triggerPlaySequence = useCallback(
    (source: 'play' | 'self-play') => {
      const nowPerf = performance.now();
      lastSelfActionAtRef.current = nowPerf;
      if (source === 'play') {
        lastUserActivityRef.current = nowPerf;
        grumpyUntilRef.current = 0;
      }
      const m = motionRef.current;
      if (m.restMood === 'sleeping') {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        setIsSleepingUi(false);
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
    },
    [commitLifeUpdate, emitAmbientBurst, impulseSquash, pickFreshLine, scheduleTransient, spawnConfetti, speakWithPresence]
  );

  const triggerComfortSequence = useCallback(() => {
    const nowPerf = performance.now();
    lastUserActivityRef.current = nowPerf;
    const wasDown = emotionRef.current === 'down' || emotionRef.current === 'grumpy';
    grumpyUntilRef.current = 0;
    const m = motionRef.current;
    m.restMood = 'active';
    m.sleepAnnounced = false;
    setIsSleepingUi(false);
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
    });
  }, [commitLifeUpdate, emitAmbientBurst, impulseSquash, pickFreshLine, spawnConfetti, speakWithPresence]);

  const triggerCelebration = useCallback(
    (kind: 'todo' | 'allTodos' | 'habit' | 'allHabits') => {
      const now = performance.now();
      lastUserActivityRef.current = now;
      grumpyUntilRef.current = 0;
      const m = motionRef.current;
      if (m.restMood !== 'active') {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        setIsSleepingUi(false);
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
            allCleared ? tRef.current.aiPetLines.allTodosDone : tRef.current.aiPetLines.todoCompleted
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
    [commitLifeUpdate, emitAmbientBurst, impulseSquash, pickFreshLine, spawnConfetti, speakWithPresence]
  );

  useEffect(() => {
    if (!visible) return;
    const pending = pendingCelebrationRef.current;
    if (pending) {
      pendingCelebrationRef.current = null;
      const timer = window.setTimeout(() => {
        if (!visibleRef.current || document.hidden || suppressedRef.current) return;
        triggerCelebration(pending);
      }, 450);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      if (!visibleRef.current || document.hidden || suppressedRef.current) return;
      if (pendingIdentityChangeRef.current) return;
      const todayKey = toDateKey(new Date());
      if (
        reunionPendingRef.current &&
        (petNameRef.current !== '' || userCallNameRef.current !== '')
      ) {
        reunionPendingRef.current = false;
        initialGreetingDoneRef.current = true;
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

      const { priority, all } = getFreshDynamicMessages();
      const chosen = pickFreshEntry(priority.length > 0 ? priority : all);
      if (chosen) {
        const shouldGreetWithName =
          identityReadyRef.current &&
          !initialGreetingDoneRef.current &&
          identityMemoryRef.current.lastGreetedDate !== todayKey;
        initialGreetingDoneRef.current = true;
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
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    emitAmbientBurst,
    getFreshDynamicMessages,
    impulseSquash,
    lookTowardCursor,
    pickFreshEntry,
    pushDanmaku,
    scheduleIdentitySave,
    speakWithPresence,
    triggerCelebration,
    visible,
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
  }, [performIdentityReaction, petName, scheduleIdentitySave, userCallName, visible]);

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
  }, [interactionSuppressed, performIdentityReaction, visible]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      if (!visibleRef.current || document.hidden || suppressedRef.current) return;
      const perfNow = performance.now();
      const nowMs = Date.now();
      const m = motionRef.current;
      const sleeping = m.restMood === 'sleeping';
      const isIdleLong = perfNow - lastUserActivityRef.current > 150_000;
      const stepped = stepPetLife(lifeStateRef.current, nowMs, {
        isSleeping: sleeping,
        isIdleLong,
      });
      const nextEmotion = commitLifeUpdate(stepped);

      if (draggingRef.current || menuOpenRef.current) return;

      if (sleeping && (stepped.energy >= 96 || (stepped.fullness < 38 && stepped.energy >= 70))) {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        m.mode = 'rest';
        m.modeStart = perfNow;
        m.modeUntil = perfNow + 4400;
        setIsSleepingUi(false);
        botRef.current?.setState('waking');
        botRef.current?.poke('bounce');
        emitAmbientBurst('star');
        if (stepped.fullness < 38) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.hungry), {
            durationMs: 4000,
            scene: 'selfAction',
          });
          scheduleTransient(() => {
            if (visibleRef.current && motionRef.current.restMood === 'active') {
              triggerFoodSequence('self-snack');
            }
          }, 1800);
        } else {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.napFull), {
            durationMs: 4000,
            scene: 'selfAction',
          });
        }
        wakePhysicsRef.current?.();
        return;
      }

      if (!sleeping && stepped.energy < 30 && m.restMood !== 'sleeping') {
        m.restMood = 'sleeping';
        m.sleepAnnounced = true;
        m.mode = 'rest';
        m.modeStart = perfNow;
        m.restGlances = [];
        m.morphPlayUntil = 0;
        setIsSleepingUi(true);
        botRef.current?.setGaze(null);
        botRef.current?.setState('sleeping');
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.sleepy), {
          durationMs: 4200,
          scene: 'selfAction',
        });
        wakePhysicsRef.current?.();
        return;
      }

      if (sleeping) return;

      if (nextEmotion === 'down') {
        botRef.current?.setState(Math.random() < 0.65 ? 'sad' : 'blocked');
        if (perfNow - lastDownLineAtRef.current > 65_000) {
          lastDownLineAtRef.current = perfNow;
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.sadDown), {
            durationMs: 4600,
            scene: 'down',
          });
        }
        return;
      }

      if (
        perfNow - lastSelfActionAtRef.current > 48_000 &&
        (stepped.fullness < 55 || (stepped.fullness < 74 && Math.random() < 0.25))
      ) {
        triggerFoodSequence('self-snack');
        return;
      }

      if (stepped.fullness < 38 && perfNow - lastHungryLineAtRef.current > 55_000) {
        lastHungryLineAtRef.current = perfNow;
        botRef.current?.setState('confused');
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.hungry), {
          durationMs: 4200,
          scene: 'selfAction',
        });
        return;
      }

      if (
        perfNow - lastSelfActionAtRef.current > 42_000 &&
        stepped.energy >= 45 &&
        stepped.mood >= 42 &&
        Math.random() < 0.4
      ) {
        triggerPlaySequence('self-play');
        return;
      }

      if (nextEmotion === 'fulfilled' && perfNow - lastFulfilledAtRef.current > 62_000) {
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
    commitLifeUpdate,
    emitAmbientBurst,
    pickFreshLine,
    scheduleTransient,
    speakWithPresence,
    triggerFoodSequence,
    triggerPlaySequence,
    visible,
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
          motionRef.current.restMood !== 'sleeping' &&
          motionRef.current.restMood !== 'drowsy'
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
              if (safeState === 'excited' || safeState === 'proud' || safeState === 'laughing') {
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
  }, [getFreshDynamicMessages, impulseSquash, pickFreshEntry, spawnConfetti, speakWithPresence, visible]);

  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    const todayKey = toDateKey(new Date());
    const topLevelTodos = todos.filter((item) => !item.parentId);
    const completedTodos = topLevelTodos.filter((item) => Boolean(item.dateCompleted)).length;
    const pendingTopTodos = topLevelTodos.length - completedTodos;
    const scheduledTodayHabits = habits.filter((h) => isHabitScheduledToday(h, new Date()));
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
    let celebration: 'todo' | 'allTodos' | 'habit' | 'allHabits' | null = null;
    if (todoDelta >= 1 && todoDelta <= 2) {
      celebration = topLevelTodos.length > 0 && pendingTopTodos === 0 ? 'allTodos' : 'todo';
    } else if (habitDelta >= 1 && habitDelta <= 2) {
      celebration =
        scheduledTodayHabits.length > 0 && pendingHabitsToday === 0 ? 'allHabits' : 'habit';
    }
    if (!celebration) return;

    if (!visibleRef.current || suppressedRef.current) {
      pendingCelebrationRef.current = celebration;
      return;
    }
    triggerCelebration(celebration);
  }, [habits, todos, triggerCelebration]);

  useEffect(() => {
    if (!visible) return;

    const wakeFromSleepIfNeeded = (now: number) => {
      const m = motionRef.current;
      if (m.restMood === 'sleeping') {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        m.mode = 'rest';
        m.modeStart = now;
        m.modeUntil = now + 3800;
        m.restGlances = [];
        m.morphPlayUntil = 0;
        stateSeqRef.current += 1;
        setIsSleepingUi(false);
        const bot = botRef.current;
        if (bot) {
          bot.setState('waking');
          bot.poke('bounce');
        }
        impulseSquash(0.88, 1.14);
        speakWithPresence(pickFreshLine(tRef.current.aiPetLines.wakeUp), {
          durationMs: 3600,
          scene: 'normal',
        });
        wakePhysicsRef.current?.();
      } else if (m.restMood === 'bored' || m.restMood === 'drowsy') {
        m.restMood = 'active';
        m.modeUntil = Math.min(m.modeUntil, now + 2600);
        botRef.current?.setState('curious');
        botRef.current?.blink();
      }
    };

    const handleUserKeyDown = () => {
      const now = performance.now();
      lastUserActivityRef.current = now;
      wakeFromSleepIfNeeded(now);
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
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

      wakeFromSleepIfNeeded(now);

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

      const computeGazeToPointer = (): [number, number] => {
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
          bot.setState(Math.random() < 0.56 ? 'happy' : 'curious');
          bot.poke(Math.random() < 0.45 ? 'bounce' : 'nod');
        }
      } else if (engagedRef.current) {
        if (!menuOpenRef.current && !menuHoverRef.current && dist > leaveRadius) {
          engagedRef.current = false;
          setEngaged(false);
          const bot = botRef.current;
          if (bot) {
            bot.setGaze(null);
            bot.setState('idle');
          }
        } else {
          botRef.current?.setGaze(computeGazeToPointer());
          if (
            !reducedMotion &&
            !menuOpenRef.current &&
            now - engagedSinceRef.current > 2400 &&
            now - lastNuzzleAtRef.current > 6500 &&
            speedPxS > 40 &&
            speedPxS < 650
          ) {
            lastNuzzleAtRef.current = now;
            if (emotionRef.current === 'down' || emotionRef.current === 'grumpy') {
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
  }, [impulseSquash, pickFreshLine, reducedMotion, scheduleTransient, speakWithPresence, visible]);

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

  useEffect(() => {
    if (!visible) {
      wakePhysicsRef.current = null;
      return;
    }

    let rafId = 0;
    let running = false;
    let lastTime = performance.now();

    const syncAnchorPosition = (
      x: number,
      y: number,
      bobY: number,
      tilt: number,
      scaleX: number,
      scaleY: number
    ) => {
      const anchor = anchorRef.current;
      if (anchor) {
        anchor.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      const tiltEl = bodyTiltRef.current;
      if (tiltEl) {
        tiltEl.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      }
      const shadowEl = shadowRef.current;
      if (shadowEl) {
        const lift = Math.max(0, -bobY);
        const shadowScale = clamp(1.02 - lift * 0.015 + Math.max(0, bobY) * 0.012, 0.52, 1.14);
        const shadowOpacity = draggingRef.current
          ? 0.14
          : clamp(0.42 - lift * 0.0085, 0.16, 0.46);
        shadowEl.style.transform = `translateX(-50%) scale(${shadowScale.toFixed(3)})`;
        shadowEl.style.opacity = shadowOpacity.toFixed(3);
      }
    };

    const isPointerClaimingGaze = (
      now: number,
      m: typeof motionRef.current,
      curSize: number
    ): boolean => {
      const p = pointerRef.current;
      if (!p.active || now - p.lastMoveAt >= 3200 || m.restMood === 'sleeping') {
        return false;
      }
      const noticeRadius = Math.max(NOTICE_MIN_RADIUS, curSize * 4.2);
      return (
        Math.hypot(p.x - (m.x + curSize / 2), p.y - (m.y + curSize / 2)) <= noticeRadius
      );
    };

    const stepSquashSpring = (m: typeof motionRef.current, dt: number) => {
      const stiffness = 185;
      const damping = 16;
      const ax = (1 - m.scaleX) * stiffness - m.vScaleX * damping;
      const ay = (1 - m.scaleY) * stiffness - m.vScaleY * damping;
      m.vScaleX += ax * dt;
      m.vScaleY += ay * dt;
      m.scaleX = clamp(m.scaleX + m.vScaleX * dt, 0.78, 1.24);
      m.scaleY = clamp(m.scaleY + m.vScaleY * dt, 0.78, 1.24);
    };

    const enterRest = (
      m: typeof motionRef.current,
      now: number,
      durationMs: number,
      nextState?: GrokBotState,
      withLandingBounce = true
    ) => {
      m.mode = 'rest';
      m.modeStart = now;
      m.modeUntil = now + durationMs;
      m.vx = 0;
      m.vy = 0;
      m.lastHopIndex = -1;
      m.restGlances = buildRestGlanceScript(now, durationMs);
      if (withLandingBounce) {
        m.scaleX = 1.11;
        m.scaleY = 0.89;
        m.vScaleX = 0;
        m.vScaleY = 0;
      }
      const hour = new Date().getHours();
      const isLateNight = hour >= 23 || hour < 6;
      const chosenState: GrokBotState =
        nextState ??
        (m.restMood === 'drowsy'
          ? 'drowsy'
          : m.restMood === 'bored'
          ? Math.random() < 0.65
            ? 'bored'
            : 'humming'
          : isLateNight && Math.random() < 0.28
          ? 'sleeping'
          : pickOne(REST_STATES));
      if (chosenState === 'sleeping') {
        m.restMood = 'sleeping';
        m.restGlances = [];
      }
      m.morphPlayUntil = 0;
      botRef.current?.setState(chosenState);
      if (chosenState === 'sleeping') {
        botRef.current?.setGaze(null);
      }
    };

    const startNextRoamScript = (
      m: typeof motionRef.current,
      now: number,
      curSize: number
    ) => {
      // 失落/小脾气时收起跳跃撒欢，保留真实低落情绪
      if (emotionRef.current === 'down' || emotionRef.current === 'grumpy') {
        enterRest(
          m,
          now,
          8200 + Math.random() * 3800,
          emotionRef.current === 'grumpy' ? 'angry' : 'sad',
          false
        );
        return;
      }

      // 无聊/犯困时收起蹦跳欲，维持符合生物精力弧线的慵懒节奏
      if (m.restMood === 'drowsy') {
        enterRest(m, now, 9500 + Math.random() * 4000, 'drowsy', false);
        return;
      }
      if (m.restMood === 'bored') {
        if (Math.random() < 0.55) {
          enterRest(m, now, 7200 + Math.random() * 4000, 'bored', false);
          return;
        }
        const bounds = getSafeBounds(curSize);
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const tx = clamp(m.x + (wp.x - m.x) * 0.35, bounds.minX, bounds.maxX);
        const ty = clamp(m.y + (wp.y - m.y) * 0.35, bounds.minY, bounds.maxY);
        m.mode = 'arc-glide';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = tx;
        m.targetY = ty;
        m.moveDuration = 2200 + Math.random() * 900;
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * 14;
        m.peekSide = null;
        botRef.current?.setState('bored');
        return;
      }

      const bounds = getSafeBounds(curSize);
      const p = pointerRef.current;
      const cx = m.x + curSize / 2;
      const cy = m.y + curSize / 2;
      const pointerDist = p.active ? Math.hypot(p.x - cx, p.y - cy) : Infinity;
      const pointerRecent = p.active && now - p.lastMoveAt < 14000;

      // 活泼粘人：优先考虑中远距离主动悄悄凑近鼠标（不挡光标点击）
      if (
        pointerRecent &&
        pointerDist > 175 &&
        pointerDist < 540 &&
        now - p.lastApproachAt > APPROACH_COOLDOWN_MS &&
        Math.random() < 0.62
      ) {
        const stopDist = Math.max(146, curSize * 1.72);
        const stepRatio = clamp((pointerDist - stopDist) / pointerDist, 0.28, 0.78);
        const tx = clamp(m.x + (p.x - cx) * stepRatio, bounds.minX, bounds.maxX);
        const ty = clamp(m.y + (p.y - cy) * stepRatio, bounds.minY, bounds.maxY);
        if (Math.hypot(tx - m.x, ty - m.y) > 42) {
          p.lastApproachAt = now;
          m.mode = 'peek-cursor';
          m.modeStart = now;
          m.startX = m.x;
          m.startY = m.y;
          m.targetX = tx;
          m.targetY = ty;
          const dist = Math.hypot(tx - m.x, ty - m.y);
          m.moveDuration = clamp(dist * 9.8, 1050, 2000);
          m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 22);
          m.peekSide = null;
          m.morphPlayUntil = 0;
          m.scaleX = 0.93;
          m.scaleY = 1.08;
          botRef.current?.setState('curious');
          botRef.current?.poke('nod');
          return;
        }
      }

      const roll = Math.random();
      if (roll < 0.22) {
        // 原地自得其乐：短时演示现成 morph 灵动形态（bouncing / orbit / radar / writing）
        const playPool: readonly GrokBotState[] = [...MORPH_PLAY_STATES, 'writing', 'humming'];
        const playState = pickOne(playPool);
        const playDur = 2100 + Math.random() * 750;
        m.mode = 'rest';
        m.modeStart = now;
        m.modeUntil = now + 5400 + Math.random() * 3200;
        m.morphPlayUntil = now + playDur;
        m.peekSide = null;
        m.restGlances = [];
        m.scaleX = 0.92;
        m.scaleY = 1.09;
        botRef.current?.setState(playState);
        if (playState === 'bouncing') {
          botRef.current?.poke('bounce');
        } else if (playState === 'humming') {
          emitAmbientBurst('note');
        }
        return;
      }
      if (roll < 0.48) {
        // 轻快小跳步
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const dist = Math.hypot(wp.x - m.x, wp.y - m.y);
        m.mode = 'hop-walk';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = wp.x;
        m.targetY = wp.y;
        m.hopCount = clamp(Math.round(dist / 92), 3, 6);
        m.hopHeight = 14 + Math.random() * 10;
        m.moveDuration = m.hopCount * (440 + Math.random() * 90);
        m.lastHopIndex = -1;
        m.peekSide = null;
        m.morphPlayUntil = 0;
        m.scaleX = 0.91;
        m.scaleY = 1.1;
        botRef.current?.setState(Math.random() < 0.5 ? 'playful' : 'happy');
        botRef.current?.poke('bounce');
        if (Math.random() < 0.18) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.roamPlay), {
            durationMs: 3600,
            scene: 'selfAction',
          });
        }
      } else if (roll < 0.72) {
        // 弧线滑翔巡游
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const dist = Math.hypot(wp.x - m.x, wp.y - m.y);
        m.mode = 'arc-glide';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = wp.x;
        m.targetY = wp.y;
        m.moveDuration = clamp(dist * 9.8, 1500, 3200);
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 34);
        m.peekSide = null;
        m.morphPlayUntil = 0;
        m.scaleX = 0.94;
        m.scaleY = 1.07;
        botRef.current?.setState(Math.random() < 0.45 ? 'humming' : 'playful');
        botRef.current?.blink();
      } else if (roll < 0.87) {
        // 靠边探头张望
        const edge = pickEdgePeekTarget(curSize);
        const dist = Math.hypot(edge.x - m.x, edge.y - m.y);
        m.mode = 'edge-peek';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = edge.x;
        m.targetY = edge.y;
        m.moveDuration = clamp(dist * 9.5, 1300, 2900);
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 24);
        m.peekSide = edge.side;
        m.morphPlayUntil = 0;
        m.scaleX = 0.94;
        m.scaleY = 1.06;
        botRef.current?.setState('curious');
      } else {
        // 原地撒欢绕小圈
        const rx = 24 + Math.random() * 18;
        const ry = 16 + Math.random() * 12;
        m.orbitCenterX = clamp(m.x, bounds.minX + rx, bounds.maxX - rx);
        m.orbitCenterY = clamp(m.y, bounds.minY + ry, bounds.maxY - ry);
        m.orbitRx = rx;
        m.orbitRy = ry;
        m.orbitDir = Math.random() < 0.5 ? 1 : -1;
        m.orbitTurns = Math.random() < 0.55 ? 1 : 1.5;
        m.mode = 'orbit-play';
        m.modeStart = now;
        m.moveDuration = 1900 + Math.random() * 750;
        m.peekSide = null;
        m.morphPlayUntil = 0;
        m.scaleX = 0.9;
        m.scaleY = 1.12;
        botRef.current?.setState(Math.random() < 0.5 ? 'excited' : 'laughing');
        botRef.current?.poke('spin', 1);
        if (Math.random() < 0.24) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.roamPlay), {
            durationMs: 3600,
            scene: 'selfAction',
          });
        }
      }
    };

    const updatePopupPlacement = (x: number, y: number) => {
      const nextLayout = computePetQuickMenuLayout({
        x,
        y,
        petSize: petSizeRef.current,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        reducedMotion,
      });
      setMenuLayout((prev) =>
        isSamePetQuickMenuLayout(prev, nextLayout) ? prev : nextLayout
      );
    };

    const stopLoop = () => {
      running = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden || !visibleRef.current) {
        running = false;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const m = motionRef.current;
      const curSize = petSizeRef.current;
      const isEngaged = engagedRef.current || menuHoverRef.current;
      const isDragging = draggingRef.current;
      const isPaused = roamPausedRef.current;
      const bounds = getSafeBounds(curSize);

      if (isDragging) {
        running = false;
        return;
      }

      if (reducedMotion) {
        m.vx = 0;
        m.vy = 0;
        m.tiltDeg = 0;
        m.scaleX = 1;
        m.scaleY = 1;
        m.vScaleX = 0;
        m.vScaleY = 0;
        syncAnchorPosition(m.x, m.y, 0, 0, 1, 1);
        updatePopupPlacement(m.x, m.y);
        running = false;
        return;
      }

      stepSquashSpring(m, dt);
      let extraBobY = 0;

      if (isEngaged || isPaused) {
        const damp = Math.exp(-8.5 * dt);
        m.vx *= damp;
        m.vy *= damp;
        let nextX = m.x + m.vx * dt;
        let nextY = m.y + m.vy * dt;
        if (nextX < bounds.minX || nextX > bounds.maxX) {
          nextX = clamp(nextX, bounds.minX, bounds.maxX);
          m.vx *= -0.45;
          m.scaleX = 0.89;
          m.scaleY = 1.1;
        }
        if (nextY < bounds.minY || nextY > bounds.maxY) {
          nextY = clamp(nextY, bounds.minY, bounds.maxY);
          m.vy *= -0.45;
          m.scaleX = 1.1;
          m.scaleY = 0.89;
        }
        m.x = nextX;
        m.y = nextY;
        m.tiltDeg *= Math.exp(-10 * dt);

        if (m.pendingPersistAfterSlide && Math.hypot(m.vx, m.vy) < 4) {
          m.pendingPersistAfterSlide = false;
          updateSettings({
            aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
          });
        }

        if (isPaused && !isEngaged) {
          const bobDecay = Math.sin(m.bobPhase) * Math.exp(-8 * dt);
          const scaleSettled =
            Math.abs(m.scaleX - 1) < 0.004 &&
            Math.abs(m.scaleY - 1) < 0.004 &&
            Math.hypot(m.vScaleX, m.vScaleY) < 0.02;
          if (
            Math.hypot(m.vx, m.vy) < 0.4 &&
            Math.abs(m.tiltDeg) < 0.08 &&
            Math.abs(bobDecay) < 0.06 &&
            scaleSettled
          ) {
            m.vx = 0;
            m.vy = 0;
            m.tiltDeg = 0;
            m.bobPhase = 0;
            m.scaleX = 1;
            m.scaleY = 1;
            m.vScaleX = 0;
            m.vScaleY = 0;
            syncAnchorPosition(m.x, m.y, 0, 0, 1, 1);
            updatePopupPlacement(m.x, m.y);
            running = false;
            return;
          }
          m.bobPhase *= Math.exp(-6 * dt);
          syncAnchorPosition(
            m.x,
            m.y,
            Math.sin(m.bobPhase) * 3.2,
            m.tiltDeg,
            m.scaleX,
            m.scaleY
          );
          rafId = window.requestAnimationFrame(tick);
          return;
        }
      } else if (
        m.mode === 'arc-glide' ||
        m.mode === 'edge-peek' ||
        m.mode === 'peek-cursor'
      ) {
        const u = clamp((now - m.modeStart) / Math.max(400, m.moveDuration), 0, 1);
        const eased = easeInOutSine(u);
        const dx = m.targetX - m.startX;
        const dy = m.targetY - m.startY;
        const len = Math.max(1, Math.hypot(dx, dy));
        const perpX = -dy / len;
        const perpY = dx / len;
        const arcOffset = Math.sin(Math.PI * u) * m.arcAmp;
        const nextX = clamp(m.startX + dx * eased + perpX * arcOffset, bounds.minX, bounds.maxX);
        const nextY = clamp(m.startY + dy * eased + perpY * arcOffset, bounds.minY, bounds.maxY);

        m.vx = clamp((nextX - m.x) / dt, -260, 260);
        m.vy = clamp((nextY - m.y) / dt, -260, 260);
        m.x = nextX;
        m.y = nextY;

        const targetTilt = clamp(m.vx * 0.065, -9.5, 9.5);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-9 * dt));

        const speed = Math.hypot(m.vx, m.vy);
        if (speed > 10 && !isPointerClaimingGaze(now, m, curSize)) {
          botRef.current?.setGaze([
            clamp(m.vx / 110, -0.82, 0.82),
            clamp(-m.vy / 110, -0.58, 0.58),
          ]);
        }

        if (u >= 1) {
          if (m.mode === 'edge-peek') {
            const lookInward: [number, number] = [m.peekSide === 'left' ? 0.78 : -0.78, 0.08];
            enterRest(m, now, 5400 + Math.random() * 3400, 'curious', true);
            if (!isPointerClaimingGaze(now, m, curSize)) {
              botRef.current?.setGaze(lookInward);
            }
            botRef.current?.poke('nod');
            if (Math.random() < 0.28) {
              speakWithPresence(pickFreshLine(tRef.current.aiPetLines.roamPeek), {
                durationMs: 4000,
                scene: 'selfAction',
              });
            }
          } else if (m.mode === 'peek-cursor') {
            enterRest(m, now, 5200 + Math.random() * 3000, 'happy', true);
            const p = pointerRef.current;
            const span = Math.max(curSize * 1.9, 120);
            botRef.current?.setGaze([
              clamp((p.x - (m.x + curSize / 2)) / span, -0.88, 0.88),
              clamp(-(p.y - (m.y + curSize / 2)) / span, -0.72, 0.72),
            ]);
            botRef.current?.poke('nod');
            botRef.current?.blink();
            if (Math.random() < 0.36) {
              speakWithPresence(pickFreshLine(tRef.current.aiPetLines.approach), {
                durationMs: 4000,
                scene: 'selfAction',
              });
            }
          } else {
            enterRest(m, now, 5200 + Math.random() * 4600, undefined, true);
          }
        }
      } else if (m.mode === 'hop-walk') {
        const u = clamp((now - m.modeStart) / Math.max(600, m.moveDuration), 0, 1);
        const hopProgress = u * m.hopCount;
        const hopIdx = Math.min(m.hopCount - 1, Math.floor(hopProgress));
        const h = hopProgress - hopIdx;

        if (hopIdx !== m.lastHopIndex) {
          m.lastHopIndex = hopIdx;
          if (hopIdx > 0) {
            m.scaleX = 1.13;
            m.scaleY = 0.87;
            m.vScaleX = 0;
            m.vScaleY = 0;
          } else {
            m.scaleX = 0.91;
            m.scaleY = 1.1;
            m.vScaleX = 0;
            m.vScaleY = 0;
          }
        }

        const stepU = (hopIdx + easeInOutSine(h)) / m.hopCount;
        const nextX = clamp(
          m.startX + (m.targetX - m.startX) * stepU,
          bounds.minX,
          bounds.maxX
        );
        const nextY = clamp(
          m.startY + (m.targetY - m.startY) * stepU,
          bounds.minY,
          bounds.maxY
        );
        m.vx = clamp((nextX - m.x) / dt, -260, 260);
        m.vy = clamp((nextY - m.y) / dt, -260, 260);
        m.x = nextX;
        m.y = nextY;

        extraBobY = -Math.sin(Math.PI * h) * m.hopHeight;
        const targetTilt = clamp(m.vx * 0.08 + Math.cos(Math.PI * h) * 3.5, -11, 11);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));

        if (!isPointerClaimingGaze(now, m, curSize)) {
          botRef.current?.setGaze([
            clamp((m.targetX - m.x) / 140, -0.82, 0.82),
            clamp(-(m.targetY - m.y) / 140 + Math.sin(Math.PI * h) * 0.25, -0.6, 0.65),
          ]);
        }

        if (u >= 1) {
          enterRest(m, now, 5200 + Math.random() * 4200, 'happy', true);
          botRef.current?.poke('nod');
        }
      } else if (m.mode === 'orbit-play') {
        const u = clamp((now - m.modeStart) / Math.max(800, m.moveDuration), 0, 1);
        const eased = easeInOutSine(u);
        const angle = eased * Math.PI * 2 * m.orbitTurns * m.orbitDir;
        const env = Math.sin(Math.PI * u);
        const nextX = clamp(
          m.orbitCenterX + Math.sin(angle) * m.orbitRx * env,
          bounds.minX,
          bounds.maxX
        );
        const nextY = clamp(
          m.orbitCenterY + (1 - Math.cos(angle)) * m.orbitRy * 0.65 * env,
          bounds.minY,
          bounds.maxY
        );
        m.vx = clamp((nextX - m.x) / dt, -260, 260);
        m.vy = clamp((nextY - m.y) / dt, -260, 260);
        m.x = nextX;
        m.y = nextY;
        const targetTilt = clamp(m.vx * 0.09, -12, 12);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));

        if (!isPointerClaimingGaze(now, m, curSize)) {
          botRef.current?.setGaze([
            clamp(m.vx / 95, -0.85, 0.85),
            clamp(-m.vy / 95, -0.6, 0.6),
          ]);
        }

        if (u >= 1) {
          enterRest(m, now, 5000 + Math.random() * 3600, 'proud', true);
          botRef.current?.poke('bounce');
        }
      } else {
        // rest 阶段：处理惯性滑行、张望微剧本与空闲犯困演变
        const damp = Math.exp(-7.2 * dt);
        m.vx *= damp;
        m.vy *= damp;
        if (Math.hypot(m.vx, m.vy) > 0.5) {
          let nextX = m.x + m.vx * dt;
          let nextY = m.y + m.vy * dt;
          if (nextX < bounds.minX || nextX > bounds.maxX) {
            nextX = clamp(nextX, bounds.minX, bounds.maxX);
            m.vx *= -0.45;
            m.scaleX = 0.89;
            m.scaleY = 1.1;
          }
          if (nextY < bounds.minY || nextY > bounds.maxY) {
            nextY = clamp(nextY, bounds.minY, bounds.maxY);
            m.vy *= -0.45;
            m.scaleX = 1.1;
            m.scaleY = 0.89;
          }
          m.x = nextX;
          m.y = nextY;
        } else if (m.pendingPersistAfterSlide) {
          m.pendingPersistAfterSlide = false;
          updateSettings({
            aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
          });
        }

        const restTiltTarget =
          m.peekSide === 'left' ? 5.5 : m.peekSide === 'right' ? -5.5 : 0;
        m.tiltDeg += (restTiltTarget - m.tiltDeg) * (1 - Math.exp(-7 * dt));

        if (m.morphPlayUntil > 0 && now >= m.morphPlayUntil) {
          m.morphPlayUntil = 0;
          if (m.restMood === 'active') {
            botRef.current?.setState(Math.random() < 0.55 ? 'happy' : 'idle');
          }
        }

        const idleMs = now - lastUserActivityRef.current;
        if (idleMs > IDLE_SLEEP_MS && m.restMood !== 'sleeping') {
          m.restMood = 'sleeping';
          m.restGlances = [];
          m.morphPlayUntil = 0;
          m.peekSide = null;
          setIsSleepingUi(true);
          botRef.current?.setGaze(null);
          botRef.current?.setState('sleeping');
          if (!m.sleepAnnounced) {
            m.sleepAnnounced = true;
            speakWithPresence(pickFreshLine(tRef.current.aiPetLines.sleepy), {
              durationMs: 4200,
              scene: 'selfAction',
            });
          }
        } else if (idleMs > IDLE_DROWSY_MS && m.restMood !== 'drowsy' && m.restMood !== 'sleeping') {
          m.restMood = 'drowsy';
          m.morphPlayUntil = 0;
          m.modeUntil = now + 10000;
          botRef.current?.setState('drowsy');
        } else if (idleMs > IDLE_BORED_MS && m.restMood === 'active') {
          m.restMood = 'bored';
          m.morphPlayUntil = 0;
          m.modeUntil = now + 8000;
          botRef.current?.setState('bored');
        }

        const pointerNearby = isPointerClaimingGaze(now, m, curSize);

        if (!pointerNearby && m.restMood !== 'sleeping') {
          for (const step of m.restGlances) {
            if (!step.done && now >= step.at) {
              step.done = true;
              botRef.current?.setGaze(step.gaze);
              if (step.action === 'blink') {
                botRef.current?.blink();
              } else if (step.action === 'nod') {
                botRef.current?.poke('nod');
              } else if (step.action === 'bounce' && m.restMood === 'active') {
                botRef.current?.poke('bounce');
                m.scaleX = 0.92;
                m.scaleY = 1.09;
              }
            }
          }
        }

        if (now >= m.modeUntil && m.restMood !== 'sleeping') {
          startNextRoamScript(m, now, curSize);
        }
      }

      const isSleeping = m.mode === 'rest' && m.restMood === 'sleeping';
      const bobSpeed = isSleeping
        ? 1.15
        : m.mode !== 'rest' && !isEngaged && !isPaused
        ? 3.6
        : 2.1;
      const bobAmp = isSleeping ? 2.0 : m.mode === 'hop-walk' ? 1.4 : 3.4;
      m.bobPhase += dt * bobSpeed;
      const bobY = Math.sin(m.bobPhase) * bobAmp + extraBobY;
      syncAnchorPosition(m.x, m.y, bobY, m.tiltDeg, m.scaleX, m.scaleY);

      if (now - m.lastAlignCheck > 180) {
        m.lastAlignCheck = now;
        updatePopupPlacement(m.x, m.y);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      const m = motionRef.current;
      const bounds = getSafeBounds(petSizeRef.current);
      m.x = clamp(m.x, bounds.minX, bounds.maxX);
      m.y = clamp(m.y, bounds.minY, bounds.maxY);
      updatePopupPlacement(m.x, m.y);
      if (reducedMotion) {
        syncAnchorPosition(m.x, m.y, 0, 0, 1, 1);
        return;
      }
      if (running || document.hidden || !visibleRef.current || draggingRef.current) {
        return;
      }
      running = true;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    wakePhysicsRef.current = wake;
    const initM = motionRef.current;
    const resumeNow = performance.now();
    lastUserActivityRef.current = resumeNow;
    pointerRef.current.active = false;
    initM.mode = 'rest';
    initM.modeStart = resumeNow;
    initM.modeUntil = resumeNow + 2600;
    initM.targetX = initM.x;
    initM.targetY = initM.y;
    initM.vx = 0;
    initM.vy = 0;
    initM.tiltDeg = 0;
    initM.scaleX = 1;
    initM.scaleY = 1;
    initM.vScaleX = 0;
    initM.vScaleY = 0;
    initM.peekSide = null;
    initM.restGlances = [];
    syncAnchorPosition(initM.x, initM.y, 0, 0, 1, 1);
    wake();

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        const now = performance.now();
        const m = motionRef.current;
        lastUserActivityRef.current = now;
        if (m.mode !== 'rest') {
          m.mode = 'rest';
          m.modeStart = now;
          m.modeUntil = now + 2200;
          m.targetX = m.x;
          m.targetY = m.y;
          m.vx = 0;
          m.vy = 0;
          m.peekSide = null;
          m.restGlances = [];
        }
        wake();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      wakePhysicsRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopLoop();
    };
  }, [pickFreshLine, reducedMotion, speakWithPresence, updateSettings, visible]);

  const handleBodyPointerEnter = () => {
    bodyHoverRef.current = true;
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
    if (draggingRef.current || suppressedRef.current || menuOpenRef.current) return;
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
    }
    menuHoverTimerRef.current = window.setTimeout(() => {
      menuHoverTimerRef.current = null;
      if (
        bodyHoverRef.current &&
        !draggingRef.current &&
        !suppressedRef.current &&
        dragSessionRef.current === null
      ) {
        menuOpenRef.current = true;
        setMenuOpen(true);
      }
    }, MENU_HOVER_DELAY_MS);
  };

  const handleBodyPointerLeave = () => {
    bodyHoverRef.current = false;
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
      menuHoverTimerRef.current = null;
    }
    if (menuOpenRef.current && !menuHoverRef.current) {
      scheduleMenuClose();
    }
  };

  const handlePetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    clearDragPressTimers(dragSessionRef.current);
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
      menuHoverTimerRef.current = null;
    }
    const m = motionRef.current;
    const now = performance.now();
    lastUserActivityRef.current = now;
    const session: NonNullable<typeof dragSessionRef.current> = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: m.x,
      originY: m.y,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0,
      moved: false,
      longPressed: false,
      chargeTriggered: false,
      chargeTimer: null,
      longPressTimer: null,
    };

    session.chargeTimer = window.setTimeout(() => {
      session.chargeTimer = null;
      if (dragSessionRef.current !== session || session.moved) return;
      session.chargeTriggered = true;
      if (!reducedMotion) {
        impulseSquash(1.1, 0.9);
      }
      botRef.current?.setState('shy');
      botRef.current?.setExpression('squinted', { throughBlink: true });
    }, 180);

    session.longPressTimer = window.setTimeout(() => {
      session.longPressTimer = null;
      if (dragSessionRef.current !== session || session.moved) return;
      session.longPressed = true;
      session.chargeTriggered = false;
      triggerComfortSequence();
      scheduleTransient(() => {
        if (visibleRef.current && !draggingRef.current) {
          botRef.current?.poke('spin', 1);
        }
      }, 420);
    }, 560);

    dragSessionRef.current = session;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - session.startClientX;
    const dy = e.clientY - session.startClientY;

    if (!session.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      clearDragPressTimers(session);
      clearMenuTimers();
      menuOpenRef.current = false;
      setMenuOpen(false);
      session.moved = true;
      draggingRef.current = true;
      setDragging(true);
      botRef.current?.setGaze(null);
      botRef.current?.setState('dragging');
    }

    if (session.moved) {
      const dtSec = Math.max(0.008, (now - session.lastTime) / 1000);
      const instVx = (e.clientX - session.lastClientX) / dtSec;
      const instVy = (e.clientY - session.lastClientY) / dtSec;
      session.vx = session.vx * 0.55 + instVx * 0.45;
      session.vy = session.vy * 0.55 + instVy * 0.45;
      session.lastClientX = e.clientX;
      session.lastClientY = e.clientY;
      session.lastTime = now;

      const bounds = getSafeBounds(petSizeRef.current);
      const nextX = clamp(session.originX + dx, bounds.minX, bounds.maxX);
      const nextY = clamp(session.originY + dy, bounds.minY, bounds.maxY);
      const m = motionRef.current;
      m.x = nextX;
      m.y = nextY;
      m.vx = 0;
      m.vy = 0;
      m.restMood = 'active';
      m.peekSide = null;
      m.morphPlayUntil = 0;
      const targetTilt = clamp(session.vx * 0.018, -14, 14);
      m.tiltDeg = m.tiltDeg * 0.65 + targetTilt * 0.35;
      const speed = Math.hypot(session.vx, session.vy);
      const stretch = reducedMotion ? 0 : clamp(speed / 1900, 0, 0.11);
      const sx = 1 - stretch * 0.6;
      const sy = 1 + stretch;
      if (anchorRef.current) {
        anchorRef.current.style.transform = `translate3d(${nextX.toFixed(2)}px, ${nextY.toFixed(2)}px, 0)`;
      }
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = `translate3d(0, 0, 0) rotate(${m.tiltDeg.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      }
      if (shadowRef.current) {
        shadowRef.current.style.opacity = '0.14';
        shadowRef.current.style.transform = 'translateX(-50%) scale(0.76)';
      }
    }
  };

  const handlePetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    clearDragPressTimers(session);
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (session.moved) {
      draggingRef.current = false;
      setDragging(false);
      const now = performance.now();
      const m = motionRef.current;
      m.mode = 'rest';
      m.modeStart = now;
      m.modeUntil = now + 4600;
      m.restMood = 'active';
      m.restGlances = buildRestGlanceScript(now, 4600);
      m.targetX = m.x;
      m.targetY = m.y;
      m.vx = reducedMotion ? 0 : clamp(session.vx * 0.22, -240, 240);
      m.vy = reducedMotion ? 0 : clamp(session.vy * 0.22, -240, 240);
      m.pendingPersistAfterSlide = !reducedMotion && Math.hypot(m.vx, m.vy) > 12;
      impulseSquash(1.14, 0.87);
      updateSettings({
        aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
      });
      botRef.current?.setState('happy');
      botRef.current?.poke('bounce');
      speakWithPresence(pickFreshLine(t.aiPetLines.landing), {
        durationMs: 3600,
        scene: 'selfAction',
      });
      wakePhysicsRef.current?.();
      return;
    }

    if (session.longPressed) {
      if (!reducedMotion) {
        impulseSquash(1.08, 0.93);
      }
      return;
    }

    if (session.chargeTriggered) {
      botRef.current?.setExpression('neutral', { throughBlink: true });
      botRef.current?.setState('happy');
    }

    impulseSquash(0.92, 1.09);
    botRef.current?.poke('nod');
    onOpenAssistant();
  };

  const handlePetPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    clearDragPressTimers(session);
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (session.moved) {
      draggingRef.current = false;
      setDragging(false);
      const m = motionRef.current;
      m.tiltDeg = 0;
      m.scaleX = 1;
      m.scaleY = 1;
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)';
      }
      botRef.current?.setState('idle');
      wakePhysicsRef.current?.();
    }
  };

  const handlePetContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggingRef.current || suppressedRef.current) return;
    clearMenuTimers();
    lastUserActivityRef.current = performance.now();
    engagedRef.current = true;
    menuOpenRef.current = true;
    setEngaged(true);
    setMenuOpen(true);
    impulseSquash(0.94, 1.07);
    const bot = botRef.current;
    if (bot) {
      bot.setState('curious');
      bot.poke('nod');
    }
  };

  const handlePoke = useCallback(() => {
    const now = performance.now();
    lastUserActivityRef.current = now;
    const streak = pokeStreakRef.current;
    const nextCount = now - streak.lastAt < 4000 ? streak.count + 1 : 1;
    streak.count = nextCount;
    streak.lastAt = now;

    if (nextCount >= 3) {
      streak.count = 0;
      const updated = applyPetAction(lifeStateRef.current, 'poke-dizzy');
      const shouldGrump = updated.mood < 68 || Math.random() < 0.55;
      if (shouldGrump) {
        grumpyUntilRef.current = now + 8500;
      }
      commitLifeUpdate(updated);
      impulseSquash(1.18, 0.84);
      botRef.current?.setState(shouldGrump ? 'angry' : Math.random() < 0.5 ? 'shy' : 'laughing');
      botRef.current?.setExpression('squinted', { throughBlink: true });
      botRef.current?.poke('spin', 2);
      speakWithPresence(
        pickFreshLine(shouldGrump ? t.aiPetLines.grumpy : t.aiPetLines.pokeDizzy),
        {
          durationMs: 4000,
          scene: shouldGrump ? 'grumpy' : 'pokeDizzy',
        }
      );
      return;
    }

    commitLifeUpdate(applyPetAction(lifeStateRef.current, 'poke'));
    const kind = nextCount === 2 ? 'spin' : pickOne(POKE_KINDS);
    impulseSquash(kind === 'bounce' ? 0.88 : 1.12, kind === 'bounce' ? 1.14 : 0.89);
    botRef.current?.setState(kind === 'spin' ? 'excited' : 'happy');
    botRef.current?.poke(kind, 1);
    speakWithPresence(pickFreshLine(t.aiPetLines.poke), {
      durationMs: 3800,
      scene: 'normal',
    });
  }, [commitLifeUpdate, impulseSquash, pickFreshLine, speakWithPresence, t]);

  const handleQuickWallpaper = useCallback(() => {
    impulseSquash(0.88, 1.13);
    spawnConfetti(12);
    botRef.current?.setState('excited');
    botRef.current?.poke('bounce');
    onNextWallpaper();
    pushDanmaku(t.aiPetWallpaperChanged, undefined, 3600);
  }, [impulseSquash, onNextWallpaper, pushDanmaku, spawnConfetti, t]);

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
    m.restMood = 'active';
    m.morphPlayUntil = 0;
    m.sleepAnnounced = false;
    updateSettings({
      aiPetRoamPaused: nextPaused,
      aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
    });
    if (nextPaused) {
      botRef.current?.setState('idle');
      pushDanmaku(t.aiPetRoamPausedMsg, undefined, 3400);
    } else {
      m.modeUntil = now + 750;
      impulseSquash(0.89, 1.12);
      botRef.current?.setState('playful');
      botRef.current?.poke('bounce');
      pushDanmaku(t.aiPetRoamResumedMsg, undefined, 3400);
    }
  }, [impulseSquash, pushDanmaku, t, updateSettings]);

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

  const danmakuPositionClass = menuLayout.danmakuSide === 'above' ? 'bottom-full' : 'top-full';
  const danmakuStyle: React.CSSProperties =
    menuLayout.danmakuSide === 'above'
      ? { marginBottom: `${danmakuGapPx}px` }
      : { marginTop: `${danmakuGapPx}px` };

  return (
    <div
      data-ai-pet-layer="true"
      aria-hidden={!visible}
      className={`pointer-events-none fixed inset-0 z-40 overflow-hidden select-none ${
        visible ? '' : 'hidden'
      }`}
    >
      <div
        ref={anchorRef}
        className="pointer-events-none absolute top-0 left-0 will-change-transform"
        style={{ width: petSize, height: petSize }}
      >
        <PetDanmakuOverlay
          items={danmakuList}
          isDark={isDark}
          danmakuPositionClass={danmakuPositionClass}
          danmakuAlignClass={danmakuAlignClass}
          danmakuStyle={danmakuStyle}
          onOpenAssistant={(prompt) => {
            primePetBodyOrigin();
            onOpenAssistant(prompt);
          }}
        />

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

        <PetConfettiOverlay bursts={confettiBursts} />

        <PetAmbientOverlay
          isDark={isDark}
          isSleeping={isSleepingUi}
          showDownCloud={petEmotion === 'down' || petEmotion === 'grumpy'}
          juggling={juggling}
          foodFlight={foodFlight}
          bursts={ambientBursts}
        />

        <div
          ref={bodyTiltRef}
          role="button"
          tabIndex={0}
          data-ai-floating-trigger="true"
          aria-label={petName || t.aiWidget}
          onPointerEnter={handleBodyPointerEnter}
          onPointerLeave={handleBodyPointerLeave}
          onPointerDown={handlePetPointerDown}
          onPointerMove={handlePetPointerMove}
          onPointerUp={handlePetPointerUp}
          onPointerCancel={handlePetPointerCancel}
          onContextMenu={handlePetContextMenu}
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
            onPoke={handlePoke}
            onToggleRoam={handleToggleRoam}
            onHidePet={handleHidePet}
          />
        )}
      </div>
    </div>
  );
};
