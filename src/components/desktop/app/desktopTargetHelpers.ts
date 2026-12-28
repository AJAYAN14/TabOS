import type { Screen, ScreenItem, WidgetData } from '../../../types';
import type { WidgetTargetRef } from '../desktopDndUtils';

export const SHARED_WIDGET_FIELDS: Partial<Record<WidgetData['type'], readonly string[]>> = {
  search: ['searchEngine', 'searchCategory', 'searchCategories'],
  calendar: ['weekStartsOn'],
};

export interface AppearanceModalTarget {
  screenId: string;
  itemId: string;
  stackChildIndex?: number;
}

export interface StackModalTarget {
  screenId: string;
  itemId: string;
}

export interface SearchModalTarget extends WidgetTargetRef {
  originKey?: string;
  originRect?: {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null;
}

export function resolveTargetWidgetData<T extends WidgetData>(
  screens: Screen[],
  ref: WidgetTargetRef | null,
  expectedType: T['type']
): T | null {
  if (!ref) return null;
  const sc = screens.find((s) => s.id === ref.screenId);
  const item = sc?.layout.find((i) => i.id === ref.itemId);
  if (!item) return null;
  if (ref.stackChildIndex === undefined) {
    return item.data.type === expectedType ? (item.data as T) : null;
  }
  if (item.data.type !== 'stack') return null;
  const child = item.data.items[ref.stackChildIndex];
  return child && child.type === expectedType ? (child as T) : null;
}

export function resolveAppearanceItem(
  screens: Screen[],
  target: AppearanceModalTarget | null
): ScreenItem | null {
  if (!target) return null;
  const baseItem =
    screens
      .find((sc) => sc.id === target.screenId)
      ?.layout.find((i) => i.id === target.itemId) ?? null;
  if (!baseItem) return null;
  if (target.stackChildIndex !== undefined && baseItem.data.type === 'stack') {
    const child = baseItem.data.items[target.stackChildIndex];
    if (!child) return null;
    return {
      ...baseItem,
      data: child,
    };
  }
  return baseItem;
}

export function computeHiddenMorphItemId(
  screen: Screen,
  activeStackModal: StackModalTarget | null,
  activeSearchModal: SearchModalTarget | null
): string | null {
  if (activeStackModal && activeStackModal.screenId === screen.id) {
    return activeStackModal.itemId;
  }
  if (activeSearchModal && activeSearchModal.screenId === screen.id) {
    if (activeSearchModal.stackChildIndex === undefined) {
      return activeSearchModal.itemId;
    }
    const stackItem = screen.layout.find((it) => it.id === activeSearchModal.itemId);
    if (stackItem?.data.type === 'stack') {
      const stackItems = stackItem.data.items;
      const activeChildIdx =
        stackItems.length > 0
          ? Math.max(0, Math.min(stackItem.data.activeIndex ?? 0, stackItems.length - 1))
          : 0;
      if (activeChildIdx === activeSearchModal.stackChildIndex) {
        return stackItem.id;
      }
    }
  }
  return null;
}
