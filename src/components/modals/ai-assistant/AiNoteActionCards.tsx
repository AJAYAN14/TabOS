import React from 'react';
import {
  CheckSquare,
  FolderInput,
  FolderPlus,
  Pin,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type { AiProposedAction } from '../../../engine/aiTools';
import { DEFAULT_NOTE_FOLDER_ID } from '../../../store/slices/persistence';
import type { NoteFolder } from '../../../types';
import { MacSelect } from '../../ui/MacPickers';
import type { useT } from '../../../i18n';

export type NoteProposedActionKind =
  | 'add_note'
  | 'update_note'
  | 'append_note'
  | 'toggle_checklist_item'
  | 'move_note'
  | 'pin_note'
  | 'duplicate_note'
  | 'delete_note'
  | 'restore_note'
  | 'permanently_delete_note'
  | 'empty_notes_trash'
  | 'add_note_folder'
  | 'rename_note_folder'
  | 'delete_note_folder'
  | 'batch_move_notes'
  | 'batch_delete_notes'
  | 'batch_pin_notes'
  | 'pin_note_to_widget';

const NOTE_ACTION_KINDS = new Set<string>([
  'add_note',
  'update_note',
  'append_note',
  'toggle_checklist_item',
  'move_note',
  'pin_note',
  'duplicate_note',
  'delete_note',
  'restore_note',
  'permanently_delete_note',
  'empty_notes_trash',
  'add_note_folder',
  'rename_note_folder',
  'delete_note_folder',
  'batch_move_notes',
  'batch_delete_notes',
  'batch_pin_notes',
  'pin_note_to_widget',
]);

export function isNoteProposedActionKind(kind: string): kind is NoteProposedActionKind {
  return NOTE_ACTION_KINDS.has(kind);
}

export function getOpenableNoteIdFromAction(action: AiProposedAction): string | null {
  if (action.status !== 'confirmed') return null;
  switch (action.kind) {
    case 'add_note':
      return action.payload.createdNoteId || null;
    case 'duplicate_note':
      return action.payload.createdNoteId || null;
    case 'update_note':
    case 'append_note':
    case 'toggle_checklist_item':
    case 'move_note':
    case 'pin_note':
    case 'restore_note':
      return action.payload.noteId || null;
    case 'pin_note_to_widget':
      return action.payload.unpin ? null : action.payload.noteId || null;
    default:
      return null;
  }
}

interface AiNoteActionCardsProps {
  action: AiProposedAction;
  noteFolders: NoteFolder[];
  isDark: boolean;
  isPending: boolean;
  inputCls: string;
  mutedText: string;
  t: ReturnType<typeof useT>;
  onUpdate: (next: AiProposedAction) => void;
}

export const AiNoteActionCards: React.FC<AiNoteActionCardsProps> = ({
  action,
  noteFolders,
  isDark,
  isPending,
  inputCls,
  mutedText,
  t,
  onUpdate,
}) => {
  const folderOptions = [
    { value: DEFAULT_NOTE_FOLDER_ID, label: t.aiAssistantNoteDefaultFolder },
    ...noteFolders.map((f) => ({ value: f.id, label: f.name })),
  ];

  const surfaceCls = isDark
    ? 'bg-white/[0.05] text-white/90'
    : 'bg-[#f2f2f7] text-[#1c1c1e]';

  const dangerSurfaceCls = isDark
    ? 'bg-white/[0.05] text-white/88'
    : 'bg-[#ff3b30]/[0.06] text-[#1c1c1e]';

  const dangerHintCls = isDark ? 'text-[#ff857d]' : 'text-[#b42318]';

  switch (action.kind) {
    case 'add_note':
      return (
        <div className="space-y-2">
          <textarea
            rows={4}
            disabled={!isPending}
            value={action.payload.text}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, text: e.target.value },
              })
            }
            className={`w-full resize-y leading-relaxed ${inputCls}`}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`text-[11.5px] ${mutedText}`}>
                {t.aiAssistantNoteFolderLabel}
              </span>
              <MacSelect<string>
                disabled={!isPending}
                value={action.payload.folderId || DEFAULT_NOTE_FOLDER_ID}
                dark={isDark}
                size="sm"
                variant="bordered"
                options={folderOptions}
                onChange={(folderId) =>
                  onUpdate({
                    ...action,
                    payload: {
                      ...action.payload,
                      folderId,
                      folderName: folderOptions.find((o) => o.value === folderId)?.label,
                    },
                  })
                }
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11.5px] cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={!isPending}
                checked={Boolean(action.payload.pinned)}
                onChange={(e) =>
                  onUpdate({
                    ...action,
                    payload: { ...action.payload, pinned: e.target.checked },
                  })
                }
                className="h-3.5 w-3.5 accent-[#e5a900]"
              />
              <span className={mutedText}>{t.aiAssistantNotePinnedLabel}</span>
            </label>
          </div>
          {isPending && (
            <p className={`text-[11px] ${mutedText}`}>{t.aiAssistantNoteMarkdownHint}</p>
          )}
        </div>
      );

    case 'update_note':
      return (
        <div className="space-y-2">
          <div className={`truncate text-[12px] font-medium ${mutedText}`}>
            {action.payload.originalTitle}
          </div>
          {action.payload.text !== undefined && (
            <textarea
              rows={4}
              disabled={!isPending}
              value={action.payload.text}
              onChange={(e) =>
                onUpdate({
                  ...action,
                  payload: { ...action.payload, text: e.target.value },
                })
              }
              className={`w-full resize-y leading-relaxed ${inputCls}`}
            />
          )}
          <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
            {action.payload.folderId !== undefined && (
              <div className="flex items-center gap-1.5">
                <span className={mutedText}>{t.aiAssistantNoteFolderLabel}</span>
                <MacSelect<string>
                  disabled={!isPending}
                  value={action.payload.folderId}
                  dark={isDark}
                  size="sm"
                  variant="bordered"
                  options={folderOptions}
                  onChange={(folderId) =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, folderId },
                    })
                  }
                />
              </div>
            )}
            {action.payload.pinned !== undefined && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={action.payload.pinned}
                  onChange={(e) =>
                    onUpdate({
                      ...action,
                      payload: { ...action.payload, pinned: e.target.checked },
                    })
                  }
                  className="h-3.5 w-3.5 accent-[#e5a900]"
                />
                <span className={mutedText}>{t.aiAssistantNotePinnedLabel}</span>
              </label>
            )}
          </div>
        </div>
      );

    case 'append_note':
      return (
        <div className="space-y-1.5">
          <div className={`truncate text-[12.5px] font-medium ${isDark ? 'text-white/90' : 'text-[#1c1c1e]'}`}>
            {action.payload.noteTitle}
          </div>
          <textarea
            rows={3}
            disabled={!isPending}
            value={action.payload.content}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, content: e.target.value },
              })
            }
            className={`w-full resize-y leading-relaxed ${inputCls}`}
          />
        </div>
      );

    case 'toggle_checklist_item':
      return (
        <div className={`flex items-start gap-2 rounded-[9px] px-2.5 py-2 text-[12.5px] ${surfaceCls}`}>
          {action.payload.nextChecked ? (
            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#e5a900]" />
          ) : (
            <Square className={`mt-0.5 h-4 w-4 shrink-0 ${mutedText}`} />
          )}
          <div className="min-w-0 flex-1">
            <div className={`truncate text-[11px] ${mutedText}`}>{action.payload.noteTitle}</div>
            <div className={action.payload.nextChecked ? 'line-through opacity-75' : 'font-medium'}>
              {action.payload.itemText}
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
              action.payload.nextChecked
                ? isDark
                  ? 'bg-[#ffd60a]/20 text-[#ffd60a]'
                  : 'bg-[#ffcc00]/22 text-[#8f6200]'
                : isDark
                ? 'bg-white/[0.1] text-white/70'
                : 'bg-black/[0.06] text-[#6c6c70]'
            }`}
          >
            {action.payload.nextChecked
              ? t.aiAssistantNoteChecklistChecked
              : t.aiAssistantNoteChecklistUnchecked}
          </span>
        </div>
      );

    case 'move_note':
      return (
        <div className="space-y-2">
          <div className={`flex items-center gap-2 rounded-[9px] px-2.5 py-2 text-[12.5px] ${surfaceCls}`}>
            <FolderInput className={`h-4 w-4 shrink-0 ${mutedText}`} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{action.payload.noteTitle}</div>
              <div className={`mt-0.5 text-[11px] ${mutedText}`}>
                {action.payload.sourceFolderName || t.aiAssistantNoteDefaultFolder} → {action.payload.targetFolderName}
              </div>
            </div>
          </div>
        </div>
      );

    case 'pin_note':
      return (
        <div className={`flex items-center gap-2 rounded-[9px] px-2.5 py-2 text-[12.5px] ${surfaceCls}`}>
          <Pin className="h-4 w-4 shrink-0 text-[#e5a900]" />
          <span className="min-w-0 flex-1 truncate font-medium">{action.payload.noteTitle}</span>
          <span className={`text-[11px] ${mutedText}`}>
            {action.payload.pinned ? t.aiAssistantActionPinNote : t.aiAssistantActionUnpinNote}
          </span>
        </div>
      );

    case 'duplicate_note':
      return (
        <div className={`rounded-[9px] px-2.5 py-2 text-[12.5px] font-medium ${surfaceCls}`}>
          {action.payload.noteTitle}
        </div>
      );

    case 'delete_note':
      return (
        <div className="space-y-1.5">
          <div className={`rounded-[8px] px-2.5 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap break-words ${dangerSurfaceCls}`}>
            {action.payload.noteTitle && (
              <div className="mb-0.5 font-semibold">{action.payload.noteTitle}</div>
            )}
            <div className="opacity-85">{action.payload.preview}</div>
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${dangerHintCls}`}>
              {action.payload.permanent
                ? t.aiAssistantNotePermanentDeleteHint
                : t.aiAssistantNoteSoftDeleteHint}
            </p>
          )}
        </div>
      );

    case 'restore_note':
      return (
        <div className={`flex items-start gap-2 rounded-[9px] px-2.5 py-2 text-[12.5px] ${surfaceCls}`}>
          <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#34c759]" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{action.payload.noteTitle}</div>
            {action.payload.preview && (
              <div className={`mt-0.5 line-clamp-2 text-[11.5px] ${mutedText}`}>
                {action.payload.preview}
              </div>
            )}
          </div>
        </div>
      );

    case 'permanently_delete_note':
      return (
        <div className="space-y-1.5">
          <div className={`rounded-[8px] px-2.5 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap break-words ${dangerSurfaceCls}`}>
            <div className="mb-0.5 font-semibold">{action.payload.noteTitle}</div>
            <div className="opacity-85">{action.payload.preview}</div>
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${dangerHintCls}`}>
              {t.aiAssistantNotePermanentDeleteHint}
            </p>
          )}
        </div>
      );

    case 'empty_notes_trash':
      return (
        <div className="space-y-1.5">
          <div className={`flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12.5px] font-medium ${dangerSurfaceCls}`}>
            <Trash2 className="h-4 w-4 shrink-0 text-[#ff453a]" />
            <span>
              {t.aiAssistantNoteEmptyTrashHint.replace('{count}', String(action.payload.count))}
            </span>
          </div>
        </div>
      );

    case 'add_note_folder':
      return (
        <div className="flex items-center gap-2">
          <FolderPlus className="h-4 w-4 shrink-0 text-[#e5a900]" />
          <input
            type="text"
            disabled={!isPending}
            value={action.payload.name}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, name: e.target.value },
              })
            }
            className={`w-full font-medium ${inputCls}`}
          />
        </div>
      );

    case 'rename_note_folder':
      return (
        <div className="space-y-1.5">
          <div className={`text-[11.5px] ${mutedText}`}>
            {action.payload.originalName} → {action.payload.newName}
          </div>
          <input
            type="text"
            disabled={!isPending}
            value={action.payload.newName}
            onChange={(e) =>
              onUpdate({
                ...action,
                payload: { ...action.payload, newName: e.target.value },
              })
            }
            className={`w-full font-medium ${inputCls}`}
          />
        </div>
      );

    case 'delete_note_folder':
      return (
        <div className="space-y-1.5">
          <div className={`rounded-[8px] px-2.5 py-2 text-[13px] font-medium ${dangerSurfaceCls}`}>
            {action.payload.name}
          </div>
          {isPending && (
            <p className={`text-[11.5px] ${dangerHintCls}`}>
              {t.aiAssistantNoteDeleteFolderHint.replace(
                '{count}',
                String(action.payload.affectedNoteCount)
              )}
            </p>
          )}
        </div>
      );

    case 'batch_move_notes':
    case 'batch_delete_notes':
    case 'batch_pin_notes': {
      const selectedCount = action.payload.items.filter((it) => it.selected).length;
      const totalCount = action.payload.items.length;
      const isBatchDelete = action.kind === 'batch_delete_notes';
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <span className={mutedText}>
              {t.aiAssistantNoteBatchSelectedCount
                .replace('{selected}', String(selectedCount))
                .replace('{total}', String(totalCount))}
              {action.kind === 'batch_move_notes' ? ` · → ${action.payload.targetFolderName}` : ''}
              {action.kind === 'batch_pin_notes'
                ? ` · ${action.payload.pinned ? t.aiAssistantActionPinNote : t.aiAssistantActionUnpinNote}`
                : ''}
            </span>
          </div>
          {action.payload.reason && (
            <div className={`text-[11.5px] ${mutedText}`}>{action.payload.reason}</div>
          )}
          <div className="max-h-[168px] space-y-1 overflow-y-auto pr-0.5">
            {action.payload.items.map((item) => (
              <label
                key={item.noteId}
                className={`flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12px] cursor-pointer ${
                  isBatchDelete ? dangerSurfaceCls : surfaceCls
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!isPending}
                  checked={item.selected}
                  onChange={(e) => {
                    const nextItems = action.payload.items.map((cur) =>
                      cur.noteId === item.noteId ? { ...cur, selected: e.target.checked } : cur
                    );
                    if (action.kind === 'batch_move_notes') {
                      onUpdate({ ...action, payload: { ...action.payload, items: nextItems } });
                    } else if (action.kind === 'batch_delete_notes') {
                      onUpdate({ ...action, payload: { ...action.payload, items: nextItems } });
                    } else {
                      onUpdate({ ...action, payload: { ...action.payload, items: nextItems } });
                    }
                  }}
                  className="h-3.5 w-3.5 shrink-0 accent-[#e5a900]"
                />
                <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                {item.folderName && (
                  <span className={`shrink-0 text-[10.5px] ${mutedText}`}>{item.folderName}</span>
                )}
              </label>
            ))}
          </div>
          {isPending && isBatchDelete && (
            <p className={`text-[11.5px] ${dangerHintCls}`}>{t.aiAssistantNoteSoftDeleteHint}</p>
          )}
        </div>
      );
    }

    case 'pin_note_to_widget':
      return (
        <div className="space-y-1">
          <div className={`rounded-[9px] px-2.5 py-2 text-[12.5px] font-medium ${surfaceCls}`}>
            {action.payload.noteTitle}
          </div>
          <p className={`text-[11.5px] ${mutedText}`}>
            {action.payload.unpin
              ? t.aiAssistantNoteWidgetUnpinHint
              : t.aiAssistantNoteWidgetPinHint}
          </p>
        </div>
      );

    default:
      return null;
  }
};
