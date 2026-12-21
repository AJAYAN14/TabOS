import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useToastStore } from '../store/useToastStore';
import { isExtensionEnv, notifyWeb } from '../platform/browser';
import { LEGACY_STORAGE_KEY, STORAGE_KEY } from '../platform/storage';
import { isHabitScheduledToday } from '../engine/habits';

export function useGlobalDesktopEffects(): void {
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const habits = useAppStore((s) => s.habits);
  const settings = useAppStore((s) => s.settings);
  const editMode = useAppStore((s) => s.editMode);
  const setEditMode = useAppStore((s) => s.setEditMode);
  const openModalCount = useAppStore((s) => s.openModalCount);

  const firedRemindersRef = useRef(new Set<string>());
  const wheelLockRef = useRef(0);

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
    bodyStyle.setProperty('--screen-saver-font-color', settings.screenSaver.fontColor || '#FFFFFF');
    bodyStyle.setProperty('--clock-widget-font-color', settings.clockWidgetFontColor || '#FFFFFF');
    bodyStyle.setProperty('--background-blur', `${settings.backgroundBlur || 0}px`);
  }, [
    settings.fontColor,
    settings.screenSaver.fontColor,
    settings.clockWidgetFontColor,
    settings.backgroundBlur,
  ]);

  useEffect(() => {
    if (!editMode) return;
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 2) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-widget-editmode-button]') ||
        target?.closest('[data-bookmark-widget]') ||
        target?.closest('[data-draggable-grid-item]') ||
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
      setEditMode(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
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

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        if (useToastStore.getState().triggerLatestUndo()) {
          e.preventDefault();
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const idx = screens.findIndex((s) => s.id === activeScreenId);
        if (idx === -1) return;
        if (e.key === 'ArrowRight' && idx < screens.length - 1) {
          setActiveScreen(screens[idx + 1].id);
        } else if (e.key === 'ArrowLeft' && idx > 0) {
          setActiveScreen(screens[idx - 1].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, setEditMode, openModalCount, screens, activeScreenId, setActiveScreen]);

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (openModalCount > 0 || screens.length <= 1) return;
      let el = e.target as HTMLElement | null;
      if (
        el?.closest('[data-widget-stack="true"]') ||
        el?.closest('[data-widget-gallery-panel="true"]') ||
        el?.closest('[data-widget-appearance-popover="true"]')
      ) {
        return;
      }
      while (el && el !== document.body) {
        const overflowY = getComputedStyle(el).overflowY;
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          el.scrollHeight > el.clientHeight
        ) {
          return;
        }
        el = el.parentElement;
      }

      const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(dominant) < 28) return;

      const now = Date.now();
      if (now - wheelLockRef.current < 380) return;

      const idx = screens.findIndex((s) => s.id === activeScreenId);
      if (idx === -1) return;
      if (dominant > 0 && idx < screens.length - 1) {
        wheelLockRef.current = now;
        setActiveScreen(screens[idx + 1].id);
      } else if (dominant < 0 && idx > 0) {
        wheelLockRef.current = now;
        setActiveScreen(screens[idx - 1].id);
      }
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, [openModalCount, screens, activeScreenId, setActiveScreen]);

  useEffect(() => {
    if (isExtensionEnv()) return;
    const fired = firedRemindersRef.current;
    const timer = setInterval(() => {
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const nowMs = now.getTime();

      for (const h of habits) {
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
  }, [habits]);
}
