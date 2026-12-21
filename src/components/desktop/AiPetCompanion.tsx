import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EyeOff,
  Image,
  ListTodo,
  MessageSquareText,
  Palette,
  Pause,
  Play,
  Scaling,
  Sparkles,
} from 'lucide-react';
import {
  createGrokBot,
  type GrokBotInstance,
  type GrokBotPokeKind,
  type GrokBotState,
  type GrokBotTheme,
} from '../../engine/grokBotEngine';
import { getOccurrencesForDate, toDateKey } from '../../engine/calendar';
import { isHabitScheduledToday } from '../../engine/habits';
import {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
} from '../../store/slices/persistence';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useT } from '../../i18n';
import { prefersReducedMotion } from '../../utils/spring';
import { LiquidSlider } from '../ui/LiquidControls';

export {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
};

export interface AiPetCompanionProps {
  visible: boolean;
  isDark: boolean;
  interactionSuppressed?: boolean;
  onOpenAssistant: (initialPrompt?: string, options?: { draftOnly?: boolean }) => void;
  onNextWallpaper: () => void;
}

interface PetDanmakuItem {
  id: number;
  text: string;
  prompt?: string;
}

interface PetMessageEntry {
  text: string;
  prompt?: string;
  state?: GrokBotState;
}

const BOT_VIEWBOX_SIZE = 128;
const SAFE_MARGIN_X = 14;
const SAFE_MARGIN_TOP = 20;
const SAFE_MARGIN_BOTTOM = 118;
const FALLBACK_SAFE_MARGIN_Y = 12;
const DRAG_THRESHOLD_PX = 6;

function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = normalizeAiPetColor(hex).slice(1);
  return [
    parseInt(normalized.slice(0, 2), 16) / 255,
    parseInt(normalized.slice(2, 4), 16) / 255,
    parseInt(normalized.slice(4, 6), 16) / 255,
  ];
}

function buildBotTheme(color: string): GrokBotTheme {
  const normalized = normalizeAiPetColor(color);
  return {
    ink: hexToRgbTuple(normalized),
    spot: [0, 0, 0],
    inkPaint: normalized,
    spotPaint: '#000000',
    cutout: false,
  };
}

const REST_STATES: readonly GrokBotState[] = [
  'idle',
  'curious',
  'humming',
  'playful',
  'happy',
  'excited',
  'laughing',
  'proud',
  'shy',
  'celebrate',
];

const POKE_KINDS: readonly GrokBotPokeKind[] = ['bounce', 'spin', 'nod'];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : ''
  );
}

function getSafeBounds(petSize: number): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const minX = SAFE_MARGIN_X;
  const maxX = Math.max(minX, vw - petSize - SAFE_MARGIN_X);

  const hasVerticalRoom = vh >= petSize + SAFE_MARGIN_TOP + SAFE_MARGIN_BOTTOM + 24;
  const minY = hasVerticalRoom ? SAFE_MARGIN_TOP : FALLBACK_SAFE_MARGIN_Y;
  const maxY = Math.max(
    minY,
    vh - petSize - (hasVerticalRoom ? SAFE_MARGIN_BOTTOM : FALLBACK_SAFE_MARGIN_Y)
  );
  return { minX, maxX, minY, maxY };
}

function resolveInitialPos(
  petSize: number,
  savedPos?: { x: number; y: number } | null
): { x: number; y: number } {
  const bounds = getSafeBounds(petSize);
  if (
    savedPos &&
    Number.isFinite(savedPos.x) &&
    Number.isFinite(savedPos.y)
  ) {
    return {
      x: clamp(savedPos.x, bounds.minX, bounds.maxX),
      y: clamp(savedPos.y, bounds.minY, bounds.maxY),
    };
  }
  return {
    x: clamp(bounds.maxX - 24, bounds.minX, bounds.maxX),
    y: clamp(bounds.maxY - 16, bounds.minY, bounds.maxY),
  };
}

function pickRandomWaypoint(
  currentX: number,
  currentY: number,
  petSize: number
): { x: number; y: number } {
  const bounds = getSafeBounds(petSize);
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);

  for (let attempt = 0; attempt < 6; attempt++) {
    const tx = bounds.minX + Math.random() * width;
    const ty = bounds.minY + Math.random() * height;
    if (Math.hypot(tx - currentX, ty - currentY) > Math.min(200, width * 0.3)) {
      return {
        x: clamp(tx, bounds.minX, bounds.maxX),
        y: clamp(ty, bounds.minY, bounds.maxY),
      };
    }
  }

  return {
    x: clamp(bounds.minX + Math.random() * width, bounds.minX, bounds.maxX),
    y: clamp(bounds.minY + Math.random() * height, bounds.minY, bounds.maxY),
  };
}

export const AiPetCompanion: React.FC<AiPetCompanionProps> = ({
  visible,
  isDark,
  interactionSuppressed = false,
  onOpenAssistant,
  onNextWallpaper,
}) => {
  const t = useT();
  const rawPetSize = useAppStore((s) => s.settings.aiPetSize);
  const rawPetColor = useAppStore((s) => s.settings.aiPetColor);
  const savedRoamPaused = useAppStore((s) => s.settings.aiPetRoamPaused);
  const savedPetPosition = useAppStore((s) => s.settings.aiPetPosition);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const todos = useAppStore((s) => s.todos);
  const habits = useAppStore((s) => s.habits);
  const calendars = useAppStore((s) => s.calendars);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const showToast = useToastStore((s) => s.showToast);

  const petSize = clampAiPetSize(rawPetSize);
  const petColor = normalizeAiPetColor(rawPetColor);
  const petSizeRef = useRef(petSize);

  const reducedMotion = prefersReducedMotion();
  const roamPaused = reducedMotion || savedRoamPaused === true;

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const bodyTiltRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const botMountRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<GrokBotInstance | null>(null);
  const wakePhysicsRef = useRef<(() => void) | null>(null);

  const [engaged, setEngaged] = useState(false);
  const [menuHover, setMenuHover] = useState(false);
  const [sizeEditorOpen, setSizeEditorOpen] = useState(false);
  const [colorEditorOpen, setColorEditorOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dockSide, setDockSide] = useState<'below' | 'above'>('below');
  const [danmakuSide, setDanmakuSide] = useState<'above' | 'below'>('above');
  const [horizontalAlign, setHorizontalAlign] = useState<'center' | 'left' | 'right'>('center');
  const [danmakuList, setDanmakuList] = useState<PetDanmakuItem[]>([]);

  const engagedRef = useRef(false);
  const menuHoverRef = useRef(false);
  const draggingRef = useRef(false);
  const roamPausedRef = useRef(roamPaused);
  const visibleRef = useRef(visible);
  const suppressedRef = useRef(interactionSuppressed);

  const motionRef = useRef<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    targetX: number;
    targetY: number;
    mode: 'roam' | 'rest';
    modeUntil: number;
    bobPhase: number;
    tiltDeg: number;
    lastAlignCheck: number;
  }>({
    ...(() => {
      const start = resolveInitialPos(petSize, savedPetPosition);
      return {
        x: start.x,
        y: start.y,
        vx: 0,
        vy: 0,
        targetX: start.x,
        targetY: start.y,
      };
    })(),
    mode: 'rest',
    modeUntil: performance.now() + 3600,
    bobPhase: 0,
    tiltDeg: 0,
    lastAlignCheck: 0,
  });

  useEffect(() => {
    const prevSize = petSizeRef.current;
    petSizeRef.current = petSize;
    if (prevSize !== petSize) {
      const m = motionRef.current;
      const delta = (petSize - prevSize) / 2;
      const bounds = getSafeBounds(petSize);
      m.x = clamp(m.x - delta, bounds.minX, bounds.maxX);
      m.y = clamp(m.y - delta, bounds.minY, bounds.maxY);
      m.targetX = clamp(m.targetX, bounds.minX, bounds.maxX);
      m.targetY = clamp(m.targetY, bounds.minY, bounds.maxY);
      wakePhysicsRef.current?.();
    }
  }, [petSize]);

  useEffect(() => {
    engagedRef.current = engaged;
    if (!engaged && !menuHoverRef.current) {
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
    }
    wakePhysicsRef.current?.();
  }, [engaged]);

  useEffect(() => {
    menuHoverRef.current = menuHover;
    if (!menuHover && !engagedRef.current) {
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
    }
    wakePhysicsRef.current?.();
  }, [menuHover]);

  useEffect(() => {
    draggingRef.current = dragging;
    wakePhysicsRef.current?.();
  }, [dragging]);

  useEffect(() => {
    roamPausedRef.current = roamPaused;
    wakePhysicsRef.current?.();
  }, [roamPaused]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    suppressedRef.current = interactionSuppressed;
    if (interactionSuppressed) {
      engagedRef.current = false;
      menuHoverRef.current = false;
      setEngaged(false);
      setMenuHover(false);
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
      botRef.current?.setFollow(false);
      botRef.current?.setGaze(null);
    }
  }, [interactionSuppressed]);

  const dragSessionRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const danmakuSeqRef = useRef(0);
  const danmakuTimersRef = useRef<Map<number, number>>(new Map());
  const lastSpokenIndexRef = useRef(-1);

  const pushDanmaku = useCallback((text: string, prompt?: string, durationMs = 5600) => {
    if (!text.trim()) return;
    const id = ++danmakuSeqRef.current;
    setDanmakuList((prev) => [...prev.slice(-1), { id, text, prompt }]);
    const timer = window.setTimeout(() => {
      setDanmakuList((prev) => prev.filter((item) => item.id !== id));
      danmakuTimersRef.current.delete(id);
    }, durationMs);
    danmakuTimersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of danmakuTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      danmakuTimersRef.current.clear();
    };
  }, []);

  const dynamicMessages = useMemo<PetMessageEntry[]>(() => {
    const now = new Date();
    const todayKey = toDateKey(now);
    const pendingTopLevelTodos = todos.filter((item) => !item.dateCompleted && !item.parentId);
    const pendingScheduledHabits = habits.filter(
      (h) =>
        isHabitScheduledToday(h, now) && !(h.completedDates ?? []).includes(todayKey)
    );
    const todayOccurrences = getOccurrencesForDate(
      todayKey,
      calendarEvents ?? [],
      calendars ?? []
    );

    const hour = now.getHours();
    const items: PetMessageEntry[] = [];

    if (pendingTopLevelTodos.length > 0) {
      const topTitle = pendingTopLevelTodos[0]?.title?.trim();
      items.push({
        text: topTitle
          ? formatTemplate(t.aiPetMsgTodosWithTitle, {
              count: pendingTopLevelTodos.length,
              title: topTitle,
            })
          : formatTemplate(t.aiPetMsgTodosCount, {
              count: pendingTopLevelTodos.length,
            }),
        prompt: t.aiPetPromptTodos,
        state: 'notifying',
      });
    }

    if (todayOccurrences.length > 0) {
      const firstEv = todayOccurrences[0].event;
      items.push({
        text: formatTemplate(t.aiPetMsgEvents, {
          count: todayOccurrences.length,
          title: firstEv.title,
        }),
        prompt: t.aiPetPromptEvents,
        state: 'notifying',
      });
    }

    if (pendingScheduledHabits.length > 0) {
      items.push({
        text: formatTemplate(t.aiPetMsgHabits, {
          count: pendingScheduledHabits.length,
        }),
        prompt: t.aiPetPromptHabits,
        state: 'happy',
      });
    }

    if (hour >= 5 && hour < 11) {
      items.push({
        text: t.aiPetGreetMorning,
        prompt: t.aiPetPromptMorning,
        state: 'happy',
      });
    } else if (hour >= 11 && hour < 14) {
      items.push({
        text: t.aiPetGreetNoon,
        state: 'humming',
      });
    } else if (hour >= 14 && hour < 18) {
      items.push({
        text: t.aiPetGreetAfternoon,
        prompt: t.aiPetPromptAfternoon,
        state: 'playful',
      });
    } else if (hour >= 18 && hour < 23) {
      items.push({
        text: t.aiPetGreetEvening,
        prompt: t.aiPetPromptEvening,
        state: 'curious',
      });
    } else {
      items.push({
        text: t.aiPetGreetNight,
        state: 'drowsy',
      });
    }

    const casualPool: PetMessageEntry[] = [
      { text: t.aiPetCasual1, state: 'curious' },
      { text: t.aiPetCasual2, state: 'playful' },
      { text: t.aiPetCasual3, state: 'humming' },
      { text: t.aiPetCasual4, state: 'happy' },
      { text: t.aiPetCasual5, state: 'celebrate' },
    ];

    return [...items, ...casualPool];
  }, [calendarEvents, calendars, habits, t, todos]);

  const dynamicMessagesRef = useRef(dynamicMessages);
  useEffect(() => {
    dynamicMessagesRef.current = dynamicMessages;
  }, [dynamicMessages]);

  useEffect(() => {
    const host = botMountRef.current;
    if (!host) return;

    const bot = createGrokBot(host, {
      size: BOT_VIEWBOX_SIZE,
      zoomMul: 1.05,
      state: 'idle',
      seed: 42,
      follow: false,
      reducedMotion,
      theme: buildBotTheme(petColor),
      glow: null,
      recipesUrl: './static/grok-recipes.json',
    });
    void bot.ready.then(() => {
      const svg = bot.el;
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
      }
    });
    botRef.current = bot;

    return () => {
      bot.destroy();
      botRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  useEffect(() => {
    botRef.current?.setTheme(buildBotTheme(petColor));
  }, [petColor]);

  useEffect(() => {
    const bot = botRef.current;
    if (bot) {
      bot.setResting(!visible);
      if (!visible) {
        bot.setFollow(false);
        bot.setGaze(null);
      }
    }
    if (!visible) {
      engagedRef.current = false;
      menuHoverRef.current = false;
      setEngaged(false);
      setMenuHover(false);
      setSizeEditorOpen(false);
      setColorEditorOpen(false);
      setDanmakuList([]);
      for (const timer of danmakuTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      danmakuTimersRef.current.clear();
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      if (!visibleRef.current || document.hidden || suppressedRef.current) return;
      const pool = dynamicMessagesRef.current;
      if (pool.length > 0) {
        const first = pool[0];
        pushDanmaku(first.text, first.prompt, 5200);
        botRef.current?.poke('nod');
      }
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [pushDanmaku, visible]);

  useEffect(() => {
    if (!visible) return;
    let timerId = 0;

    const scheduleNext = () => {
      const delay = 15000 + Math.random() * 11000;
      timerId = window.setTimeout(() => {
        if (
          visibleRef.current &&
          !document.hidden &&
          !suppressedRef.current &&
          !draggingRef.current &&
          !engagedRef.current
        ) {
          const pool = dynamicMessagesRef.current;
          if (pool.length > 0) {
            let idx = Math.floor(Math.random() * pool.length);
            if (pool.length > 1 && idx === lastSpokenIndexRef.current) {
              idx = (idx + 1) % pool.length;
            }
            lastSpokenIndexRef.current = idx;
            const chosen = pool[idx];
            pushDanmaku(chosen.text, chosen.prompt, 5800);
            if (chosen.state) {
              botRef.current?.setState(chosen.state);
            }
            botRef.current?.blink();
          }
        }
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => window.clearTimeout(timerId);
  }, [pushDanmaku, visible]);

  useEffect(() => {
    if (!visible) return;

    const handlePointerMove = (ev: PointerEvent) => {
      if (draggingRef.current || suppressedRef.current) return;
      const m = motionRef.current;
      const curSize = petSizeRef.current;
      const enterRadius = Math.max(126, curSize * 1.48);
      const leaveRadius = Math.max(176, curSize * 2.05);
      const cx = m.x + curSize / 2;
      const cy = m.y + curSize / 2;
      const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy);

      if (!engagedRef.current && dist <= enterRadius) {
        engagedRef.current = true;
        setEngaged(true);
        const bot = botRef.current;
        if (bot) {
          bot.setFollow(true);
          bot.setState('curious');
          bot.poke('nod');
        }
      } else if (
        engagedRef.current &&
        !menuHoverRef.current &&
        dist > leaveRadius
      ) {
        engagedRef.current = false;
        setEngaged(false);
        const bot = botRef.current;
        if (bot) {
          bot.setFollow(false);
          bot.setGaze(null);
          bot.setState('idle');
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [visible]);

  useEffect(() => {
    const handleResize = () => {
      const bounds = getSafeBounds(petSizeRef.current);
      const m = motionRef.current;
      m.x = clamp(m.x, bounds.minX, bounds.maxX);
      m.y = clamp(m.y, bounds.minY, bounds.maxY);
      m.targetX = clamp(m.targetX, bounds.minX, bounds.maxX);
      m.targetY = clamp(m.targetY, bounds.minY, bounds.maxY);
      wakePhysicsRef.current?.();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!visible) {
      wakePhysicsRef.current = null;
      return;
    }

    let rafId = 0;
    let running = false;
    let lastTime = performance.now();

    const syncAnchorPosition = (x: number, y: number, bobY: number, tilt: number) => {
      const anchor = anchorRef.current;
      if (anchor) {
        anchor.style.transform = `translate3d(${x.toFixed(2)}px, ${(y + bobY).toFixed(2)}px, 0)`;
      }
      const tiltEl = bodyTiltRef.current;
      if (tiltEl) {
        tiltEl.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
      }
      const shadowEl = shadowRef.current;
      if (shadowEl) {
        const scale = 1 - bobY * 0.015;
        shadowEl.style.transform = `translateX(-50%) scale(${scale.toFixed(3)})`;
      }
    };

    const updatePopupPlacement = (x: number, y: number) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const curSize = petSizeRef.current;
      const nextDock = y + curSize > vh - 136 ? 'above' : 'below';
      const nextDanmaku = y < 92 ? 'below' : 'above';
      const nextAlign = x < 148 ? 'left' : x > vw - curSize - 148 ? 'right' : 'center';
      setDockSide((prev) => (prev === nextDock ? prev : nextDock));
      setDanmakuSide((prev) => (prev === nextDanmaku ? prev : nextDanmaku));
      setHorizontalAlign((prev) => (prev === nextAlign ? prev : nextAlign));
    };

    const stopLoop = () => {
      running = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden || !visibleRef.current) {
        running = false;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const m = motionRef.current;
      const curSize = petSizeRef.current;
      const isEngaged = engagedRef.current || menuHoverRef.current;
      const isDragging = draggingRef.current;
      const isPaused = roamPausedRef.current;

      if (isDragging) {
        running = false;
        return;
      }

      if (reducedMotion) {
        m.vx = 0;
        m.vy = 0;
        m.tiltDeg = 0;
        syncAnchorPosition(m.x, m.y, 0, 0);
        updatePopupPlacement(m.x, m.y);
        running = false;
        return;
      }

      if (isEngaged || isPaused) {
        const damp = Math.exp(-9 * dt);
        m.vx *= damp;
        m.vy *= damp;
        const bounds = getSafeBounds(curSize);
        m.x = clamp(m.x + m.vx * dt, bounds.minX, bounds.maxX);
        m.y = clamp(m.y + m.vy * dt, bounds.minY, bounds.maxY);
        m.tiltDeg *= Math.exp(-10 * dt);

        if (isPaused && !isEngaged) {
          const bobDecay = Math.sin(m.bobPhase) * Math.exp(-8 * dt);
          if (
            Math.hypot(m.vx, m.vy) < 0.4 &&
            Math.abs(m.tiltDeg) < 0.08 &&
            Math.abs(bobDecay) < 0.06
          ) {
            m.vx = 0;
            m.vy = 0;
            m.tiltDeg = 0;
            m.bobPhase = 0;
            syncAnchorPosition(m.x, m.y, 0, 0);
            updatePopupPlacement(m.x, m.y);
            running = false;
            return;
          }
          m.bobPhase *= Math.exp(-6 * dt);
          syncAnchorPosition(m.x, m.y, Math.sin(m.bobPhase) * 3.2, m.tiltDeg);
          rafId = window.requestAnimationFrame(tick);
          return;
        }
      } else if (m.mode === 'roam') {
        const dx = m.targetX - m.x;
        const dy = m.targetY - m.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 10) {
          m.mode = 'rest';
          m.modeUntil = now + 4500 + Math.random() * 5500;
          m.vx *= 0.4;
          m.vy *= 0.4;
          const hour = new Date().getHours();
          const isLateNight = hour >= 23 || hour < 6;
          const nextState: GrokBotState =
            isLateNight && Math.random() < 0.35
              ? 'sleeping'
              : REST_STATES[Math.floor(Math.random() * REST_STATES.length)];
          botRef.current?.setGaze(null);
          botRef.current?.setState(nextState);
        } else {
          const desiredSpeed = clamp(dist * 0.65, 36, 84);
          const desiredVx = (dx / dist) * desiredSpeed;
          const desiredVy = (dy / dist) * desiredSpeed;
          const steer = 1 - Math.exp(-3.4 * dt);
          m.vx += (desiredVx - m.vx) * steer;
          m.vy += (desiredVy - m.vy) * steer;

          const bounds = getSafeBounds(curSize);
          m.x = clamp(m.x + m.vx * dt, bounds.minX, bounds.maxX);
          m.y = clamp(m.y + m.vy * dt, bounds.minY, bounds.maxY);

          const targetTilt = clamp(m.vx * 0.095, -7.5, 7.5);
          m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-7 * dt));

          const speed = Math.hypot(m.vx, m.vy);
          if (speed > 8) {
            botRef.current?.setGaze([
              clamp(m.vx / 85, -0.75, 0.75),
              clamp(-m.vy / 85, -0.55, 0.55),
            ]);
          }
        }
      } else {
        const damp = Math.exp(-7 * dt);
        m.vx *= damp;
        m.vy *= damp;
        m.tiltDeg *= Math.exp(-8 * dt);

        if (now >= m.modeUntil) {
          const wp = pickRandomWaypoint(m.x, m.y, curSize);
          m.targetX = wp.x;
          m.targetY = wp.y;
          m.mode = 'roam';
          botRef.current?.setState(Math.random() < 0.3 ? 'playful' : 'idle');
        }
      }

      m.bobPhase += dt * (m.mode === 'roam' && !isEngaged && !isPaused ? 3.2 : 1.9);
      const bobY = Math.sin(m.bobPhase) * 3.2;
      syncAnchorPosition(m.x, m.y, bobY, m.tiltDeg);

      if (now - m.lastAlignCheck > 180) {
        m.lastAlignCheck = now;
        updatePopupPlacement(m.x, m.y);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      const m = motionRef.current;
      const bounds = getSafeBounds(petSizeRef.current);
      m.x = clamp(m.x, bounds.minX, bounds.maxX);
      m.y = clamp(m.y, bounds.minY, bounds.maxY);
      updatePopupPlacement(m.x, m.y);
      if (reducedMotion) {
        syncAnchorPosition(m.x, m.y, 0, 0);
        return;
      }
      if (running || document.hidden || !visibleRef.current || draggingRef.current) {
        return;
      }
      running = true;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    wakePhysicsRef.current = wake;
    const initM = motionRef.current;
    syncAnchorPosition(initM.x, initM.y, 0, 0);
    wake();

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        wake();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      wakePhysicsRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopLoop();
    };
  }, [reducedMotion, visible]);

  const handlePetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const m = motionRef.current;
    dragSessionRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: m.x,
      originY: m.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    const dx = e.clientX - session.startClientX;
    const dy = e.clientY - session.startClientY;

    if (!session.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      session.moved = true;
      draggingRef.current = true;
      setDragging(true);
      botRef.current?.setFollow(false);
      botRef.current?.setState('dragging');
    }

    if (session.moved) {
      const bounds = getSafeBounds(petSizeRef.current);
      const nextX = clamp(session.originX + dx, bounds.minX, bounds.maxX);
      const nextY = clamp(session.originY + dy, bounds.minY, bounds.maxY);
      const m = motionRef.current;
      m.x = nextX;
      m.y = nextY;
      m.vx = 0;
      m.vy = 0;
      m.tiltDeg = clamp(dx * 0.04, -10, 10);
      if (anchorRef.current) {
        anchorRef.current.style.transform = `translate3d(${nextX.toFixed(2)}px, ${nextY.toFixed(2)}px, 0)`;
      }
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = `rotate(${m.tiltDeg.toFixed(2)}deg) scale(1.06)`;
      }
    }
  };

  const handlePetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (session.moved) {
      draggingRef.current = false;
      setDragging(false);
      const m = motionRef.current;
      m.mode = 'rest';
      m.modeUntil = performance.now() + 5200;
      m.targetX = m.x;
      m.targetY = m.y;
      updateSettings({
        aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
      });
      botRef.current?.setState('happy');
      botRef.current?.poke('bounce');
      const landingLines = [t.aiPetLanding1, t.aiPetLanding2, t.aiPetLanding3];
      pushDanmaku(
        landingLines[Math.floor(Math.random() * landingLines.length)],
        undefined,
        3600
      );
      wakePhysicsRef.current?.();
      return;
    }

    botRef.current?.poke('nod');
    onOpenAssistant();
  };

  const handlePetPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (session.moved) {
      draggingRef.current = false;
      setDragging(false);
      motionRef.current.tiltDeg = 0;
      if (bodyTiltRef.current) {
        bodyTiltRef.current.style.transform = 'rotate(0deg)';
      }
      botRef.current?.setState('idle');
      wakePhysicsRef.current?.();
    }
  };

  const handlePetContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggingRef.current || suppressedRef.current) return;
    engagedRef.current = true;
    setEngaged(true);
    const bot = botRef.current;
    if (bot) {
      bot.setFollow(true);
      bot.setState('curious');
      bot.poke('nod');
    }
  };

  const handlePoke = useCallback(() => {
    const kind = POKE_KINDS[Math.floor(Math.random() * POKE_KINDS.length)];
    botRef.current?.setState(kind === 'spin' ? 'excited' : 'happy');
    botRef.current?.poke(kind, 1);
    const lines = [t.aiPetPoke1, t.aiPetPoke2, t.aiPetPoke3];
    pushDanmaku(lines[Math.floor(Math.random() * lines.length)], undefined, 3800);
  }, [pushDanmaku, t]);

  const handleQuickWallpaper = useCallback(() => {
    botRef.current?.setState('celebrate');
    botRef.current?.poke('bounce');
    onNextWallpaper();
    pushDanmaku(t.aiPetWallpaperChanged, undefined, 3600);
  }, [onNextWallpaper, pushDanmaku, t]);

  const handleQuickTodo = useCallback(() => {
    botRef.current?.poke('nod');
    onOpenAssistant(t.aiPetDraftTodoPrefix, { draftOnly: true });
  }, [onOpenAssistant, t]);

  const handleToggleRoam = useCallback(() => {
    const nextPaused = !roamPausedRef.current;
    const m = motionRef.current;
    updateSettings({
      aiPetRoamPaused: nextPaused,
      aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
    });
    if (nextPaused) {
      botRef.current?.setState('idle');
      pushDanmaku(t.aiPetRoamPausedMsg, undefined, 3400);
    } else {
      m.mode = 'rest';
      m.modeUntil = performance.now() + 900;
      botRef.current?.setState('playful');
      botRef.current?.poke('bounce');
      pushDanmaku(t.aiPetRoamResumedMsg, undefined, 3400);
    }
  }, [pushDanmaku, t, updateSettings]);

  const handleHidePet = useCallback(() => {
    const m = motionRef.current;
    updateSettings({
      aiPetEnabled: false,
      aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
    });
    showToast({
      message: t.aiPetHiddenToast,
      undoLabel: t.undo,
      onUndo: () => updateSettings({ aiPetEnabled: true }),
    });
  }, [showToast, t, updateSettings]);

  const danmakuAlignClass =
    horizontalAlign === 'left'
      ? 'left-0 items-start'
      : horizontalAlign === 'right'
      ? 'right-0 items-end'
      : 'left-1/2 -translate-x-1/2 items-center';

  const showQuickBar =
    visible && !interactionSuppressed && (engaged || menuHover) && !dragging;

  const anySubEditorOpen = sizeEditorOpen || colorEditorOpen;

  const danmakuPositionClass =
    danmakuSide === 'above'
      ? `bottom-full ${
          showQuickBar && dockSide === 'above'
            ? anySubEditorOpen
              ? 'mb-24'
              : 'mb-13'
            : 'mb-2.5'
        }`
      : `top-full ${
          showQuickBar && dockSide === 'below'
            ? anySubEditorOpen
              ? 'mt-24'
              : 'mt-13'
            : 'mt-2.5'
        }`;

  const renderColorEditor = () => {
    const isCustomActive = !AI_PET_PRESET_COLORS.some(
      (c) => c.toLowerCase() === petColor.toLowerCase()
    );
    const ringClass = isDark
      ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1c1e]'
      : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';

    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`flex items-center gap-2 rounded-full border px-3 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.2)] backdrop-blur-2xl ${
          isDark
            ? 'border-white/15 bg-[#1c1c1e]/88 text-white/90'
            : 'border-white/75 bg-white/92 text-[#1d1d1f]'
        }`}
      >
        {AI_PET_PRESET_COLORS.map((color) => {
          const active = petColor.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              onClick={() => updateSettings({ aiPetColor: color })}
              aria-label={color}
              style={{ backgroundColor: color }}
              className={`h-[16px] w-[16px] rounded-full transition-transform active:scale-90 cursor-pointer ${
                active
                  ? ringClass
                  : isDark
                  ? 'ring-1 ring-inset ring-white/25'
                  : 'ring-1 ring-inset ring-black/15'
              }`}
            />
          );
        })}
        <label
          aria-label={t.aiPetColorLabel}
          title={petColor}
          className={`relative flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform active:scale-90 ${
            isCustomActive
              ? ringClass
              : isDark
              ? 'ring-1 ring-white/20'
              : 'ring-1 ring-black/15'
          }`}
          style={{
            background:
              'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
          }}
        >
          {isCustomActive && (
            <span
              aria-hidden="true"
              className="pointer-events-none h-[9px] w-[9px] rounded-full ring-1 ring-white/85 shadow-sm"
              style={{ backgroundColor: petColor }}
            />
          )}
          <input
            type="color"
            value={petColor}
            onChange={(e) =>
              updateSettings({ aiPetColor: normalizeAiPetColor(e.target.value) })
            }
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    );
  };

  const renderSizeEditor = () => (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.2)] backdrop-blur-2xl ${
        isDark
          ? 'border-white/15 bg-[#1c1c1e]/88 text-white/90'
          : 'border-white/75 bg-white/92 text-[#1d1d1f]'
      }`}
    >
      <span className="text-[11px] font-medium whitespace-nowrap opacity-70">
        {t.aiPetSizeLabel}
      </span>
      <div className="w-24">
        <LiquidSlider
          min={AI_PET_MIN_SIZE}
          max={AI_PET_MAX_SIZE}
          step={2}
          value={petSize}
          onChange={(next) =>
            updateSettings({ aiPetSize: clampAiPetSize(next) })
          }
          ariaLabel={t.aiPetSizeLabel}
          dark={isDark}
        />
      </div>
      <span className="w-9 text-right text-[11px] font-semibold tabular-nums">
        {petSize}px
      </span>
    </div>
  );

  return (
    <div
      data-ai-pet-layer="true"
      aria-hidden={!visible}
      className={`pointer-events-none fixed inset-0 z-40 overflow-hidden select-none ${
        visible ? '' : 'hidden'
      }`}
    >
      <div
        ref={anchorRef}
        className="pointer-events-none absolute top-0 left-0 will-change-transform"
        style={{ width: petSize, height: petSize }}
      >
        {danmakuList.length > 0 && (
          <div
            className={`pointer-events-none absolute flex w-max max-w-[248px] flex-col gap-1.5 transition-[margin] duration-150 ${danmakuPositionClass} ${danmakuAlignClass}`}
          >
            {danmakuList.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAssistant(item.prompt);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className={`ai-pet-danmaku pointer-events-auto max-w-[248px] rounded-2xl border px-3 py-1.5 text-left text-[12px] font-medium leading-[1.38] shadow-[0_10px_26px_rgba(0,0,0,0.18)] backdrop-blur-xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer ${
                  isDark
                    ? 'border-white/16 bg-[#1c1c1e]/82 text-white/92 hover:bg-[#2c2c2e]/90'
                    : 'border-white/75 bg-white/86 text-[#1d1d1f] hover:bg-white/96'
                }`}
              >
                <span className="line-clamp-2">{item.text}</span>
              </button>
            ))}
          </div>
        )}

        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-1/2 rounded-full bg-black/28 blur-[5px] transition-opacity duration-200"
          style={{
            width: `${Math.round(petSize * 0.56)}px`,
            height: `${Math.max(8, Math.round(petSize * 0.13))}px`,
            transform: 'translateX(-50%)',
            opacity: dragging ? 0.14 : 0.42,
          }}
        />

        <div
          ref={bodyTiltRef}
          role="button"
          tabIndex={0}
          data-ai-floating-trigger="true"
          aria-label={t.aiWidget}
          title={`${t.aiWidget} (${t.aiAssistantShortcutHint})`}
          onPointerDown={handlePetPointerDown}
          onPointerMove={handlePetPointerMove}
          onPointerUp={handlePetPointerUp}
          onPointerCancel={handlePetPointerCancel}
          onContextMenu={handlePetContextMenu}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenAssistant();
            }
          }}
          className={`pointer-events-auto relative flex h-full w-full items-center justify-center rounded-full outline-none transition-[filter] duration-200 focus-visible:ring-2 focus-visible:ring-[#007aff]/70 ${
            dragging ? 'cursor-grabbing' : 'cursor-pointer'
          }`}
          style={{
            filter: 'drop-shadow(0 10px 20px rgba(15, 23, 42, 0.24))',
          }}
        >
          <div
            ref={botMountRef}
            className="pointer-events-none h-full w-full"
            style={{ width: petSize, height: petSize }}
          />
        </div>

        {showQuickBar && (
          <div
            onPointerEnter={() => setMenuHover(true)}
            onPointerLeave={() => setMenuHover(false)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className={`ai-pet-quickbar pointer-events-auto absolute z-10 flex flex-col gap-1.5 ${
              horizontalAlign === 'left'
                ? 'left-0 items-start'
                : horizontalAlign === 'right'
                ? 'right-0 items-end'
                : 'left-1/2 -translate-x-1/2 items-center'
            } ${
              dockSide === 'above' ? 'bottom-full mb-2.5' : 'top-full mt-2'
            }`}
          >
            {sizeEditorOpen && dockSide === 'above' && renderSizeEditor()}
            {colorEditorOpen && dockSide === 'above' && renderColorEditor()}

            <div
              className={`flex items-center gap-1 rounded-full border p-1 shadow-[0_12px_30px_rgba(0,0,0,0.22)] backdrop-blur-2xl ${
                isDark
                  ? 'border-white/15 bg-[#1c1c1e]/84 text-white/90'
                  : 'border-white/75 bg-white/88 text-[#1d1d1f]'
              }`}
            >
              <button
                type="button"
                onClick={() => onOpenAssistant()}
                title={t.aiPetActionChat}
                className="inline-flex items-center gap-1 rounded-full bg-[#007aff] px-2.5 py-1 text-[11.5px] font-semibold text-white whitespace-nowrap transition hover:brightness-110 active:scale-95 cursor-pointer"
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                <span>{t.aiPetActionChat}</span>
              </button>

              <button
                type="button"
                onClick={handleQuickTodo}
                title={t.aiPetActionTodo}
                aria-label={t.aiPetActionTodo}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <ListTodo className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleQuickWallpaper}
                title={t.aiPetActionWallpaper}
                aria-label={t.aiPetActionWallpaper}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Image className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handlePoke}
                title={t.aiPetActionPoke}
                aria-label={t.aiPetActionPoke}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#ff9f0a]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setColorEditorOpen((v) => !v);
                  setSizeEditorOpen(false);
                }}
                title={t.aiPetActionColor}
                aria-label={t.aiPetActionColor}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  colorEditorOpen
                    ? 'bg-[#007aff]/18 text-[#007aff]'
                    : isDark
                    ? 'hover:bg-white/12 text-white/82'
                    : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSizeEditorOpen((v) => !v);
                  setColorEditorOpen(false);
                }}
                title={t.aiPetActionResize}
                aria-label={t.aiPetActionResize}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  sizeEditorOpen
                    ? 'bg-[#007aff]/18 text-[#007aff]'
                    : isDark
                    ? 'hover:bg-white/12 text-white/82'
                    : 'hover:bg-black/6 text-[#1d1d1f]/80'
                }`}
              >
                <Scaling className="h-3.5 w-3.5" />
              </button>

              {!reducedMotion && (
                <button
                  type="button"
                  onClick={handleToggleRoam}
                  title={roamPaused ? t.aiPetActionResume : t.aiPetActionPause}
                  aria-label={roamPaused ? t.aiPetActionResume : t.aiPetActionPause}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                    isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
                  }`}
                >
                  {roamPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
              )}

              <button
                type="button"
                onClick={handleHidePet}
                title={t.aiPetActionHide}
                aria-label={t.aiPetActionHide}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
                  isDark
                    ? 'hover:bg-white/12 text-white/55 hover:text-white/90'
                    : 'hover:bg-black/6 text-[#1d1d1f]/50 hover:text-[#1d1d1f]/90'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            </div>

            {sizeEditorOpen && dockSide === 'below' && renderSizeEditor()}
            {colorEditorOpen && dockSide === 'below' && renderColorEditor()}
          </div>
        )}
      </div>
    </div>
  );
};
