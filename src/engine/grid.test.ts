import { describe, expect, it } from 'vitest';
import {
  findFirstFreeSlot,
  rectsOverlap,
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
});
