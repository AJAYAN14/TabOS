import { useCallback, useRef } from 'react';
import type { GrokBotInstance } from '../../../engine/grokBotEngine';
import type { LocaleMessages } from '../../../i18n';
import type { AppSettings } from '../../../types';
import type {
  PetDragSession,
  PetMotionState,
  PetSpeakOptions,
} from './petRuntimeTypes';
import {
  DRAG_THRESHOLD_PX,
  MENU_CLOSE_DELAY_MS,
  MENU_HOVER_DELAY_MS,
  buildRestGlanceScript,
  clamp,
  getSafeBounds,
  type PetSleepDepth,
  type RestMoodStage,
} from './petTypesAndUtils';

export interface UsePetPointerControllerParams {
  t: LocaleMessages;
  reducedMotion: boolean;
  visibleRef: React.RefObject<boolean>;
  suppressedRef: React.RefObject<boolean>;
  draggingRef: React.RefObject<boolean>;
  engagedRef: React.RefObject<boolean>;
  menuOpenRef: React.RefObject<boolean>;
  menuHoverRef: React.RefObject<boolean>;
  bodyHoverRef: React.RefObject<boolean>;
  petSizeRef: React.RefObject<number>;
  anchorRef: React.RefObject<HTMLDivElement | null>;
  bodyTiltRef: React.RefObject<HTMLDivElement | null>;
  shadowRef: React.RefObject<HTMLDivElement | null>;
  botRef: React.RefObject<GrokBotInstance | null>;
  wakePhysicsRef: React.RefObject<(() => void) | null>;
  motionRef: React.RefObject<PetMotionState>;
  groggyRelapseAtRef: React.RefObject<number>;
  lastUserActivityRef: React.RefObject<number>;
  setEngaged: React.Dispatch<React.SetStateAction<boolean>>;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDragging: React.Dispatch<React.SetStateAction<boolean>>;
  setSizeEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setColorEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  impulseSquash: (targetSx: number, targetSy: number) => void;
  pickFreshLine: (
    lines: readonly string[],
    vars?: Record<string, string | number>
  ) => string;
  scheduleTransient: (fn: () => void, delayMs: number) => number;
  speakWithPresence: (rawText: string, opts?: PetSpeakOptions) => void;
  syncRestMoodStage: (stage: RestMoodStage, depth?: PetSleepDepth) => void;
  triggerComfortSequence: () => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  onOpenAssistant: (
    initialPrompt?: string,
    options?: { draftOnly?: boolean }
  ) => void;
}

export function usePetPointerController({
  t,
  reducedMotion,
  visibleRef,
  suppressedRef,
  draggingRef,
  engagedRef,
  menuOpenRef,
  menuHoverRef,
  bodyHoverRef,
  petSizeRef,
  anchorRef,
  bodyTiltRef,
  shadowRef,
  botRef,
  wakePhysicsRef,
  motionRef,
  groggyRelapseAtRef,
  lastUserActivityRef,
  setEngaged,
  setMenuOpen,
  setDragging,
  setSizeEditorOpen,
  setColorEditorOpen,
  impulseSquash,
  pickFreshLine,
  scheduleTransient,
  speakWithPresence,
  syncRestMoodStage,
  triggerComfortSequence,
  updateSettings,
  onOpenAssistant,
}: UsePetPointerControllerParams) {
  const menuHoverTimerRef = useRef<number | null>(null);
  const menuCloseTimerRef = useRef<number | null>(null);
  const dragSessionRef = useRef<PetDragSession | null>(null);

  const clearMenuTimers = useCallback(() => {
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
      menuHoverTimerRef.current = null;
    }
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
  }, []);

  const cancelMenuCloseTimer = useCallback(() => {
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
  }, []);

  const scheduleMenuClose = useCallback(() => {
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
    }
    menuCloseTimerRef.current = window.setTimeout(() => {
      menuCloseTimerRef.current = null;
      if (!menuHoverRef.current && !bodyHoverRef.current) {
        menuOpenRef.current = false;
        setMenuOpen(false);
        setSizeEditorOpen(false);
        setColorEditorOpen(false);
      }
    }, MENU_CLOSE_DELAY_MS);
  }, [bodyHoverRef, menuHoverRef, menuOpenRef, setColorEditorOpen, setMenuOpen, setSizeEditorOpen]);

  const clearDragPressTimers = useCallback(
    (session: PetDragSession | null) => {
      if (!session) return;
      if (session.chargeTimer !== null) {
        window.clearTimeout(session.chargeTimer);
        session.chargeTimer = null;
      }
      if (session.longPressTimer !== null) {
        window.clearTimeout(session.longPressTimer);
        session.longPressTimer = null;
      }
    },
    []
  );

  const clearCurrentDragPressTimers = useCallback(() => {
    clearDragPressTimers(dragSessionRef.current);
  }, [clearDragPressTimers]);

  const handleBodyPointerEnter = () => {
    bodyHoverRef.current = true;
    cancelMenuCloseTimer();
    if (draggingRef.current || suppressedRef.current || menuOpenRef.current) return;
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
    }
    menuHoverTimerRef.current = window.setTimeout(() => {
      menuHoverTimerRef.current = null;
      if (
        bodyHoverRef.current &&
        !draggingRef.current &&
        !suppressedRef.current &&
        dragSessionRef.current === null
      ) {
        menuOpenRef.current = true;
        setMenuOpen(true);
      }
    }, MENU_HOVER_DELAY_MS);
  };

  const handleBodyPointerLeave = () => {
    bodyHoverRef.current = false;
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
      menuHoverTimerRef.current = null;
    }
    if (menuOpenRef.current && !menuHoverRef.current) {
      scheduleMenuClose();
    }
  };

  const handlePetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    clearDragPressTimers(dragSessionRef.current);
    if (menuHoverTimerRef.current !== null) {
      window.clearTimeout(menuHoverTimerRef.current);
      menuHoverTimerRef.current = null;
    }
    const m = motionRef.current;
    const now = performance.now();
    lastUserActivityRef.current = now;
    const session: PetDragSession = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: m.x,
      originY: m.y,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0,
      moved: false,
      longPressed: false,
      chargeTriggered: false,
      chargeTimer: null,
      longPressTimer: null,
    };

    session.chargeTimer = window.setTimeout(() => {
      session.chargeTimer = null;
      if (dragSessionRef.current !== session || session.moved) return;
      session.chargeTriggered = true;
      if (!reducedMotion) {
        impulseSquash(1.1, 0.9);
      }
      botRef.current?.setState('shy');
      botRef.current?.setExpression('squinted', { throughBlink: true });
    }, 180);

    session.longPressTimer = window.setTimeout(() => {
      session.longPressTimer = null;
      if (dragSessionRef.current !== session || session.moved) return;
      session.longPressed = true;
      session.chargeTriggered = false;
      triggerComfortSequence();
      scheduleTransient(() => {
        if (visibleRef.current && !draggingRef.current) {
          botRef.current?.poke('spin', 1);
        }
      }, 420);
    }, 560);

    dragSessionRef.current = session;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - session.startClientX;
    const dy = e.clientY - session.startClientY;

    if (!session.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      clearDragPressTimers(session);
      clearMenuTimers();
      menuOpenRef.current = false;
      setMenuOpen(false);
      session.moved = true;
      draggingRef.current = true;
      setDragging(true);
      groggyRelapseAtRef.current = 0;
      if (motionRef.current.restMood !== 'active') {
        syncRestMoodStage('active');
        motionRef.current.sleepAnnounced = false;
      }
      botRef.current?.setGaze(null);
      botRef.current?.setState('dragging');
    }

    if (session.moved) {
      const dtSec = Math.max(0.008, (now - session.lastTime) / 1000);
      const instVx = (e.clientX - session.lastClientX) / dtSec;
      const instVy = (e.clientY - session.lastClientY) / dtSec;
      session.vx = session.vx * 0.55 + instVx * 0.45;
      session.vy = session.vy * 0.55 + instVy * 0.45;
      session.lastClientX = e.clientX;
      session.lastClientY = e.clientY;
      session.lastTime = now;

      const bounds = getSafeBounds(petSizeRef.current);
      const nextX = clamp(session.originX + dx, bounds.minX, bounds.maxX);
      const nextY = clamp(session.originY + dy, bounds.minY, bounds.maxY);
      const m = motionRef.current;
      m.x = nextX;
      m.y = nextY;
      m.vx = 0;
      m.vy = 0;
      m.restMood = 'active';
      m.peekSide = null;
      m.morphPlayUntil = 0;
      const targetTilt = clamp(session.vx * 0.018, -14, 14);
      m.tiltDeg = m.tiltDeg * 0.65 + targetTilt * 0.35;
      const speed = Math.hypot(session.vx, session.vy);
      const stretch = reducedMotion ? 0 : clamp(speed / 1900, 0, 0.11);
      const sx = 1 - stretch * 0.6;
      const sy = 1 + stretch;
      if (anchorRef.current) {
        anchorRef.current.style.transform = `translate3d(${nextX.toFixed(2)}px, ${nextY.toFixed(2)}px, 0)`;
      }
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = `translate3d(0, 0, 0) rotate(${m.tiltDeg.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      }
      if (shadowRef.current) {
        shadowRef.current.style.opacity = '0.14';
        shadowRef.current.style.transform = 'translateX(-50%) scale(0.76)';
      }
    }
  };

  const handlePetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    clearDragPressTimers(session);
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (session.moved) {
      draggingRef.current = false;
      setDragging(false);
      const now = performance.now();
      const m = motionRef.current;
      m.mode = 'rest';
      m.modeStart = now;
      m.modeUntil = now + 4600;
      syncRestMoodStage('active');
      m.restGlances = buildRestGlanceScript(now, 4600);
      m.targetX = m.x;
      m.targetY = m.y;
      m.vx = reducedMotion ? 0 : clamp(session.vx * 0.22, -240, 240);
      m.vy = reducedMotion ? 0 : clamp(session.vy * 0.22, -240, 240);
      m.pendingPersistAfterSlide = !reducedMotion && Math.hypot(m.vx, m.vy) > 12;
      impulseSquash(1.14, 0.87);
      updateSettings({
        aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
      });
      botRef.current?.setState('happy');
      botRef.current?.poke('bounce');
      speakWithPresence(pickFreshLine(t.aiPetLines.landing), {
        durationMs: 3600,
        scene: 'selfAction',
      });
      wakePhysicsRef.current?.();
      return;
    }

    if (session.longPressed) {
      if (!reducedMotion) {
        impulseSquash(1.08, 0.93);
      }
      return;
    }

    if (session.chargeTriggered) {
      botRef.current?.setExpression('neutral', { throughBlink: true });
      botRef.current?.setState('happy');
    }

    impulseSquash(0.92, 1.09);
    botRef.current?.poke('nod');
    onOpenAssistant();
  };

  const handlePetPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    clearDragPressTimers(session);
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (session.moved) {
      draggingRef.current = false;
      setDragging(false);
      const m = motionRef.current;
      m.tiltDeg = 0;
      m.scaleX = 1;
      m.scaleY = 1;
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)';
      }
      botRef.current?.setState('idle');
      wakePhysicsRef.current?.();
    }
  };

  const handlePetContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggingRef.current || suppressedRef.current) return;
    clearMenuTimers();
    lastUserActivityRef.current = performance.now();
    engagedRef.current = true;
    menuOpenRef.current = true;
    setEngaged(true);
    setMenuOpen(true);
    impulseSquash(0.94, 1.07);
    const bot = botRef.current;
    if (bot) {
      bot.setState('curious');
      bot.poke('nod');
    }
  };

  return {
    clearMenuTimers,
    cancelMenuCloseTimer,
    scheduleMenuClose,
    clearCurrentDragPressTimers,
    handleBodyPointerEnter,
    handleBodyPointerLeave,
    handlePetPointerDown,
    handlePetPointerMove,
    handlePetPointerUp,
    handlePetPointerCancel,
    handlePetContextMenu,
  };
}
