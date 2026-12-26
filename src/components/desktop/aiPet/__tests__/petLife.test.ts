import { describe, expect, it } from 'vitest';
import {
  PET_LIFE_MIN_ENERGY,
  PET_LIFE_MIN_FULFILLMENT,
  PET_LIFE_MIN_FULLNESS,
  PET_LIFE_MIN_MOOD,
  applyPetAction,
  createDefaultPetLifeState,
  derivePetEmotion,
  normalizePetLifeState,
  stepPetLife,
} from '../petLife';

describe('petLife', () => {
  it('normalizes malformed payloads safely with floor clamps', () => {
    const now = 1_700_000_000_000;
    const state = normalizePetLifeState(
      {
        fullness: -50,
        energy: Number.NaN,
        mood: 999,
        fulfillment: 1,
        lastUpdatedAt: now + 999_999,
        lastInteractionAt: -10,
      },
      now
    );

    expect(state.fullness).toBe(PET_LIFE_MIN_FULLNESS);
    expect(state.energy).toBe(86);
    expect(state.mood).toBe(100);
    expect(state.fulfillment).toBe(PET_LIFE_MIN_FULFILLMENT);
    expect(state.lastUpdatedAt).toBe(now);
    expect(state.lastInteractionAt).toBe(now);
  });

  it('caps offline decay to protect the pet from harsh neglect penalties', () => {
    const start = 1_700_000_000_000;
    const init = createDefaultPetLifeState(start);
    const afterTwoDays = stepPetLife(init, start + 48 * 60 * 60 * 1000, {
      isSleeping: false,
      isIdleLong: false,
    });

    expect(afterTwoDays.fullness).toBeGreaterThanOrEqual(PET_LIFE_MIN_FULLNESS);
    expect(afterTwoDays.energy).toBeGreaterThanOrEqual(PET_LIFE_MIN_ENERGY);
    expect(afterTwoDays.mood).toBeGreaterThanOrEqual(PET_LIFE_MIN_MOOD);
    expect(afterTwoDays.fulfillment).toBeGreaterThanOrEqual(PET_LIFE_MIN_FULFILLMENT);
  });

  it('recovers energy and raises fulfillment while sleeping', () => {
    const start = 1_700_000_000_000;
    const tired = { ...createDefaultPetLifeState(start), energy: 78, fulfillment: 60 };
    const rested = stepPetLife(tired, start + 5 * 60 * 1000, { isSleeping: true });

    expect(rested.energy).toBe(100);
    expect(rested.fulfillment).toBeGreaterThan(tired.fulfillment);
  });

  it('transitions emotions cleanly across down, hungry, tired, and fulfilled', () => {
    const base = createDefaultPetLifeState(1000);
    expect(derivePetEmotion({ ...base, mood: 30 })).toBe('down');
    expect(derivePetEmotion({ ...base, fullness: 20, mood: 80 })).toBe('hungry');
    expect(derivePetEmotion({ ...base, energy: 25, mood: 70, fullness: 70 })).toBe('tired');
    expect(derivePetEmotion({ ...base, fullness: 38, energy: 70, mood: 70 })).toBe('hungry');
    expect(
      derivePetEmotion({
        ...base,
        fullness: 88,
        energy: 88,
        mood: 90,
        fulfillment: 90,
      })
    ).toBe('fulfilled');
  });

  it('lifts mood quickly when comforting a sad pet or feeding a hungry pet', () => {
    const base = createDefaultPetLifeState(1000);
    const sad = { ...base, mood: 28, fulfillment: 25 };
    const comforted = applyPetAction(sad, 'comfort', 2000);
    expect(comforted.mood).toBeGreaterThanOrEqual(62);
    expect(comforted.fulfillment).toBeGreaterThan(sad.fulfillment);

    const sadAndHungry = { ...base, mood: 28, fullness: 20, fulfillment: 25 };
    const comfortedWhileHungry = applyPetAction(sadAndHungry, 'comfort', 2000);
    expect(derivePetEmotion(comfortedWhileHungry)).toBe('hungry');

    const hungry = { ...base, fullness: 22 };
    const fed = applyPetAction(hungry, 'feed', 2000);
    expect(fed.fullness).toBe(48);
    expect(fed.mood).toBeGreaterThan(hungry.mood);

    const dizzy = applyPetAction(base, 'poke-dizzy', 2000);
    expect(dizzy.mood).toBeLessThan(base.mood);
  });
});
