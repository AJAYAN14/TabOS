import type { HolidayEffectModule, HolidayEffectRuntime } from '../types';

const CONFETTI_PALETTE = ['#38bdf8', '#fbbf24', '#f472b6', '#34d399', '#a78bfa', '#ffffff'];

function launchConfetti(
  runtime: HolidayEffectRuntime,
  x: number,
  y: number,
  dir: number
): void {
  for (let i = 0; i < 36; i++) {
    const vx =
      dir === 0
        ? (Math.random() - 0.5) * 8.5
        : dir * (2.2 + Math.random() * 6.2);
    const vy = -4.2 - Math.random() * 5.8;
    runtime.particles.push({
      kind: 'confetti',
      x,
      y,
      vx,
      vy,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      alpha: 1,
      decay: 0.006 + Math.random() * 0.004,
      color: CONFETTI_PALETTE[i % CONFETTI_PALETTE.length],
      size: 5,
      w: 7 + Math.random() * 4,
      h: 4 + Math.random() * 2.5,
    });
  }
}

export const newyearEffect: HolidayEffectModule = {
  seed(runtime) {
    launchConfetti(runtime, runtime.width * 0.16, runtime.height * 0.72, 1);
    launchConfetti(runtime, runtime.width * 0.84, runtime.height * 0.72, -1);
  },

  draw() {
    // 彩纸粒子由外层调度循环统一绘制与回收
  },

  burst(runtime) {
    launchConfetti(runtime, runtime.width * 0.16, runtime.height * 0.72, 1);
    launchConfetti(runtime, runtime.width * 0.84, runtime.height * 0.72, -1);
  },
};
