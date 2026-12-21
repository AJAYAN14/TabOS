import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SPRING_PRESETS, prefersReducedMotion, solveAnalyticSpring } from '../../utils/spring';

interface LiquidSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  dark?: boolean;
}

export const LiquidSwitch: React.FC<LiquidSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  dark = false,
}) => {
  const [dragging, setDragging] = useState(false);
  const [ratio, setRatio] = useState(checked ? 1 : 0);
  const [stretch, setStretch] = useState(0);

  const trackRef = useRef<HTMLButtonElement | null>(null);
  const pointerDownXRef = useRef(0);
  const movedRef = useRef(false);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const stateRef = useRef({ value: checked ? 1 : 0, velocity: 0, target: checked ? 1 : 0 });

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const animateTo = useCallback(
    (target: number) => {
      stopAnim();
      stateRef.current.target = target;
      if (prefersReducedMotion()) {
        stateRef.current = { value: target, velocity: 0, target };
        setRatio(target);
        setStretch(0);
        return;
      }

      const startValue = stateRef.current.value;
      const startVelocity = stateRef.current.velocity;
      const startTime = performance.now();
      const { response, dampingRatio } = SPRING_PRESETS.KNOB_SETTLE;

      const tick = (now: number) => {
        const tSec = Math.max(0, (now - startTime) / 1000);
        const solved = solveAnalyticSpring(
          startValue - target,
          startVelocity,
          tSec,
          response,
          dampingRatio
        );
        const nextVal = target + solved.value;
        stateRef.current.value = nextVal;
        stateRef.current.velocity = solved.velocity;
        setRatio(Math.min(1.06, Math.max(-0.06, nextVal)));
        setStretch(Math.min(1, Math.abs(solved.velocity) * 0.08));

        if (Math.abs(solved.value) < 0.002 && Math.abs(solved.velocity) < 0.02) {
          stateRef.current = { value: target, velocity: 0, target };
          setRatio(target);
          setStretch(0);
          rafRef.current = null;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [stopAnim]
  );

  useEffect(() => {
    if (!dragging) {
      animateTo(checked ? 1 : 0);
    }
  }, [checked, dragging, animateTo]);

  useEffect(() => () => stopAnim(), [stopAnim]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stopAnim();
    setDragging(true);
    movedRef.current = false;
    pointerDownXRef.current = e.clientX;
    lastXRef.current = e.clientX;
    lastTimeRef.current = performance.now();
    setStretch(0.35);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const travel = Math.max(1, rect.width - 24);
    const delta = e.clientX - pointerDownXRef.current;
    if (Math.abs(delta) > 3) movedRef.current = true;

    const now = performance.now();
    const dt = Math.max(4, now - lastTimeRef.current);
    const speed = Math.abs(e.clientX - lastXRef.current) / dt;
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;

    const base = checked ? 1 : 0;
    const next = Math.min(1, Math.max(0, base + delta / travel));
    stateRef.current.value = next;
    stateRef.current.velocity = ((e.clientX - pointerDownXRef.current) / travel) * 2.4;
    setRatio(next);
    setStretch(Math.min(1, 0.35 + speed * 0.55));
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    const nextChecked = movedRef.current ? stateRef.current.value >= 0.5 : !checked;
    if (nextChecked !== checked) {
      onChange(nextChecked);
    } else {
      animateTo(checked ? 1 : 0);
    }
  };

  const knobOffsetX = Math.min(1, Math.max(0, ratio)) * 18;
  const scaleX = 1 + stretch * 0.24;
  const scaleY = 1 - stretch * 0.08;
  const activeGlass = dragging || stretch > 0.25;

  return (
    <button
      ref={trackRef}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (!disabled) onChange(!checked);
        }
      }}
      className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 cursor-pointer select-none focus:outline-none focus-visible:ring-2 ${
        dark ? 'focus-visible:ring-[#0a84ff]/50' : 'focus-visible:ring-[#007aff]/50'
      } ${
        checked ? 'bg-[#34c759]' : dark ? 'bg-white/[0.18]' : 'bg-black/[0.14]'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        style={{
          transform: `translate3d(${knobOffsetX.toFixed(2)}px, 0, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
          background: activeGlass
            ? 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.96), rgba(242,248,255,0.72) 65%, rgba(255,255,255,0.88))'
            : '#ffffff',
          boxShadow: activeGlass
            ? '0 3px 10px rgba(0,0,0,0.22), inset 0 1px 2px rgba(255,255,255,0.95), 0 0 0 0.75px rgba(255,255,255,0.65)'
            : '0 2px 5px rgba(0,0,0,0.18), inset 0 0.5px 0 rgba(255,255,255,0.85)',
        }}
        className="pointer-events-none block h-[20px] w-[20px] rounded-full will-change-transform"
      />
    </button>
  );
};

interface LiquidSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
  className?: string;
  dark?: boolean;
}

export const LiquidSlider: React.FC<LiquidSliderProps> = ({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  className = 'w-32',
  dark = false,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [flex, setFlex] = useState(0);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);

  const clamped = Math.min(max, Math.max(min, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
      const raw = min + ratio * (max - min);
      const stepped = Math.round((raw - min) / step) * step + min;
      const decimals = step.toString().includes('.') ? step.toString().split('.')[1].length : 0;
      const next = Number(Math.min(max, Math.max(min, stepped)).toFixed(decimals));
      onChange(next);
    },
    [min, max, step, onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    lastXRef.current = e.clientX;
    lastTimeRef.current = performance.now();
    setFlex(0.4);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const now = performance.now();
    const dt = Math.max(4, now - lastTimeRef.current);
    const speed = Math.abs(e.clientX - lastXRef.current) / dt;
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;
    setFlex(Math.min(1, 0.35 + speed * 0.6));
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    setFlex(0);
  };

  const scaleX = dragging ? 1.18 + flex * 0.22 : 1;
  const scaleY = dragging ? 1.12 - flex * 0.08 : 1;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(max, Number((clamped + step).toFixed(4))));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(min, Number((clamped - step).toFixed(4))));
        }
      }}
      className={`relative flex h-6 items-center cursor-pointer select-none touch-none focus:outline-none group ${className}`}
    >
      <div
        className={`relative h-[4px] w-full overflow-hidden rounded-full ${
          dark ? 'bg-white/[0.16]' : 'bg-black/[0.12]'
        }`}
      >
        <div
          className={`h-full rounded-full ${dark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        style={{
          left: `${pct}%`,
          transform: `translate3d(-50%, 0, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
          transition: dragging
            ? 'transform 90ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 120ms ease'
            : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease',
          background: dragging
            ? 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.92), rgba(235,244,255,0.62) 65%, rgba(255,255,255,0.85))'
            : '#ffffff',
          backdropFilter: dragging ? 'blur(8px) saturate(180%)' : undefined,
          WebkitBackdropFilter: dragging ? 'blur(8px) saturate(180%)' : undefined,
          boxShadow: dragging
            ? '0 4px 14px rgba(0,122,255,0.28), inset 0 1px 2px rgba(255,255,255,0.95), 0 0 0 1px rgba(255,255,255,0.75)'
            : '0 1.5px 5px rgba(0,0,0,0.22), 0 0 0 0.5px rgba(0,0,0,0.08)',
        }}
        className="pointer-events-none absolute top-1/2 -mt-[9px] h-[18px] w-[18px] rounded-full will-change-transform"
      />
    </div>
  );
};
