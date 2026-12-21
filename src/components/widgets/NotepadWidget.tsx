import React, { useMemo } from 'react';
import { Pin, Plus } from 'lucide-react';
import type { NoteItem, NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';
import { useSystemDark } from '../../hooks/useSystemDark';

interface NotepadWidgetProps {
  data: NotepadWidgetData;
  widthCells: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal: () => void;
}

const NOTES_ACCENT_LIGHT = '#c99000';
const NOTES_ACCENT_DARK = '#ffcc0a';
const DAY_MS = 86_400_000;

function splitNoteLines(raw: string, fallbackTitle: string): { title: string; body: string; hasTitle: boolean } {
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

function formatWidgetShortDate(ts: number | null, lang: string, yesterdayLabel: string): string {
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

const MacNotesIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="5.2" fill="#FFFFFF" stroke="rgba(0,0,0,0.08)" strokeWidth="0.6" />
    <path d="M2 7.2C2 4.33 4.33 2 7.2 2H16.8C19.67 2 22 4.33 22 7.2V8.4H2V7.2Z" fill="#FFCC00" />
    <rect x="2" y="8.4" width="20" height="1.1" fill="#F2F2F7" />
    <rect x="5.4" y="12.2" width="13.2" height="1.35" rx="0.675" fill="#D1D1D6" />
    <rect x="5.4" y="15.5" width="13.2" height="1.35" rx="0.675" fill="#D1D1D6" />
    <rect x="5.4" y="18.8" width="9.2" height="1.35" rx="0.675" fill="#E5E5EA" />
  </svg>
);

export const NotepadWidget: React.FC<NotepadWidgetProps> = ({
  data,
  widthCells,
  heightCells = 1,
  preview = false,
  onOpenModal,
}) => {
  const notes = useAppStore((s) => s.notes);
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const t = useT();

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const accentAmber = isDark ? NOTES_ACCENT_DARK : NOTES_ACCENT_LIGHT;
  const is2x1 = widthCells >= 2 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;
  const isSinglePinnedMode = data.viewType === 'closed' || Boolean(data.pinnedNoteId);

  const previewList = useMemo<NoteItem[]>(() => {
    if (notes.length > 0) {
      return [...notes].sort(
        (a, b) => (getNoteTimestamp(b) ?? 0) - (getNoteTimestamp(a) ?? 0)
      );
    }
    if (data.previewData) {
      return [{ id: 'preview', text: data.previewData, dateAdded: Date.now(), dateModified: Date.now() }];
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
  const textSecondary = isDark ? 'text-white/56' : 'text-[#6e6e73]';
  const textTertiary = isDark ? 'text-white/40' : 'text-[#8e8e93]';
  const dividerClass = isDark ? 'border-white/[0.09]' : 'border-black/[0.07]';

  const handleActivate = () => {
    if (!preview) onOpenModal();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !preview) {
      e.preventDefault();
      onOpenModal();
    }
  };

  if (previewList.length === 0) {
    return (
      <div
        onClick={handleActivate}
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} px-[1.8vmin] py-[1.5vmin] cursor-pointer select-none ${textPrimary}`}
      >
        <div className="flex shrink-0 items-center gap-[0.65vmin]">
          <MacNotesIcon className="h-[1.9vmin] w-[1.9vmin] shrink-0" />
          <span className="truncate text-[1.35vmin] font-bold" style={{ color: accentAmber }}>
            {t.notepadTitle}
          </span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-[0.55vmin]">
          <Plus className={`h-[2.2vmin] w-[2.2vmin] stroke-[1.9] ${textTertiary}`} />
          <span className={`text-[1.22vmin] font-medium ${textSecondary}`}>{t.newNote}</span>
        </div>
      </div>
    );
  }

  if (isSinglePinnedMode && pinnedNote) {
    const parsed = splitNoteLines(pinnedNote.text, t.untitledNote);
    const shortDate = formatWidgetShortDate(
      getNoteTimestamp(pinnedNote),
      lang,
      t.notepadGroupYesterday
    );
    const isExplicitlyPinned = Boolean(
      data.pinnedNoteId && pinnedNote.id === data.pinnedNoteId
    );
    return (
      <div
        onClick={handleActivate}
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} px-[1.85vmin] py-[1.5vmin] cursor-pointer select-none ${textPrimary}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-[0.6vmin]">
          <div className="flex min-w-0 items-center gap-[0.65vmin]">
            <MacNotesIcon className="h-[1.85vmin] w-[1.85vmin] shrink-0" />
            <span className="truncate text-[1.32vmin] font-bold" style={{ color: accentAmber }}>
              {t.notepadTitle}
            </span>
          </div>
          {isExplicitlyPinned && (
            <Pin
              className="h-[1.25vmin] w-[1.25vmin] shrink-0"
              style={{ color: accentAmber }}
              aria-hidden="true"
            />
          )}
        </div>

        <div className="mt-[0.95vmin] flex flex-1 min-h-0 flex-col overflow-hidden">
          <div
            className={`truncate font-bold leading-[1.28] ${
              is2x2 ? 'text-[1.8vmin]' : is2x1 ? 'text-[1.55vmin]' : 'text-[1.45vmin]'
            } ${parsed.hasTitle ? textPrimary : textSecondary}`}
          >
            {parsed.title}
          </div>
          {shortDate && (
            <div className={`mt-[0.2vmin] shrink-0 text-[1.1vmin] font-medium tabular-nums ${textSecondary}`}>
              {shortDate}
            </div>
          )}
          {parsed.body ? (
            <p
              className={`mt-[0.55vmin] whitespace-pre-wrap text-[1.22vmin] leading-[1.45] ${
                is2x2 ? 'line-clamp-6' : is2x1 ? 'line-clamp-2' : 'line-clamp-3'
              } ${isDark ? 'text-white/82' : 'text-[#1d1d1f]/85'}`}
            >
              {parsed.body}
            </p>
          ) : (
            <p className={`mt-[0.4vmin] truncate text-[1.15vmin] ${textTertiary}`}>
              {t.notepadNoAdditionalText}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={handleActivate}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} px-[1.85vmin] py-[1.45vmin] cursor-pointer select-none ${textPrimary}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-[0.6vmin]">
        <div className="flex min-w-0 items-center gap-[0.65vmin]">
          <MacNotesIcon className="h-[1.85vmin] w-[1.85vmin] shrink-0" />
          <span className="truncate text-[1.35vmin] font-bold" style={{ color: accentAmber }}>
            {t.notepadTitle}
          </span>
        </div>
        <span className={`shrink-0 text-[1.15vmin] font-semibold tabular-nums ${textSecondary}`}>
          {previewList.length}
        </span>
      </div>

      {is2x2 ? (
        <div className="mt-[0.75vmin] flex-1 min-h-0 overflow-hidden">
          {previewList.slice(0, 4).map((note, idx) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            const dateStr = formatWidgetShortDate(
              getNoteTimestamp(note),
              lang,
              t.notepadGroupYesterday
            );
            const bodyPreview = parsed.body.replace(/\n+/g, ' ');
            return (
              <div
                key={note.id}
                className={`py-[0.9vmin] ${idx > 0 ? `border-t ${dividerClass}` : ''}`}
              >
                <div className="truncate text-[1.38vmin] font-semibold leading-snug">
                  {parsed.title}
                </div>
                <div className={`mt-[0.15vmin] flex items-center gap-[0.55vmin] text-[1.12vmin] ${textSecondary}`}>
                  {dateStr && <span className="shrink-0 tabular-nums">{dateStr}</span>}
                  <span className="truncate">
                    {bodyPreview || t.notepadNoAdditionalText}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : is2x1 ? (
        <div className="mt-[0.8vmin] grid flex-1 min-h-0 grid-cols-2 gap-[1.1vmin] overflow-hidden">
          {previewList.slice(0, 2).map((note) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            const dateStr = formatWidgetShortDate(
              getNoteTimestamp(note),
              lang,
              t.notepadGroupYesterday
            );
            const bodyPreview = parsed.body.replace(/\n+/g, ' ');
            return (
              <div
                key={note.id}
                className={`flex flex-col justify-start overflow-hidden rounded-[1.2vmin] p-[0.95vmin] ${
                  isDark ? 'bg-white/[0.065]' : 'bg-black/[0.035]'
                }`}
              >
                <div className="truncate text-[1.28vmin] font-semibold leading-snug">
                  {parsed.title}
                </div>
                <div className={`mt-[0.2vmin] flex items-center gap-[0.45vmin] text-[1.08vmin] ${textSecondary}`}>
                  {dateStr && <span className="shrink-0 tabular-nums">{dateStr}</span>}
                  <span className="truncate">
                    {bodyPreview || t.notepadNoAdditionalText}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-[0.75vmin] flex-1 min-h-0 overflow-hidden">
          {previewList.slice(0, 3).map((note, idx) => {
            const parsed = splitNoteLines(note.text, t.untitledNote);
            return (
              <div
                key={note.id}
                className={`truncate py-[0.48vmin] text-[1.22vmin] font-medium leading-snug ${
                  idx > 0 ? `border-t ${dividerClass}` : ''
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
