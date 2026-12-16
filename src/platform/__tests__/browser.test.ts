import { afterEach, describe, expect, it } from 'vitest';
import {
  buildFolderOrBookmarkPayload,
  collectExistingBookmarkUrlSet,
  collectExistingBookmarks,
  flattenBookmarkTree,
  getBrowserBookmarkTree,
  getOriginMatchPattern,
  getSafeFaviconUrl,
  isSafeHttpLikeUrl,
  normalizeUrlForCompare,
  parseBookmarksHtml,
  queryBrowserHistory,
  queryBrowserTabs,
  toBookmarkData,
} from '../browser';
import type { DockItem, Screen } from '../../types';

const originalDOMParser = globalThis.DOMParser;
const originalChrome = (globalThis as { chrome?: unknown }).chrome;

afterEach(() => {
  if (originalDOMParser === undefined) {
    delete (globalThis as { DOMParser?: unknown }).DOMParser;
  } else {
    globalThis.DOMParser = originalDOMParser;
  }
  if (originalChrome === undefined) {
    delete (globalThis as { chrome?: unknown }).chrome;
  } else {
    (globalThis as { chrome?: unknown }).chrome = originalChrome;
  }
});

describe('browser url safety & normalization', () => {
  it('filters unsafe schemes and allows safe http/https URLs', () => {
    expect(isSafeHttpLikeUrl('https://Example.COM/path')).toBe(true);
    expect(isSafeHttpLikeUrl('http://localhost:3000/app')).toBe(true);
    expect(isSafeHttpLikeUrl('http://127.0.0.1:8080')).toBe(true);
    expect(isSafeHttpLikeUrl('github.com/openai')).toBe(true);

    expect(isSafeHttpLikeUrl('')).toBe(false);
    expect(isSafeHttpLikeUrl('   ')).toBe(false);
    expect(isSafeHttpLikeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpLikeUrl('JAVASCRIPT:void(0)')).toBe(false);
    expect(isSafeHttpLikeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpLikeUrl('about:blank')).toBe(false);
    expect(isSafeHttpLikeUrl('chrome://settings')).toBe(false);
    expect(isSafeHttpLikeUrl('chrome-extension://abcdef/index.html')).toBe(false);
    expect(isSafeHttpLikeUrl('edge://newtab')).toBe(false);
    expect(isSafeHttpLikeUrl('file:///C:/test.html')).toBe(false);
  });

  it('normalizes URLs consistently for deduplication', () => {
    expect(normalizeUrlForCompare('https://GitHub.com/OpenAI/')).toBe(
      'https://github.com/OpenAI'
    );
    expect(normalizeUrlForCompare('https://github.com/OpenAI')).toBe(
      'https://github.com/OpenAI'
    );
    expect(normalizeUrlForCompare('https://EXAMPLE.com/')).toBe('https://example.com/');
    expect(normalizeUrlForCompare('https://example.com')).toBe('https://example.com/');
    expect(normalizeUrlForCompare('https://example.com:443/docs/?a=1#top')).toBe(
      'https://example.com/docs?a=1#top'
    );
    expect(normalizeUrlForCompare('javascript:alert(1)')).toBe('');
  });

  it('generates offline _favicon URL when extension favicon is enabled', () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: {
        id: 'test-ext-id',
        getURL: (path: string) => `chrome-extension://test-ext-id${path}`,
      },
    };

    expect(
      getSafeFaviconUrl('https://github.com/explore', {
        useExtensionFavicon: true,
        size: 64,
      })
    ).toBe(
      'chrome-extension://test-ext-id/_favicon/?pageUrl=https%3A%2F%2Fgithub.com%2Fexplore&size=64'
    );
    expect(getSafeFaviconUrl('javascript:alert(1)', { useExtensionFavicon: true })).toBe('');
  });
});

describe('deep bookmark deduplication across screens, folders, and dock', () => {
  const screens: Screen[] = [
    {
      id: 'screen-1',
      name: 'Screen 1',
      layout: [
        {
          id: 'w-clock',
          position: { x: 0, y: 0, w: 2, h: 1 },
          data: { type: 'clock', viewType: 'digital-1' },
        },
        {
          id: 'b-root',
          position: { x: 2, y: 0, w: 1, h: 1 },
          data: {
            type: 'bookmark',
            title: 'GitHub',
            url: 'https://GitHub.com/',
            background: '#111111',
            previewType: 'icon',
          },
        },
        {
          id: 'f-screen',
          position: { x: 3, y: 0, w: 1, h: 1 },
          data: {
            type: 'folder',
            title: 'Dev',
            items: [
              {
                id: 'f-bm-1',
                data: {
                  type: 'bookmark',
                  title: 'MDN',
                  url: 'https://developer.mozilla.org/zh-CN/',
                  background: '#222222',
                  previewType: 'icon',
                },
              },
            ],
          },
        },
      ],
    },
  ];

  const dock: DockItem[] = [
    {
      id: 'd-bm',
      data: {
        type: 'bookmark',
        title: 'Bing',
        url: 'https://www.bing.com',
        background: '#333333',
        previewType: 'icon',
      },
    },
    {
      id: 'd-folder',
      data: {
        type: 'folder',
        title: 'Dock Folder',
        items: [
          {
            id: 'd-f-bm',
            data: {
              type: 'bookmark',
              title: 'V2EX',
              url: 'https://v2ex.com/',
              background: '#444444',
              previewType: 'icon',
            },
          },
        ],
      },
    },
  ];

  it('collects normalized URLs from root, nested folders, and dock', () => {
    const set = collectExistingBookmarkUrlSet(screens, dock);
    expect(set.has(normalizeUrlForCompare('https://github.com'))).toBe(true);
    expect(set.has(normalizeUrlForCompare('https://developer.mozilla.org/zh-CN'))).toBe(true);
    expect(set.has(normalizeUrlForCompare('https://www.bing.com/'))).toBe(true);
    expect(set.has(normalizeUrlForCompare('https://v2ex.com'))).toBe(true);
    expect(set.has(normalizeUrlForCompare('https://not-added.example.com'))).toBe(false);
  });

  it('collects flattened desktop bookmarks without duplicates', () => {
    const list = collectExistingBookmarks(screens, dock);
    expect(list).toHaveLength(4);
    expect(list.map((i) => i.title)).toEqual(['GitHub', 'MDN', 'Bing', 'V2EX']);
  });
});

describe('bookmarks.html parser & tree flattening', () => {
  const sampleHtml = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
  <META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
  <TITLE>Bookmarks</TITLE>
  <H1>Bookmarks</H1>
  <DL><p>
      <DT><H3 ADD_DATE="1700000000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks Bar</H3>
      <DL><p>
          <DT><A HREF="https://github.com/">GitHub &amp; Code</A>
          <DT><A HREF="javascript:alert(1)">Bad Link</A>
          <DT><H3>Frontend</H3>
          <DL><p>
              <DT><A HREF="https://react.dev/learn">React Docs</A>
              <DT><A HREF="chrome://extensions">Chrome Ext</A>
          </DL><p>
      </DL><p>
      <DT><H3>Reading</H3>
      <DL><p>
          <DT><A HREF="https://news.ycombinator.com/">Hacker News</A>
      </DL><p>
  </DL><p>`;

  it('parses nested Netscape bookmarks HTML and filters unsafe URLs', () => {
    const tree = parseBookmarksHtml(sampleHtml);
    expect(tree).toHaveLength(2);
    expect(tree[0].title).toBe('Bookmarks Bar');
    expect(tree[0].children).toHaveLength(2);
    expect(tree[0].children?.[0].title).toBe('GitHub & Code');
    expect(tree[0].children?.[0].url).toBe('https://github.com/');
    expect(tree[0].children?.[1].title).toBe('Frontend');
    expect(tree[0].children?.[1].children).toHaveLength(1);
    expect(tree[0].children?.[1].children?.[0].url).toBe('https://react.dev/learn');
    expect(tree[1].title).toBe('Reading');
    expect(tree[1].children?.[0].url).toBe('https://news.ycombinator.com/');
  });

  it('uses DOMParser traversal when DOMParser is available', () => {
    interface FakeEl {
      tagName: string;
      textContent: string;
      attrs: Record<string, string>;
      children: FakeEl[];
      getAttribute: (name: string) => string | null;
    }
    const makeEl = (
      tagName: string,
      attrs: Record<string, string> = {},
      textContent = '',
      children: FakeEl[] = []
    ): FakeEl => ({
      tagName,
      textContent,
      attrs,
      children,
      getAttribute: (name: string) => attrs[name] ?? attrs[name.toLowerCase()] ?? null,
    });

    const rootDl = makeEl('DL', {}, '', [
      makeEl('DT', {}, '', [
        makeEl('H3', {}, 'Toolbar'),
        makeEl('DL', {}, '', [
          makeEl('DT', {}, '', [makeEl('A', { HREF: 'https://example.com' }, 'Example')]),
          makeEl('DT', {}, '', [makeEl('A', { HREF: 'data:text/plain,bad' }, 'Unsafe')]),
        ]),
      ]),
    ]);

    class MockDOMParser {
      parseFromString() {
        return {
          querySelector: (selector: string) => (selector === 'dl' ? rootDl : null),
        };
      }
    }

    globalThis.DOMParser = MockDOMParser as unknown as typeof DOMParser;
    const tree = parseBookmarksHtml('<DL><DT><H3>Toolbar</H3></DL>');
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('Toolbar');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children?.[0].url).toBe('https://example.com');
  });

  it('returns empty array on blank or invalid HTML', () => {
    expect(parseBookmarksHtml('')).toEqual([]);
    expect(parseBookmarksHtml('<html><body>hello</body></html>')).toEqual([]);
  });

  it('flattens bookmark tree with folder paths', () => {
    const tree = parseBookmarksHtml(sampleHtml);
    const flat = flattenBookmarkTree(tree);
    expect(flat).toHaveLength(3);
    expect(flat[0].folderPath).toEqual(['Bookmarks Bar']);
    expect(flat[1].folderPath).toEqual(['Bookmarks Bar', 'Frontend']);
    expect(flat[2].folderPath).toEqual(['Reading']);
  });
});

describe('folder payload construction boundaries (>=2 folder, ===1 bookmark, 0 null)', () => {
  it('returns null when 0 valid URLs exist', () => {
    expect(buildFolderOrBookmarkPayload('Empty', [])).toBeNull();
    expect(
      buildFolderOrBookmarkPayload('Unsafe Only', [
        { title: 'XSS', url: 'javascript:alert(1)' },
        { title: 'Blank', url: 'about:blank' },
      ])
    ).toBeNull();
  });

  it('degrades to a single BookmarkData when valid unique count is 1', () => {
    const payload = buildFolderOrBookmarkPayload('Single', [
      { title: 'GitHub', url: 'https://github.com/' },
      { title: 'GitHub Dup', url: 'https://GITHUB.com' },
      { title: 'Unsafe', url: 'chrome://settings' },
    ]);
    expect(payload).not.toBeNull();
    expect(payload?.type).toBe('bookmark');
    if (payload?.type === 'bookmark') {
      expect(payload.title).toBe('GitHub');
      expect(payload.url).toBe('https://github.com/');
    }
  });

  it('builds FolderData when valid unique count >= 2', () => {
    const payload = buildFolderOrBookmarkPayload('  Work Tools  ', [
      { title: 'GitHub', url: 'https://github.com' },
      { title: 'Linear', url: 'https://linear.app' },
      { title: 'Linear Dup', url: 'https://linear.app/' },
    ]);
    expect(payload).not.toBeNull();
    expect(payload?.type).toBe('folder');
    if (payload?.type === 'folder') {
      expect(payload.title).toBe('Work Tools');
      expect(payload.items).toHaveLength(2);
      expect(payload.items[0].data.url).toBe('https://github.com');
      expect(payload.items[1].data.url).toBe('https://linear.app');
    }
  });

  it('creates fallback title from hostname when bookmark title is empty', () => {
    const bm = toBookmarkData({ title: '  ', url: 'https://www.typescriptlang.org/docs' });
    expect(bm.title).toBe('typescriptlang.org');
    expect(bm.url).toBe('https://www.typescriptlang.org/docs');
    expect(bm.previewType).toBe('icon');
  });
});

describe('bookmarks.html edge cases (nested anonymous DL, closed DT with P/DD, entities)', () => {
  it('keeps parent folder stack balanced when anonymous DL wrappers appear in fallback parser', () => {
    const nestedAnonymousDlHtml = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <DL>
      <DT><H3>Work</H3>
      <DL>
        <DT><DL><DT><A HREF="https://a.example.com/">Item &apos;A&apos;</A></DL>
        <DT><A HREF="https://b.example.com/">Item &#x27;B&#x27;</A>
      </DL>
    </DL>`;

    const tree = parseBookmarksHtml(nestedAnonymousDlHtml);
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('Work');
    expect(tree[0].children).toHaveLength(2);
    expect(tree[0].children?.[0].title).toBe("Item 'A'");
    expect(tree[0].children?.[1].title).toBe("Item 'B'");
  });

  it('links sibling DL after closed DT even with intervening P/DD elements in DOMParser', () => {
    interface FakeEl {
      tagName: string;
      textContent: string;
      attrs: Record<string, string>;
      children: FakeEl[];
      getAttribute: (name: string) => string | null;
    }
    const makeEl = (
      tagName: string,
      attrs: Record<string, string> = {},
      textContent = '',
      children: FakeEl[] = []
    ): FakeEl => ({
      tagName,
      textContent,
      attrs,
      children,
      getAttribute: (name: string) => attrs[name] ?? attrs[name.toLowerCase()] ?? null,
    });

    const rootDl = makeEl('DL', {}, '', [
      makeEl('DT', {}, '', [makeEl('H3', {}, 'Docs')]),
      makeEl('P', {}, ''),
      makeEl('DD', {}, 'Folder description'),
      makeEl('DL', {}, '', [
        makeEl('DT', {}, '', [makeEl('A', { HREF: 'https://vitest.dev' }, 'Vitest')]),
      ]),
    ]);

    class MockDOMParser {
      parseFromString() {
        return {
          querySelector: (selector: string) => (selector === 'dl' ? rootDl : null),
        };
      }
    }

    globalThis.DOMParser = MockDOMParser as unknown as typeof DOMParser;
    const tree = parseBookmarksHtml('<DL></DL>');
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('Docs');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children?.[0].url).toBe('https://vitest.dev');
  });
});

describe('chrome tabs & history queries with safety filtering', () => {
  it('filters unsafe tab URLs and favIconUrls', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { id: 'ext-1', getURL: (p: string) => `chrome-extension://ext-1${p}` },
      tabs: {
        query: async () => [
          { id: 1, windowId: 10, title: 'Extensions', url: 'chrome://extensions' },
          { id: 2, windowId: 10, title: 'TabOS', url: 'chrome-extension://ext-1/index.html' },
          {
            id: 3,
            windowId: 10,
            title: 'GitHub',
            url: 'https://github.com/',
            favIconUrl: 'data:image/png;base64,abc',
          },
          {
            id: 4,
            windowId: 11,
            title: '',
            url: 'https://www.react.dev/learn',
            favIconUrl: 'https://react.dev/favicon.ico',
          },
        ],
      },
    };

    const tabs = await queryBrowserTabs('all');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toMatchObject({
      id: 3,
      title: 'GitHub',
      url: 'https://github.com/',
      favIconUrl: undefined,
    });
    expect(tabs[1]).toMatchObject({
      id: 4,
      title: 'react.dev',
      url: 'https://www.react.dev/learn',
      favIconUrl: 'https://react.dev/favicon.ico',
    });
  });

  it('filters unsafe history URLs and sorts by frequency or recency', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { id: 'ext-1', getURL: (p: string) => `chrome-extension://ext-1${p}` },
      history: {
        search: async () => [
          { id: '1', title: 'Blank', url: 'about:blank', lastVisitTime: 3000, visitCount: 5 },
          { id: '2', title: 'Recent Once', url: 'https://recent.example.com', lastVisitTime: 2000, visitCount: 1 },
          { id: '3', title: 'Frequent Old', url: 'https://frequent.example.com', lastVisitTime: 1000, visitCount: 25 },
        ],
      },
    };

    const byRecent = await queryBrowserHistory({ sortBy: 'recent' });
    expect(byRecent.map((h) => h.id)).toEqual(['2', '3']);

    const byFrequent = await queryBrowserHistory({ sortBy: 'frequent' });
    expect(byFrequent.map((h) => h.id)).toEqual(['3', '2']);
  });

  it('unwraps unnamed root node and filters unsafe bookmark tree entries', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { id: 'ext-1', getURL: (p: string) => `chrome-extension://ext-1${p}` },
      bookmarks: {
        getTree: async () => [
          {
            id: '0',
            title: '',
            children: [
              {
                id: '1',
                title: 'Bookmarks Bar',
                children: [
                  { id: '11', title: 'Bad', url: 'javascript:alert(1)' },
                  { id: '12', title: '', url: 'https://www.vite.dev/' },
                ],
              },
            ],
          },
        ],
      },
    };

    const tree = await getBrowserBookmarkTree();
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('Bookmarks Bar');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children?.[0].title).toBe('vite.dev');
  });

  it('handles out-of-range numeric HTML entities safely without throwing', () => {
    const html = `<DL><DT><A HREF="https://safe.example.com/">Title &#99999999; &amp; &#x110000;</A></DL>`;
    const tree = parseBookmarksHtml(html);
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('Title &#99999999; & &#x110000;');
  });

  it('builds optional host permission origin match pattern safely', () => {
    expect(getOriginMatchPattern('https://example.com/docs/page')).toBe('https://example.com/*');
    expect(getOriginMatchPattern('github.com/trending')).toBe('https://github.com/*');
    expect(getOriginMatchPattern('http://localhost:5173/test')).toBe('http://localhost:5173/*');
    expect(getOriginMatchPattern('chrome://extensions')).toBeNull();
    expect(getOriginMatchPattern('javascript:alert(1)')).toBeNull();
  });
});
