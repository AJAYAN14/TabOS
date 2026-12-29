import React, { useEffect, useId, useRef } from 'react';
import { createGrokBot, type GrokBotInstance, type GrokBotState } from '../../../engine/grokBotEngine';
import { normalizeAiPetColor } from '../../../store/slices/persistence';
import { prefersReducedMotion } from '../../../utils/spring';
import {
  BOT_VIEWBOX_SIZE,
  buildBotTheme,
} from '../../desktop/aiPet/petTypesAndUtils';

interface GrokBotDockIconProps {
  color: string;
  className?: string;
}

export const GrokBotDockIcon: React.FC<GrokBotDockIconProps> = React.memo(
  ({ color, className = 'h-full w-full block' }) => {
    const uid = useId().replace(/:/g, '');
    const bgId = `grok-dock-bg-${uid}`;
    const bodyColor = normalizeAiPetColor(color);

    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f2f4f8" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill={`url(#${bgId})`} />
        <circle cx="32" cy="32" r="22" fill={bodyColor} />
        <path
          d="M20.5 32 Q25 25 29.5 32"
          fill="none"
          stroke="#000000"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <path
          d="M35.5 32 Q40 25 44.5 32"
          fill="none"
          stroke="#000000"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
);
GrokBotDockIcon.displayName = 'GrokBotDockIcon';

interface GrokBotAvatarProps {
  color: string;
  scribbling: boolean;
  fastWriting: boolean;
  hasError: boolean;
  isDark: boolean;
  animated: boolean;
}

export const GrokBotAvatar: React.FC<GrokBotAvatarProps> = React.memo(
  ({ color, scribbling, fastWriting, hasError, isDark, animated }) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const botRef = useRef<GrokBotInstance | null>(null);
    const penGroupRef = useRef<SVGGElement | null>(null);
    const inkUnderlayRef = useRef<SVGPathElement | null>(null);
    const inkStrokeRef = useRef<SVGPathElement | null>(null);
    const sweatGroupRef = useRef<SVGGElement | null>(null);
    const fastWritingRef = useRef(fastWriting);
    const wasScribblingRef = useRef(false);
    fastWritingRef.current = fastWriting;

    const reducedMotion = prefersReducedMotion() || !animated;
    const useSync = !scribbling && !hasError;

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const initialState: GrokBotState = hasError ? 'sad' : 'idle';
      const bot = createGrokBot(host, {
        size: BOT_VIEWBOX_SIZE,
        zoomMul: 1.15,
        state: initialState,
        seed: 42,
        follow: false,
        gazeAlways: true,
        compact: true,
        staticMode: !animated,
        reducedMotion,
        theme: buildBotTheme(color),
        glow: null,
        recipesUrl: './static/grok-recipes.json',
        syncKey: useSync ? 'ai-assistant-idle' : undefined,
      });

      botRef.current = bot;
      void bot.ready.then(() => {
        const svg = bot.el;
        if (svg) {
          svg.style.width = '100%';
          svg.style.height = '100%';
        }
      });

      return () => {
        bot.destroy();
        if (botRef.current === bot) {
          botRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [animated, reducedMotion, useSync]);

    useEffect(() => {
      const bot = botRef.current;
      if (!bot) return;

      if (scribbling) {
        wasScribblingRef.current = true;
        bot.setState('idle');
        bot.setExpression('squinted', { throughBlink: true });
        if (reducedMotion) {
          bot.setGaze([0.45, -0.42]);
        }
        return;
      }

      bot.setGaze(null);
      if (hasError) {
        wasScribblingRef.current = false;
        bot.setState('sad');
        return;
      }

      if (wasScribblingRef.current) {
        wasScribblingRef.current = false;
        bot.setState('finished');
      } else {
        bot.setState('idle');
      }
    }, [hasError, reducedMotion, scribbling]);

    useEffect(() => {
      botRef.current?.setTheme(buildBotTheme(color));
    }, [color]);

    useEffect(() => {
      if (!scribbling || reducedMotion) return;

      let rafId = 0;
      let lastTs = performance.now();
      let linePhase = 0;
      let strokeOsc = 0;
      let sweatPhase = 0;

      const step = (now: number) => {
        const dt = Math.min(0.08, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;

        if (!document.hidden) {
          const fast = fastWritingRef.current;
          linePhase = (linePhase + dt * (fast ? 1.04 : 0.72)) % 1;
          strokeOsc += dt * (fast ? 16.5 : 11.2);
          sweatPhase = (sweatPhase + dt * (fast ? 1.25 : 0.92)) % 1;

          const isWritingStroke = linePhase < 0.78;
          const returnFrac = isWritingStroke ? 0 : (linePhase - 0.78) / 0.22;
          const u = isWritingStroke ? linePhase / 0.78 : 1 - returnFrac;
          const penWave = Math.sin(strokeOsc);

          const tipX = 28.5 + u * 19.5;
          const tipY =
            50.5 +
            (isWritingStroke
              ? penWave * 1.65
              : -3.4 * Math.sin(returnFrac * Math.PI));
          const penRot = 25 + (isWritingStroke ? penWave * 6.8 : -9);

          if (penGroupRef.current) {
            penGroupRef.current.setAttribute(
              'transform',
              `translate(${tipX.toFixed(2)} ${tipY.toFixed(2)}) rotate(${penRot.toFixed(2)})`
            );
          }

          const inkEnd = isWritingStroke ? tipX : 28.5 + 19.5;
          const inkOpacity = isWritingStroke ? 0.92 : Math.max(0, 1 - returnFrac * 1.25) * 0.92;
          let inkD = 'M 28.0 51.4';
          for (let x = 29.5; x <= inkEnd; x += 2.1) {
            const wy = 51.4 + Math.sin(x * 1.35 + strokeOsc * 0.55) * 1.1;
            inkD += ` L ${x.toFixed(1)} ${wy.toFixed(1)}`;
          }
          if (inkEnd > 28.3) {
            const endY = 51.4 + Math.sin(inkEnd * 1.35 + strokeOsc * 0.55) * 1.1;
            inkD += ` L ${inkEnd.toFixed(1)} ${endY.toFixed(1)}`;
          }

          const opacityStr = inkOpacity.toFixed(2);
          if (inkUnderlayRef.current) {
            inkUnderlayRef.current.setAttribute('d', inkD);
            inkUnderlayRef.current.setAttribute('opacity', opacityStr);
          }
          if (inkStrokeRef.current) {
            inkStrokeRef.current.setAttribute('d', inkD);
            inkStrokeRef.current.setAttribute('opacity', opacityStr);
          }

          if (sweatGroupRef.current) {
            const activeSweat = sweatPhase < 0.68 ? sweatPhase / 0.68 : -1;
            if (activeSweat >= 0) {
              const sx = 13.2 - activeSweat * 4.6;
              const sy = 17.5 - Math.sin(activeSweat * Math.PI) * 2.2 + activeSweat * 4.2;
              const sop = Math.sin(activeSweat * Math.PI) * 0.88;
              sweatGroupRef.current.setAttribute(
                'transform',
                `translate(${sx.toFixed(2)} ${sy.toFixed(2)}) rotate(-18)`
              );
              sweatGroupRef.current.setAttribute('opacity', sop.toFixed(2));
            } else {
              sweatGroupRef.current.setAttribute('opacity', '0');
            }
          }

          const gazeX = 0.24 + u * 0.56;
          const gazeY = -0.44 + (isWritingStroke ? penWave * 0.06 : 0.1);
          botRef.current?.setGaze([gazeX, gazeY]);
        }

        rafId = window.requestAnimationFrame(step);
      };

      rafId = window.requestAnimationFrame(step);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [reducedMotion, scribbling]);

    const penOutline = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.9)';
    const inkUnderlayColor = isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.88)';

    return (
      <div className="relative -mt-[10px] -ml-[10px] h-[64px] w-[64px] shrink-0" aria-hidden="true">
        <div ref={hostRef} className="h-full w-full" />
        {scribbling && (
          <svg
            viewBox="0 0 64 64"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            {!reducedMotion && (
              <g ref={sweatGroupRef} transform="translate(13.2 17.5) rotate(-18)" opacity="0">
                <path
                  d="M 0 -2.6 C 1.4 -0.9 1.95 0.35 1.95 1.25 A 1.95 1.95 0 1 1 -1.95 1.25 C -1.95 0.35 -1.4 -0.9 0 -2.6 Z"
                  fill="#38bdf8"
                  stroke={penOutline}
                  strokeWidth="0.6"
                />
              </g>
            )}
            <path
              ref={inkUnderlayRef}
              d={reducedMotion ? 'M 28 51.4 Q 33 49.9 38 51.4 T 47 51.4' : 'M 28.0 51.4'}
              fill="none"
              stroke={inkUnderlayColor}
              strokeWidth="3.1"
              strokeLinecap="round"
            />
            <path
              ref={inkStrokeRef}
              d={reducedMotion ? 'M 28 51.4 Q 33 49.9 38 51.4 T 47 51.4' : 'M 28.0 51.4'}
              fill="none"
              stroke={color}
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <g
              ref={penGroupRef}
              transform={reducedMotion ? 'translate(45 50.5) rotate(25)' : 'translate(28.5 50.5) rotate(25)'}
            >
              <g stroke={penOutline} strokeWidth="0.7" strokeLinejoin="round">
                <polygon points="0,0 -2.2,-5.0 2.2,-5.0" fill="#fde68a" />
                <polygon points="0,0 -1.0,-2.3 1.0,-2.3" fill="#1f2937" stroke="none" />
                <rect x="-2.2" y="-15.6" width="4.4" height="10.6" rx="0.6" fill="#fbbf24" />
                <rect x="-2.2" y="-17.1" width="4.4" height="1.7" fill="#e2e8f0" />
                <rect x="-2.2" y="-19.8" width="4.4" height="2.9" rx="1.1" fill="#fb7185" />
              </g>
            </g>
          </svg>
        )}
      </div>
    );
  }
);
GrokBotAvatar.displayName = 'GrokBotAvatar';
