import React, { useEffect, useRef, useState } from 'react';
import {
  HOLIDAY_EFFECT_DEBUG_EVENT,
  detectTodayHolidayEffect,
  getHolidayEffectDebugState,
  type HolidayEffectDebugState,
  type HolidayEffectId,
} from '../../engine/holidayEffects';
import { drawHeart } from './holiday-effects/drawUtils';
import { HOLIDAY_EFFECT_MODULES } from './holiday-effects';
import type { HolidayEffectRuntime } from './holiday-effects/types';

interface HolidayEasterEggLayerProps {
  enabled: boolean;
  suppressed?: boolean;
}

function updateAndDrawParticles(
  ctx: CanvasRenderingContext2D,
  runtime: HolidayEffectRuntime
): void {
  const { particles } = runtime;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    if (p.kind === 'spark' || p.kind === 'splash' || p.kind === 'leafBurst') {
      p.vy += 0.045;
    }
    if (p.kind === 'confetti') {
      p.vy += 0.11;
      p.vx *= 0.985;
      p.rot = (p.rot ?? 0) + (p.vrot ?? 0);
    }
    p.alpha -= p.decay;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    if (p.kind === 'confetti') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot ?? 0);
      ctx.fillStyle = p.color;
      ctx.fillRect(-(p.w ?? 6) / 2, -(p.h ?? 3.5) / 2, p.w ?? 6, p.h ?? 3.5);
    } else if (p.kind === 'heartBurst') {
      drawHeart(ctx, p.x, p.y, p.size, p.color, p.alpha);
    } else if (p.kind === 'ghost') {
      ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(248,250,252,0.92)';
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.65, Math.PI, 0);
      ctx.lineTo(p.size * 0.65, p.size * 0.7);
      ctx.lineTo(p.size * 0.25, p.size * 0.45);
      ctx.lineTo(0, p.size * 0.7);
      ctx.lineTo(-p.size * 0.25, p.size * 0.45);
      ctx.lineTo(-p.size * 0.65, p.size * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-4, -1, 2, 0, Math.PI * 2);
      ctx.arc(4, -1, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'star') {
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.fillRect(-p.size / 2, -1, p.size, 2);
      ctx.fillRect(-1, -p.size / 2, 2, p.size);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export const HolidayEasterEggLayer: React.FC<HolidayEasterEggLayerProps> = ({
  enabled,
  suppressed = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [debugState, setDebugState] = useState<HolidayEffectDebugState>(() =>
    getHolidayEffectDebugState()
  );

  useEffect(() => {
    const onDebug = (e: Event) => {
      const detail = (e as CustomEvent<HolidayEffectDebugState>).detail;
      if (detail) setDebugState(detail);
    };
    window.addEventListener(HOLIDAY_EFFECT_DEBUG_EVENT, onDebug);
    return () => window.removeEventListener(HOLIDAY_EFFECT_DEBUG_EVENT, onDebug);
  }, []);

  const activeEffectId: HolidayEffectId | null = enabled
    ? debugState.overrideId ?? detectTodayHolidayEffect()
    : null;

  useEffect(() => {
    if (!activeEffectId || suppressed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const effectModule = HOLIDAY_EFFECT_MODULES[activeEffectId];
    const runtime: HolidayEffectRuntime = {
      width: window.innerWidth,
      height: window.innerHeight,
      tick: 0,
      ambient: [],
      particles: [],
    };
    let rafId = 0;

    const resize = () => {
      runtime.width = window.innerWidth;
      runtime.height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(runtime.width * dpr);
      canvas.height = Math.floor(runtime.height * dpr);
      canvas.style.width = `${runtime.width}px`;
      canvas.style.height = `${runtime.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const reseed = () => {
      runtime.ambient = [];
      runtime.particles = [];
      effectModule.seed(runtime);
    };

    const draw = () => {
      runtime.tick += 1;
      ctx.clearRect(0, 0, runtime.width, runtime.height);
      effectModule.draw(ctx, runtime);
      updateAndDrawParticles(ctx, runtime);
      rafId = window.requestAnimationFrame(draw);
    };

    resize();
    reseed();
    if (debugState.burstNonce > 0) {
      effectModule.burst(runtime, runtime.width * 0.5, runtime.height * 0.36);
    }

    const onResize = () => {
      resize();
      reseed();
    };
    window.addEventListener('resize', onResize);
    const cleanupListeners = effectModule.setupListeners?.(runtime);
    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.removeEventListener('resize', onResize);
      cleanupListeners?.();
      window.cancelAnimationFrame(rafId);
    };
  }, [activeEffectId, debugState.burstNonce, suppressed]);

  if (!activeEffectId || suppressed) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[15]"
    />
  );
};
