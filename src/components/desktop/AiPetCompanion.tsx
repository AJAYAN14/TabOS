import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EyeOff,
  Image,
  ListTodo,
  MessageSquareText,
  Palette,
  Pause,
  Play,
  Scaling,
  Sparkles,
} from 'lucide-react';
import {
  createGrokBot,
  type GrokBotInstance,
  type GrokBotPokeKind,
  type GrokBotState,
  type GrokBotTheme,
} from '../../engine/grokBotEngine';
import { getOccurrencesForDate, toDateKey } from '../../engine/calendar';
import { isHabitScheduledToday } from '../../engine/habits';
import { getWeatherIconKind } from '../../platform/weather';
import type { Screen, WeatherSnapshot } from '../../types';
import {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
} from '../../store/slices/persistence';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useT } from '../../i18n';
import { prefersReducedMotion } from '../../utils/spring';
import { LiquidSlider } from '../ui/LiquidControls';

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

interface PetDanmakuItem {
  id: number;
  text: string;
  prompt?: string;
}

interface PetMessageEntry {
  text: string;
  prompt?: string;
  state?: GrokBotState;
}

interface PetConfettiPiece {
  id: number;
  dx: number;
  dy: number;
  rot: number;
  width: number;
  height: number;
  color: string;
  round: boolean;
  delayMs: number;
}

interface PetConfettiBurst {
  id: number;
  pieces: PetConfettiPiece[];
}

const CONFETTI_COLORS = [
  '#ff453a',
  '#ff9f0a',
  '#ffd60a',
  '#30d158',
  '#64d2ff',
  '#0a84ff',
  '#bf5af2',
  '#ff375f',
] as const;

type PetBehaviorMode =
  | 'rest'
  | 'arc-glide'
  | 'hop-walk'
  | 'orbit-play'
  | 'edge-peek'
  | 'peek-cursor';

type RestMoodStage = 'active' | 'bored' | 'drowsy' | 'sleeping';

interface RestGlanceStep {
  at: number;
  gaze: [number, number] | null;
  action?: 'blink' | 'nod' | 'bounce';
  done: boolean;
}

const BOT_VIEWBOX_SIZE = 128;
const SAFE_MARGIN_X = 14;
const SAFE_MARGIN_TOP = 20;
const SAFE_MARGIN_BOTTOM = 118;
const FALLBACK_SAFE_MARGIN_Y = 12;
const DRAG_THRESHOLD_PX = 6;
const NOTICE_MIN_RADIUS = 320;
const STARTLE_SPEED_PX_S = 1350;
const STARTLE_COOLDOWN_MS = 7000;
const APPROACH_COOLDOWN_MS = 22000;
const IDLE_BORED_MS = 45000;
const IDLE_DROWSY_MS = 90000;
const IDLE_SLEEP_MS = 140000;

function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = normalizeAiPetColor(hex).slice(1);
  return [
    parseInt(normalized.slice(0, 2), 16) / 255,
    parseInt(normalized.slice(2, 4), 16) / 255,
    parseInt(normalized.slice(4, 6), 16) / 255,
  ];
}

function buildBotTheme(color: string): GrokBotTheme {
  const normalized = normalizeAiPetColor(color);
  return {
    ink: hexToRgbTuple(normalized),
    spot: [0, 0, 0],
    inkPaint: normalized,
    spotPaint: '#000000',
    cutout: false,
  };
}

const REST_STATES: readonly GrokBotState[] = [
  'idle',
  'curious',
  'humming',
  'playful',
  'happy',
  'excited',
  'laughing',
  'proud',
  'shy',
  'celebrate',
];

const POKE_KINDS: readonly GrokBotPokeKind[] = ['bounce', 'spin', 'nod'];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : ''
  );
}

function getSafeBounds(petSize: number): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const minX = SAFE_MARGIN_X;
  const maxX = Math.max(minX, vw - petSize - SAFE_MARGIN_X);

  const hasVerticalRoom = vh >= petSize + SAFE_MARGIN_TOP + SAFE_MARGIN_BOTTOM + 24;
  const minY = hasVerticalRoom ? SAFE_MARGIN_TOP : FALLBACK_SAFE_MARGIN_Y;
  const maxY = Math.max(
    minY,
    vh - petSize - (hasVerticalRoom ? SAFE_MARGIN_BOTTOM : FALLBACK_SAFE_MARGIN_Y)
  );
  return { minX, maxX, minY, maxY };
}

function resolveInitialPos(
  petSize: number,
  savedPos?: { x: number; y: number } | null
): { x: number; y: number } {
  const bounds = getSafeBounds(petSize);
  if (
    savedPos &&
    Number.isFinite(savedPos.x) &&
    Number.isFinite(savedPos.y)
  ) {
    return {
      x: clamp(savedPos.x, bounds.minX, bounds.maxX),
      y: clamp(savedPos.y, bounds.minY, bounds.maxY),
    };
  }
  return {
    x: clamp(bounds.maxX - 24, bounds.minX, bounds.maxX),
    y: clamp(bounds.maxY - 16, bounds.minY, bounds.maxY),
  };
}

function pickRandomWaypoint(
  currentX: number,
  currentY: number,
  petSize: number
): { x: number; y: number } {
  const bounds = getSafeBounds(petSize);
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);

  for (let attempt = 0; attempt < 6; attempt++) {
    const tx = bounds.minX + Math.random() * width;
    const ty = bounds.minY + Math.random() * height;
    if (Math.hypot(tx - currentX, ty - currentY) > Math.min(200, width * 0.3)) {
      return {
        x: clamp(tx, bounds.minX, bounds.maxX),
        y: clamp(ty, bounds.minY, bounds.maxY),
      };
    }
  }

  return {
    x: clamp(bounds.minX + Math.random() * width, bounds.minX, bounds.maxX),
    y: clamp(bounds.minY + Math.random() * height, bounds.minY, bounds.maxY),
  };
}

function pickEdgePeekTarget(petSize: number): {
  x: number;
  y: number;
  side: 'left' | 'right';
} {
  const bounds = getSafeBounds(petSize);
  const side: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
  const insetX = 8 + Math.random() * 18;
  const x =
    side === 'left'
      ? clamp(bounds.minX + insetX, bounds.minX, bounds.maxX)
      : clamp(bounds.maxX - insetX, bounds.minX, bounds.maxX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const y = clamp(bounds.minY + height * (0.16 + Math.random() * 0.64), bounds.minY, bounds.maxY);
  return { x, y, side };
}

function easeInOutSine(u: number): number {
  const t = clamp(u, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function buildRestGlanceScript(now: number, durationMs: number): RestGlanceStep[] {
  if (durationMs < 2400 || Math.random() < 0.25) return [];
  const firstDir = Math.random() < 0.5 ? -1 : 1;
  const steps: RestGlanceStep[] = [
    {
      at: now + 850 + Math.random() * 450,
      gaze: [firstDir * (0.55 + Math.random() * 0.28), (Math.random() - 0.35) * 0.35],
      action: 'blink',
      done: false,
    },
    {
      at: now + 1950 + Math.random() * 650,
      gaze: [-firstDir * (0.5 + Math.random() * 0.3), (Math.random() - 0.3) * 0.35],
      done: false,
    },
    {
      at: now + Math.min(durationMs - 450, 3150 + Math.random() * 650),
      gaze: null,
      action: Math.random() < 0.38 ? 'nod' : Math.random() < 0.22 ? 'bounce' : 'blink',
      done: false,
    },
  ];
  return steps;
}

function extractLatestWeatherSnapshot(screens: readonly Screen[]): WeatherSnapshot | null {
  let latest: WeatherSnapshot | null = null;
  const consider = (snap?: WeatherSnapshot | null) => {
    if (!snap || !snap.temp) return;
    if (!latest || (snap.updatedAt ?? 0) > (latest.updatedAt ?? 0)) {
      latest = snap;
    }
  };
  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'weather') {
        consider(item.data.cached);
      } else if (item.data.type === 'stack') {
        for (const child of item.data.items) {
          if (child.type === 'weather') {
            consider(child.cached);
          }
        }
      }
    }
  }
  return latest;
}

interface WeatherInsights {
  humidity?: number;
  rainSoon: boolean;
  rainInHours?: { hours: number; pop: number };
  rainZero: boolean;
  rainLowChance?: number;
  uvIndex?: number;
  aqi?: number;
}

function analyzeWeatherInsights(
  weather: WeatherSnapshot,
  nowMs: number,
  isNight: boolean
): WeatherInsights {
  const currentKind = getWeatherIconKind(weather.icon, isNight);
  const currentlyWet =
    currentKind === 'rain' || currentKind === 'storm' || currentKind === 'snow';
  const humidityRaw = Number(weather.humidity);
  const humidity = Number.isFinite(humidityRaw) ? Math.round(humidityRaw) : undefined;
  const uvRaw = Number(weather.uvIndex);
  const uvIndex = Number.isFinite(uvRaw) ? Math.round(uvRaw) : undefined;
  const aqiRaw = Number(weather.aqi);
  const aqi = Number.isFinite(aqiRaw) ? Math.round(aqiRaw) : undefined;

  let rainSoon = false;
  let rainInHours: { hours: number; pop: number } | undefined;
  let rainZero = false;
  let rainLowChance: number | undefined;

  if (!currentlyWet) {
    const minutelyItems = weather.minutely?.items ?? [];
    for (const item of minutelyItems) {
      const fxMs = Date.parse(item.fxTime);
      const precipVal = Number(item.precip);
      if (
        Number.isFinite(fxMs) &&
        fxMs >= nowMs - 5 * 60_000 &&
        fxMs <= nowMs + 120 * 60_000 &&
        Number.isFinite(precipVal) &&
        precipVal >= 0.05
      ) {
        rainSoon = true;
        break;
      }
    }

    const hourly = weather.hourly ?? [];
    const futureHorizonMs = nowMs + 12 * 3600_000;
    let hasFutureHourly = false;
    let hasPopData = false;
    let maxPop = 0;
    let anyWetIcon = false;

    for (const slot of hourly) {
      const fxMs = Date.parse(slot.fxTime);
      if (!Number.isFinite(fxMs) || fxMs <= nowMs || fxMs > futureHorizonMs) {
        continue;
      }
      hasFutureHourly = true;
      const slotKind = getWeatherIconKind(slot.icon, isNight);
      const isWetSlot =
        slotKind === 'rain' || slotKind === 'storm' || slotKind === 'snow';
      if (isWetSlot) anyWetIcon = true;

      const popVal = slot.pop !== undefined ? Number(slot.pop) : NaN;
      if (Number.isFinite(popVal)) {
        hasPopData = true;
        if (popVal > maxPop) maxPop = popVal;
      }

      if (!rainInHours && ((Number.isFinite(popVal) && popVal >= 40) || isWetSlot)) {
        const hours = Math.max(1, Math.round((fxMs - nowMs) / 3600_000));
        const pop = Number.isFinite(popVal) ? Math.round(popVal) : 60;
        rainInHours = { hours, pop };
      }
    }

    if (!rainSoon && !rainInHours && hasFutureHourly) {
      if (hasPopData && maxPop === 0 && !anyWetIcon) {
        rainZero = true;
      } else if (hasPopData && maxPop > 0 && maxPop < 40) {
        rainLowChance = Math.round(maxPop);
      }
    }
  }

  return {
    humidity,
    rainSoon,
    rainInHours,
    rainZero,
    rainLowChance,
    uvIndex,
    aqi,
  };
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
    const timer = window.setInterval(() => {
      setTimeBucketTick((prev) => prev + 1);
    }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const latestWeather = useMemo(
    () => extractLatestWeatherSnapshot(screens),
    [screens]
  );

  const petSize = clampAiPetSize(rawPetSize);
  const petColor = normalizeAiPetColor(rawPetColor);
  const petSizeRef = useRef(petSize);

  const reducedMotion = prefersReducedMotion();
  const roamPaused = reducedMotion || savedRoamPaused === true;

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const bodyTiltRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const botMountRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<GrokBotInstance | null>(null);
  const wakePhysicsRef = useRef<(() => void) | null>(null);

  const [engaged, setEngaged] = useState(false);
  const [menuHover, setMenuHover] = useState(false);
  const [sizeEditorOpen, setSizeEditorOpen] = useState(false);
  const [colorEditorOpen, setColorEditorOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dockSide, setDockSide] = useState<'below' | 'above'>('below');
  const [danmakuSide, setDanmakuSide] = useState<'above' | 'below'>('above');
  const [horizontalAlign, setHorizontalAlign] = useState<'center' | 'left' | 'right'>('center');
  const [danmakuList, setDanmakuList] = useState<PetDanmakuItem[]>([]);
  const [confettiBursts, setConfettiBursts] = useState<PetConfettiBurst[]>([]);
  const confettiSeqRef = useRef(0);

  const engagedRef = useRef(false);
  const menuHoverRef = useRef(false);
  const draggingRef = useRef(false);
  const roamPausedRef = useRef(roamPaused);
  const visibleRef = useRef(visible);
  const suppressedRef = useRef(interactionSuppressed);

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
        modeUntil: now + 3200,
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

  const impulseSquash = useCallback((targetSx: number, targetSy: number) => {
    const m = motionRef.current;
    m.scaleX = targetSx;
    m.scaleY = targetSy;
    m.vScaleX = 0;
    m.vScaleY = 0;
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
    if (!engaged && !menuHoverRef.current) {
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
    }
    wakePhysicsRef.current?.();
  }, [engaged]);

  useEffect(() => {
    menuHoverRef.current = menuHover;
    if (!menuHover && !engagedRef.current) {
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
    }
    wakePhysicsRef.current?.();
  }, [menuHover]);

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
      engagedRef.current = false;
      menuHoverRef.current = false;
      setEngaged(false);
      setMenuHover(false);
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
      botRef.current?.setEmphasis(false);
      botRef.current?.setGaze(null);
    }
  }, [interactionSuppressed]);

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

  useEffect(() => {
    return () => {
      for (const timer of danmakuTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      danmakuTimersRef.current.clear();
      clearTransientTimers();
      clearDragPressTimers(dragSessionRef.current);
    };
  }, [clearDragPressTimers, clearTransientTimers]);

  const dynamicMessages = useMemo<{
    priority: PetMessageEntry[];
    all: PetMessageEntry[];
  }>(() => {
    void timeBucketTick;
    const now = new Date();
    const todayKey = toDateKey(now);
    const topLevelTodos = todos.filter((item) => !item.parentId);
    const pendingTopLevelTodos = topLevelTodos.filter((item) => !item.dateCompleted);
    const scheduledTodayHabits = habits.filter((h) => isHabitScheduledToday(h, now));
    const pendingScheduledHabits = scheduledTodayHabits.filter(
      (h) => !(h.completedDates ?? []).includes(todayKey)
    );
    const todayOccurrences = getOccurrencesForDate(
      todayKey,
      calendarEvents ?? [],
      calendars ?? []
    );

    const hour = now.getHours();
    const dayOfWeek = now.getDay();
    const isNight = hour >= 19 || hour < 6;
    const lines = t.aiPetLines;
    const priorityItems: PetMessageEntry[] = [];
    const items: PetMessageEntry[] = [];

    const pushBatch = (
      target: PetMessageEntry[],
      list: readonly string[],
      state: GrokBotState,
      opts?: { prompt?: string; vars?: Record<string, string | number> }
    ) => {
      for (const tpl of list) {
        target.push({
          text: opts?.vars ? formatTemplate(tpl, opts.vars) : tpl,
          prompt: opts?.prompt,
          state,
        });
      }
    };

    // 1. 日程/待办过载共情安慰 vs 清空夸夸
    const totalLoad = pendingTopLevelTodos.length + todayOccurrences.length;
    if (
      todayOccurrences.length >= 4 ||
      pendingTopLevelTodos.length >= 6 ||
      totalLoad >= 7
    ) {
      pushBatch(priorityItems, lines.busyComfort, 'shy', {
        prompt: t.aiPetPromptBusy,
        vars: { count: totalLoad },
      });
    } else if (topLevelTodos.length > 0 && pendingTopLevelTodos.length === 0) {
      pushBatch(priorityItems, lines.allTodosDone, 'celebrate');
    }

    if (scheduledTodayHabits.length > 0 && pendingScheduledHabits.length === 0) {
      pushBatch(priorityItems, lines.allHabitsDone, 'proud');
    }

    // 2. 桌面天气小组件实时天气感知（现象 + 湿度补水 + 降水概率/小时预测 + 紫外线/AQI）
    if (latestWeather) {
      const tempNum = Number(latestWeather.temp);
      const kind = getWeatherIconKind(latestWeather.icon, isNight);
      const vars = { temp: latestWeather.temp };
      if (kind === 'storm') {
        pushBatch(priorityItems, lines.weatherStorm, 'shy', { vars });
      } else if (kind === 'rain') {
        pushBatch(priorityItems, lines.weatherRain, 'curious', { vars });
      } else if (kind === 'snow') {
        pushBatch(priorityItems, lines.weatherSnow, 'excited', { vars });
      } else if (Number.isFinite(tempNum) && tempNum >= 31) {
        pushBatch(priorityItems, lines.weatherHot, 'drowsy', { vars });
      } else if (Number.isFinite(tempNum) && tempNum <= 7) {
        pushBatch(priorityItems, lines.weatherCold, 'shy', { vars });
      } else if (kind === 'sun') {
        pushBatch(priorityItems, lines.weatherSun, 'happy', { vars });
      } else if (kind === 'fog' || kind === 'cloud') {
        pushBatch(priorityItems, lines.weatherCloud, 'humming', { vars });
      }

      const insights = analyzeWeatherInsights(latestWeather, now.getTime(), isNight);

      if (insights.rainSoon) {
        pushBatch(priorityItems, lines.rainSoon, 'notifying');
      } else if (insights.rainInHours) {
        pushBatch(priorityItems, lines.rainInHours, 'notifying', {
          vars: {
            hours: insights.rainInHours.hours,
            pop: insights.rainInHours.pop,
          },
        });
      } else if (insights.rainZero) {
        pushBatch(items, lines.rainZero, 'happy');
      } else if (insights.rainLowChance !== undefined) {
        pushBatch(items, lines.rainLowChance, 'curious', {
          vars: { pop: insights.rainLowChance },
        });
      }

      if (insights.humidity !== undefined) {
        if (insights.humidity <= 35) {
          pushBatch(priorityItems, lines.humidityDry, 'curious', {
            vars: { humidity: insights.humidity },
          });
        } else if (insights.humidity >= 80) {
          pushBatch(items, lines.humidityHumid, 'humming', {
            vars: { humidity: insights.humidity },
          });
        }
      }

      if (!isNight && insights.uvIndex !== undefined && insights.uvIndex >= 7) {
        pushBatch(items, lines.uvHigh, 'notifying', {
          vars: { uv: insights.uvIndex },
        });
      }

      if (insights.aqi !== undefined && insights.aqi > 100) {
        pushBatch(priorityItems, lines.aqiPoor, 'shy', {
          vars: { aqi: insights.aqi },
        });
      }
    }

    // 3. 精细时间段问候（7 段全量多句变体池）
    if (hour >= 5 && hour < 9) {
      pushBatch(priorityItems, lines.morning, 'happy', {
        prompt: t.aiPetPromptMorning,
      });
    } else if (hour >= 9 && hour < 11) {
      pushBatch(priorityItems, lines.lateMorning, 'playful', {
        prompt: t.aiPetPromptMorning,
      });
    } else if (hour >= 11 && hour < 14) {
      pushBatch(priorityItems, lines.noon, 'humming');
    } else if (hour >= 14 && hour < 17) {
      pushBatch(priorityItems, lines.afternoon, 'playful', {
        prompt: t.aiPetPromptAfternoon,
      });
    } else if (hour >= 17 && hour < 19) {
      pushBatch(priorityItems, lines.dusk, 'excited', {
        prompt: t.aiPetPromptEvening,
      });
    } else if (hour >= 19 && hour < 22) {
      pushBatch(priorityItems, lines.evening, 'curious', {
        prompt: t.aiPetPromptEvening,
      });
    } else {
      pushBatch(priorityItems, lines.lateNight, 'drowsy');
    }

    // 4. 星期/周末彩蛋
    if (dayOfWeek === 1) {
      pushBatch(items, lines.monday, 'happy');
    } else if (dayOfWeek === 5) {
      pushBatch(items, lines.friday, 'celebrate');
    } else if (dayOfWeek === 0 || dayOfWeek === 6) {
      pushBatch(items, lines.weekend, 'playful');
    }

    // 5. 待办/日程/习惯温和提醒
    if (pendingTopLevelTodos.length > 0) {
      const topTitle = pendingTopLevelTodos[0]?.title?.trim();
      items.push({
        text: topTitle
          ? formatTemplate(t.aiPetMsgTodosWithTitle, {
              count: pendingTopLevelTodos.length,
              title: topTitle,
            })
          : formatTemplate(t.aiPetMsgTodosCount, {
              count: pendingTopLevelTodos.length,
            }),
        prompt: t.aiPetPromptTodos,
        state: 'notifying',
      });
    }

    if (todayOccurrences.length > 0) {
      const firstEv = todayOccurrences[0].event;
      items.push({
        text: formatTemplate(t.aiPetMsgEvents, {
          count: todayOccurrences.length,
          title: firstEv.title,
        }),
        prompt: t.aiPetPromptEvents,
        state: 'notifying',
      });
    }

    if (pendingScheduledHabits.length > 0) {
      items.push({
        text: formatTemplate(t.aiPetMsgHabits, {
          count: pendingScheduledHabits.length,
        }),
        prompt: t.aiPetPromptHabits,
        state: 'happy',
      });
    }

    // 6. 主动陪伴与俏皮撒娇池
    const companionStates: readonly GrokBotState[] = [
      'happy',
      'playful',
      'humming',
      'curious',
    ];
    lines.companion.forEach((text, index) => {
      items.push({
        text,
        state: companionStates[index % companionStates.length],
      });
    });

    return { priority: priorityItems, all: [...priorityItems, ...items] };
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
      engagedRef.current = false;
      menuHoverRef.current = false;
      setEngaged(false);
      setMenuHover(false);
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
      setDanmakuList([]);
      setConfettiBursts([]);
      for (const timer of danmakuTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      danmakuTimersRef.current.clear();
      clearTransientTimers();
    }
  }, [clearTransientTimers, visible]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      if (!visibleRef.current || document.hidden || suppressedRef.current) return;
      const { priority, all } = dynamicMessagesRef.current;
      const chosen = pickFreshEntry(priority.length > 0 ? priority : all);
      if (chosen) {
        pushDanmaku(chosen.text, chosen.prompt, 5200);
        if (chosen.state) {
          botRef.current?.setState(chosen.state);
        }
        botRef.current?.poke('nod');
      }
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [pickFreshEntry, pushDanmaku, visible]);

  useEffect(() => {
    if (!visible) return;
    let timerId = 0;

    const scheduleNext = () => {
      const delay = 12000 + Math.random() * 9000;
      timerId = window.setTimeout(() => {
        if (
          visibleRef.current &&
          !document.hidden &&
          !suppressedRef.current &&
          !draggingRef.current &&
          !engagedRef.current &&
          motionRef.current.restMood !== 'sleeping'
        ) {
          const { all } = dynamicMessagesRef.current;
          const chosen = pickFreshEntry(all);
          if (chosen) {
            pushDanmaku(chosen.text, chosen.prompt, 5800);
            if (chosen.state) {
              botRef.current?.setState(chosen.state);
              if (chosen.state === 'celebrate' || chosen.state === 'proud') {
                spawnConfetti(12);
              }
            }
            if (Math.random() < 0.45) {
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
  }, [pickFreshEntry, pushDanmaku, spawnConfetti, visible]);

  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    if (!visible) return;

    const wakeFromSleepIfNeeded = (now: number) => {
      const m = motionRef.current;
      if (m.restMood === 'sleeping') {
        m.restMood = 'active';
        m.sleepAnnounced = false;
        m.mode = 'rest';
        m.modeStart = now;
        m.modeUntil = now + 2600;
        m.restGlances = [];
        const bot = botRef.current;
        if (bot) {
          bot.setState('waking');
          bot.poke('bounce');
          scheduleTransient(() => {
            if (visibleRef.current && !engagedRef.current) {
              botRef.current?.setState('happy');
            }
          }, 1150);
        }
        impulseSquash(0.88, 1.14);
        pushDanmaku(pickFreshLine(tRef.current.aiPetLines.wakeUp), undefined, 3600);
        wakePhysicsRef.current?.();
      } else if (m.restMood === 'bored' || m.restMood === 'drowsy') {
        m.restMood = 'active';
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
      const enterRadius = Math.max(126, curSize * 1.48);
      const leaveRadius = Math.max(176, curSize * 2.05);
      const noticeRadius = Math.max(NOTICE_MIN_RADIUS, curSize * 3.8);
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
        !menuHoverRef.current &&
        dist < Math.max(155, curSize * 1.9) &&
        speedPxS > STARTLE_SPEED_PX_S &&
        now - p.lastStartleAt > STARTLE_COOLDOWN_MS
      ) {
        p.lastStartleAt = now;
        const invDist = dist > 1 ? 1 / dist : 1;
        m.vx = clamp((-dx * invDist) * 145, -160, 160);
        m.vy = clamp((-dy * invDist) * 115 - 35, -150, 120);
        m.mode = 'rest';
        m.modeStart = now;
        m.modeUntil = now + 2200;
        m.restGlances = [];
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
        }
        pushDanmaku(
          pickFreshLine(tRef.current.aiPetLines.startled),
          undefined,
          3600
        );
        wakePhysicsRef.current?.();
      }

      if (!engagedRef.current && dist <= enterRadius) {
        engagedRef.current = true;
        setEngaged(true);
        if (m.mode !== 'rest') {
          m.mode = 'rest';
          m.modeStart = now;
          m.modeUntil = now + 2600;
          m.targetX = m.x;
          m.targetY = m.y;
          m.peekSide = null;
          m.restGlances = [];
        }
        impulseSquash(0.94, 1.07);
        const bot = botRef.current;
        if (bot) {
          bot.setGaze(computeGazeToPointer());
          bot.setState(Math.random() < 0.45 ? 'happy' : 'curious');
          bot.poke('nod');
        }
      } else if (engagedRef.current) {
        if (!menuHoverRef.current && dist > leaveRadius) {
          engagedRef.current = false;
          setEngaged(false);
          const bot = botRef.current;
          if (bot) {
            bot.setGaze(null);
            bot.setState('idle');
          }
        } else {
          botRef.current?.setGaze(computeGazeToPointer());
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
  }, [impulseSquash, pickFreshLine, pushDanmaku, reducedMotion, scheduleTransient, visible]);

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
        anchor.style.transform = `translate3d(${x.toFixed(2)}px, ${(y + bobY).toFixed(2)}px, 0)`;
      }
      const tiltEl = bodyTiltRef.current;
      if (tiltEl) {
        tiltEl.style.transform = `rotate(${tilt.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      }
      const shadowEl = shadowRef.current;
      if (shadowEl) {
        const lift = Math.max(0, -bobY);
        const shadowScale = clamp(1 - bobY * 0.014 - lift * 0.011, 0.56, 1.15);
        shadowEl.style.transform = `translateX(-50%) scale(${shadowScale.toFixed(3)})`;
      }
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
      m.vx *= 0.35;
      m.vy *= 0.35;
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
        (isLateNight && Math.random() < 0.32
          ? 'sleeping'
          : pickOne(REST_STATES));
      if (chosenState === 'sleeping') {
        m.restMood = 'sleeping';
        m.restGlances = [];
      }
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
      const bounds = getSafeBounds(curSize);
      const p = pointerRef.current;
      const cx = m.x + curSize / 2;
      const cy = m.y + curSize / 2;
      const pointerDist = p.active ? Math.hypot(p.x - cx, p.y - cy) : Infinity;
      const pointerRecent = p.active && now - p.lastMoveAt < 12000;

      // 优先考虑中远距离悄悄凑近鼠标（不进入菜单区，不遮挡光标）
      if (
        pointerRecent &&
        pointerDist > 195 &&
        pointerDist < 460 &&
        now - p.lastApproachAt > APPROACH_COOLDOWN_MS &&
        Math.random() < 0.48
      ) {
        const stopDist = Math.max(156, curSize * 1.85);
        const stepRatio = clamp((pointerDist - stopDist) / pointerDist, 0.25, 0.72);
        const tx = clamp(m.x + (p.x - cx) * stepRatio, bounds.minX, bounds.maxX);
        const ty = clamp(m.y + (p.y - cy) * stepRatio, bounds.minY, bounds.maxY);
        if (Math.hypot(tx - m.x, ty - m.y) > 48) {
          p.lastApproachAt = now;
          m.mode = 'peek-cursor';
          m.modeStart = now;
          m.startX = m.x;
          m.startY = m.y;
          m.targetX = tx;
          m.targetY = ty;
          const dist = Math.hypot(tx - m.x, ty - m.y);
          m.moveDuration = clamp(dist * 10.5, 1150, 2200);
          m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 22);
          m.peekSide = null;
          m.scaleX = 0.93;
          m.scaleY = 1.08;
          botRef.current?.setState('curious');
          botRef.current?.poke('nod');
          return;
        }
      }

      const roll = Math.random();
      if (roll < 0.34) {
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
        m.scaleX = 0.91;
        m.scaleY = 1.1;
        botRef.current?.setState(Math.random() < 0.5 ? 'playful' : 'happy');
        botRef.current?.poke('bounce');
        if (Math.random() < 0.24) {
          pushDanmaku(pickFreshLine(tRef.current.aiPetLines.roamPlay), undefined, 3600);
        }
      } else if (roll < 0.64) {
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
        m.scaleX = 0.94;
        m.scaleY = 1.07;
        botRef.current?.setState(Math.random() < 0.45 ? 'humming' : 'playful');
        botRef.current?.blink();
      } else if (roll < 0.82) {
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
        m.scaleX = 0.9;
        m.scaleY = 1.12;
        botRef.current?.setState(Math.random() < 0.5 ? 'excited' : 'laughing');
        botRef.current?.poke('spin', 1);
        if (Math.random() < 0.35) {
          pushDanmaku(pickFreshLine(tRef.current.aiPetLines.roamPlay), undefined, 3600);
        }
      }
    };

    const updatePopupPlacement = (x: number, y: number) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const curSize = petSizeRef.current;
      const nextDock = y + curSize > vh - 136 ? 'above' : 'below';
      const nextDanmaku = y < 92 ? 'below' : 'above';
      const nextAlign = x < 148 ? 'left' : x > vw - curSize - 148 ? 'right' : 'center';
      setDockSide((prev) => (prev === nextDock ? prev : nextDock));
      setDanmakuSide((prev) => (prev === nextDanmaku ? prev : nextDanmaku));
      setHorizontalAlign((prev) => (prev === nextAlign ? prev : nextAlign));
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

        m.vx = (nextX - m.x) / dt;
        m.vy = (nextY - m.y) / dt;
        m.x = nextX;
        m.y = nextY;

        const targetTilt = clamp(m.vx * 0.065, -9.5, 9.5);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-9 * dt));

        const speed = Math.hypot(m.vx, m.vy);
        if (speed > 10) {
          botRef.current?.setGaze([
            clamp(m.vx / 110, -0.82, 0.82),
            clamp(-m.vy / 110, -0.58, 0.58),
          ]);
        }

        if (u >= 1) {
          if (m.mode === 'edge-peek') {
            const lookInward: [number, number] = [m.peekSide === 'left' ? 0.78 : -0.78, 0.08];
            enterRest(m, now, 3400 + Math.random() * 2200, 'curious', true);
            botRef.current?.setGaze(lookInward);
            botRef.current?.poke('nod');
            if (Math.random() < 0.42) {
              pushDanmaku(
                pickFreshLine(tRef.current.aiPetLines.roamPeek),
                undefined,
                4000
              );
            }
          } else if (m.mode === 'peek-cursor') {
            enterRest(m, now, 3200 + Math.random() * 1800, 'happy', true);
            const p = pointerRef.current;
            const span = Math.max(curSize * 1.9, 120);
            botRef.current?.setGaze([
              clamp((p.x - (m.x + curSize / 2)) / span, -0.88, 0.88),
              clamp(-(p.y - (m.y + curSize / 2)) / span, -0.72, 0.72),
            ]);
            botRef.current?.poke('nod');
            botRef.current?.blink();
            if (Math.random() < 0.58) {
              pushDanmaku(
                pickFreshLine(tRef.current.aiPetLines.approach),
                undefined,
                4000
              );
            }
          } else {
            enterRest(m, now, 3200 + Math.random() * 3400, undefined, true);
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
        m.vx = (nextX - m.x) / dt;
        m.vy = (nextY - m.y) / dt;
        m.x = nextX;
        m.y = nextY;

        extraBobY = -Math.sin(Math.PI * h) * m.hopHeight;
        const targetTilt = clamp(m.vx * 0.08 + Math.cos(Math.PI * h) * 3.5, -11, 11);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));

        botRef.current?.setGaze([
          clamp((m.targetX - m.x) / 140, -0.82, 0.82),
          clamp(-(m.targetY - m.y) / 140 + Math.sin(Math.PI * h) * 0.25, -0.6, 0.65),
        ]);

        if (u >= 1) {
          enterRest(m, now, 3000 + Math.random() * 2800, 'happy', true);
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
        m.vx = (nextX - m.x) / dt;
        m.vy = (nextY - m.y) / dt;
        m.x = nextX;
        m.y = nextY;
        const targetTilt = clamp(m.vx * 0.09, -12, 12);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));

        botRef.current?.setGaze([
          clamp(m.vx / 95, -0.85, 0.85),
          clamp(-m.vy / 95, -0.6, 0.6),
        ]);

        if (u >= 1) {
          enterRest(m, now, 2800 + Math.random() * 2400, 'proud', true);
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

        const idleMs = now - lastUserActivityRef.current;
        if (idleMs > IDLE_SLEEP_MS && m.restMood !== 'sleeping') {
          m.restMood = 'sleeping';
          m.restGlances = [];
          m.peekSide = null;
          botRef.current?.setGaze(null);
          botRef.current?.setState('sleeping');
          if (!m.sleepAnnounced) {
            m.sleepAnnounced = true;
            pushDanmaku(pickFreshLine(tRef.current.aiPetLines.sleepy), undefined, 4200);
          }
        } else if (idleMs > IDLE_DROWSY_MS && m.restMood !== 'drowsy' && m.restMood !== 'sleeping') {
          m.restMood = 'drowsy';
          botRef.current?.setState('drowsy');
        } else if (idleMs > IDLE_BORED_MS && m.restMood === 'active') {
          m.restMood = 'bored';
          botRef.current?.setState('bored');
        }

        const p = pointerRef.current;
        const noticeRadius = Math.max(NOTICE_MIN_RADIUS, curSize * 3.8);
        const pointerNearby =
          p.active &&
          now - p.lastMoveAt < 3500 &&
          Math.hypot(p.x - (m.x + curSize / 2), p.y - (m.y + curSize / 2)) <= noticeRadius;

        if (!pointerNearby && m.restMood !== 'sleeping') {
          for (const step of m.restGlances) {
            if (!step.done && now >= step.at) {
              step.done = true;
              botRef.current?.setGaze(step.gaze);
              if (step.action === 'blink') {
                botRef.current?.blink();
              } else if (step.action === 'nod') {
                botRef.current?.poke('nod');
              } else if (step.action === 'bounce') {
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
  }, [pickFreshLine, pushDanmaku, reducedMotion, updateSettings, visible]);

  const handlePetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    clearDragPressTimers(dragSessionRef.current);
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
      chargeTimer: null,
      longPressTimer: null,
    };

    session.chargeTimer = window.setTimeout(() => {
      session.chargeTimer = null;
      if (dragSessionRef.current !== session || session.moved) return;
      if (!reducedMotion) {
        impulseSquash(1.09, 0.91);
      }
      botRef.current?.setState('shy');
      botRef.current?.setExpression('squinted', { throughBlink: true });
    }, 180);

    session.longPressTimer = window.setTimeout(() => {
      session.longPressTimer = null;
      if (dragSessionRef.current !== session || session.moved) return;
      session.longPressed = true;
      lastUserActivityRef.current = performance.now();
      if (!reducedMotion) {
        impulseSquash(0.84, 1.18);
      }
      spawnConfetti(16);
      const bot = botRef.current;
      if (bot) {
        bot.setState(Math.random() < 0.5 ? 'celebrate' : 'laughing');
        bot.setExpression('happy', { throughBlink: true });
        bot.poke('bounce');
        scheduleTransient(() => {
          if (visibleRef.current && !draggingRef.current) {
            botRef.current?.poke('spin', 1);
          }
        }, 420);
      }
      pushDanmaku(
        pickFreshLine(tRef.current.aiPetLines.longPress),
        undefined,
        4200
      );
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
      m.tiltDeg = clamp(session.vx * 0.018, -14, 14);
      if (anchorRef.current) {
        anchorRef.current.style.transform = `translate3d(${nextX.toFixed(2)}px, ${nextY.toFixed(2)}px, 0)`;
      }
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = `rotate(${m.tiltDeg.toFixed(2)}deg) scale(0.95, 1.07)`;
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
      pushDanmaku(pickFreshLine(t.aiPetLines.landing), undefined, 3600);
      wakePhysicsRef.current?.();
      return;
    }

    if (session.longPressed) {
      if (!reducedMotion) {
        impulseSquash(1.08, 0.93);
      }
      return;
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
        bodyTiltRef.current.style.transform = 'rotate(0deg) scale(1, 1)';
      }
      botRef.current?.setState('idle');
      wakePhysicsRef.current?.();
    }
  };

  const handlePetContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggingRef.current || suppressedRef.current) return;
    lastUserActivityRef.current = performance.now();
    engagedRef.current = true;
    setEngaged(true);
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
      impulseSquash(1.18, 0.84);
      botRef.current?.setState(Math.random() < 0.5 ? 'shy' : 'laughing');
      botRef.current?.setExpression('squinted', { throughBlink: true });
      botRef.current?.poke('spin', 2);
      pushDanmaku(pickFreshLine(t.aiPetLines.pokeDizzy), undefined, 4000);
      return;
    }

    const kind = nextCount === 2 ? 'spin' : pickOne(POKE_KINDS);
    impulseSquash(kind === 'bounce' ? 0.88 : 1.12, kind === 'bounce' ? 1.14 : 0.89);
    botRef.current?.setState(kind === 'spin' ? 'excited' : 'happy');
    botRef.current?.poke(kind, 1);
    pushDanmaku(pickFreshLine(t.aiPetLines.poke), undefined, 3800);
  }, [impulseSquash, pickFreshLine, pushDanmaku, t]);

  const handleQuickWallpaper = useCallback(() => {
    impulseSquash(0.88, 1.13);
    spawnConfetti(12);
    botRef.current?.setState('celebrate');
    botRef.current?.poke('bounce');
    onNextWallpaper();
    pushDanmaku(t.aiPetWallpaperChanged, undefined, 3600);
  }, [impulseSquash, onNextWallpaper, pushDanmaku, spawnConfetti, t]);

  const handleQuickTodo = useCallback(() => {
    botRef.current?.poke('nod');
    onOpenAssistant(t.aiPetDraftTodoPrefix, { draftOnly: true });
  }, [onOpenAssistant, t]);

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
    horizontalAlign === 'left'
      ? 'left-0 items-start'
      : horizontalAlign === 'right'
      ? 'right-0 items-end'
      : 'left-1/2 -translate-x-1/2 items-center';

  const showQuickBar =
    visible && !interactionSuppressed && (engaged || menuHover) && !dragging;

  const anySubEditorOpen = sizeEditorOpen || colorEditorOpen;

  const danmakuPositionClass =
    danmakuSide === 'above'
      ? `bottom-full ${
          showQuickBar && dockSide === 'above'
            ? anySubEditorOpen
              ? 'mb-24'
              : 'mb-13'
            : 'mb-2.5'
        }`
      : `top-full ${
          showQuickBar && dockSide === 'below'
            ? anySubEditorOpen
              ? 'mt-24'
              : 'mt-13'
            : 'mt-2.5'
        }`;

  const renderColorEditor = () => {
    const isCustomActive = !AI_PET_PRESET_COLORS.some(
      (c) => c.toLowerCase() === petColor.toLowerCase()
    );
    const ringClass = isDark
      ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1c1e]'
      : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';

    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`flex items-center gap-2 rounded-full border px-3 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.2)] backdrop-blur-2xl ${
          isDark
            ? 'border-white/15 bg-[#1c1c1e]/88 text-white/90'
            : 'border-white/75 bg-white/92 text-[#1d1d1f]'
        }`}
      >
        {AI_PET_PRESET_COLORS.map((color) => {
          const active = petColor.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              onClick={() => updateSettings({ aiPetColor: color })}
              aria-label={color}
              style={{ backgroundColor: color }}
              className={`h-[16px] w-[16px] rounded-full transition-transform active:scale-90 cursor-pointer ${
                active
                  ? ringClass
                  : isDark
                  ? 'ring-1 ring-inset ring-white/25'
                  : 'ring-1 ring-inset ring-black/15'
              }`}
            />
          );
        })}
        <label
          aria-label={t.aiPetColorLabel}
          title={petColor}
          className={`relative flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform active:scale-90 ${
            isCustomActive
              ? ringClass
              : isDark
              ? 'ring-1 ring-white/20'
              : 'ring-1 ring-black/15'
          }`}
          style={{
            background:
              'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
          }}
        >
          {isCustomActive && (
            <span
              aria-hidden="true"
              className="pointer-events-none h-[9px] w-[9px] rounded-full ring-1 ring-white/85 shadow-sm"
              style={{ backgroundColor: petColor }}
            />
          )}
          <input
            type="color"
            value={petColor}
            onChange={(e) =>
              updateSettings({ aiPetColor: normalizeAiPetColor(e.target.value) })
            }
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    );
  };

  const renderSizeEditor = () => (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.2)] backdrop-blur-2xl ${
        isDark
          ? 'border-white/15 bg-[#1c1c1e]/88 text-white/90'
          : 'border-white/75 bg-white/92 text-[#1d1d1f]'
      }`}
    >
      <span className="text-[11px] font-medium whitespace-nowrap opacity-70">
        {t.aiPetSizeLabel}
      </span>
      <div className="w-24">
        <LiquidSlider
          min={AI_PET_MIN_SIZE}
          max={AI_PET_MAX_SIZE}
          step={2}
          value={petSize}
          onChange={(next) =>
            updateSettings({ aiPetSize: clampAiPetSize(next) })
          }
          ariaLabel={t.aiPetSizeLabel}
          dark={isDark}
        />
      </div>
      <span className="w-9 text-right text-[11px] font-semibold tabular-nums">
        {petSize}px
      </span>
    </div>
  );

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
        {danmakuList.length > 0 && (
          <div
            className={`pointer-events-none absolute flex w-max max-w-[248px] flex-col gap-1.5 transition-[margin] duration-150 ${danmakuPositionClass} ${danmakuAlignClass}`}
          >
            {danmakuList.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAssistant(item.prompt);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className={`ai-pet-danmaku pointer-events-auto max-w-[248px] rounded-2xl border px-3 py-1.5 text-left text-[12px] font-medium leading-[1.38] shadow-[0_10px_26px_rgba(0,0,0,0.18)] backdrop-blur-xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer ${
                  isDark
                    ? 'border-white/16 bg-[#1c1c1e]/82 text-white/92 hover:bg-[#2c2c2e]/90'
                    : 'border-white/75 bg-white/86 text-[#1d1d1f] hover:bg-white/96'
                }`}
              >
                <span className="line-clamp-2">{item.text}</span>
              </button>
            ))}
          </div>
        )}

        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-1/2 rounded-full bg-black/28 blur-[5px] transition-opacity duration-200"
          style={{
            width: `${Math.round(petSize * 0.56)}px`,
            height: `${Math.max(8, Math.round(petSize * 0.13))}px`,
            transform: 'translateX(-50%)',
            opacity: dragging ? 0.14 : 0.42,
          }}
        />

        {confettiBursts.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            {confettiBursts.map((burst) =>
              burst.pieces.map((piece) => (
                <span
                  key={`${burst.id}-${piece.id}`}
                  className="ai-pet-confetti-piece absolute top-1/2 left-1/2"
                  style={
                    {
                      width: `${piece.width}px`,
                      height: `${piece.height}px`,
                      backgroundColor: piece.color,
                      borderRadius: piece.round ? '9999px' : '2px',
                      animationDelay: `${piece.delayMs}ms`,
                      '--cx': `${piece.dx}px`,
                      '--cy': `${piece.dy}px`,
                      '--cr': `${piece.rot}deg`,
                    } as React.CSSProperties
                  }
                />
              ))
            )}
          </div>
        )}

        <div
          ref={bodyTiltRef}
          role="button"
          tabIndex={0}
          data-ai-floating-trigger="true"
          aria-label={t.aiWidget}
          title={`${t.aiWidget} (${t.aiAssistantShortcutHint})`}
          onPointerDown={handlePetPointerDown}
          onPointerMove={handlePetPointerMove}
          onPointerUp={handlePetPointerUp}
          onPointerCancel={handlePetPointerCancel}
          onContextMenu={handlePetContextMenu}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenAssistant();
            }
          }}
          className={`pointer-events-auto relative flex h-full w-full items-center justify-center rounded-full outline-none transition-[filter] duration-200 focus-visible:ring-2 focus-visible:ring-[#007aff]/70 ${
            dragging ? 'cursor-grabbing' : 'cursor-pointer'
          }`}
          style={{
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
          <div
            onPointerEnter={() => setMenuHover(true)}
            onPointerLeave={() => setMenuHover(false)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className={`ai-pet-quickbar pointer-events-auto absolute z-10 flex flex-col gap-1.5 ${
              horizontalAlign === 'left'
                ? 'left-0 items-start'
                : horizontalAlign === 'right'
                ? 'right-0 items-end'
                : 'left-1/2 -translate-x-1/2 items-center'
            } ${
              dockSide === 'above' ? 'bottom-full mb-2.5' : 'top-full mt-2'
            }`}
          >
            {sizeEditorOpen && dockSide === 'above' && renderSizeEditor()}
            {colorEditorOpen && dockSide === 'above' && renderColorEditor()}

            <div
              className={`flex items-center gap-1 rounded-full border p-1 shadow-[0_12px_30px_rgba(0,0,0,0.22)] backdrop-blur-2xl ${
                isDark
                  ? 'border-white/15 bg-[#1c1c1e]/84 text-white/90'
                  : 'border-white/75 bg-white/88 text-[#1d1d1f]'
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenAssistant()}
                title={t.aiPetActionChat}
                className="inline-flex items-center gap-1 rounded-full bg-[#007aff] px-2.5 py-1 text-[11.5px] font-semibold text-white whitespace-nowrap transition hover:brightness-110 active:scale-95 cursor-pointer"
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                <span>{t.aiPetActionChat}</span>
              </button>

              <button
                type="button"
                onClick={handleQuickTodo}
                title={t.aiPetActionTodo}
                aria-label={t.aiPetActionTodo}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <ListTodo className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleQuickWallpaper}
                title={t.aiPetActionWallpaper}
                aria-label={t.aiPetActionWallpaper}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Image className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handlePoke}
                title={t.aiPetActionPoke}
                aria-label={t.aiPetActionPoke}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#ff9f0a]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setColorEditorOpen((v) => !v);
                  setSizeEditorOpen(false);
                }}
                title={t.aiPetActionColor}
                aria-label={t.aiPetActionColor}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  colorEditorOpen
                    ? 'bg-[#007aff]/18 text-[#007aff]'
                    : isDark
                    ? 'hover:bg-white/12 text-white/82'
                    : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSizeEditorOpen((v) => !v);
                  setColorEditorOpen(false);
                }}
                title={t.aiPetActionResize}
                aria-label={t.aiPetActionResize}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  sizeEditorOpen
                    ? 'bg-[#007aff]/18 text-[#007aff]'
                    : isDark
                    ? 'hover:bg-white/12 text-white/82'
                    : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Scaling className="h-3.5 w-3.5" />
              </button>

              {!reducedMotion && (
                <button
                  type="button"
                  onClick={handleToggleRoam}
                  title={roamPaused ? t.aiPetActionResume : t.aiPetActionPause}
                  aria-label={roamPaused ? t.aiPetActionResume : t.aiPetActionPause}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                    isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                  }`}
                >
                  {roamPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
              )}

              <button
                type="button"
                onClick={handleHidePet}
                title={t.aiPetActionHide}
                aria-label={t.aiPetActionHide}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark
                    ? 'hover:bg-white/12 text-white/55 hover:text-white/90'
                    : 'hover:bg-black/6 text-[#1d1d1f]/50 hover:text-[#1d1d1f]/90'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            </div>

            {sizeEditorOpen && dockSide === 'below' && renderSizeEditor()}
            {colorEditorOpen && dockSide === 'below' && renderColorEditor()}
          </div>
        )}
      </div>
    </div>
  );
};
