import { describe, expect, it } from 'vitest';
import type { Screen, SearchData, WidgetStackData } from '../../../../types';
import {
  computeHiddenMorphItemId,
  resolveAppearanceItem,
  resolveTargetWidgetData,
} from '../desktopTargetHelpers';

const makeSearch = (engine: SearchData['searchEngine'] = 'bing'): SearchData => ({
  type: 'search',
  searchEngine: engine,
  searchCategory: 'web',
});

const makeScreens = (): Screen[] => {
  const stack: WidgetStackData = {
    type: 'stack',
    activeIndex: 1,
    items: [makeSearch('google'), makeSearch('bing')],
  };

  return [
    {
      id: 'screen-1',
      name: '主屏',
      layout: [
        {
          id: 'item-search',
          position: { x: 0, y: 0, w: 4, h: 1 },
          data: makeSearch('baidu'),
        },
        {
          id: 'item-stack',
          position: { x: 0, y: 2, w: 4, h: 1 },
          data: stack,
        },
      ],
    },
  ];
};

describe('desktopTargetHelpers', () => {
  it('resolves top-level and stack child widget data by expected type', () => {
    const screens = makeScreens();
    expect(resolveTargetWidgetData(screens, null, 'search')).toBeNull();
    expect(
      resolveTargetWidgetData(screens, { screenId: 'screen-1', itemId: 'item-search' }, 'search')
    )?.toMatchObject({ type: 'search', searchEngine: 'baidu' });
    expect(
      resolveTargetWidgetData(screens, { screenId: 'screen-1', itemId: 'item-search' }, 'calendar')
    ).toBeNull();
    expect(
      resolveTargetWidgetData(
        screens,
        { screenId: 'screen-1', itemId: 'item-stack', stackChildIndex: 1 },
        'search'
      )
    )?.toMatchObject({ type: 'search', searchEngine: 'bing' });
    expect(
      resolveTargetWidgetData(
        screens,
        { screenId: 'screen-1', itemId: 'item-stack', stackChildIndex: 9 },
        'search'
      )
    ).toBeNull();
  });

  it('resolves appearance item for both top-level and stack child targets', () => {
    const screens = makeScreens();
    expect(resolveAppearanceItem(screens, null)).toBeNull();
    expect(
      resolveAppearanceItem(screens, { screenId: 'screen-1', itemId: 'item-search' })?.data.type
    ).toBe('search');
    const childAppearance = resolveAppearanceItem(screens, {
      screenId: 'screen-1',
      itemId: 'item-stack',
      stackChildIndex: 0,
    });
    expect(childAppearance?.id).toBe('item-stack');
    expect(childAppearance?.data).toMatchObject({ type: 'search', searchEngine: 'google' });
  });

  it('computes hidden morph item id for stack modal and active stack child search modal', () => {
    const [screen] = makeScreens();
    expect(computeHiddenMorphItemId(screen, null, null)).toBeNull();
    expect(
      computeHiddenMorphItemId(screen, { screenId: 'screen-1', itemId: 'item-stack' }, null)
    ).toBe('item-stack');
    expect(
      computeHiddenMorphItemId(screen, null, {
        screenId: 'screen-1',
        itemId: 'item-stack',
        stackChildIndex: 1,
      })
    ).toBe('item-stack');
    expect(
      computeHiddenMorphItemId(screen, null, {
        screenId: 'screen-1',
        itemId: 'item-stack',
        stackChildIndex: 0,
      })
    ).toBeNull();
  });
});
