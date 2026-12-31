import type { NoteItem } from '../../../types';
import { getIntlLocale, isZhLang, normalizeLang } from '../../../i18n/types';
import { DEFAULT_NOTE_FOLDER_ID } from '../../../store/slices/persistence';
import { loadImageFromDB } from '../../../platform/storage';

export { DEFAULT_NOTE_FOLDER_ID };

export const ALL_NOTES_FOLDER_ID = '__all__';
export const TRASH_FOLDER_ID = '__trash__';

export type NoteSortMode = 'modified' | 'created' | 'title';
export type NoteViewMode = 'list' | 'gallery';
export type NoteFilterTag = 'checklist' | 'table' | 'pinned' | 'attachment';
export type FocusPane = 'list' | 'editor';

export interface NoteListRow {
  type: 'header' | 'note';
  key: string;
  label?: string;
  pinnedHeader?: boolean;
  note?: NoteItem;
}

const DAY_MS = 86_400_000;

export function getNoteTime(note: NoteItem): number {
  return note.dateModified ?? note.dateAdded ?? 0;
}

export function getNoteCreatedTime(note: NoteItem): number {
  return note.dateAdded ?? note.dateModified ?? 0;
}

export function getNoteFolderId(note: NoteItem): string {
  return note.folderId || DEFAULT_NOTE_FOLDER_ID;
}

export function isNoteDeleted(note: NoteItem): boolean {
  return Boolean(note.deletedAt);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToHtml(raw: string): string {
  if (!raw) return '<div><br></div>';
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  return lines
    .map((line) => (line.length === 0 ? '<div><br></div>' : `<div>${escapeHtml(line)}</div>`))
    .join('');
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, '').trim();
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];

  const extractNodeText = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    if (el.getAttribute('data-inline-att') === 'true') return '';
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return '';
    let acc = '';
    el.childNodes.forEach((child) => {
      acc += extractNodeText(child);
    });
    return acc;
  };

  doc.body.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent ?? '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ');
      if (txt.trim().length > 0) lines.push(txt);
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    if (el.getAttribute('data-inline-att') === 'true') return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        const text = extractNodeText(li).trim();
        if (text) lines.push(`${prefix}${text}`);
      });
      return;
    }
    if (tag === 'table') {
      el.querySelectorAll('tr').forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll('td, th').forEach((cell) => {
          cells.push(extractNodeText(cell).trim());
        });
        const rowLine = cells.join(' | ').trim();
        if (rowLine) lines.push(rowLine);
      });
      return;
    }
    if (el.getAttribute('data-checklist-item') === 'true') {
      const checked = el.getAttribute('data-checked') === 'true';
      const contentEl = el.querySelector('[data-checklist-text="true"]') ?? el;
      const text = extractNodeText(contentEl).trim();
      lines.push(`${checked ? '☑' : '☐'} ${text}`);
      return;
    }
    const text = extractNodeText(el);
    if (el.querySelector('[data-inline-att="true"]') && text.trim().length === 0) {
      return;
    }
    lines.push(text);
  });

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\n');
}

export function extractAttachmentIdsFromElement(root: ParentNode): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  root.querySelectorAll<HTMLElement>('[data-inline-att="true"][data-att-id]').forEach((node) => {
    const id = node.getAttribute('data-att-id');
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  });
  return ids;
}

const STRIP_ENTIRE_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'head',
  'meta',
  'link',
  'title',
]);

const ALLOWED_TAGS = new Set([
  'div',
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'del',
  'code',
  'pre',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'span',
  'button',
  'img',
]);

export function sanitizeNoteHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return escapeHtml(html);
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const clean = (parent: Node) => {
    const children = Array.from(parent.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        parent.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (STRIP_ENTIRE_TAGS.has(tag)) {
        parent.removeChild(el);
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        const frag = doc.createDocumentFragment();
        while (el.firstChild) frag.appendChild(el.firstChild);
        parent.replaceChild(frag, el);
        clean(parent);
        return;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const allowed =
          name === 'data-checklist-item' ||
          name === 'data-checked' ||
          name === 'data-checklist-toggle' ||
          name === 'data-checklist-text' ||
          name === 'data-list-style' ||
          name === 'data-note-table' ||
          name === 'data-inline-att' ||
          name === 'data-att-id' ||
          name === 'data-att-kind' ||
          name === 'data-att-view' ||
          name === 'data-att-name' ||
          name === 'data-att-size' ||
          name === 'alt' ||
          name === 'draggable' ||
          name === 'contenteditable' ||
          name === 'aria-label' ||
          name === 'aria-checked' ||
          name === 'role' ||
          name === 'type';
        if (name === 'src') {
          const val = el.getAttribute('src') ?? '';
          if (val.startsWith('data:image/')) {
            // 仅保留内联预览或空占位，实际持久数据来自 IndexedDB
            el.removeAttribute('src');
          } else {
            el.removeAttribute('src');
          }
          continue;
        }
        if (!allowed) {
          el.removeAttribute(attr.name);
        }
      }
      clean(el);
    }
  };

  clean(doc.body);
  return doc.body.innerHTML;
}

export function getNoteEditableHtml(note: NoteItem): string {
  if (note.bodyHtml && note.bodyHtml.trim().length > 0) {
    return sanitizeNoteHtml(note.bodyHtml);
  }
  return plainTextToHtml(note.text);
}

export function noteHasChecklist(note: NoteItem): boolean {
  if (note.bodyHtml && note.bodyHtml.includes('data-checklist-item="true"')) {
    return true;
  }
  return /^[☐☑]/m.test(note.text);
}

export function noteHasTable(note: NoteItem): boolean {
  return Boolean(note.bodyHtml && note.bodyHtml.includes('<table'));
}

export function noteHasAttachment(note: NoteItem): boolean {
  return Boolean(note.attachments && note.attachments.length > 0);
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function extractNoteSummary(
  raw: string,
  untitledFallback: string,
  noExtraFallback: string
): { title: string; preview: string; isUntitled: boolean } {
  const nonEmpty = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (nonEmpty.length === 0) {
    return { title: untitledFallback, preview: noExtraFallback, isUntitled: true };
  }
  return {
    title: nonEmpty[0],
    preview: nonEmpty[1] ?? noExtraFallback,
    isUntitled: false,
  };
}

export function formatListTime(ts: number, lang: string, yesterdayLabel: string): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / DAY_MS);

  if (diffDays <= 0) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  if (diffDays === 1) {
    return yesterdayLabel;
  }
  if (diffDays < 7) {
    return new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', {
      weekday: 'long',
    }).format(date);
  }
  const yy = String(date.getFullYear()).slice(-2);
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}/${yy}`;
}

export function formatLongDateTime(ts: number, lang: string): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const normalized = normalizeLang(lang);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (isZhLang(normalized)) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hh}:${mm}`;
  }
  const datePart = new Intl.DateTimeFormat(getIntlLocale(normalized), {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  return `${datePart} ${hh}:${mm}`;
}

export function resolveDateGroupLabel(
  ts: number,
  lang: string,
  labels: {
    today: string;
    yesterday: string;
    prev7: string;
    prev30: string;
  }
): string {
  if (!ts) return labels.prev30;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return labels.prev30;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / DAY_MS);

  if (diffDays <= 0) return labels.today;
  if (diffDays === 1) return labels.yesterday;
  if (diffDays <= 7) return labels.prev7;
  if (diffDays <= 30) return labels.prev30;
  if (date.getFullYear() === now.getFullYear()) {
    return new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', {
      month: 'long',
    }).format(date);
  }
  return String(date.getFullYear());
}

export function getSafeNoteFilename(note: NoteItem, fallback = 'note'): string {
  const firstLine = note.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  const base = (firstLine || fallback)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return base || fallback;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatAttachmentMarkdown(el: HTMLElement): string {
  const kind = el.getAttribute('data-att-kind');
  const name = el.getAttribute('data-att-name') || 'attachment';
  const size = Number(el.getAttribute('data-att-size') || '0');
  if (kind === 'image') {
    return `![${name}]()`;
  }
  return `[附件: ${name} (${formatAttachmentSize(size)})]`;
}

function inlineNodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  if (el.getAttribute('data-inline-att') === 'true') {
    return formatAttachmentMarkdown(el);
  }
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '';
  let inner = '';
  el.childNodes.forEach((child) => {
    inner += inlineNodeToMarkdown(child);
  });
  if (!inner) return '';
  if (tag === 'b' || tag === 'strong') return `**${inner}**`;
  if (tag === 'i' || tag === 'em') return `*${inner}*`;
  if (tag === 's' || tag === 'strike' || tag === 'del') return `~~${inner}~~`;
  if (tag === 'code') return `\`${inner}\``;
  return inner;
}

export function noteToMarkdown(note: NoteItem): string {
  const html = getNoteEditableHtml(note);
  if (!html || typeof DOMParser === 'undefined') return note.text;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks: string[] = [];

  doc.body.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent ?? '').replace(/\u00A0/g, ' ').trim();
      if (t) blocks.push(t);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.getAttribute('data-inline-att') === 'true') {
      blocks.push(formatAttachmentMarkdown(el));
      return;
    }
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1') {
      const t = inlineNodeToMarkdown(el).trim();
      if (t) blocks.push(`# ${t}`);
      return;
    }
    if (tag === 'h2') {
      const t = inlineNodeToMarkdown(el).trim();
      if (t) blocks.push(`## ${t}`);
      return;
    }
    if (tag === 'h3') {
      const t = inlineNodeToMarkdown(el).trim();
      if (t) blocks.push(`### ${t}`);
      return;
    }
    if (tag === 'pre') {
      blocks.push(`\`\`\`\n${el.textContent ?? ''}\n\`\`\``);
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items: string[] = [];
      el.querySelectorAll(':scope > li').forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '- ';
        const t = inlineNodeToMarkdown(li).trim();
        if (t) items.push(`${prefix}${t}`);
      });
      if (items.length > 0) blocks.push(items.join('\n'));
      return;
    }
    if (tag === 'table') {
      const rows: string[][] = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const rowCells: string[] = [];
        tr.querySelectorAll('td, th').forEach((cell) => {
          rowCells.push((cell.textContent ?? '').trim().replace(/\|/g, '\\|'));
        });
        if (rowCells.length > 0) rows.push(rowCells);
      });
      if (rows.length > 0) {
        const colCount = Math.max(...rows.map((r) => r.length));
        const padRow = (r: string[]) =>
          `| ${Array.from({ length: colCount }, (_, i) => r[i] ?? '').join(' | ')} |`;
        const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
        blocks.push([padRow(rows[0]), sep, ...rows.slice(1).map(padRow)].join('\n'));
      }
      return;
    }
    if (el.getAttribute('data-checklist-item') === 'true') {
      const checked = el.getAttribute('data-checked') === 'true';
      const contentEl = el.querySelector('[data-checklist-text="true"]') ?? el;
      const t = inlineNodeToMarkdown(contentEl).trim();
      blocks.push(`- [${checked ? 'x' : ' '}] ${t}`);
      return;
    }
    const text = inlineNodeToMarkdown(el).trim();
    if (text) blocks.push(text);
  });

  return blocks.join('\n\n').trim() || note.text;
}

export async function loadNoteAttachmentUrls(note: NoteItem): Promise<Record<string, string>> {
  const list = note.attachments ?? [];
  if (list.length === 0) return {};
  const pairs = await Promise.all(
    list.map(async (att) => {
      const url = await loadImageFromDB(att.id);
      return [att.id, url] as const;
    })
  );
  const map: Record<string, string> = {};
  for (const [id, url] of pairs) {
    if (url) map[id] = url;
  }
  return map;
}

function hydrateAttachmentHtmlForExport(
  rawHtml: string,
  attachmentUrls: Record<string, string>
): string {
  if (typeof DOMParser === 'undefined' || Object.keys(attachmentUrls).length === 0) {
    return rawHtml;
  }
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  doc.body.querySelectorAll<HTMLElement>('[data-inline-att="true"]').forEach((node) => {
    const attId = node.getAttribute('data-att-id');
    const kind = node.getAttribute('data-att-kind');
    if (!attId || kind !== 'image') return;
    const url = attachmentUrls[attId];
    if (!url) return;
    let img = node.querySelector('img');
    if (!img) {
      img = doc.createElement('img');
      img.setAttribute('alt', node.getAttribute('data-att-name') ?? '');
      node.appendChild(img);
    }
    img.setAttribute('src', url);
  });
  return doc.body.innerHTML;
}

export async function noteToStandaloneHtml(
  note: NoteItem,
  lang: string,
  fallbackTitle: string,
  preloadedUrls?: Record<string, string>
): Promise<string> {
  const title = getSafeNoteFilename(note, fallbackTitle);
  const dateStr = formatLongDateTime(getNoteTime(note), lang);
  const urls = preloadedUrls ?? (await loadNoteAttachmentUrls(note));
  const body = hydrateAttachmentHtmlForExport(getNoteEditableHtml(note), urls);
  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; padding: 36px 24px; background: #f2f2f7; color: #1c1c1e; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.7; }
  .paper { max-width: 720px; margin: 0 auto; background: #fff; border-radius: 16px; padding: 40px 44px; box-shadow: 0 8px 30px rgba(0,0,0,0.06); }
  .meta { text-align: center; font-size: 12px; color: #8e8e93; margin-bottom: 22px; }
  h1 { font-size: 24px; line-height: 1.35; margin: 0 0 10px; }
  h2 { font-size: 18px; margin: 14px 0 6px; }
  h3 { font-size: 16px; margin: 10px 0 4px; }
  pre { background: #f4f4f6; padding: 10px 12px; border-radius: 8px; overflow-x: auto; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  td, th { border: 1px solid #d1d1d6; padding: 8px 10px; font-size: 14px; text-align: left; }
  [data-checklist-item="true"] { display: flex; align-items: flex-start; gap: 8px; margin: 4px 0; }
  [data-checklist-toggle="true"] { width: 15px; height: 15px; margin-top: 5px; border-radius: 50%; border: 1.5px solid #c7c7cc; background: transparent; padding: 0; flex-shrink: 0; }
  [data-checklist-item="true"][data-checked="true"] [data-checklist-toggle="true"] { background: #f2b705; border-color: #e5a900; }
  [data-checklist-item="true"][data-checked="true"] [data-checklist-text="true"] { text-decoration: line-through; opacity: 0.5; }
  [data-inline-att="true"] { display: inline-block; vertical-align: bottom; max-width: 100%; margin: 4px 4px 4px 2px; border-radius: 10px; overflow: hidden; border: 1px solid rgba(0,0,0,0.08); background: #f8f8fa; }
  [data-inline-att="true"][data-att-kind="image"] img { display: block; width: auto; max-width: 100%; max-height: 420px; object-fit: contain; }
  [data-inline-att="true"][data-att-kind="image"][data-att-view="small"] img { max-height: 140px; max-width: 220px; }
  [data-inline-att="true"][data-att-kind="file"] { padding: 10px 14px; font-size: 13px; font-weight: 500; }
  @media print { body { background: #fff; padding: 0; } .paper { box-shadow: none; padding: 0; max-width: none; } }
</style>
</head>
<body>
<article class="paper">
  ${dateStr ? `<div class="meta">${escapeHtml(dateStr)}</div>` : ''}
  ${body}
</article>
</body>
</html>`;
}

export async function printNoteClean(
  note: NoteItem,
  lang: string,
  fallbackTitle: string,
  preloadedUrls?: Record<string, string>
): Promise<void> {
  const html = await noteToStandaloneHtml(note, lang, fallbackTitle, preloadedUrls);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  if (!win) {
    document.body.removeChild(iframe);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();

  const imgs = Array.from(win.document.querySelectorAll('img'));
  if (imgs.length > 0) {
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
              return;
            }
            img.onload = () => resolve();
            img.onerror = () => resolve();
          })
      )
    );
  }

  window.setTimeout(() => {
    win.focus();
    win.print();
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  }, 120);
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [''];
  const chars = Array.from(text);
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function exportNoteAsImage(
  note: NoteItem,
  lang: string,
  isDark: boolean,
  fallbackTitle: string,
  preloadedUrls?: Record<string, string>
): Promise<void> {
  const width = 800;
  const padX = 56;
  const padY = 52;
  const innerWidth = width - padX * 2;
  const dpr = 3;
  const fontFamily = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  const urls = preloadedUrls ?? (await loadNoteAttachmentUrls(note));
  const decodedImages: Record<string, HTMLImageElement> = {};
  await Promise.all(
    Object.entries(urls).map(async ([id, url]) => {
      const att = (note.attachments ?? []).find((a) => a.id === id);
      if (att && !att.mimeType.startsWith('image/')) return;
      const img = await loadImageElement(url);
      if (img) decodedImages[id] = img;
    })
  );

  type DrawOp =
    | { kind: 'date'; text: string; height: number }
    | { kind: 'text'; text: string; font: string; color: string; lineHeight: number; strike?: boolean; indent?: number }
    | { kind: 'check'; text: string; checked: boolean; lineHeight: number }
    | { kind: 'image'; img: HTMLImageElement; drawW: number; drawH: number; height: number }
    | { kind: 'file'; name: string; sizeText: string; height: number }
    | { kind: 'gap'; height: number };

  const ops: DrawOp[] = [];
  const dateStr = formatLongDateTime(getNoteTime(note), lang);
  if (dateStr) ops.push({ kind: 'date', text: dateStr, height: 34 });

  const html = getNoteEditableHtml(note);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const primaryColor = isDark ? '#f2f2f7' : '#1c1c1e';
  const secondaryColor = isDark ? 'rgba(255,255,255,0.48)' : 'rgba(0,0,0,0.45)';

  const pushWrapped = (text: string, font: string, color: string, lineHeight: number, indent = 0, strike = false) => {
    mctx.font = font;
    const wrapped = wrapCanvasText(mctx, text, innerWidth - indent);
    wrapped.forEach((line) => ops.push({ kind: 'text', text: line, font, color, lineHeight, indent, strike }));
  };

  const pushAttachmentNode = (attEl: HTMLElement) => {
    const attId = attEl.getAttribute('data-att-id') ?? '';
    const kind = attEl.getAttribute('data-att-kind');
    const view = attEl.getAttribute('data-att-view');
    const name = attEl.getAttribute('data-att-name') || 'attachment';
    const size = Number(attEl.getAttribute('data-att-size') || '0');
    const img = decodedImages[attId];
    if (kind === 'image' && img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const maxW = view === 'small' ? Math.min(220, innerWidth) : innerWidth;
      const maxH = view === 'small' ? 140 : 420;
      const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
      const drawW = Math.round(img.naturalWidth * scale);
      const drawH = Math.round(img.naturalHeight * scale);
      ops.push({ kind: 'image', img, drawW, drawH, height: drawH + 16 });
      return;
    }
    ops.push({
      kind: 'file',
      name,
      sizeText: formatAttachmentSize(size),
      height: 60,
    });
  };

  doc.body.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent ?? '').replace(/\u00A0/g, ' ').trim();
      if (t) pushWrapped(t, `400 16px ${fontFamily}`, primaryColor, 28);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.getAttribute('data-inline-att') === 'true') {
      pushAttachmentNode(el);
      return;
    }
    const nestedAtts = el.querySelectorAll<HTMLElement>('[data-inline-att="true"]');
    if (nestedAtts.length > 0 && (el.textContent ?? '').replace(/\u00A0/g, ' ').trim().length === 0) {
      nestedAtts.forEach((attEl) => pushAttachmentNode(attEl));
      return;
    }
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1') {
      pushWrapped(el.textContent ?? '', `700 26px ${fontFamily}`, primaryColor, 38);
      ops.push({ kind: 'gap', height: 8 });
      return;
    }
    if (tag === 'h2') {
      ops.push({ kind: 'gap', height: 6 });
      pushWrapped(el.textContent ?? '', `600 20px ${fontFamily}`, primaryColor, 30);
      return;
    }
    if (tag === 'h3') {
      ops.push({ kind: 'gap', height: 4 });
      pushWrapped(el.textContent ?? '', `600 17px ${fontFamily}`, primaryColor, 28);
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        pushWrapped(`${prefix}${li.textContent ?? ''}`, `400 16px ${fontFamily}`, primaryColor, 28, 12);
      });
      ops.push({ kind: 'gap', height: 4 });
      return;
    }
    if (tag === 'table') {
      el.querySelectorAll('tr').forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('td, th')).map((c) => (c.textContent ?? '').trim());
        pushWrapped(cells.join('  |  '), `400 14.5px ${fontFamily}`, primaryColor, 26, 8);
      });
      ops.push({ kind: 'gap', height: 6 });
      return;
    }
    if (el.getAttribute('data-checklist-item') === 'true') {
      const checked = el.getAttribute('data-checked') === 'true';
      const contentEl = el.querySelector('[data-checklist-text="true"]') ?? el;
      mctx.font = `400 16px ${fontFamily}`;
      const wrapped = wrapCanvasText(mctx, contentEl.textContent ?? '', innerWidth - 28);
      wrapped.forEach((line, idx) => {
        if (idx === 0) ops.push({ kind: 'check', text: line, checked, lineHeight: 28 });
        else ops.push({ kind: 'text', text: line, font: `400 16px ${fontFamily}`, color: checked ? secondaryColor : primaryColor, lineHeight: 28, indent: 28, strike: checked });
      });
      return;
    }
    const text = (el.textContent ?? '').replace(/\u00A0/g, ' ');
    if (!text.trim()) {
      ops.push({ kind: 'gap', height: 14 });
    } else {
      pushWrapped(text, `400 16px ${fontFamily}`, primaryColor, 28);
    }
    nestedAtts.forEach((attEl) => pushAttachmentNode(attEl));
  });

  let contentHeight = 0;
  for (const op of ops) {
    contentHeight +=
      op.kind === 'date' || op.kind === 'gap' || op.kind === 'image' || op.kind === 'file'
        ? op.height
        : op.lineHeight;
  }
  const height = Math.max(260, contentHeight + padY * 2 + 24);

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(dpr, dpr);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = isDark ? '#1e1e1e' : '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#f2b705';
  ctx.fillRect(0, 0, width, 6);

  let y = padY;
  ctx.textBaseline = 'top';

  for (const op of ops) {
    if (op.kind === 'gap') {
      y += op.height;
      continue;
    }
    if (op.kind === 'date') {
      ctx.font = `500 13px ${fontFamily}`;
      ctx.fillStyle = secondaryColor;
      ctx.textAlign = 'center';
      ctx.fillText(op.text, width / 2, y);
      ctx.textAlign = 'left';
      y += op.height;
      continue;
    }
    if (op.kind === 'image') {
      ctx.save();
      drawRoundedRectPath(ctx, padX, y + 4, op.drawW, op.drawH, 10);
      ctx.clip();
      ctx.drawImage(op.img, padX, y + 4, op.drawW, op.drawH);
      ctx.restore();
      ctx.save();
      drawRoundedRectPath(ctx, padX, y + 4, op.drawW, op.drawH, 10);
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      y += op.height;
      continue;
    }
    if (op.kind === 'file') {
      const cardW = Math.min(340, innerWidth);
      const cardH = 46;
      ctx.save();
      drawRoundedRectPath(ctx, padX, y + 4, cardW, cardH, 10);
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : '#f2f2f7';
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      ctx.font = `500 13.5px ${fontFamily}`;
      ctx.fillStyle = primaryColor;
      ctx.fillText(op.name.slice(0, 34), padX + 14, y + 12);
      ctx.font = `400 11.5px ${fontFamily}`;
      ctx.fillStyle = secondaryColor;
      ctx.fillText(op.sizeText, padX + 14, y + 30);
      y += op.height;
      continue;
    }
    if (op.kind === 'check') {
      const cx = padX + 9;
      const cy = y + 11;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      if (op.checked) {
        ctx.fillStyle = isDark ? '#ffd60a' : '#f2b705';
        ctx.fill();
        ctx.strokeStyle = isDark ? '#1c1c1e' : '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 3.5, cy);
        ctx.lineTo(cx - 1, cy + 2.8);
        ctx.lineTo(cx + 3.8, cy - 2.8);
        ctx.stroke();
      } else {
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.font = `400 16px ${fontFamily}`;
      ctx.fillStyle = op.checked ? secondaryColor : primaryColor;
      ctx.fillText(op.text, padX + 28, y + 3);
      if (op.checked) {
        const w = ctx.measureText(op.text).width;
        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(padX + 28, y + 12);
        ctx.lineTo(padX + 28 + w, y + 12);
        ctx.stroke();
      }
      y += op.lineHeight;
      continue;
    }
    ctx.font = op.font;
    ctx.fillStyle = op.color;
    const x = padX + (op.indent ?? 0);
    ctx.fillText(op.text, x, y + 3);
    if (op.strike) {
      const w = ctx.measureText(op.text).width;
      ctx.strokeStyle = op.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y + 12);
      ctx.lineTo(x + w, y + 12);
      ctx.stroke();
    }
    y += op.lineHeight;
  }

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getSafeNoteFilename(note, fallbackTitle)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
