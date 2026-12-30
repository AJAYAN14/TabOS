import { useSyncExternalStore } from 'react';
import { GRID_COLS, GRID_ROWS } from '../engine/grid';

export interface GridMetrics {
  cellSize: number;
  gap: number;
  dockItemSize: number;
  topInset: number;
  bottomInset: number;
  switcherBottomOffset: number;
}

const BASE_GRID_H = GRID_ROWS * 140 + (GRID_ROWS - 1) * 40;
const BASE_GRID_W = GRID_COLS * 140 + (GRID_COLS - 1) * 40;
const SWITCHER_ESTIMATED_HEIGHT = 28;
const GRID_SWITCHER_GAP = 20;

function computeDockItemSize(cellSize: number, maxDockItemByWidth: number): number {
  return Math.max(32, Math.min(Math.round(cellSize * 0.4), maxDockItemByWidth));
}

function computeSwitcherBottomOffset(vmin: number, dockItemSize: number): number {
  return Math.round(5.4 * vmin + dockItemSize);
}

function computeMetrics(vw: number, vh: number): GridMetrics {
  const vmin = Math.min(vw, vh) / 100;
  const availW = Math.max(460, vw - 64);
  const topInset = Math.max(20, Math.round(vh * 0.03));
  const maxDockItemByWidth = Math.floor((vw * 0.92 - 220) / 16);

  const initialT = Math.min(Math.max(260, vh * 0.74) / BASE_GRID_H, availW / BASE_GRID_W);
  const initialCellSize = Math.max(64, Math.round(140 * initialT));
  const initialDockItemSize = computeDockItemSize(initialCellSize, maxDockItemByWidth);
  const initialBottomInset =
    computeSwitcherBottomOffset(vmin, initialDockItemSize) +
    SWITCHER_ESTIMATED_HEIGHT +
    GRID_SWITCHER_GAP;

  const availH = Math.max(220, vh - topInset - initialBottomInset);
  const t = Math.min(availH / BASE_GRID_H, availW / BASE_GRID_W);

  const cellSize = Math.max(64, Math.round(140 * t));
  const gap = Math.max(14, Math.round(40 * t));
  const dockItemSize = computeDockItemSize(cellSize, maxDockItemByWidth);
  const switcherBottomOffset = computeSwitcherBottomOffset(vmin, dockItemSize);
  const bottomInset = switcherBottomOffset + SWITCHER_ESTIMATED_HEIGHT + GRID_SWITCHER_GAP;

  return { cellSize, gap, dockItemSize, topInset, bottomInset, switcherBottomOffset };
}

let currentSnapshot: GridMetrics =
  typeof window !== 'undefined'
    ? computeMetrics(window.innerWidth, window.innerHeight)
    : computeMetrics(1440, 900);

const listeners = new Set<() => void>();
let resizeRafId: number | null = null;

function handleWindowResize() {
  if (resizeRafId !== null) return;
  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = null;
    const next = computeMetrics(window.innerWidth, window.innerHeight);
    if (
      next.cellSize !== currentSnapshot.cellSize ||
      next.gap !== currentSnapshot.gap ||
      next.dockItemSize !== currentSnapshot.dockItemSize ||
      next.topInset !== currentSnapshot.topInset ||
      next.bottomInset !== currentSnapshot.bottomInset ||
      next.switcherBottomOffset !== currentSnapshot.switcherBottomOffset
    ) {
      currentSnapshot = next;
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
