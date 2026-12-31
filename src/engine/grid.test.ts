import { describe, expect, it } from 'vitest';
import {
  GRID_COLS,
  GRID_ROWS,
  MAX_STACK_ITEMS,
  canStackWidgets,
  findFirstFreeSlot,
  findStackLimitCandidate,
  findStackMergeCandidate,
  isWithinBounds,
  rectsOverlap,
  resolveGridInsert,
  resolveGridMove,
  resolveGridResize,
} from './grid';
import { getDefaultScreens } from '../data/defaultState';
import type { ScreenItem } from '../types';

const makeBookmark = (id: string, x: number, y: number): ScreenItem => ({
  id,
  position: { x, y, w: 1, h: 1 },
  data: {
    type: 'bookmark',
    title: id,
    url: `https://${id}.com`,
    background: '#3b82f6',
    previewType: 'icon',
  },
});

const makeClock = (id: string, x: number, y: number, w = 2, h = 1): ScreenItem => ({
  id,
  position: { x, y, w, h },
  data: { type: 'clock', viewType: 'digital-1' },
});

describe('grid layout engine', () => {
  it('detects overlap accurately', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 1 }, { x: 1, y: 0, w: 1, h: 1 })).toBe(true);
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 1 }, { x: 2, y: 0, w: 1, h: 1 })).toBe(false);
  });

  it('finds first free slot for multi-cell widgets at any contiguous column including odd columns', () => {
    const items = [makeBookmark('b0', 0, 0)];
    const slot = findFirstFreeSlot(items, 2, 1);
    expect(slot).toEqual({ x: 1, y: 0, w: 2, h: 1 });
  });

  it('allows 2-wide widgets to move freely to odd columns without snapping', () => {
    const items = [makeClock('c1', 0, 0, 2, 1)];
    const res = resolveGridMove(items, 'c1', 3, 2);
    expect(res?.[0].position).toEqual({ x: 3, y: 2, w: 2, h: 1 });
  });

  it('allows moving a 2-wide widget from C-D into B-C next to an occupied 1x1 at A without swapping', () => {
    const items = [makeBookmark('a', 0, 0), makeClock('cd', 2, 0, 2, 1)];
    const res = resolveGridMove(items, 'cd', 1, 0);
    expect(res?.find((i) => i.id === 'a')?.position).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(res?.find((i) => i.id === 'cd')?.position).toEqual({ x: 1, y: 0, w: 2, h: 1 });
  });

  it('swaps two bookmarks cleanly without accidental folder merge', () => {
    const items = [makeBookmark('b1', 0, 0), makeBookmark('b2', 1, 0)];
    const res = resolveGridMove(items, 'b1', 1, 0);
    expect(res?.find((i) => i.id === 'b1')?.position).toEqual({ x: 1, y: 0, w: 1, h: 1 });
    expect(res?.find((i) => i.id === 'b2')?.position).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('swaps two same-size widgets cleanly', () => {
    const items = [makeClock('c1', 0, 0, 2, 1), makeClock('c2', 2, 0, 2, 1)];
    const res = resolveGridMove(items, 'c1', 2, 0);
    expect(res?.find((i) => i.id === 'c1')?.position).toEqual({ x: 2, y: 0, w: 2, h: 1 });
    expect(res?.find((i) => i.id === 'c2')?.position).toEqual({ x: 0, y: 0, w: 2, h: 1 });
  });

  it('inserts an external item into an empty slot without modifying existing items', () => {
    const items = [makeBookmark('qq', 0, 0)];
    const folder = makeBookmark('folder_1', 2, 1);
    const res = resolveGridInsert(items, folder);
    expect(res).toHaveLength(2);
    expect(res?.find((i) => i.id === 'qq')?.position).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(res?.find((i) => i.id === 'folder_1')?.position).toEqual({ x: 2, y: 1, w: 1, h: 1 });
  });

  it('pushes aside an occupied bookmark when inserting at the same coordinate', () => {
    const items = [makeBookmark('qq', 1, 1)];
    const folder = makeBookmark('folder_1', 1, 1);
    const res = resolveGridInsert(items, folder);
    expect(res).not.toBeNull();
    const placedFolder = res?.find((i) => i.id === 'folder_1');
    const displacedQq = res?.find((i) => i.id === 'qq');
    expect(placedFolder?.position).toEqual({ x: 1, y: 1, w: 1, h: 1 });
    expect(displacedQq?.position).toBeDefined();
    expect(rectsOverlap(placedFolder!.position, displacedQq!.position)).toBe(false);
    expect(displacedQq!.position.x).toBeGreaterThanOrEqual(0);
    expect(displacedQq!.position.y).toBeGreaterThanOrEqual(0);
  });

  it('pushes aside a multi-cell widget when inserting on top of it', () => {
    const items = [makeClock('c1', 0, 0, 2, 1)];
    const folder = makeBookmark('folder_1', 1, 0);
    const res = resolveGridInsert(items, folder);
    expect(res).not.toBeNull();
    const placedFolder = res?.find((i) => i.id === 'folder_1');
    const displacedClock = res?.find((i) => i.id === 'c1');
    expect(placedFolder?.position).toEqual({ x: 1, y: 0, w: 1, h: 1 });
    expect(displacedClock?.position).toEqual({ x: 2, y: 0, w: 2, h: 1 });
  });

  it('returns null when the grid is completely full on insert', () => {
    const items: ScreenItem[] = [];
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        items.push(makeBookmark(`b_${x}_${y}`, x, y));
      }
    }
    const res = resolveGridInsert(items, makeBookmark('folder_1', 0, 0));
    expect(res).toBeNull();
  });

  it('resizes an existing widget cleanly and pushes colliding items aside when needed', () => {
    const items = [makeClock('c1', 0, 0, 1, 1), makeBookmark('b1', 1, 0)];
    const res = resolveGridResize(items, 'c1', 2, 1);
    expect(res).not.toBeNull();
    const resized = res?.find((i) => i.id === 'c1');
    const pushed = res?.find((i) => i.id === 'b1');
    expect(resized?.position).toEqual({ x: 0, y: 0, w: 2, h: 1 });
    expect(pushed?.position).toBeDefined();
    expect(rectsOverlap(resized!.position, pushed!.position)).toBe(false);
  });

  it('returns null when resizing cannot fit on a full grid', () => {
    const items: ScreenItem[] = [];
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        items.push(makeBookmark(`b_${x}_${y}`, x, y));
      }
    }
    const res = resolveGridResize(items, 'b_0_0', 2, 1);
    expect(res).toBeNull();
  });

  it('matches the target stack center hot zone (±42%) accurately', () => {
    const smallA = makeClock('s1', 0, 0, 1, 1);
    const smallB = makeClock('s2', 1, 0, 1, 1);
    expect(findStackMergeCandidate([smallA, smallB], smallA, 0.55, 0)?.id).toBeUndefined();
    expect(findStackMergeCandidate([smallA, smallB], smallA, 0.6, 0)?.id).toBe('s2');
    expect(findStackMergeCandidate([smallA, smallB], smallA, 0.9, 0.4)?.id).toBe('s2');
    expect(findStackMergeCandidate([smallA, smallB], smallA, 0.9, 0.45)?.id).toBeUndefined();

    const wideA = makeClock('w1', 0, 0, 2, 1);
    const wideB = makeClock('w2', 2, 0, 2, 1);
    expect(findStackMergeCandidate([wideA, wideB], wideA, 1.1, 0)?.id).toBeUndefined();
    expect(findStackMergeCandidate([wideA, wideB], wideA, 1.2, 0)?.id).toBe('w2');
    expect(findStackMergeCandidate([wideA, wideB], wideA, 2.0, 0.45)?.id).toBeUndefined();
  });

  it('rejects stacking and reports limit candidate when combined cards exceed MAX_STACK_ITEMS', () => {
    const fullStack: ScreenItem = {
      id: 'stk-full',
      position: { x: 2, y: 0, w: 2, h: 1 },
      data: {
        type: 'stack',
        activeIndex: 0,
        items: Array.from({ length: MAX_STACK_ITEMS }, () => ({
          type: 'clock' as const,
          viewType: 'digital-1' as const,
        })),
      },
    };
    const extra = makeClock('extra', 0, 0, 2, 1);
    const mismatched = makeClock('small', 0, 0, 1, 1);
    expect(canStackWidgets(extra, fullStack)).toBe(false);
    expect(findStackMergeCandidate([extra, fullStack], extra, 2, 0)).toBeNull();
    expect(findStackLimitCandidate([extra, fullStack], extra, 2, 0)?.id).toBe('stk-full');
    expect(findStackLimitCandidate([mismatched, fullStack], mismatched, 2, 0)).toBeNull();
  });

  it.each(['zh-CN', 'en'] as const)(
    'keeps every item in default screens (%s) within grid bounds without overlaps and fills all 12x6 cells',
    (lang) => {
      for (const screen of getDefaultScreens(lang)) {
        let coveredCells = 0;
        for (const item of screen.layout) {
          expect(
            isWithinBounds(item.position),
            `[${lang}] ${screen.name} item "${item.id}" position ${JSON.stringify(item.position)} exceeds ${GRID_COLS}x${GRID_ROWS}`
          ).toBe(true);
          coveredCells += item.position.w * item.position.h;
        }

        for (let i = 0; i < screen.layout.length; i++) {
          for (let j = i + 1; j < screen.layout.length; j++) {
            const a = screen.layout[i];
            const b = screen.layout[j];
            expect(
              rectsOverlap(a.position, b.position),
              `[${lang}] ${screen.name} items "${a.id}" and "${b.id}" overlap`
            ).toBe(false);
          }
        }

        expect(
          coveredCells,
          `[${lang}] ${screen.name} must fill all ${GRID_COLS * GRID_ROWS} cells`
        ).toBe(GRID_COLS * GRID_ROWS);
      }

      const firstScreen = getDefaultScreens(lang)[0];
      const largeWeather = firstScreen.layout.find(
        (item) => item.data.type === 'weather' && item.position.w === 4 && item.position.h === 4
      );
      expect(largeWeather, `[${lang}] Screen 1 must include a 4x4 weather widget`).toBeDefined();
    }
  );
});
