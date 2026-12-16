import type { GridPosition, ScreenItem } from '../types';

export const GRID_COLS = 6;
export const GRID_ROWS = 3;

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
  let x = Math.max(0, Math.min(pos.x, GRID_COLS - w));
  // Exact Tabrr DroppableContainer rule: 2-wide widgets snap to multiples of w (0, 2, 4)
  if (w > 1) {
    x -= x % w;
  }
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
  const stepX = w > 1 ? w : 1;
  for (let y = 0; y <= GRID_ROWS - h; y++) {
    for (let x = 0; x <= GRID_COLS - w; x += stepX) {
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
 * Pure move / swap / push-aside algorithm matching Tabrr DroppableContainer.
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
