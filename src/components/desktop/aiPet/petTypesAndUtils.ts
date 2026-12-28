import type {
  GrokBotPokeKind,
  GrokBotState,
  GrokBotTheme,
} from '../../../engine/grokBotEngine';
import { getWeatherIconKind } from '../../../platform/weather';
import type { Screen, WeatherSnapshot } from '../../../types';
import { normalizeAiPetColor } from '../../../store/slices/persistence';

import type { PetEmotion, PetFoodKind } from './petLife';

export type PetInlineActionKind = 'feed' | 'play' | 'nap' | 'comfort';

export interface PetDanmakuInlineAction {
  kind: PetInlineActionKind;
  label: string;
}

export interface PetDanmakuItem {
  id: number;
  text: string;
  prompt?: string;
  inlineAction?: PetDanmakuInlineAction;
}

export interface PetFoodFlight {
  id: number;
  kind: PetFoodKind;
  fromLeft: boolean;
}

export interface PetAmbientBurst {
  id: number;
  kind: 'heart' | 'star' | 'note';
}

export interface PetMessageEntry {
  text: string;
  prompt?: string;
  state?: GrokBotState;
}

export interface PetConfettiPiece {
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

export interface PetConfettiBurst {
  id: number;
  pieces: PetConfettiPiece[];
}

export const CONFETTI_COLORS = [
  '#ff453a',
  '#ff9f0a',
  '#ffd60a',
  '#30d158',
  '#64d2ff',
  '#0a84ff',
  '#bf5af2',
  '#ff375f',
] as const;

export type PetBehaviorMode =
  | 'rest'
  | 'arc-glide'
  | 'hop-walk'
  | 'orbit-play'
  | 'edge-peek'
  | 'peek-cursor';

export type RestMoodStage = 'active' | 'bored' | 'drowsy' | 'sleeping';

export type PetSleepDepth = 'none' | 'light-nap' | 'deep-sleep';

export interface RestGlanceStep {
  at: number;
  gaze: [number, number] | null;
  action?: 'blink' | 'nod' | 'bounce';
  done: boolean;
}

export const BOT_VIEWBOX_SIZE = 128;
export const SAFE_MARGIN_X = 14;
export const SAFE_MARGIN_TOP = 20;
export const SAFE_MARGIN_BOTTOM = 118;
export const FALLBACK_SAFE_MARGIN_Y = 12;
export const ARC_BUTTON_RADIUS = 17;
export const ARC_VIEWPORT_PAD = 12;
export const ARC_SUB_EDITOR_HEIGHT = 36;
export const ARC_CTA_GAP = 10;
export const ARC_HORIZONTAL_SWITCH_PX = 148;
export const DRAG_THRESHOLD_PX = 6;
export const NOTICE_MIN_RADIUS = 380;
export const STARTLE_SPEED_PX_S = 1350;
export const STARTLE_COOLDOWN_MS = 7000;
export const APPROACH_COOLDOWN_MS = 13000;
export const MENU_HOVER_DELAY_MS = 520;
export const MENU_CLOSE_DELAY_MS = 260;
export const IDLE_BORED_MS = 45000;
export const IDLE_DROWSY_MS = 90000;
export const IDLE_SLEEP_MS = 140000;
export const DAYTIME_IDLE_WAKE_MS = 90 * 1000;
export const LONG_ABSENCE_WAKE_MS = 5 * 60 * 1000;
export const TYPING_FLOW_WINDOW_MS = 12000;
export const TYPING_FLOW_MIN_KEYS = 10;
export const FOCUS_SESSION_CARE_MIN_MS = 3 * 60 * 1000;
export const SELF_SNACK_EMERGENCY_FULLNESS = 24;
export const SELF_SNACK_COOLDOWN_MS = 3 * 60 * 1000;
export const POST_CHAT_ECHO_WINDOW_MS = 90 * 1000;

export function pruneKeyTimestamps(
  timestamps: readonly number[],
  now: number,
  windowMs = TYPING_FLOW_WINDOW_MS
): number[] {
  const cutoff = now - windowMs;
  return timestamps.filter((ts) => ts >= cutoff && ts <= now);
}

export function isTypingFlowActive(
  timestamps: readonly number[],
  now: number
): boolean {
  return pruneKeyTimestamps(timestamps, now).length >= TYPING_FLOW_MIN_KEYS;
}

export function shouldAutoWakeFromSleep(params: {
  sleepDepth: PetSleepDepth;
  pointerDist: number;
  enterRadius: number;
  idleBeforeMoveMs: number;
  source: 'pointermove' | 'keydown';
  isDaytime?: boolean;
}): boolean {
  const {
    sleepDepth,
    pointerDist,
    enterRadius,
    idleBeforeMoveMs,
    source,
    isDaytime = false,
  } = params;
  if (sleepDepth === 'none' || sleepDepth === 'deep-sleep') {
    return false;
  }
  if (idleBeforeMoveMs >= LONG_ABSENCE_WAKE_MS) {
    return true;
  }
  if (isDaytime && idleBeforeMoveMs >= DAYTIME_IDLE_WAKE_MS) {
    return true;
  }
  if (source === 'keydown') {
    return false;
  }
  return pointerDist <= enterRadius * 1.32;
}

export function shouldSuppressAmbientChatter(params: {
  emotion: PetEmotion;
  sleepDepth: PetSleepDepth;
  restMood: RestMoodStage;
  inTypingFlow: boolean;
}): boolean {
  const { emotion, sleepDepth, restMood, inTypingFlow } = params;
  if (inTypingFlow) {
    return true;
  }
  if (sleepDepth !== 'none' || restMood === 'sleeping' || restMood === 'drowsy') {
    return true;
  }
  return (
    emotion === 'down' ||
    emotion === 'grumpy' ||
    emotion === 'tired' ||
    emotion === 'hungry'
  );
}

export function computeGrumpyAvoidGaze(
  dxToPointer: number,
  dyToPointer: number
): [number, number] {
  const awayX = dxToPointer >= 0 ? -0.78 : 0.78;
  const awayY = dyToPointer >= 0 ? 0.24 : -0.18;
  return [awayX, awayY];
}

export const REST_STATES: readonly GrokBotState[] = [
  'idle',
  'curious',
  'humming',
  'playful',
  'happy',
  'excited',
  'laughing',
  'proud',
  'shy',
];

export const MORPH_PLAY_STATES: readonly GrokBotState[] = [
  'bouncing',
  'orbit',
  'radar',
];

export const POKE_KINDS: readonly GrokBotPokeKind[] = ['bounce', 'spin', 'nod'];

export function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = normalizeAiPetColor(hex).slice(1);
  return [
    parseInt(normalized.slice(0, 2), 16) / 255,
    parseInt(normalized.slice(2, 4), 16) / 255,
    parseInt(normalized.slice(4, 6), 16) / 255,
  ];
}

export function buildBotTheme(color: string): GrokBotTheme {
  const normalized = normalizeAiPetColor(color);
  return {
    ink: hexToRgbTuple(normalized),
    spot: [0, 0, 0],
    inkPaint: normalized,
    spotPaint: '#000000',
    cutout: false,
  };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface PetQuickMenuLayout {
  dockSide: 'below' | 'above';
  danmakuSide: 'above' | 'below';
  horizontalAlign: 'center' | 'left' | 'right';
  orbitRadius: number;
  arcAngles: number[];
  anchorOffsetFromCenter: number;
  danmakuOffsetPx: number;
  danmakuOffsetWithSubPx: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const ARC_MIN_CENTER_DIST = ARC_BUTTON_RADIUS * 2 + 6;

function distributeFanAngles(count: number, startDeg: number, endDeg: number): number[] {
  if (count <= 1) return [(startDeg + endDeg) / 2];
  const step = (endDeg - startDeg) / (count - 1);
  return Array.from({ length: count }, (_, idx) => startDeg + step * idx);
}

/**
 * 依据桌宠位置与视口实时可用空间计算环绕弧形菜单布局，
 * 避免边缘/角落场景下弧形图标互挤、越界裁切或与子面板重叠。
 */
export function computePetQuickMenuLayout(params: {
  x: number;
  y: number;
  petSize: number;
  viewportWidth: number;
  viewportHeight: number;
  reducedMotion: boolean;
}): PetQuickMenuLayout {
  const { x, y, petSize, viewportWidth, viewportHeight, reducedMotion } = params;
  const halfPet = petSize / 2;
  const cx = x + halfPet;
  const cy = y + halfPet;

  const horizontalAlign: PetQuickMenuLayout['horizontalAlign'] =
    x < ARC_HORIZONTAL_SWITCH_PX
      ? 'left'
      : x > viewportWidth - petSize - ARC_HORIZONTAL_SWITCH_PX
      ? 'right'
      : 'center';

  const dockFlipMargin = Math.max(168, Math.round(halfPet + 128));
  const dockSide: PetQuickMenuLayout['dockSide'] =
    cy > viewportHeight - dockFlipMargin && cy > viewportHeight - cy
      ? 'above'
      : 'below';
  const danmakuSide: PetQuickMenuLayout['danmakuSide'] = y < 92 ? 'below' : 'above';

  let orbitRadius: number;
  let arcAngles: number[];

  if (horizontalAlign === 'center') {
    orbitRadius = Math.max(70, Math.round(halfPet + 32));
    const topSin = clamp((ARC_VIEWPORT_PAD + ARC_BUTTON_RADIUS - cy) / orbitRadius, -1, 1);
    const bottomSin = clamp(
      (viewportHeight - ARC_VIEWPORT_PAD - ARC_BUTTON_RADIUS - cy) / orbitRadius,
      -1,
      1
    );
    const minUpperDeg = topSin > -1 ? Math.asin(topSin) * RAD_TO_DEG : -90;
    const maxLowerDeg = bottomSin < 1 ? Math.asin(bottomSin) * RAD_TO_DEG : 90;
    const minStepDeg = 2 * Math.asin(Math.min(1, ARC_MIN_CENTER_DIST / (2 * orbitRadius))) * RAD_TO_DEG;

    let rightUpper = Math.max(-34, minUpperDeg);
    let rightLower = Math.min(34, maxLowerDeg);
    let rightMid = 0;

    if (rightMid - rightUpper < minStepDeg) {
      rightMid = rightUpper + minStepDeg;
    }
    if (rightLower - rightMid < minStepDeg) {
      rightLower = rightMid + minStepDeg;
    }
    if (rightLower > maxLowerDeg) {
      rightLower = maxLowerDeg;
      rightMid = Math.min(rightMid, rightLower - minStepDeg);
      rightUpper = Math.max(minUpperDeg, Math.min(rightUpper, rightMid - minStepDeg));
    }

    const rUpper = Math.round(rightUpper * 10) / 10;
    const rMid = Math.round(rightMid * 10) / 10;
    const rLower = Math.round(rightLower * 10) / 10;

    let leftBase: number[];
    if (reducedMotion) {
      let lUpper = Math.max(-20, minUpperDeg);
      let lLower = Math.min(20, maxLowerDeg);
      if (lLower - lUpper < minStepDeg) {
        lLower = Math.min(maxLowerDeg, lUpper + minStepDeg);
        if (lLower - lUpper < minStepDeg) {
          lUpper = Math.max(minUpperDeg, lLower - minStepDeg);
        }
      }
      leftBase = [
        Math.round((180 - lUpper) * 10) / 10,
        Math.round((180 - lLower) * 10) / 10,
      ];
    } else {
      leftBase = [
        Math.round((180 - rUpper) * 10) / 10,
        Math.round((180 - rMid) * 10) / 10,
        Math.round((180 - rLower) * 10) / 10,
      ];
    }
    const rightBase = [rUpper, rMid, rLower];
    const hideAngle =
      dockSide === 'below'
        ? bottomSin >= 1 || topSin > -1
          ? 90
          : -90
        : topSin <= -1 || bottomSin < 1
        ? -90
        : 90;
    arcAngles = [...leftBase, ...rightBase, hideAngle];
  } else {
    const itemCount = reducedMotion ? 6 : 7;
    const baseSideRadius = Math.max(92, Math.round(halfPet + 48));
    const inwardSpace = horizontalAlign === 'left' ? cx : viewportWidth - cx;
    const outwardSpace = horizontalAlign === 'left' ? viewportWidth - cx : cx;
    const maxOutwardRadius = Math.max(
      baseSideRadius,
      Math.floor(outwardSpace - ARC_BUTTON_RADIUS - ARC_VIEWPORT_PAD)
    );
    const maxSideRadius = Math.min(
      maxOutwardRadius,
      Math.max(128, Math.round(halfPet + 80))
    );

    const preferredStart = -84;
    const preferredEnd = 84;
    const targetSpan = preferredEnd - preferredStart;

    const resolveSideCandidate = (radius: number) => {
      const inwardCos = clamp(
        (ARC_VIEWPORT_PAD + ARC_BUTTON_RADIUS - inwardSpace) / radius,
        -1,
        1
      );
      const absMaxByInward =
        inwardCos > -1 ? Math.acos(inwardCos) * RAD_TO_DEG : 180;
      const topSin = clamp(
        (ARC_VIEWPORT_PAD + ARC_BUTTON_RADIUS - cy) / radius,
        -1,
        1
      );
      const bottomSin = clamp(
        (viewportHeight - ARC_VIEWPORT_PAD - ARC_BUTTON_RADIUS - cy) / radius,
        -1,
        1
      );
      const minPhi =
        topSin > -1
          ? Math.max(-absMaxByInward, Math.asin(topSin) * RAD_TO_DEG)
          : -absMaxByInward;
      const maxPhi =
        bottomSin < 1
          ? Math.min(absMaxByInward, Math.asin(bottomSin) * RAD_TO_DEG)
          : absMaxByInward;

      if (minPhi >= maxPhi) {
        const mid = (minPhi + maxPhi) / 2;
        return { radius, startPhi: mid, endPhi: mid, chord: 0 };
      }

      let startPhi = clamp(preferredStart, minPhi, maxPhi);
      let endPhi = clamp(preferredEnd, minPhi, maxPhi);

      const minStepDeg =
        itemCount > 1
          ? 2 * Math.asin(Math.min(1, ARC_MIN_CENTER_DIST / (2 * radius))) * RAD_TO_DEG
          : 0;
      const desiredSpan = Math.min(
        maxPhi - minPhi,
        Math.max(targetSpan, minStepDeg * (itemCount - 1))
      );

      let deficit = desiredSpan - (endPhi - startPhi);
      if (deficit > 0) {
        if (dockSide === 'below') {
          const roomStart = startPhi - minPhi;
          const expandStart = Math.min(roomStart, deficit);
          startPhi -= expandStart;
          deficit -= expandStart;
          const roomEnd = maxPhi - endPhi;
          endPhi += Math.min(roomEnd, deficit);
        } else {
          const roomEnd = maxPhi - endPhi;
          const expandEnd = Math.min(roomEnd, deficit);
          endPhi += expandEnd;
          deficit -= expandEnd;
          const roomStart = startPhi - minPhi;
          startPhi -= Math.min(roomStart, deficit);
        }
      }

      const stepDeg = itemCount > 1 ? (endPhi - startPhi) / (itemCount - 1) : 180;
      const chord =
        itemCount > 1 ? 2 * radius * Math.sin((stepDeg * DEG_TO_RAD) / 2) : Infinity;

      return { radius, startPhi, endPhi, chord };
    };

    let best = resolveSideCandidate(baseSideRadius);
    if (best.chord < ARC_MIN_CENTER_DIST && maxSideRadius > baseSideRadius) {
      for (let r = baseSideRadius + 2; r <= maxSideRadius; r += 2) {
        const candidate = resolveSideCandidate(r);
        if (candidate.chord > best.chord) {
          best = candidate;
        }
        if (candidate.chord >= ARC_MIN_CENTER_DIST) {
          break;
        }
      }
    }

    orbitRadius = best.radius;
    const phiList = distributeFanAngles(itemCount, best.startPhi, best.endPhi);
    arcAngles = phiList.map((phi) =>
      Math.round((horizontalAlign === 'left' ? phi : 180 - phi) * 10) / 10
    );
  }

  const maxVerticalArcExtent = arcAngles.reduce((max, angleDeg) => {
    const rad = angleDeg * DEG_TO_RAD;
    const edge =
      dockSide === 'below'
        ? Math.sin(rad) * orbitRadius + ARC_BUTTON_RADIUS
        : -Math.sin(rad) * orbitRadius + ARC_BUTTON_RADIUS;
    return Math.max(max, Math.round(edge));
  }, 0);

  const oppositeArcExtent = arcAngles.reduce((max, angleDeg) => {
    const rad = angleDeg * DEG_TO_RAD;
    const edge =
      danmakuSide === 'above'
        ? -Math.sin(rad) * orbitRadius + ARC_BUTTON_RADIUS
        : Math.sin(rad) * orbitRadius + ARC_BUTTON_RADIUS;
    return Math.max(max, Math.round(edge));
  }, 0);

  const roundedHalfPet = Math.round(halfPet);
  const anchorOffsetFromCenter = Math.max(
    roundedHalfPet + 16,
    maxVerticalArcExtent + ARC_CTA_GAP
  );

  const sameSideDanmaku = danmakuSide === dockSide;
  const danmakuOffsetPx = Math.max(10, oppositeArcExtent + 8 - roundedHalfPet);
  const danmakuOffsetWithSubPx = sameSideDanmaku
    ? Math.max(
        danmakuOffsetPx,
        anchorOffsetFromCenter + ARC_SUB_EDITOR_HEIGHT + 8 - roundedHalfPet
      )
    : danmakuOffsetPx;

  return {
    dockSide,
    danmakuSide,
    horizontalAlign,
    orbitRadius,
    arcAngles,
    anchorOffsetFromCenter,
    danmakuOffsetPx,
    danmakuOffsetWithSubPx,
  };
}

export function isSamePetQuickMenuLayout(
  a: PetQuickMenuLayout,
  b: PetQuickMenuLayout
): boolean {
  if (
    a.dockSide !== b.dockSide ||
    a.danmakuSide !== b.danmakuSide ||
    a.horizontalAlign !== b.horizontalAlign ||
    a.orbitRadius !== b.orbitRadius ||
    a.anchorOffsetFromCenter !== b.anchorOffsetFromCenter ||
    a.danmakuOffsetPx !== b.danmakuOffsetPx ||
    a.danmakuOffsetWithSubPx !== b.danmakuOffsetWithSubPx ||
    a.arcAngles.length !== b.arcAngles.length
  ) {
    return false;
  }
  for (let i = 0; i < a.arcAngles.length; i++) {
    if (Math.abs(a.arcAngles[i] - b.arcAngles[i]) >= 1) {
      return false;
    }
  }
  return true;
}

export function formatTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : ''
  );
}

export function getSafeBounds(petSize: number): {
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

export function resolveInitialPos(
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

export function pickRandomWaypoint(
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

export function pickEdgePeekTarget(petSize: number): {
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

export function easeInOutSine(u: number): number {
  const t = clamp(u, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

export function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function buildRestGlanceScript(now: number, durationMs: number): RestGlanceStep[] {
  if (durationMs < 2400 || Math.random() < 0.25) return [];
  const firstDir = Math.random() < 0.5 ? -1 : 1;
  return [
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
}

export function extractLatestWeatherSnapshot(screens: readonly Screen[]): WeatherSnapshot | null {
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

export interface WeatherInsights {
  humidity?: number;
  rainSoon: boolean;
  rainInHours?: { hours: number; pop: number };
  rainZero: boolean;
  rainLowChance?: number;
  uvIndex?: number;
  aqi?: number;
}

export function analyzeWeatherInsights(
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
