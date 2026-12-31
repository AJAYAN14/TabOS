import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import type { ShortcutActionId } from '../../../types';
import { useAppStore } from '../../../store/useAppStore';
import { useT } from '../../../i18n';
import {
  DEFAULT_SHORTCUTS,
  findShortcutConflict,
  formatShortcutParts,
  hasCustomShortcuts,
  isMacPlatform,
  normalizeShortcutFromEvent,
  resolveShortcutMap,
} from '../../../utils/shortcuts';
import {
  SETTINGS_NAV_ICON_STYLES,
  SettingsGroup,
  SettingsPageHero,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface ShortcutsPaneProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

interface ShortcutKeycapsProps {
  binding: string;
  dark: boolean;
  isMac: boolean;
}

const ShortcutKeycaps: React.FC<ShortcutKeycapsProps> = ({ binding, dark, isMac }) => {
  const parts = formatShortcutParts(binding, isMac);
  return (
    <span className="inline-flex items-center gap-1">
      {parts.map((part, idx) => (
        <kbd
          key={`${part}-${idx}`}
          className={`inline-flex min-w-[24px] h-[24px] items-center justify-center rounded-[6px] px-1.5 font-sans text-[11.5px] font-medium leading-none tracking-[-0.01em] ${
            dark
              ? 'bg-white/[0.11] text-white/90 ring-1 ring-inset ring-white/[0.14] shadow-[0_1px_0_rgba(0,0,0,0.35)]'
              : 'bg-[#f5f5f7] text-[#1c1c1e] ring-1 ring-inset ring-black/[0.09] shadow-[0_1px_0_rgba(0,0,0,0.06)]'
          }`}
        >
          {part}
        </kbd>
      ))}
    </span>
  );
};

interface ReferenceShortcutRow {
  id: string;
  title: string;
  description: string;
  bindings: string[];
}

export const ShortcutsPane: React.FC<ShortcutsPaneProps> = ({ isDark, onStatusMsg }) => {
  const t = useT();
  const shortcutsOverrides = useAppStore((s) => s.settings.shortcuts);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const isMac = useMemo(() => isMacPlatform(), []);
  const { secondaryBtnClass } = getSettingsButtonClasses(isDark);

  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);

  const resolvedMap = useMemo(
    () => resolveShortcutMap(shortcutsOverrides),
    [shortcutsOverrides]
  );
  const hasCustom = useMemo(
    () => hasCustomShortcuts(shortcutsOverrides),
    [shortcutsOverrides]
  );

  const customizableMeta = useMemo(
    () =>
      [
        {
          id: 'toggleAi' as const,
          label: t.shortcutsActionToggleAi,
          description: t.shortcutsActionToggleAiDesc,
        },
        {
          id: 'openDesktopSearch' as const,
          label: t.shortcutsActionOpenSearch,
          description: t.shortcutsActionOpenSearchDesc,
        },
        {
          id: 'undo' as const,
          label: t.shortcutsActionUndo,
          description: t.shortcutsActionUndoDesc,
        },
        {
          id: 'prevScreen' as const,
          label: t.shortcutsActionPrevScreen,
          description: t.shortcutsActionPrevScreenDesc,
        },
        {
          id: 'nextScreen' as const,
          label: t.shortcutsActionNextScreen,
          description: t.shortcutsActionNextScreenDesc,
        },
        {
          id: 'openSettings' as const,
          label: t.shortcutsActionOpenSettings,
          description: t.shortcutsActionOpenSettingsDesc,
        },
        {
          id: 'openShortcutHelp' as const,
          label: t.shortcutsActionOpenShortcutHelp,
          description: t.shortcutsActionOpenShortcutHelpDesc,
        },
        {
          id: 'toggleEditMode' as const,
          label: t.shortcutsActionToggleEditMode,
          description: t.shortcutsActionToggleEditModeDesc,
        },
        {
          id: 'openAddLibrary' as const,
          label: t.shortcutsActionOpenAddLibrary,
          description: t.shortcutsActionOpenAddLibraryDesc,
        },
        {
          id: 'nextWallpaper' as const,
          label: t.shortcutsActionNextWallpaper,
          description: t.shortcutsActionNextWallpaperDesc,
        },
      ],
    [t]
  );

  const labelById = useMemo(() => {
    const map: Record<ShortcutActionId, string> = {
      toggleAi: t.shortcutsActionToggleAi,
      openDesktopSearch: t.shortcutsActionOpenSearch,
      undo: t.shortcutsActionUndo,
      prevScreen: t.shortcutsActionPrevScreen,
      nextScreen: t.shortcutsActionNextScreen,
      openSettings: t.shortcutsActionOpenSettings,
      openShortcutHelp: t.shortcutsActionOpenShortcutHelp,
      toggleEditMode: t.shortcutsActionToggleEditMode,
      openAddLibrary: t.shortcutsActionOpenAddLibrary,
      nextWallpaper: t.shortcutsActionNextWallpaper,
    };
    return map;
  }, [t]);

  const navigationRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'escape',
        title: t.shortcutsRefEscapeTitle,
        description: t.shortcutsRefEscapeDesc,
        bindings: ['Escape'],
      },
      {
        id: 'screen-jump',
        title: t.shortcutsRefScreenJumpTitle,
        description: t.shortcutsRefScreenJumpDesc,
        bindings: ['Alt+1', 'Alt+9'],
      },
      {
        id: 'screen-new',
        title: t.shortcutsRefScreenNewTitle,
        description: t.shortcutsRefScreenNewDesc,
        bindings: ['Alt+Shift+N'],
      },
      {
        id: 'search-select',
        title: t.shortcutsRefSearchSelectTitle,
        description: t.shortcutsRefSearchSelectDesc,
        bindings: ['ArrowUp', 'ArrowDown'],
      },
      {
        id: 'search-grid',
        title: t.shortcutsRefSearchGridTitle,
        description: t.shortcutsRefSearchGridDesc,
        bindings: ['ArrowLeft', 'ArrowRight'],
      },
      {
        id: 'search-open',
        title: t.shortcutsRefSearchOpenTitle,
        description: t.shortcutsRefSearchOpenDesc,
        bindings: ['Enter'],
      },
      {
        id: 'search-new-tab',
        title: t.shortcutsRefSearchNewTabTitle,
        description: t.shortcutsRefSearchNewTabDesc,
        bindings: ['Mod+Enter'],
      },
    ],
    [t]
  );

  const notepadRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'note-search',
        title: t.shortcutsRefNotepadSearchTitle,
        description: t.shortcutsRefNotepadSearchDesc,
        bindings: ['Mod+F'],
      },
      {
        id: 'note-new',
        title: t.shortcutsRefNotepadNewTitle,
        description: t.shortcutsRefNotepadNewDesc,
        bindings: ['Mod+N'],
      },
      {
        id: 'note-checklist',
        title: t.shortcutsRefNotepadChecklistTitle,
        description: t.shortcutsRefNotepadChecklistDesc,
        bindings: ['Mod+Shift+L'],
      },
      {
        id: 'note-ai',
        title: t.shortcutsRefNotepadAiTitle,
        description: t.shortcutsRefNotepadAiDesc,
        bindings: ['Mod+J'],
      },
      {
        id: 'note-pin',
        title: t.shortcutsRefNotepadPinTitle,
        description: t.shortcutsRefNotepadPinDesc,
        bindings: ['Mod+Shift+P'],
      },
    ],
    [t]
  );

  const todoRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'todo-search',
        title: t.shortcutsRefTodoSearchTitle,
        description: t.shortcutsRefTodoSearchDesc,
        bindings: ['Mod+F'],
      },
      {
        id: 'todo-new',
        title: t.shortcutsRefTodoNewTitle,
        description: t.shortcutsRefTodoNewDesc,
        bindings: ['Alt+N'],
      },
    ],
    [t]
  );

  const aiRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'ai-send',
        title: t.shortcutsRefAiSendTitle,
        description: t.shortcutsRefAiSendDesc,
        bindings: ['Enter', 'Shift+Enter'],
      },
      {
        id: 'ai-new',
        title: t.shortcutsRefAiNewChatTitle,
        description: t.shortcutsRefAiNewChatDesc,
        bindings: ['Mod+Shift+O'],
      },
      {
        id: 'ai-sidebar',
        title: t.shortcutsRefAiSidebarTitle,
        description: t.shortcutsRefAiSidebarDesc,
        bindings: ['Mod+Shift+S'],
      },
    ],
    [t]
  );

  const calculatorRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'calc-eval',
        title: t.shortcutsRefCalcEvalTitle,
        description: t.shortcutsRefCalcEvalDesc,
        bindings: ['Enter', '='],
      },
      {
        id: 'calc-clear',
        title: t.shortcutsRefCalcClearTitle,
        description: t.shortcutsRefCalcClearDesc,
        bindings: ['Delete', 'Escape'],
      },
    ],
    [t]
  );

  const translateRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'tr-run',
        title: t.shortcutsRefTranslateRunTitle,
        description: t.shortcutsRefTranslateRunDesc,
        bindings: ['Mod+Enter'],
      },
      {
        id: 'tr-swap',
        title: t.shortcutsRefTranslateSwapTitle,
        description: t.shortcutsRefTranslateSwapDesc,
        bindings: ['Mod+Shift+S'],
      },
      {
        id: 'tr-copy',
        title: t.shortcutsRefTranslateCopyTitle,
        description: t.shortcutsRefTranslateCopyDesc,
        bindings: ['Mod+Shift+C'],
      },
    ],
    [t]
  );

  const calendarRefs: ReferenceShortcutRow[] = useMemo(
    () => [
      {
        id: 'cal-views',
        title: t.shortcutsRefCalViewsTitle,
        description: t.shortcutsRefCalViewsDesc,
        bindings: ['Mod+1', 'Mod+2', 'Mod+3', 'Mod+4'],
      },
      {
        id: 'cal-today',
        title: t.shortcutsRefCalTodayTitle,
        description: t.shortcutsRefCalTodayDesc,
        bindings: ['Mod+T'],
      },
      {
        id: 'cal-new',
        title: t.shortcutsRefCalNewTitle,
        description: t.shortcutsRefCalNewDesc,
        bindings: ['Mod+N'],
      },
      {
        id: 'cal-search',
        title: t.shortcutsRefCalSearchTitle,
        description: t.shortcutsRefCalSearchDesc,
        bindings: ['Mod+F'],
      },
      {
        id: 'cal-clipboard',
        title: t.shortcutsRefCalClipboardTitle,
        description: t.shortcutsRefCalClipboardDesc,
        bindings: ['Mod+C', 'Mod+X', 'Mod+V'],
      },
      {
        id: 'cal-step',
        title: t.shortcutsRefCalStepTitle,
        description: t.shortcutsRefCalStepDesc,
        bindings: ['ArrowLeft', 'ArrowRight'],
      },
      {
        id: 'cal-edit',
        title: t.shortcutsRefCalEditTitle,
        description: t.shortcutsRefCalEditDesc,
        bindings: ['Enter'],
      },
      {
        id: 'cal-delete',
        title: t.shortcutsRefCalDeleteTitle,
        description: t.shortcutsRefCalDeleteDesc,
        bindings: ['Delete', 'Backspace'],
      },
    ],
    [t]
  );

  const applySingleBinding = useCallback(
    (actionId: ShortcutActionId, binding: string) => {
      const currentOverrides = { ...(useAppStore.getState().settings.shortcuts ?? {}) };
      if (binding === DEFAULT_SHORTCUTS[actionId]) {
        delete currentOverrides[actionId];
      } else {
        currentOverrides[actionId] = binding;
      }
      updateSettings({ shortcuts: currentOverrides });
      onStatusMsg({
        type: 'ok',
        text: t.shortcutsUpdatedToast.replace('{name}', labelById[actionId]),
      });
    },
    [labelById, onStatusMsg, t.shortcutsUpdatedToast, updateSettings]
  );

  const handleResetSingle = useCallback(
    (actionId: ShortcutActionId) => {
      const conflictId = findShortcutConflict(
        actionId,
        DEFAULT_SHORTCUTS[actionId],
        resolvedMap
      );
      if (conflictId) {
        onStatusMsg({
          type: 'err',
          text: t.shortcutsConflictToast.replace('{name}', labelById[conflictId]),
        });
        return;
      }
      const nextOverrides = { ...(useAppStore.getState().settings.shortcuts ?? {}) };
      delete nextOverrides[actionId];
      updateSettings({ shortcuts: nextOverrides });
      setRecordingId((prev) => (prev === actionId ? null : prev));
      onStatusMsg({
        type: 'ok',
        text: t.shortcutsResetSingleToast,
      });
    },
    [labelById, onStatusMsg, resolvedMap, t.shortcutsConflictToast, t.shortcutsResetSingleToast, updateSettings]
  );

  const handleResetAll = useCallback(() => {
    setRecordingId(null);
    updateSettings({ shortcuts: {} });
    onStatusMsg({
      type: 'ok',
      text: t.shortcutsResetAllToast,
    });
  }, [onStatusMsg, t.shortcutsResetAllToast, updateSettings]);

  useEffect(() => {
    if (!recordingId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingId(null);
        return;
      }

      if (e.key === 'Control' || e.key === 'Meta' || e.key === 'Alt' || e.key === 'Shift') {
        return;
      }

      const candidate = normalizeShortcutFromEvent(e);
      if (!candidate) {
        onStatusMsg({
          type: 'err',
          text: t.shortcutsInvalidKeyToast,
        });
        return;
      }

      const conflictId = findShortcutConflict(recordingId, candidate, resolvedMap);
      if (conflictId) {
        onStatusMsg({
          type: 'err',
          text: t.shortcutsConflictToast.replace('{name}', labelById[conflictId]),
        });
        return;
      }

      applySingleBinding(recordingId, candidate);
      setRecordingId(null);
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-shortcut-recorder="${recordingId}"]`)) {
        return;
      }
      setRecordingId(null);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('mousedown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('mousedown', handlePointerDown, true);
    };
  }, [
    applySingleBinding,
    labelById,
    onStatusMsg,
    recordingId,
    resolvedMap,
    t.shortcutsConflictToast,
    t.shortcutsInvalidKeyToast,
  ]);

  return (
    <div className="space-y-5">
      <SettingsPageHero
        icon={<Keyboard className="h-[26px] w-[26px] text-white" strokeWidth={2} />}
        iconStyle={SETTINGS_NAV_ICON_STYLES.shortcuts}
        title={t.shortcutsPageTitle}
        description={t.shortcutsPageDesc}
        dark={isDark}
      />

      <SettingsGroup
        title={t.shortcutsSectionGlobal}
        dark={isDark}
        footer={t.shortcutsGlobalFooter}
        trailing={
          <button
            type="button"
            disabled={!hasCustom}
            onClick={handleResetAll}
            className={`${secondaryBtnClass} !h-[26px] !px-2.5 !text-[11.5px]`}
          >
            <RotateCcw className="h-[12px] w-[12px]" strokeWidth={2.2} />
            <span>{t.shortcutsResetAllBtn}</span>
          </button>
        }
      >
        {customizableMeta.map((item, idx) => {
          const binding = resolvedMap[item.id];
          const isModified = binding !== DEFAULT_SHORTCUTS[item.id];
          const isRecording = recordingId === item.id;
          return (
            <SettingsRow
              key={item.id}
              label={item.label}
              description={item.description}
              dark={isDark}
              divided={idx > 0}
            >
              <div className="flex items-center gap-1.5">
                {isModified && (
                  <button
                    type="button"
                    onClick={() => handleResetSingle(item.id)}
                    title={t.shortcutsResetSingleTitle}
                    aria-label={t.shortcutsResetSingleTitle}
                    className={`inline-flex h-[26px] w-[26px] items-center justify-center rounded-full transition-colors cursor-pointer ${
                      isDark
                        ? 'text-white/55 hover:bg-white/[0.1] hover:text-white/90'
                        : 'text-[#8e8e93] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                    }`}
                  >
                    <RotateCcw className="h-[12.5px] w-[12.5px]" strokeWidth={2.2} />
                  </button>
                )}
                <button
                  type="button"
                  data-shortcut-recorder={item.id}
                  onClick={() =>
                    setRecordingId((prev) => (prev === item.id ? null : item.id))
                  }
                  className={`inline-flex min-h-[30px] items-center justify-center gap-1.5 rounded-[9px] px-2 py-1 transition-all cursor-pointer ${
                    isRecording
                      ? isDark
                        ? 'bg-[#0a84ff]/18 text-[#64d2ff] ring-2 ring-[#0a84ff]'
                        : 'bg-[#007aff]/10 text-[#007aff] ring-2 ring-[#007aff]'
                      : isDark
                      ? 'hover:bg-white/[0.08]'
                      : 'hover:bg-black/[0.04]'
                  }`}
                >
                  {isRecording ? (
                    <span className="whitespace-nowrap px-1 text-[11.5px] font-medium">
                      {t.shortcutsRecordingPlaceholder}
                      <span className="ml-1.5 opacity-65">({t.shortcutsCancelHint})</span>
                    </span>
                  ) : (
                    <ShortcutKeycaps binding={binding} dark={isDark} isMac={isMac} />
                  )}
                </button>
              </div>
            </SettingsRow>
          );
        })}
      </SettingsGroup>

      <SettingsGroup title={t.shortcutsSectionNavigation} dark={isDark}>
        {navigationRefs.map((row, idx) => (
          <SettingsRow
            key={row.id}
            label={row.title}
            description={row.description}
            dark={isDark}
            divided={idx > 0}
          >
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {row.bindings.map((binding, bIdx) => (
                <React.Fragment key={binding}>
                  {bIdx > 0 && (
                    <span
                      className={`text-[11px] ${
                        isDark ? 'text-white/35' : 'text-[#8e8e93]'
                      }`}
                    >
                      /
                    </span>
                  )}
                  <ShortcutKeycaps binding={binding} dark={isDark} isMac={isMac} />
                </React.Fragment>
              ))}
            </div>
          </SettingsRow>
        ))}
      </SettingsGroup>

      <SettingsGroup
        title={t.shortcutsSectionCalendar}
        dark={isDark}
        footer={t.shortcutsCalendarFooter}
      >
        {calendarRefs.map((row, idx) => (
          <SettingsRow
            key={row.id}
            label={row.title}
            description={row.description}
            dark={isDark}
            divided={idx > 0}
          >
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {row.bindings.map((binding, bIdx) => (
                <React.Fragment key={binding}>
                  {bIdx > 0 && (
                    <span
                      className={`text-[11px] ${
                        isDark ? 'text-white/35' : 'text-[#8e8e93]'
                      }`}
                    >
                      /
                    </span>
                  )}
                  <ShortcutKeycaps binding={binding} dark={isDark} isMac={isMac} />
                </React.Fragment>
              ))}
            </div>
          </SettingsRow>
        ))}
      </SettingsGroup>

      {[
        { key: 'notepad', title: t.shortcutsSectionNotepad, rows: notepadRefs },
        { key: 'todo', title: t.shortcutsSectionTodo, rows: todoRefs },
        { key: 'ai', title: t.shortcutsSectionAi, rows: aiRefs },
        { key: 'calculator', title: t.shortcutsSectionCalculator, rows: calculatorRefs },
        { key: 'translate', title: t.shortcutsSectionTranslate, rows: translateRefs },
      ].map((section) => (
        <SettingsGroup key={section.key} title={section.title} dark={isDark}>
          {section.rows.map((row, idx) => (
            <SettingsRow
              key={row.id}
              label={row.title}
              description={row.description}
              dark={isDark}
              divided={idx > 0}
            >
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {row.bindings.map((binding, bIdx) => (
                  <React.Fragment key={binding}>
                    {bIdx > 0 && (
                      <span
                        className={`text-[11px] ${
                          isDark ? 'text-white/35' : 'text-[#8e8e93]'
                        }`}
                      >
                        /
                      </span>
                    )}
                    <ShortcutKeycaps binding={binding} dark={isDark} isMac={isMac} />
                  </React.Fragment>
                ))}
              </div>
            </SettingsRow>
          ))}
        </SettingsGroup>
      ))}
    </div>
  );
};
