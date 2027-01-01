import type { RssFeedItem } from '../types';
import {
  hasHostOriginPermission,
  isExtensionEnv,
  isSafeHttpLikeUrl,
  requestHostOriginPermission,
} from './browser';
import { fetchWithTimeout, readResponseTextWithLimit } from './fetchUtils';

export interface PresetRssFeed {
  id: string;
  titleZh: string;
  titleEn: string;
  url: string;
}

export const PRESET_RSS_FEEDS: PresetRssFeed[] = [
  {
    id: 'baidu-hot',
    titleZh: '百度热搜',
    titleEn: 'Baidu Hot Search',
    url: 'https://top.baidu.com/api/board?platform=pc&tab=realtime',
  },
  {
    id: 'v2ex-hot',
    titleZh: 'V2EX 每日热议',
    titleEn: 'V2EX Hot',
    url: 'https://www.v2ex.com/api/topics/hot.json',
  },
  {
    id: 'hn-front',
    titleZh: 'Hacker News 热门',
    titleEn: 'Hacker News Top',
    url: 'https://hn.algolia.com/api/v1/search?tags=front_page',
  },
  {
    id: 'github-blog',
    titleZh: 'GitHub 官方博客',
    titleEn: 'GitHub Blog (RSS)',
    url: 'https://github.blog/feed/',
  },
  {
    id: 'ruanyifeng',
    titleZh: '阮一峰的网络日志',
    titleEn: 'Ruan Yifeng Blog (RSS)',
    url: 'https://www.ruanyifeng.com/blog/atom.xml',
  },
];

export const OFFLINE_DEMO_RSS_ITEMS: RssFeedItem[] = [
  {
    title: '提示：选择内置源或配置 RSS 订阅地址以获取实时更新',
    link: 'https://github.blog',
    source: 'TabOS',
  },
  {
    title: 'Chrome 扩展模式下支持动态授权直接订阅任意 RSS / Atom 源',
    link: 'https://developer.chrome.com/docs/extensions',
    source: 'TabOS',
  },
];

export function parseRssOrAtomXml(xmlText: string, sourceTitle?: string): RssFeedItem[] {
  if (typeof DOMParser === 'undefined' || !xmlText.trim()) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) return [];

  const items: RssFeedItem[] = [];
  const rssItems = Array.from(doc.querySelectorAll('item'));
  if (rssItems.length > 0) {
    const channelTitle =
      sourceTitle || doc.querySelector('channel > title')?.textContent?.trim() || '';
    for (const node of rssItems.slice(0, 12)) {
      const title = node.querySelector('title')?.textContent?.trim() || '';
      const rawLink = node.querySelector('link')?.textContent?.trim() || '';
      const pubDate = node.querySelector('pubDate')?.textContent?.trim();
      if (title && isSafeHttpLikeUrl(rawLink)) {
        items.push({ title, link: rawLink, pubDate, source: channelTitle || undefined });
      }
    }
    return items;
  }

  const atomEntries = Array.from(doc.querySelectorAll('entry'));
  const feedTitle = sourceTitle || doc.querySelector('feed > title')?.textContent?.trim() || '';
  for (const entry of atomEntries.slice(0, 12)) {
    const title = entry.querySelector('title')?.textContent?.trim() || '';
    const linkEl =
      entry.querySelector('link[rel="alternate"]') || entry.querySelector('link[href]');
    const rawLink = linkEl?.getAttribute('href')?.trim() || '';
    const pubDate =
      entry.querySelector('updated')?.textContent?.trim() ||
      entry.querySelector('published')?.textContent?.trim();
    if (title && isSafeHttpLikeUrl(rawLink)) {
      items.push({ title, link: rawLink, pubDate, source: feedTitle || undefined });
    }
  }
  return items;
}

function formatHotScore(rawScore: string | number | undefined): string {
  const score = typeof rawScore === 'number' ? rawScore : Number(rawScore);
  if (!Number.isFinite(score) || score <= 0) return '';
  if (score >= 10000) {
    return `${Math.round(score / 10000)}万`;
  }
  return String(Math.round(score));
}

export async function fetchRssFeed(
  feedUrl: string,
  options?: { requestPermissionIfNeeded?: boolean }
): Promise<{ items: RssFeedItem[]; error?: 'invalid_url' | 'permission_denied' | 'fetch_failed' }> {
  if (!isSafeHttpLikeUrl(feedUrl)) {
    return { items: [], error: 'invalid_url' };
  }

  if (isExtensionEnv()) {
    if (options?.requestPermissionIfNeeded) {
      const granted = await requestHostOriginPermission(feedUrl);
      if (!granted) {
        return { items: [], error: 'permission_denied' };
      }
    } else {
      const granted = await hasHostOriginPermission(feedUrl);
      if (!granted) {
        return { items: [], error: 'permission_denied' };
      }
    }
  }

  try {
    const res = await fetchWithTimeout(feedUrl, { credentials: 'omit' }, 10_000);
    if (!res.ok) {
      return { items: [], error: 'fetch_failed' };
    }
    const text = await readResponseTextWithLimit(res, 2 * 1024 * 1024);

    if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
      const parsed = JSON.parse(text) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'data' in parsed &&
        (parsed as { data?: { cards?: unknown } }).data &&
        Array.isArray((parsed as { data: { cards?: unknown } }).data.cards)
      ) {
        const cards = (
          parsed as {
            data: {
              cards: Array<{
                content?: Array<{
                  word?: string;
                  url?: string;
                  hotScore?: string | number;
                  content?: Array<{ word?: string; url?: string; hotScore?: string | number }>;
                }>;
              }>;
            };
          }
        ).data.cards;
        const firstContent = cards[0]?.content;
        const entries =
          Array.isArray(firstContent) && firstContent[0] && Array.isArray(firstContent[0].content)
            ? firstContent[0].content
            : firstContent;
        if (Array.isArray(entries)) {
          const items: RssFeedItem[] = [];
          for (const entry of entries.slice(0, 12)) {
            const title = typeof entry.word === 'string' ? entry.word.trim() : '';
            const link = typeof entry.url === 'string' ? entry.url.trim() : '';
            if (title && isSafeHttpLikeUrl(link)) {
              items.push({
                title,
                link,
                source: formatHotScore(entry.hotScore) || '百度热搜',
              });
            }
          }
          if (items.length > 0) {
            return { items };
          }
        }
      }

      if (
        parsed &&
        typeof parsed === 'object' &&
        'hits' in parsed &&
        Array.isArray((parsed as { hits: unknown[] }).hits)
      ) {
        const hits = (parsed as { hits: Array<{ title?: string; url?: string; objectID?: string; created_at?: string }> }).hits;
        const items: RssFeedItem[] = [];
        for (const h of hits.slice(0, 12)) {
          const link = h.url && isSafeHttpLikeUrl(h.url)
            ? h.url
            : h.objectID
            ? `https://news.ycombinator.com/item?id=${h.objectID}`
            : '';
          if (h.title && link) {
            items.push({
              title: h.title,
              link,
              pubDate: h.created_at,
              source: 'Hacker News',
            });
          }
        }
        return { items };
      }

      if (Array.isArray(parsed)) {
        const items: RssFeedItem[] = [];
        for (const topic of parsed.slice(0, 12) as Array<{ title?: string; url?: string }>) {
          if (topic.title && topic.url && isSafeHttpLikeUrl(topic.url)) {
            items.push({ title: topic.title, link: topic.url, source: 'V2EX' });
          }
        }
        return { items };
      }
    }

    const xmlItems = parseRssOrAtomXml(text);
    return xmlItems.length > 0 ? { items: xmlItems } : { items: [], error: 'fetch_failed' };
  } catch {
    return { items: [], error: 'fetch_failed' };
  }
}
