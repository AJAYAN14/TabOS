import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StackChildWidgetData, WidgetStackData } from '../../types';
import { prefersReducedMotion, sampleSpringProgress } from '../../utils/spring';
import { getMacWidgetRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_WIDGET_RADIUS_CLASS } from './widgetTheme';

interface WidgetStackProps {
  data: WidgetStackData;
  widthCells: number;
  heightCells: number;
  preview?: boolean;
  onChangeIndex: (nextIndex: number) => void;
  renderChild: (childData: StackChildWidgetData, childIndex: number) => React.ReactNode;
}

interface LeavingCardState {
  index: number;
  child: StackChildWidgetData;
  direction: 1 | -1;
  seq: number;
}

const STACK_FALLBACK_CLEANUP_MS = 560;
const INDICATOR_HIDE_DELAY_MS = 1600;

export const WidgetStack: React.FC<WidgetStackProps> = ({
  data,
  preview = false,
  onChangeIndex,
  renderChild,
}) => {
  const wheelLockRef = useRef(0);
  const items = Array.isArray(data.items) ? data.items : [];
  const activeIdx = items.length > 0 ? Math.max(0, Math.min(data.activeIndex ?? 0, items.length - 1)) : 0;

  const prevRef = useRef<{ index: number; child: StackChildWidgetData | undefined }>({
    index: activeIdx,
    child: items[activeIdx],
  });
  const pendingDirRef = useRef<1 | -1 | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indicatorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeCardRef = useRef<HTMLDivElement>(null);
  const leavingCardRef = useRef<HTMLDivElement>(null);
  const lastAnimatedSeqRef = useRef(0);

  const [indicatorVisible, setIndicatorVisible] = useState(false);
  const [transition, setTransition] = useState<{
    direction: 1 | -1;
    seq: number;
    leaving: LeavingCardState | null;
    animating: boolean;
  }>({ direction: 1, seq: 0, leaving: null, animating: false });

  useSquircle(activeCardRef, {
    radius: getMacWidgetRadiusPx,
    enabled: items.length > 0,
    target: 'first-child',
    syncKey: `${transition.seq}-${activeIdx}`,
  });

  useSquircle(leavingCardRef, {
    radius: getMacWidgetRadiusPx,
    enabled: Boolean(transition.leaving),
    target: 'first-child',
    syncKey: transition.leaving
      ? `leave-${transition.leaving.seq}-${transition.leaving.index}`
      : 'none',
  });

  useEffect(() => {
    const prev = prevRef.current;
    const currentChild = items[activeIdx];
    if (
      prev.index !== activeIdx &&
      items.length > 1 &&
      prev.child &&
      currentChild &&
      prev.child !== currentChild
    ) {
      const inferredDir: 1 | -1 =
        pendingDirRef.current ?? (activeIdx > prev.index ? 1 : -1);
      pendingDirRef.current = null;

      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
      }

      let scheduledSeq = 0;
      setTransition((t) => {
        const nextSeq = t.seq + 1;
        scheduledSeq = nextSeq;
        return {
          direction: inferredDir,
          seq: nextSeq,
          leaving: {
            index: prev.index,
            child: prev.child!,
            direction: inferredDir,
            seq: nextSeq,
          },
          animating: true,
        };
      });

      exitTimerRef.current = setTimeout(() => {
        setTransition((t) =>
          t.seq === scheduledSeq && (t.leaving || t.animating)
            ? { ...t, leaving: null, animating: false }
            : t
        );
        exitTimerRef.current = null;
      }, STACK_FALLBACK_CLEANUP_MS);

      if (indicatorTimerRef.current) {
        clearTimeout(indicatorTimerRef.current);
      }
      setIndicatorVisible(true);
      indicatorTimerRef.current = setTimeout(() => {
        setIndicatorVisible(false);
        indicatorTimerRef.current = null;
      }, INDICATOR_HIDE_DELAY_MS);
    } else if (prev.index !== activeIdx) {
      pendingDirRef.current = null;
    }

    prevRef.current = { index: activeIdx, child: currentChild };
  }, [activeIdx, items]);

  useLayoutEffect(() => {
    if (transition.seq === 0 || lastAnimatedSeqRef.current === transition.seq) return;
    lastAnimatedSeqRef.current = transition.seq;
    const activeEl = activeCardRef.current;
    const leavingEl = leavingCardRef.current;
    const activeTarget =
      activeEl?.firstElementChild instanceof HTMLElement ? activeEl.firstElementChild : activeEl;
    const leavingTarget =
      leavingEl?.firstElementChild instanceof HTMLElement ? leavingEl.firstElementChild : leavingEl;
    if (!activeTarget || typeof activeTarget.animate !== 'function') {
      setTransition((t) =>
        t.seq === transition.seq ? { ...t, leaving: null, animating: false } : t
      );
      return;
    }

    if (prefersReducedMotion()) {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setTransition((t) =>
        t.seq === transition.seq ? { ...t, leaving: null, animating: false } : t
      );
      return;
    }

    const currentSeq = transition.seq;
    const dir = transition.direction;
    const anims: Animation[] = [];

    const enterSpring = sampleSpringProgress({
      dampingRatio: 0.86,
      response: 0.3,
      maxDurationMs: 520,
    });
    const enterKeyframes: Keyframe[] = enterSpring.values.map((p) => ({
      transform: `translate3d(0, ${(dir * 72 * (1 - p)).toFixed(2)}%, 0) scale(${(0.92 + 0.08 * p).toFixed(4)})`,
      opacity: Math.max(0, Math.min(1, p * 1.45)),
    }));
    enterKeyframes[enterKeyframes.length - 1] = {
      transform: 'translate3d(0, 0, 0) scale(1)',
      opacity: 1,
    };
    const enterAnim = activeTarget.animate(enterKeyframes, {
      duration: enterSpring.durationMs,
      easing: 'linear',
      fill: 'none',
    });
    enterAnim.onfinish = () => {
      setTransition((t) =>
        t.seq === currentSeq && t.animating ? { ...t, animating: false } : t
      );
    };
    anims.push(enterAnim);

    if (leavingTarget && typeof leavingTarget.animate === 'function') {
      const leavingSeq = transition.leaving?.seq;
      const leaveSpring = sampleSpringProgress({
        dampingRatio: 1.0,
        response: 0.24,
        maxDurationMs: 420,
      });
      const leaveKeyframes: Keyframe[] = leaveSpring.values.map((p) => ({
        transform: `translate3d(0, ${(-dir * 34 * p).toFixed(2)}%, 0) scale(${(1 - 0.12 * p).toFixed(4)})`,
        opacity: Math.max(0, 1 - p),
      }));
      leaveKeyframes[leaveKeyframes.length - 1] = {
        transform: `translate3d(0, ${-dir * 34}%, 0) scale(0.88)`,
        opacity: 0,
      };
      const leaveAnim = leavingTarget.animate(leaveKeyframes, {
        duration: leaveSpring.durationMs,
        easing: 'linear',
        fill: 'both',
      });
      leaveAnim.onfinish = () => {
        if (exitTimerRef.current) {
          clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }
        setTransition((t) =>
          t.leaving && t.leaving.seq === leavingSeq ? { ...t, leaving: null } : t
        );
      };
      anims.push(leaveAnim);
    }

    return () => {
      anims.forEach((a) => a.cancel());
    };
    // 仅在新的翻页序号到来时播放，避免清理 leaving 时重播进场动画
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transition.seq, transition.direction]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
      }
      if (indicatorTimerRef.current) {
        clearTimeout(indicatorTimerRef.current);
      }
    };
  }, []);

  if (items.length === 0) return null;

  const currentChild = items[activeIdx];

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (items.length <= 1 || preview) return;
    e.stopPropagation();
    if (Math.abs(e.deltaY) < 12) return;
    const now = Date.now();
    if (now - wheelLockRef.current < 240) return;
    wheelLockRef.current = now;
    const delta: 1 | -1 = e.deltaY > 0 ? 1 : -1;
    pendingDirRef.current = delta;
    onChangeIndex((activeIdx + delta + items.length) % items.length);
  };

  const handleDotClick = (targetIdx: number) => {
    if (targetIdx === activeIdx) return;
    pendingDirRef.current = targetIdx > activeIdx ? 1 : -1;
    onChangeIndex(targetIdx);
  };

  const leaving = transition.leaving;
  const isTransitioning = transition.animating || Boolean(leaving);

  return (
    <div
      data-widget-stack={items.length > 1 && !preview ? 'true' : undefined}
      onWheel={handleWheel}
      className={`group/stack relative h-full w-full ${isTransitioning ? 'overflow-clip' : ''} ${MAC_WIDGET_RADIUS_CLASS}`}
    >
      {leaving && (
        <div
          ref={leavingCardRef}
          key={`leave-${leaving.seq}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        >
          {renderChild(leaving.child, leaving.index)}
        </div>
      )}

      <div
        ref={activeCardRef}
        key={`active-${transition.seq}`}
        className="relative z-10 h-full w-full"
      >
        {renderChild(currentChild, activeIdx)}
      </div>

      {items.length > 1 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`absolute right-[0.75vmin] top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-[0.45vmin] rounded-full bg-black/22 px-[0.35vmin] py-[0.55vmin] backdrop-blur-md transition-opacity duration-300 ${
            indicatorVisible
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none group-hover/stack:opacity-100 group-hover/stack:pointer-events-auto'
          }`}
        >
          {items.map((child, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={`${child.type}-${idx}`}
                type="button"
                onClick={() => handleDotClick(idx)}
                aria-label={`${idx + 1}/${items.length}`}
                className={`rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                  active
                    ? 'h-[1.35vmin] w-[0.56vmin] min-h-[10px] min-w-[5px] bg-white shadow-xs'
                    : 'h-[0.52vmin] w-[0.52vmin] min-h-[5px] min-w-[5px] bg-white/48 hover:bg-white/80'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
