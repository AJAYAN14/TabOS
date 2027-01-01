import { drawPumpkin } from '../drawUtils';
import type { HolidayEffectModule } from '../types';

export const halloweenEffect: HolidayEffectModule = {
  seed(runtime) {
    for (let i = 0; i < 7; i++) {
      runtime.ambient.push({
        type: 'bat',
        x: Math.random() * runtime.width,
        y: 65 + Math.random() * (runtime.height * 0.45),
        vx: (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 1.1),
        phase: Math.random() * Math.PI * 2,
        size: 10 + Math.random() * 7,
      });
    }
  },

  draw(ctx, runtime) {
    ctx.fillStyle = 'rgba(251, 146, 60, 0.88)';
    ctx.beginPath();
    ctx.arc(runtime.width - 130, 125, 38, 0, Math.PI * 2);
    ctx.fill();

    drawPumpkin(ctx, 76, runtime.height - 86, 26, runtime.tick);
    drawPumpkin(ctx, runtime.width - 76, runtime.height - 86, 24, runtime.tick);

    for (const a of runtime.ambient) {
      a.x += a.vx ?? 1.4;
      a.y += Math.sin(runtime.tick * 0.08 + (a.phase ?? 0)) * 0.85;
      if (a.x > runtime.width + 45) a.x = -45;
      if (a.x < -45) a.x = runtime.width + 45;
      const flap = Math.sin(runtime.tick * 0.25 + (a.phase ?? 0)) * 5;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.fillStyle = 'rgba(24, 12, 38, 0.88)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-a.size, -a.size * 0.8 + flap, -a.size * 1.6, flap);
      ctx.quadraticCurveTo(-a.size * 0.7, a.size * 0.3, 0, 2);
      ctx.quadraticCurveTo(a.size * 0.7, a.size * 0.3, a.size * 1.6, flap);
      ctx.quadraticCurveTo(a.size, -a.size * 0.8 + flap, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  },

  burst(runtime, x, y) {
    runtime.particles.push({
      kind: 'ghost',
      x,
      y,
      vx: (Math.random() - 0.5) * 1.4,
      vy: -1.2 - Math.random() * 0.8,
      alpha: 0.92,
      decay: 0.008,
      color: '#f8fafc',
      size: 20,
    });
  },
};
