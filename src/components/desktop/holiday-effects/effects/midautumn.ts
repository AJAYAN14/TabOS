import type { HolidayEffectModule } from '../types';

export const midautumnEffect: HolidayEffectModule = {
  seed(runtime) {
    for (let i = 0; i < 28; i++) {
      runtime.ambient.push({
        type: 'osmanthus',
        x: Math.random() * runtime.width,
        y: Math.random() * runtime.height,
        vx: -0.35 - Math.random() * 0.4,
        vy: 0.45 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        size: 2.5 + Math.random() * 2.5,
      });
    }
    for (let i = 0; i < 4; i++) {
      runtime.ambient.push({
        type: 'cloud',
        x: Math.random() * runtime.width,
        y: 85 + i * 42,
        speed: 0.18 + (i % 2) * 0.08,
        scale: 0.9 + Math.random() * 0.5,
        size: 1,
      });
    }
  },

  draw(ctx, runtime) {
    const mx = runtime.width - 135;
    const my = 128;
    const mg = ctx.createRadialGradient(mx, my, 18, mx, my, 118);
    mg.addColorStop(0, 'rgba(254, 240, 138, 0.38)');
    mg.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, 118, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(254, 240, 138, 0.88)';
    ctx.beginPath();
    ctx.arc(mx, my, 44, 0, Math.PI * 2);
    ctx.fill();

    for (const a of runtime.ambient) {
      if (a.type === 'cloud') {
        a.x += a.speed ?? 0.2;
        if (a.x > runtime.width + 120) a.x = -120;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.ellipse(a.x, a.y, 64 * (a.scale ?? 1), 15 * (a.scale ?? 1), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        a.x += (a.vx ?? -0.4) + Math.sin(runtime.tick * 0.03 + (a.phase ?? 0)) * 0.3;
        a.y += a.vy ?? 0.5;
        if (a.y > runtime.height + 10) {
          a.y = -10;
          a.x = Math.random() * runtime.width;
        }
        if (a.x < -10) a.x = runtime.width + 10;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.88)';
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },

  burst(runtime, x, y) {
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.9 + Math.random() * 2.6;
      runtime.particles.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.7,
        alpha: 1,
        decay: 0.015,
        color: i % 2 === 0 ? '#fde047' : '#fbbf24',
        size: 2.5 + Math.random() * 2,
      });
    }
  },
};
