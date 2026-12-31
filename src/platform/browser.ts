import type {
  BookmarkData,
  DockItem,
  FolderData,
  Screen,
  SearchCategory,
  SearchEngine,
} from '../types';
import { getRandomBookmarkColor } from '../data/presets';

export type BrowserPermissionName =
  | 'history'
  | 'bookmarks'
  | 'favicon'
  | 'downloads'
  | 'downloads.open'
  | 'system.cpu'
  | 'system.memory'
  | 'system.storage';
export type HistoryTimeRange = 'today' | 'yesterday' | 'week' | 'all';
export type HistorySortBy = 'recent' | 'frequent';

export interface BrowserDownloadEntry {
  id: number;
  filename: string;
  url: string;
  state: 'in_progress' | 'interrupted' | 'complete';
  bytesReceived: number;
  totalBytes: number;
  startTime: string;
  exists?: boolean;
}

export interface BrowserTabEntry {
  id?: number;
  windowId?: number;
  title: string;
  url: string;
  favIconUrl?: string;
  active?: boolean;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  lastVisitTime: number;
  visitCount: number;
}

export interface BookmarkTreeNode {
  id: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: BookmarkTreeNode[];
}

export interface FlattenedBookmarkEntry {
  id: string;
  title: string;
  url: string;
  dateAdded?: number;
  folderPath: string[];
}

export interface DesktopBookmarkEntry {
  id: string;
  title: string;
  url: string;
  icon?: string;
  background: string;
}

export interface BookmarkEntryInput {
  title?: string;
  url: string;
  icon?: string;
  background?: string;
}

export function isExtensionEnv(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.runtime?.id;
}

function createLocalUid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) || /^about:/i.test(trimmed)) {
    return trimmed;
  }
  if (/^localhost(:\d+)?(\/|$)/i.test(trimmed) || /^127\.0\.0\.1(:\d+)?(\/|$)/.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function isValidUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(normalizeUrl(trimmed));
    if (parsed.protocol === 'about:' || parsed.protocol === 'chrome:' || parsed.protocol === 'edge:') {
      return true;
    }
    return (
      !!parsed.hostname &&
      (parsed.hostname.includes('.') ||
        parsed.hostname === 'localhost' ||
        /^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname))
    );
  } catch {
    return false;
  }
}

export function isSafeHttpLikeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  let parsed: URL;
  try {
    parsed = new URL(hasExplicitScheme ? trimmed : normalizeUrl(trimmed));
  } catch {
    return false;
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    return false;
  }

  if (isExtensionEnv() && chrome.runtime?.getURL) {
    const extBase = chrome.runtime.getURL('');
    if (extBase && parsed.href.startsWith(extBase)) {
      return false;
    }
  }

  const host = parsed.hostname;
  return (
    !!host &&
    (host.includes('.') || host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host))
  );
}

export function normalizeUrlForCompare(raw: string): string {
  if (!isSafeHttpLikeUrl(raw)) return '';
  try {
    const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw.trim());
    const parsed = new URL(hasExplicitScheme ? raw.trim() : normalizeUrl(raw));
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port ? `:${parsed.port}` : '';
    const pathname =
      parsed.pathname.length > 1
        ? parsed.pathname.replace(/\/+$/, '') || '/'
        : parsed.pathname || '/';
    return `${protocol}//${host}${port}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '';
  }
}

export function formatDisplayDomain(raw: string): string {
  try {
    const parsed = new URL(normalizeUrl(raw));
    return parsed.hostname.replace(/^www\./i, '') || raw;
  } catch {
    return raw;
  }
}

const BUILTIN_BOOKMARK_SVG_RE = /^(?:\.\/|\/)?static\/images\/bookmarks\/[^?#]+\.svg(?:[?#].*)?$/i;

/**
 * 判断图标路径是否为自带全幅不透明底色的内置 SVG 资产。
 */
export function isFullBleedSvgIcon(icon?: string | null): boolean {
  return typeof icon === 'string' && BUILTIN_BOOKMARK_SVG_RE.test(icon.trim());
}

export function getFaviconUrl(url: string): string {
  try {
    const parsed = new URL(normalizeUrl(url));
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=128`;
  } catch {
    return '';
  }
}

export function getSafeFaviconUrl(
  url: string,
  options?: { useExtensionFavicon?: boolean; size?: number }
): string {
  if (!isSafeHttpLikeUrl(url)) return '';
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url.trim());
  const normalized = hasExplicitScheme ? url.trim() : normalizeUrl(url);
  if (options?.useExtensionFavicon && isExtensionEnv() && chrome.runtime?.getURL) {
    const size = options.size ?? 64;
    return chrome.runtime.getURL(
      `/_favicon/?pageUrl=${encodeURIComponent(normalized)}&size=${size}`
    );
  }
  return getFaviconUrl(normalized);
}

export function collectExistingBookmarkUrlSet(
  screens: Screen[],
  dock: DockItem[]
): Set<string> {
  const urls = new Set<string>();
  const addUrl = (raw: string) => {
    const normalized = normalizeUrlForCompare(raw);
    if (normalized) urls.add(normalized);
  };

  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'bookmark') {
        addUrl(item.data.url);
      } else if (item.data.type === 'folder') {
        for (const sub of item.data.items) {
          addUrl(sub.data.url);
        }
      }
    }
  }

  for (const dockItem of dock) {
    if (dockItem.data.type === 'bookmark') {
      addUrl(dockItem.data.url);
    } else if (dockItem.data.type === 'folder') {
      for (const sub of dockItem.data.items) {
        addUrl(sub.data.url);
      }
    }
  }

  return urls;
}

export function collectExistingBookmarks(
  screens: Screen[],
  dock: DockItem[]
): DesktopBookmarkEntry[] {
  const result: DesktopBookmarkEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (id: string, bm: BookmarkData) => {
    const key = normalizeUrlForCompare(bm.url);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push({
      id,
      title: bm.title || formatDisplayDomain(bm.url),
      url: bm.url,
      icon: bm.icon,
      background: bm.background,
    });
  };

  for (const screen of screens) {
    for (const item of screen.layout) {
      if (item.data.type === 'bookmark') {
        pushEntry(item.id, item.data);
      } else if (item.data.type === 'folder') {
        for (const sub of item.data.items) {
          pushEntry(sub.id, sub.data);
        }
      }
    }
  }

  for (const dockItem of dock) {
    if (dockItem.data.type === 'bookmark') {
      pushEntry(dockItem.id, dockItem.data);
    } else if (dockItem.data.type === 'folder') {
      for (const sub of dockItem.data.items) {
        pushEntry(sub.id, sub.data);
      }
    }
  }

  return result;
}

export function toBookmarkData(input: BookmarkEntryInput): BookmarkData {
  const trimmed = input.url.trim();
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const normalized = hasExplicitScheme ? trimmed : normalizeUrl(trimmed);
  const fallbackTitle = (input.title || '').trim() || formatDisplayDomain(normalized) || normalized;
  return {
    type: 'bookmark',
    title: fallbackTitle,
    url: normalized,
    background: input.background || getRandomBookmarkColor(),
    iconBg: '#ffffff',
    previewType: 'icon',
    ...(input.icon ? { icon: input.icon } : {}),
  };
}

export function buildFolderOrBookmarkPayload(
  title: string,
  entries: BookmarkEntryInput[]
): FolderData | BookmarkData | null {
  const uniqueEntries: BookmarkEntryInput[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (!isSafeHttpLikeUrl(entry.url)) continue;
    const key = normalizeUrlForCompare(entry.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueEntries.push(entry);
  }

  if (uniqueEntries.length === 0) return null;
  if (uniqueEntries.length === 1) {
    return toBookmarkData(uniqueEntries[0]);
  }

  return {
    type: 'folder',
    title: title.trim() || 'New Folder',
    items: uniqueEntries.map((entry) => ({
      id: createLocalUid('bm'),
      data: toBookmarkData(entry),
    })),
  };
}

export async function hasOptionalPermissions(
  permissions: BrowserPermissionName[]
): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.permissions?.contains) {
    return false;
  }
  try {
    return await chrome.permissions.contains({
      // @types/chrome 0.0.305 的 ManifestPermissions 联合类型遗漏了 downloads.open
      permissions: permissions as chrome.runtime.ManifestPermissions[],
    });
  } catch {
    return false;
  }
}

export async function requestOptionalPermissions(
  permissions: BrowserPermissionName[]
): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.permissions?.request || permissions.length === 0) {
    return false;
  }
  try {
    return await chrome.permissions.request({
      permissions: permissions as chrome.runtime.ManifestPermissions[],
    });
  } catch (err) {
    console.warn('[TabOS] Optional permission request failed:', permissions, err);
    if (permissions.length > 1) {
      const primary = permissions[0];
      try {
        return await chrome.permissions.request({
          permissions: [primary as chrome.runtime.ManifestPermissions],
        });
      } catch (fallbackErr) {
        console.warn('[TabOS] Fallback permission request failed:', [primary], fallbackErr);
      }
    }
    return false;
  }
}

export async function queryBrowserTabs(
  scope: 'current' | 'all' = 'all'
): Promise<BrowserTabEntry[]> {
  if (!isExtensionEnv() || !chrome.tabs?.query) {
    return [];
  }
  try {
    const tabs = await chrome.tabs.query(scope === 'current' ? { currentWindow: true } : {});
    return tabs
      .filter((tab): tab is chrome.tabs.Tab & { url: string } => {
        return typeof tab.url === 'string' && isSafeHttpLikeUrl(tab.url);
      })
      .map((tab) => ({
        id: tab.id,
        windowId: tab.windowId,
        title: (tab.title || '').trim() || formatDisplayDomain(tab.url),
        url: tab.url,
        favIconUrl:
          tab.favIconUrl && isSafeHttpLikeUrl(tab.favIconUrl) ? tab.favIconUrl : undefined,
        active: tab.active,
      }));
  } catch {
    return [];
  }
}

export async function activateBrowserTab(tabId: number, windowId?: number): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.tabs?.update) {
    return false;
  }
  try {
    await chrome.tabs.update(tabId, { active: true });
    if (windowId !== undefined && chrome.windows?.update) {
      await chrome.windows.update(windowId, { focused: true }).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export async function closeBrowserTab(tabId: number): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.tabs?.remove) {
    return false;
  }
  try {
    await chrome.tabs.remove(tabId);
    return true;
  } catch {
    return false;
  }
}

export async function queryBrowserDownloads(limit = 16): Promise<BrowserDownloadEntry[]> {
  if (!isExtensionEnv() || !chrome.downloads?.search) {
    return [];
  }
  try {
    const items = await chrome.downloads.search({
      orderBy: ['-startTime'],
      limit: Math.max(limit * 3, 50),
    });
    return items
      .filter((item) => item.exists !== false)
      .slice(0, limit)
      .map((item) => {
        const normalizedPath = (item.filename || '').replace(/\\/g, '/');
        const baseName = normalizedPath.split('/').filter(Boolean).pop() || item.url || 'download';
        const state =
          item.state === 'complete' || item.state === 'interrupted' ? item.state : 'in_progress';
        return {
          id: item.id,
          filename: baseName,
          url: item.url || '',
          state,
          bytesReceived: item.bytesReceived ?? 0,
          totalBytes: item.totalBytes ?? 0,
          startTime: item.startTime || '',
          exists: item.exists,
        };
      });
  } catch {
    return [];
  }
}

export async function openDownloadedItem(
  downloadId: number,
  action: 'open' | 'show'
): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.downloads) {
    return false;
  }
  try {
    if (action === 'show' && chrome.downloads.show) {
      chrome.downloads.show(downloadId);
      return true;
    }
    if (action === 'open' && chrome.downloads.open) {
      const canOpen = await hasOptionalPermissions(['downloads.open']);
      if (!canOpen) {
        if (chrome.downloads.show) {
          chrome.downloads.show(downloadId);
          return true;
        }
        return false;
      }
      await chrome.downloads.open(downloadId);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function getHistoryTimeBounds(range: HistoryTimeRange): { startTime: number; endTime?: number } {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  switch (range) {
    case 'today':
      return { startTime: startOfToday };
    case 'yesterday':
      return {
        startTime: startOfToday - 24 * 60 * 60 * 1000,
        endTime: startOfToday,
      };
    case 'week':
      return { startTime: Date.now() - 7 * 24 * 60 * 60 * 1000 };
    case 'all':
    default:
      return { startTime: 0 };
  }
}

export async function queryBrowserHistory(options: {
  query?: string;
  range?: HistoryTimeRange;
  sortBy?: HistorySortBy;
  maxResults?: number;
  startTime?: number;
  endTime?: number;
} = {}): Promise<BrowserHistoryEntry[]> {
  if (!isExtensionEnv() || !chrome.history?.search) {
    return [];
  }
  const {
    query = '',
    range = 'week',
    sortBy = 'recent',
    maxResults = 150,
    startTime: customStartTime,
    endTime: customEndTime,
  } = options;
  const bounds = getHistoryTimeBounds(range);
  const startTime = customStartTime ?? bounds.startTime;
  const endTime = customEndTime ?? bounds.endTime;
  try {
    const items = await chrome.history.search({
      text: query.trim(),
      startTime,
      ...(endTime !== undefined ? { endTime } : {}),
      maxResults,
    });
    const filtered = items
      .filter((item): item is chrome.history.HistoryItem & { url: string } => {
        return typeof item.url === 'string' && isSafeHttpLikeUrl(item.url);
      })
      .map((item) => ({
        id: item.id,
        title: (item.title || '').trim() || formatDisplayDomain(item.url),
        url: item.url,
        lastVisitTime: item.lastVisitTime ?? 0,
        visitCount: item.visitCount ?? 1,
      }));

    filtered.sort((a, b) => {
      if (sortBy === 'frequent') {
        if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
        return b.lastVisitTime - a.lastVisitTime;
      }
      return b.lastVisitTime - a.lastVisitTime;
    });

    return filtered;
  } catch {
    return [];
  }
}

function sanitizeChromeBookmarkNodes(
  nodes: chrome.bookmarks.BookmarkTreeNode[]
): BookmarkTreeNode[] {
  const result: BookmarkTreeNode[] = [];
  for (const node of nodes) {
    if (node.children) {
      result.push({
        id: node.id,
        title: node.title || '',
        dateAdded: node.dateAdded,
        children: sanitizeChromeBookmarkNodes(node.children),
      });
    } else if (node.url && isSafeHttpLikeUrl(node.url)) {
      result.push({
        id: node.id,
        title: (node.title || '').trim() || formatDisplayDomain(node.url),
        url: node.url,
        dateAdded: node.dateAdded,
      });
    }
  }
  return result;
}

function unwrapUnnamedRootNodes(nodes: BookmarkTreeNode[]): BookmarkTreeNode[] {
  if (nodes.length === 1 && nodes[0].children && !nodes[0].title.trim()) {
    return nodes[0].children;
  }
  return nodes;
}

export async function getBrowserBookmarkTree(): Promise<BookmarkTreeNode[]> {
  if (!isExtensionEnv() || !chrome.bookmarks?.getTree) {
    return [];
  }
  try {
    const tree = await chrome.bookmarks.getTree();
    return unwrapUnnamedRootNodes(sanitizeChromeBookmarkNodes(tree));
  } catch {
    return [];
  }
}

export function flattenBookmarkTree(
  nodes: BookmarkTreeNode[],
  parentPath: string[] = []
): FlattenedBookmarkEntry[] {
  const result: FlattenedBookmarkEntry[] = [];
  for (const node of nodes) {
    if (node.url) {
      if (isSafeHttpLikeUrl(node.url)) {
        result.push({
          id: node.id,
          title: node.title || formatDisplayDomain(node.url),
          url: node.url,
          dateAdded: node.dateAdded,
          folderPath: parentPath,
        });
      }
    } else if (node.children) {
      const nextPath = node.title.trim() ? [...parentPath, node.title.trim()] : parentPath;
      result.push(...flattenBookmarkTree(node.children, nextPath));
    }
  }
  return result;
}

function parseDlElement(dl: Element, counter: { value: number }): BookmarkTreeNode[] {
  const nodes: BookmarkTreeNode[] = [];
  const children = Array.from(dl.children);

  for (let i = 0; i < children.length; i += 1) {
    const el = children[i];
    const tag = el.tagName.toUpperCase();

    if (tag === 'DT') {
      const directChildren = Array.from(el.children);
      const heading = directChildren.find((c) => c.tagName.toUpperCase() === 'H3');
      const anchor = directChildren.find((c) => c.tagName.toUpperCase() === 'A');

      if (heading) {
        let nestedDl = directChildren.find((c) => c.tagName.toUpperCase() === 'DL');
        if (!nestedDl) {
          let lookahead = i + 1;
          while (lookahead < children.length) {
            const siblingTag = children[lookahead].tagName.toUpperCase();
            if (siblingTag === 'DL') {
              nestedDl = children[lookahead];
              i = lookahead;
              break;
            }
            if (siblingTag === 'P' || siblingTag === 'DD' || siblingTag === 'BR') {
              lookahead += 1;
              continue;
            }
            break;
          }
        }
        const folderTitle = (heading.textContent || '').trim();
        const folderChildren = nestedDl ? parseDlElement(nestedDl, counter) : [];
        nodes.push({
          id: `html_folder_${++counter.value}`,
          title: folderTitle || 'Bookmarks',
          children: folderChildren,
        });
      } else if (anchor) {
        const href = anchor.getAttribute('href') || anchor.getAttribute('HREF') || '';
        if (isSafeHttpLikeUrl(href)) {
          const linkTitle = (anchor.textContent || '').trim() || formatDisplayDomain(href);
          nodes.push({
            id: `html_bm_${++counter.value}`,
            title: linkTitle,
            url: href.trim(),
          });
        }
      } else {
        const innerDl = directChildren.find((c) => c.tagName.toUpperCase() === 'DL');
        if (innerDl) {
          nodes.push(...parseDlElement(innerDl, counter));
        }
      }
    } else if (tag === 'DL') {
      nodes.push(...parseDlElement(el, counter));
    }
  }

  return nodes;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function parseBookmarksHtmlFallback(html: string): BookmarkTreeNode[] {
  const root: BookmarkTreeNode = { id: 'root', title: '', children: [] };
  const stack: BookmarkTreeNode[] = [root];
  const dlPushedFolderStack: boolean[] = [];
  let pendingFolder: BookmarkTreeNode | null = null;
  let seq = 0;

  const tokenRe =
    /<(\/?)DL\b[^>]*>|<H3\b[^>]*>([\s\S]*?)<\/H3>|<A\b([^>]*)>([\s\S]*?)<\/A>/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(html)) !== null) {
    const [full, dlSlash, h3Text, aAttrs, aText] = match;
    if (/^<\/?DL/i.test(full)) {
      if (dlSlash) {
        const pushed = dlPushedFolderStack.pop();
        if (pushed && stack.length > 1) {
          stack.pop();
        }
        pendingFolder = null;
      } else if (pendingFolder) {
        stack.push(pendingFolder);
        dlPushedFolderStack.push(true);
        pendingFolder = null;
      } else {
        dlPushedFolderStack.push(false);
      }
    } else if (h3Text !== undefined) {
      const folder: BookmarkTreeNode = {
        id: `html_folder_${++seq}`,
        title: decodeHtmlEntities(h3Text.replace(/<[^>]+>/g, '')).trim() || 'Bookmarks',
        children: [],
      };
      stack[stack.length - 1].children?.push(folder);
      pendingFolder = folder;
    } else if (aAttrs !== undefined) {
      const hrefMatch = aAttrs.match(/\bHREF\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const href = decodeHtmlEntities(
        (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim()
      );
      if (isSafeHttpLikeUrl(href)) {
        const title =
          decodeHtmlEntities((aText || '').replace(/<[^>]+>/g, '')).trim() ||
          formatDisplayDomain(href);
        stack[stack.length - 1].children?.push({
          id: `html_bm_${++seq}`,
          title,
          url: href,
        });
      }
      pendingFolder = null;
    }
  }

  return unwrapUnnamedRootNodes(root.children ?? []);
}

export function parseBookmarksHtml(html: string): BookmarkTreeNode[] {
  if (!html.trim()) return [];
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const rootDl = doc.querySelector('dl');
      if (!rootDl) return [];
      const counter = { value: 0 };
      return unwrapUnnamedRootNodes(parseDlElement(rootDl, counter));
    } catch {
      return parseBookmarksHtmlFallback(html);
    }
  }
  return parseBookmarksHtmlFallback(html);
}

const warmedOrigins = new Set<string>();
const warmedLinkNodes: HTMLLinkElement[] = [];
const MAX_WARMED_ORIGINS = 20;

export function warmUpOrigin(url: string): void {
  if (typeof document === 'undefined' || !url) return;
  try {
    const parsed = new URL(normalizeUrl(url));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    const origin = parsed.origin;
    if (warmedOrigins.has(origin)) return;
    warmedOrigins.add(origin);

    const head = document.head;
    if (!head) return;

    const dnsLink = document.createElement('link');
    dnsLink.rel = 'dns-prefetch';
    dnsLink.href = origin;
    head.appendChild(dnsLink);

    const preconnectLink = document.createElement('link');
    preconnectLink.rel = 'preconnect';
    preconnectLink.href = origin;
    preconnectLink.crossOrigin = 'anonymous';
    head.appendChild(preconnectLink);

    warmedLinkNodes.push(dnsLink, preconnectLink);
    while (warmedLinkNodes.length > MAX_WARMED_ORIGINS * 2) {
      const old = warmedLinkNodes.shift();
      old?.remove();
    }
  } catch {
    // ignore invalid URLs
  }
}

export function getBingOrigin(lang?: string): string {
  return lang === 'zh-CN' ? 'https://cn.bing.com' : 'https://www.bing.com';
}

export function getSearchEngineOrigin(engine: SearchEngine, lang?: string): string {
  switch (engine) {
    case 'bing':
      return getBingOrigin(lang);
    case 'baidu':
      return 'https://www.baidu.com';
    case 'google':
    default:
      return 'https://www.google.com';
  }
}

export type BrowserKind =
  | 'chrome'
  | 'edge'
  | 'brave'
  | 'opera'
  | 'vivaldi'
  | 'firefox'
  | 'generic';

export interface BrowserPasswordManagerInfo {
  browser: BrowserKind;
  url: string;
  icon: string;
}

const NON_CHROME_CHROMIUM_UA_RE =
  /\b(YaBrowser|SamsungBrowser|UCBrowser|QQBrowser|MicroMessenger|MetaSr|360|QIHU|2345Explorer|LieBaoFast|Maxthon|SogouMobileBrowser|Quark|Alipay|DingTalk)\b/i;

export function detectBrowserKind(): BrowserKind {
  if (typeof navigator === 'undefined') return 'generic';
  const ua = navigator.userAgent || '';
  const nav = navigator as Navigator & {
    userAgentData?: { brands?: Array<{ brand?: string }> };
    brave?: { isBrave?: () => Promise<boolean> };
  };
  const brands = Array.isArray(nav.userAgentData?.brands) ? nav.userAgentData.brands : [];
  const hasBrand = (pattern: RegExp) => brands.some((b) => pattern.test(b.brand ?? ''));

  if (/\bEdg\//i.test(ua) || hasBrand(/Microsoft Edge/i)) return 'edge';
  if (/\bOPR\//i.test(ua) || hasBrand(/\bOpera\b/i)) return 'opera';
  if (/\bVivaldi\//i.test(ua) || hasBrand(/\bVivaldi\b/i)) return 'vivaldi';
  if (/\bFirefox\//i.test(ua)) return 'firefox';
  if (/\bBrave\//i.test(ua) || hasBrand(/\bBrave\b/i) || typeof nav.brave !== 'undefined') {
    return 'brave';
  }
  if (!NON_CHROME_CHROMIUM_UA_RE.test(ua) && (hasBrand(/Google Chrome/i) || /\bChrome\//i.test(ua))) {
    return 'chrome';
  }
  return 'generic';
}

export function getBrowserPasswordManagerInfo(): BrowserPasswordManagerInfo {
  switch (detectBrowserKind()) {
    case 'edge':
      return {
        browser: 'edge',
        url: 'edge://wallet/passwords',
        icon: './static/images/bookmarks/microsoft-edge.svg',
      };
    case 'brave':
      return {
        browser: 'brave',
        url: 'brave://password-manager/passwords',
        icon: './static/images/bookmarks/brave.svg',
      };
    case 'opera':
      return {
        browser: 'opera',
        url: 'opera://password-manager/passwords',
        icon: './static/images/bookmarks/opera.svg',
      };
    case 'vivaldi':
      return {
        browser: 'vivaldi',
        url: 'vivaldi://settings/privacy',
        icon: './static/images/bookmarks/vivaldi.svg',
      };
    case 'firefox':
      return {
        browser: 'firefox',
        url: 'about:logins',
        icon: './static/images/bookmarks/firefox.svg',
      };
    case 'chrome':
      return {
        browser: 'chrome',
        url: 'chrome://password-manager/passwords',
        icon: './static/images/bookmarks/google-password-manager.svg',
      };
    case 'generic':
    default:
      return {
        browser: 'generic',
        url: 'chrome://password-manager/passwords',
        icon: './static/images/bookmarks/password-manager-generic.svg',
      };
  }
}

function isInternalBrowserUrl(url: string): boolean {
  return /^(chrome|edge|brave|opera|vivaldi|about):/i.test(url.trim());
}

export function openLink(url: string, openCase: 'current' | 'newTab'): void {
  const raw = url.trim();
  if (raw === 'tabos://app/notes') {
    window.dispatchEvent(new CustomEvent('tabos:open-notes'));
    return;
  }
  if (raw === 'tabos://app/reminders') {
    window.dispatchEvent(new CustomEvent('tabos:open-reminders'));
    return;
  }
  if (raw === 'tabos://app/calendar') {
    window.dispatchEvent(new CustomEvent('tabos:open-calendar'));
    return;
  }
  if (raw === 'tabos://app/weather') {
    window.dispatchEvent(new CustomEvent('tabos:open-weather'));
    return;
  }
  if (raw === 'tabos://app/calculator') {
    window.dispatchEvent(new CustomEvent('tabos:open-calculator'));
    return;
  }
  if (raw === 'tabos://app/translate') {
    window.dispatchEvent(new CustomEvent('tabos:open-translate'));
    return;
  }
  const target = normalizeUrl(url);
  if (!target) return;
  if (openCase === 'newTab') {
    if (isExtensionEnv() && chrome.tabs?.create) {
      chrome.tabs.create({ url: target });
    } else {
      window.open(target, '_blank', 'noopener,noreferrer');
    }
  } else if (isExtensionEnv() && isInternalBrowserUrl(target) && chrome.tabs?.update) {
    chrome.tabs.update({ url: target }).catch(() => {
      window.location.href = target;
    });
  } else {
    window.location.href = target;
  }
}

export function buildSearchUrl(
  query: string,
  engine: SearchEngine,
  category: SearchCategory,
  lang?: string
): string {
  const q = encodeURIComponent(query.trim());
  switch (engine) {
    case 'bing': {
      const bingOrigin = getBingOrigin(lang);
      if (category === 'ai') return `${bingOrigin}/copilotsearch?q=${q}`;
      if (category === 'images') return `${bingOrigin}/images/search?q=${q}`;
      if (category === 'news') return `${bingOrigin}/news/search?q=${q}`;
      if (category === 'videos') return `${bingOrigin}/videos/search?q=${q}`;
      return `${bingOrigin}/search?q=${q}`;
    }
    case 'baidu':
      if (category === 'ai') return `https://chat.baidu.com/search?word=${q}`;
      if (category === 'images') return `https://image.baidu.com/search/index?tn=baiduimage&word=${q}`;
      if (category === 'news') return `https://www.baidu.com/s?rtt=1&bsst=1&cl=2&tn=news&word=${q}`;
      if (category === 'videos') return `https://www.baidu.com/sf/vsearch?pd=video&tn=vsearch&wd=${q}`;
      return `https://www.baidu.com/s?wd=${q}`;
    case 'google':
    default:
      if (category === 'ai') return `https://www.google.com/search?udm=50&q=${q}`;
      if (category === 'images') return `https://www.google.com/search?tbm=isch&q=${q}`;
      if (category === 'news') return `https://www.google.com/search?tbm=nws&q=${q}`;
      if (category === 'videos') return `https://www.google.com/search?tbm=vid&q=${q}`;
      return `https://www.google.com/search?q=${q}`;
  }
}

export function performSearch(
  query: string,
  engine: SearchEngine,
  category: SearchCategory,
  lang?: string
): void {
  const trimmed = query.trim();
  if (!trimmed) return;
  openLink(buildSearchUrl(trimmed, engine, category, lang), 'current');
}

interface BingSuggestionPayload {
  AS?: {
    Results?: Array<{
      Suggests?: Array<{
        Txt?: string;
      }>;
    }>;
  };
}

export async function fetchSearchSuggestions(query: string): Promise<string[]> {
  const q = query.trim();
  if (!q || !isExtensionEnv()) return [];
  try {
    const res = await fetch(
      `https://api.bing.com/qsonhs.aspx?q=${encodeURIComponent(q)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as BingSuggestionPayload;
    const results = data?.AS?.Results;
    if (!Array.isArray(results)) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const group of results) {
      if (!Array.isArray(group?.Suggests)) continue;
      for (const item of group.Suggests) {
        const text = typeof item?.Txt === 'string' ? item.Txt.trim() : '';
        if (!text || seen.has(text)) continue;
        seen.add(text);
        list.push(text);
        if (list.length >= 6) return list;
      }
    }
    return list;
  } catch {
    return [];
  }
}

export function getOriginMatchPattern(rawUrl: string): string | null {
  try {
    const parsed = new URL(normalizeUrl(rawUrl));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return `${parsed.origin}/*`;
  } catch {
    return null;
  }
}

export async function requestHostOriginPermission(rawUrl: string): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.permissions) return false;
  const originPattern = getOriginMatchPattern(rawUrl);
  if (!originPattern) return false;
  try {
    const alreadyGranted = await chrome.permissions.contains({ origins: [originPattern] });
    if (alreadyGranted) return true;
    return await chrome.permissions.request({ origins: [originPattern] });
  } catch {
    return false;
  }
}

export async function hasHostOriginPermission(rawUrl: string): Promise<boolean> {
  if (!isExtensionEnv() || !chrome.permissions?.contains) return false;
  const originPattern = getOriginMatchPattern(rawUrl);
  if (!originPattern) return false;
  try {
    return await chrome.permissions.contains({ origins: [originPattern] });
  } catch {
    return false;
  }
}

export function isDomainLikeTitle(title: string, url: string): boolean {
  const cleanTitle = title.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  if (!cleanTitle) return true;
  const domain = formatDisplayDomain(url).trim().toLowerCase();
  if (!domain) return false;
  return cleanTitle === domain || cleanTitle === `www.${domain}`;
}

export interface SiteMetadataResult {
  title?: string;
  icon?: string;
  source: 'tab' | 'history' | 'page' | 'none';
  needsPermission?: boolean;
}

function cleanPageTitle(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  return cleaned.length > 80 ? cleaned.slice(0, 80).trim() : cleaned;
}

function parseSiteMetadataFromHtml(html: string, baseUrl: string): { title?: string; icon?: string } {
  if (typeof DOMParser === 'undefined' || !html.trim()) return {};
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const ogSiteName = cleanPageTitle(
      doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content')
    );
    const appleAppTitle = cleanPageTitle(
      doc.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content')
    );
    const ogTitle = cleanPageTitle(
      doc.querySelector('meta[property="og:title"]')?.getAttribute('content')
    );
    const docTitle = cleanPageTitle(doc.querySelector('title')?.textContent);
    const title = docTitle || ogTitle || ogSiteName || appleAppTitle;

    const iconCandidates: Array<{ href: string; score: number }> = [];
    const links = Array.from(doc.querySelectorAll('link[rel][href]'));
    for (const el of links) {
      const rel = (el.getAttribute('rel') || '').toLowerCase();
      const rawHref = (el.getAttribute('href') || '').trim();
      if (!rawHref) continue;
      let absUrl = '';
      try {
        absUrl = new URL(rawHref, baseUrl).href;
      } catch {
        continue;
      }
      if (!isSafeHttpLikeUrl(absUrl)) continue;

      let score = 0;
      if (rel.includes('apple-touch-icon')) score = 100;
      else if (rel.includes('shortcut icon') || rel.split(/\s+/).includes('icon')) score = 50;
      else continue;

      const sizes = (el.getAttribute('sizes') || '').trim().toLowerCase();
      const sizeMatch = sizes.match(/(\d+)x(\d+)/);
      if (sizeMatch) {
        const dim = Math.max(Number(sizeMatch[1]) || 0, Number(sizeMatch[2]) || 0);
        score += Math.min(80, Math.round(dim / 4));
      }
      if (/\.svg(?:[?#]|$)/i.test(absUrl)) score += 35;
      else if (/\.png(?:[?#]|$)/i.test(absUrl)) score += 15;

      iconCandidates.push({ href: absUrl, score });
    }
    iconCandidates.sort((a, b) => b.score - a.score);
    return { title, icon: iconCandidates[0]?.href };
  } catch {
    return {};
  }
}

/**
 * 按优先级自动获取目标网站的真实标题与高清图标：
 * 1. 已打开的浏览器标签页（扩展环境零网络、零额外权限）；
 * 2. 浏览器历史记录（扩展环境且已授 history 权限）；
 * 3. 直接拉取网页 HTML 解析 title / apple-touch-icon（扩展环境未授权时不静默弹窗，除非传入 requestPermissionIfNeeded=true）。
 */
export async function fetchSiteMetadata(
  rawUrl: string,
  options?: { requestPermissionIfNeeded?: boolean; timeoutMs?: number }
): Promise<SiteMetadataResult> {
  if (!isSafeHttpLikeUrl(rawUrl)) {
    return { source: 'none' };
  }
  const url = normalizeUrl(rawUrl);
  const compareKey = normalizeUrlForCompare(url);
  const targetDomain = formatDisplayDomain(url).toLowerCase();

  let fallbackTitle: string | undefined;
  let fallbackIcon: string | undefined;

  if (isExtensionEnv()) {
    const tabs = await queryBrowserTabs('all');
    const exactTab = tabs.find((tab) => normalizeUrlForCompare(tab.url) === compareKey);
    const sameDomainTab =
      exactTab ?? tabs.find((tab) => formatDisplayDomain(tab.url).toLowerCase() === targetDomain);
    if (sameDomainTab) {
      const tabTitle = cleanPageTitle(sameDomainTab.title);
      if (tabTitle && !isDomainLikeTitle(tabTitle, url)) {
        fallbackTitle = tabTitle;
      }
      if (sameDomainTab.favIconUrl && isSafeHttpLikeUrl(sameDomainTab.favIconUrl)) {
        fallbackIcon = sameDomainTab.favIconUrl;
      }
      if (fallbackTitle && fallbackIcon) {
        return { title: fallbackTitle, icon: fallbackIcon, source: 'tab' };
      }
    }

    if (!fallbackTitle && (await hasOptionalPermissions(['history']))) {
      const historyItems = await queryBrowserHistory({
        query: targetDomain,
        range: 'all',
        sortBy: 'recent',
        maxResults: 20,
      });
      const exactHist = historyItems.find((h) => normalizeUrlForCompare(h.url) === compareKey);
      const sameDomainHist =
        exactHist ??
        historyItems.find((h) => formatDisplayDomain(h.url).toLowerCase() === targetDomain);
      const histTitle = cleanPageTitle(sameDomainHist?.title);
      if (histTitle && !isDomainLikeTitle(histTitle, url)) {
        fallbackTitle = histTitle;
      }
    }

    const granted = options?.requestPermissionIfNeeded
      ? await requestHostOriginPermission(url)
      : await hasHostOriginPermission(url);
    if (!granted) {
      return {
        ...(fallbackTitle ? { title: fallbackTitle } : {}),
        ...(fallbackIcon ? { icon: fallbackIcon } : {}),
        source: fallbackTitle ? 'tab' : 'none',
        needsPermission: true,
      };
    }
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options?.timeoutMs ?? 5000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit',
    });
    if (!res.ok) {
      return {
        ...(fallbackTitle ? { title: fallbackTitle } : {}),
        ...(fallbackIcon ? { icon: fallbackIcon } : {}),
        source: fallbackTitle ? 'tab' : 'none',
      };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
      return {
        ...(fallbackTitle ? { title: fallbackTitle } : {}),
        ...(fallbackIcon ? { icon: fallbackIcon } : {}),
        source: fallbackTitle ? 'tab' : 'none',
      };
    }
    const html = (await res.text()).slice(0, 128_000);
    const parsed = parseSiteMetadataFromHtml(html, res.url || url);
    const resolvedTitle =
      (parsed.title && !isDomainLikeTitle(parsed.title, url) ? parsed.title : undefined) ??
      fallbackTitle ??
      parsed.title;
    const resolvedIcon = parsed.icon ?? fallbackIcon;
    return {
      ...(resolvedTitle ? { title: resolvedTitle } : {}),
      ...(resolvedIcon ? { icon: resolvedIcon } : {}),
      source: parsed.title || parsed.icon ? 'page' : fallbackTitle ? 'tab' : 'none',
    };
  } catch {
    return {
      ...(fallbackTitle ? { title: fallbackTitle } : {}),
      ...(fallbackIcon ? { icon: fallbackIcon } : {}),
      source: fallbackTitle ? 'tab' : 'none',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function startBookmarkScreenshotCapture(
  url: string,
  onCaptured: (dataUrl: string) => void
): () => void {
  if (!isExtensionEnv()) {
    return () => {};
  }
  const listener = (message: { action?: string; img?: string }) => {
    if (message?.action === 'set_bookmark_preview' && message.img) {
      onCaptured(message.img);
      chrome.runtime.onMessage.removeListener(listener);
    }
  };
  chrome.runtime.onMessage.addListener(listener);
  chrome.runtime.sendMessage({
    action: 'create_bookmark_preview',
    bookmark: { url: normalizeUrl(url) },
  });
  return () => {
    chrome.runtime.onMessage.removeListener(listener);
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isExtensionEnv() && chrome.permissions?.request) {
    try {
      return await chrome.permissions.request({ permissions: ['notifications'] });
    } catch {
      return false;
    }
  }
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') return true;
    const perm = await Notification.requestPermission();
    return perm === 'granted';
  }
  return false;
}

export function notifyWeb(title: string, body: string): void {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

export interface SystemCpuUsageSnapshot {
  total: number;
  idle: number;
}

export interface SystemCpuSnapshot {
  numOfProcessors: number;
  modelName: string;
  usage: SystemCpuUsageSnapshot[];
}

export interface SystemMemorySnapshot {
  capacity: number;
  availableCapacity: number;
}

export interface SystemStorageSnapshot {
  totalBytes: number;
  partitionCount: number;
  name: string;
}

export interface SystemBatterySnapshot {
  supported: boolean;
  percent: number;
  charging: boolean;
}

interface ChromeSystemApiLike {
  cpu?: {
    getInfo?: (
      cb: (info: {
        numOfProcessors?: number;
        modelName?: string;
        processors?: Array<{
          usage?: { user?: number; kernel?: number; idle?: number; total?: number };
        }>;
      }) => void
    ) => void;
  };
  memory?: {
    getInfo?: (cb: (info: { capacity?: number; availableCapacity?: number }) => void) => void;
  };
  storage?: {
    getInfo?: (
      cb: (units: Array<{ name?: string; capacity?: number; type?: string }>) => void
    ) => void;
  };
}

interface NavigatorBatteryLike {
  level?: number;
  charging?: boolean;
  chargingTime?: number;
  dischargingTime?: number;
}

function getChromeSystemApi(): ChromeSystemApiLike | null {
  if (!isExtensionEnv()) return null;
  const host = chrome as unknown as { system?: ChromeSystemApiLike };
  return host.system ?? null;
}

export async function getSystemCpuInfo(): Promise<SystemCpuSnapshot | null> {
  const sys = getChromeSystemApi();
  const getInfo = sys?.cpu?.getInfo;
  if (!getInfo) return null;
  return new Promise((resolve) => {
    try {
      getInfo((info) => {
        if (chrome.runtime?.lastError || !info) {
          resolve(null);
          return;
        }
        const usage = (info.processors ?? []).map((p) => ({
          total: Math.max(0, Number(p.usage?.total ?? 0)),
          idle: Math.max(0, Number(p.usage?.idle ?? 0)),
        }));
        resolve({
          numOfProcessors: Math.max(1, Number(info.numOfProcessors ?? usage.length ?? 1)),
          modelName: String(info.modelName ?? ''),
          usage,
        });
      });
    } catch {
      resolve(null);
    }
  });
}

export async function getSystemMemoryInfo(): Promise<SystemMemorySnapshot | null> {
  const sys = getChromeSystemApi();
  const getInfo = sys?.memory?.getInfo;
  if (!getInfo) return null;
  return new Promise((resolve) => {
    try {
      getInfo((info) => {
        if (chrome.runtime?.lastError || !info || !info.capacity) {
          resolve(null);
          return;
        }
        resolve({
          capacity: Math.max(0, Number(info.capacity)),
          availableCapacity: Math.max(0, Number(info.availableCapacity ?? 0)),
        });
      });
    } catch {
      resolve(null);
    }
  });
}

export async function getSystemStorageInfo(): Promise<SystemStorageSnapshot | null> {
  const sys = getChromeSystemApi();
  const getInfo = sys?.storage?.getInfo;
  if (!getInfo) return null;
  return new Promise((resolve) => {
    try {
      getInfo((units) => {
        if (chrome.runtime?.lastError || !Array.isArray(units) || units.length === 0) {
          resolve(null);
          return;
        }
        const fixed = units.filter((u) => u.type === 'fixed' && Number(u.capacity ?? 0) > 0);
        const targets = fixed.length > 0 ? fixed : units.filter((u) => Number(u.capacity ?? 0) > 0);
        const totalBytes = targets.reduce((sum, u) => sum + Math.max(0, Number(u.capacity ?? 0)), 0);
        if (totalBytes <= 0) {
          resolve(null);
          return;
        }
        resolve({
          totalBytes,
          partitionCount: targets.length,
          name: String(targets[0]?.name ?? ''),
        });
      });
    } catch {
      resolve(null);
    }
  });
}

export async function getSystemBatteryInfo(): Promise<SystemBatterySnapshot | null> {
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<NavigatorBatteryLike>;
  };
  if (typeof nav.getBattery !== 'function') return null;
  try {
    const bat = await nav.getBattery();
    if (!bat || typeof bat.level !== 'number') return null;
    const level = Math.max(0, Math.min(1, bat.level));
    const charging = Boolean(bat.charging);
    return {
      supported: true,
      percent: Math.round(level * 100),
      charging,
    };
  } catch {
    return null;
  }
}
