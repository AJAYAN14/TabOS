import { describe, expect, it } from 'vitest';
import { GRID_COLS, GRID_ROWS, toLogicalWidgetSpan } from '../../engine/grid';
import { computeGridMetrics, computeWidgetRadiusPx } from '../useGridMetrics';

describe('computeGridMetrics', () => {
  it('caps desktop cell, gap, icon, and dock sizes across high-resolution viewports', () => {
    const viewports = [
      [1440, 900],
      [1707, 940],
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
    ] as const;

    for (const [vw, vh] of viewports) {
      const m = computeGridMetrics(vw, vh);
      expect(m.cellSize).toBeLessThanOrEqual(94);
      expect(m.gap).toBeLessThanOrEqual(20);
      expect(m.iconSize).toBeLessThanOrEqual(60);
      expect(m.dockItemSize).toBeLessThanOrEqual(56);
      expect(m.iconLabelSize).toBeLessThanOrEqual(12.5);
      expect(m.iconSize + m.iconLabelGap + 16).toBeLessThanOrEqual(m.cellSize);

      const gridW = GRID_COLS * m.cellSize + (GRID_COLS - 1) * m.gap;
      const gridH = GRID_ROWS * m.cellSize + (GRID_ROWS - 1) * m.gap;
      expect(gridW).toBeLessThanOrEqual(vw);
      expect(gridH + m.topInset + m.bottomInset).toBeLessThanOrEqual(vh);
      expect(gridH + m.topInset + m.gridBottomOffset).toBeLessThanOrEqual(vh);
      expect(m.gridBottomOffset - m.bottomInset).toBeLessThanOrEqual(44);
      expect(m.switcherBottomOffset).toBeGreaterThan(m.dockBottomOffset + m.dockItemSize);
    }
  });

  it('scales cleanly down for compact viewports without overlapping dock or switcher', () => {
    const viewports = [
      [1024, 600],
      [1024, 768],
      [1280, 720],
      [1366, 768],
    ] as const;

    for (const [vw, vh] of viewports) {
      const m = computeGridMetrics(vw, vh);
      expect(m.cellSize).toBeGreaterThanOrEqual(52);
      expect(m.iconSize).toBeGreaterThanOrEqual(38);
      expect(m.dockItemSize).toBeGreaterThanOrEqual(38);
      expect(m.iconSize + m.iconLabelGap + 16).toBeLessThanOrEqual(m.cellSize);

      const gridW = GRID_COLS * m.cellSize + (GRID_COLS - 1) * m.gap;
      const gridH = GRID_ROWS * m.cellSize + (GRID_ROWS - 1) * m.gap;
      expect(gridW).toBeLessThanOrEqual(vw);
      expect(gridH + m.topInset + m.bottomInset).toBeLessThanOrEqual(vh);
    }
  });

  it('computes widget radius proportionally within Apple bounds', () => {
    expect(computeWidgetRadiusPx(148, 148)).toBe(19);
    expect(computeWidgetRadiusPx(198, 198)).toBe(25);
    expect(computeWidgetRadiusPx(414, 198)).toBe(25);
    expect(computeWidgetRadiusPx(414, 414)).toBe(26);
  });
});

describe('toLogicalWidgetSpan', () => {
  it('maps 12x6 grid spans back to logical 1/2 widget tiers', () => {
    expect(toLogicalWidgetSpan(2, 2)).toEqual({ widthCells: 1, heightCells: 1 });
    expect(toLogicalWidgetSpan(4, 2)).toEqual({ widthCells: 2, heightCells: 1 });
    expect(toLogicalWidgetSpan(4, 4)).toEqual({ widthCells: 2, heightCells: 2 });
    expect(toLogicalWidgetSpan(1, 1)).toEqual({ widthCells: 1, heightCells: 1 });
  });
});
