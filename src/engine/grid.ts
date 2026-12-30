import type { GridPosition, ScreenItem } from '../types';

export const GRID_COLS = 12;
export const GRID_ROWS = 6;
export const MAX_STACK_ITEMS = 8;

export const ICON_SPAN = { w: 1, h: 1 } as const;
export const SMALL_WIDGET_SPAN = { w: 2, h: 2 } as const;
export const MEDIUM_WIDGET_SPAN = { w: 4, h: 2 } as const;
export const LARGE_WIDGET_SPAN = { w: 4, h: 4 } as const;

export function toLogicalWidgetSpan(
  w: number,
  h: number
): { widthCells: 1 | 2; heightCells: 1 | 2 } {
  return {
    widthCells: w >= 4 ? 2 : 1,
    heightCells: h >= 4 ? 2 : 1,
  };
}

export function getStackItemCount(data: ScreenItem['data']): number {
  if (data.type === 'stack') {
    return Array.isArray(data.items) ? data.items.length : 0;
  }
  if (data.type === 'bookmark' || data.type === 'folder') {
    return 0;
  }
  return 1;
}

export function canStackWidgets(dragged: ScreenItem, target: ScreenItem): boolean {
  if (dragged.id === target.id) return false;
  if (
    dragged.data.type === 'bookmark' ||
    dragged.data.type === 'folder' ||
    target.data.type === 'bookmark' ||
    target.data.type === 'folder'
  ) {
    return false;
  }
  if (
    dragged.position.w !== target.position.w ||
    dragged.position.h !== target.position.h
  ) {
    return false;
  }
  return getStackItemCount(dragged.data) + getStackItemCount(target.data) <= MAX_STACK_ITEMS;
}

const STACK_CENTER_RATIO = 0.42;

/**
 * Find the nearest stack-eligible widget whose center hot zone contains the dragged position.
 * Coordinates outside this zone are treated as swap / push-aside moves.
 */
export function findStackMergeCandidate(
  items: ScreenItem[],
  dragged: ScreenItem,
  rawX: number,
  rawY: number
): ScreenItem | null {
  if (dragged.data.type === 'bookmark' || dragged.data.type === 'folder') {
    return null;
  }

  let best: ScreenItem | null = null;
  let bestScore = Infinity;

  for (const other of items) {
    if (!canStackWidgets(dragged, other)) continue;
    const dx = Math.abs(rawX - other.position.x);
    const dy = Math.abs(rawY - other.position.y);
    const thresholdX = other.position.w * STACK_CENTER_RATIO;
    const thresholdY = other.position.h * STACK_CENTER_RATIO;
    if (dx <= thresholdX && dy <= thresholdY) {
      const score = dx / thresholdX + dy / thresholdY;
      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    }
  }

  return best;
}

/**
 * Find a same-size widget under the center hot zone that cannot be stacked because the combined card count exceeds MAX_STACK_ITEMS.
 */
export function findStackLimitCandidate(
  items: ScreenItem[],
  dragged: ScreenItem,
  rawX: number,
  rawY: number
): ScreenItem | null {
  if (dragged.data.type === 'bookmark' || dragged.data.type === 'folder') {
    return null;
  }

  let best: ScreenItem | null = null;
  let bestScore = Infinity;

  for (const other of items) {
    if (other.id === dragged.id) continue;
    if (other.data.type === 'bookmark' || other.data.type === 'folder') continue;
    if (
      other.position.w !== dragged.position.w ||
      other.position.h !== dragged.position.h
    ) {
      continue;
    }
    if (getStackItemCount(dragged.data) + getStackItemCount(other.data) <= MAX_STACK_ITEMS) {
      continue;
    }
    const dx = Math.abs(rawX - other.position.x);
    const dy = Math.abs(rawY - other.position.y);
    const thresholdX = other.position.w * STACK_CENTER_RATIO;
    const thresholdY = other.position.h * STACK_CENTER_RATIO;
    if (dx <= thresholdX && dy <= thresholdY) {
      const score = dx / thresholdX + dy / thresholdY;
      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    }
  }

  return best;
}

export function rectsOverlap(a: GridPosition, b: GridPosition): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function isWithinBounds(pos: GridPosition): boolean {
  return (
    pos.x >= 0 &&
    pos.y >= 0 &&
    pos.w >= 1 &&
    pos.h >= 1 &&
    pos.x + pos.w <= GRID_COLS &&
    pos.y + pos.h <= GRID_ROWS
  );
}

export function clampPosition(pos: GridPosition): GridPosition {
  const w = Math.max(1, Math.min(pos.w, GRID_COLS));
  const h = Math.max(1, Math.min(pos.h, GRID_ROWS));
  const x = Math.max(0, Math.min(pos.x, GRID_COLS - w));
  return {
    x,
    y: Math.max(0, Math.min(pos.y, GRID_ROWS - h)),
    w,
    h,
  };
}

export function findFirstFreeSlot(
  items: ScreenItem[],
  w: number,
  h: number,
  ignoreId?: string
): GridPosition | null {
  const others = ignoreId ? items.filter((it) => it.id !== ignoreId) : items;
  for (let y = 0; y <= GRID_ROWS - h; y++) {
    for (let x = 0; x <= GRID_COLS - w; x++) {
      const candidate: GridPosition = { x, y, w, h };
      if (!others.some((it) => rectsOverlap(candidate, it.position))) {
        return candidate;
      }
    }
  }
  return null;
}

function findAdjacentFreeSlot(
  placed: ScreenItem[],
  origin: GridPosition
): GridPosition | null {
  const candidates: GridPosition[] = [
    { ...origin, x: origin.x + 1 },
    { ...origin, x: origin.x - 1 },
    { ...origin, y: origin.y + 1 },
    { ...origin, y: origin.y - 1 },
  ];
  for (const c of candidates) {
    if (isWithinBounds(c) && !placed.some((it) => rectsOverlap(c, it.position))) {
      return c;
    }
  }
  return null;
}

function placeWithPushAside(
  baseItems: ScreenItem[],
  placedItem: ScreenItem,
  nextPos: GridPosition,
  colliding: ScreenItem[]
): ScreenItem[] | null {
  const placed: ScreenItem[] = [
    ...baseItems.filter((it) => !colliding.some((c) => c.id === it.id)),
    { ...placedItem, position: nextPos },
  ];

  for (const displaced of colliding) {
    const adjacent =
      displaced.position.w === 1 && displaced.position.h === 1
        ? findAdjacentFreeSlot(placed, displaced.position)
        : null;
    const free =
      adjacent ?? findFirstFreeSlot(placed, displaced.position.w, displaced.position.h);
    if (!free) {
      return null;
    }
    placed.push({ ...displaced, position: free });
  }

  return placed;
}

/**
 * Pure move / swap / push-aside algorithm.
 */
export function resolveGridMove(
  items: ScreenItem[],
  draggedId: string,
  targetX: number,
  targetY: number
): ScreenItem[] | null {
  const dragged = items.find((it) => it.id === draggedId);
  if (!dragged) return null;

  const nextPos = clampPosition({
    x: targetX,
    y: targetY,
    w: dragged.position.w,
    h: dragged.position.h,
  });

  if (nextPos.x === dragged.position.x && nextPos.y === dragged.position.y) {
    return items;
  }

  const others = items.filter((it) => it.id !== draggedId);
  const colliding = others.filter((it) => rectsOverlap(nextPos, it.position));

  if (colliding.length === 0) {
    return items.map((it) => (it.id === draggedId ? { ...it, position: nextPos } : it));
  }

  // Exact single same-size item swap
  if (
    colliding.length === 1 &&
    colliding[0].position.w === dragged.position.w &&
    colliding[0].position.h === dragged.position.h
  ) {
    const swapTarget = colliding[0];
    return items.map((it) => {
      if (it.id === draggedId) return { ...it, position: nextPos };
      if (it.id === swapTarget.id) return { ...it, position: { ...dragged.position } };
      return it;
    });
  }

  const placed = placeWithPushAside(others, dragged, nextPos, colliding);
  if (!placed) return null;

  const mapById = new Map(placed.map((it) => [it.id, it]));
  return items.map((it) => mapById.get(it.id) ?? it);
}

/**
 * Insert a new item at its target position, pushing colliding existing items aside.
 */
export function resolveGridInsert(
  items: ScreenItem[],
  newItem: ScreenItem
): ScreenItem[] | null {
  const nextPos = clampPosition(newItem.position);
  const colliding = items.filter((it) => rectsOverlap(nextPos, it.position));
  const inserted: ScreenItem = { ...newItem, position: nextPos };

  if (colliding.length === 0) {
    return [...items, inserted];
  }

  const placed = placeWithPushAside(items, inserted, nextPos, colliding);
  if (!placed) return null;

  const mapById = new Map(placed.map((it) => [it.id, it]));
  return [...items.map((it) => mapById.get(it.id) ?? it), inserted];
}

/**
 * Resize an existing grid item to `nextW x nextH`, keeping its anchor when possible or finding a free slot.
 */
export function resolveGridResize(
  items: ScreenItem[],
  itemId: string,
  nextW: number,
  nextH: number
): ScreenItem[] | null {
  const target = items.find((it) => it.id === itemId);
  if (!target) return null;
  if (target.position.w === nextW && target.position.h === nextH) {
    return items;
  }

  const others = items.filter((it) => it.id !== itemId);
  const clamped = clampPosition({
    x: target.position.x,
    y: target.position.y,
    w: nextW,
    h: nextH,
  });

  const resized: ScreenItem = { ...target, position: clamped };
  const insertedAtAnchor = resolveGridInsert(others, resized);
  if (insertedAtAnchor) {
    const mapById = new Map(insertedAtAnchor.map((it) => [it.id, it]));
    return items.map((it) => mapById.get(it.id) ?? it);
  }

  const freeSlot = findFirstFreeSlot(others, clamped.w, clamped.h);
  if (!freeSlot) return null;

  return items.map((it) => (it.id === itemId ? { ...it, position: freeSlot } : it));
}
