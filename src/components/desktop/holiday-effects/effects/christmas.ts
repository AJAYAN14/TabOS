import type { HolidayEffectModule } from '../types';

const BULB_COLORS = ['#ef4444', '#22c55e', '#facc15', '#38bdf8'];

export const christmasEffect: HolidayEffectModule = {
  seed(runtime) {
    for (let i = 0; i < 60; i++) {
      runtime.ambient.push({
        type: 'snow',
        x: Math.random() * runtime.width,
        y: Math.random() * runtime.height,
        vy: 0.65 + Math.random() * 1.1,
        sway: Math.random() * Math.PI * 2,
        size: 1.5 + Math.random() * 3.1,
      });
    }
  },

  draw(ctx, runtime) {
    const bulbs = Math.max(8, Math.floor(runtime.width / 64));
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i <= bulbs; i++) {
      const bx = (runtime.width / bulbs) * i;
      const by = 8 + Math.sin(i * 0.9) * 7;
      if (i === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.stroke();

    for (let i = 1; i < bulbs; i++) {
      const bx = (runtime.width / bulbs) * i;
      const by = 10 + Math.sin(i * 0.9) * 7;
      ctx.fillStyle = BULB_COLORS[i % BULB_COLORS.length];
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(runtime.tick * 0.07 + i * 1.3);
      ctx.beginPath();
      ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    for (const a of runtime.ambient) {
      a.y += a.vy ?? 0.8;
      a.x += Math.sin(runtime.tick * 0.02 + (a.sway ?? 0)) * 0.5;
      if (a.y > runtime.height + 10) {
        a.y = -8;
        a.x = Math.random() * runtime.width;
      }
      ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.size, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  burst(runtime, x, y) {
    for (let i = 0; i < 18; i++) {
      const ang = (Math.PI * 2 * i) / 18;
      const spd = 1.6 + Math.random() * 2.4;
      runtime.particles.push({
        kind: 'star',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        alpha: 1,
        decay: 0.02,
        color: i % 3 === 0 ? '#fef08a' : '#e0f2fe',
        size: 5 + Math.random() * 3,
      });
    }
  },
};
