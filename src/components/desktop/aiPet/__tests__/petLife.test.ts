import { describe, expect, it } from 'vitest';
import {
  PET_FEED_STUFFED_THRESHOLD,
  PET_LIFE_MIN_ENERGY,
  PET_LIFE_MIN_FULFILLMENT,
  PET_LIFE_MIN_FULLNESS,
  PET_LIFE_MIN_MOOD,
  applyPetAction,
  applyPetFood,
  canAcceptFeed,
  canAcceptPlay,
  createDefaultPetLifeState,
  derivePetEmotion,
  isGroggyWakeUp,
  normalizePetLifeState,
  pickBestPetFood,
  resolveContextualPetCareAction,
  resolvePetCircadianProfile,
  settleOfflinePetLife,
  stepPetLife,
} from '../petLife';
import {
  DAYTIME_IDLE_WAKE_MS,
  LONG_ABSENCE_WAKE_MS,
  TYPING_FLOW_MIN_KEYS,
  TYPING_FLOW_WINDOW_MS,
  computeGrumpyAvoidGaze,
  isTypingFlowActive,
  shouldAutoWakeFromSleep,
  shouldSuppressAmbientChatter,
} from '../petTypesAndUtils';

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

  it('applies differentiated food nutrition and enforces stuffed / play / groggy boundaries', () => {
    const base = {
      ...createDefaultPetLifeState(1000),
      fullness: 30,
      mood: 50,
      energy: 45,
      fulfillment: 50,
    };

    expect(pickBestPetFood(base, () => 0.2)).toBe('onigiri');
    const afterOnigiri = applyPetFood(base, 'onigiri', 2000);
    const afterCookie = applyPetFood(base, 'cookie', 2000);
    const afterTea = applyPetFood(base, 'tea', 2000);

    expect(afterOnigiri.fullness).toBeGreaterThan(afterCookie.fullness);
    expect(afterCookie.mood).toBeGreaterThan(afterOnigiri.mood);
    expect(afterTea.energy).toBeGreaterThan(afterCookie.energy);

    expect(canAcceptFeed({ ...base, fullness: PET_FEED_STUFFED_THRESHOLD - 1 })).toBe(true);
    expect(canAcceptFeed({ ...base, fullness: PET_FEED_STUFFED_THRESHOLD })).toBe(false);

    expect(canAcceptPlay({ ...base, energy: 18, fullness: 60 })).toEqual({
      ok: false,
      reason: 'tired',
    });
    expect(canAcceptPlay({ ...base, energy: 60, fullness: 20 })).toEqual({
      ok: false,
      reason: 'hungry',
    });
    expect(canAcceptPlay({ ...base, energy: 60, fullness: 60 })).toEqual({ ok: true });

    expect(isGroggyWakeUp({ ...base, energy: 32 })).toBe(true);
    expect(isGroggyWakeUp({ ...base, energy: 70 })).toBe(false);
  });

  it('derives contextual single-button care action accurately by physiological state', () => {
    const base = createDefaultPetLifeState(1000);

    expect(
      resolveContextualPetCareAction({
        state: base,
        emotion: 'calm',
        isSleeping: true,
        restMood: 'sleeping',
        hour: 14,
      }).kind
    ).toBe('wake');

    expect(
      resolveContextualPetCareAction({
        state: { ...base, mood: 30 },
        emotion: 'down',
        isSleeping: false,
        restMood: 'active',
        hour: 14,
      })
    ).toEqual({ kind: 'comfort', urgent: true });

    expect(
      resolveContextualPetCareAction({
        state: { ...base, fullness: 32 },
        emotion: 'hungry',
        isSleeping: false,
        restMood: 'active',
        hour: 14,
      })
    ).toEqual({ kind: 'feed', urgent: true });

    expect(
      resolveContextualPetCareAction({
        state: { ...base, energy: 28 },
        emotion: 'tired',
        isSleeping: false,
        restMood: 'active',
        hour: 15,
      })
    ).toEqual({ kind: 'nap', urgent: true });

    expect(
      resolveContextualPetCareAction({
        state: base,
        emotion: 'happy',
        isSleeping: false,
        restMood: 'active',
        hour: 15,
      })
    ).toEqual({ kind: 'play', urgent: false });
  });

  it('distinguishes light-nap vs deep-sleep wake rules and prevents distant mouse instant-wake', () => {
    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'deep-sleep',
        pointerDist: 20,
        enterRadius: 140,
        idleBeforeMoveMs: LONG_ABSENCE_WAKE_MS + 10_000,
        source: 'pointermove',
      })
    ).toBe(false);

    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'light-nap',
        pointerDist: 500,
        enterRadius: 140,
        idleBeforeMoveMs: 160_000,
        source: 'pointermove',
      })
    ).toBe(false);

    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'light-nap',
        pointerDist: Infinity,
        enterRadius: 140,
        idleBeforeMoveMs: 160_000,
        source: 'keydown',
      })
    ).toBe(false);

    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'light-nap',
        pointerDist: 150,
        enterRadius: 140,
        idleBeforeMoveMs: 160_000,
        source: 'pointermove',
      })
    ).toBe(true);

    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'light-nap',
        pointerDist: 600,
        enterRadius: 140,
        idleBeforeMoveMs: LONG_ABSENCE_WAKE_MS + 1000,
        source: 'pointermove',
      })
    ).toBe(true);
  });

  it('gates ambient chatter under negative emotions / typing flow and flips gaze when grumpy', () => {
    expect(
      shouldSuppressAmbientChatter({
        emotion: 'happy',
        sleepDepth: 'none',
        restMood: 'active',
        inTypingFlow: false,
      })
    ).toBe(false);

    expect(
      shouldSuppressAmbientChatter({
        emotion: 'down',
        sleepDepth: 'none',
        restMood: 'active',
        inTypingFlow: false,
      })
    ).toBe(true);

    expect(
      shouldSuppressAmbientChatter({
        emotion: 'happy',
        sleepDepth: 'none',
        restMood: 'active',
        inTypingFlow: true,
      })
    ).toBe(true);

    const [gxRight] = computeGrumpyAvoidGaze(120, -30);
    const [gxLeft] = computeGrumpyAvoidGaze(-120, 30);
    expect(gxRight).toBeLessThan(0);
    expect(gxLeft).toBeGreaterThan(0);

    const now = 50_000;
    const burstKeys = Array.from(
      { length: TYPING_FLOW_MIN_KEYS },
      (_, idx) => now - idx * 600
    );
    expect(isTypingFlowActive(burstKeys, now)).toBe(true);
    expect(isTypingFlowActive(burstKeys, now + TYPING_FLOW_WINDOW_MS + 1000)).toBe(false);
  });

  it('adapts circadian rhythm across morning, midday, afternoon, and late night', () => {
    const morning = resolvePetCircadianProfile(9);
    const midday = resolvePetCircadianProfile(13);
    const afternoon = resolvePetCircadianProfile(15.5);
    const lateNight = resolvePetCircadianProfile(23.5);

    expect(morning.phase).toBe('morning');
    expect(morning.allowAutoDeepSleep).toBe(false);
    expect(morning.idleSleepMs).toBeGreaterThan(midday.idleSleepMs);
    expect(morning.energyDrainMultiplier).toBeLessThan(lateNight.energyDrainMultiplier);

    expect(midday.phase).toBe('midday');
    expect(midday.allowAutoDeepSleep).toBe(false);

    expect(afternoon.phase).toBe('afternoon');
    expect(afternoon.allowAutoDeepSleep).toBe(false);

    expect(lateNight.phase).toBe('lateNight');
    expect(lateNight.allowAutoDeepSleep).toBe(true);
    expect(lateNight.idleSleepMs).toBeLessThan(afternoon.idleSleepMs);
  });

  it('restores energy during long offline gaps instead of draining it to the floor', () => {
    const morningTime = new Date(2026, 11, 28, 10, 0, 0).getTime();
    const tiredBeforeBed = {
      ...createDefaultPetLifeState(morningTime - 6 * 60 * 60 * 1000),
      energy: 22,
      fullness: 60,
      mood: 62,
      fulfillment: 55,
    };
    const afterOvernight = settleOfflinePetLife(tiredBeforeBed, morningTime);
    expect(afterOvernight.energy).toBeGreaterThanOrEqual(92);
    expect(afterOvernight.fullness).toBeGreaterThanOrEqual(40);
    expect(afterOvernight.mood).toBeGreaterThan(tiredBeforeBed.mood);

    const afternoonTime = new Date(2026, 11, 28, 16, 0, 0).getTime();
    const tiredBeforeDayNap = {
      ...createDefaultPetLifeState(afternoonTime - 2 * 60 * 60 * 1000),
      energy: 30,
      fullness: 70,
    };
    const afterDayNap = settleOfflinePetLife(tiredBeforeDayNap, afternoonTime);
    expect(afterDayNap.energy).toBeGreaterThanOrEqual(78);
    expect(afterDayNap.fullness).toBeGreaterThanOrEqual(40);

    const shortGapStart = afternoonTime - 5 * 60 * 1000;
    const beforeShortGap = createDefaultPetLifeState(shortGapStart);
    const afterShortGap = settleOfflinePetLife(beforeShortGap, afternoonTime);
    expect(afterShortGap.energy).toBeLessThan(beforeShortGap.energy);
    expect(afterShortGap.fullness).toBeLessThan(beforeShortGap.fullness);
  });

  it('wakes daytime light naps easily on keydown or pointer move after brief idle', () => {
    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'light-nap',
        pointerDist: 600,
        enterRadius: 140,
        idleBeforeMoveMs: DAYTIME_IDLE_WAKE_MS + 1000,
        source: 'keydown',
        isDaytime: true,
      })
    ).toBe(true);

    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'light-nap',
        pointerDist: 600,
        enterRadius: 140,
        idleBeforeMoveMs: DAYTIME_IDLE_WAKE_MS - 10_000,
        source: 'keydown',
        isDaytime: true,
      })
    ).toBe(false);

    expect(
      shouldAutoWakeFromSleep({
        sleepDepth: 'deep-sleep',
        pointerDist: 10,
        enterRadius: 140,
        idleBeforeMoveMs: LONG_ABSENCE_WAKE_MS + 10_000,
        source: 'pointermove',
        isDaytime: true,
      })
    ).toBe(false);
  });
});
