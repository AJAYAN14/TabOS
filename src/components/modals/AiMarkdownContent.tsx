import React, { useMemo } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import {
  parseAiMarkdown,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
  type MarkdownTextAlign,
} from '../../engine/aiMarkdown';
import {
  collectExistingBookmarks,
  isExtensionEnv,
  isSafeHttpLikeUrl,
  normalizeUrlForCompare,
} from '../../platform/browser';
import { useAppStore } from '../../store/useAppStore';
import { SiteTinyFavicon } from '../widgets/BrowserWidgetShared';

interface BookmarkIconMeta {
  icon?: string;
  title?: string;
}

type BookmarkIconMap = Map<string, BookmarkIconMeta>;

const STANDALONE_HTTP_URL_RE = /^https?:\/\/\S+$/i;

function getStandaloneHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!STANDALONE_HTTP_URL_RE.test(trimmed)) return null;
  return isSafeHttpLikeUrl(trimmed) ? trimmed : null;
}

interface AiMarkdownContentProps {
  content: string;
  isDark: boolean;
}

const AiMarkdownLink: React.FC<{
  href: string;
  isDark: boolean;
  bookmarkIconMap: BookmarkIconMap;
  children: React.ReactNode;
}> = ({ href, isDark, bookmarkIconMap, children }) => {
  const matched = bookmarkIconMap.get(normalizeUrlForCompare(href));
  const linkCls = isDark
    ? 'border-white/[0.12] bg-white/[0.07] text-[#6cb4ff] hover:border-[#409cff]/45 hover:bg-white/[0.12]'
    : 'border-black/[0.08] bg-black/[0.035] text-[#0066cc] hover:border-[#007aff]/35 hover:bg-black/[0.06]';

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={href}
      className={`mx-0.5 inline-flex max-w-full items-center gap-1.5 rounded-[7px] border px-2 py-[1px] align-baseline text-[13.5px] leading-[21px] font-medium transition-colors ${linkCls}`}
    >
      <SiteTinyFavicon
        url={href}
        title={matched?.title}
        iconSrc={matched?.icon}
        useExtensionFavicon={isExtensionEnv()}
        size={32}
        className="h-3.5 w-3.5 rounded-[3.5px]"
        textClassName="text-[9px]"
      />
      <span className="truncate">{children}</span>
      <ArrowUpRight className="h-3 w-3 shrink-0 opacity-65" aria-hidden="true" />
    </a>
  );
};

function getAlignClass(align?: MarkdownTextAlign): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

function renderInlineNodes(
  nodes: MarkdownInlineNode[],
  isDark: boolean,
  keyPrefix: string,
  bookmarkIconMap: BookmarkIconMap
): React.ReactNode[] {
  const inlineCodeCls = isDark
    ? 'rounded-[6px] bg-white/[0.11] px-1.5 py-[2px] font-mono text-[13.5px] text-[#f2f2f7]'
    : 'rounded-[6px] bg-black/[0.06] px-1.5 py-[2px] font-mono text-[13.5px] text-[#1c1c1e]';

  const strongCls = isDark ? 'font-bold text-white' : 'font-bold text-[#0b0b0d]';

  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'br':
        return <br key={key} />;
      case 'strong':
        return (
          <strong key={key} className={strongCls}>
            {renderInlineNodes(node.children, isDark, key, bookmarkIconMap)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {renderInlineNodes(node.children, isDark, key, bookmarkIconMap)}
          </em>
        );
      case 'strong_em':
        return (
          <strong key={key} className={`${strongCls} italic`}>
            {renderInlineNodes(node.children, isDark, key, bookmarkIconMap)}
          </strong>
        );
      case 'del':
        return (
          <del key={key} className="line-through opacity-65">
            {renderInlineNodes(node.children, isDark, key, bookmarkIconMap)}
          </del>
        );
      case 'code': {
        const standaloneUrl = getStandaloneHttpUrl(node.value);
        if (standaloneUrl) {
          return (
            <AiMarkdownLink
              key={key}
              href={standaloneUrl}
              isDark={isDark}
              bookmarkIconMap={bookmarkIconMap}
            >
              {standaloneUrl}
            </AiMarkdownLink>
          );
        }
        return (
          <code key={key} className={inlineCodeCls}>
            {node.value}
          </code>
        );
      }
      case 'link':
        return (
          <AiMarkdownLink
            key={key}
            href={node.href}
            isDark={isDark}
            bookmarkIconMap={bookmarkIconMap}
          >
            {renderInlineNodes(node.children, isDark, key, bookmarkIconMap)}
          </AiMarkdownLink>
        );
    }
  });
}

function renderBlockNodes(
  blocks: MarkdownBlockNode[],
  isDark: boolean,
  keyPrefix: string,
  bookmarkIconMap: BookmarkIconMap
): React.ReactNode[] {
  const headingColor = isDark ? 'text-white' : 'text-[#0b0b0d]';
  const mutedText = isDark ? 'text-[#a1a1a6]' : 'text-[#6c6c70]';
  const borderCls = isDark ? 'border-white/[0.1]' : 'border-black/[0.08]';
  const quoteCls = isDark
    ? 'border-l-[2.5px] border-white/[0.22] bg-white/[0.04] text-[#d1d1d6]'
    : 'border-l-[2.5px] border-black/[0.16] bg-black/[0.03] text-[#48484a]';
  const codeBlockCls = isDark
    ? 'border border-white/[0.08] bg-[#0f0f12] text-[#f2f2f7]'
    : 'border border-black/[0.07] bg-[#f2f2f7] text-[#1c1c1e]';
  const codeHeaderCls = isDark
    ? 'border-b border-white/[0.07] text-[#8e8e93]'
    : 'border-b border-black/[0.06] text-[#6c6c70]';
  const tableHeaderBg = isDark ? 'bg-white/[0.05]' : 'bg-[#f2f2f7]';

  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-b${idx}`;
    const prevBlock = idx > 0 ? blocks[idx - 1] : undefined;
    const tightAfterLabel =
      prevBlock &&
      (prevBlock.type === 'heading' || prevBlock.type === 'paragraph') &&
      block.type === 'list';

    switch (block.type) {
      case 'heading': {
        const sizeCls =
          block.level === 1
            ? 'text-[19px] leading-[28px] font-bold tracking-[-0.015em]'
            : block.level === 2
            ? 'text-[17px] leading-[26px] font-bold tracking-[-0.01em]'
            : 'text-[15.5px] leading-[26px] font-bold';
        const Tag = block.level === 1 ? 'h3' : block.level === 2 ? 'h4' : 'h5';
        return (
          <Tag key={key} className={`${idx > 0 ? 'pt-1.5' : ''} ${sizeCls} ${headingColor}`}>
            {renderInlineNodes(block.children, isDark, key, bookmarkIconMap)}
          </Tag>
        );
      }

      case 'paragraph':
        return (
          <p key={key} className="leading-[27px]">
            {renderInlineNodes(block.children, isDark, key, bookmarkIconMap)}
          </p>
        );

      case 'hr':
        return <hr key={key} className={`my-3 border-0 border-t ${borderCls}`} />;

      case 'blockquote':
        return (
          <blockquote key={key} className={`rounded-r-[10px] px-3.5 py-2 space-y-2 ${quoteCls}`}>
            {renderBlockNodes(block.blocks, isDark, key, bookmarkIconMap)}
          </blockquote>
        );

      case 'code_block':
        return (
          <div key={key} className={`overflow-hidden rounded-[10px] ${codeBlockCls}`}>
            {block.lang && (
              <div className={`px-3.5 py-1.5 font-mono text-[12px] leading-4 ${codeHeaderCls}`}>
                {block.lang}
              </div>
            )}
            <pre className="overflow-x-auto px-3.5 py-3 font-mono text-[13px] leading-[21px] whitespace-pre">
              <code>{block.code}</code>
            </pre>
          </div>
        );

      case 'list': {
        const hasTaskItem = !block.ordered && block.items.some((item) => item.checked !== undefined);
        const listCls = block.ordered
          ? 'list-decimal pl-6 space-y-1.5 tabular-nums'
          : hasTaskItem
          ? 'list-none pl-0.5 space-y-2'
          : 'list-disc pl-6 space-y-1.5';
        const spacingCls = tightAfterLabel ? '!mt-1.5' : '';
        const ListTag = block.ordered ? 'ol' : 'ul';

        return (
          <ListTag
            key={key}
            start={block.ordered && block.start !== 1 ? block.start : undefined}
            className={`${listCls} ${spacingCls}`}
          >
            {block.items.map((item, itemIdx) => {
              const itemKey = `${key}-i${itemIdx}`;
              const isTask = !block.ordered && item.checked !== undefined;

              return (
                <li
                  key={itemKey}
                  className={
                    isTask
                      ? 'flex items-start gap-2.5 leading-[27px]'
                      : `leading-[27px] ${isDark ? 'marker:text-white/45' : 'marker:text-[#8e8e93]'}`
                  }
                >
                  {isTask && (
                    <span
                      aria-hidden="true"
                      className={`mt-[5.5px] flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${
                        item.checked
                          ? isDark
                            ? 'border-[#30d158] bg-[#30d158] text-[#0d1f12]'
                            : 'border-[#007aff] bg-[#007aff] text-white'
                          : isDark
                          ? 'border-white/30 bg-transparent'
                          : 'border-black/25 bg-white'
                      }`}
                    >
                      {item.checked && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <span className={item.checked ? `line-through ${mutedText}` : undefined}>
                      {renderInlineNodes(item.children, isDark, itemKey, bookmarkIconMap)}
                    </span>
                    {item.subBlocks.length > 0 && (
                      <div className="pt-1 space-y-1.5">
                        {renderBlockNodes(item.subBlocks, isDark, `${itemKey}-sub`, bookmarkIconMap)}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ListTag>
        );
      }

      case 'table':
        return (
          <div key={key} className={`overflow-x-auto rounded-[10px] border ${borderCls}`}>
            <table className="w-full border-collapse text-[14px] leading-[22px]">
              <thead className={tableHeaderBg}>
                <tr>
                  {block.headers.map((headerCells, colIdx) => (
                    <th
                      key={`${key}-h${colIdx}`}
                      className={`border-b px-3 py-2 font-bold whitespace-nowrap ${borderCls} ${headingColor} ${getAlignClass(
                        block.aligns[colIdx]
                      )}`}
                    >
                      {renderInlineNodes(headerCells, isDark, `${key}-h${colIdx}`, bookmarkIconMap)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIdx) => (
                  <tr
                    key={`${key}-r${rowIdx}`}
                    className={
                      rowIdx < block.rows.length - 1 ? `border-b ${borderCls}` : undefined
                    }
                  >
                    {row.map((cellNodes, colIdx) => (
                      <td
                        key={`${key}-r${rowIdx}-c${colIdx}`}
                        className={`px-3 py-2 align-top ${getAlignClass(
                          block.aligns[colIdx]
                        )}`}
                      >
                        {renderInlineNodes(
                          cellNodes,
                          isDark,
                          `${key}-r${rowIdx}-c${colIdx}`,
                          bookmarkIconMap
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  });
}

export const AiMarkdownContent: React.FC<AiMarkdownContentProps> = React.memo(
  ({ content, isDark }) => {
    const screens = useAppStore((s) => s.screens);
    const dock = useAppStore((s) => s.dock);
    const blocks = useMemo(() => parseAiMarkdown(content), [content]);
    const bookmarkIconMap = useMemo<BookmarkIconMap>(() => {
      const map: BookmarkIconMap = new Map();
      for (const entry of collectExistingBookmarks(screens, dock)) {
        const key = normalizeUrlForCompare(entry.url);
        if (!key) continue;
        map.set(key, { icon: entry.icon, title: entry.title });
      }
      return map;
    }, [screens, dock]);

    if (blocks.length === 0) return null;
    return (
      <div className="space-y-3.5 break-words">
        {renderBlockNodes(blocks, isDark, 'md', bookmarkIconMap)}
      </div>
    );
  }
);
AiMarkdownContent.displayName = 'AiMarkdownContent';
