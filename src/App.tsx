import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { Flame, Gauge, Landmark, Settings, Timer } from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import { useToastStore } from './store/useToastStore';
import { useUpdateStore } from './store/useUpdateStore';
import { initSyncBridge } from './services/sync/storeBridge';
import { useNextWallpaper } from './hooks/useNextWallpaper';
import {
  DND_MODIFIERS,
  SquircleBorderOverlay,
  SquircleClipBox,
  buildSearchOriginKey,
  resolveWidgetDisplayLabel,
  type WidgetTargetRef,
} from './components/desktop/desktopDndUtils';
import { useT } from './i18n';
import { useSystemDark } from './hooks/useSystemDark';
import { BackgroundLayer } from './components/desktop/BackgroundLayer';
import { ScreenSwitcher } from './components/desktop/ScreenSwitcher';
import { DesktopSearchOverlay } from './components/desktop/DesktopSearchOverlay';
import { ScreenGrid } from './components/desktop/ScreenGrid';
import { MobileScreenFlow } from './components/desktop/MobileScreenFlow';
import { Dock, type MinimizedDockWindow } from './components/desktop/Dock';
import {
  MacGenieEffect,
  MacWindowThumbnail,
} from './components/ui/MacGenieEffect';
import {
  useGenieWindowManager,
  type GenieWindowId,
} from './hooks/motion/useGenieWindowManager';
import { DesktopContextMenu } from './components/desktop/DesktopContextMenu';
import { IconContextMenu } from './components/desktop/IconContextMenu';
import { WidgetContextMenu } from './components/desktop/WidgetContextMenu';
import { AiPetCompanion, normalizeAiPetColor } from './components/desktop/AiPetCompanion';
import { HolidayEasterEggLayer } from './components/desktop/HolidayEasterEggLayer';
import { GrokBotDockIcon } from './components/modals/ai-assistant/GrokBotAvatar';
import { ToastContainer } from './components/ui/ToastContainer';
import { UpdateNoticeModal } from './components/modals/UpdateNoticeModal';
import { GlobalTooltipHost } from './components/ui/Tooltip';
import { EditModeBar } from './components/desktop/app/EditModeBar';
import {
  SHARED_WIDGET_FIELDS,
  computeHiddenMorphItemId,
  resolveAppearanceItem,
  resolveTargetWidgetData,
  type AppearanceModalTarget,
  type SearchModalTarget,
  type StackModalTarget,
} from './components/desktop/app/desktopTargetHelpers';
import { useScreenPager } from './components/desktop/app/useScreenPager';
import { useDesktopDnd } from './components/desktop/app/useDesktopDnd';
import {
  getScreenItemLabel,
  removeDockItemWithUndo,
  removeScreenItemWithUndo,
  removeScreenWithUndo,
  unstackWidgetWithUndo,
} from './utils/undoableDesktop';
import { toLogicalWidgetSpan } from './engine/grid';
import { MAC_WIDGET_RADIUS_CLASS } from './components/widgets/widgetTheme';
import { BookmarkWidget } from './components/widgets/BookmarkWidget';
import { FolderWidget } from './components/widgets/FolderWidget';
import {
  getElementOriginRect,
  getUnscaledElementOriginRect,
  primeRecentOriginRect,
  type OriginRect,
} from './utils/originRect';
import { ClockWidget } from './components/widgets/ClockWidget';
import { SearchWidget } from './components/widgets/SearchWidget';
import { SearchWidgetModal } from './components/modals/SearchWidgetModal';
import { FolderModal } from './components/modals/FolderModal';
import { TodoWidget } from './components/widgets/TodoWidget';
import { NotepadWidget } from './components/widgets/NotepadWidget';
import { HabitsWidget } from './components/widgets/HabitsWidget';
import { CountdownWidget } from './components/widgets/CountdownWidget';
import { WeatherWidget } from './components/widgets/WeatherWidget';
import { CalendarWidget } from './components/widgets/CalendarWidget';
import { useGridMetrics } from './hooks/useGridMetrics';
import { useGlobalDesktopEffects } from './hooks/useGlobalDesktopEffects';
import { useViewportMode } from './hooks/useViewportMode';
import { matchesShortcut, resolveShortcutMap } from './utils/shortcuts';
import { canStackWidgets } from './engine/grid';
import type {
  BookmarkData,
  BookmarkFolderWidgetData,
  CalculatorWidgetData,
  CalendarWidgetData,
  ClockData,
  CountdownWidgetData,
  FolderData,
  MailWidgetData,
  NotepadWidgetData,
  RssWidgetData,
  ScreenItem,
  SearchData,
  StackChildWidgetData,
  TodoWidgetData,
  TranslateWidgetData,
  WeatherWidgetData,
  WidgetData,
  WidgetStackData,
} from './types';

import { AddWidgetModal } from './components/modals/AddWidgetModal';
import {
  WidgetGalleryPanel,
  type WidgetReplaceTarget,
} from './components/modals/WidgetGalleryPanel';
import { BookmarkEditModal } from './components/modals/BookmarkEditModal';
import type { SettingsTab } from './components/modals/SettingsModal';
import type { OnboardingFinishAction } from './components/onboarding/onboardingMotion';
import {
  OPEN_AI_ASSISTANT_EVENT,
  type OpenAiAssistantDetail,
} from './engine/calendarCommands';
import { ClockWidgetModal } from './components/modals/ClockWidgetModal';
import { RssModal } from './components/modals/RssModal';
import type { CalculatorFocusRequest } from './engine/ai-tools/types';
import { registerStandaloneCalculatorBridge } from './engine/calculatorCommands';
import {
  isExtensionStorageAvailable,
  loadAuxData,
  saveAuxData,
} from './platform/storage';

const STANDALONE_CALCULATOR_STORAGE_KEY = 'tabos_standalone_calculator_v1';

const DEFAULT_STANDALONE_CALCULATOR_DATA: CalculatorWidgetData = {
  type: 'calculator',
  mode: 'calc',
};

function normalizeStandaloneCalculatorData(raw: unknown): CalculatorWidgetData {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_STANDALONE_CALCULATOR_DATA;
  }
  const obj = raw as Partial<CalculatorWidgetData>;
  const mode =
    obj.mode === 'calc' || obj.mode === 'unit' || obj.mode === 'currency'
      ? obj.mode
      : 'calc';
  const history = Array.isArray(obj.history)
    ? obj.history
        .filter(
          (item): item is NonNullable<CalculatorWidgetData['history']>[number] =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof item.id === 'string' &&
                typeof item.expression === 'string' &&
                typeof item.result === 'string'
            )
        )
        .slice(0, 30)
    : undefined;
  return {
    ...obj,
    type: 'calculator',
    mode,
    ...(history ? { history } : {}),
  };
}

function readStandaloneCalculatorDataSync(): CalculatorWidgetData {
  try {
    if (isExtensionStorageAvailable() || typeof localStorage === 'undefined') {
      return DEFAULT_STANDALONE_CALCULATOR_DATA;
    }
    const raw = localStorage.getItem(STANDALONE_CALCULATOR_STORAGE_KEY);
    if (!raw) return DEFAULT_STANDALONE_CALCULATOR_DATA;
    return normalizeStandaloneCalculatorData(JSON.parse(raw));
  } catch {
    return DEFAULT_STANDALONE_CALCULATOR_DATA;
  }
}
import { BookmarkFolderModal } from './components/modals/BookmarkFolderModal';
import { WidgetStackModal } from './components/modals/WidgetStackModal';
import { WidgetAppearanceModal } from './components/modals/WidgetAppearanceModal';

const loadSettingsModal = () =>
  import('./components/modals/SettingsModal').then((m) => ({ default: m.SettingsModal }));
const loadOnboardingFlow = () =>
  import('./components/onboarding/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }));
const loadTodoModal = () =>
  import('./components/modals/TodoModal').then((m) => ({ default: m.TodoModal }));
const loadNotepadModal = () =>
  import('./components/modals/NotepadModal').then((m) => ({ default: m.NotepadModal }));
const loadHabitsModal = () =>
  import('./components/modals/HabitsModal').then((m) => ({ default: m.HabitsModal }));
const loadCountdownModal = () =>
  import('./components/modals/CountdownModal').then((m) => ({ default: m.CountdownModal }));
const loadWeatherModal = () =>
  import('./components/modals/WeatherModal').then((m) => ({ default: m.WeatherModal }));
const loadCalendarModal = () =>
  import('./components/modals/CalendarModal').then((m) => ({ default: m.CalendarModal }));
const loadTranslateModal = () =>
  import('./components/modals/TranslateModal').then((m) => ({ default: m.TranslateModal }));
const loadAiAssistantModal = () =>
  import('./components/modals/AiAssistantModal').then((m) => ({ default: m.AiAssistantModal }));
const loadCalculatorModal = () =>
  import('./components/modals/CalculatorModal').then((m) => ({ default: m.CalculatorModal }));
const loadFinanceModal = () =>
  import('./components/modals/FinanceModal').then((m) => ({ default: m.FinanceModal }));
const loadAiQuotaModal = () =>
  import('./components/modals/AiQuotaModal').then((m) => ({ default: m.AiQuotaModal }));
const loadMailModal = () =>
  import('./components/modals/MailModal').then((m) => ({ default: m.MailModal }));

const SettingsModal = lazy(loadSettingsModal);
const OnboardingFlow = lazy(loadOnboardingFlow);
const TodoModal = lazy(loadTodoModal);
const NotepadModal = lazy(loadNotepadModal);
const HabitsModal = lazy(loadHabitsModal);
const CountdownModal = lazy(loadCountdownModal);
const WeatherModal = lazy(loadWeatherModal);
const CalendarModal = lazy(loadCalendarModal);
const TranslateModal = lazy(loadTranslateModal);
const AiAssistantModal = lazy(loadAiAssistantModal);
const CalculatorModal = lazy(loadCalculatorModal);
const FinanceModal = lazy(loadFinanceModal);
const AiQuotaModal = lazy(loadAiQuotaModal);
const MailModal = lazy(loadMailModal);

const IDLE_MODAL_PRELOADERS: ReadonlyArray<() => Promise<unknown>> = [
  loadCalendarModal,
  loadWeatherModal,
  loadTodoModal,
  loadNotepadModal,
  loadSettingsModal,
  loadCalculatorModal,
  loadCountdownModal,
  loadHabitsModal,
  loadTranslateModal,
  loadAiAssistantModal,
  loadMailModal,
  loadFinanceModal,
  loadAiQuotaModal,
];
import { FinanceWidget } from './components/widgets/FinanceWidget';
import { AiQuotaWidget } from './components/widgets/AiQuotaWidget';
import { HistoryWidget } from './components/widgets/HistoryWidget';
import { ScreenTimeWidget } from './components/widgets/ScreenTimeWidget';
import { SystemMonitorWidget } from './components/widgets/SystemMonitorWidget';
import { CalculatorWidget } from './components/widgets/CalculatorWidget';
import { RssWidget } from './components/widgets/RssWidget';
import { BookmarkFolderWidget } from './components/widgets/BookmarkFolderWidget';
import { DownloadsWidget } from './components/widgets/DownloadsWidget';
import { TranslateWidget } from './components/widgets/TranslateWidget';
import { MailWidget, type MailWidgetOpenTarget } from './components/widgets/MailWidget';
import type { MailFocusRequest } from './components/modals/mail/mailModalTypes';
import { AiAssistantWidget } from './components/widgets/AiAssistantWidget';
import { WidgetStack } from './components/widgets/WidgetStack';

function isSameWidgetTarget(
  a: WidgetTargetRef | null,
  b: WidgetTargetRef | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.screenId === b.screenId &&
    a.itemId === b.itemId &&
    a.stackChildIndex === b.stackChildIndex
  );
}

const STANDALONE_WEATHER_DATA: WeatherWidgetData = {
  type: 'weather',
  locationMode: 'auto',
};

const STANDALONE_CLOCK_DATA: ClockData = {
  type: 'clock',
  viewType: 'world-clock',
};

export const App: React.FC = () => {
  const t = useT();
  const hydrated = useAppStore((s) => s.hydrated);
  const hydrate = useAppStore((s) => s.hydrate);
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const addScreen = useAppStore((s) => s.addScreen);
  const dock = useAppStore((s) => s.dock);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const editMode = useAppStore((s) => s.editMode);
  const setEditMode = useAppStore((s) => s.setEditMode);
  const systemDark = useSystemDark();

  useEffect(() => {
    document.title = t.appDocumentTitle;
    document.documentElement.lang = settings.lang;
  }, [settings.lang, t.appDocumentTitle]);

  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return;
    let cancelled = false;
    let cursor = 0;
    let timerId: number | null = null;
    let idleId: number | null = null;

    const scheduleNextSlice = () => {
      if (cancelled || cursor >= IDLE_MODAL_PRELOADERS.length) return;
      const runSlice = () => {
        idleId = null;
        if (cancelled) return;
        const batchEnd = Math.min(cursor + 2, IDLE_MODAL_PRELOADERS.length);
        while (cursor < batchEnd) {
          const loader = IDLE_MODAL_PRELOADERS[cursor];
          cursor += 1;
          void loader().catch(() => {});
        }
        scheduleNextSlice();
      };
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(runSlice, { timeout: 1200 });
      } else {
        timerId = window.setTimeout(runSlice, 80);
      }
    };

    timerId = window.setTimeout(scheduleNextSlice, 260);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [hydrated]);
  const openModalCount = useAppStore((s) => s.openModalCount);
  const commitGridLayout = useAppStore((s) => s.commitGridLayout);
  const mergeBookmarkIntoTarget = useAppStore((s) => s.mergeBookmarkIntoTarget);
  const moveScreenBookmarkToDockFolder = useAppStore((s) => s.moveScreenBookmarkToDockFolder);
  const moveDockBookmarkToFolder = useAppStore((s) => s.moveDockBookmarkToFolder);
  const createFolderWithDockBookmark = useAppStore((s) => s.createFolderWithDockBookmark);
  const updateBookmarkInFolder = useAppStore((s) => s.updateBookmarkInFolder);
  const mergeWidgetsIntoStack = useAppStore((s) => s.mergeWidgetsIntoStack);
  const mergeWidgetsIntoStackAcrossScreens = useAppStore(
    (s) => s.mergeWidgetsIntoStackAcrossScreens
  );
  const releaseStackChildToScreen = useAppStore((s) => s.releaseStackChildToScreen);
  const setStackActiveIndex = useAppStore((s) => s.setStackActiveIndex);
  const moveScreenItemToScreen = useAppStore((s) => s.moveScreenItemToScreen);
  const moveScreenItemToDock = useAppStore((s) => s.moveScreenItemToDock);
  const reorderDock = useAppStore((s) => s.reorderDock);
  const reorderDockToIndex = useAppStore((s) => s.reorderDockToIndex);
  const moveDockItemToScreen = useAppStore((s) => s.moveDockItemToScreen);
  const updateDockBookmark = useAppStore((s) => s.updateDockBookmark);
  const updateScreenItem = useAppStore((s) => s.updateScreenItem);
  const syncWeatherWidgets = useAppStore((s) => s.syncWeatherWidgets);
  const syncWidgetsByType = useAppStore((s) => s.syncWidgetsByType);
  const resizeScreenItem = useAppStore((s) => s.resizeScreenItem);
  const { cellSize, gap, dockItemSize } = useGridMetrics();
  const viewportMode = useViewportMode();

  const [screenRenameRequest, setScreenRenameRequest] = useState<{
    screenId: string;
    nonce: number;
  } | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalClosing, setAddModalClosing] = useState(false);
  const [addModalHideDockIcon, setAddModalHideDockIcon] = useState(false);
  const [addModalOrigin, setAddModalOrigin] = useState<{
    rect: OriginRect | null;
    source: 'dock' | 'external';
  }>({ rect: null, source: 'external' });
  const openAddLibraryModal = useCallback(
    (originRect?: OriginRect | null, source: 'dock' | 'external' = 'external') => {
      setAddModalClosing(false);
      setAddModalOrigin({
        rect: originRect ?? null,
        source,
      });
      setAddModalHideDockIcon(source === 'dock');
      setAddModalOpen(true);
    },
    []
  );
  const [widgetGalleryOpen, setWidgetGalleryOpen] = useState(false);
  const [onboardingReplayOpen, setOnboardingReplayOpen] = useState(false);
  const [replaceWidgetTarget, setReplaceWidgetTarget] = useState<WidgetReplaceTarget | null>(null);
  const [replaceBookmarkTarget, setReplaceBookmarkTarget] = useState<{
    screenId: string;
    itemId: string;
    label: string;
    dockId?: string;
    folderLocation?: 'grid' | 'dock';
    folderId?: string;
    childId?: string;
  } | null>(null);
  const prevEditModeRef = useRef(editMode);
  useEffect(() => {
    if (prevEditModeRef.current && !editMode) {
      setWidgetGalleryOpen(false);
      setReplaceWidgetTarget(null);
    }
    prevEditModeRef.current = editMode;
  }, [editMode]);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab | undefined>(undefined);
  const [settingsPendingTab, setSettingsPendingTab] = useState<SettingsTab | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [widgetContextMenu, setWidgetContextMenu] = useState<{
    screenId: string;
    itemId: string;
    x: number;
    y: number;
  } | null>(null);
  const [iconContextMenu, setIconContextMenu] = useState<
    | { location: 'grid'; screenId: string; itemId: string; x: number; y: number }
    | { location: 'dock'; dockId: string; x: number; y: number }
    | null
  >(null);
  const [activeTodoModal, setActiveTodoModal] = useState<WidgetTargetRef | null>(null);
  const [todoPendingTargetNonce, setTodoPendingTargetNonce] = useState(0);
  const [activeNotepadWidgetId, setActiveNotepadWidgetId] = useState<WidgetTargetRef | null>(null);
  const [notepadPendingNoteId, setNotepadPendingNoteId] = useState<string | null>(null);
  const [activeClockModal, setActiveClockModal] = useState<WidgetTargetRef | null>(null);

  const [openFolderState, setOpenFolderState] = useState<{
    location: 'grid' | 'dock';
    id: string;
    originKey: string;
    originRect: OriginRect | null;
  } | null>(null);
  const [folderClosing, setFolderClosing] = useState(false);

  const [editingBookmark, setEditingBookmark] = useState<
    | { location: 'grid'; screenId: string; itemId: string; data: BookmarkData }
    | { location: 'dock'; dockId: string; data: BookmarkData }
    | null
  >(null);

  const [activeSearchModal, setActiveSearchModal] = useState<SearchModalTarget | null>(null);
  const [activeCountdownModal, setActiveCountdownModal] = useState<WidgetTargetRef | null>(null);
  const [activeWeatherModal, setActiveWeatherModal] = useState<WidgetTargetRef | null>(null);
  const [weatherPendingTargetNonce, setWeatherPendingTargetNonce] = useState(0);
  const [activeCalendarModal, setActiveCalendarModal] = useState<WidgetTargetRef | null>(null);

  const [activeRssModal, setActiveRssModal] = useState<WidgetTargetRef | null>(null);
  const [activeTranslateModal, setActiveTranslateModal] = useState<WidgetTargetRef | null>(null);
  const [translateAppOpen, setTranslateAppOpen] = useState(false);
  const [standaloneTranslateData, setStandaloneTranslateData] = useState<TranslateWidgetData>({
    type: 'translate',
    sourceLang: 'auto',
    targetLang: 'en',
  });
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string>('');
  const [aiInitialDraftOnly, setAiInitialDraftOnly] = useState(false);
  const [aiInitialSessionId, setAiInitialSessionId] = useState<string>('');

  const activeTodoModalRef = useRef(activeTodoModal);
  activeTodoModalRef.current = activeTodoModal;
  const activeNotepadWidgetIdRef = useRef(activeNotepadWidgetId);
  activeNotepadWidgetIdRef.current = activeNotepadWidgetId;
  const activeWeatherModalRef = useRef(activeWeatherModal);
  activeWeatherModalRef.current = activeWeatherModal;
  const activeCalendarModalRef = useRef(activeCalendarModal);
  activeCalendarModalRef.current = activeCalendarModal;
  const activeClockModalRef = useRef(activeClockModal);
  activeClockModalRef.current = activeClockModal;

  const genie = useGenieWindowManager({ dockItemSize });
  const {
    geniePayload,
    minimizedSlotRefs,
    minimizedSlotFinalRectMeasurerRef,
    minimizedDockItems,
    isBusy: isGenieBusy,
    getPhase: getGeniePhase,
    getWindowProps: getGenieWindowProps,
    openWindow: openGenieWindow,
    restoreWindow: restoreGenieWindow,
    closeWindow: closeGenieWindow,
    handleRestoreMinimizedById,
    handleGenieFirstFrame,
    handleGenieComplete,
  } = genie;

  const consumeSettingsPendingTab = useCallback(() => setSettingsPendingTab(null), []);
  const consumeNotepadPendingNoteId = useCallback(() => setNotepadPendingNoteId(null), []);
  const consumeTodoPendingTarget = useCallback(() => setTodoPendingTargetNonce(0), []);
  const consumeWeatherPendingTarget = useCallback(() => setWeatherPendingTargetNonce(0), []);

  const openSettings = useCallback(
    (tab?: SettingsTab) => {
      if (isGenieBusy()) return;
      const phase = getGeniePhase('settings');
      if (phase === 'minimized') {
        if (tab) {
          setSettingsPendingTab(tab);
          restoreGenieWindow('settings', null, { forceRecapture: true });
        } else {
          setSettingsPendingTab(null);
          restoreGenieWindow('settings');
        }
        return;
      }
      if (phase === 'open') {
        if (tab) setSettingsPendingTab(tab);
        return;
      }
      setSettingsInitialTab(tab);
      setSettingsPendingTab(null);
      openGenieWindow('settings');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openCalendar = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      const sameTarget = isSameWidgetTarget(activeCalendarModalRef.current, targetRef);
      setActiveCalendarModal(targetRef);
      if (getGeniePhase('calendar') === 'minimized') {
        restoreGenieWindow(
          'calendar',
          null,
          !sameTarget ? { forceRecapture: true } : undefined
        );
        return;
      }
      openGenieWindow('calendar');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openNotepad = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      const latestScreens = useAppStore.getState().screens;
      const targetData = targetRef
        ? resolveTargetWidgetData<NotepadWidgetData>(latestScreens, targetRef, 'notepad')
        : null;
      const sameTarget = isSameWidgetTarget(activeNotepadWidgetIdRef.current, targetRef);
      setActiveNotepadWidgetId(targetRef);
      if (getGeniePhase('notepad') === 'minimized') {
        if (targetData?.pinnedNoteId && (!sameTarget || targetRef !== null)) {
          setNotepadPendingNoteId(targetData.pinnedNoteId);
          restoreGenieWindow('notepad', null, { forceRecapture: true });
        } else {
          setNotepadPendingNoteId(null);
          restoreGenieWindow('notepad');
        }
        return;
      }
      setNotepadPendingNoteId(null);
      openGenieWindow('notepad');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openTodo = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      const sameTarget = isSameWidgetTarget(activeTodoModalRef.current, targetRef);
      setActiveTodoModal(targetRef);
      if (getGeniePhase('todo') === 'minimized') {
        if (targetRef !== null && !sameTarget) {
          setTodoPendingTargetNonce((n) => n + 1);
          restoreGenieWindow('todo', null, { forceRecapture: true });
        } else {
          restoreGenieWindow('todo');
        }
        return;
      }
      openGenieWindow('todo');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openWeather = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      const sameTarget = isSameWidgetTarget(activeWeatherModalRef.current, targetRef);
      setActiveWeatherModal(targetRef);
      if (getGeniePhase('weather') === 'minimized') {
        if (!sameTarget) {
          setWeatherPendingTargetNonce((n) => n + 1);
          restoreGenieWindow('weather', null, { forceRecapture: true });
        } else {
          restoreGenieWindow('weather');
        }
        return;
      }
      openGenieWindow('weather');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openClock = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      const sameTarget = isSameWidgetTarget(activeClockModalRef.current, targetRef);
      setActiveClockModal(targetRef);
      if (getGeniePhase('clock') === 'minimized') {
        restoreGenieWindow(
          'clock',
          null,
          !sameTarget ? { forceRecapture: true } : undefined
        );
        return;
      }
      openGenieWindow('clock');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openHabits = useCallback(() => {
    if (isGenieBusy()) return;
    if (getGeniePhase('habits') === 'minimized') {
      restoreGenieWindow('habits');
      return;
    }
    openGenieWindow('habits');
  }, [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]);

  const openFinance = useCallback(() => {
    if (isGenieBusy()) return;
    if (getGeniePhase('finance') === 'minimized') {
      restoreGenieWindow('finance');
      return;
    }
    openGenieWindow('finance');
  }, [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]);

  const openAiQuota = useCallback(() => {
    if (isGenieBusy()) return;
    if (getGeniePhase('ai-quota') === 'minimized') {
      restoreGenieWindow('ai-quota');
      return;
    }
    openGenieWindow('ai-quota');
  }, [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]);

  const [mailFocusRequest, setMailFocusRequest] = useState<MailFocusRequest | null>(null);
  const [activeMailWidget, setActiveMailWidget] = useState<WidgetTargetRef | null>(null);
  const consumeMailFocusRequest = useCallback(() => setMailFocusRequest(null), []);

  const openMail = useCallback(
    (
      targetRef: WidgetTargetRef | null,
      target?: MailWidgetOpenTarget & { composeNew?: boolean }
    ) => {
      if (isGenieBusy()) return;
      setActiveMailWidget(targetRef);
      if (target) {
        setMailFocusRequest({
          nonce: Date.now(),
          provider: target.provider,
          filter: target.filter,
          focusMessage: target.focusMessage,
          composeNew: target.composeNew,
        });
      }
      if (getGeniePhase('mail') === 'minimized') {
        restoreGenieWindow('mail', null, target ? { forceRecapture: true } : undefined);
        return;
      }
      openGenieWindow('mail');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  useEffect(() => {
    const handleOpenMailApp = () => openMail(null);
    window.addEventListener('tabos:open-mail', handleOpenMailApp);
    return () => window.removeEventListener('tabos:open-mail', handleOpenMailApp);
  }, [openMail]);

  const openCountdown = useCallback(
    (targetRef: WidgetTargetRef) => {
      if (isGenieBusy()) return;
      setActiveCountdownModal(targetRef);
      if (getGeniePhase('countdown') === 'minimized') {
        restoreGenieWindow('countdown');
        return;
      }
      openGenieWindow('countdown');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openCalculator = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      if (targetRef) {
        setCalculatorAppOpen(false);
        setActiveCalculatorModal(targetRef);
      } else {
        setActiveCalculatorModal(null);
        setCalculatorAppOpen(true);
      }
      if (getGeniePhase('calculator') === 'minimized') {
        restoreGenieWindow('calculator');
        return;
      }
      openGenieWindow('calculator');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  const openTranslate = useCallback(
    (targetRef: WidgetTargetRef | null) => {
      if (isGenieBusy()) return;
      if (targetRef) {
        setTranslateAppOpen(false);
        setActiveTranslateModal(targetRef);
      } else {
        setActiveTranslateModal(null);
        setTranslateAppOpen(true);
      }
      if (getGeniePhase('translate') === 'minimized') {
        restoreGenieWindow('translate');
        return;
      }
      openGenieWindow('translate');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  useEffect(() => {
    const handleOpenNotesApp = () => openNotepad(null);
    const handleOpenRemindersApp = () => openTodo(null);
    const handleOpenCalendarApp = () => openCalendar(null);
    const handleOpenWeatherApp = () => openWeather(null);
    const handleOpenClockApp = () => openClock(null);
    const handleOpenCalculatorApp = (ev: Event) => {
      const detail = (ev as CustomEvent<CalculatorFocusRequest | undefined>).detail;
      if (detail) {
        setCalculatorFocusRequest(detail);
      }
      const refId = detail?.refId;
      if (refId) {
        const parts = refId.split(':');
        if (parts.length >= 2) {
          const stackIndex = parts.length >= 3 ? Number(parts[2]) : undefined;
          openCalculator({
            screenId: parts[0],
            itemId: parts[1],
            ...(typeof stackIndex === 'number' && Number.isFinite(stackIndex) ? { stackIndex } : {}),
          });
          return;
        }
      }
      openCalculator(null);
    };
    const handleOpenTranslateApp = () => openTranslate(null);
    window.addEventListener('tabos:open-notes', handleOpenNotesApp);
    window.addEventListener('tabos:open-reminders', handleOpenRemindersApp);
    window.addEventListener('tabos:open-calendar', handleOpenCalendarApp);
    window.addEventListener('tabos:open-weather', handleOpenWeatherApp);
    window.addEventListener('tabos:open-clock', handleOpenClockApp);
    window.addEventListener('tabos:open-calculator', handleOpenCalculatorApp);
    window.addEventListener('tabos:open-translate', handleOpenTranslateApp);
    return () => {
      window.removeEventListener('tabos:open-notes', handleOpenNotesApp);
      window.removeEventListener('tabos:open-reminders', handleOpenRemindersApp);
      window.removeEventListener('tabos:open-calendar', handleOpenCalendarApp);
      window.removeEventListener('tabos:open-weather', handleOpenWeatherApp);
      window.removeEventListener('tabos:open-clock', handleOpenClockApp);
      window.removeEventListener('tabos:open-calculator', handleOpenCalculatorApp);
      window.removeEventListener('tabos:open-translate', handleOpenTranslateApp);
    };
  }, [openCalculator, openCalendar, openClock, openNotepad, openTodo, openTranslate, openWeather]);

  const petColor = normalizeAiPetColor(settings.aiPetColor);

  const minimizedDockWindows = useMemo<MinimizedDockWindow[]>(() => {
    const metaById: Record<
      GenieWindowId,
      { label: string; badgeIcon: React.ReactNode; fallbackIcon: React.ReactNode }
    > = {
      'ai-assistant': {
        label: t.aiAssistantTitle ?? 'AI 助手',
        badgeIcon: <GrokBotDockIcon color={petColor} />,
        fallbackIcon: (
          <span className="flex h-full w-full overflow-hidden rounded-[25.6%] shadow-[0_2px_8px_rgba(0,0,0,0.16)]">
            <GrokBotDockIcon color={petColor} />
          </span>
        ),
      },
      calendar: {
        label: t.calendarTitle,
        badgeIcon: (
          <img
            src="./static/svg/widgets/calendar.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-white object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/calendar.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-white object-cover"
          />
        ),
      },
      clock: {
        label: t.clockTabWorld,
        badgeIcon: (
          <img
            src="./static/svg/widgets/clock.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-[#1c1c1e] object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/clock.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-[#1c1c1e] object-cover"
          />
        ),
      },
      notepad: {
        label: t.notepadTitle,
        badgeIcon: (
          <img
            src="./static/svg/widgets/notes.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-white object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/notes.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-white object-cover"
          />
        ),
      },
      todo: {
        label: t.todoTitle,
        badgeIcon: (
          <img
            src="./static/svg/widgets/reminders.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-white object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/reminders.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-white object-cover"
          />
        ),
      },
      weather: {
        label: t.weatherWidget,
        badgeIcon: (
          <img
            src="./static/svg/widgets/weather.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-[#1d6ff2] object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/weather.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-[#1d6ff2] object-cover"
          />
        ),
      },
      habits: {
        label: t.habitsTitle,
        badgeIcon: (
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#ff9500] to-[#ff5e3a] text-white">
            <Flame className="h-[64%] w-[64%]" strokeWidth={2.2} />
          </span>
        ),
        fallbackIcon: (
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] bg-gradient-to-br from-[#ff9500] to-[#ff5e3a] text-white">
            <Flame className="h-[48%] w-[48%]" strokeWidth={2} />
          </span>
        ),
      },
      countdown: {
        label: t.countdownWidget,
        badgeIcon: (
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#ff5e57] to-[#ff3b30] text-white">
            <Timer className="h-[64%] w-[64%]" strokeWidth={2.2} />
          </span>
        ),
        fallbackIcon: (
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] bg-gradient-to-br from-[#ff5e57] to-[#ff3b30] text-white">
            <Timer className="h-[52%] w-[52%]" strokeWidth={2.1} />
          </span>
        ),
      },
      calculator: {
        label: t.calculatorWidget,
        badgeIcon: (
          <img
            src="./static/svg/widgets/calculator.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-[#d4d4d2] object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/calculator.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-[#d4d4d2] object-cover"
          />
        ),
      },
      translate: {
        label: t.translateWidget,
        badgeIcon: (
          <img
            src="./static/svg/widgets/translate.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-[#141414] object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/translate.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-[#141414] object-cover"
          />
        ),
      },
      finance: {
        label: t.financeWidget,
        badgeIcon: (
          <span className="flex h-full w-full items-center justify-center bg-[#16a34a] text-white">
            <Landmark className="h-[60%] w-[60%]" strokeWidth={2.2} />
          </span>
        ),
        fallbackIcon: (
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] bg-[#16a34a] text-white">
            <Landmark className="h-[48%] w-[48%]" strokeWidth={2.1} />
          </span>
        ),
      },
      'ai-quota': {
        label: t.aiQuotaWidget,
        badgeIcon: (
          <span className="flex h-full w-full items-center justify-center bg-[#007aff] text-white">
            <Gauge className="h-[60%] w-[60%]" strokeWidth={2.2} />
          </span>
        ),
        fallbackIcon: (
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] bg-[#007aff] text-white">
            <Gauge className="h-[48%] w-[48%]" strokeWidth={2.1} />
          </span>
        ),
      },
      mail: {
        label: t.mailAppTitle,
        badgeIcon: (
          <img
            src="./static/svg/widgets/mail.svg"
            alt=""
            draggable={false}
            className="h-full w-full bg-[#0a7bf5] object-cover"
          />
        ),
        fallbackIcon: (
          <img
            src="./static/svg/widgets/mail.svg"
            alt=""
            draggable={false}
            className="h-full w-full overflow-hidden rounded-[25.6%] bg-[#0a7bf5] object-cover"
          />
        ),
      },
      settings: {
        label: t.settings,
        badgeIcon: (
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#8e8e93] to-[#48484a] text-white">
            <Settings className="h-[64%] w-[64%]" strokeWidth={2.1} />
          </span>
        ),
        fallbackIcon: (
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[25.6%] bg-gradient-to-br from-[#8e8e93] to-[#48484a] text-white">
            <Settings className="h-[50%] w-[50%]" strokeWidth={2} />
          </span>
        ),
      },
    };

    return minimizedDockItems.map((item) => {
      const meta = metaById[item.id];
      return {
        id: item.id,
        label: meta.label,
        hiddenDuringGenie: item.hiddenDuringGenie,
        collapsing: item.collapsing,
        icon: (
          <MacWindowThumbnail
            snapshot={item.snapshot}
            badgeIcon={meta.badgeIcon}
            fallbackIcon={meta.fallbackIcon}
          />
        ),
      };
    });
  }, [minimizedDockItems, petColor, t]);

  const openAiAssistant = useCallback(
    (prompt?: string, options?: { draftOnly?: boolean; sessionId?: string }) => {
      if (isGenieBusy()) return;
      if (prompt) {
        setAiInitialPrompt(prompt);
        setAiInitialDraftOnly(Boolean(options?.draftOnly));
        setAiInitialSessionId('');
      } else if (options?.sessionId) {
        setAiInitialPrompt('');
        setAiInitialDraftOnly(false);
        setAiInitialSessionId(options.sessionId);
      } else {
        setAiInitialPrompt('');
        setAiInitialDraftOnly(false);
        setAiInitialSessionId('');
      }
      if (getGeniePhase('ai-assistant') === 'minimized') {
        restoreGenieWindow(
          'ai-assistant',
          null,
          prompt || options?.sessionId ? { forceRecapture: true } : undefined
        );
        return;
      }
      openGenieWindow('ai-assistant');
    },
    [getGeniePhase, isGenieBusy, openGenieWindow, restoreGenieWindow]
  );

  useEffect(() => {
    const handleOpenAiApp = (e: Event) => {
      const detail = (e as CustomEvent<OpenAiAssistantDetail>).detail;
      if (!detail?.prompt) return;
      openAiAssistant(detail.prompt, { draftOnly: Boolean(detail.draftOnly) });
    };
    window.addEventListener(OPEN_AI_ASSISTANT_EVENT, handleOpenAiApp);
    return () => {
      window.removeEventListener(OPEN_AI_ASSISTANT_EVENT, handleOpenAiApp);
    };
  }, [openAiAssistant]);

  const [desktopSearchOpen, setDesktopSearchOpen] = useState(false);
  const [desktopSearchClosing, setDesktopSearchClosing] = useState(false);
  const [desktopSearchOrigin, setDesktopSearchOrigin] = useState<OriginRect | null>(null);

  const resolveDesktopSearchTriggerRect = useCallback((): OriginRect | null => {
    if (typeof document === 'undefined') return null;
    const btn = document.querySelector<HTMLElement>('[data-desktop-search-trigger="true"]');
    if (!btn) return null;
    const rect = getElementOriginRect(btn);
    if (!rect) return null;
    const parsedRadius = parseFloat(window.getComputedStyle(btn).borderTopLeftRadius);
    if (Number.isFinite(parsedRadius) && parsedRadius >= 0) {
      rect.radiusPx = parsedRadius;
    }
    return rect;
  }, []);

  const handleNextWallpaper = useNextWallpaper();

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const shortcuts = resolveShortcutMap(useAppStore.getState().settings.shortcuts);
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (matchesShortcut(e, shortcuts.toggleAi)) {
        if (e.repeat) return;
        if (inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) return;
        if (isGenieBusy()) return;
        e.preventDefault();
        setDesktopSearchOpen(false);
        const phase = getGeniePhase('ai-assistant');
        if (phase === 'open') {
          closeGenieWindow('ai-assistant');
        } else if (phase === 'minimized') {
          restoreGenieWindow('ai-assistant');
        } else if (openModalCount === 0) {
          openGenieWindow('ai-assistant');
        }
        return;
      }

      if (matchesShortcut(e, shortcuts.openSettings)) {
        if (e.repeat) return;
        if (inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) return;
        e.preventDefault();
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        setDesktopSearchOpen(false);
        openSettings();
        return;
      }

      if (inEditable) return;

      const isDesktopIdle =
        openModalCount === 0 && !editMode && !widgetGalleryOpen && !desktopSearchOpen;

      if (matchesShortcut(e, shortcuts.openShortcutHelp) && openModalCount === 0 && !desktopSearchOpen) {
        if (e.repeat) return;
        e.preventDefault();
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        openSettings('shortcuts');
        return;
      }

      if (matchesShortcut(e, shortcuts.toggleEditMode) && openModalCount === 0 && !desktopSearchOpen) {
        if (e.repeat) return;
        e.preventDefault();
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        setEditMode(!editMode);
        return;
      }

      if (matchesShortcut(e, shortcuts.openAddLibrary) && openModalCount === 0 && !desktopSearchOpen) {
        if (e.repeat) return;
        e.preventDefault();
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        openAddLibraryModal(null, 'external');
        return;
      }

      if (matchesShortcut(e, shortcuts.nextWallpaper) && openModalCount === 0 && !desktopSearchOpen) {
        if (e.repeat) return;
        e.preventDefault();
        void handleNextWallpaper();
        return;
      }

      if (matchesShortcut(e, shortcuts.openDesktopSearch) && isDesktopIdle) {
        if (e.repeat) return;
        e.preventDefault();
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        setDesktopSearchOrigin(resolveDesktopSearchTriggerRect());
        setDesktopSearchClosing(false);
        setDesktopSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [
    closeGenieWindow,
    desktopSearchOpen,
    editMode,
    getGeniePhase,
    handleNextWallpaper,
    isGenieBusy,
    openAddLibraryModal,
    openGenieWindow,
    openModalCount,
    openSettings,
    resolveDesktopSearchTriggerRect,
    restoreGenieWindow,
    setEditMode,
    widgetGalleryOpen,
  ]);

  const [activeCalculatorModal, setActiveCalculatorModal] = useState<WidgetTargetRef | null>(null);
  const [calculatorAppOpen, setCalculatorAppOpen] = useState(false);
  const [standaloneCalculatorData, setStandaloneCalculatorData] = useState<CalculatorWidgetData>(
    readStandaloneCalculatorDataSync
  );
  const [calculatorFocusRequest, setCalculatorFocusRequest] =
    useState<CalculatorFocusRequest | null>(null);
  const standaloneCalculatorDataRef = useRef(standaloneCalculatorData);
  standaloneCalculatorDataRef.current = standaloneCalculatorData;

  const updateStandaloneCalculatorData = useCallback((patch: Partial<CalculatorWidgetData>) => {
    setStandaloneCalculatorData((prev) => {
      const next: CalculatorWidgetData = { ...prev, ...patch, type: 'calculator' };
      standaloneCalculatorDataRef.current = next;
      void saveAuxData(STANDALONE_CALCULATOR_STORAGE_KEY, next);
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    void loadAuxData<unknown>(STANDALONE_CALCULATOR_STORAGE_KEY).then((raw) => {
      if (!active || raw === null) return;
      const normalized = normalizeStandaloneCalculatorData(raw);
      standaloneCalculatorDataRef.current = normalized;
      setStandaloneCalculatorData(normalized);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      const onExtStorageChange = (
        changes: Record<string, chrome.storage.StorageChange>,
        areaName: string
      ) => {
        if (areaName !== 'local') return;
        const change = changes[STANDALONE_CALCULATOR_STORAGE_KEY];
        if (!change) return;
        const next = normalizeStandaloneCalculatorData(change.newValue);
        standaloneCalculatorDataRef.current = next;
        setStandaloneCalculatorData(next);
      };
      chrome.storage.onChanged.addListener(onExtStorageChange);
      return () => chrome.storage.onChanged.removeListener(onExtStorageChange);
    }
    const onWebStorageChange = (e: StorageEvent) => {
      if (e.key !== STANDALONE_CALCULATOR_STORAGE_KEY) return;
      if (!e.newValue) {
        standaloneCalculatorDataRef.current = DEFAULT_STANDALONE_CALCULATOR_DATA;
        setStandaloneCalculatorData(DEFAULT_STANDALONE_CALCULATOR_DATA);
        return;
      }
      try {
        const next = normalizeStandaloneCalculatorData(JSON.parse(e.newValue));
        standaloneCalculatorDataRef.current = next;
        setStandaloneCalculatorData(next);
      } catch {
        // ignore invalid cross-tab payload
      }
    };
    window.addEventListener('storage', onWebStorageChange);
    return () => window.removeEventListener('storage', onWebStorageChange);
  }, []);

  useEffect(() => {
    return registerStandaloneCalculatorBridge(
      () => standaloneCalculatorDataRef.current,
      updateStandaloneCalculatorData
    );
  }, [updateStandaloneCalculatorData]);
  const [activeBookmarkFolderModal, setActiveBookmarkFolderModal] =
    useState<WidgetTargetRef | null>(null);
  const [activeStackModal, setActiveStackModal] = useState<StackModalTarget | null>(null);
  const [activeAppearanceModal, setActiveAppearanceModal] =
    useState<AppearanceModalTarget | null>(null);
  const updateNoticeOpen = useUpdateStore((s) => s.noticeModalOpen);
  const closeUpdateNotice = useUpdateStore((s) => s.closeNoticeModal);
  const [pendingUpdateNotice, setPendingUpdateNotice] = useState(false);

  useEffect(() => {
    void initSyncBridge().catch((err) => {
      console.error('[TabOS] Sync bridge init failed:', err);
    });
    const runAndNotifyUpdate = async () => {
      await useUpdateStore.getState().runAutoCheck();
      const state = useUpdateStore.getState();
      if (
        state.hasUnreadUpdate &&
        state.latestRelease &&
        state.notifiedVersion !== state.latestRelease.version
      ) {
        setPendingUpdateNotice(true);
      }
    };
    const timer = window.setTimeout(() => {
      void runAndNotifyUpdate();
    }, 2500);
    const interval = window.setInterval(
      () => {
        void runAndNotifyUpdate();
      },
      6 * 60 * 60 * 1000
    );
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!pendingUpdateNotice) return;
    const isDesktopIdle = () => {
      if (document.visibilityState !== 'visible') return false;
      const app = useAppStore.getState();
      if (app.openModalCount > 0 || app.editMode) return false;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return false;
      }
      return true;
    };

    const tryShowNotice = () => {
      if (!isDesktopIdle()) return false;
      const state = useUpdateStore.getState();
      if (
        !state.hasUnreadUpdate ||
        !state.latestRelease ||
        state.notifiedVersion === state.latestRelease.version
      ) {
        setPendingUpdateNotice(false);
        return true;
      }
      const nextVersion = state.latestRelease.version;
      setPendingUpdateNotice(false);
      void state.markVersionNotified(nextVersion);
      state.openNoticeModal();
      return true;
    };

    if (openModalCount > 0 || editMode) return;
    let pollId: number | null = null;
    const timer = window.setTimeout(() => {
      if (!tryShowNotice()) {
        pollId = window.setInterval(() => {
          if (tryShowNotice() && pollId !== null) {
            window.clearInterval(pollId);
            pollId = null;
          }
        }, 1200);
      }
    }, 600);
    return () => {
      window.clearTimeout(timer);
      if (pollId !== null) {
        window.clearInterval(pollId);
      }
    };
  }, [pendingUpdateNotice, openModalCount, editMode]);

  const activeIdx = Math.max(
    0,
    screens.findIndex((sc) => sc.id === activeScreenId)
  );
  const activeScreen = screens[activeIdx] ?? screens[0];

  const isContextMenuOpen = Boolean(contextMenuPos || widgetContextMenu || iconContextMenu);
  const isDraggingRef = useRef(false);

  const {
    viewportRef,
    screenTrackRef,
    resetViewportScroll,
    triggerScreenBounce,
    syncDraggingActivity,
    handleViewportPointerDown,
    handleViewportPointerUp,
    handleViewportPointerCancel,
  } = useScreenPager({
    hydrated,
    screens,
    activeIdx,
    setActiveScreen,
    cellSize,
    gap,
    viewportMode,
    editMode,
    openModalCount,
    isDraggingRef,
    isContextMenuOpen,
  });

  const {
    sensors,
    dockPriorityCollision,
    activeDrag,
    previewLayout,
    setPreviewLayout,
    mergeTargetId,
    mergeTargetKind,
    dragHint,
    dockInsertIndex,
    dropAnimation,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleDragCancel,
  } = useDesktopDnd({
    screens,
    activeScreen,
    dock,
    cellSize,
    gap,
    dockItemSize,
    editMode,
    lang: settings.lang,
    stackLimitHint: t.stackLimitHint,
    resetViewportScroll,
    setActiveScreen,
    addScreen,
    commitGridLayout,
    mergeBookmarkIntoTarget,
    mergeWidgetsIntoStack,
    mergeWidgetsIntoStackAcrossScreens,
    moveScreenItemToScreen,
    moveScreenItemToDock,
    reorderDock,
    reorderDockToIndex,
    moveDockItemToScreen,
    onDragStartEditMode: () => setWidgetGalleryOpen(false),
  });

  const isDraggingActive = Boolean(activeDrag);
  isDraggingRef.current = isDraggingActive;
  useLayoutEffect(() => {
    syncDraggingActivity(isDraggingActive);
  }, [isDraggingActive, syncDraggingActivity]);

  useGlobalDesktopEffects({
    onEdgeBounce: triggerScreenBounce,
    isDragging: Boolean(activeDrag),
    isContextMenuOpen,
  });

  const updateWidgetTarget = useCallback(
    (ref: WidgetTargetRef, patch: Partial<WidgetData>) => {
      const latestScreens = useAppStore.getState().screens;
      const targetScreen = latestScreens.find((sc) => sc.id === ref.screenId);
      const targetItem = targetScreen?.layout.find((it) => it.id === ref.itemId);
      if (!targetItem) return;

      const currentData =
        ref.stackChildIndex === undefined
          ? targetItem.data
          : targetItem.data.type === 'stack'
          ? targetItem.data.items[ref.stackChildIndex]
          : undefined;

      if (currentData?.type === 'weather') {
        const weatherPatch = patch as Partial<WeatherWidgetData>;
        const applySelf = (selfPatch: Partial<WeatherWidgetData>) => {
          if (ref.stackChildIndex === undefined) {
            updateScreenItem(ref.screenId, ref.itemId, selfPatch);
          } else if (targetItem.data.type === 'stack') {
            const idx = ref.stackChildIndex;
            const nextItems = targetItem.data.items.map((sub, i) =>
              i === idx ? ({ ...sub, ...selfPatch } as StackChildWidgetData) : sub
            );
            updateScreenItem(ref.screenId, ref.itemId, { items: nextItems });
          }
        };

        const credPatch: Partial<WeatherWidgetData> = {};
        if ('apiHost' in weatherPatch) credPatch.apiHost = weatherPatch.apiHost;
        if ('apiKey' in weatherPatch) credPatch.apiKey = weatherPatch.apiKey;
        if (Object.keys(credPatch).length > 0) {
          syncWeatherWidgets(credPatch);
        }

        const isLocalInstanceChange =
          'viewMode' in weatherPatch ||
          'detailSlot' in weatherPatch ||
          'locationMode' in weatherPatch ||
          'customLocationId' in weatherPatch ||
          'customLocationName' in weatherPatch;

        if (isLocalInstanceChange) {
          applySelf(weatherPatch);
          return;
        }

        if ('cached' in weatherPatch) {
          syncWeatherWidgets(
            { cached: weatherPatch.cached },
            { ...currentData, ...credPatch }
          );
        }
        return;
      }

      let sharedPatch: Record<string, unknown> | null = null;
      let localPatch: Record<string, unknown> = patch as Record<string, unknown>;
      const sharedKeys = currentData ? SHARED_WIDGET_FIELDS[currentData.type] : undefined;
      if (sharedKeys) {
        const nextShared: Record<string, unknown> = {};
        const nextLocal: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) {
          if (sharedKeys.includes(k)) nextShared[k] = v;
          else nextLocal[k] = v;
        }
        if (Object.keys(nextShared).length > 0) {
          sharedPatch = nextShared;
          localPatch = nextLocal;
        }
      }

      if (Object.keys(localPatch).length > 0) {
        if (ref.stackChildIndex === undefined) {
          updateScreenItem(ref.screenId, ref.itemId, localPatch as Partial<WidgetData>);
        } else if (targetItem.data.type === 'stack') {
          const idx = ref.stackChildIndex;
          const nextItems = targetItem.data.items.map((sub, i) =>
            i === idx ? ({ ...sub, ...localPatch } as StackChildWidgetData) : sub
          );
          updateScreenItem(ref.screenId, ref.itemId, { items: nextItems });
        }
      }

      if (sharedPatch && currentData) {
        syncWidgetsByType(
          currentData.type as 'search' | 'calendar',
          sharedPatch as Partial<SearchData | CalendarWidgetData>
        );
      }
    },
    [syncWeatherWidgets, syncWidgetsByType, updateScreenItem]
  );

  const renderWidgetDataNode = useCallback(
    (
      screenId: string,
      widgetData: WidgetData,
      itemId: string,
      rawWidthCells: number,
      rawHeightCells: number,
      stackChildIndex?: number,
      isOverlay = false
    ): React.ReactNode => {
      const { widthCells, heightCells } = toLogicalWidgetSpan(rawWidthCells, rawHeightCells);
      const targetRef: WidgetTargetRef = {
        screenId,
        itemId,
        ...(stackChildIndex !== undefined ? { stackChildIndex } : {}),
      };
      const patchSelf = (patch: Partial<WidgetData>) => updateWidgetTarget(targetRef, patch);

      switch (widgetData.type) {
        case 'bookmark':
          return (
            <BookmarkWidget
              data={widgetData}
              editMode={editMode}
              onEdit={() =>
                setEditingBookmark({
                  location: 'grid',
                  screenId,
                  itemId,
                  data: widgetData,
                })
              }
            />
          );
        case 'folder': {
          const isFolderTarget =
            openFolderState?.location === 'grid' && openFolderState.id === itemId;
          return (
            <FolderWidget
              data={widgetData}
              originKey={`grid:${itemId}`}
              hidden={isFolderTarget && !folderClosing}
              revealing={isFolderTarget && folderClosing}
              onOpen={(originRect) => {
                if (!editMode) {
                  setFolderClosing(false);
                  setOpenFolderState({
                    location: 'grid',
                    id: itemId,
                    originKey: `grid:${itemId}`,
                    originRect: originRect ?? null,
                  });
                }
              }}
            />
          );
        }
        case 'clock':
          return (
            <ClockWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) openClock(targetRef);
              }}
            />
          );
        case 'search': {
          const searchOriginKey = buildSearchOriginKey(
            screenId,
            itemId,
            stackChildIndex
          );
          const isSearchHidden =
            !isOverlay &&
            activeSearchModal?.screenId === screenId &&
            activeSearchModal?.itemId === itemId &&
            activeSearchModal?.stackChildIndex === stackChildIndex;
          return (
            <SearchWidget
              data={widgetData}
              originKey={isOverlay ? undefined : searchOriginKey}
              hidden={isSearchHidden}
              onUpdate={patchSelf}
              onOpenModal={(originRect) => {
                if (!editMode) {
                  setActiveSearchModal({
                    ...targetRef,
                    originKey: searchOriginKey,
                    originRect: originRect ?? null,
                  });
                }
              }}
            />
          );
        }
        case 'todo':
          return (
            <TodoWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) openTodo(targetRef);
              }}
            />
          );
        case 'notepad':
          return (
            <NotepadWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) openNotepad(targetRef);
              }}
            />
          );
        case 'habits':
          return (
            <HabitsWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) openHabits();
              }}
            />
          );
        case 'countdown':
          return (
            <CountdownWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) openCountdown(targetRef);
              }}
            />
          );
        case 'weather':
          return (
            <WeatherWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) openWeather(targetRef);
              }}
            />
          );
        case 'calendar':
          return (
            <CalendarWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) openCalendar(targetRef);
              }}
            />
          );
        case 'calculator':
          return (
            <CalculatorWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) {
                  openCalculator(targetRef);
                }
              }}
            />
          );
        case 'finance':
          return (
            <FinanceWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) openFinance();
              }}
            />
          );
        case 'ai-quota':
          return (
            <AiQuotaWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) openAiQuota();
              }}
            />
          );
        case 'rss':
          return (
            <RssWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) setActiveRssModal(targetRef);
              }}
            />
          );
        case 'history':
          return (
            <HistoryWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
            />
          );
        case 'bookmarks-folder':
          return (
            <BookmarkFolderWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenModal={() => {
                if (!editMode) setActiveBookmarkFolderModal(targetRef);
              }}
            />
          );
        case 'screen-time':
          return (
            <ScreenTimeWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
            />
          );
        case 'system-monitor':
          return (
            <SystemMonitorWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
            />
          );
        case 'downloads':
          return (
            <DownloadsWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
            />
          );
        case 'translate':
          return (
            <TranslateWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={() => {
                if (!editMode) {
                  openTranslate(targetRef);
                }
              }}
              onOpenAiSettings={() => {
                if (!editMode) openSettings('ai');
              }}
            />
          );
        case 'mail':
          return (
            <MailWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onUpdate={patchSelf}
              onOpenModal={(target) => {
                if (!editMode) openMail(targetRef, target ?? {});
              }}
              onOpenMailSettings={() => {
                if (!editMode) openSettings('mail');
              }}
            />
          );
        case 'ai':
          return (
            <AiAssistantWidget
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onOpenAssistant={(prompt) => {
                if (!editMode) {
                  openAiAssistant(prompt);
                }
              }}
              onOpenAiSettings={() => {
                if (!editMode) openSettings('ai');
              }}
            />
          );
        case 'stack': {
          return (
            <WidgetStack
              stackId={itemId}
              data={widgetData}
              widthCells={widthCells}
              heightCells={heightCells}
              onChangeIndex={(nextIdx) => setStackActiveIndex(screenId, itemId, nextIdx)}
              onUpdateChild={(childIdx, patch) =>
                updateWidgetTarget(
                  {
                    screenId,
                    itemId,
                    stackChildIndex: childIdx,
                  },
                  patch
                )
              }
              renderChild={(childData, childIdx) =>
                renderWidgetDataNode(
                  screenId,
                  childData,
                  itemId,
                  rawWidthCells,
                  rawHeightCells,
                  childIdx,
                  isOverlay
                )
              }
            />
          );
        }
      }
    },
    [
      activeSearchModal?.itemId,
      activeSearchModal?.screenId,
      activeSearchModal?.stackChildIndex,
      editMode,
      folderClosing,
      openAiAssistant,
      openCalculator,
      openCalendar,
      openClock,
      openCountdown,
      openFolderState?.id,
      openFolderState?.location,
      openHabits,
      openMail,
      openNotepad,
      openSettings,
      openTodo,
      openTranslate,
      openWeather,
      setStackActiveIndex,
      updateWidgetTarget,
    ]
  );

  const renderWidget = useCallback(
    (item: ScreenItem, screenId: string) =>
      renderWidgetDataNode(screenId, item.data, item.id, item.position.w, item.position.h),
    [renderWidgetDataNode]
  );

  const renderOverlayWidget = useCallback(
    (item: ScreenItem, screenId: string) =>
      renderWidgetDataNode(
        screenId,
        item.data,
        item.id,
        item.position.w,
        item.position.h,
        undefined,
        true
      ),
    [renderWidgetDataNode]
  );

  const openFolderData: FolderData | null = (() => {
    if (!openFolderState) return null;
    if (openFolderState.location === 'dock') {
      const found = dock.find((d) => d.id === openFolderState.id);
      return found?.data.type === 'folder' ? found.data : null;
    }
    const found = activeScreen.layout.find((i) => i.id === openFolderState.id);
    return found?.data.type === 'folder' ? found.data : null;
  })();

  const liveSearchData = resolveTargetWidgetData<SearchData>(screens, activeSearchModal, 'search');
  const liveCountdownData = resolveTargetWidgetData<CountdownWidgetData>(
    screens,
    activeCountdownModal,
    'countdown'
  );
  const liveWeatherData = resolveTargetWidgetData<WeatherWidgetData>(
    screens,
    activeWeatherModal,
    'weather'
  );
  const liveTodoData = resolveTargetWidgetData<TodoWidgetData>(screens, activeTodoModal, 'todo');
  const liveCalendarData = resolveTargetWidgetData<CalendarWidgetData>(
    screens,
    activeCalendarModal,
    'calendar'
  );
  const liveClockData = resolveTargetWidgetData<ClockData>(screens, activeClockModal, 'clock');
  const liveNotepadData = resolveTargetWidgetData<NotepadWidgetData>(
    screens,
    activeNotepadWidgetId,
    'notepad'
  );
  const liveRssData = resolveTargetWidgetData<RssWidgetData>(screens, activeRssModal, 'rss');
  const liveTranslateData = resolveTargetWidgetData<TranslateWidgetData>(
    screens,
    activeTranslateModal,
    'translate'
  );
  const liveCalculatorData = resolveTargetWidgetData<CalculatorWidgetData>(
    screens,
    activeCalculatorModal,
    'calculator'
  );
  const liveBookmarkFolderData = resolveTargetWidgetData<BookmarkFolderWidgetData>(
    screens,
    activeBookmarkFolderModal,
    'bookmarks-folder'
  );

  const calendarGenie = getGenieWindowProps('calendar');
  const clockGenie = getGenieWindowProps('clock');
  const notepadGenie = getGenieWindowProps('notepad');
  const todoGenie = getGenieWindowProps('todo');
  const weatherGenie = getGenieWindowProps('weather');
  const habitsGenie = getGenieWindowProps('habits');
  const countdownGenie = getGenieWindowProps('countdown');
  const calculatorGenie = getGenieWindowProps('calculator');
  const translateGenie = getGenieWindowProps('translate');
  const financeGenie = getGenieWindowProps('finance');
  const aiQuotaGenie = getGenieWindowProps('ai-quota');
  const mailGenie = getGenieWindowProps('mail');
  const liveMailData = resolveTargetWidgetData<MailWidgetData>(
    screens,
    activeMailWidget,
    'mail'
  );
  const settingsGenie = getGenieWindowProps('settings');
  const aiGenie = getGenieWindowProps('ai-assistant');

  useEffect(() => {
    if (calendarGenie.mounted && activeCalendarModal && !liveCalendarData) {
      closeGenieWindow('calendar');
      setActiveCalendarModal(null);
    }
    if (clockGenie.mounted && activeClockModal && !liveClockData) {
      closeGenieWindow('clock');
      setActiveClockModal(null);
    }
    if (weatherGenie.mounted && activeWeatherModal && !liveWeatherData) {
      closeGenieWindow('weather');
      setActiveWeatherModal(null);
    }
    if (todoGenie.mounted && activeTodoModal && !liveTodoData) {
      setActiveTodoModal(null);
    }
    if (notepadGenie.mounted && activeNotepadWidgetId && !liveNotepadData) {
      setActiveNotepadWidgetId(null);
    }
    if (countdownGenie.mounted && activeCountdownModal && !liveCountdownData) {
      closeGenieWindow('countdown');
      setActiveCountdownModal(null);
    }
    if (calculatorGenie.mounted && activeCalculatorModal && !liveCalculatorData) {
      closeGenieWindow('calculator');
      setActiveCalculatorModal(null);
    }
    if (translateGenie.mounted && activeTranslateModal && !liveTranslateData) {
      closeGenieWindow('translate');
      setActiveTranslateModal(null);
    }
  }, [
    activeCalculatorModal,
    activeCalendarModal,
    activeClockModal,
    activeCountdownModal,
    activeNotepadWidgetId,
    activeTodoModal,
    activeTranslateModal,
    activeWeatherModal,
    calculatorGenie.mounted,
    calendarGenie.mounted,
    clockGenie.mounted,
    closeGenieWindow,
    countdownGenie.mounted,
    liveCalculatorData,
    liveCalendarData,
    liveClockData,
    liveCountdownData,
    liveNotepadData,
    liveTodoData,
    liveTranslateData,
    liveWeatherData,
    notepadGenie.mounted,
    todoGenie.mounted,
    translateGenie.mounted,
    weatherGenie.mounted,
  ]);
  const getWidgetDisplayLabel = useCallback(
    (target: ScreenItem): string => resolveWidgetDisplayLabel(target, t),
    [t]
  );

  const liveStackScreen = activeStackModal
    ? screens.find((sc) => sc.id === activeStackModal.screenId) ?? null
    : null;
  const liveStackItem = liveStackScreen
    ? liveStackScreen.layout.find((i) => i.id === activeStackModal!.itemId) ?? null
    : null;
  const liveStackData: WidgetStackData | null =
    liveStackItem?.data.type === 'stack' ? liveStackItem.data : null;
  const modalScreenCandidates =
    liveStackScreen && liveStackItem
      ? liveStackScreen.layout
          .filter((other) => canStackWidgets(other, liveStackItem))
          .map((other) => {
            const items: StackChildWidgetData[] =
              other.data.type === 'stack'
                ? other.data.items
                : other.data.type !== 'bookmark' && other.data.type !== 'folder'
                ? [other.data]
                : [];
            return {
              id: other.id,
              label: getWidgetDisplayLabel(other),
              isStack: other.data.type === 'stack',
              items,
            };
          })
      : [];

  const liveAppearanceItem = resolveAppearanceItem(screens, activeAppearanceModal);

  const activeContextScreen = widgetContextMenu
    ? screens.find((sc) => sc.id === widgetContextMenu.screenId) ?? null
    : null;
  const activeContextWidget = activeContextScreen
    ? activeContextScreen.layout.find((i) => i.id === widgetContextMenu!.itemId) ?? null
    : null;
  const contextStackTargets =
    activeContextScreen && activeContextWidget
      ? activeContextScreen.layout
          .filter((other) => canStackWidgets(activeContextWidget, other))
          .map((other) => ({ id: other.id, label: getWidgetDisplayLabel(other) }))
      : [];

  const activeIconContextScreen =
    iconContextMenu?.location === 'grid'
      ? screens.find((sc) => sc.id === iconContextMenu.screenId) ?? null
      : null;
  const activeIconContextDockItem =
    iconContextMenu?.location === 'dock'
      ? dock.find((d) => d.id === iconContextMenu.dockId) ?? null
      : null;
  const activeIconContextItem: ScreenItem | null =
    iconContextMenu?.location === 'dock'
      ? activeIconContextDockItem
        ? {
            id: activeIconContextDockItem.id,
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: activeIconContextDockItem.data,
          }
        : null
      : activeIconContextScreen && iconContextMenu?.location === 'grid'
      ? activeIconContextScreen.layout.find((i) => i.id === iconContextMenu.itemId) ?? null
      : null;
  const folderListScreen =
    iconContextMenu?.location === 'grid' ? activeIconContextScreen : activeScreen;
  const iconFolderTargets =
    activeIconContextItem
      ? [
          ...(folderListScreen?.layout ?? [])
            .filter(
              (other) =>
                (iconContextMenu?.location !== 'grid' || other.id !== activeIconContextItem.id) &&
                other.data.type === 'folder'
            )
            .map((other) => ({
              id: other.id,
              location: 'grid' as const,
              label:
                other.data.type === 'folder' && other.data.title.trim()
                  ? other.data.title
                  : t.folderTitle,
            })),
          ...dock
            .filter(
              (d) =>
                d.data.type === 'folder' &&
                (iconContextMenu?.location !== 'dock' || d.id !== iconContextMenu.dockId)
            )
            .map((d) => ({
              id: d.id,
              location: 'dock' as const,
              label:
                d.data.type === 'folder' && d.data.title.trim()
                  ? d.data.title
                  : t.folderTitle,
            })),
        ]
      : [];

  const openWidgetEditor = useCallback((screenId: string, item: ScreenItem) => {
    const escapedId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(item.id)
        : item.id.replace(/["\\]/g, '\\$&');
    const cardEl = document.querySelector<HTMLElement>(`[data-item-id="${escapedId}"]`);
    primeRecentOriginRect(getUnscaledElementOriginRect(cardEl));

    let targetData: WidgetData = item.data;
    let stackChildIndex: number | undefined;
    if (item.data.type === 'stack' && item.data.items.length > 0) {
      const idx = Math.max(
        0,
        Math.min(item.data.activeIndex ?? 0, item.data.items.length - 1)
      );
      targetData = item.data.items[idx];
      stackChildIndex = idx;
    }
    if (targetData.type === 'stack') {
      setActiveStackModal({ screenId, itemId: item.id });
      return;
    }

    setActiveAppearanceModal({
      screenId,
      itemId: item.id,
      ...(stackChildIndex !== undefined ? { stackChildIndex } : {}),
    });
  }, []);

  const handleOpenWidgetMenu = useCallback(
    (screenId: string, item: ScreenItem, x: number, y: number) => {
      if (useAppStore.getState().openModalCount > 0 || isDraggingRef.current) return;
      setContextMenuPos(null);
      setIconContextMenu(null);
      setWidgetContextMenu({ screenId, itemId: item.id, x, y });
    },
    []
  );

  const handleOpenIconMenu = useCallback(
    (screenId: string, item: ScreenItem, x: number, y: number) => {
      if (useAppStore.getState().openModalCount > 0 || isDraggingRef.current) return;
      setContextMenuPos(null);
      setWidgetContextMenu(null);
      setIconContextMenu({ location: 'grid', screenId, itemId: item.id, x, y });
    },
    []
  );

  const handleOpenDockIconMenu = useCallback(
    (dockId: string, x: number, y: number) => {
      if (useAppStore.getState().openModalCount > 0 || isDraggingRef.current) return;
      setContextMenuPos(null);
      setWidgetContextMenu(null);
      setIconContextMenu({ location: 'dock', dockId, x, y });
    },
    []
  );

  const handleOpenWidgetGalleryFromScreen = useCallback(() => {
    setReplaceWidgetTarget(null);
    setWidgetGalleryOpen(true);
  }, []);

  const handleDeleteScreenById = useCallback((id: string) => {
    removeScreenWithUndo(id);
  }, []);

  const handleDesktopContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[contenteditable="true"]'))
      ) {
        return;
      }

      e.preventDefault();

      if (openModalCount > 0 || activeDrag) {
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        return;
      }
      if (
        target?.closest('[data-dock-container="true"]') ||
        target?.closest('[data-ai-pet-layer="true"]')
      ) {
        setContextMenuPos(null);
        setWidgetContextMenu(null);
        setIconContextMenu(null);
        return;
      }

      setWidgetContextMenu(null);
      setIconContextMenu(null);
      setContextMenuPos({ x: e.clientX, y: e.clientY });
    },
    [openModalCount, activeDrag]
  );

  if (!hydrated) {
    return <div className="app-root relative h-screen w-screen overflow-hidden" />;
  }

  return (
    <div
      onContextMenu={handleDesktopContextMenu}
      className={`app-root ${systemDark ? 'dark' : 'light'} relative h-screen w-screen overflow-hidden`}
    >
      <BackgroundLayer />
      <ScreenSwitcher
        renameRequest={screenRenameRequest}
        searchHidden={desktopSearchOpen && openModalCount === 0}
        searchAmbientHidden={
          editMode ||
          widgetGalleryOpen ||
          (openModalCount > 0 &&
            !(
              openModalCount === 1 &&
              ((openFolderData && folderClosing) || (addModalOpen && addModalClosing))
            ))
        }
        onOpenSearch={(originRect) => {
          if (editMode || openModalCount > 0 || widgetGalleryOpen) return;
          setContextMenuPos(null);
          setWidgetContextMenu(null);
          setIconContextMenu(null);
          setDesktopSearchOrigin(originRect ?? resolveDesktopSearchTriggerRect());
          setDesktopSearchClosing(false);
          setDesktopSearchOpen(true);
        }}
      />

      {editMode && openModalCount === 0 && (
        <EditModeBar
          systemDark={systemDark}
          widgetGalleryOpen={widgetGalleryOpen}
          addWidgetLabel={t.addWidget}
          doneLabel={t.done}
          onToggleGallery={() => {
            setReplaceWidgetTarget(null);
            setWidgetGalleryOpen((prev) => !prev);
          }}
          onDone={() => {
            setWidgetGalleryOpen(false);
            setReplaceWidgetTarget(null);
            setEditMode(false);
          }}
        />
      )}

      <DndContext
        sensors={sensors}
        modifiers={DND_MODIFIERS}
        collisionDetection={dockPriorityCollision}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div
          ref={viewportRef}
          onScroll={resetViewportScroll}
          onPointerDown={handleViewportPointerDown}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerCancel}
          className={`folder-depth-layer h-full w-full overflow-hidden ${
            (openFolderData && !folderClosing) ||
            (addModalOpen && !addModalClosing) ||
            (desktopSearchOpen && !desktopSearchClosing && openModalCount === 0)
              ? 'folder-depth-active'
              : ''
          }`}
        >
          <div ref={screenTrackRef} className="flex h-full w-full will-change-transform">
            {screens.map((sc, idx) => {
              const hiddenMorphItemId = computeHiddenMorphItemId(
                sc,
                activeStackModal,
                activeSearchModal
              );

              return (
                <div
                  key={sc.id}
                  data-screen-id={sc.id}
                  data-screen-page-index={idx}
                  className="h-full w-full shrink-0"
                >
                  {viewportMode === 'mobile' ? (
                    <MobileScreenFlow
                      screen={sc}
                      hiddenItemId={hiddenMorphItemId}
                      editMode={editMode}
                      canDeleteScreen={screens.length > 1}
                      onSetEditMode={setEditMode}
                      onAddWidget={handleOpenWidgetGalleryFromScreen}
                      onDeleteScreen={handleDeleteScreenById}
                      onEditWidget={openWidgetEditor}
                      onOpenWidgetMenu={handleOpenWidgetMenu}
                      onOpenIconMenu={handleOpenIconMenu}
                      renderWidget={renderWidget}
                    />
                  ) : (
                    <ScreenGrid
                      screen={sc}
                      previewLayout={sc.id === activeScreen.id ? previewLayout : null}
                      editingItemId={
                        activeAppearanceModal?.screenId === sc.id
                          ? activeAppearanceModal.itemId
                          : null
                      }
                      mergeTargetId={sc.id === activeScreen.id ? mergeTargetId : null}
                      mergeTargetKind={sc.id === activeScreen.id ? mergeTargetKind : null}
                      hiddenItemId={hiddenMorphItemId}
                      editMode={editMode}
                      canDeleteScreen={screens.length > 1}
                      onSetEditMode={setEditMode}
                      onAddWidget={handleOpenWidgetGalleryFromScreen}
                      onDeleteScreen={handleDeleteScreenById}
                      onEditWidget={openWidgetEditor}
                      onResizeItem={resizeScreenItem}
                      onOpenWidgetMenu={handleOpenWidgetMenu}
                      onOpenIconMenu={handleOpenIconMenu}
                      renderWidget={renderWidget}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <Dock
          editMode={editMode}
          forceHidden={widgetGalleryOpen}
          insertIndex={dockInsertIndex}
          hiddenFolderId={openFolderState?.location === 'dock' ? openFolderState.id : null}
          folderClosing={folderClosing}
          hiddenAppLibraryIcon={addModalOpen && addModalHideDockIcon}
          minimizedWindows={minimizedDockWindows}
          onRestoreMinimizedWindow={handleRestoreMinimizedById}
          minimizedSlotRefs={minimizedSlotRefs}
          minimizedSlotFinalRectMeasurerRef={minimizedSlotFinalRectMeasurerRef}
          onSetEditMode={setEditMode}
          onOpenFolder={(id, originRect) => {
            setFolderClosing(false);
            setOpenFolderState({
              location: 'dock',
              id,
              originKey: `dock:${id}`,
              originRect: originRect ?? null,
            });
          }}
          onEditBookmark={(dockId) => {
            const found = dock.find((d) => d.id === dockId);
            if (found?.data.type === 'bookmark') {
              setEditingBookmark({ location: 'dock', dockId, data: found.data });
            }
          }}
          onOpenItemMenu={handleOpenDockIconMenu}
          onOpenAddModal={openAddLibraryModal}
          onOpenSettings={() => openSettings()}
        />

        <DragOverlay zIndex={50} dropAnimation={dropAnimation}>
          {activeDrag?.kind === 'grid-item' ? (() => {
            const isSmallIcon =
              activeDrag.item.data.type === 'bookmark' ||
              activeDrag.item.data.type === 'folder';
            const isStackPreview = Boolean(mergeTargetId && mergeTargetKind === 'stack');
            const liftedScale = isStackPreview ? 0.92 : isSmallIcon ? 1.06 : 1.035;
            return (
              <div
                data-drag-overlay-card="true"
                className={`relative pointer-events-none ${MAC_WIDGET_RADIUS_CLASS} ${
                  activeDrag.item.data.type === 'folder'
                    ? ''
                    : isSmallIcon
                    ? 'drop-shadow-[0_14px_24px_rgba(0,0,0,0.24)]'
                    : isStackPreview
                    ? 'shadow-[0_16px_32px_rgba(0,122,255,0.28)]'
                    : 'shadow-[0_22px_40px_rgba(0,0,0,0.28)]'
                }`}
                style={{
                  width: `${
                    activeDrag.item.position.w * cellSize +
                    (activeDrag.item.position.w - 1) * gap
                  }px`,
                  height: `${
                    activeDrag.item.position.h * cellSize +
                    (activeDrag.item.position.h - 1) * gap
                  }px`,
                  transform: `scale(${liftedScale})`,
                  transition: 'box-shadow 150ms ease-out',
                }}
              >
                <SquircleClipBox
                  enabled={!isSmallIcon && activeDrag.item.data.type !== 'stack'}
                >
                  {renderOverlayWidget(activeDrag.item, activeScreen.id)}
                </SquircleClipBox>
                {!isSmallIcon && <SquircleBorderOverlay />}
                {dragHint && (
                  <div className="pointer-events-none absolute inset-x-0 -bottom-6 flex justify-center">
                    <span className="rounded-full bg-[#ff3b30]/92 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-md backdrop-blur-md whitespace-nowrap">
                      {dragHint}
                    </span>
                  </div>
                )}
              </div>
            );
          })() : activeDrag?.kind === 'dock-item' ? (
            <div
              className={`pointer-events-none ${
                activeDrag.item.data.type === 'folder' ? '' : 'opacity-90'
              }`}
              style={{
                width: `${dockItemSize}px`,
                height: `${dockItemSize}px`,
              }}
            >
              {activeDrag.item.data.type === 'folder' ? (
                <FolderWidget data={activeDrag.item.data} compact onOpen={() => {}} />
              ) : (
                <BookmarkWidget data={activeDrag.item.data} compact />
              )}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {addModalOpen && (
        <AddWidgetModal
          open={addModalOpen}
          originRect={addModalOrigin.rect}
          originSource={addModalOrigin.source}
          replaceBookmarkTarget={replaceBookmarkTarget}
          onSelectReplaceBookmark={(nextBookmarkData) => {
            if (!replaceBookmarkTarget) return;
            if (replaceBookmarkTarget.dockId) {
              updateDockBookmark(replaceBookmarkTarget.dockId, nextBookmarkData);
              useToastStore.getState().showToast({
                message: t.toastReplacedItem
                  .replace('{from}', replaceBookmarkTarget.label)
                  .replace('{to}', nextBookmarkData.title),
                variant: 'success',
              });
              setReplaceBookmarkTarget(null);
              return;
            }
            if (
              replaceBookmarkTarget.folderLocation &&
              replaceBookmarkTarget.folderId &&
              replaceBookmarkTarget.childId
            ) {
              updateBookmarkInFolder(
                replaceBookmarkTarget.folderLocation,
                replaceBookmarkTarget.folderId,
                replaceBookmarkTarget.childId,
                nextBookmarkData
              );
              useToastStore.getState().showToast({
                message: t.toastReplacedItem
                  .replace('{from}', replaceBookmarkTarget.label)
                  .replace('{to}', nextBookmarkData.title),
                variant: 'success',
              });
              setReplaceBookmarkTarget(null);
              return;
            }
            const targetScreen = screens.find((sc) => sc.id === replaceBookmarkTarget.screenId);
            if (targetScreen) {
              commitGridLayout(
                replaceBookmarkTarget.screenId,
                targetScreen.layout.map((it) =>
                  it.id === replaceBookmarkTarget.itemId
                    ? { ...it, data: nextBookmarkData }
                    : it
                )
              );
              useToastStore.getState().showToast({
                message: t.toastReplacedItem
                  .replace('{from}', replaceBookmarkTarget.label)
                  .replace('{to}', nextBookmarkData.title),
                variant: 'success',
              });
            }
            setReplaceBookmarkTarget(null);
          }}
          onCoverDockOrigin={() => setAddModalHideDockIcon(true)}
          onExitStart={() => setAddModalClosing(true)}
          onClose={() => {
            setAddModalClosing(false);
            setAddModalHideDockIcon(false);
            setAddModalOpen(false);
            setReplaceBookmarkTarget(null);
          }}
        />
      )}
      <WidgetGalleryPanel
        open={widgetGalleryOpen && openModalCount === 0}
        replaceTarget={replaceWidgetTarget}
        onClose={() => {
          setWidgetGalleryOpen(false);
          setReplaceWidgetTarget(null);
        }}
        onOpenBookmarksModal={() => openAddLibraryModal()}
        onPreviewDropLayout={setPreviewLayout}
      />
      <Suspense fallback={null}>
      {settingsGenie.mounted && (
        <SettingsModal
          open={settingsGenie.open}
          minimized={settingsGenie.minimized}
          onMinimizeWindow={settingsGenie.onMinimizeWindow}
          dialogElementRef={settingsGenie.dialogElementRef}
          backdropElementRef={settingsGenie.backdropElementRef}
          hiddenForGenie={settingsGenie.hiddenForGenie}
          skipEnterAnimation={settingsGenie.skipEnterAnimation}
          initialTab={settingsInitialTab}
          pendingTab={settingsPendingTab}
          onConsumePendingTab={consumeSettingsPendingTab}
          onReplayOnboarding={() => {
            setSettingsPendingTab(null);
            closeGenieWindow('settings');
            setOnboardingReplayOpen(true);
          }}
          onClose={() => {
            setSettingsPendingTab(null);
            settingsGenie.onClose();
          }}
        />
      )}
      </Suspense>
      {openFolderData && (
        <FolderModal
          open
          location={openFolderState?.location ?? 'grid'}
          folderId={openFolderState?.id ?? null}
          folder={openFolderData}
          originKey={openFolderState?.originKey ?? null}
          originRect={openFolderState?.originRect ?? null}
          onReplaceChild={(childId, data) => {
            if (!openFolderState) return;
            setReplaceBookmarkTarget({
              screenId: activeScreenId,
              itemId: childId,
              label: data.title || data.url,
              folderLocation: openFolderState.location,
              folderId: openFolderState.id,
              childId,
            });
            openAddLibraryModal(null, 'external');
          }}
          onExitStart={() => setFolderClosing(true)}
          onClose={() => {
            setFolderClosing(false);
            setOpenFolderState(null);
          }}
        />
      )}
      {editingBookmark && (
        <BookmarkEditModal
          open
          initial={editingBookmark.data}
          onClose={() => setEditingBookmark(null)}
          onSave={(updated) => {
            if (editingBookmark.location === 'dock') {
              updateDockBookmark(editingBookmark.dockId, updated);
            } else {
              updateScreenItem(editingBookmark.screenId, editingBookmark.itemId, updated);
            }
          }}
        />
      )}
      <Suspense fallback={null}>
      {todoGenie.mounted && (
        <TodoModal
          open={todoGenie.open}
          minimized={todoGenie.minimized}
          onMinimizeWindow={todoGenie.onMinimizeWindow}
          dialogElementRef={todoGenie.dialogElementRef}
          backdropElementRef={todoGenie.backdropElementRef}
          hiddenForGenie={todoGenie.hiddenForGenie}
          skipEnterAnimation={todoGenie.skipEnterAnimation}
          pendingTargetNonce={todoPendingTargetNonce}
          onConsumePendingTarget={consumeTodoPendingTarget}
          widgetData={activeTodoModal ? liveTodoData : null}
          onUpdateWidget={
            activeTodoModal
              ? (patch) => updateWidgetTarget(activeTodoModal, patch)
              : undefined
          }
          onClose={() => {
            setActiveTodoModal(null);
            setTodoPendingTargetNonce(0);
            todoGenie.onClose();
          }}
        />
      )}
      {notepadGenie.mounted && (
        <NotepadModal
          open={notepadGenie.open}
          minimized={notepadGenie.minimized}
          onMinimizeWindow={notepadGenie.onMinimizeWindow}
          dialogElementRef={notepadGenie.dialogElementRef}
          backdropElementRef={notepadGenie.backdropElementRef}
          hiddenForGenie={notepadGenie.hiddenForGenie}
          skipEnterAnimation={notepadGenie.skipEnterAnimation}
          pendingNoteId={notepadPendingNoteId}
          onConsumePendingNoteId={consumeNotepadPendingNoteId}
          widgetData={liveNotepadData}
          onUpdateWidget={
            liveNotepadData && activeNotepadWidgetId
              ? (patch) => updateWidgetTarget(activeNotepadWidgetId, patch)
              : undefined
          }
          onOpenAiSettings={() => openSettings('ai')}
          onSendToAiAssistant={(prompt) => {
            setAiInitialDraftOnly(false);
            setAiInitialPrompt(prompt);
            if (getGeniePhase('ai-assistant') === 'minimized') {
              restoreGenieWindow('ai-assistant', null, { forceRecapture: true });
            } else {
              openGenieWindow('ai-assistant');
            }
          }}
          onClose={() => {
            setActiveNotepadWidgetId(null);
            setNotepadPendingNoteId(null);
            notepadGenie.onClose();
          }}
        />
      )}
      {habitsGenie.mounted && (
        <HabitsModal
          open={habitsGenie.open}
          minimized={habitsGenie.minimized}
          onMinimizeWindow={habitsGenie.onMinimizeWindow}
          dialogElementRef={habitsGenie.dialogElementRef}
          backdropElementRef={habitsGenie.backdropElementRef}
          hiddenForGenie={habitsGenie.hiddenForGenie}
          skipEnterAnimation={habitsGenie.skipEnterAnimation}
          onClose={habitsGenie.onClose}
        />
      )}
      {financeGenie.mounted && (
        <FinanceModal
          open={financeGenie.open}
          minimized={financeGenie.minimized}
          onMinimizeWindow={financeGenie.onMinimizeWindow}
          dialogElementRef={financeGenie.dialogElementRef}
          backdropElementRef={financeGenie.backdropElementRef}
          hiddenForGenie={financeGenie.hiddenForGenie}
          skipEnterAnimation={financeGenie.skipEnterAnimation}
          onClose={financeGenie.onClose}
        />
      )}
      {mailGenie.mounted && (
        <MailModal
          open={mailGenie.open}
          minimized={mailGenie.minimized}
          onMinimizeWindow={mailGenie.onMinimizeWindow}
          dialogElementRef={mailGenie.dialogElementRef}
          backdropElementRef={mailGenie.backdropElementRef}
          hiddenForGenie={mailGenie.hiddenForGenie}
          skipEnterAnimation={mailGenie.skipEnterAnimation}
          focusRequest={mailFocusRequest}
          onConsumeFocusRequest={consumeMailFocusRequest}
          widgetData={liveMailData}
          onOpenMailSettings={() => openSettings('mail')}
          onClose={() => {
            setActiveMailWidget(null);
            setMailFocusRequest(null);
            mailGenie.onClose();
          }}
        />
      )}
      {aiQuotaGenie.mounted && (
        <AiQuotaModal
          open={aiQuotaGenie.open}
          minimized={aiQuotaGenie.minimized}
          onMinimizeWindow={aiQuotaGenie.onMinimizeWindow}
          dialogElementRef={aiQuotaGenie.dialogElementRef}
          backdropElementRef={aiQuotaGenie.backdropElementRef}
          hiddenForGenie={aiQuotaGenie.hiddenForGenie}
          skipEnterAnimation={aiQuotaGenie.skipEnterAnimation}
          onClose={aiQuotaGenie.onClose}
        />
      )}
      {countdownGenie.mounted && (
        <CountdownModal
          open={countdownGenie.open}
          minimized={countdownGenie.minimized}
          onMinimizeWindow={countdownGenie.onMinimizeWindow}
          dialogElementRef={countdownGenie.dialogElementRef}
          backdropElementRef={countdownGenie.backdropElementRef}
          hiddenForGenie={countdownGenie.hiddenForGenie}
          skipEnterAnimation={countdownGenie.skipEnterAnimation}
          data={liveCountdownData}
          onUpdate={
            activeCountdownModal && liveCountdownData
              ? (patch) => {
                  updateWidgetTarget(activeCountdownModal, patch);
                }
              : undefined
          }
          onClose={() => {
            setActiveCountdownModal(null);
            countdownGenie.onClose();
          }}
        />
      )}
      {weatherGenie.mounted && (
        <WeatherModal
          open={weatherGenie.open}
          minimized={weatherGenie.minimized}
          onMinimizeWindow={weatherGenie.onMinimizeWindow}
          dialogElementRef={weatherGenie.dialogElementRef}
          backdropElementRef={weatherGenie.backdropElementRef}
          hiddenForGenie={weatherGenie.hiddenForGenie}
          skipEnterAnimation={weatherGenie.skipEnterAnimation}
          pendingTargetNonce={weatherPendingTargetNonce}
          onConsumePendingTarget={consumeWeatherPendingTarget}
          data={liveWeatherData ?? STANDALONE_WEATHER_DATA}
          onUpdate={(patch) => {
            if (activeWeatherModal) {
              updateWidgetTarget(activeWeatherModal, patch);
            }
          }}
          onClose={() => {
            setActiveWeatherModal(null);
            setWeatherPendingTargetNonce(0);
            weatherGenie.onClose();
          }}
        />
      )}
      {calendarGenie.mounted && (
        <CalendarModal
          open={calendarGenie.open}
          minimized={calendarGenie.minimized}
          onMinimizeWindow={calendarGenie.onMinimizeWindow}
          dialogElementRef={calendarGenie.dialogElementRef}
          backdropElementRef={calendarGenie.backdropElementRef}
          hiddenForGenie={calendarGenie.hiddenForGenie}
          skipEnterAnimation={calendarGenie.skipEnterAnimation}
          data={liveCalendarData}
          onUpdate={(patch) => {
            if (activeCalendarModal) {
              updateWidgetTarget(activeCalendarModal, patch);
              if (patch.weekStartsOn !== undefined) {
                syncWidgetsByType('calendar', { weekStartsOn: patch.weekStartsOn });
              }
            }
          }}
          onClose={() => {
            setActiveCalendarModal(null);
            calendarGenie.onClose();
          }}
        />
      )}
      {clockGenie.mounted && (
        <ClockWidgetModal
          open={clockGenie.open}
          minimized={clockGenie.minimized}
          onMinimizeWindow={clockGenie.onMinimizeWindow}
          dialogElementRef={clockGenie.dialogElementRef}
          backdropElementRef={clockGenie.backdropElementRef}
          hiddenForGenie={clockGenie.hiddenForGenie}
          skipEnterAnimation={clockGenie.skipEnterAnimation}
          data={liveClockData ?? STANDALONE_CLOCK_DATA}
          onUpdate={(patch) => {
            if (activeClockModal) {
              updateWidgetTarget(activeClockModal, patch);
            }
          }}
          onClose={() => {
            setActiveClockModal(null);
            clockGenie.onClose();
          }}
        />
      )}
      </Suspense>
      {liveRssData && activeRssModal && (
        <RssModal
          open
          data={liveRssData}
          onUpdate={(patch) => updateWidgetTarget(activeRssModal, patch)}
          onClose={() => setActiveRssModal(null)}
        />
      )}
      <Suspense fallback={null}>
      {translateGenie.mounted &&
        ((liveTranslateData && activeTranslateModal) || translateAppOpen) && (
          <TranslateModal
            open={translateGenie.open}
            minimized={translateGenie.minimized}
            onMinimizeWindow={translateGenie.onMinimizeWindow}
            dialogElementRef={translateGenie.dialogElementRef}
            backdropElementRef={translateGenie.backdropElementRef}
            hiddenForGenie={translateGenie.hiddenForGenie}
            skipEnterAnimation={translateGenie.skipEnterAnimation}
            data={activeTranslateModal ? liveTranslateData : standaloneTranslateData}
            onUpdate={(patch) => {
              if (activeTranslateModal) {
                updateWidgetTarget(activeTranslateModal, patch);
              } else {
                setStandaloneTranslateData((prev) => ({ ...prev, ...patch }));
              }
            }}
            onOpenAiSettings={() => openSettings('ai')}
            onClose={() => {
              translateGenie.onClose();
              setActiveTranslateModal(null);
              setTranslateAppOpen(false);
            }}
          />
        )}
      {aiGenie.mounted && (
        <AiAssistantModal
          open={aiGenie.open}
          minimized={aiGenie.minimized}
          initialPrompt={aiInitialPrompt}
          initialDraftOnly={aiInitialDraftOnly}
          onConsumeInitialPrompt={() => {
            setAiInitialPrompt('');
            setAiInitialDraftOnly(false);
          }}
          initialSessionId={aiInitialSessionId}
          onConsumeInitialSessionId={() => setAiInitialSessionId('')}
          onOpenAiSettings={() => {
            closeGenieWindow('ai-assistant');
            openSettings('ai');
          }}
          onOpenNote={(noteId) => {
            setActiveNotepadWidgetId(null);
            setNotepadPendingNoteId(noteId);
            if (getGeniePhase('notepad') === 'minimized') {
              restoreGenieWindow('notepad', null, { forceRecapture: true });
            } else {
              openGenieWindow('notepad');
            }
          }}
          onMinimizeWindow={aiGenie.onMinimizeWindow}
          dialogElementRef={aiGenie.dialogElementRef}
          backdropElementRef={aiGenie.backdropElementRef}
          hiddenForGenie={aiGenie.hiddenForGenie}
          skipEnterAnimation={aiGenie.skipEnterAnimation}
          onClose={aiGenie.onClose}
        />
      )}
      {calculatorGenie.mounted &&
        ((liveCalculatorData && activeCalculatorModal) || calculatorAppOpen) && (
          <CalculatorModal
            open={calculatorGenie.open}
            minimized={calculatorGenie.minimized}
            onMinimizeWindow={calculatorGenie.onMinimizeWindow}
            dialogElementRef={calculatorGenie.dialogElementRef}
            backdropElementRef={calculatorGenie.backdropElementRef}
            hiddenForGenie={calculatorGenie.hiddenForGenie}
            skipEnterAnimation={calculatorGenie.skipEnterAnimation}
            data={activeCalculatorModal ? liveCalculatorData : standaloneCalculatorData}
            focusRequest={calculatorFocusRequest}
            onFocusRequestHandled={() => setCalculatorFocusRequest(null)}
            onUpdate={(patch) => {
              if (activeCalculatorModal) {
                updateWidgetTarget(activeCalculatorModal, patch);
              } else {
                updateStandaloneCalculatorData(patch);
              }
            }}
            onClose={() => {
              calculatorGenie.onClose();
              setActiveCalculatorModal(null);
              setCalculatorAppOpen(false);
            }}
          />
        )}
      </Suspense>
      {liveBookmarkFolderData && activeBookmarkFolderModal && (
        <BookmarkFolderModal
          open
          data={liveBookmarkFolderData}
          onUpdate={(patch) => updateWidgetTarget(activeBookmarkFolderModal, patch)}
          onClose={() => setActiveBookmarkFolderModal(null)}
        />
      )}
      {liveStackData && liveStackItem && activeStackModal && (
        <WidgetStackModal
          open
          stackId={activeStackModal.itemId}
          data={liveStackData}
          widthCells={liveStackItem.position.w}
          heightCells={liveStackItem.position.h}
          originItemId={activeStackModal.itemId}
          screenCandidates={modalScreenCandidates}
          renderCard={(childData, childIdx) =>
            renderWidgetDataNode(
              activeStackModal.screenId,
              childData,
              liveStackItem.id,
              liveStackItem.position.w,
              liveStackItem.position.h,
              childIdx,
              true
            )
          }
          onUpdate={(patch) =>
            updateScreenItem(activeStackModal.screenId, activeStackModal.itemId, patch)
          }
          onMergeFromScreen={(sourceId) =>
            mergeWidgetsIntoStack(activeStackModal.screenId, sourceId, activeStackModal.itemId)
          }
          onReleaseChild={(childIdx) =>
            releaseStackChildToScreen(
              activeStackModal.screenId,
              activeStackModal.itemId,
              childIdx
            )
          }
          onUnstack={() =>
            unstackWidgetWithUndo(activeStackModal.screenId, activeStackModal.itemId)
          }
          onClose={() => setActiveStackModal(null)}
        />
      )}
      {liveAppearanceItem && activeAppearanceModal && (
        <WidgetAppearanceModal
          open
          item={liveAppearanceItem}
          anchorItemId={activeAppearanceModal.itemId}
          title={getWidgetDisplayLabel(liveAppearanceItem)}
          onUpdateData={(patch) =>
            updateWidgetTarget(
              {
                screenId: activeAppearanceModal.screenId,
                itemId: activeAppearanceModal.itemId,
                ...(activeAppearanceModal.stackChildIndex !== undefined
                  ? { stackChildIndex: activeAppearanceModal.stackChildIndex }
                  : {}),
              },
              patch
            )
          }
          onResize={(w, h) =>
            resizeScreenItem(activeAppearanceModal.screenId, activeAppearanceModal.itemId, w, h)
          }
          onClose={() => setActiveAppearanceModal(null)}
        />
      )}
      {liveSearchData && (
        <SearchWidgetModal
          open
          data={liveSearchData}
          originKey={activeSearchModal?.originKey ?? null}
          originRect={activeSearchModal?.originRect ?? null}
          onUpdate={(patch) => {
            if (activeSearchModal) {
              updateWidgetTarget(activeSearchModal, patch);
            }
          }}
          onClose={() => setActiveSearchModal(null)}
        />
      )}

      <WidgetContextMenu
        open={
          !!widgetContextMenu &&
          !!activeContextWidget &&
          openModalCount === 0
        }
        position={
          widgetContextMenu ? { x: widgetContextMenu.x, y: widgetContextMenu.y } : null
        }
        item={activeContextWidget}
        editMode={editMode}
        stackTargets={contextStackTargets}
        onClose={() => setWidgetContextMenu(null)}
        onEditWidget={(targetItem) => {
          if (widgetContextMenu) {
            const targetScreenId = widgetContextMenu.screenId;
            setWidgetContextMenu(null);
            openWidgetEditor(targetScreenId, targetItem);
          }
        }}
        onReplaceWidget={(targetItem) => {
          if (widgetContextMenu) {
            const targetScreenId = widgetContextMenu.screenId;
            setWidgetContextMenu(null);
            setReplaceWidgetTarget({
              screenId: targetScreenId,
              itemId: targetItem.id,
              w: targetItem.position.w,
              h: targetItem.position.h,
              label: getScreenItemLabel(targetItem) ?? t.widgetEditConfig,
            });
            setWidgetGalleryOpen(true);
          }
        }}
        onEditStack={(targetItem) => {
          if (widgetContextMenu) {
            const targetScreenId = widgetContextMenu.screenId;
            setWidgetContextMenu(null);
            setActiveStackModal({ screenId: targetScreenId, itemId: targetItem.id });
          }
        }}
        onResizeWidget={(targetItem, w, h) => {
          if (widgetContextMenu) {
            return resizeScreenItem(widgetContextMenu.screenId, targetItem.id, w, h);
          }
          return false;
        }}
        onMergeIntoStack={(sourceItem, targetId) => {
          if (widgetContextMenu) {
            mergeWidgetsIntoStack(widgetContextMenu.screenId, sourceItem.id, targetId);
          }
        }}
        onUnstackWidget={(targetItem) => {
          if (widgetContextMenu) {
            unstackWidgetWithUndo(widgetContextMenu.screenId, targetItem.id);
          }
        }}
        onToggleEditMode={() => {
          if (editMode) {
            setWidgetGalleryOpen(false);
          }
          setEditMode(!editMode);
        }}
        onRemoveWidget={(targetItem) => {
          if (widgetContextMenu) {
            removeScreenItemWithUndo(widgetContextMenu.screenId, targetItem.id);
          }
        }}
      />

      <IconContextMenu
        open={!!iconContextMenu && !!activeIconContextItem && openModalCount === 0}
        position={iconContextMenu ? { x: iconContextMenu.x, y: iconContextMenu.y } : null}
        item={activeIconContextItem}
        editMode={editMode}
        folderTargets={iconFolderTargets}
        onClose={() => setIconContextMenu(null)}
        onEditBookmark={(targetItem) => {
          if (iconContextMenu && targetItem.data.type === 'bookmark') {
            if (iconContextMenu.location === 'dock') {
              const targetDockId = iconContextMenu.dockId;
              setIconContextMenu(null);
              setEditingBookmark({
                location: 'dock',
                dockId: targetDockId,
                data: targetItem.data,
              });
              return;
            }
            const targetScreenId = iconContextMenu.screenId;
            setIconContextMenu(null);
            setEditingBookmark({
              location: 'grid',
              screenId: targetScreenId,
              itemId: targetItem.id,
              data: targetItem.data,
            });
          }
        }}
        onReplaceBookmark={(targetItem) => {
          if (iconContextMenu && targetItem.data.type === 'bookmark') {
            if (iconContextMenu.location === 'dock') {
              const targetDockId = iconContextMenu.dockId;
              const escapedId =
                typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                  ? CSS.escape(targetDockId)
                  : targetDockId.replace(/["\\]/g, '\\$&');
              const cardEl = document.querySelector<HTMLElement>(
                `[data-dock-item-id="${escapedId}"]`
              );
              const originRect = getUnscaledElementOriginRect(cardEl);
              setIconContextMenu(null);
              setReplaceBookmarkTarget({
                screenId: activeScreenId,
                itemId: targetDockId,
                dockId: targetDockId,
                label: targetItem.data.title || targetItem.data.url,
              });
              openAddLibraryModal(originRect, 'external');
              return;
            }
            const targetScreenId = iconContextMenu.screenId;
            const escapedId =
              typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                ? CSS.escape(targetItem.id)
                : targetItem.id.replace(/["\\]/g, '\\$&');
            const cardEl = document.querySelector<HTMLElement>(`[data-item-id="${escapedId}"]`);
            const originRect = getUnscaledElementOriginRect(cardEl);
            setIconContextMenu(null);
            setReplaceBookmarkTarget({
              screenId: targetScreenId,
              itemId: targetItem.id,
              label: targetItem.data.title || targetItem.data.url,
            });
            openAddLibraryModal(originRect, 'external');
          }
        }}
        onMoveToFolder={(targetItem, folderId, location) => {
          if (iconContextMenu && targetItem.data.type === 'bookmark') {
            if (iconContextMenu.location === 'dock') {
              const targetDockId = iconContextMenu.dockId;
              setIconContextMenu(null);
              moveDockBookmarkToFolder(
                targetDockId,
                folderId,
                location === 'dock' ? 'dock' : 'grid'
              );
              return;
            }
            const targetScreenId = iconContextMenu.screenId;
            setIconContextMenu(null);
            if (location === 'dock') {
              moveScreenBookmarkToDockFolder(targetScreenId, targetItem.id, folderId);
            } else {
              mergeBookmarkIntoTarget(targetScreenId, targetItem.id, folderId);
            }
          }
        }}
        onCreateFolderWithBookmark={(targetItem) => {
          if (iconContextMenu && targetItem.data.type === 'bookmark') {
            if (iconContextMenu.location === 'dock') {
              const targetDockId = iconContextMenu.dockId;
              setIconContextMenu(null);
              createFolderWithDockBookmark(targetDockId, t.defaultSelectedFolderTitle);
              return;
            }
            const targetScreenId = iconContextMenu.screenId;
            const targetScreen = screens.find((sc) => sc.id === targetScreenId);
            setIconContextMenu(null);
            if (!targetScreen) return;
            const folderData: FolderData = {
              type: 'folder',
              title: t.defaultSelectedFolderTitle,
              items: [
                {
                  id: `fbm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                  data: targetItem.data,
                },
              ],
            };
            commitGridLayout(
              targetScreenId,
              targetScreen.layout.map((it) =>
                it.id === targetItem.id ? { ...it, data: folderData } : it
              )
            );
          }
        }}
        onToggleEditMode={() => {
          if (editMode) {
            setWidgetGalleryOpen(false);
          }
          setEditMode(!editMode);
        }}
        onRemoveItem={(targetItem) => {
          if (!iconContextMenu) return;
          if (iconContextMenu.location === 'dock') {
            removeDockItemWithUndo(iconContextMenu.dockId);
            return;
          }
          removeScreenItemWithUndo(iconContextMenu.screenId, targetItem.id);
        }}
      />

      <DesktopContextMenu
        open={!!contextMenuPos && openModalCount === 0}
        position={contextMenuPos}
        editMode={editMode}
        canDeleteScreen={screens.length > 1}
        onClose={() => setContextMenuPos(null)}
        onAddWidget={() => {
          setContextMenuPos(null);
          setReplaceWidgetTarget(null);
          setWidgetGalleryOpen(true);
        }}
        onOpenBookmarks={() => {
          setContextMenuPos(null);
          openAddLibraryModal();
        }}
        onNextWallpaper={() => {
          setContextMenuPos(null);
          void handleNextWallpaper();
        }}
        onOpenWallpaper={() => {
          setContextMenuPos(null);
          openSettings('background');
        }}
        onToggleEditMode={() => {
          setContextMenuPos(null);
          if (editMode) {
            setWidgetGalleryOpen(false);
          }
          setEditMode(!editMode);
        }}
        onAddScreen={() => {
          setContextMenuPos(null);
          addScreen();
        }}
        onRenameScreen={() => {
          setContextMenuPos(null);
          setScreenRenameRequest({ screenId: activeScreen.id, nonce: Date.now() });
        }}
        onDeleteScreen={() => {
          setContextMenuPos(null);
          removeScreenWithUndo(activeScreen.id);
        }}
        onOpenSettings={() => {
          setContextMenuPos(null);
          openSettings();
        }}
      />

      <HolidayEasterEggLayer
        enabled={hydrated && settings.holidayEffectsEnabled !== false}
        suppressed={Boolean(editMode || desktopSearchOpen)}
      />

      {settings.aiPetEnabled !== false && (
        <AiPetCompanion
          visible={!editMode && openModalCount === 0 && !widgetGalleryOpen && !desktopSearchOpen}
          isDark={systemDark}
          interactionSuppressed={Boolean(activeDrag || contextMenuPos || widgetContextMenu || iconContextMenu)}
          onOpenAssistant={openAiAssistant}
          onNextWallpaper={() => {
            void handleNextWallpaper();
          }}
        />
      )}

      <DesktopSearchOverlay
        open={desktopSearchOpen && openModalCount === 0}
        originRect={desktopSearchOrigin}
        resolveOriginRect={resolveDesktopSearchTriggerRect}
        onExitStart={() => setDesktopSearchClosing(true)}
        onOpenFolder={(location, folderId, screenId) => {
          if (location === 'grid' && screenId) {
            setActiveScreen(screenId);
          }
          setFolderClosing(false);
          setOpenFolderState({
            location,
            id: folderId,
            originKey: `${location}:${folderId}`,
            originRect: null,
          });
        }}
        onOpenNote={() => openNotepad(null)}
        onOpenTodo={() => openTodo(null)}
        onOpenCalendar={() => openCalendar(null)}
        onOpenHabits={() => openHabits()}
        onOpenAiChat={(sessionId) => openAiAssistant(undefined, { sessionId })}
        onOpenWeather={() => openWeather(null)}
        onOpenMail={(target) =>
          openMail(null, { provider: 'all', focusMessage: target })
        }
        onClose={() => {
          setDesktopSearchClosing(false);
          setDesktopSearchOpen(false);
        }}
      />

      <Suspense fallback={null}>
      <OnboardingFlow
        open={hydrated && (settings.onboardingCompleted === false || onboardingReplayOpen)}
        onFinish={(action: OnboardingFinishAction) => {
          setOnboardingReplayOpen(false);
          if (settings.onboardingCompleted !== true) {
            updateSettings({ onboardingCompleted: true });
          }
          if (action === 'settings-account') {
            openSettings('account');
          } else if (action === 'settings-ai') {
            openSettings('ai');
          } else if (action === 'bookmarks') {
            openAddLibraryModal();
          }
        }}
      />
      </Suspense>

      <MacGenieEffect
        payload={geniePayload}
        onFirstFrame={handleGenieFirstFrame}
        onComplete={handleGenieComplete}
      />
      <UpdateNoticeModal
        open={updateNoticeOpen}
        onClose={closeUpdateNotice}
        onOpenSettings={() => openSettings('general')}
      />
      <ToastContainer />
      <GlobalTooltipHost />
    </div>
  );
};

export default App;
