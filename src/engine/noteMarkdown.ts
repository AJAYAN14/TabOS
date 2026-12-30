import type { NoteItem } from '../types';
import {
  escapeHtml,
  getNoteEditableHtml,
  htmlToPlainText,
  plainTextToHtml,
  sanitizeNoteHtml,
} from '../components/modals/notepad/notesUtils';

export interface NoteChecklistEntry {
  index: number;
  text: string;
  checked: boolean;
}

export interface ToggleChecklistResult {
  text: string;
  bodyHtml: string;
  changed: boolean;
  index: number;
  matchedText: string;
  nextChecked: boolean;
}

const MARKDOWN_BLOCK_RE =
  /(?:^|\n)(?:#{1,3}\s+|```|[-*•]\s+\[[ xX]\]\s+|[☐☑]\s*|[-*]\s+|\d+\.\s+|\|.+\|)/;
const MARKDOWN_INLINE_RE = /(?:\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|\*[^*\n]+\*)/;

export function hasMarkdownSyntax(raw: string): boolean {
  if (!raw) return false;
  return MARKDOWN_BLOCK_RE.test(raw) || MARKDOWN_INLINE_RE.test(raw);
}

function renderInlineMarkdown(raw: string): string {
  const escaped = escapeHtml(raw);
  const codeTokens: string[] = [];
  let text = escaped.replace(/`([^`\n]+)`/g, (_, code: string) => {
    const token = `\u0000CODE${codeTokens.length}\u0000`;
    codeTokens.push(`<code>${code}</code>`);
    return token;
  });
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  text = text.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>');
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, idx: string) => codeTokens[Number(idx)] ?? '');
  return text;
}

function buildChecklistItemHtml(checked: boolean, contentHtml: string): string {
  const checkedAttr = checked ? 'true' : 'false';
  const inner = contentHtml.length > 0 ? contentHtml : '<br>';
  return `<div data-checklist-item="true" data-checked="${checkedAttr}"><button type="button" data-checklist-toggle="true" contenteditable="false" role="checkbox" aria-checked="${checkedAttr}"></button><span data-checklist-text="true">${inner}</span></div>`;
}

function parseTableRowCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = parseTableRowCells(trimmed);
  return cells.length >= 1 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function markdownToNoteHtml(raw: string): string {
  if (!raw) return '<div><br></div>';
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^```/.test(line.trim())) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(`<pre>${escapeHtml(codeLines.join('\n'))}</pre>`);
      continue;
    }

    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headerCells = parseTableRowCells(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim().length > 0) {
        bodyRows.push(parseTableRowCells(lines[i]));
        i += 1;
      }
      const colCount = Math.max(
        headerCells.length,
        ...bodyRows.map((row) => row.length)
      );
      const renderCells = (cells: string[], tag: 'th' | 'td') =>
        Array.from({ length: colCount }, (_, idx) => {
          const val = cells[idx] ?? '';
          return `<${tag}>${val ? renderInlineMarkdown(val) : '<br>'}</${tag}>`;
        }).join('');
      const theadHtml = `<tr>${renderCells(headerCells, 'th')}</tr>`;
      const tbodyHtml = bodyRows
        .map((row) => `<tr>${renderCells(row, 'td')}</tr>`)
        .join('');
      blocks.push(`<table data-note-table="true"><tbody>${theadHtml}${tbodyHtml}</tbody></table>`);
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${renderInlineMarkdown(headingMatch[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    const mdCheckMatch = line.match(/^\s*[-*•]\s+\[([ xX])\]\s*(.*)$/);
    if (mdCheckMatch) {
      const checked = mdCheckMatch[1].toLowerCase() === 'x';
      blocks.push(buildChecklistItemHtml(checked, renderInlineMarkdown(mdCheckMatch[2])));
      i += 1;
      continue;
    }

    const symbolCheckMatch = line.match(/^\s*([☐☑])\s*(.*)$/);
    if (symbolCheckMatch) {
      const checked = symbolCheckMatch[1] === '☑';
      blocks.push(buildChecklistItemHtml(checked, renderInlineMarkdown(symbolCheckMatch[2])));
      i += 1;
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        /^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*[-*•]\s+\[[ xX]\]\s*/.test(lines[i])
      ) {
        const content = lines[i].replace(/^\s*[-*•]\s+/, '');
        items.push(`<li>${content ? renderInlineMarkdown(content) : '<br>'}</li>`);
        i += 1;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*\d+\.\s+/, '');
        items.push(`<li>${content ? renderInlineMarkdown(content) : '<br>'}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    if (line.trim().length === 0) {
      blocks.push('<div><br></div>');
      i += 1;
      continue;
    }

    blocks.push(`<div>${renderInlineMarkdown(line)}</div>`);
    i += 1;
  }

  const rawHtml = blocks.join('');
  return typeof DOMParser !== 'undefined' ? sanitizeNoteHtml(rawHtml) : rawHtml;
}

export function buildNoteContentFromInput(
  raw: string,
  format: 'plain' | 'markdown' | 'auto' = 'auto'
): { text: string; bodyHtml: string } {
  const normalized = raw.replace(/\r\n?/g, '\n');
  const useMarkdown =
    format === 'markdown' || (format === 'auto' && hasMarkdownSyntax(normalized));
  const bodyHtml = useMarkdown
    ? markdownToNoteHtml(normalized)
    : plainTextToHtml(normalized);
  const text =
    typeof DOMParser !== 'undefined'
      ? htmlToPlainText(bodyHtml)
      : normalized
          .replace(/^(#{1,3})\s+/gm, '')
          .replace(/^\s*[-*]\s+\[([ xX])\]\s*/gm, (_, mark: string) =>
            mark.toLowerCase() === 'x' ? '☑ ' : '☐ '
          )
          .replace(/^\s*[-*]\s+/gm, '• ')
          .replace(/\*\*([^*\n]+)\*\*/g, '$1')
          .replace(/~~([^~\n]+)~~/g, '$1')
          .replace(/`([^`\n]+)`/g, '$1')
          .trim();
  return { text, bodyHtml };
}

export function extractChecklistItems(note: NoteItem): NoteChecklistEntry[] {
  if (typeof DOMParser !== 'undefined' && note.bodyHtml && note.bodyHtml.includes('data-checklist-item')) {
    const doc = new DOMParser().parseFromString(sanitizeNoteHtml(note.bodyHtml), 'text/html');
    const nodes = Array.from(doc.body.querySelectorAll<HTMLElement>('[data-checklist-item="true"]'));
    return nodes.map((node, index) => {
      const checked = node.getAttribute('data-checked') === 'true';
      const textEl = node.querySelector('[data-checklist-text="true"]') ?? node;
      const text = (textEl.textContent ?? '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ').trim();
      return { index, text, checked };
    });
  }

  const lines = (note.text || '').replace(/\r\n?/g, '\n').split('\n');
  const items: NoteChecklistEntry[] = [];
  for (const line of lines) {
    const sym = line.match(/^\s*([☐☑])\s*(.*)$/);
    if (sym) {
      items.push({ index: items.length, text: sym[2].trim(), checked: sym[1] === '☑' });
      continue;
    }
    const md = line.match(/^\s*[-*•]\s+\[([ xX])\]\s*(.*)$/);
    if (md) {
      items.push({ index: items.length, text: md[2].trim(), checked: md[1].toLowerCase() === 'x' });
    }
  }
  return items;
}

export function toggleChecklistItemInNote(
  note: NoteItem,
  target: { index?: number; text?: string; checked?: boolean }
): ToggleChecklistResult | null {
  const entries = extractChecklistItems(note);
  if (entries.length === 0) return null;

  let hit: NoteChecklistEntry | undefined;
  if (
    typeof target.index === 'number' &&
    Number.isInteger(target.index) &&
    target.index >= 0 &&
    target.index < entries.length
  ) {
    hit = entries[target.index];
  } else if (typeof target.text === 'string' && target.text.trim()) {
    const needle = target.text.trim().toLowerCase();
    hit =
      entries.find((e) => e.text.toLowerCase() === needle) ??
      entries.find((e) => e.text.toLowerCase().includes(needle));
  }
  if (!hit) return null;

  const nextChecked = typeof target.checked === 'boolean' ? target.checked : !hit.checked;
  const changed = nextChecked !== hit.checked;

  if (typeof DOMParser !== 'undefined') {
    const editableHtml = getNoteEditableHtml(note);
    const doc = new DOMParser().parseFromString(editableHtml, 'text/html');
    const nodes = Array.from(doc.body.querySelectorAll<HTMLElement>('[data-checklist-item="true"]'));
    if (nodes[hit.index]) {
      const row = nodes[hit.index];
      row.setAttribute('data-checked', nextChecked ? 'true' : 'false');
      const btn = row.querySelector('[data-checklist-toggle="true"]');
      if (btn) {
        btn.setAttribute('aria-checked', nextChecked ? 'true' : 'false');
      }
      const nextHtml = sanitizeNoteHtml(doc.body.innerHTML);
      const nextText = htmlToPlainText(nextHtml);
      return {
        text: nextText,
        bodyHtml: nextHtml,
        changed,
        index: hit.index,
        matchedText: hit.text,
        nextChecked,
      };
    }
  }

  const lines = (note.text || '').replace(/\r\n?/g, '\n').split('\n');
  let cursor = -1;
  const nextLines = lines.map((line) => {
    const sym = line.match(/^(\s*)([☐☑])(\s*.*)$/);
    if (sym) {
      cursor += 1;
      if (cursor === hit!.index) {
        return `${sym[1]}${nextChecked ? '☑' : '☐'}${sym[3]}`;
      }
      return line;
    }
    const md = line.match(/^(\s*[-*•]\s+\[)([ xX])(\]\s*.*)$/);
    if (md) {
      cursor += 1;
      if (cursor === hit!.index) {
        return `${md[1]}${nextChecked ? 'x' : ' '}${md[3]}`;
      }
    }
    return line;
  });
  const nextText = nextLines.join('\n');
  return {
    text: nextText,
    bodyHtml: markdownToNoteHtml(nextText),
    changed,
    index: hit.index,
    matchedText: hit.text,
    nextChecked,
  };
}

export function appendContentToNote(
  note: NoteItem,
  content: string,
  format: 'plain' | 'markdown' | 'auto' = 'auto'
): { text: string; bodyHtml: string } {
  const existingHtml =
    note.bodyHtml && note.bodyHtml.trim().length > 0
      ? typeof DOMParser !== 'undefined'
        ? sanitizeNoteHtml(note.bodyHtml)
        : note.bodyHtml
      : note.text.trim().length > 0
      ? plainTextToHtml(note.text)
      : '';
  const appended = buildNoteContentFromInput(content, format);
  const bodyHtml = existingHtml ? `${existingHtml}${appended.bodyHtml}` : appended.bodyHtml;
  const text =
    typeof DOMParser !== 'undefined'
      ? htmlToPlainText(bodyHtml)
      : [note.text.trim(), appended.text.trim()].filter(Boolean).join('\n');
  return { text, bodyHtml };
}

export function extractNoteTitleAndPreview(
  note: NoteItem,
  untitledFallback = '无标题备忘录'
): { title: string; preview: string } {
  const lines = (note.text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return {
      title: untitledFallback,
      preview: (note.attachments?.length ?? 0) > 0 ? `${note.attachments!.length} 个附件` : '',
    };
  }
  return {
    title: lines[0].slice(0, 80),
    preview: lines.slice(1).join(' ').slice(0, 160),
  };
}
