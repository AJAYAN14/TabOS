import React, { useEffect, useRef, useState } from 'react';
import type { StackChildWidgetData, WidgetStackData } from '../../types';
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

const STACK_TRANSITION_MS = 340;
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

  const [indicatorVisible, setIndicatorVisible] = useState(false);
  const [transition, setTransition] = useState<{
    direction: 1 | -1;
    seq: number;
    leaving: LeavingCardState | null;
  }>({ direction: 1, seq: 0, leaving: null });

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

      setTransition((t) => {
        const nextSeq = t.seq + 1;
        return {
          direction: inferredDir,
          seq: nextSeq,
          leaving: {
            index: prev.index,
            child: prev.child!,
            direction: inferredDir,
            seq: nextSeq,
          },
        };
      });

      exitTimerRef.current = setTimeout(() => {
        setTransition((t) => (t.leaving ? { ...t, leaving: null } : t));
        exitTimerRef.current = null;
      }, STACK_TRANSITION_MS);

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

  const enterClass =
    transition.seq > 0
      ? transition.direction === 1
        ? 'stack-card-enter-next'
        : 'stack-card-enter-prev'
      : '';

  const leaving = transition.leaving;
  const leaveClass = leaving
    ? leaving.direction === 1
      ? 'stack-card-leave-next'
      : 'stack-card-leave-prev'
    : '';

  return (
    <div
      data-widget-stack={items.length > 1 && !preview ? 'true' : undefined}
      onWheel={handleWheel}
      className={`group/stack relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS}`}
    >
      {leaving && (
        <div
          key={`leave-${leaving.seq}`}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-0 h-full w-full ${leaveClass}`}
        >
          {renderChild(leaving.child, leaving.index)}
        </div>
      )}

      <div
        key={`active-${transition.seq}`}
        className={`relative z-10 h-full w-full ${enterClass}`}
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
