import { useSyncExternalStore } from 'react';
import { GRID_COLS, GRID_ROWS } from '../engine/grid';

export interface GridMetrics {
  cellSize: number;
  gap: number;
  dockItemSize: number;
}

function computeMetrics(vw: number, vh: number): GridMetrics {
  const slideParentH = Math.max(260, vh * 0.74);
  const availW = Math.max(460, vw - 64);

  const tByHeight = slideParentH / (GRID_ROWS * 140 + (GRID_ROWS - 1) * 40);
  const tByWidth = availW / (GRID_COLS * 140 + (GRID_COLS - 1) * 40);
  const t = Math.min(tByHeight, tByWidth);

  const cellSize = Math.max(64, Math.round(140 * t));
  const gap = Math.max(14, Math.round(40 * t));
  const maxDockItemByWidth = Math.floor((vw * 0.92 - 220) / 16);
  const dockItemSize = Math.max(32, Math.min(Math.round(cellSize * 0.4), maxDockItemByWidth));

  return { cellSize, gap, dockItemSize };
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
      next.dockItemSize !== currentSnapshot.dockItemSize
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
