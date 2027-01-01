import { describe, expect, it } from 'vitest';
import { zh } from '../../i18n/locales/zh';
import { en } from '../../i18n/locales/en';
import type { WidgetStackData } from '../../types';
import { resolveDesktopItemLabel } from '../desktopItemLabel';
import { computeCursorTooltipPosition } from '../../components/ui/Tooltip';

describe('resolveDesktopItemLabel', () => {
  it('returns trimmed bookmark and folder titles', () => {
    expect(
      resolveDesktopItemLabel(
        {
          type: 'bookmark',
          title: '  哔哩哔哩  ',
          url: 'https://www.bilibili.com',
          background: '#ffffff',
          previewType: 'icon',
        },
        zh
      )
    ).toBe('哔哩哔哩');

    expect(
      resolveDesktopItemLabel(
        { type: 'folder', title: '常用工具', items: [] },
        zh
      )
    ).toBe('常用工具');
  });

  it('prefers custom widget titles when present and falls back to localized widget names', () => {
    expect(
      resolveDesktopItemLabel(
        { type: 'countdown', mode: 'date', title: '毕业答辩', accentColor: '#007aff' },
        zh
      )
    ).toBe('毕业答辩');

    expect(
      resolveDesktopItemLabel(
        { type: 'countdown', mode: 'timer', title: '   ', accentColor: '#007aff' },
        zh
      )
    ).toBe(zh.countdownWidget);

    expect(
      resolveDesktopItemLabel(
        { type: 'rss', title: '少数派', feedUrl: 'https://sspai.com/feed' },
        zh
      )
    ).toBe('少数派');

    expect(
      resolveDesktopItemLabel(
        { type: 'bookmarks-folder', folderTitle: '前端资料' },
        zh
      )
    ).toBe('前端资料');

    expect(resolveDesktopItemLabel({ type: 'weather', locationMode: 'auto' }, zh)).toBe(
      zh.weatherWidget
    );
    expect(resolveDesktopItemLabel({ type: 'clock', viewType: 'digital' }, en)).toBe(en.clockWidget);
  });

  it('resolves smart stack to the active child widget label only', () => {
    const stack: WidgetStackData = {
      type: 'stack',
      activeIndex: 1,
      items: [
        { type: 'weather', locationMode: 'auto' },
        { type: 'countdown', mode: 'date', title: '春节', accentColor: '#ff3b30' },
        { type: 'clock', viewType: 'digital' },
      ],
    };

    expect(resolveDesktopItemLabel(stack, zh)).toBe('春节');
    expect(resolveDesktopItemLabel({ ...stack, activeIndex: 0 }, zh)).toBe(zh.weatherWidget);
    expect(resolveDesktopItemLabel({ ...stack, activeIndex: 99 }, zh)).toBe(zh.clockWidget);
    expect(resolveDesktopItemLabel({ type: 'stack', items: [] }, zh)).toBe(zh.stackWidget);
  });
});

describe('computeCursorTooltipPosition', () => {
  it('places tooltip bottom-right of cursor by default when space allows', () => {
    const pos = computeCursorTooltipPosition(200, 150, 80, 28, 1280, 720);
    expect(pos).toEqual({
      left: 214,
      top: 166,
      resolvedSide: 'bottom',
    });
  });

  it('flips horizontally and vertically near viewport right and bottom edges', () => {
    const pos = computeCursorTooltipPosition(1250, 700, 100, 30, 1280, 720);
    expect(pos.left).toBe(1250 - 14 - 100);
    expect(pos.top).toBe(700 - 16 - 30);
    expect(pos.resolvedSide).toBe('top');
  });

  it('clamps cleanly inside small viewports', () => {
    const pos = computeCursorTooltipPosition(5, 5, 200, 40, 120, 60);
    expect(pos.left).toBe(8);
    expect(pos.top).toBe(8);
  });
});
