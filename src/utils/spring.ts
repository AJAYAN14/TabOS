export interface SpringConfig {
  /** 阻尼比：1.0 为临界阻尼无回弹，< 1.0 保留克制惯性过冲 */
  dampingRatio?: number;
  /** 响应时间（秒），越小越干脆 */
  response?: number;
  /** 最大模拟时长（毫秒），避免极低阻尼下永不收敛 */
  maxDurationMs?: number;
  /** 位置收敛阈值 */
  precision?: number;
  /** 速度收敛阈值 */
  velocityThreshold?: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringSampleResult {
  values: number[];
  durationMs: number;
}

export const SPRING_DT = 1 / 120;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** 单步推进阻尼谐振子，供 requestAnimationFrame 实时可打断弹簧复用 */
export function stepSpring(
  state: SpringState,
  target: number,
  dt: number,
  response = 0.34,
  dampingRatio = 1.0
): SpringState {
  const omega = (2 * Math.PI) / response;
  const stiffness = omega * omega;
  const damping = 2 * dampingRatio * omega;
  const displacement = state.value - target;
  const accel = -stiffness * displacement - damping * state.velocity;
  const nextVelocity = state.velocity + accel * dt;
  const nextValue = state.value + nextVelocity * dt;
  return { value: nextValue, velocity: nextVelocity };
}

/**
 * 以 120Hz 数值积分并按 60Hz 输出弹簧轨迹，末尾强制精确收敛到目标值。
 */
export function sampleSpring(
  from: number,
  to: number,
  initialVelocity = 0,
  config: SpringConfig = {}
): SpringSampleResult {
  const {
    dampingRatio = 1.0,
    response = 0.28,
    maxDurationMs = 650,
    precision = 0.002,
    velocityThreshold = 0.02,
  } = config;

  const values: number[] = [];
  const maxSteps = Math.ceil(maxDurationMs / 1000 / SPRING_DT);
  let state: SpringState = { value: from, velocity: initialVelocity };
  let steps = 0;

  for (; steps <= maxSteps; steps++) {
    if (steps % 2 === 0) {
      values.push(state.value);
    }
    if (
      steps >= 8 &&
      Math.abs(state.value - to) < precision &&
      Math.abs(state.velocity) < velocityThreshold
    ) {
      break;
    }
    state = stepSpring(state, to, SPRING_DT, response, dampingRatio);
  }

  values.push(to);
  const durationMs = Math.max(
    140,
    Math.min(maxDurationMs, Math.round(steps * SPRING_DT * 1000))
  );
  return { values, durationMs };
}

/** 采样单个归一化的 0→1 物理进度数组，适合驱动组合变换与透明度关键帧 */
export function sampleSpringProgress(config: SpringConfig = {}): SpringSampleResult {
  return sampleSpring(0, 1, 0, {
    precision: 0.001,
    velocityThreshold: 0.01,
    ...config,
  });
}

/** 将多组弹簧采样序列补齐到同一长度，便于合成单条 WAAPI 关键帧数组 */
export function alignSeriesLength(
  values: number[],
  targetLength: number,
  finalValue: number
): number[] {
  if (values.length >= targetLength) return values;
  const padded = values.slice();
  while (padded.length < targetLength) {
    padded.push(finalValue);
  }
  return padded;
}
