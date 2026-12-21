import React from 'react';
import type { Modifier } from '@dnd-kit/core';
import type { LocaleMessages } from '../../i18n';
import { getMacWidgetRadiusPx, useSquircle } from '../../hooks/useSquircle';
import { alignSeriesLength, sampleSpring } from '../../utils/spring';
import type { ScreenItem, WidgetData } from '../../types';

export interface WidgetTargetRef {
  screenId: string;
  itemId: string;
  stackChildIndex?: number;
}

export interface DropMeta {
  kind: 'grid-settle';
  screenId: string;
  itemId: string;
  targetPos: { x: number; y: number; w: number; h: number };
  isSmallIcon: boolean;
  initialScale: number;
  velocityX: number;
  velocityY: number;
}

export interface PointerSample {
  x: number;
  y: number;
  t: number;
}

export const MAX_RELEASE_VELOCITY = 2400;

export function buildSearchOriginKey(
  screenId: string,
  itemId: string,
  stackChildIndex?: number
): string {
  return stackChildIndex !== undefined
    ? `search:${screenId}:${itemId}:${stackChildIndex}`
    : `search:${screenId}:${itemId}`;
}

export function clampVelocity(v: number): number {
  return Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, v));
}

export const snapDockCenterToCursor: Modifier = ({
  active,
  activatorEvent,
  draggingNodeRect,
  overlayNodeRect,
  transform,
}) => {
  const activeKind = (active?.data.current as { kind?: string } | undefined)?.kind;
  if (activeKind !== 'dock-item' || !activatorEvent || !draggingNodeRect) {
    return transform;
  }
  let clientX: number | null = null;
  let clientY: number | null = null;
  if ('clientX' in activatorEvent && 'clientY' in activatorEvent) {
    const pointerEvent = activatorEvent as MouseEvent | PointerEvent;
    clientX = pointerEvent.clientX;
    clientY = pointerEvent.clientY;
  } else if ('touches' in activatorEvent) {
    const touch = (activatorEvent as TouchEvent).touches[0];
    if (touch) {
      clientX = touch.clientX;
      clientY = touch.clientY;
    }
  }
  if (clientX === null || clientY === null) return transform;
  const rect = overlayNodeRect ?? draggingNodeRect;
  const offsetX = clientX - draggingNodeRect.left - rect.width / 2;
  const offsetY = clientY - draggingNodeRect.top - rect.height / 2;
  return {
    ...transform,
    x: transform.x + offsetX,
    y: transform.y + offsetY,
  };
};

export const DND_MODIFIERS: Modifier[] = [snapDockCenterToCursor];

export function buildSpringDropKeyframes(
  initialOffsetX: number,
  initialOffsetY: number,
  finalTranslateX: number,
  finalTranslateY: number,
  velocityX: number,
  velocityY: number,
  initialScale: number
): { overlayKeyframes: Keyframe[]; cardKeyframes: Keyframe[]; durationMs: number } {
  const speed = Math.hypot(velocityX, velocityY);
  const dampingRatio = speed > 220 ? 0.86 : 1.0;

  const xSample = sampleSpring(initialOffsetX, 0, velocityX, {
    dampingRatio,
    response: 0.28,
    precision: 0.25,
    velocityThreshold: 8,
  });
  const ySample = sampleSpring(initialOffsetY, 0, velocityY, {
    dampingRatio,
    response: 0.28,
    precision: 0.25,
    velocityThreshold: 8,
  });
  const scaleSample = sampleSpring(initialScale, 1, 0, {
    dampingRatio: 1.0,
    response: 0.24,
    precision: 0.002,
    velocityThreshold: 0.05,
  });

  const maxLen = Math.max(
    xSample.values.length,
    ySample.values.length,
    scaleSample.values.length
  );
  const xs = alignSeriesLength(xSample.values, maxLen, 0);
  const ys = alignSeriesLength(ySample.values, maxLen, 0);
  const ss = alignSeriesLength(scaleSample.values, maxLen, 1);

  const overlayKeyframes: Keyframe[] = xs.map((ox, i) => ({
    transform: `translate3d(${(finalTranslateX + ox).toFixed(2)}px, ${(finalTranslateY + ys[i]).toFixed(2)}px, 0)`,
  }));
  overlayKeyframes[overlayKeyframes.length - 1] = {
    transform: `translate3d(${finalTranslateX.toFixed(2)}px, ${finalTranslateY.toFixed(2)}px, 0)`,
  };

  const cardKeyframes: Keyframe[] = ss.map((sc) => ({
    transform: `scale(${sc.toFixed(4)})`,
  }));
  cardKeyframes[cardKeyframes.length - 1] = { transform: 'scale(1)' };

  const durationMs = Math.max(
    180,
    xSample.durationMs,
    ySample.durationMs,
    scaleSample.durationMs
  );
  return { overlayKeyframes, cardKeyframes, durationMs };
}

export const SquircleClipBox: React.FC<{
  enabled: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ enabled, className = 'h-full w-full', children }) => {
  const clipRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    enabled,
    target: 'first-child',
  });
  return (
    <div ref={clipRef} className={className}>
      {children}
    </div>
  );
};

const OVERLAY_WIDGET_BORDER = { width: 1, color: 'rgba(255, 255, 255, 0.24)' } as const;

export const SquircleBorderOverlay: React.FC = () => {
  const borderRef = useSquircle<HTMLDivElement>(null, {
    radius: getMacWidgetRadiusPx,
    border: OVERLAY_WIDGET_BORDER,
  });
  return (
    <div
      ref={borderRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20"
    />
  );
};

export function resolveWidgetDisplayLabel(target: ScreenItem, t: LocaleMessages): string {
  if (target.data.type === 'stack') {
    const count = target.data.items.length;
    return `${t.stackWidget}（${count}${t.stackCardCountSuffix}）`;
  }
  const map: Partial<Record<WidgetData['type'], string>> = {
    calendar: t.calendarWidget,
    clock: t.clockWidget,
    search: t.searchWidget,
    notepad: t.notepadWidget,
    image: t.imageWidget,
    todo: t.todoWidget,
    habits: t.habitsWidget,
    countdown: t.countdownWidget,
    weather: t.weatherWidget,
    shortcuts: t.shortcutsWidget,
    audio: t.audioWidget,
    calculator: t.calculatorWidget,
    rss: t.rssWidget,
    tabs: t.tabsWidget,
    history: t.historyWidget,
    'bookmarks-folder': t.bookmarksFolderWidget,
    'screen-time': t.screenTimeWidget,
    downloads: t.downloadsWidget,
    translate: t.translateWidget,
    ai: t.aiWidget,
  };
  return map[target.data.type] ?? target.data.type;
}
