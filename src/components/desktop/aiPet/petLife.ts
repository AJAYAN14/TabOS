import { loadAuxData, saveAuxData } from '../../../platform/storage';

export const PET_LIFE_STORAGE_KEY = 'tabos_ai_pet_life_v1';

export const PET_LIFE_MIN_FULLNESS = 15;
export const PET_LIFE_MIN_ENERGY = 10;
export const PET_LIFE_MIN_MOOD = 18;
export const PET_LIFE_MIN_FULFILLMENT = 15;
const MAX_OFFLINE_DECAY_MS = 6 * 60 * 60 * 1000;
export const OFFLINE_NAP_THRESHOLD_MS = 15 * 60 * 1000;

export type PetCircadianPhase = 'morning' | 'midday' | 'afternoon' | 'lateNight';

export interface PetCircadianProfile {
  phase: PetCircadianPhase;
  idleBoredMs: number;
  idleDrowsyMs: number;
  idleSleepMs: number;
  energyDrainMultiplier: number;
  allowAutoDeepSleep: boolean;
  sleepRecoveryPerMin: number;
  napFullEnergy: number;
}

export function resolvePetCircadianProfile(
  dateOrHour: Date | number
): PetCircadianProfile {
  const rawHour =
    dateOrHour instanceof Date
      ? dateOrHour.getHours() + dateOrHour.getMinutes() / 60
      : dateOrHour;
  const hour = ((rawHour % 24) + 24) % 24;

  if (hour >= 6 && hour < 12) {
    return {
      phase: 'morning',
      idleBoredMs: 90_000,
      idleDrowsyMs: 240_000,
      idleSleepMs: 480_000,
      energyDrainMultiplier: 0.6,
      allowAutoDeepSleep: false,
      sleepRecoveryPerMin: 12,
      napFullEnergy: 92,
    };
  }
  if (hour >= 12 && hour < 14.5) {
    return {
      phase: 'midday',
      idleBoredMs: 60_000,
      idleDrowsyMs: 150_000,
      idleSleepMs: 270_000,
      energyDrainMultiplier: 1.1,
      allowAutoDeepSleep: false,
      sleepRecoveryPerMin: 13,
      napFullEnergy: 92,
    };
  }
  if (hour >= 14.5 && hour < 22.5) {
    return {
      phase: 'afternoon',
      idleBoredMs: 90_000,
      idleDrowsyMs: 210_000,
      idleSleepMs: 420_000,
      energyDrainMultiplier: 0.9,
      allowAutoDeepSleep: false,
      sleepRecoveryPerMin: 12,
      napFullEnergy: 92,
    };
  }
  return {
    phase: 'lateNight',
    idleBoredMs: 45_000,
    idleDrowsyMs: 90_000,
    idleSleepMs: 150_000,
    energyDrainMultiplier: 1.35,
    allowAutoDeepSleep: true,
    sleepRecoveryPerMin: 8.5,
    napFullEnergy: 94,
  };
}

function doesRangeOverlapOvernight(startMs: number, endMs: number): boolean {
  if (endMs <= startMs) return false;
  const span = Math.min(endMs - startMs, 24 * 60 * 60 * 1000);
  const stepMs = 30 * 60 * 1000;
  for (let offset = 0; offset <= span; offset += stepMs) {
    const hour = new Date(startMs + offset).getHours();
    if (hour >= 23 || hour < 6) {
      return true;
    }
  }
  const endHour = new Date(endMs).getHours();
  return endHour >= 23 || endHour < 6;
}

export interface PetLifeState {
  fullness: number;
  energy: number;
  mood: number;
  fulfillment: number;
  lastUpdatedAt: number;
  lastInteractionAt: number;
}

export type PetEmotion =
  | 'fulfilled'
  | 'happy'
  | 'calm'
  | 'hungry'
  | 'tired'
  | 'down'
  | 'grumpy';

export type PetLifeAction =
  | 'feed'
  | 'self-snack'
  | 'play'
  | 'self-play'
  | 'comfort'
  | 'nap'
  | 'chat-echo'
  | 'task-done'
  | 'all-tasks-done'
  | 'habit-done'
  | 'all-habits-done'
  | 'poke'
  | 'poke-dizzy'
  | 'nuzzle'
  | 'interact';

export type PetContextualCareKind =
  | 'wake'
  | 'feed'
  | 'comfort'
  | 'nap'
  | 'play';

export type PetFoodKind = 'onigiri' | 'apple' | 'cookie' | 'tea';

export const PET_FOOD_KINDS: readonly PetFoodKind[] = [
  'onigiri',
  'apple',
  'cookie',
  'tea',
];

function clampMetric(value: number, min: number, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function createDefaultPetLifeState(now = Date.now()): PetLifeState {
  return {
    fullness: 78,
    energy: 86,
    mood: 80,
    fulfillment: 72,
    lastUpdatedAt: now,
    lastInteractionAt: now,
  };
}

export function normalizePetLifeState(
  raw: unknown,
  now = Date.now()
): PetLifeState {
  const fallback = createDefaultPetLifeState(now);
  if (!raw || typeof raw !== 'object') return fallback;
  const candidate = raw as Partial<Record<keyof PetLifeState, unknown>>;
  const num = (val: unknown, fb: number, min: number) =>
    typeof val === 'number' && Number.isFinite(val) ? clampMetric(val, min) : fb;
  const ts = (val: unknown, fb: number) =>
    typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.min(val, now) : fb;

  return {
    fullness: num(candidate.fullness, fallback.fullness, PET_LIFE_MIN_FULLNESS),
    energy: num(candidate.energy, fallback.energy, PET_LIFE_MIN_ENERGY),
    mood: num(candidate.mood, fallback.mood, PET_LIFE_MIN_MOOD),
    fulfillment: num(
      candidate.fulfillment,
      fallback.fulfillment,
      PET_LIFE_MIN_FULFILLMENT
    ),
    lastUpdatedAt: ts(candidate.lastUpdatedAt, fallback.lastUpdatedAt),
    lastInteractionAt: ts(candidate.lastInteractionAt, fallback.lastInteractionAt),
  };
}

export function stepPetLife(
  state: PetLifeState,
  now: number,
  opts: { isSleeping: boolean; isIdleLong?: boolean; hour?: number }
): PetLifeState {
  const rawElapsed = Math.max(0, now - state.lastUpdatedAt);
  const elapsedMs = Math.min(rawElapsed, MAX_OFFLINE_DECAY_MS);
  if (elapsedMs <= 0) {
    return state;
  }

  const minutes = elapsedMs / 60_000;
  const profile = resolvePetCircadianProfile(
    opts.hour !== undefined ? opts.hour : new Date(now)
  );
  let { fullness, energy, mood, fulfillment } = state;

  if (opts.isSleeping) {
    energy += minutes * profile.sleepRecoveryPerMin;
    fullness -= minutes * 0.2;
    mood += minutes * 0.55;
    if (energy >= 82) {
      fulfillment += minutes * 1.1;
    }
  } else {
    fullness -= minutes * 0.45;
    energy -= minutes * 0.35 * profile.energyDrainMultiplier;

    let moodDeltaPerMin = -0.18;
    let fulfillmentDeltaPerMin = -0.12;
    if (opts.isIdleLong) {
      moodDeltaPerMin -= 1.35;
      fulfillmentDeltaPerMin -= 0.55;
    }
    if (fullness < 32) {
      moodDeltaPerMin -= 1.15;
      fulfillmentDeltaPerMin -= 0.45;
    }
    if (energy < 28) {
      moodDeltaPerMin -= 0.75;
    }
    mood += minutes * moodDeltaPerMin;
    fulfillment += minutes * fulfillmentDeltaPerMin;
  }

  return {
    fullness: clampMetric(fullness, PET_LIFE_MIN_FULLNESS),
    energy: clampMetric(energy, PET_LIFE_MIN_ENERGY),
    mood: clampMetric(mood, PET_LIFE_MIN_MOOD),
    fulfillment: clampMetric(fulfillment, PET_LIFE_MIN_FULFILLMENT),
    lastUpdatedAt: now,
    lastInteractionAt: state.lastInteractionAt,
  };
}

export function settleOfflinePetLife(
  state: PetLifeState,
  now: number
): PetLifeState {
  const rawElapsed = Math.max(0, now - state.lastUpdatedAt);
  if (rawElapsed <= 0) {
    return state;
  }
  if (rawElapsed < OFFLINE_NAP_THRESHOLD_MS) {
    return stepPetLife(state, now, { isSleeping: false, isIdleLong: false });
  }

  const elapsedMs = Math.min(rawElapsed, MAX_OFFLINE_DECAY_MS);
  const minutes = elapsedMs / 60_000;
  const overlapsNight = doesRangeOverlapOvernight(state.lastUpdatedAt, now);

  const recoveredEnergy = state.energy + minutes * (overlapsNight ? 1.15 : 0.7);
  const energyFloor = overlapsNight ? 92 : 78;
  const nextEnergy = Math.max(state.energy, Math.max(energyFloor, recoveredEnergy));

  const fullnessDrop = Math.min(28, minutes * 0.14);
  const rawFullness = state.fullness - fullnessDrop;
  const nextFullness =
    state.fullness >= 40 ? Math.max(40, rawFullness) : rawFullness;

  const nextMood = state.mood + Math.min(14, minutes * 0.08);
  const nextFulfillment = state.fulfillment + (overlapsNight ? 6 : 2);

  return {
    fullness: clampMetric(nextFullness, PET_LIFE_MIN_FULLNESS),
    energy: clampMetric(nextEnergy, PET_LIFE_MIN_ENERGY),
    mood: clampMetric(nextMood, PET_LIFE_MIN_MOOD),
    fulfillment: clampMetric(nextFulfillment, PET_LIFE_MIN_FULFILLMENT),
    lastUpdatedAt: now,
    lastInteractionAt: state.lastInteractionAt,
  };
}

export function applyPetAction(
  state: PetLifeState,
  action: PetLifeAction,
  now = Date.now()
): PetLifeState {
  let { fullness, energy, mood, fulfillment, lastInteractionAt } = state;

  switch (action) {
    case 'feed':
      fullness += 26;
      mood += 10;
      fulfillment += 11;
      energy += 4;
      lastInteractionAt = now;
      break;
    case 'self-snack':
      fullness += 15;
      mood += 4;
      fulfillment += 5;
      energy += 2;
      break;
    case 'play':
      mood += 16;
      fulfillment += 14;
      energy -= 9;
      fullness -= 4;
      lastInteractionAt = now;
      break;
    case 'self-play':
      mood += 8;
      fulfillment += 6;
      energy -= 5;
      fullness -= 2;
      break;
    case 'comfort':
      mood = mood < 48 ? Math.max(mood + 20, 62) : mood + 14;
      fulfillment += 13;
      energy += 2;
      lastInteractionAt = now;
      break;
    case 'task-done':
      mood += 10;
      fulfillment += 14;
      lastInteractionAt = now;
      break;
    case 'all-tasks-done':
      mood += 18;
      fulfillment += 22;
      lastInteractionAt = now;
      break;
    case 'habit-done':
      mood += 9;
      fulfillment += 13;
      lastInteractionAt = now;
      break;
    case 'all-habits-done':
      mood += 16;
      fulfillment += 20;
      lastInteractionAt = now;
      break;
    case 'poke':
      mood += 4;
      fulfillment += 2;
      lastInteractionAt = now;
      break;
    case 'poke-dizzy':
      mood -= 7;
      energy -= 3;
      lastInteractionAt = now;
      break;
    case 'nuzzle':
      mood += 5;
      fulfillment += 4;
      lastInteractionAt = now;
      break;
    case 'nap':
      mood += 6;
      fulfillment += 5;
      lastInteractionAt = now;
      break;
    case 'chat-echo':
      mood += 9;
      fulfillment += 11;
      lastInteractionAt = now;
      break;
    case 'interact':
      lastInteractionAt = now;
      break;
  }

  return {
    fullness: clampMetric(fullness, PET_LIFE_MIN_FULLNESS),
    energy: clampMetric(energy, PET_LIFE_MIN_ENERGY),
    mood: clampMetric(mood, PET_LIFE_MIN_MOOD),
    fulfillment: clampMetric(fulfillment, PET_LIFE_MIN_FULFILLMENT),
    lastUpdatedAt: now,
    lastInteractionAt,
  };
}

export function applyPetFood(
  state: PetLifeState,
  kind: PetFoodKind,
  now = Date.now()
): PetLifeState {
  let { fullness, energy, mood, fulfillment } = state;

  switch (kind) {
    case 'onigiri':
      fullness += 30;
      mood += 9;
      fulfillment += 11;
      energy += 5;
      break;
    case 'apple':
      fullness += 22;
      mood += 12;
      fulfillment += 12;
      energy += 6;
      break;
    case 'cookie':
      fullness += 18;
      mood += 18;
      fulfillment += 14;
      energy += 4;
      break;
    case 'tea':
      fullness += 12;
      mood += 13;
      fulfillment += 12;
      energy += 12;
      break;
  }

  return {
    fullness: clampMetric(fullness, PET_LIFE_MIN_FULLNESS),
    energy: clampMetric(energy, PET_LIFE_MIN_ENERGY),
    mood: clampMetric(mood, PET_LIFE_MIN_MOOD),
    fulfillment: clampMetric(fulfillment, PET_LIFE_MIN_FULFILLMENT),
    lastUpdatedAt: now,
    lastInteractionAt: now,
  };
}

export function pickBestPetFood(
  state: PetLifeState,
  random: () => number = Math.random
): PetFoodKind {
  if (state.fullness < 42) {
    return random() < 0.72 ? 'onigiri' : 'apple';
  }
  if (state.mood < 56) {
    return random() < 0.72 ? 'cookie' : 'tea';
  }
  if (state.energy < 52) {
    return random() < 0.72 ? 'tea' : 'apple';
  }
  return PET_FOOD_KINDS[Math.floor(random() * PET_FOOD_KINDS.length)];
}

export const PET_FEED_STUFFED_THRESHOLD = 94;
export const PET_PLAY_MIN_ENERGY = 24;
export const PET_PLAY_MIN_FULLNESS = 26;
export const PET_GROGGY_WAKE_ENERGY = 45;

export function canAcceptFeed(state: PetLifeState): boolean {
  return state.fullness < PET_FEED_STUFFED_THRESHOLD;
}

export function canAcceptPlay(
  state: PetLifeState
): { ok: true } | { ok: false; reason: 'tired' | 'hungry' } {
  if (state.energy < PET_PLAY_MIN_ENERGY) {
    return { ok: false, reason: 'tired' };
  }
  if (state.fullness < PET_PLAY_MIN_FULLNESS) {
    return { ok: false, reason: 'hungry' };
  }
  return { ok: true };
}

export function isGroggyWakeUp(state: PetLifeState): boolean {
  return state.energy < PET_GROGGY_WAKE_ENERGY;
}

export function resolveContextualPetCareAction(params: {
  state: PetLifeState;
  emotion: PetEmotion;
  isSleeping: boolean;
  restMood: 'active' | 'bored' | 'drowsy' | 'sleeping';
  hour: number;
}): { kind: PetContextualCareKind; urgent: boolean } {
  const { state, emotion, isSleeping, restMood, hour } = params;
  if (isSleeping || restMood === 'sleeping') {
    return { kind: 'wake', urgent: false };
  }
  if (emotion === 'down' || emotion === 'grumpy') {
    return { kind: 'comfort', urgent: true };
  }
  if (emotion === 'hungry' || state.fullness < 45) {
    return { kind: 'feed', urgent: state.fullness < 36 };
  }
  const isLateHour = hour >= 22.5 || hour < 6;
  if (
    emotion === 'tired' ||
    restMood === 'drowsy' ||
    (isLateHour && state.energy < 62)
  ) {
    return { kind: 'nap', urgent: state.energy < 34 };
  }
  return { kind: 'play', urgent: false };
}

export function derivePetEmotion(state: PetLifeState): PetEmotion {
  if (state.mood < 42) return 'down';
  if (state.energy < 34) return 'tired';
  if (state.fullness < 45) return 'hungry';
  if (
    state.fulfillment >= 82 &&
    state.mood >= 78 &&
    state.fullness >= 50 &&
    state.energy >= 40
  ) {
    return 'fulfilled';
  }
  if (state.mood >= 74 && state.fullness >= 42 && state.energy >= 34) {
    return 'happy';
  }
  return 'calm';
}

export async function loadPetLifeState(now = Date.now()): Promise<PetLifeState> {
  const raw = await loadAuxData<unknown>(PET_LIFE_STORAGE_KEY);
  const normalized = normalizePetLifeState(raw, now);
  return settleOfflinePetLife(normalized, now);
}

export async function savePetLifeState(state: PetLifeState): Promise<void> {
  await saveAuxData(PET_LIFE_STORAGE_KEY, state);
}
