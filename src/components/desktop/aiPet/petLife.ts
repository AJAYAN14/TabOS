import { loadAuxData, saveAuxData } from '../../../platform/storage';

export const PET_LIFE_STORAGE_KEY = 'tabos_ai_pet_life_v1';

export const PET_LIFE_MIN_FULLNESS = 15;
export const PET_LIFE_MIN_ENERGY = 10;
export const PET_LIFE_MIN_MOOD = 18;
export const PET_LIFE_MIN_FULFILLMENT = 15;
const MAX_OFFLINE_DECAY_MS = 6 * 60 * 60 * 1000;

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
  | 'task-done'
  | 'all-tasks-done'
  | 'habit-done'
  | 'all-habits-done'
  | 'poke'
  | 'poke-dizzy'
  | 'nuzzle'
  | 'interact';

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
  opts: { isSleeping: boolean; isIdleLong?: boolean }
): PetLifeState {
  const rawElapsed = Math.max(0, now - state.lastUpdatedAt);
  const elapsedMs = Math.min(rawElapsed, MAX_OFFLINE_DECAY_MS);
  if (elapsedMs <= 0) {
    return state;
  }

  const minutes = elapsedMs / 60_000;
  let { fullness, energy, mood, fulfillment } = state;

  if (opts.isSleeping) {
    energy += minutes * 8.5;
    fullness -= minutes * 0.2;
    mood += minutes * 0.55;
    if (energy >= 82) {
      fulfillment += minutes * 1.1;
    }
  } else {
    fullness -= minutes * 0.45;
    energy -= minutes * 0.35;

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
      fullness += 18;
      mood += 6;
      fulfillment += 7;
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

export function derivePetEmotion(state: PetLifeState): PetEmotion {
  if (state.mood < 42 || state.fullness < 26) return 'down';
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
  return stepPetLife(normalized, now, { isSleeping: false, isIdleLong: false });
}

export async function savePetLifeState(state: PetLifeState): Promise<void> {
  await saveAuxData(PET_LIFE_STORAGE_KEY, state);
}
