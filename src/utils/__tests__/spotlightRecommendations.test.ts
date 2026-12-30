import { describe, expect, it } from 'vitest';
import { zh } from '../../i18n/locales/zh';
import type { DockItem, Screen } from '../../types';
import {
  buildNextUsageStats,
  buildUrlUsageKey,
  computeFrecencyScore,
  evaluateSpotlightMath,
  getSpotlightSuggestions,
} from '../spotlightRecommendations';

const makeBookmark = (title: string, url: string) => ({
  type: 'bookmark' as const,
  title,
  url,
  background: '#007aff',
  iconBg: '#ffffff',
  previewType: 'icon' as const,
});

describe('spotlightRecommendations', () => {
  const dock: DockItem[] = [
    { id: 'd1', data: makeBookmark('Alpha', 'https://alpha.example.com') },
    { id: 'd2', data: makeBookmark('Beta', 'https://beta.example.com') },
    {
      id: 'df1',
      data: {
        type: 'folder',
        title: 'AI',
        items: [
          { id: 'c1', data: makeBookmark('Gemini', 'https://gemini.google.com') },
          { id: 'c2', data: makeBookmark('ChatGPT', 'https://chatgpt.com') },
        ],
      },
    },
  ];

  const screens: Screen[] = [
    {
      id: 's1',
      name: '主屏',
      layout: [
        {
          id: 'i1',
          position: { x: 0, y: 0, w: 1, h: 1 },
          data: makeBookmark('Gamma', 'https://gamma.example.com'),
        },
      ],
    },
  ];

  it('无使用记录时回退到 Dock 与桌面默认顺序', () => {
    const res = getSpotlightSuggestions({
      screens,
      dock,
      libraryItems: [],
      libraryGroups: [],
      usageStats: {},
      lang: 'zh-CN',
      t: zh,
      limit: 8,
    });
    expect(res.map((r) => r.title)).toEqual(['Alpha', 'Beta', 'Gamma', 'Gemini', 'ChatGPT']);
  });

  it('根据频次与最近使用时间动态排位（包含文件夹子书签）', () => {
    const now = new Date('2026-12-30T14:00:00+08:00').getTime();
    let stats = {};
    for (let i = 0; i < 6; i += 1) {
      stats = buildNextUsageStats(stats, buildUrlUsageKey('https://gemini.google.com'), now - 1000);
    }
    stats = buildNextUsageStats(stats, buildUrlUsageKey('https://alpha.example.com'), now - 86400 * 1000 * 10);

    const res = getSpotlightSuggestions({
      screens,
      dock,
      libraryItems: [],
      libraryGroups: [],
      usageStats: stats,
      lang: 'zh-CN',
      t: zh,
      limit: 8,
      now,
    });
    expect(res[0]?.title).toBe('Gemini');
    expect(res[1]?.title).toBe('Alpha');
  });

  it('同一频次与最近时间下，命中当前时段的历史记录得分更高', () => {
    const now = new Date('2026-12-30T14:00:00+08:00').getTime();
    const scoreCurrentHour = computeFrecencyScore(
      { count: 5, lastUsedAt: now - 3600 * 1000, hourBuckets: { '14': 5 } },
      now
    );
    const scoreOtherHour = computeFrecencyScore(
      { count: 5, lastUsedAt: now - 3600 * 1000, hourBuckets: { '3': 5 } },
      now
    );
    expect(scoreCurrentHour).toBeGreaterThan(scoreOtherHour);
  });

  it('evaluateSpotlightMath 安全解析常见表达式', () => {
    expect(evaluateSpotlightMath('128*6')?.result).toBe('768');
    expect(evaluateSpotlightMath('(10 + 5) × 2 ÷ 3')?.result).toBe('10');
    expect(evaluateSpotlightMath('2^10')?.result).toBe('1024');
    expect(evaluateSpotlightMath('100 + 25%')?.result).toBe('100.25');
    expect(evaluateSpotlightMath('10 / 0')).toBeNull();
    expect(evaluateSpotlightMath('42')).toBeNull();
    expect(evaluateSpotlightMath('alert(1)')).toBeNull();
  });
});
