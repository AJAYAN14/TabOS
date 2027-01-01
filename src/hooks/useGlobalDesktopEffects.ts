import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useToastStore } from '../store/useToastStore';
import { isExtensionEnv, notifyWeb } from '../platform/browser';
import { LEGACY_STORAGE_KEY, STORAGE_KEY } from '../platform/storage';
import { isHabitScheduledToday } from '../engine/habits';
import { matchesShortcut, resolveShortcutMap } from '../utils/shortcuts';

export interface GlobalDesktopEffectsOptions {
  onEdgeBounce?: (dir: 'prev' | 'next') => void;
  isDragging?: boolean;
  isContextMenuOpen?: boolean;
}

const WHEEL_THRESHOLD_PX = 24;
const WHEEL_GESTURE_GAP_MS = 120;
const WHEEL_SWITCH_COOLDOWN_MS = 260;

export function useGlobalDesktopEffects(options: GlobalDesktopEffectsOptions = {}): void {
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const addScreen = useAppStore((s) => s.addScreen);
  const habits = useAppStore((s) => s.habits);
  const settings = useAppStore((s) => s.settings);
  const editMode = useAppStore((s) => s.editMode);
  const setEditMode = useAppStore((s) => s.setEditMode);
  const openModalCount = useAppStore((s) => s.openModalCount);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const firedRemindersRef = useRef(new Set<string>());
  const wheelStateRef = useRef({
    lastEventTime: 0,
    lastSwitchTime: 0,
    lastAbs: 0,
    gestureArmed: true,
    peakAbsSinceSwitch: 0,
    lastDir: 0 as -1 | 0 | 1,
  });

  useEffect(() => {
    if (!isExtensionEnv() || !chrome.storage?.onChanged) return;
    const onStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local') return;
      const incoming = (changes[STORAGE_KEY]?.newValue ?? changes[LEGACY_STORAGE_KEY]?.newValue) as
        | { habits?: typeof habits }
        | undefined;
      if (!incoming) return;
      if (!Array.isArray(incoming.habits)) return;
      const currentHabits = useAppStore.getState().habits;
      const lastShowMap = new Map<string, number>();
      for (const h of incoming.habits) {
        for (const r of h.reminders || []) {
          if (r.lastShow !== undefined) {
            lastShowMap.set(`${h.id}:${r.id}`, r.lastShow);
          }
        }
      }
      if (lastShowMap.size === 0) return;
      let changed = false;
      const merged = currentHabits.map((h) => ({
        ...h,
        reminders: (h.reminders || []).map((r) => {
          const remoteTs = lastShowMap.get(`${h.id}:${r.id}`);
          if (remoteTs !== undefined && (r.lastShow === undefined || remoteTs > r.lastShow)) {
            changed = true;
            return { ...r, lastShow: remoteTs };
          }
          return r;
        }),
      }));
      if (changed) {
        useAppStore.setState({ habits: merged });
      }
    };
    chrome.storage.onChanged.addListener(onStorageChange);
    return () => chrome.storage.onChanged.removeListener(onStorageChange);
  }, []);

  useEffect(() => {
    const bodyStyle = document.body.style;
    bodyStyle.setProperty('--font-color', settings.fontColor || '#FFFFFF');
    bodyStyle.setProperty('--background-blur', `${settings.backgroundBlur || 0}px`);
  }, [
    settings.fontColor,
    settings.backgroundBlur,
  ]);

  useEffect(() => {
    if (!editMode) return;
    let pendingSmallIconExit: { x: number; y: number } | null = null;
    const onMouseDown = (e: MouseEvent) => {
      pendingSmallIconExit = null;
      if (e.button === 2) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-widget-editmode-button]') ||
        target?.closest('[data-icon-hitbox="true"]') ||
        target?.closest('[data-edit-mode-bar="true"]') ||
        target?.closest('[data-widget-gallery-panel="true"]') ||
        target?.closest('[data-widget-appearance-popover="true"]') ||
        target?.closest('[data-widget-context-menu="true"]') ||
        target?.closest('[data-desktop-context-menu="true"]') ||
        target?.closest('[data-screen-switcher-menu="true"]') ||
        target?.closest('[data-toast-container="true"]')
      ) {
        return;
      }
      const gridItem = target?.closest('[data-draggable-grid-item]');
      if (gridItem) {
        if (gridItem.getAttribute('data-small-icon-item') !== 'true') {
          return;
        }
        if (e.button === 0) {
          pendingSmallIconExit = { x: e.clientX, y: e.clientY };
        }
        return;
      }
      setEditMode(false);
    };
    const onMouseUp = (e: MouseEvent) => {
      if (!pendingSmallIconExit) return;
      const start = pendingSmallIconExit;
      pendingSmallIconExit = null;
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) {
        setEditMode(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [editMode, setEditMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editMode) {
        setEditMode(false);
        return;
      }
      if (openModalCount > 0) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) {
        return;
      }

      const shortcuts = resolveShortcutMap(useAppStore.getState().settings.shortcuts);

      if (matchesShortcut(e, shortcuts.undo)) {
        if (useToastStore.getState().triggerLatestUndo()) {
          e.preventDefault();
        }
        return;
      }

      if (document.querySelector('[data-desktop-search-overlay="true"]')) return;

      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
        const targetIndex = Number(e.key) - 1;
        if (targetIndex < screens.length) {
          e.preventDefault();
          setActiveScreen(screens[targetIndex].id);
        }
        return;
      }

      if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'n') {
        if (e.repeat) return;
        e.preventDefault();
        addScreen();
        return;
      }

      const isNext = matchesShortcut(e, shortcuts.nextScreen);
      const isPrev = matchesShortcut(e, shortcuts.prevScreen);
      if (isNext || isPrev) {
        const idx = screens.findIndex((s) => s.id === activeScreenId);
        if (idx === -1) return;
        if (isNext && idx < screens.length - 1) {
          setActiveScreen(screens[idx + 1].id);
        } else if (isPrev && idx > 0) {
          setActiveScreen(screens[idx - 1].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, setEditMode, openModalCount, screens, activeScreenId, setActiveScreen, addScreen]);

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const opts = optionsRef.current;
      const state = useAppStore.getState();
      if (
        state.openModalCount > 0 ||
        state.screens.length <= 1 ||
        opts.isDragging ||
        opts.isContextMenuOpen
      ) {
        return;
      }

      let el = e.target as HTMLElement | null;
      if (
        el?.closest('[data-widget-stack="true"]') ||
        el?.closest('[data-widget-gallery-panel="true"]') ||
        el?.closest('[data-widget-appearance-popover="true"]') ||
        el?.closest('[data-widget-context-menu="true"]') ||
        el?.closest('[data-desktop-context-menu="true"]') ||
        el?.closest('[data-desktop-search-overlay="true"]') ||
        el?.closest('[data-screen-switcher-menu="true"]') ||
        el?.closest('[data-edit-mode-bar="true"]') ||
        el?.closest('[data-dock-container="true"]') ||
        el?.closest('[data-ai-pet-layer="true"]')
      ) {
        return;
      }

      while (el && el !== document.body) {
        const style = getComputedStyle(el);
        const overflowY = style.overflowY;
        const overflowX = style.overflowX;
        const canScrollY =
          (overflowY === 'auto' || overflowY === 'scroll') &&
          el.scrollHeight > el.clientHeight;
        const canScrollX =
          (overflowX === 'auto' || overflowX === 'scroll') &&
          el.scrollWidth > el.clientWidth;
        if (canScrollY || canScrollX) {
          return;
        }
        el = el.parentElement;
      }

      const unitPx =
        e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 32
          : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? window.innerHeight
          : 1;
      const dx = e.deltaX * unitPx;
      const dy = e.deltaY * unitPx;
      const dominant = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      const absDominant = Math.abs(dominant);
      const dir: -1 | 0 | 1 = dominant > 0 ? 1 : dominant < 0 ? -1 : 0;

      const now = performance.now();
      const ws = wheelStateRef.current;
      const dt = now - ws.lastEventTime;

      // 区分连续触控板惯性尾波与新一轮滚轮操作：停顿、反向、离散滚轮脉冲或二次明显加速时重新解锁
      const isNewGesture = dt > WHEEL_GESTURE_GAP_MS;
      const isReversed =
        dir !== 0 && ws.lastDir !== 0 && dir !== ws.lastDir && absDominant >= WHEEL_THRESHOLD_PX;
      const isDiscreteStep =
        e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
        (dt >= 65 && absDominant >= 60 && absDominant >= ws.lastAbs - 2);
      const isReaccelerated =
        !ws.gestureArmed &&
        ws.peakAbsSinceSwitch > 0 &&
        ws.lastAbs < ws.peakAbsSinceSwitch * 0.55 &&
        absDominant > ws.lastAbs * 1.35 + 12;

      if (isNewGesture || isReversed || isDiscreteStep || isReaccelerated) {
        ws.gestureArmed = true;
        ws.peakAbsSinceSwitch = 0;
      }

      ws.lastEventTime = now;
      ws.lastAbs = absDominant;

      if (absDominant < WHEEL_THRESHOLD_PX || dir === 0) return;
      if (!ws.gestureArmed || now - ws.lastSwitchTime < WHEEL_SWITCH_COOLDOWN_MS) return;

      const idx = state.screens.findIndex((s) => s.id === state.activeScreenId);
      if (idx === -1) return;

      ws.gestureArmed = false;
      ws.lastSwitchTime = now;
      ws.lastDir = dir;
      ws.peakAbsSinceSwitch = absDominant;

      if (dir > 0) {
        if (idx < state.screens.length - 1) {
          state.setActiveScreen(state.screens[idx + 1].id);
        } else {
          opts.onEdgeBounce?.('next');
        }
      } else {
        if (idx > 0) {
          state.setActiveScreen(state.screens[idx - 1].id);
        } else {
          opts.onEdgeBounce?.('prev');
        }
      }
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (isExtensionEnv()) return;
    const fired = firedRemindersRef.current;
    let lastDayKey = '';
    const timer = setInterval(() => {
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      if (lastDayKey && lastDayKey !== todayKey) {
        fired.clear();
      }
      lastDayKey = todayKey;
      const nowMs = now.getTime();
      const currentHabits = useAppStore.getState().habits;

      for (const h of currentHabits) {
        if (!h.reminders?.length || !isHabitScheduledToday(h, now)) continue;
        for (const r of h.reminders) {
          const target = new Date(now);
          target.setHours(r.hours, r.minutes, 0, 0);
          const targetMs = target.getTime();
          if (nowMs >= targetMs && nowMs < targetMs + 600_000) {
            const key = `${h.id}-${r.id}-${todayKey}`;
            if (fired.has(key)) continue;
            fired.add(key);
            notifyWeb(h.title, h.description || h.title);
          }
        }
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, []);
}
