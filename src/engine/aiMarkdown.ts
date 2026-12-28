import { isSafeHttpLikeUrl } from '../platform/browser';

export type MarkdownInlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'strong_em'; children: MarkdownInlineNode[] }
  | { type: 'del'; children: MarkdownInlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; children: MarkdownInlineNode[] }
  | { type: 'br' };

export type MarkdownTextAlign = 'left' | 'center' | 'right';

export interface MarkdownListItem {
  checked?: boolean;
  children: MarkdownInlineNode[];
  subBlocks: MarkdownBlockNode[];
}

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: MarkdownInlineNode[] }
  | { type: 'paragraph'; children: MarkdownInlineNode[] }
  | { type: 'list'; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { type: 'blockquote'; blocks: MarkdownBlockNode[] }
  | { type: 'code_block'; lang: string; code: string; closed: boolean }
  | { type: 'hr' }
  | {
      type: 'table';
      aligns: Array<MarkdownTextAlign | undefined>;
      headers: MarkdownInlineNode[][];
      rows: MarkdownInlineNode[][][];
    };

const MAX_BLOCK_DEPTH = 4;
const MAX_INLINE_DEPTH = 8;

const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/;
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;
const HR_RE = /^ {0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const BLOCKQUOTE_RE = /^ {0,3}> ?(.*)$/;
const UL_ITEM_RE = /^( *)([-*+])[ \t]+(.*)$/;
const OL_ITEM_RE = /^( *)(\d{1,9})([.)])[ \t]+(.*)$/;
const TASK_PREFIX_RE = /^\[([ xX])\][ \t]+(.*)$/;
const TABLE_SEP_CELL_RE = /^:?-{1,}:?$/;
const SAFE_LANG_RE = /^[a-zA-Z0-9_+#.-]+$/;
const ESCAPABLE_CHAR_RE = /^[\\`*_{}[\]()#+\-.!~|]/;
const ASCII_WORD_RE = /[A-Za-z0-9_]/;
const ASCII_ALNUM_RE = /[A-Za-z0-9]/;
const EXPLICIT_HTTP_SCHEME_RE = /^https?:\/\//i;
const AUTOLINK_STOP_CHAR_RE = /[\s<>"'`\u3000-\u303F\uFF00-\uFFEF\u4E00-\u9FFF]/;
const AUTOLINK_TRAILING_PUNCT_RE = /[.,;:!?)\]}>]$/;

function expandLeadingTabs(line: string): string {
  let i = 0;
  let spaces = '';
  while (i < line.length && (line[i] === ' ' || line[i] === '\t')) {
    spaces += line[i] === '\t' ? '  ' : ' ';
    i += 1;
  }
  return spaces + line.slice(i);
}

function getIndentWidth(line: string): number {
  let width = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === ' ') width += 1;
    else if (line[i] === '\t') width += 2;
    else break;
  }
  return width;
}

function countRepeatedChar(text: string, start: number, ch: string): number {
  let count = 0;
  while (start + count < text.length && text[start + count] === ch) {
    count += 1;
  }
  return count;
}

function findClosingBackticks(text: string, openStart: number, tickLen: number): number {
  let i = openStart + tickLen;
  while (i < text.length) {
    if (text[i] === '`') {
      const runLen = countRepeatedChar(text, i, '`');
      if (runLen === tickLen) {
        return i;
      }
      i += runLen;
      continue;
    }
    i += 1;
  }
  return -1;
}

function findClosingDoubleStar(line: string, start: number): number {
  let i = start;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const tickLen = countRepeatedChar(line, i, '`');
      const closeTick = findClosingBackticks(line, i, tickLen);
      i = closeTick !== -1 ? closeTick + tickLen : i + tickLen;
      continue;
    }
    if (ch === '*') {
      const runLen = countRepeatedChar(line, i, '*');
      if (runLen === 2) {
        return i;
      }
      i += runLen;
      continue;
    }
    i += 1;
  }
  return -1;
}

/**
 * 在保护行内代码与转义字符的前提下，修剪单行内成对 `**...**` 内侧紧邻的多余空白，
 * 兼容中文回复中类似 `**明天（12/26 周六） **:` 的非标准加粗写法，同时避免误伤幂运算符 `2 ** 3 ** 4`。
 */
export function normalizeInlineEmphasis(line: string): string {
  if (!line.includes('**')) return line;
  let out = '';
  let i = 0;

  while (i < line.length) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length) {
      out += line.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '`') {
      const tickLen = countRepeatedChar(line, i, '`');
      const closeTick = findClosingBackticks(line, i, tickLen);
      if (closeTick !== -1) {
        out += line.slice(i, closeTick + tickLen);
        i = closeTick + tickLen;
      } else {
        out += line.slice(i, i + tickLen);
        i += tickLen;
      }
      continue;
    }
    if (ch === '*') {
      const runLen = countRepeatedChar(line, i, '*');
      if (runLen !== 2) {
        out += line.slice(i, i + runLen);
        i += runLen;
        continue;
      }
      const closeIdx = findClosingDoubleStar(line, i + 2);
      if (closeIdx === -1) {
        out += '**';
        i += 2;
        continue;
      }
      const inner = line.slice(i + 2, closeIdx);
      const trimmed = inner.trim();
      const prevChar = i > 0 ? line[i - 1] : '';
      const nextChar = closeIdx + 2 < line.length ? line[closeIdx + 2] : '';
      const looksLikePowerOp =
        trimmed.length > 0 &&
        /^\s/.test(inner) &&
        /\s$/.test(inner) &&
        (prevChar === '' || /\s/.test(prevChar)) &&
        (nextChar === '' || /\s/.test(nextChar)) &&
        /^[\d.]+$/.test(trimmed);

      if (!trimmed || looksLikePowerOp) {
        out += line.slice(i, closeIdx + 2);
      } else {
        out += `**${trimmed}**`;
      }
      i = closeIdx + 2;
      continue;
    }
    out += ch;
    i += 1;
  }

  return out;
}

function pushTextNode(nodes: MarkdownInlineNode[], value: string): void {
  if (!value) return;
  const last = nodes[nodes.length - 1];
  if (last && last.type === 'text') {
    last.value += value;
  } else {
    nodes.push({ type: 'text', value });
  }
}

function findSafeClosingMarker(
  text: string,
  marker: string,
  from: number,
  options?: { wordBoundary?: boolean; exactStarRun?: boolean }
): number {
  const mLen = marker.length;
  const markerChar = marker[0];
  let i = from;

  while (i <= text.length - mLen) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const tickLen = countRepeatedChar(text, i, '`');
      const closeTick = findClosingBackticks(text, i, tickLen);
      i = closeTick !== -1 ? closeTick + tickLen : i + tickLen;
      continue;
    }
    if (ch === markerChar) {
      if (options?.exactStarRun && markerChar === '*') {
        const runLen = countRepeatedChar(text, i, '*');
        if (runLen < mLen) {
          i += runLen;
          continue;
        }
        if (runLen > mLen && mLen === 1) {
          i += runLen;
          continue;
        }
        const closePos = mLen === 2 && runLen === 3 ? i + 1 : i;
        const prevChar = closePos > 0 ? text[closePos - 1] : '';
        if (prevChar && !/\s/.test(prevChar) && closePos > from) {
          return closePos;
        }
        i += runLen;
        continue;
      }

      if (text.startsWith(marker, i)) {
        const prevChar = i > 0 ? text[i - 1] : '';
        const nextChar = i + mLen < text.length ? text[i + mLen] : '';
        const boundaryOk = !options?.wordBoundary || !nextChar || !ASCII_WORD_RE.test(nextChar);
        if (prevChar && !/\s/.test(prevChar) && i > from && boundaryOk) {
          return i;
        }
        i += mLen;
        continue;
      }
    }
    i += 1;
  }

  return -1;
}

function parseLinkAt(
  text: string,
  start: number,
  depth: number
): { node: MarkdownInlineNode; nextIndex: number } | null {
  if (depth >= MAX_INLINE_DEPTH || text[start] !== '[') return null;

  let i = start + 1;
  let bracketDepth = 1;
  while (i < text.length && bracketDepth > 0) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const tickLen = countRepeatedChar(text, i, '`');
      const closeTick = findClosingBackticks(text, i, tickLen);
      i = closeTick !== -1 ? closeTick + tickLen : i + tickLen;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth -= 1;
    i += 1;
  }

  if (bracketDepth !== 0) return null;
  const labelEnd = i - 1;
  if (text[i] !== '(') return null;

  let j = i + 1;
  let parenDepth = 1;
  while (j < text.length && parenDepth > 0) {
    const ch = text[j];
    if (ch === '\\' && j + 1 < text.length) {
      j += 2;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth -= 1;
    else if (ch === '\n') return null;
    j += 1;
  }

  if (parenDepth !== 0) return null;
  const rawLabel = text.slice(start + 1, labelEnd);
  const rawTarget = text.slice(i + 1, j - 1).trim();
  if (!rawLabel || !rawTarget) return null;

  const urlPart = rawTarget.startsWith('<') && rawTarget.includes('>')
    ? rawTarget.slice(1, rawTarget.indexOf('>')).trim()
    : rawTarget.split(/\s+/)[0] ?? '';

  if (!EXPLICIT_HTTP_SCHEME_RE.test(urlPart) || !isSafeHttpLikeUrl(urlPart)) {
    return null;
  }

  return {
    node: {
      type: 'link',
      href: urlPart,
      children: parseInlineSegment(rawLabel, depth + 1),
    },
    nextIndex: j,
  };
}

function trimAutolinkTrailingPunctuation(raw: string): string {
  let end = raw.length;
  while (end > 0) {
    const ch = raw[end - 1];
    if (!AUTOLINK_TRAILING_PUNCT_RE.test(ch)) break;
    if (ch === ')') {
      const slice = raw.slice(0, end);
      const opens = (slice.match(/\(/g) ?? []).length;
      const closes = (slice.match(/\)/g) ?? []).length;
      if (closes <= opens) break;
    } else if (ch === ']') {
      const slice = raw.slice(0, end);
      const opens = (slice.match(/\[/g) ?? []).length;
      const closes = (slice.match(/\]/g) ?? []).length;
      if (closes <= opens) break;
    }
    end -= 1;
  }
  return raw.slice(0, end);
}

function parseAutolinkAt(
  text: string,
  start: number
): { node: MarkdownInlineNode; nextIndex: number } | null {
  if (text[start] !== 'h' && text[start] !== 'H') return null;
  const prevChar = start > 0 ? text[start - 1] : '';
  if (prevChar && ASCII_WORD_RE.test(prevChar)) return null;

  const rest = text.slice(start);
  if (!EXPLICIT_HTTP_SCHEME_RE.test(rest)) return null;

  let end = start;
  while (end < text.length && !AUTOLINK_STOP_CHAR_RE.test(text[end])) {
    end += 1;
  }
  const candidate = trimAutolinkTrailingPunctuation(text.slice(start, end));
  if (!candidate || !EXPLICIT_HTTP_SCHEME_RE.test(candidate) || !isSafeHttpLikeUrl(candidate)) {
    return null;
  }

  return {
    node: {
      type: 'link',
      href: candidate,
      children: [{ type: 'text', value: candidate }],
    },
    nextIndex: start + candidate.length,
  };
}

function parseInlineSegment(text: string, depth: number): MarkdownInlineNode[] {
  const nodes: MarkdownInlineNode[] = [];
  if (!text) return nodes;
  if (depth >= MAX_INLINE_DEPTH) {
    nodes.push({ type: 'text', value: text });
    return nodes;
  }

  // 当某个定界符从位置 pos 起再无合法闭合时，后续更靠后的同种定界符也必然无法闭合，确保最坏情况保持线性耗时。
  const noClosingMarkers = new Set<string>();
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (ch === '\n') {
      nodes.push({ type: 'br' });
      i += 1;
      continue;
    }

    if (ch === '\\' && i + 1 < text.length && ESCAPABLE_CHAR_RE.test(text[i + 1])) {
      pushTextNode(nodes, text[i + 1]);
      i += 2;
      continue;
    }

    if (ch === '`') {
      const tickLen = countRepeatedChar(text, i, '`');
      const closeIdx = findClosingBackticks(text, i, tickLen);
      if (closeIdx !== -1) {
        let codeValue = text.slice(i + tickLen, closeIdx);
        if (
          codeValue.length >= 2 &&
          codeValue.startsWith(' ') &&
          codeValue.endsWith(' ') &&
          codeValue.trim().length > 0
        ) {
          codeValue = codeValue.slice(1, -1);
        }
        nodes.push({ type: 'code', value: codeValue });
        i = closeIdx + tickLen;
        continue;
      }
      pushTextNode(nodes, text.slice(i, i + tickLen));
      i += tickLen;
      continue;
    }

    if (ch === '[') {
      const link = parseLinkAt(text, i, depth);
      if (link) {
        nodes.push(link.node);
        i = link.nextIndex;
        continue;
      }
      pushTextNode(nodes, '[');
      i += 1;
      continue;
    }

    if (ch === 'h' || ch === 'H') {
      const autolink = parseAutolinkAt(text, i);
      if (autolink) {
        nodes.push(autolink.node);
        i = autolink.nextIndex;
        continue;
      }
    }

    if (ch === '*' || ch === '_') {
      const runLen = countRepeatedChar(text, i, ch);
      const prevChar = i > 0 ? text[i - 1] : '';
      const isUnderscore = ch === '_';
      const openBoundaryOk = !isUnderscore || !prevChar || !ASCII_WORD_RE.test(prevChar);

      if (openBoundaryOk && runLen >= 3) {
        const marker = ch.repeat(3);
        const nextChar = i + 3 < text.length ? text[i + 3] : '';
        if (nextChar && !/\s/.test(nextChar) && !noClosingMarkers.has(marker)) {
          const closeIdx = findSafeClosingMarker(text, marker, i + 3, {
            wordBoundary: isUnderscore,
            exactStarRun: !isUnderscore,
          });
          if (closeIdx !== -1) {
            nodes.push({
              type: 'strong_em',
              children: parseInlineSegment(text.slice(i + 3, closeIdx), depth + 1),
            });
            i = closeIdx + 3;
            continue;
          }
          noClosingMarkers.add(marker);
        }
      }

      if (openBoundaryOk && runLen >= 2) {
        const marker = ch.repeat(2);
        const nextChar = i + 2 < text.length ? text[i + 2] : '';
        if (nextChar && !/\s/.test(nextChar) && !noClosingMarkers.has(marker)) {
          const closeIdx = findSafeClosingMarker(text, marker, i + 2, {
            wordBoundary: isUnderscore,
            exactStarRun: !isUnderscore,
          });
          if (closeIdx !== -1) {
            nodes.push({
              type: 'strong',
              children: parseInlineSegment(text.slice(i + 2, closeIdx), depth + 1),
            });
            i = closeIdx + 2;
            continue;
          }
          noClosingMarkers.add(marker);
        }
      }

      if (openBoundaryOk && runLen === 1) {
        const nextChar = i + 1 < text.length ? text[i + 1] : '';
        if (nextChar && !/\s/.test(nextChar) && !noClosingMarkers.has(ch)) {
          const closeIdx = findSafeClosingMarker(text, ch, i + 1, {
            wordBoundary: isUnderscore,
            exactStarRun: !isUnderscore,
          });
          if (closeIdx !== -1) {
            nodes.push({
              type: 'em',
              children: parseInlineSegment(text.slice(i + 1, closeIdx), depth + 1),
            });
            i = closeIdx + 1;
            continue;
          }
          noClosingMarkers.add(ch);
        }
      }

      // 连续未闭合的 `*`（如超长重复星号）直接跳过整段，避免反复进入相同分支。
      if (runLen > 3 && !ASCII_ALNUM_RE.test(ch)) {
        pushTextNode(nodes, text.slice(i, i + runLen));
        i += runLen;
        continue;
      }

      pushTextNode(nodes, text.slice(i, i + runLen));
      i += runLen;
      continue;
    }

    if (ch === '~' && text[i + 1] === '~') {
      const nextChar = i + 2 < text.length ? text[i + 2] : '';
      if (nextChar && !/\s/.test(nextChar) && !noClosingMarkers.has('~~')) {
        const closeIdx = findSafeClosingMarker(text, '~~', i + 2);
        if (closeIdx !== -1) {
          nodes.push({
            type: 'del',
            children: parseInlineSegment(text.slice(i + 2, closeIdx), depth + 1),
          });
          i = closeIdx + 2;
          continue;
        }
        noClosingMarkers.add('~~');
      }
      pushTextNode(nodes, '~~');
      i += 2;
      continue;
    }

    pushTextNode(nodes, ch);
    i += 1;
  }

  return nodes;
}

export function parseInlineMarkdown(text: string): MarkdownInlineNode[] {
  const normalized = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => normalizeInlineEmphasis(line))
    .join('\n');
  return parseInlineSegment(normalized, 0);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  let i = 0;

  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      current += '|';
      i += 2;
      continue;
    }
    if (ch === '`') {
      const tickLen = countRepeatedChar(trimmed, i, '`');
      const closeTick = findClosingBackticks(trimmed, i, tickLen);
      if (closeTick !== -1) {
        current += trimmed.slice(i, closeTick + tickLen);
        i = closeTick + tickLen;
        continue;
      }
      current += trimmed.slice(i, i + tickLen);
      i += tickLen;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }

  cells.push(current.trim());
  return cells;
}

function parseTableSeparator(line: string): Array<MarkdownTextAlign | undefined> | null {
  if (!line.includes('|') && !line.trim().startsWith(':')) return null;
  if (!line.includes('|')) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const aligns: Array<MarkdownTextAlign | undefined> = [];
  for (const cell of cells) {
    if (!TABLE_SEP_CELL_RE.test(cell)) return null;
    if (cell.startsWith(':') && cell.endsWith(':')) aligns.push('center');
    else if (cell.endsWith(':')) aligns.push('right');
    else if (cell.startsWith(':')) aligns.push('left');
    else aligns.push(undefined);
  }
  return aligns;
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line.trim()) return true;
  if (FENCE_OPEN_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (BLOCKQUOTE_RE.test(line)) return true;
  if (UL_ITEM_RE.test(line) || OL_ITEM_RE.test(line)) return true;
  if (
    index + 1 < lines.length &&
    line.includes('|') &&
    parseTableSeparator(lines[index + 1]) !== null
  ) {
    return true;
  }
  return false;
}

function parseListBlock(
  lines: string[],
  startIndex: number,
  depth: number
): { node: MarkdownBlockNode; nextIndex: number } {
  const firstLine = expandLeadingTabs(lines[startIndex]);
  const ulFirst = firstLine.match(UL_ITEM_RE);
  const olFirst = firstLine.match(OL_ITEM_RE);
  const ordered = Boolean(!ulFirst && olFirst);
  const baseIndent = getIndentWidth(firstLine);
  const start = olFirst ? Math.max(0, Number.parseInt(olFirst[2], 10) || 1) : 1;

  const items: MarkdownListItem[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const rawLine = lines[i];
    if (!rawLine.trim()) {
      let nextNonEmpty = i + 1;
      while (nextNonEmpty < lines.length && !lines[nextNonEmpty].trim()) {
        nextNonEmpty += 1;
      }
      if (nextNonEmpty >= lines.length) {
        i = nextNonEmpty;
        break;
      }
      const nextExpanded = expandLeadingTabs(lines[nextNonEmpty]);
      const nextMatch = ordered ? nextExpanded.match(OL_ITEM_RE) : nextExpanded.match(UL_ITEM_RE);
      const nextIndent = getIndentWidth(nextExpanded);
      if (nextMatch && nextIndent === baseIndent) {
        i = nextNonEmpty;
        continue;
      }
      if (nextIndent > baseIndent && items.length > 0 && depth < MAX_BLOCK_DEPTH) {
        const subLines: string[] = [];
        let j = nextNonEmpty;
        while (j < lines.length) {
          if (!lines[j].trim()) {
            subLines.push('');
            j += 1;
            continue;
          }
          const expJ = expandLeadingTabs(lines[j]);
          if (getIndentWidth(expJ) <= baseIndent) break;
          subLines.push(expJ.slice(Math.min(baseIndent + 2, getIndentWidth(expJ))));
          j += 1;
        }
        while (subLines.length > 0 && !subLines[subLines.length - 1].trim()) {
          subLines.pop();
        }
        if (subLines.length > 0) {
          items[items.length - 1].subBlocks.push(...parseBlocks(subLines, depth + 1));
          i = j;
          continue;
        }
      }
      break;
    }

    const expanded = expandLeadingTabs(rawLine);
    const indent = getIndentWidth(expanded);
    const match = ordered ? expanded.match(OL_ITEM_RE) : expanded.match(UL_ITEM_RE);

    if (!match || indent !== baseIndent) {
      if (indent > baseIndent && items.length > 0 && depth < MAX_BLOCK_DEPTH) {
        const isNestedList = UL_ITEM_RE.test(expanded) || OL_ITEM_RE.test(expanded);
        const isNestedFence = FENCE_OPEN_RE.test(expanded.trimStart());
        const isNestedQuote = BLOCKQUOTE_RE.test(expanded.trimStart());
        if (isNestedList || isNestedFence || isNestedQuote) {
          const subLines: string[] = [];
          let j = i;
          while (j < lines.length) {
            if (!lines[j].trim()) {
              subLines.push('');
              j += 1;
              continue;
            }
            const expJ = expandLeadingTabs(lines[j]);
            const expIndent = getIndentWidth(expJ);
            if (expIndent <= baseIndent) break;
            subLines.push(expJ.slice(Math.min(indent, expIndent)));
            j += 1;
          }
          while (subLines.length > 0 && !subLines[subLines.length - 1].trim()) {
            subLines.pop();
          }
          items[items.length - 1].subBlocks.push(...parseBlocks(subLines, depth + 1));
          i = j;
          continue;
        }

        const currentItem = items[items.length - 1];
        const continuation = expanded.trim();
        if (continuation) {
          currentItem.children.push({ type: 'br' });
          currentItem.children.push(...parseInlineMarkdown(continuation));
          i += 1;
          continue;
        }
      }
      break;
    }

    let contentText = ordered ? match[4] : match[3];
    let checked: boolean | undefined;
    if (!ordered) {
      const taskMatch = contentText.match(TASK_PREFIX_RE);
      if (taskMatch) {
        checked = taskMatch[1].toLowerCase() === 'x';
        contentText = taskMatch[2];
      }
    }

    items.push({
      ...(checked !== undefined ? { checked } : {}),
      children: parseInlineMarkdown(contentText),
      subBlocks: [],
    });
    i += 1;
  }

  return {
    node: { type: 'list', ordered, start, items },
    nextIndex: i,
  };
}

function parseBlocks(lines: string[], depth: number): MarkdownBlockNode[] {
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fenceMatch = line.match(FENCE_OPEN_RE);
    if (fenceMatch) {
      const fenceToken = fenceMatch[1];
      const fenceChar = fenceToken[0];
      const fenceLen = fenceToken.length;
      const rawLang = fenceMatch[2].trim().split(/\s+/)[0] ?? '';
      const lang = SAFE_LANG_RE.test(rawLang) ? rawLang : '';
      const codeLines: string[] = [];
      let closed = false;
      let j = i + 1;

      while (j < lines.length) {
        const closeLine = lines[j];
        const trimmedStart = closeLine.replace(/^ {0,3}/, '');
        if (
          trimmedStart.startsWith(fenceChar.repeat(fenceLen)) &&
          trimmedStart.slice(countRepeatedChar(trimmedStart, 0, fenceChar)).trim() === ''
        ) {
          closed = true;
          j += 1;
          break;
        }
        codeLines.push(closeLine);
        j += 1;
      }

      blocks.push({
        type: 'code_block',
        lang,
        code: codeLines.join('\n'),
        closed,
      });
      i = j;
      continue;
    }

    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4;
      blocks.push({
        type: 'heading',
        level,
        children: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    if (BLOCKQUOTE_RE.test(line) && depth < MAX_BLOCK_DEPTH) {
      const quoteLines: string[] = [];
      let j = i;
      while (j < lines.length) {
        const qMatch = lines[j].match(BLOCKQUOTE_RE);
        if (!qMatch) break;
        quoteLines.push(qMatch[1]);
        j += 1;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseBlocks(quoteLines, depth + 1),
      });
      i = j;
      continue;
    }

    if (i + 1 < lines.length && line.includes('|')) {
      const aligns = parseTableSeparator(lines[i + 1]);
      if (aligns) {
        const headerCells = splitTableRow(line);
        if (headerCells.length === aligns.length) {
          const colCount = headerCells.length;
          const headers = headerCells.map((cell) => parseInlineMarkdown(cell));
          const rows: MarkdownInlineNode[][][] = [];
          let j = i + 2;
          while (j < lines.length) {
            const rowLine = lines[j];
            if (!rowLine.trim() || !rowLine.includes('|')) break;
            if (
              FENCE_OPEN_RE.test(rowLine) ||
              HEADING_RE.test(rowLine) ||
              BLOCKQUOTE_RE.test(rowLine) ||
              HR_RE.test(rowLine)
            ) {
              break;
            }
            const parsedCells = splitTableRow(rowLine);
            const normalizedRow: MarkdownInlineNode[][] = [];
            for (let c = 0; c < colCount; c += 1) {
              normalizedRow.push(parseInlineMarkdown(parsedCells[c] ?? ''));
            }
            rows.push(normalizedRow);
            j += 1;
          }
          blocks.push({ type: 'table', aligns, headers, rows });
          i = j;
          continue;
        }
      }
    }

    if (UL_ITEM_RE.test(line) || OL_ITEM_RE.test(line)) {
      const parsedList = parseListBlock(lines, i, depth);
      blocks.push(parsedList.node);
      i = parsedList.nextIndex;
      continue;
    }

    const paragraphLines: string[] = [line];
    let j = i + 1;
    while (j < lines.length && !isBlockStart(lines, j)) {
      paragraphLines.push(lines[j]);
      j += 1;
    }
    blocks.push({
      type: 'paragraph',
      children: parseInlineMarkdown(paragraphLines.join('\n')),
    });
    i = j;
  }

  return blocks;
}

/**
 * 将 AI 回复文本解析为结构化 Markdown 块级节点树（纯前端线性解析，无 HTML 拼接）。
 */
export function parseAiMarkdown(source: string): MarkdownBlockNode[] {
  if (!source || !source.trim()) return [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  return parseBlocks(lines, 0);
}
