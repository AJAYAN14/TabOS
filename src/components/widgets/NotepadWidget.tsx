import React, { useEffect, useMemo, useState } from 'react';
import { Folder } from 'lucide-react';
import type { NoteItem, NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { loadImageFromDB } from '../../platform/storage';
import {
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface NotepadWidgetProps {
  data: NotepadWidgetData;
  widthCells: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal: () => void;
}

const DAY_MS = 86_400_000;

function splitNoteLines(
  raw: string,
  fallbackTitle: string
): { title: string; body: string; hasTitle: boolean } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { title: fallbackTitle, body: '', hasTitle: false };
  }
  return {
    title: lines[0],
    body: lines.slice(1).join('\n'),
    hasTitle: true,
  };
}

function getNoteTimestamp(note: NoteItem): number | null {
  return note.dateModified ?? note.dateAdded ?? null;
}

function formatAttachmentCount(count: number, lang: string): string {
  if (lang === 'zh-CN') return `${count}个附件`;
  return count === 1 ? '1 attachment' : `${count} attachments`;
}

function getFirstImageAttachmentId(note: NoteItem): string | null {
  const imgAtt = (note.attachments ?? []).find((a) => a.mimeType.startsWith('image/'));
  return imgAtt?.id ?? null;
}

function formatWidgetShortDate(
  ts: number | null,
  lang: string,
  yesterdayLabel: string
): string {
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
      weekday: 'short',
    }).format(date);
  }
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`;
}

export const NotepadWidget: React.FC<NotepadWidgetProps> = ({
  data,
  widthCells,
  heightCells = 1,
  preview = false,
  onOpenModal,
}) => {
  const notes = useAppStore((s) => s.notes);
  const lang = useAppStore((s) => s.settings.lang);
  const surface = useWidgetSurface();
  const t = useT();

  const isDark = surface.isDark;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const is1x1 = widthCells === 1 && heightCells === 1;
  const isSinglePinnedMode = data.viewType === 'closed' || Boolean(data.pinnedNoteId);

  // 2x2 高度约为 1x1 / 2x1 的两倍，按 0.5 系数缩放 cqh 以保持各尺寸物理字号与头栏高度一致
  const unit = is2x2 ? 0.5 : 1;
  const cqh = (v: number) => `${(v * unit).toFixed(2)}cqh`;

  const previewList = useMemo<NoteItem[]>(() => {
    const alive = notes.filter((n) => !n.deletedAt);
    if (alive.length > 0) {
      return [...alive].sort(
        (a, b) => (getNoteTimestamp(b) ?? 0) - (getNoteTimestamp(a) ?? 0)
      );
    }
    if (data.previewData) {
      return [
        {
          id: 'preview',
          text: data.previewData,
          dateAdded: Date.now(),
          dateModified: Date.now(),
        },
      ];
    }
    return [];
  }, [notes, data.previewData]);

  const pinnedNote = useMemo(() => {
    if (previewList.length === 0) return null;
    if (data.pinnedNoteId) {
      return previewList.find((n) => n.id === data.pinnedNoteId) ?? previewList[0];
    }
    return previewList[0];
  }, [previewList, data.pinnedNoteId]);

  const visibleNotes = useMemo(() => {
    if (isSinglePinnedMode) return pinnedNote ? [pinnedNote] : [];
    if (is2x2) return previewList.slice(0, 5);
    if (is2x1) return previewList.slice(0, 3);
    return previewList.slice(0, 1);
  }, [isSinglePinnedMode, pinnedNote, is2x2, is2x1, previewList]);

  const thumbRequests = useMemo(
    () =>
      visibleNotes
        .map((note) => {
          const attId = getFirstImageAttachmentId(note);
          return attId ? { noteId: note.id, attId } : null;
        })
        .filter((item): item is { noteId: string; attId: string } => Boolean(item)),
    [visibleNotes]
  );

  const thumbKey = thumbRequests.map((r) => `${r.noteId}:${r.attId}`).join('|');
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (thumbRequests.length === 0) {
      setThumbUrls({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      thumbRequests.map(async ({ noteId, attId }) => {
        const url = await loadImageFromDB(attId);
        return [noteId, url] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [noteId, url] of pairs) {
        if (url) next[noteId] = url;
      }
      setThumbUrls(next);
    });
    return () => {
      cancelled = true;
    };
  }, [thumbKey]);

  const outerStyle: React.CSSProperties = {
    containerType: 'size',
    fontFamily: MAC_SYSTEM_FONT,
    backgroundColor: isDark ? '#1c1c1e' : '#ffffff',
    boxShadow: isDark
      ? '0 10px 28px rgba(0,0,0,0.42), inset 0 0 0 1px rgba(255,255,255,0.10)'
      : '0 8px 24px rgba(0,0,0,0.14), inset 0 0 0 1px rgba(0,0,0,0.06)',
  };

  const headerStyle: React.CSSProperties = {
    height: cqh(27),
    paddingLeft: cqh(10.5),
    paddingRight: cqh(10.5),
    backgroundColor: isDark ? '#d4aa00' : '#ffd000',
  };

  const textPrimary = isDark ? 'text-white/94' : 'text-[#1d1d1f]';
  const textSecondary = isDark ? 'text-white/54' : 'text-[#8e8e93]';
  const textEmpty = isDark ? 'text-white/55' : 'text-[#6e6e73]';
  const textTime = isDark ? 'text-white/44' : 'text-[#98989d]';
  const dividerClass = isDark ? 'border-white/[0.10]' : 'border-black/[0.08]';
  const skeletonBarColor = isDark ? 'rgba(255,255,255,0.12)' : '#efeff2';

  const handleActivate = () => {
    if (!preview) onOpenModal();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !preview) {
      e.preventDefault();
      onOpenModal();
    }
  };

  const resolveSubtitle = (note: NoteItem, parsedBody: string): string => {
    const cleanBody = parsedBody.replace(/\n+/g, ' ').trim();
    if (cleanBody) return cleanBody;
    const attCount = note.attachments?.length ?? 0;
    if (attCount > 0) return formatAttachmentCount(attCount, lang);
    return t.notepadNoAdditionalText;
  };

  const renderDottedDivider = () => (
    <div
      aria-hidden="true"
      className="shrink-0"
      style={{
        height: cqh(1.6),
        marginTop: cqh(3.5),
        marginLeft: cqh(3.5),
        marginRight: cqh(3.5),
        backgroundImage: isDark
          ? 'radial-gradient(circle, rgba(255,255,255,0.22) 38%, transparent 42%)'
          : 'radial-gradient(circle, #d1d1d6 38%, transparent 42%)',
        backgroundSize: `${cqh(3.6)} ${cqh(1.6)}`,
        backgroundRepeat: 'repeat-x',
        backgroundPosition: 'left center',
      }}
    />
  );

  const renderYellowHeader = (showFolderLabel: boolean) => (
    <>
      <div style={headerStyle} className="flex shrink-0 items-center">
        {showFolderLabel && (
          <div
            className="flex min-w-0 items-center text-white"
            style={{ gap: cqh(4.2) }}
          >
            <Folder
              style={{ width: cqh(11.5), height: cqh(11.5) }}
              className="shrink-0 stroke-[2] text-white"
              aria-hidden="true"
            />
            <span
              style={{ fontSize: cqh(10.5) }}
              className="truncate font-semibold tracking-[-0.01em] leading-none"
            >
              {t.notepadTitle}
            </span>
          </div>
        )}
      </div>
      {renderDottedDivider()}
    </>
  );

  const wrapOuter = (children: React.ReactNode) => (
    <div
      onClick={handleActivate}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={outerStyle}
      className={`h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
    >
      <div className="flex h-full w-full flex-col overflow-hidden">{children}</div>
    </div>
  );

  if (previewList.length === 0) {
    if (isSinglePinnedMode) {
      return wrapOuter(
        <>
          {renderYellowHeader(false)}
          <div
            className="flex flex-1 min-h-0 flex-col"
            style={{
              paddingLeft: cqh(10.5),
              paddingRight: cqh(10.5),
              paddingTop: cqh(7.8),
              paddingBottom: cqh(9),
            }}
          >
            <div className="flex flex-col" style={{ gap: cqh(4.2) }}>
              <div
                style={{
                  height: cqh(7.2),
                  borderRadius: cqh(1.6),
                  backgroundColor: skeletonBarColor,
                }}
              />
              <div
                style={{
                  height: cqh(7.2),
                  borderRadius: cqh(1.6),
                  backgroundColor: skeletonBarColor,
                }}
              />
            </div>
            <div
              className="mt-auto"
              style={{
                width: '48%',
                height: cqh(7.2),
                borderRadius: cqh(1.6),
                backgroundColor: skeletonBarColor,
              }}
            />
          </div>
        </>
      );
    }

    if (is1x1) {
      return wrapOuter(
        <>
          {renderYellowHeader(true)}
          <div
            className="flex flex-1 items-start justify-start"
            style={{
              paddingLeft: cqh(10.5),
              paddingRight: cqh(10.5),
              paddingTop: cqh(8.5),
            }}
          >
            <span
              style={{ fontSize: cqh(9.2) }}
              className={`font-normal leading-none ${textEmpty}`}
            >
              {t.notepadWidgetEmpty}
            </span>
          </div>
        </>
      );
    }

    return wrapOuter(
      <>
        {renderYellowHeader(true)}
        <div
          className="flex flex-1 items-center justify-center"
          style={{
            paddingLeft: cqh(10.5),
            paddingRight: cqh(10.5),
            paddingBottom: cqh(4),
          }}
        >
          <span
            style={{ fontSize: cqh(9.2) }}
            className={`font-normal leading-none ${textEmpty}`}
          >
            {t.notepadWidgetEmpty}
          </span>
        </div>
      </>
    );
  }

  // 1x1 形态（文件夹模式带黄头文字 / 单条模式纯黄头）以及显式单条固定模式
  if (is1x1 || isSinglePinnedMode) {
    const targetNote = isSinglePinnedMode ? pinnedNote : previewList[0];
    if (!targetNote) return null;
    const parsed = splitNoteLines(targetNote.text, t.untitledNote);
    const shortDate = formatWidgetShortDate(
      getNoteTimestamp(targetNote),
      lang,
      t.notepadGroupYesterday
    );
    const subtitle = resolveSubtitle(targetNote, parsed.body);
    const thumbUrl = thumbUrls[targetNote.id];

    return wrapOuter(
      <>
        {renderYellowHeader(!isSinglePinnedMode)}
        <div
          className="flex flex-1 min-h-0 flex-col"
          style={{
            paddingLeft: cqh(10.5),
            paddingRight: cqh(10.5),
            paddingTop: cqh(7.8),
            paddingBottom: cqh(8.5),
          }}
        >
          <div className="flex items-start justify-between" style={{ gap: cqh(5) }}>
            <div className="min-w-0 flex-1">
              <div
                style={{ fontSize: cqh(9.2) }}
                className={`truncate font-semibold leading-[1.3] tracking-[-0.01em] ${
                  parsed.hasTitle ? textPrimary : textSecondary
                }`}
              >
                {parsed.title}
              </div>
              <p
                style={{ fontSize: cqh(8.2), marginTop: cqh(1.8) }}
                className={`leading-[1.38] ${
                  is2x2 ? 'line-clamp-6' : 'line-clamp-2'
                } ${textSecondary}`}
              >
                {subtitle}
              </p>
            </div>
            {!is1x1 && thumbUrl && (
              <img
                src={thumbUrl}
                alt=""
                style={{
                  width: cqh(19),
                  height: cqh(19),
                  borderRadius: cqh(3.2),
                }}
                className="shrink-0 object-cover ring-1 ring-black/[0.08]"
              />
            )}
          </div>

          {shortDate && (
            <div
              style={{ fontSize: cqh(7.8), paddingTop: cqh(3) }}
              className={`mt-auto shrink-0 font-normal tabular-nums leading-none ${textTime}`}
            >
              {shortDate}
            </div>
          )}
        </div>
      </>
    );
  }

  // 2x2 大号文件夹列表
  if (is2x2) {
    return wrapOuter(
      <>
        {renderYellowHeader(true)}
        <div
          className="flex flex-1 min-h-0 flex-col overflow-hidden"
          style={{
            paddingLeft: cqh(10.5),
            paddingRight: cqh(10.5),
            paddingTop: cqh(2.5),
            paddingBottom: cqh(2.5),
          }}
        >
          {visibleNotes.map((note, idx) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            const dateStr = formatWidgetShortDate(
              getNoteTimestamp(note),
              lang,
              t.notepadGroupYesterday
            );
            const subtitle = resolveSubtitle(note, parsed.body);
            const thumbUrl = thumbUrls[note.id];
            return (
              <div
                key={note.id}
                style={{
                  gap: cqh(6),
                  paddingTop: cqh(5.8),
                  paddingBottom: cqh(5.8),
                }}
                className={`flex items-center justify-between ${
                  idx > 0 ? `border-t ${dividerClass}` : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div
                    style={{ fontSize: cqh(9.0) }}
                    className={`truncate font-semibold leading-[1.3] tracking-[-0.01em] ${
                      parsed.hasTitle ? textPrimary : textSecondary
                    }`}
                  >
                    {parsed.title}
                  </div>
                  <div
                    style={{
                      fontSize: cqh(7.9),
                      marginTop: cqh(1.4),
                      gap: cqh(3.8),
                    }}
                    className={`flex items-center leading-[1.3] ${textSecondary}`}
                  >
                    {dateStr && (
                      <span className={`shrink-0 tabular-nums ${textTime}`}>{dateStr}</span>
                    )}
                    <span className="truncate">{subtitle}</span>
                  </div>
                </div>
                {thumbUrl && (
                  <img
                    src={thumbUrl}
                    alt=""
                    style={{
                      width: cqh(18.5),
                      height: cqh(18.5),
                      borderRadius: cqh(3.2),
                    }}
                    className="shrink-0 object-cover ring-1 ring-black/[0.08]"
                  />
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  }

  // 2x1 中号文件夹紧凑列表（单列 3 行标题 + 右侧图片缩略图）
  return wrapOuter(
    <>
      {renderYellowHeader(true)}
      <div
        className="grid flex-1 min-h-0 grid-rows-3 overflow-hidden"
        style={{
          paddingLeft: cqh(10.5),
          paddingRight: cqh(10.5),
          paddingTop: cqh(1.5),
          paddingBottom: cqh(1.5),
        }}
      >
        {visibleNotes.map((note, idx) => {
          const parsed = splitNoteLines(note.text, t.untitledNote);
          const thumbUrl = thumbUrls[note.id];
          return (
            <div
              key={note.id}
              style={{ gap: cqh(5.5) }}
              className={`flex min-h-0 items-center justify-between ${
                idx > 0 ? `border-t ${dividerClass}` : ''
              }`}
            >
              <span
                style={{ fontSize: cqh(8.8) }}
                className={`truncate font-semibold leading-none tracking-[-0.01em] ${
                  parsed.hasTitle ? textPrimary : textSecondary
                }`}
              >
                {parsed.title}
              </span>
              {thumbUrl && (
                <img
                  src={thumbUrl}
                  alt=""
                  style={{
                    width: cqh(14.5),
                    height: cqh(14.5),
                    borderRadius: cqh(2.8),
                  }}
                  className="shrink-0 object-cover ring-1 ring-black/[0.08]"
                />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
};
