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

export const SPRING_PRESETS = {
  EMERGE: { response: 0.28, dampingRatio: 1.0, launch: 1.0 },
  RECEDE: { response: 0.2, dampingRatio: 1.0, launch: 0.6 },
  KNOB_SETTLE: { response: 0.18, dampingRatio: 1.0 },
  PRESS: { response: 0.24, dampingRatio: 0.72 },
} as const;

/** 计算无起步迟滞的发射初速度：v0 = (to - from) * (2π / response) * launch */
export function computeLaunchVelocity(
  from: number,
  to: number,
  response: number,
  launch = 1.0
): number {
  const omega = (2 * Math.PI) / Math.max(response, 1e-3);
  return (to - from) * omega * Math.max(0, launch);
}

/** 非线性阻尼橡皮筋越界公式：保持符号并渐近逼近 limit */
export function rubberBand(distance: number, limit: number): number {
  if (limit <= 0 || distance === 0) return 0;
  const sign = distance < 0 ? -1 : 1;
  const abs = Math.abs(distance);
  return sign * ((abs * limit) / (abs + limit));
}

export interface AnalyticSpringConfig extends SpringConfig {
  /** 输出采样帧率（默认 60Hz） */
  sampleFps?: number;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 闭式解析求解阻尼谐振子在 tSec 时刻的相对位移与速度，帧率无关 */
export function solveAnalyticSpring(
  displacement: number,
  velocity: number,
  tSec: number,
  response = 0.36,
  dampingRatio = 0.8
): SpringState {
  if (tSec <= 0) {
    return { value: displacement, velocity };
  }
  const omega = (2 * Math.PI) / Math.max(response, 1e-3);
  const zeta = Math.max(dampingRatio, 0.05);

  if (zeta < 1 - 1e-5) {
    const alpha = zeta * omega;
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-alpha * tSec);
    const cos = Math.cos(wd * tSec);
    const sin = Math.sin(wd * tSec);
    const b = (velocity + alpha * displacement) / wd;
    return {
      value: decay * (displacement * cos + b * sin),
      velocity: decay * (velocity * cos - (displacement * wd + alpha * b) * sin),
    };
  }

  if (zeta <= 1 + 1e-5) {
    const decay = Math.exp(-omega * tSec);
    const b = velocity + omega * displacement;
    return {
      value: decay * (displacement + b * tSec),
      velocity: decay * (velocity - omega * b * tSec),
    };
  }

  const q = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega * (zeta - q);
  const r2 = -omega * (zeta + q);
  const c2 = (velocity - r1 * displacement) / (r2 - r1);
  const c1 = displacement - c2;
  const e1 = Math.exp(r1 * tSec);
  const e2 = Math.exp(r2 * tSec);
  return {
    value: c1 * e1 + c2 * e2,
    velocity: c1 * r1 * e1 + c2 * r2 * e2,
  };
}

/** 使用闭式解析解采样弹簧轨迹，末尾精确收敛至目标值 */
export function sampleAnalyticSpring(
  from: number,
  to: number,
  initialVelocity = 0,
  config: AnalyticSpringConfig = {}
): SpringSampleResult {
  const {
    dampingRatio = 0.8,
    response = 0.36,
    maxDurationMs = 650,
    precision = 0.0015,
    velocityThreshold = 0.015,
    sampleFps = 60,
  } = config;

  const dt = 1 / Math.max(30, sampleFps);
  const maxSteps = Math.max(1, Math.ceil((maxDurationMs / 1000) * Math.max(30, sampleFps)));
  const x0 = from - to;
  const values: number[] = [];
  let steps = 0;

  for (; steps <= maxSteps; steps++) {
    const tSec = steps * dt;
    const { value: dx, velocity: v } = solveAnalyticSpring(x0, initialVelocity, tSec, response, dampingRatio);
    values.push(to + dx);
    if (steps >= 6 && Math.abs(dx) < precision && Math.abs(v) < velocityThreshold) {
      break;
    }
  }

  values.push(to);
  const durationMs = Math.max(
    120,
    Math.min(maxDurationMs, Math.round(steps * dt * 1000))
  );
  return { values, durationMs };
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
