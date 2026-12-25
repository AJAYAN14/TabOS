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

  const trackRef = useRef<HTMLButtonElement | null>(null);
  const pointerDownXRef = useRef(0);
  const movedRef = useRef(false);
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
        setRatio(Math.min(1, Math.max(0, nextVal)));

        if (Math.abs(solved.value) < 0.002 && Math.abs(solved.velocity) < 0.02) {
          stateRef.current = { value: target, velocity: 0, target };
          setRatio(target);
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
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || !trackRef.current) return;
    const dx = e.clientX - pointerDownXRef.current;
    if (Math.abs(dx) > 3) movedRef.current = true;
    const rect = trackRef.current.getBoundingClientRect();
    const travel = Math.max(1, rect.width - 18);
    const base = checked ? 1 : 0;
    const clamped = Math.min(1, Math.max(0, base + dx / travel));
    stateRef.current.value = clamped;
    setRatio(clamped);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture was already released
    }
    setDragging(false);

    const nextChecked = movedRef.current ? stateRef.current.value >= 0.5 : !checked;
    animateTo(nextChecked ? 1 : 0);
    if (nextChecked !== checked) {
      onChange(nextChecked);
    }
  };

  const isOn = ratio >= 0.5;
  const trackBg = isOn
    ? dark
      ? '#0a84ff'
      : '#007aff'
    : dark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(0, 0, 0, 0.12)';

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
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!disabled) onChange(!checked);
        }
      }}
      style={{
        width: 34,
        height: 20,
        backgroundColor: trackBg,
      }}
      className={`relative inline-flex shrink-0 items-center rounded-full p-[2px] transition-colors duration-150 select-none touch-none ${
        !isOn
          ? dark
            ? 'ring-1 ring-inset ring-white/[0.08]'
            : 'ring-1 ring-inset ring-black/[0.06]'
          : ''
      } ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
    >
      <span
        style={{
          width: 16,
          height: 16,
          transform: `translate3d(${(ratio * 14).toFixed(2)}px, 0, 0)`,
        }}
        className="pointer-events-none block rounded-full bg-white shadow-[0_1px_2.5px_rgba(0,0,0,0.24),0_0.5px_0.5px_rgba(0,0,0,0.12)]"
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
  className = 'w-36',
  dark = false,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const safeRange = Math.max(0.0001, max - min);
  const clampedValue = Math.min(max, Math.max(min, value));
  const percent = ((clampedValue - min) / safeRange) * 100;

  const commitClientX = useCallback(
    (clientX: number) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const rawRatio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
      const rawVal = min + rawRatio * (max - min);
      const stepped = Math.round((rawVal - min) / step) * step + min;
      const precision = step < 1 ? Math.max(2, String(step).split('.')[1]?.length ?? 2) : 0;
      const normalized = Number(Math.min(max, Math.max(min, stepped)).toFixed(precision));
      if (normalized !== clampedValue) {
        onChange(normalized);
      }
    },
    [min, max, step, clampedValue, onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    commitClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    commitClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture was already released
    }
    setDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const precision = step < 1 ? Math.max(2, String(step).split('.')[1]?.length ?? 2) : 0;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = Math.min(max, clampedValue + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = Math.max(min, clampedValue - step);
    } else if (e.key === 'Home') {
      next = min;
    } else if (e.key === 'End') {
      next = max;
    }
    if (next !== null) {
      e.preventDefault();
      onChange(Number(next.toFixed(precision)));
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampedValue}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className={`relative flex h-6 cursor-pointer items-center select-none touch-none ${className}`}
    >
      <div
        className={`relative h-[4px] w-full rounded-full ${
          dark ? 'bg-white/20' : 'bg-black/14'
        }`}
      >
        <div
          className={`absolute left-0 top-0 h-full rounded-full ${
            dark ? 'bg-[#0a84ff]' : 'bg-[#007aff]'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div
        className={`pointer-events-none absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.28)] ring-1 ring-black/8 transition-transform duration-120 ${
          dragging ? 'scale-110' : 'scale-100'
        }`}
        style={{ left: `${percent}%` }}
      />
    </div>
  );
};
