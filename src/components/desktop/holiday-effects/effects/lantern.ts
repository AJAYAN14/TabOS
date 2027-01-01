import { drawSkyLantern } from '../drawUtils';
import type { HolidayEffectModule } from '../types';

export const lanternEffect: HolidayEffectModule = {
  seed(runtime) {
    for (let i = 0; i < 14; i++) {
      runtime.ambient.push({
        type: 'skyLantern',
        x: Math.random() * runtime.width,
        y: Math.random() * runtime.height,
        vy: 0.35 + Math.random() * 0.45,
        sway: Math.random() * Math.PI * 2,
        size: 11 + Math.random() * 10,
      });
    }
  },

  draw(ctx, runtime) {
    for (const a of runtime.ambient) {
      a.y -= a.vy ?? 0.5;
      a.x += Math.sin(runtime.tick * 0.02 + (a.sway ?? 0)) * 0.35;
      if (a.y < -35) {
        a.y = runtime.height + 30;
        a.x = Math.random() * runtime.width;
      }
      drawSkyLantern(ctx, a.x, a.y, a.size);
    }
  },

  burst(runtime, x, y) {
    for (let i = 0; i < 3; i++) {
      runtime.ambient.push({
        type: 'skyLantern',
        x: x + (i - 1) * 32,
        y: y + Math.random() * 16,
        vy: 0.75 + Math.random() * 0.55,
        sway: Math.random() * Math.PI * 2,
        size: 14 + Math.random() * 8,
      });
    }
    if (runtime.ambient.length > 30) {
      runtime.ambient.splice(0, runtime.ambient.length - 30);
    }
  },
};
