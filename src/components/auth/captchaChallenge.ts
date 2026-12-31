export type CaptchaMode = 'icon_grid' | 'math';

export type CaptchaIconCategory =
  | 'bus'
  | 'car'
  | 'bike'
  | 'plane'
  | 'ship'
  | 'home'
  | 'clock'
  | 'key'
  | 'umbrella'
  | 'coffee';

export const CAPTCHA_ICON_CATEGORIES: readonly CaptchaIconCategory[] = [
  'bus',
  'car',
  'bike',
  'plane',
  'ship',
  'home',
  'clock',
  'key',
  'umbrella',
  'coffee',
] as const;

export const CAPTCHA_GRID_SIZE = 9;
export const CAPTCHA_TOKEN_TTL_MS = 3 * 60 * 1000;
const LOCAL_TOKEN_PREFIX = 'tabos_local_cap_v1';

export interface CaptchaGridCell {
  index: number;
  category: CaptchaIconCategory;
  rotationDeg: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  noiseSeed: number;
}

export interface IconGridChallenge {
  kind: 'icon_grid';
  id: string;
  targetCategory: CaptchaIconCategory;
  targetIndices: number[];
  cells: CaptchaGridCell[];
  createdAtMs: number;
}

export interface MathChallenge {
  kind: 'math';
  id: string;
  left: number;
  right: number;
  operator: '+' | '-' | '×';
  expression: string;
  answer: number;
  noiseSeed: number;
  createdAtMs: number;
}

export type CaptchaChallenge = IconGridChallenge | MathChallenge;

function createRandomInt(rng: () => number, minInclusive: number, maxInclusive: number): number {
  return minInclusive + Math.floor(rng() * (maxInclusive - minInclusive + 1));
}

function createChallengeId(rng: () => number, nowMs: number): string {
  const rand = Math.floor(rng() * 0x100000000).toString(36);
  return `cap_${nowMs.toString(36)}_${rand}`;
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function createIconGridChallenge(
  rng: () => number = Math.random,
  nowMs = Date.now(),
  excludeCategory?: CaptchaIconCategory
): IconGridChallenge {
  const candidateTargets = excludeCategory
    ? CAPTCHA_ICON_CATEGORIES.filter((item) => item !== excludeCategory)
    : [...CAPTCHA_ICON_CATEGORIES];

  const targetCategory =
    candidateTargets[createRandomInt(rng, 0, candidateTargets.length - 1)];
  const distractors = CAPTCHA_ICON_CATEGORIES.filter((item) => item !== targetCategory);

  const targetCount = createRandomInt(rng, 2, 4);
  const categories: CaptchaIconCategory[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    categories.push(targetCategory);
  }
  while (categories.length < CAPTCHA_GRID_SIZE) {
    const distractor = distractors[createRandomInt(rng, 0, distractors.length - 1)];
    categories.push(distractor);
  }

  shuffleInPlace(categories, rng);

  const targetIndices: number[] = [];
  const cells: CaptchaGridCell[] = categories.map((category, index) => {
    if (category === targetCategory) {
      targetIndices.push(index);
    }
    return {
      index,
      category,
      rotationDeg: createRandomInt(rng, -18, 18),
      scale: Number((0.9 + rng() * 0.18).toFixed(2)),
      offsetX: createRandomInt(rng, -4, 4),
      offsetY: createRandomInt(rng, -4, 4),
      noiseSeed: createRandomInt(rng, 1, 100000),
    };
  });

  return {
    kind: 'icon_grid',
    id: createChallengeId(rng, nowMs),
    targetCategory,
    targetIndices,
    cells,
    createdAtMs: nowMs,
  };
}

export function createMathChallenge(
  rng: () => number = Math.random,
  nowMs = Date.now()
): MathChallenge {
  const opRoll = createRandomInt(rng, 0, 2);
  let left = 0;
  let right = 0;
  let operator: '+' | '-' | '×' = '+';
  let answer = 0;

  if (opRoll === 0) {
    operator = '+';
    left = createRandomInt(rng, 2, 19);
    right = createRandomInt(rng, 2, 19);
    answer = left + right;
  } else if (opRoll === 1) {
    operator = '-';
    const a = createRandomInt(rng, 8, 28);
    const b = createRandomInt(rng, 2, Math.min(15, a - 1));
    left = a;
    right = b;
    answer = a - b;
  } else {
    operator = '×';
    left = createRandomInt(rng, 2, 9);
    right = createRandomInt(rng, 2, 9);
    answer = left * right;
  }

  return {
    kind: 'math',
    id: createChallengeId(rng, nowMs),
    left,
    right,
    operator,
    expression: `${left} ${operator} ${right} = ?`,
    answer,
    noiseSeed: createRandomInt(rng, 1, 100000),
    createdAtMs: nowMs,
  };
}

export function createCaptchaChallenge(
  mode: CaptchaMode,
  rng: () => number = Math.random,
  nowMs = Date.now(),
  excludeCategory?: CaptchaIconCategory
): CaptchaChallenge {
  return mode === 'icon_grid'
    ? createIconGridChallenge(rng, nowMs, excludeCategory)
    : createMathChallenge(rng, nowMs);
}

export function verifyIconGridSelection(
  challenge: IconGridChallenge,
  selectedIndices: readonly number[]
): boolean {
  const uniqueSelected = Array.from(new Set(selectedIndices));
  if (uniqueSelected.length !== challenge.targetIndices.length) {
    return false;
  }
  const targetSet = new Set(challenge.targetIndices);
  return uniqueSelected.every((idx) => targetSet.has(idx));
}

export function verifyMathAnswer(challenge: MathChallenge, rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!/^\d{1,4}$/.test(trimmed)) {
    return false;
  }
  return Number.parseInt(trimmed, 10) === challenge.answer;
}

export function issueLocalCaptchaToken(
  challengeId: string,
  nowMs = Date.now(),
  rng: () => number = Math.random
): string {
  const nonce = Math.floor(rng() * 0x100000000).toString(36);
  return `${LOCAL_TOKEN_PREFIX}.${challengeId}.${nowMs.toString(36)}.${nonce}`;
}

export function isLocalCaptchaTokenValid(
  token: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== LOCAL_TOKEN_PREFIX) {
    return false;
  }
  const issuedAtMs = Number.parseInt(parts[2], 36);
  if (!Number.isFinite(issuedAtMs) || issuedAtMs <= 0) {
    return false;
  }
  return nowMs >= issuedAtMs && nowMs - issuedAtMs <= CAPTCHA_TOKEN_TTL_MS;
}

export function createSeededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
