import { describe, expect, it } from 'vitest';
import {
  HELLO_GREETINGS,
  ONBOARDING_STEPS,
  buildStepEnterAnimation,
  buildStepExitAnimation,
  clampOnboardingStepIndex,
} from '../onboardingMotion';

describe('onboardingMotion', () => {
  it('defines six ordered steps and non-empty multilingual greetings', () => {
    expect(ONBOARDING_STEPS).toEqual([
      'hello',
      'appearance',
      'wallpaper',
      'preferences',
      'companion',
      'ready',
    ]);
    expect(HELLO_GREETINGS.length).toBeGreaterThanOrEqual(4);
    expect(HELLO_GREETINGS[0].text).toBe('你好');
  });

  it('clamps step indices safely inside bounds', () => {
    expect(clampOnboardingStepIndex(-5)).toBe(0);
    expect(clampOnboardingStepIndex(2.8)).toBe(2);
    expect(clampOnboardingStepIndex(99)).toBe(ONBOARDING_STEPS.length - 1);
    expect(clampOnboardingStepIndex(Number.NaN)).toBe(0);
  });

  it('produces symmetric directional keyframes and respects reduced motion', () => {
    const enterForward = buildStepEnterAnimation(1, false);
    const enterBackward = buildStepEnterAnimation(-1, false);
    expect(enterForward.keyframes.length).toBeGreaterThan(2);
    expect(String(enterForward.keyframes[0].transform)).toContain('42.00px');
    expect(String(enterBackward.keyframes[0].transform)).toContain('-42.00px');

    const exitForward = buildStepExitAnimation(1, false);
    expect(String(exitForward.keyframes[1].transform)).toContain('-28px');

    const reducedEnter = buildStepEnterAnimation(1, true);
    expect(reducedEnter.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(reducedEnter.durationMs).toBeLessThanOrEqual(200);

    const reducedExit = buildStepExitAnimation(1, true);
    expect(reducedExit.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
  });
});
