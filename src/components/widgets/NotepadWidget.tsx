import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { NotepadWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';

interface NotepadWidgetProps {
  data: NotepadWidgetData;
  widthCells: number;
  onOpenModal: () => void;
}

export const NotepadWidget: React.FC<NotepadWidgetProps> = ({
  data,
  widthCells,
  onOpenModal,
}) => {
  const notes = useAppStore((s) => s.notes);
  const t = useT();

  const isClosed = data.viewType === 'closed';
  const isLarge = widthCells >= 2;

  const previewList = useMemo(() => {
    if (notes.length > 0) return notes;
    if (data.previewData) {
      return [{ id: 'preview', text: data.previewData, dateAdded: null }];
    }
    return [];
  }, [notes, data.previewData]);

  return (
    <div
      onClick={onOpenModal}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpenModal();
      }}
      className="flex h-full w-full flex-col overflow-hidden rounded-[3vmin] bg-white text-[#363636] shadow-[0_10px_28px_rgba(0,0,0,0.18)] cursor-pointer select-none"
    >
      <div
        className="flex shrink-0 items-center px-[2.2vmin] font-medium text-white"
        style={{
          height: isLarge ? '8vmin' : '7vmin',
          fontSize: isLarge ? '2.4vmin' : '1.9vmin',
          background: 'linear-gradient(180deg, #ffda67 0%, #f7be2b 100%)',
        }}
      >
        <span className="truncate">{t.notepadTitle}</span>
      </div>

      {isClosed ? (
        <div
          className="flex-1 w-full bg-white"
          style={{
            backgroundImage: isLarge
              ? 'repeating-linear-gradient(0deg, transparent, transparent 46px, white 46px, #cecece 47px)'
              : 'repeating-linear-gradient(0deg, transparent, transparent 32px, white 32px, #cecece 33px)',
          }}
        />
      ) : previewList.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-[0.8vmin] bg-white px-[2vmin] text-[#9aa0a6]">
          <Plus className={isLarge ? 'h-[3.2vmin] w-[3.2vmin] stroke-[1.8]' : 'h-[2.4vmin] w-[2.4vmin] stroke-[1.8]'} />
          <span className={isLarge ? 'text-[1.5vmin]' : 'text-[1.2vmin]'}>{t.newNote}</span>
        </div>
      ) : isLarge ? (
        <div className="flex-1 overflow-hidden bg-white px-[3vmin] pt-[0.6vmin] pb-[3vmin]">
          {previewList.slice(0, 4).map((note) => (
            <div
              key={note.id}
              className="truncate border-b border-dashed border-[#dcdfe2] py-[2vmin] text-[1.6vmin] text-[#363636] last:border-b-0"
            >
              {note.text.trim() || t.untitledNote}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex-1 overflow-hidden bg-white px-[2.2vmin] py-[1.7vmin] space-y-[1vmin]">
          {previewList.slice(0, 3).map((note) => (
            <div
              key={note.id}
              className="line-clamp-2 whitespace-pre-wrap text-[1.15vmin] leading-[1.7] text-[#363636]"
            >
              {note.text.trim() || t.untitledNote}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
