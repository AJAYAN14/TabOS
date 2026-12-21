import type {
  GrokBotPokeKind,
  GrokBotState,
  GrokBotTheme,
} from '../../../engine/grokBotEngine';
import { getWeatherIconKind } from '../../../platform/weather';
import type { Screen, WeatherSnapshot } from '../../../types';
import { normalizeAiPetColor } from '../../../store/slices/persistence';

export interface PetDanmakuItem {
  id: number;
  text: string;
  prompt?: string;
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
export const DRAG_THRESHOLD_PX = 6;
export const NOTICE_MIN_RADIUS = 320;
export const STARTLE_SPEED_PX_S = 1350;
export const STARTLE_COOLDOWN_MS = 7000;
export const APPROACH_COOLDOWN_MS = 22000;
export const IDLE_BORED_MS = 45000;
export const IDLE_DROWSY_MS = 90000;
export const IDLE_SLEEP_MS = 140000;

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
  'celebrate',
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
