import { describe, expect, it } from 'vitest';
import {
  GRID_COLS,
  GRID_ROWS,
  findFirstFreeSlot,
  rectsOverlap,
  resolveGridInsert,
  resolveGridMove,
} from './grid';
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

describe('grid layout engine (Tabrr 1:1 rules)', () => {
  it('detects overlap accurately', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 1 }, { x: 1, y: 0, w: 1, h: 1 })).toBe(true);
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 1 }, { x: 2, y: 0, w: 1, h: 1 })).toBe(false);
  });

  it('finds first free slot for multi-cell widgets snapped to multiples of w', () => {
    const items = [makeClock('c1', 0, 0, 2, 1)];
    const slot = findFirstFreeSlot(items, 2, 1);
    expect(slot).toEqual({ x: 2, y: 0, w: 2, h: 1 });
  });

  it('snaps 2-wide widgets to even columns (0, 2, 4) when moving', () => {
    const items = [makeClock('c1', 0, 0, 2, 1)];
    const res = resolveGridMove(items, 'c1', 3, 2);
    expect(res?.[0].position).toEqual({ x: 2, y: 2, w: 2, h: 1 });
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
});
