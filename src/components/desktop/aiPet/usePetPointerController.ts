import { useCallback, useRef } from 'react';
import type { GrokBotInstance } from '../../../engine/grokBotEngine';
import type { LocaleMessages } from '../../../i18n';
import type { AppSettings } from '../../../types';
import {
  SLINGSHOT_SPARK_POOL,
  slingshotGive,
  slingshotHull,
  slingshotStrainOf,
  type SlingshotSpeck,
} from '../../ui/Slingshot';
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
  slingshotSvgRef: React.RefObject<SVGSVGElement | null>;
  slingshotBandRef: React.RefObject<SVGPathElement | null>;
  slingshotDustRef: React.RefObject<SVGGElement | null>;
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
  setSlingshotFlying: React.Dispatch<React.SetStateAction<boolean>>;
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
  slingshotSvgRef,
  slingshotBandRef,
  slingshotDustRef,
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
  setSlingshotFlying,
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
  const suppressNextContextMenuRef = useRef(false);
  const contextMenuGuardCleanupRef = useRef<(() => void) | null>(null);
  const slingshotRafRef = useRef<number>(0);
  const slingshotFxRef = useRef<{
    active: boolean;
    anchorCx: number;
    anchorCy: number;
    rawDx: number;
    rawDy: number;
    bx: number;
    by: number;
    bvx: number;
    bvy: number;
    dx: number;
    dy: number;
    strain: number;
    last: number;
    specks: SlingshotSpeck[];
  }>({
    active: false,
    anchorCx: 0,
    anchorCy: 0,
    rawDx: 0,
    rawDy: 0,
    bx: 0,
    by: 0,
    bvx: 0,
    bvy: 0,
    dx: 0,
    dy: 0,
    strain: 0,
    last: 0,
    specks: [],
  });

  const paintSlingshotSvg = useCallback(
    (jx: number, jy: number, held: boolean) => {
      const fx = slingshotFxRef.current;
      const curSize = petSizeRef.current;
      const r = curSize / 2;
      const socketR = r * 1.24;
      const svg = slingshotSvgRef.current;
      if (svg) svg.style.display = 'block';
      const band = slingshotBandRef.current;
      if (band) {
        band.setAttribute(
          'd',
          slingshotHull(
            fx.anchorCx,
            fx.anchorCy,
            socketR,
            fx.bx + (held ? jx : 0),
            fx.by + (held ? jy : 0),
            r + 6
          )
        );
      }
      const g = slingshotDustRef.current;
      if (g) {
        const cs = g.children;
        for (let i = 0; i < cs.length; i++) {
          const c = cs[i] as SVGLineElement;
          const p = fx.specks[i];
          if (!p) {
            c.setAttribute('opacity', '0');
            continue;
          }
          const k = p.t / p.life;
          const v = Math.hypot(p.vx, p.vy) || 1;
          const len = clamp(v * 0.028, 1.5, 12);
          c.setAttribute('x1', p.x.toFixed(1));
          c.setAttribute('y1', p.y.toFixed(1));
          c.setAttribute('x2', (p.x - (p.vx / v) * len).toFixed(1));
          c.setAttribute('y2', (p.y - (p.vy / v) * len).toFixed(1));
          c.setAttribute('stroke-width', p.r.toFixed(2));
          c.setAttribute('opacity', (0.6 * Math.pow(1 - k, 1.4)).toFixed(3));
        }
      }
    },
    [petSizeRef, slingshotBandRef, slingshotDustRef, slingshotSvgRef]
  );

  const hideSlingshotSvg = useCallback(() => {
    if (slingshotRafRef.current) {
      window.cancelAnimationFrame(slingshotRafRef.current);
      slingshotRafRef.current = 0;
    }
    slingshotFxRef.current.active = false;
    slingshotFxRef.current.specks = [];
    const svg = slingshotSvgRef.current;
    if (svg) svg.style.display = 'none';
  }, [slingshotSvgRef]);

  const puffSlingshotSparks = useCallback(
    (x: number, y: number, dx: number, dy: number, pull: number) => {
      if (reducedMotion) return;
      const fx = slingshotFxRef.current;
      const aim = Math.atan2(dy, dx);
      const n = Math.round(12 + pull * 10);
      const speed = 150 + pull * 170;
      const spread = 1.7;
      for (let i = 0; i < n; i++) {
        const a = aim + (Math.random() - 0.5) * spread;
        const v = speed * (0.45 + Math.random() * 0.9);
        fx.specks.push({
          x: x + (Math.random() - 0.5) * 10,
          y: y + (Math.random() - 0.5) * 10,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          t: 0,
          life: 0.35 + Math.random() * 0.35,
          r: 1.1 + Math.random() * 0.9,
        });
      }
      if (fx.specks.length > SLINGSHOT_SPARK_POOL) {
        fx.specks.splice(0, fx.specks.length - SLINGSHOT_SPARK_POOL);
      }
    },
    [reducedMotion]
  );

  const applySlingshotVisualFrame = useCallback(
    (dx: number, dy: number, now: number) => {
      const m = motionRef.current;
      const curSize = petSizeRef.current;
      const fx = slingshotFxRef.current;
      const maxPull = 170;
      const d = Math.hypot(dx, dy);
      const ratioM = slingshotGive(d / maxPull);
      let ox = 0;
      let oy = 0;
      if (d > 0) {
        ox = (dx * (ratioM * maxPull)) / d;
        oy = (dy * (ratioM * maxPull)) / d;
      }
      const strain = slingshotStrainOf(ratioM);
      fx.dx = ox;
      fx.dy = oy;
      fx.strain = strain;
      fx.anchorCx = m.x + curSize / 2;
      fx.anchorCy = m.y + curSize / 2;
      fx.bx = fx.anchorCx + ox;
      fx.by = fx.anchorCy + oy;
      fx.bvx = 0;
      fx.bvy = 0;

      // Bencho 原版双正弦蓄力颤抖（SHAKE = 0.7px）+ 适度拉伸
      const t = now / 1000;
      const j = reducedMotion ? 0 : strain * 0.7;
      const jx = j * Math.sin(t * 60);
      const jy = j * Math.cos(t * 49);
      const angle = Math.atan2(oy, ox);
      const stretch = reducedMotion ? 0 : ratioM * 0.16;

      if (anchorRef.current) {
        anchorRef.current.style.transform = `translate3d(${(m.x + ox + jx).toFixed(2)}px, ${(m.y + oy + jy).toFixed(2)}px, 0)`;
      }
      if (shadowRef.current) {
        shadowRef.current.style.opacity = '0';
      }
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform =
          d > 2
            ? `translate3d(0, 0, 0) rotate(${angle}rad) scale(${(1 + stretch).toFixed(3)}, ${(1 - stretch * 0.65).toFixed(3)}) rotate(${-angle}rad)`
            : 'translate3d(0, 0, 0) scale(1, 1)';
      }
      paintSlingshotSvg(jx, jy, true);
    },
    [anchorRef, bodyTiltRef, motionRef, paintSlingshotSvg, petSizeRef, reducedMotion]
  );

  const ensureSlingshotRaf = useCallback(() => {
    if (slingshotRafRef.current) return;
    slingshotFxRef.current.last = performance.now();
    const tick = (now: number) => {
      const fx = slingshotFxRef.current;
      const dt = Math.min(0.033, Math.max(0.001, (now - fx.last) / 1000));
      fx.last = now;
      const s = dragSessionRef.current;
      const held = Boolean(s && s.button === 2 && s.slingshotCharging);

      if (held) {
        applySlingshotVisualFrame(fx.rawDx, fx.rawDy, now);
        slingshotRafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      // 松手后：套筒以 Bencho 原版欠阻尼弹簧（k=900, ζ=0.32）弹回原锚点
      let banding = false;
      for (let i = 0; i < 3; i++) {
        const sub = dt / 3;
        const k = 900;
        const c = 2 * Math.sqrt(k) * 0.32;
        fx.bvx += (-k * (fx.bx - fx.anchorCx) - c * fx.bvx) * sub;
        fx.bvy += (-k * (fx.by - fx.anchorCy) - c * fx.bvy) * sub;
        fx.bx += fx.bvx * sub;
        fx.by += fx.bvy * sub;
      }
      banding =
        Math.abs(fx.bx - fx.anchorCx) +
          Math.abs(fx.by - fx.anchorCy) +
          Math.abs(fx.bvx) * 0.01 +
          Math.abs(fx.bvy) * 0.01 >
        0.15;
      if (!banding) {
        fx.bx = fx.anchorCx;
        fx.by = fx.anchorCy;
        fx.bvx = 0;
        fx.bvy = 0;
      }

      if (fx.specks.length > 0) {
        const drag = Math.exp(-4 * dt);
        for (const p of fx.specks) {
          p.t += dt;
          p.vx *= drag;
          p.vy = p.vy * drag + 60 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        fx.specks = fx.specks.filter((p) => p.t < p.life);
      }

      paintSlingshotSvg(0, 0, false);

      if (banding || fx.specks.length > 0) {
        slingshotRafRef.current = window.requestAnimationFrame(tick);
      } else {
        hideSlingshotSvg();
      }
    };
    slingshotRafRef.current = window.requestAnimationFrame(tick);
  }, [applySlingshotVisualFrame, hideSlingshotSvg, paintSlingshotSvg]);

  const installContextMenuSuppressor = useCallback(() => {
    contextMenuGuardCleanupRef.current?.();
    const handler = (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      suppressNextContextMenuRef.current = false;
      window.removeEventListener('contextmenu', handler, true);
      if (contextMenuGuardCleanupRef.current === cleanup) {
        contextMenuGuardCleanupRef.current = null;
      }
    };
    const cleanup = () => {
      window.removeEventListener('contextmenu', handler, true);
      if (contextMenuGuardCleanupRef.current === cleanup) {
        contextMenuGuardCleanupRef.current = null;
      }
    };
    window.addEventListener('contextmenu', handler, true);
    contextMenuGuardCleanupRef.current = cleanup;
  }, []);

  const scheduleContextMenuGuardRelease = useCallback(() => {
    const cleanup = contextMenuGuardCleanupRef.current;
    if (!cleanup) return;
    window.setTimeout(() => {
      suppressNextContextMenuRef.current = false;
      cleanup();
    }, 180);
  }, []);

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
    if (e.button !== 0 && e.button !== 2) return;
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
      button: e.button,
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
      slingshotCharging: false,
      chargeTimer: null,
      longPressTimer: null,
    };

    if (e.button === 2) {
      suppressNextContextMenuRef.current = false;
      const enterSlingshotCharge = () => {
        if (session.slingshotCharging || dragSessionRef.current !== session) return;
        session.slingshotCharging = true;
        draggingRef.current = true;
        setDragging(true);
        // 连杆追击：若仍在台球飞行中，右键接住立即刹停进入新一杆蓄力
        m.isSlingshotFlight = false;
        m.pendingDizzyAfterSlide = false;
        m.vx = 0;
        m.vy = 0;
        suppressNextContextMenuRef.current = true;
        installContextMenuSuppressor();
        clearMenuTimers();
        menuOpenRef.current = false;
        setMenuOpen(false);
        groggyRelapseAtRef.current = 0;
        if (motionRef.current.restMood !== 'active') {
          syncRestMoodStage('active');
          motionRef.current.sleepAnnounced = false;
        }
        botRef.current?.setGaze(null);
        botRef.current?.setState('dragging');
        botRef.current?.setExpression('squinted', { throughBlink: true });
        slingshotFxRef.current.rawDx = 0;
        slingshotFxRef.current.rawDy = 0;
        applySlingshotVisualFrame(0, 0, performance.now());
        ensureSlingshotRaf();
      };

      session.chargeTimer = window.setTimeout(() => {
        session.chargeTimer = null;
        enterSlingshotCharge();
      }, 220);

      dragSessionRef.current = session;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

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

    if (session.button === 2) {
      if (!session.slingshotCharging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        clearDragPressTimers(session);
        session.slingshotCharging = true;
        draggingRef.current = true;
        setDragging(true);
        motionRef.current.isSlingshotFlight = false;
        motionRef.current.pendingDizzyAfterSlide = false;
        motionRef.current.vx = 0;
        motionRef.current.vy = 0;
        suppressNextContextMenuRef.current = true;
        installContextMenuSuppressor();
        clearMenuTimers();
        menuOpenRef.current = false;
        setMenuOpen(false);
        groggyRelapseAtRef.current = 0;
        if (motionRef.current.restMood !== 'active') {
          syncRestMoodStage('active');
          motionRef.current.sleepAnnounced = false;
        }
        botRef.current?.setGaze(null);
        botRef.current?.setState('dragging');
        botRef.current?.setExpression('squinted', { throughBlink: true });
        ensureSlingshotRaf();
      }
      if (!session.slingshotCharging) return;

      slingshotFxRef.current.rawDx = dx;
      slingshotFxRef.current.rawDy = dy;
      applySlingshotVisualFrame(dx, dy, now);
      return;
    }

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

    if (session.button === 2) {
      if (!session.slingshotCharging) {
        hideSlingshotSvg();
        return;
      }
      draggingRef.current = false;
      setDragging(false);
      scheduleContextMenuGuardRelease();
      const fx = slingshotFxRef.current;
      const pullDist = Math.hypot(fx.dx, fx.dy);
      const maxPull = 170;
      const u = clamp(pullDist / maxPull, 0, 1);
      // Bencho 原版非线性速度公式，小幅增强至台球出杆爆发力
      const k = 15 * (0.7 + 1.1 * u * u);
      let launchVx = 0;
      let launchVy = 0;
      if (pullDist > 8) {
        launchVx = -fx.dx * k;
        launchVy = -fx.dy * k;
        const sp = Math.hypot(launchVx, launchVy) || 1;
        const ux = launchVx / sp;
        const uy = launchVy / sp;
        const socketR = (petSizeRef.current / 2) * 1.24;
        puffSlingshotSparks(
          fx.anchorCx + ux * socketR,
          fx.anchorCy + uy * socketR,
          ux,
          uy,
          u
        );
      } else {
        const dirX = Math.random() < 0.5 ? -1 : 1;
        launchVx = dirX * (1350 + Math.random() * 350);
        launchVy = -(1150 + Math.random() * 300);
      }
      // 触发套筒弹簧回弹与火花粒子动画
      ensureSlingshotRaf();
      engagedRef.current = false;
      setEngaged(false);
      menuOpenRef.current = false;
      setMenuOpen(false);
      const now = performance.now();
      const m = motionRef.current;
      const bounds = getSafeBounds(petSizeRef.current);
      m.x = clamp(m.x + fx.dx, bounds.minX, bounds.maxX);
      m.y = clamp(m.y + fx.dy, bounds.minY, bounds.maxY);
      m.mode = 'rest';
      m.modeStart = now;
      m.modeUntil = now + 5200;
      syncRestMoodStage('active');
      m.restGlances = buildRestGlanceScript(now, 5200);
      m.targetX = m.x;
      m.targetY = m.y;
      m.vx = reducedMotion ? 0 : launchVx;
      m.vy = reducedMotion ? 0 : launchVy;
      m.isSlingshotFlight = !reducedMotion;
      m.pendingDizzyAfterSlide = !reducedMotion;
      m.pendingPersistAfterSlide = !reducedMotion;
      if (!reducedMotion) {
        setSlingshotFlying(true);
      }
      impulseSquash(0.82, 1.22);
      botRef.current?.setState('surprised');
      botRef.current?.setExpression('surprised', { throughBlink: true });
      botRef.current?.poke('spin', 1);
      if (reducedMotion) {
        botRef.current?.setState('confused');
        botRef.current?.setExpression('confused', { throughBlink: true });
        speakWithPresence(pickFreshLine(t.aiPetLines.pokeDizzy), {
          durationMs: 4200,
          scene: 'pokeDizzy',
        });
      }
      wakePhysicsRef.current?.();
      return;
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
    if (session.button === 2 && session.slingshotCharging) {
      hideSlingshotSvg();
      draggingRef.current = false;
      setDragging(false);
      setSlingshotFlying(false);
      scheduleContextMenuGuardRelease();
      const m = motionRef.current;
      if (anchorRef.current) {
        anchorRef.current.style.transform = `translate3d(${m.x.toFixed(2)}px, ${m.y.toFixed(2)}px, 0)`;
      }
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)';
      }
      botRef.current?.setState('idle');
      wakePhysicsRef.current?.();
      return;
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
    if (suppressNextContextMenuRef.current) {
      suppressNextContextMenuRef.current = false;
      return;
    }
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
