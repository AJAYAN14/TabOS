import { sampleAnalyticSpring } from '../../utils/spring';

export type OnboardingStepId =
  | 'hello'
  | 'appearance'
  | 'wallpaper'
  | 'preferences'
  | 'companion'
  | 'ready';

export type OnboardingFinishAction =
  | 'none'
  | 'settings-account'
  | 'settings-ai'
  | 'bookmarks';

export const ONBOARDING_STEPS: readonly OnboardingStepId[] = [
  'hello',
  'appearance',
  'wallpaper',
  'preferences',
  'companion',
  'ready',
] as const;

export interface HelloGreeting {
  text: string;
  lang: string;
}

export const HELLO_GREETINGS: readonly HelloGreeting[] = [
  { text: '你好', lang: 'zh-CN' },
  { text: 'hello', lang: 'en' },
  { text: 'こんにちは', lang: 'ja' },
  { text: 'bonjour', lang: 'fr' },
  { text: 'hola', lang: 'es' },
  { text: 'hallo', lang: 'de' },
  { text: '안녕하세요', lang: 'ko' },
  { text: 'ciao', lang: 'it' },
] as const;

export function clampOnboardingStepIndex(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(ONBOARDING_STEPS.length - 1, Math.trunc(index)));
}

export interface StepTransitionAnimation {
  keyframes: Keyframe[];
  durationMs: number;
}

export function buildStepEnterAnimation(
  direction: 1 | -1,
  reducedMotion: boolean
): StepTransitionAnimation {
  if (reducedMotion) {
    return {
      keyframes: [{ opacity: 0 }, { opacity: 1 }],
      durationMs: 170,
    };
  }

  const offsetPx = direction === 1 ? 42 : -42;
  const { values, durationMs } = sampleAnalyticSpring(offsetPx, 0, 0, {
    dampingRatio: 1.0,
    response: 0.34,
    maxDurationMs: 520,
    precision: 0.15,
    velocityThreshold: 0.8,
  });

  const last = Math.max(1, values.length - 1);
  const keyframes: Keyframe[] = values.map((x, idx) => {
    const progress = idx / last;
    const opacity = Math.min(1, progress * 1.9);
    const scale = 0.985 + 0.015 * Math.min(1, progress * 1.25);
    return {
      transform: `translate3d(${x.toFixed(2)}px, 0, 0) scale(${scale.toFixed(4)})`,
      opacity: Number(opacity.toFixed(3)),
    };
  });

  return { keyframes, durationMs };
}

export function buildStepExitAnimation(
  direction: 1 | -1,
  reducedMotion: boolean
): StepTransitionAnimation {
  if (reducedMotion) {
    return {
      keyframes: [{ opacity: 1 }, { opacity: 0 }],
      durationMs: 130,
    };
  }

  const targetPx = direction === 1 ? -28 : 28;
  return {
    keyframes: [
      { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
      { transform: `translate3d(${targetPx}px, 0, 0) scale(0.988)`, opacity: 0 },
    ],
    durationMs: 170,
  };
}
