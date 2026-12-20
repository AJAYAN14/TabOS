import React, { useMemo } from 'react';
import { FileText, FolderOpen, Plus } from 'lucide-react';
import type { NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface NotepadWidgetProps {
  data: NotepadWidgetData;
  widthCells: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal: () => void;
}

const NOTES_ACCENT_LIGHT = '#d97706';
const NOTES_ACCENT_DARK = '#ffd60a';

function splitNoteLines(raw: string, fallbackTitle: string): { title: string; body: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { title: fallbackTitle, body: '' };
  }
  return {
    title: lines[0],
    body: lines.slice(1).join(' '),
  };
}

export const NotepadWidget: React.FC<NotepadWidgetProps> = ({
  data,
  widthCells,
  heightCells = 1,
  preview = false,
  onOpenModal,
}) => {
  const notes = useAppStore((s) => s.notes);
  const systemDark = useSystemDark();
  const t = useT();

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const accentAmber = isDark ? NOTES_ACCENT_DARK : NOTES_ACCENT_LIGHT;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const isSinglePinnedMode = data.viewType === 'closed' || Boolean(data.pinnedNoteId);

  const previewList = useMemo(() => {
    if (notes.length > 0) return notes;
    if (data.previewData) {
      return [{ id: 'preview', text: data.previewData, dateAdded: null }];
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

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1d1d1f]';
  const textSecondary = isDark ? 'text-white/60' : 'text-[#6e6e73]';
  const dividerClass = isDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const headerBarClass = isDark ? 'bg-[#ffd60a]/12' : 'bg-[#ff9f0a]/10';

  if (previewList.length === 0) {
    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !preview) onOpenModal();
        }}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
      >
        <div
          className={`flex shrink-0 items-center justify-between px-[1.8vmin] py-[1.05vmin] border-b ${dividerClass} ${headerBarClass}`}
        >
          <div className="flex items-center gap-[0.6vmin] min-w-0">
            <FolderOpen className="h-[1.5vmin] w-[1.5vmin] shrink-0" style={{ color: accentAmber }} />
            <span className="truncate text-[1.35vmin] font-semibold" style={{ color: accentAmber }}>
              {t.notepadTitle}
            </span>
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-[0.6vmin] px-[1.6vmin]">
          <Plus className={`h-[2.4vmin] w-[2.4vmin] stroke-[1.9] ${textSecondary}`} />
          <span className={`text-[1.2vmin] font-medium ${textSecondary}`}>{t.newNote}</span>
        </div>
      </div>
    );
  }

  if (isSinglePinnedMode && pinnedNote) {
    const parsed = splitNoteLines(pinnedNote.text, t.untitledNote);
    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !preview) onOpenModal();
        }}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
      >
        <div
          className={`flex shrink-0 items-center justify-between gap-2 px-[1.9vmin] py-[1.05vmin] border-b ${dividerClass} ${headerBarClass}`}
        >
          <div className="flex items-center gap-[0.6vmin] min-w-0">
            <FileText className="h-[1.45vmin] w-[1.45vmin] shrink-0" style={{ color: accentAmber }} />
            <span className="truncate text-[1.32vmin] font-semibold" style={{ color: accentAmber }}>
              {parsed.title}
            </span>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden px-[1.9vmin] py-[1.3vmin]">
          <p
            className={`whitespace-pre-wrap text-[1.28vmin] leading-[1.55] ${
              is2x2 ? 'line-clamp-7' : is2x1 ? 'line-clamp-3' : 'line-clamp-4'
            } ${textSecondary}`}
          >
            {parsed.body || parsed.title}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => {
        if (!preview) onOpenModal();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !preview) onOpenModal();
      }}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none ${textPrimary}`}
    >
      <div
        className={`flex shrink-0 items-center justify-between px-[1.9vmin] py-[1.05vmin] border-b ${dividerClass} ${headerBarClass}`}
      >
        <div className="flex items-center gap-[0.6vmin] min-w-0">
          <FolderOpen className="h-[1.5vmin] w-[1.5vmin] shrink-0" style={{ color: accentAmber }} />
          <span className="truncate text-[1.38vmin] font-semibold" style={{ color: accentAmber }}>
            {t.notepadTitle}
          </span>
        </div>
        <span className={`text-[1.12vmin] font-semibold tabular-nums ${textSecondary}`}>
          {previewList.length}
        </span>
      </div>

      {is2x2 ? (
        <div className="flex-1 min-h-0 overflow-hidden px-[2vmin] py-[1.1vmin]">
          {previewList.slice(0, 4).map((note, idx) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            return (
              <div
                key={note.id}
                className={`py-[1.05vmin] ${idx > 0 ? `border-t ${dividerClass}` : ''}`}
              >
                <div className="truncate text-[1.45vmin] font-semibold leading-snug">
                  {parsed.title}
                </div>
                {parsed.body && (
                  <div className={`mt-[0.18vmin] truncate text-[1.18vmin] ${textSecondary}`}>
                    {parsed.body}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : is2x1 ? (
        <div className="grid flex-1 min-h-0 grid-cols-2 gap-[1.4vmin] overflow-hidden px-[1.9vmin] py-[1.1vmin]">
          {previewList.slice(0, 2).map((note) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            return (
              <div
                key={note.id}
                className={`flex flex-col justify-start rounded-[1.2vmin] p-[1vmin] overflow-hidden ${
                  isDark ? 'bg-white/[0.06]' : 'bg-black/[0.035]'
                }`}
              >
                <div className="truncate text-[1.32vmin] font-semibold leading-snug">
                  {parsed.title}
                </div>
                <div className={`mt-[0.35vmin] line-clamp-2 text-[1.12vmin] leading-snug ${textSecondary}`}>
                  {parsed.body || parsed.title}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-hidden px-[1.7vmin] py-[1vmin] space-y-[0.55vmin]">
          {previewList.slice(0, 3).map((note, idx) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            return (
              <div
                key={note.id}
                className={`truncate text-[1.2vmin] font-medium leading-snug ${
                  idx > 0 ? `border-t pt-[0.55vmin] ${dividerClass}` : ''
                }`}
              >
                {parsed.title}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
