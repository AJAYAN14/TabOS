import { drawHeart } from '../drawUtils';
import type { HolidayEffectModule } from '../types';

export const valentineEffect: HolidayEffectModule = {
  seed(runtime) {
    for (let i = 0; i < 22; i++) {
      runtime.ambient.push({
        type: 'heart',
        x: Math.random() * runtime.width,
        y: Math.random() * runtime.height,
        vy: 0.55 + Math.random() * 0.85,
        sway: Math.random() * Math.PI * 2,
        size: 8 + Math.random() * 11,
        alpha: 0.35 + Math.random() * 0.4,
      });
    }
  },

  draw(ctx, runtime) {
    for (const a of runtime.ambient) {
      a.y -= a.vy ?? 0.7;
      a.x += Math.sin(runtime.tick * 0.025 + (a.sway ?? 0)) * 0.5;
      if (a.y < -25) {
        a.y = runtime.height + 20;
        a.x = Math.random() * runtime.width;
      }
      drawHeart(ctx, a.x, a.y, a.size, '#f472b6', a.alpha ?? 0.65);
    }
  },

  burst(runtime, x, y) {
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.5;
      runtime.particles.push({
        kind: 'heartBurst',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.2,
        alpha: 1,
        decay: 0.016,
        color: i % 2 === 0 ? '#f472b6' : '#fda4af',
        size: 8 + Math.random() * 6,
      });
    }
  },
};
