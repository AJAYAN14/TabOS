import { useSyncExternalStore } from 'react';
import { GRID_COLS, GRID_ROWS } from '../engine/grid';

export interface GridMetrics {
  cellSize: number;
  gap: number;
  iconSize: number;
  iconLabelSize: number;
  iconLabelGap: number;
  dockItemSize: number;
  dockBottomOffset: number;
  dockPad: number;
  dockGap: number;
  dockSysGap: number;
  dockSectionGap: number;
  widgetRadius: number;
  topInset: number;
  bottomInset: number;
  gridBottomOffset: number;
  switcherBottomOffset: number;
}

const BASE_CELL = 92;
const BASE_GAP = 20;
const MIN_CELL = 52;
const MAX_CELL = 94;
const MIN_GAP = 10;
const MAX_GAP = 20;
const MIN_ICON = 38;
const MAX_ICON = 60;
const ICON_CELL_RATIO = 0.64;
const MIN_DOCK_ITEM = 38;
const MAX_DOCK_ITEM = 56;
const DOCK_BOTTOM_OFFSET = 12;
const SWITCHER_ESTIMATED_HEIGHT = 28;
const GRID_SWITCHER_GAP = 26;
const DOCK_SWITCHER_GAP = 14;
const MAX_GRID_BOTTOM_EXTRA = 44;

const BASE_GRID_H = GRID_ROWS * BASE_CELL + (GRID_ROWS - 1) * BASE_GAP;
const BASE_GRID_W = GRID_COLS * BASE_CELL + (GRID_COLS - 1) * BASE_GAP;

export interface DockSpacingTokens {
  pad: number;
  gap: number;
  sysGap: number;
  sectionGap: number;
}

export function getDockSpacingTokens(dockItemSize: number): DockSpacingTokens {
  return {
    pad: Math.max(7, Math.min(11, Math.round(dockItemSize * 0.19))),
    gap: Math.max(8, Math.min(14, Math.round(dockItemSize * 0.23))),
    sysGap: Math.max(7, Math.min(11, Math.round(dockItemSize * 0.18))),
    sectionGap: Math.max(16, Math.min(26, Math.round(dockItemSize * 0.44))),
  };
}

export function computeDockItemSize(
  vw: number,
  vh: number,
  maxDockItemByWidth: number
): number {
  const ideal = Math.round(Math.min(vw * 0.038, vh * 0.062));
  return Math.max(32, Math.min(Math.max(MIN_DOCK_ITEM, Math.min(ideal, MAX_DOCK_ITEM)), maxDockItemByWidth));
}

export function computeWidgetRadiusPx(width: number, height: number): number {
  const minEdge = Math.min(width, height);
  if (!Number.isFinite(minEdge) || minEdge <= 0) return 22;
  return Math.max(18, Math.min(26, Math.round(minEdge * 0.125)));
}

export function computeGridMetrics(vw: number, vh: number): GridMetrics {
  const safeVw = Math.max(320, vw);
  const safeVh = Math.max(320, vh);
  const availW = Math.max(460, safeVw - 64);
  const topInset = Math.max(20, Math.min(32, Math.round(safeVh * 0.028)));
  const maxDockItemByWidth = Math.floor((safeVw * 0.92 - 220) / 16);

  const dockItemSize = computeDockItemSize(safeVw, safeVh, maxDockItemByWidth);
  const {
    pad: dockPad,
    gap: dockGap,
    sysGap: dockSysGap,
    sectionGap: dockSectionGap,
  } = getDockSpacingTokens(dockItemSize);
  const dockTotalHeight = dockItemSize + dockPad * 2;
  const switcherBottomOffset = DOCK_BOTTOM_OFFSET + dockTotalHeight + DOCK_SWITCHER_GAP;
  const bottomInset = switcherBottomOffset + SWITCHER_ESTIMATED_HEIGHT + GRID_SWITCHER_GAP;

  const availH = Math.max(220, safeVh - topInset - bottomInset);
  const t = Math.min(availH / BASE_GRID_H, availW / BASE_GRID_W);

  let cellSize = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.round(BASE_CELL * t)));
  const gap = Math.max(MIN_GAP, Math.min(MAX_GAP, Math.round(BASE_GAP * t)));
  while (
    cellSize > MIN_CELL &&
    (GRID_COLS * cellSize + (GRID_COLS - 1) * gap > availW ||
      GRID_ROWS * cellSize + (GRID_ROWS - 1) * gap > availH)
  ) {
    cellSize -= 1;
  }
  const iconSize = Math.max(MIN_ICON, Math.min(MAX_ICON, Math.round(cellSize * ICON_CELL_RATIO)));
  const iconLabelSize = Math.max(11, Math.min(12.5, Math.round(iconSize * 0.21 * 2) / 2));
  const iconLabelGap = Math.max(4, Math.min(6, Math.round(cellSize * 0.06)));
  const smallWidgetSize = cellSize * 2 + gap;
  const widgetRadius = computeWidgetRadiusPx(smallWidgetSize, smallWidgetSize);
  const totalGridH = GRID_ROWS * cellSize + (GRID_ROWS - 1) * gap;
  const extraH = Math.max(0, availH - totalGridH);
  const gridBottomOffset =
    bottomInset + Math.min(Math.round(extraH * 0.18), MAX_GRID_BOTTOM_EXTRA);

  return {
    cellSize,
    gap,
    iconSize,
    iconLabelSize,
    iconLabelGap,
    dockItemSize,
    dockBottomOffset: DOCK_BOTTOM_OFFSET,
    dockPad,
    dockGap,
    dockSysGap,
    dockSectionGap,
    widgetRadius,
    topInset,
    bottomInset,
    gridBottomOffset,
    switcherBottomOffset,
  };
}

function applyMetricsCssVars(metrics: GridMetrics): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;
  root.setProperty('--grid-cell-size', `${metrics.cellSize}px`);
  root.setProperty('--grid-gap', `${metrics.gap}px`);
  root.setProperty('--icon-size', `${metrics.iconSize}px`);
  root.setProperty('--icon-label-size', `${metrics.iconLabelSize}px`);
  root.setProperty('--icon-label-gap', `${metrics.iconLabelGap}px`);
  root.setProperty('--widget-radius', `${metrics.widgetRadius}px`);
}

let currentSnapshot: GridMetrics =
  typeof window !== 'undefined'
    ? computeGridMetrics(window.innerWidth, window.innerHeight)
    : computeGridMetrics(1440, 900);

applyMetricsCssVars(currentSnapshot);

const listeners = new Set<() => void>();
let resizeRafId: number | null = null;

function handleWindowResize() {
  if (resizeRafId !== null) return;
  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = null;
    const next = computeGridMetrics(window.innerWidth, window.innerHeight);
    if (
      next.cellSize !== currentSnapshot.cellSize ||
      next.gap !== currentSnapshot.gap ||
      next.iconSize !== currentSnapshot.iconSize ||
      next.iconLabelSize !== currentSnapshot.iconLabelSize ||
      next.iconLabelGap !== currentSnapshot.iconLabelGap ||
      next.dockItemSize !== currentSnapshot.dockItemSize ||
      next.dockPad !== currentSnapshot.dockPad ||
      next.dockGap !== currentSnapshot.dockGap ||
      next.dockSysGap !== currentSnapshot.dockSysGap ||
      next.dockSectionGap !== currentSnapshot.dockSectionGap ||
      next.widgetRadius !== currentSnapshot.widgetRadius ||
      next.topInset !== currentSnapshot.topInset ||
      next.bottomInset !== currentSnapshot.bottomInset ||
      next.gridBottomOffset !== currentSnapshot.gridBottomOffset ||
      next.switcherBottomOffset !== currentSnapshot.switcherBottomOffset
    ) {
      currentSnapshot = next;
      applyMetricsCssVars(next);
      listeners.forEach((listener) => listener());
    }
  });
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('resize', handleWindowResize, { passive: true });
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('resize', handleWindowResize);
      if (resizeRafId !== null) {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = null;
      }
    }
  };
}

function getSnapshot(): GridMetrics {
  return currentSnapshot;
}

export function useGridMetrics(): GridMetrics {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
