import { describe, expect, it } from 'vitest';
import {
  CAPTCHA_GRID_SIZE,
  CAPTCHA_TOKEN_TTL_MS,
  createIconGridChallenge,
  createMathChallenge,
  createSeededRandom,
  isLocalCaptchaTokenValid,
  issueLocalCaptchaToken,
  verifyIconGridSelection,
  verifyMathAnswer,
} from '../captchaChallenge';

describe('captchaChallenge', () => {
  it('generates a 3x3 icon grid with 2 to 4 matching targets', () => {
    const rng = createSeededRandom(42);
    for (let i = 0; i < 30; i += 1) {
      const challenge = createIconGridChallenge(rng, 1000 + i);
      expect(challenge.cells).toHaveLength(CAPTCHA_GRID_SIZE);
      expect(challenge.targetIndices.length).toBeGreaterThanOrEqual(2);
      expect(challenge.targetIndices.length).toBeLessThanOrEqual(4);

      const matched = challenge.cells
        .filter((cell) => cell.category === challenge.targetCategory)
        .map((cell) => cell.index);
      expect(matched).toEqual(challenge.targetIndices);
    }
  });

  it('excludes previous target category when rotating challenges', () => {
    const rng = createSeededRandom(7);
    const first = createIconGridChallenge(rng, 1000);
    const second = createIconGridChallenge(rng, 2000, first.targetCategory);
    expect(second.targetCategory).not.toBe(first.targetCategory);
  });

  it('verifies icon grid selections strictly', () => {
    const rng = createSeededRandom(123);
    const challenge = createIconGridChallenge(rng, 1000);
    const correct = [...challenge.targetIndices];
    const wrongIndex = challenge.cells.find((c) => c.category !== challenge.targetCategory)!.index;

    expect(verifyIconGridSelection(challenge, correct)).toBe(true);
    expect(verifyIconGridSelection(challenge, [...correct].reverse())).toBe(true);
    expect(verifyIconGridSelection(challenge, [])).toBe(false);
    expect(verifyIconGridSelection(challenge, correct.slice(1))).toBe(false);
    expect(verifyIconGridSelection(challenge, [...correct, wrongIndex])).toBe(false);
  });

  it('generates valid non-negative math challenges across all operators', () => {
    const rng = createSeededRandom(99);
    const seenOps = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      const challenge = createMathChallenge(rng, 2000 + i);
      seenOps.add(challenge.operator);
      expect(challenge.answer).toBeGreaterThanOrEqual(0);
      if (challenge.operator === '+') {
        expect(challenge.answer).toBe(challenge.left + challenge.right);
      } else if (challenge.operator === '-') {
        expect(challenge.answer).toBe(challenge.left - challenge.right);
      } else {
        expect(challenge.answer).toBe(challenge.left * challenge.right);
      }
    }
    expect(seenOps.has('+')).toBe(true);
    expect(seenOps.has('-')).toBe(true);
    expect(seenOps.has('×')).toBe(true);
  });

  it('validates math answers cleanly', () => {
    const rng = createSeededRandom(55);
    const challenge = createMathChallenge(rng, 3000);
    expect(verifyMathAnswer(challenge, String(challenge.answer))).toBe(true);
    expect(verifyMathAnswer(challenge, `  ${challenge.answer}  `)).toBe(true);
    expect(verifyMathAnswer(challenge, String(challenge.answer + 1))).toBe(false);
    expect(verifyMathAnswer(challenge, '')).toBe(false);
    expect(verifyMathAnswer(challenge, 'abc')).toBe(false);
    expect(verifyMathAnswer(challenge, `${challenge.answer}a`)).toBe(false);
  });

  it('issues and validates expiring local captcha tokens', () => {
    const now = 50_000;
    const token = issueLocalCaptchaToken('cap_test', now, createSeededRandom(11));
    expect(isLocalCaptchaTokenValid(token, now)).toBe(true);
    expect(isLocalCaptchaTokenValid(token, now + CAPTCHA_TOKEN_TTL_MS)).toBe(true);
    expect(isLocalCaptchaTokenValid(token, now + CAPTCHA_TOKEN_TTL_MS + 1)).toBe(false);
    expect(isLocalCaptchaTokenValid('invalid-token', now)).toBe(false);
    expect(isLocalCaptchaTokenValid(null, now)).toBe(false);
  });
});
