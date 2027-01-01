import { drawLantern } from '../drawUtils';
import type { HolidayEffectModule, HolidayEffectRuntime } from '../types';

const FIREWORK_PALETTE = ['#ffd166', '#ff595e', '#ff9f1c', '#ffe8a3', '#ff7aa2'];

function launchFirework(runtime: HolidayEffectRuntime, x: number, y: number): void {
  const color = FIREWORK_PALETTE[Math.floor(Math.random() * FIREWORK_PALETTE.length)];
  const count = 30;
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
    const spd = 1.8 + Math.random() * 3.4;
    runtime.particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      alpha: 1,
      decay: 0.014 + Math.random() * 0.012,
      color,
      size: 2.4 + Math.random() * 1.8,
    });
  }
}

export const springEffect: HolidayEffectModule = {
  seed(runtime) {
    const count = Math.max(4, Math.min(8, Math.floor(runtime.width / 220)));
    for (let i = 0; i < count; i++) {
      runtime.ambient.push({
        type: 'lantern',
        x: (runtime.width / count) * (i + 0.5),
        y: 44 + (i % 2) * 16,
        phase: i * 1.1,
        size: 14 + (i % 2) * 3,
      });
    }
    launchFirework(runtime, runtime.width * 0.25, runtime.height * 0.28);
    launchFirework(runtime, runtime.width * 0.75, runtime.height * 0.25);
  },

  draw(ctx, runtime) {
    for (const a of runtime.ambient) {
      const swing = Math.sin(runtime.tick * 0.03 + (a.phase ?? 0)) * 7;
      ctx.strokeStyle = 'rgba(255,214,130,0.45)';
      ctx.beginPath();
      ctx.moveTo(a.x, 0);
      ctx.lineTo(a.x + swing, a.y - a.size);
      ctx.stroke();
      drawLantern(ctx, a.x + swing, a.y, a.size);
    }
  },

  burst(runtime, x, y) {
    launchFirework(runtime, x, y);
  },

  setupListeners(runtime) {
    let lastMoveTime = 0;
    let lastMoveX = -999;
    let lastMoveY = -999;
    let lastClickTime = 0;

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveTime < 45) return;
      const dx = e.clientX - lastMoveX;
      const dy = e.clientY - lastMoveY;
      if (dx * dx + dy * dy < 196) return;
      lastMoveTime = now;
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;
      for (let i = 0; i < 3; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.5 + Math.random() * 1.4;
        runtime.particles.push({
          kind: 'spark',
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.35,
          alpha: 0.92,
          decay: 0.028 + Math.random() * 0.016,
          color: FIREWORK_PALETTE[Math.floor(Math.random() * FIREWORK_PALETTE.length)],
          size: 1.8 + Math.random() * 1.4,
        });
      }
      if (runtime.particles.length > 260) {
        runtime.particles.splice(0, runtime.particles.length - 260);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastClickTime < 180) return;
      lastClickTime = now;
      launchFirework(runtime, e.clientX, e.clientY);
      if (runtime.particles.length > 280) {
        runtime.particles.splice(0, runtime.particles.length - 280);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  },
};
