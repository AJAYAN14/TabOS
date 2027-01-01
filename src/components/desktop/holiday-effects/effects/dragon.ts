import { drawDragonBoat } from '../drawUtils';
import type { HolidayEffectModule } from '../types';

export const dragonEffect: HolidayEffectModule = {
  seed(runtime) {
    for (let i = 0; i < 16; i++) {
      runtime.ambient.push({
        type: 'leaf',
        x: Math.random() * runtime.width,
        y: Math.random() * runtime.height * 0.75,
        vx: 0.6 + Math.random() * 0.9,
        vy: 0.25 + Math.random() * 0.35,
        rot: Math.random() * Math.PI * 2,
        size: 7 + Math.random() * 5,
      });
    }
    runtime.ambient.push({
      type: 'boat',
      x: runtime.width * 0.14,
      y: runtime.height - 92,
      speed: 1.15,
      size: 1,
    });
  },

  draw(ctx, runtime) {
    for (const a of runtime.ambient) {
      if (a.type === 'boat') {
        a.x += a.speed ?? 1.1;
        if (a.x > runtime.width + 100) a.x = -100;
        drawDragonBoat(ctx, a.x, runtime.height - 92, runtime.tick);
      } else {
        a.x += a.vx ?? 0.7;
        a.y += a.vy ?? 0.3;
        a.rot = (a.rot ?? 0) + 0.03;
        if (a.x > runtime.width + 20 || a.y > runtime.height - 60) {
          a.x = -15;
          a.y = Math.random() * runtime.height * 0.65;
        }
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(a.rot);
        ctx.fillStyle = 'rgba(74, 222, 128, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, 0, a.size, a.size * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  },

  burst(runtime, x, y) {
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.8;
      runtime.particles.push({
        kind: i % 3 === 0 ? 'leafBurst' : 'splash',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.2,
        alpha: 1,
        decay: 0.02,
        color: i % 3 === 0 ? '#4ade80' : '#a7f3d0',
        size: 3 + Math.random() * 3,
      });
    }
  },
};
