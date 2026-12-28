import { useEffect, useRef } from 'react';
import type {
  GrokBotInstance,
  GrokBotState,
} from '../../../engine/grokBotEngine';
import type { LocaleMessages } from '../../../i18n';
import type { AppSettings } from '../../../types';
import {
  resolvePetCircadianProfile,
  type PetEmotion,
  type PetLifeState,
} from './petLife';
import type {
  PetMotionState,
  PetPointerState,
  PetSpeakOptions,
} from './petRuntimeTypes';
import {
  APPROACH_COOLDOWN_MS,
  MORPH_PLAY_STATES,
  NOTICE_MIN_RADIUS,
  REST_STATES,
  buildRestGlanceScript,
  clamp,
  computePetQuickMenuLayout,
  easeInOutSine,
  getSafeBounds,
  isSamePetQuickMenuLayout,
  pickEdgePeekTarget,
  pickOne,
  pickRandomWaypoint,
  type PetQuickMenuLayout,
  type PetSleepDepth,
  type RestMoodStage,
} from './petTypesAndUtils';

export interface UsePetPhysicsLoopParams {
  visible: boolean;
  reducedMotion: boolean;
  tRef: React.RefObject<LocaleMessages>;
  petSizeRef: React.RefObject<number>;
  visibleRef: React.RefObject<boolean>;
  draggingRef: React.RefObject<boolean>;
  engagedRef: React.RefObject<boolean>;
  menuHoverRef: React.RefObject<boolean>;
  roamPausedRef: React.RefObject<boolean>;
  anchorRef: React.RefObject<HTMLDivElement | null>;
  bodyTiltRef: React.RefObject<HTMLDivElement | null>;
  shadowRef: React.RefObject<HTMLDivElement | null>;
  botRef: React.RefObject<GrokBotInstance | null>;
  wakePhysicsRef: React.RefObject<(() => void) | null>;
  motionRef: React.RefObject<PetMotionState>;
  pointerRef: React.RefObject<PetPointerState>;
  lifeStateRef: React.RefObject<PetLifeState>;
  emotionRef: React.RefObject<PetEmotion>;
  inTypingFlowRef: React.RefObject<boolean>;
  lastUserActivityRef: React.RefObject<number>;
  setMenuLayout: React.Dispatch<React.SetStateAction<PetQuickMenuLayout>>;
  setSlingshotFlying: React.Dispatch<React.SetStateAction<boolean>>;
  emitAmbientBurst: (kind: 'heart' | 'star' | 'note') => void;
  pickFreshLine: (
    lines: readonly string[],
    vars?: Record<string, string | number>
  ) => string;
  speakWithPresence: (rawText: string, opts?: PetSpeakOptions) => void;
  syncRestMoodStage: (stage: RestMoodStage, depth?: PetSleepDepth) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
}

export function usePetPhysicsLoop({
  visible,
  reducedMotion,
  tRef,
  petSizeRef,
  visibleRef,
  draggingRef,
  engagedRef,
  menuHoverRef,
  roamPausedRef,
  anchorRef,
  bodyTiltRef,
  shadowRef,
  botRef,
  wakePhysicsRef,
  motionRef,
  pointerRef,
  lifeStateRef,
  emotionRef,
  inTypingFlowRef,
  lastUserActivityRef,
  setMenuLayout,
  setSlingshotFlying,
  emitAmbientBurst,
  pickFreshLine,
  speakWithPresence,
  syncRestMoodStage,
  updateSettings,
}: UsePetPhysicsLoopParams) {
  const emitAmbientBurstRef = useRef(emitAmbientBurst);
  useEffect(() => {
    emitAmbientBurstRef.current = emitAmbientBurst;
  }, [emitAmbientBurst]);

  useEffect(() => {
    if (!visible) {
      wakePhysicsRef.current = null;
      return;
    }

    let rafId = 0;
    let running = false;
    let lastTime = performance.now();

    const syncAnchorPosition = (
      x: number,
      y: number,
      bobY: number,
      tilt: number,
      scaleX: number,
      scaleY: number
    ) => {
      const anchor = anchorRef.current;
      if (anchor) {
        anchor.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      const tiltEl = bodyTiltRef.current;
      if (tiltEl) {
        tiltEl.style.transform = `translate3d(0, ${bobY.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      }
      const shadowEl = shadowRef.current;
      if (shadowEl) {
        const lift = Math.max(0, -bobY);
        const shadowScale = clamp(1.02 - lift * 0.015 + Math.max(0, bobY) * 0.012, 0.52, 1.14);
        const shadowOpacity = draggingRef.current
          ? 0.14
          : clamp(0.42 - lift * 0.0085, 0.16, 0.46);
        shadowEl.style.transform = `translateX(-50%) scale(${shadowScale.toFixed(3)})`;
        shadowEl.style.opacity = shadowOpacity.toFixed(3);
      }
    };

    const isPointerClaimingGaze = (
      now: number,
      m: PetMotionState,
      curSize: number
    ): boolean => {
      const p = pointerRef.current;
      if (!p.active || now - p.lastMoveAt >= 3200 || m.restMood === 'sleeping') {
        return false;
      }
      const noticeRadius = Math.max(NOTICE_MIN_RADIUS, curSize * 4.2);
      return (
        Math.hypot(p.x - (m.x + curSize / 2), p.y - (m.y + curSize / 2)) <= noticeRadius
      );
    };

    const stepSquashSpring = (m: PetMotionState, dt: number) => {
      const stiffness = 185;
      const damping = 16;
      const ax = (1 - m.scaleX) * stiffness - m.vScaleX * damping;
      const ay = (1 - m.scaleY) * stiffness - m.vScaleY * damping;
      m.vScaleX += ax * dt;
      m.vScaleY += ay * dt;
      m.scaleX = clamp(m.scaleX + m.vScaleX * dt, 0.78, 1.24);
      m.scaleY = clamp(m.scaleY + m.vScaleY * dt, 0.78, 1.24);
    };

    const enterRest = (
      m: PetMotionState,
      now: number,
      durationMs: number,
      nextState?: GrokBotState,
      withLandingBounce = true
    ) => {
      m.mode = 'rest';
      m.modeStart = now;
      m.modeUntil = now + durationMs;
      m.vx = 0;
      m.vy = 0;
      m.lastHopIndex = -1;
      m.restGlances = buildRestGlanceScript(now, durationMs);
      if (withLandingBounce) {
        m.scaleX = 1.11;
        m.scaleY = 0.89;
        m.vScaleX = 0;
        m.vScaleY = 0;
      }
      const circadian = resolvePetCircadianProfile(new Date());
      const chosenState: GrokBotState =
        nextState ??
        (m.restMood === 'drowsy'
          ? 'drowsy'
          : m.restMood === 'bored'
          ? Math.random() < 0.65
            ? 'bored'
            : 'humming'
          : circadian.allowAutoDeepSleep && Math.random() < 0.28
          ? 'sleeping'
          : pickOne(REST_STATES));
      if (chosenState === 'sleeping') {
        syncRestMoodStage(
          'sleeping',
          circadian.allowAutoDeepSleep && lifeStateRef.current.energy < 42
            ? 'deep-sleep'
            : 'light-nap'
        );
        m.restGlances = [];
      }
      m.morphPlayUntil = 0;
      botRef.current?.setState(chosenState);
      if (chosenState === 'sleeping') {
        botRef.current?.setGaze(null);
      }
    };

    const startNextRoamScript = (
      m: PetMotionState,
      now: number,
      curSize: number
    ) => {
      if (inTypingFlowRef.current) {
        enterRest(
          m,
          now,
          9000 + Math.random() * 4000,
          Math.random() < 0.5 ? 'reading' : 'working',
          false
        );
        return;
      }

      // 失落/小脾气时收起跳跃撒欢，保留真实低落情绪
      if (emotionRef.current === 'down' || emotionRef.current === 'grumpy') {
        enterRest(
          m,
          now,
          8200 + Math.random() * 3800,
          emotionRef.current === 'grumpy' ? 'angry' : 'sad',
          false
        );
        return;
      }

      // 疲惫时收起蹦跳与绕圈，优先原地休息或慢速短距滑行
      if (emotionRef.current === 'tired') {
        if (Math.random() < 0.7) {
          enterRest(m, now, 9000 + Math.random() * 4000, 'drowsy', false);
          return;
        }
        const bounds = getSafeBounds(curSize);
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const tx = clamp(m.x + (wp.x - m.x) * 0.3, bounds.minX, bounds.maxX);
        const ty = clamp(m.y + (wp.y - m.y) * 0.3, bounds.minY, bounds.maxY);
        m.mode = 'arc-glide';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = tx;
        m.targetY = ty;
        m.moveDuration = 3100 + Math.random() * 1100;
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * 10;
        m.peekSide = null;
        botRef.current?.setState('drowsy');
        return;
      }

      // 无聊/犯困时收起蹦跳欲，维持符合生物精力弧线的慵懒节奏
      if (m.restMood === 'drowsy') {
        enterRest(m, now, 9500 + Math.random() * 4000, 'drowsy', false);
        return;
      }
      if (m.restMood === 'bored') {
        if (Math.random() < 0.55) {
          enterRest(m, now, 7200 + Math.random() * 4000, 'bored', false);
          return;
        }
        const bounds = getSafeBounds(curSize);
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const tx = clamp(m.x + (wp.x - m.x) * 0.35, bounds.minX, bounds.maxX);
        const ty = clamp(m.y + (wp.y - m.y) * 0.35, bounds.minY, bounds.maxY);
        m.mode = 'arc-glide';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = tx;
        m.targetY = ty;
        m.moveDuration = 2200 + Math.random() * 900;
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * 14;
        m.peekSide = null;
        botRef.current?.setState('bored');
        return;
      }

      const bounds = getSafeBounds(curSize);
      const p = pointerRef.current;
      const cx = m.x + curSize / 2;
      const cy = m.y + curSize / 2;
      const pointerDist = p.active ? Math.hypot(p.x - cx, p.y - cy) : Infinity;
      const pointerRecent = p.active && now - p.lastMoveAt < 14000;

      // 活泼粘人或饥饿讨食：优先考虑中远距离主动悄悄凑近鼠标（不挡光标点击）
      const approachChance = emotionRef.current === 'hungry' ? 0.85 : 0.62;
      if (
        pointerRecent &&
        pointerDist > 175 &&
        pointerDist < 560 &&
        now - p.lastApproachAt > APPROACH_COOLDOWN_MS &&
        Math.random() < approachChance
      ) {
        const stopDist = Math.max(146, curSize * 1.72);
        const stepRatio = clamp((pointerDist - stopDist) / pointerDist, 0.28, 0.78);
        const tx = clamp(m.x + (p.x - cx) * stepRatio, bounds.minX, bounds.maxX);
        const ty = clamp(m.y + (p.y - cy) * stepRatio, bounds.minY, bounds.maxY);
        if (Math.hypot(tx - m.x, ty - m.y) > 42) {
          p.lastApproachAt = now;
          m.mode = 'peek-cursor';
          m.modeStart = now;
          m.startX = m.x;
          m.startY = m.y;
          m.targetX = tx;
          m.targetY = ty;
          const dist = Math.hypot(tx - m.x, ty - m.y);
          m.moveDuration = clamp(dist * 9.8, 1050, 2000);
          m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 22);
          m.peekSide = null;
          m.morphPlayUntil = 0;
          m.scaleX = 0.93;
          m.scaleY = 1.08;
          botRef.current?.setState('curious');
          botRef.current?.poke('nod');
          return;
        }
      }

      if (emotionRef.current === 'hungry') {
        enterRest(m, now, 6800 + Math.random() * 3200, 'curious', false);
        return;
      }

      const roll = Math.random();
      if (roll < 0.22) {
        // 原地自得其乐：短时演示现成 morph 灵动形态（bouncing / orbit / radar / writing）
        const playPool: readonly GrokBotState[] = [...MORPH_PLAY_STATES, 'writing', 'humming'];
        const playState = pickOne(playPool);
        const playDur = 2100 + Math.random() * 750;
        m.mode = 'rest';
        m.modeStart = now;
        m.modeUntil = now + 5400 + Math.random() * 3200;
        m.morphPlayUntil = now + playDur;
        m.peekSide = null;
        m.restGlances = [];
        m.scaleX = 0.92;
        m.scaleY = 1.09;
        botRef.current?.setState(playState);
        if (playState === 'bouncing') {
          botRef.current?.poke('bounce');
        } else if (playState === 'humming') {
          emitAmbientBurstRef.current('note');
        }
        return;
      }
      if (roll < 0.48) {
        // 轻快小跳步
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const dist = Math.hypot(wp.x - m.x, wp.y - m.y);
        m.mode = 'hop-walk';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = wp.x;
        m.targetY = wp.y;
        m.hopCount = clamp(Math.round(dist / 92), 3, 6);
        m.hopHeight = 14 + Math.random() * 10;
        m.moveDuration = m.hopCount * (440 + Math.random() * 90);
        m.lastHopIndex = -1;
        m.peekSide = null;
        m.morphPlayUntil = 0;
        m.scaleX = 0.91;
        m.scaleY = 1.1;
        botRef.current?.setState(Math.random() < 0.5 ? 'playful' : 'happy');
        botRef.current?.poke('bounce');
        if (Math.random() < 0.18) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.roamPlay), {
            durationMs: 3600,
            scene: 'selfAction',
          });
        }
      } else if (roll < 0.72) {
        // 弧线滑翔巡游
        const wp = pickRandomWaypoint(m.x, m.y, curSize);
        const dist = Math.hypot(wp.x - m.x, wp.y - m.y);
        m.mode = 'arc-glide';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = wp.x;
        m.targetY = wp.y;
        m.moveDuration = clamp(dist * 9.8, 1500, 3200);
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 34);
        m.peekSide = null;
        m.morphPlayUntil = 0;
        m.scaleX = 0.94;
        m.scaleY = 1.07;
        botRef.current?.setState(Math.random() < 0.45 ? 'humming' : 'playful');
        botRef.current?.blink();
      } else if (roll < 0.87) {
        // 靠边探头张望
        const edge = pickEdgePeekTarget(curSize);
        const dist = Math.hypot(edge.x - m.x, edge.y - m.y);
        m.mode = 'edge-peek';
        m.modeStart = now;
        m.startX = m.x;
        m.startY = m.y;
        m.targetX = edge.x;
        m.targetY = edge.y;
        m.moveDuration = clamp(dist * 9.5, 1300, 2900);
        m.arcAmp = (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 24);
        m.peekSide = edge.side;
        m.morphPlayUntil = 0;
        m.scaleX = 0.94;
        m.scaleY = 1.06;
        botRef.current?.setState('curious');
      } else {
        // 原地撒欢绕小圈
        const rx = 24 + Math.random() * 18;
        const ry = 16 + Math.random() * 12;
        m.orbitCenterX = clamp(m.x, bounds.minX + rx, bounds.maxX - rx);
        m.orbitCenterY = clamp(m.y, bounds.minY + ry, bounds.maxY - ry);
        m.orbitRx = rx;
        m.orbitRy = ry;
        m.orbitDir = Math.random() < 0.5 ? 1 : -1;
        m.orbitTurns = Math.random() < 0.55 ? 1 : 1.5;
        m.mode = 'orbit-play';
        m.modeStart = now;
        m.moveDuration = 1900 + Math.random() * 750;
        m.peekSide = null;
        m.morphPlayUntil = 0;
        m.scaleX = 0.9;
        m.scaleY = 1.12;
        botRef.current?.setState(Math.random() < 0.5 ? 'excited' : 'laughing');
        botRef.current?.poke('spin', 1);
        if (Math.random() < 0.24) {
          speakWithPresence(pickFreshLine(tRef.current.aiPetLines.roamPlay), {
            durationMs: 3600,
            scene: 'selfAction',
          });
        }
      }
    };

    const updatePopupPlacement = (x: number, y: number) => {
      const nextLayout = computePetQuickMenuLayout({
        x,
        y,
        petSize: petSizeRef.current,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        reducedMotion,
      });
      setMenuLayout((prev) =>
        isSamePetQuickMenuLayout(prev, nextLayout) ? prev : nextLayout
      );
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
      const bounds = getSafeBounds(curSize);

      if (isDragging) {
        running = false;
        return;
      }

      if (reducedMotion) {
        m.vx = 0;
        m.vy = 0;
        m.tiltDeg = 0;
        m.scaleX = 1;
        m.scaleY = 1;
        m.vScaleX = 0;
        m.vScaleY = 0;
        syncAnchorPosition(m.x, m.y, 0, 0, 1, 1);
        updatePopupPlacement(m.x, m.y);
        running = false;
        return;
      }

      stepSquashSpring(m, dt);
      let extraBobY = 0;

      if ((isEngaged || isPaused) && !m.isSlingshotFlight) {
        const damp = Math.exp(-8.5 * dt);
        m.vx *= damp;
        m.vy *= damp;
        let nextX = m.x + m.vx * dt;
        let nextY = m.y + m.vy * dt;
        if (nextX < bounds.minX || nextX > bounds.maxX) {
          nextX = clamp(nextX, bounds.minX, bounds.maxX);
          m.vx *= -0.45;
          m.scaleX = 0.89;
          m.scaleY = 1.1;
        }
        if (nextY < bounds.minY || nextY > bounds.maxY) {
          nextY = clamp(nextY, bounds.minY, bounds.maxY);
          m.vy *= -0.45;
          m.scaleX = 1.1;
          m.scaleY = 0.89;
        }
        m.x = nextX;
        m.y = nextY;
        m.tiltDeg *= Math.exp(-10 * dt);

        if (m.pendingPersistAfterSlide && Math.hypot(m.vx, m.vy) < 4) {
          m.pendingPersistAfterSlide = false;
          updateSettings({
            aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
          });
        }

        if (isPaused && !isEngaged) {
          const bobDecay = Math.sin(m.bobPhase) * Math.exp(-8 * dt);
          const scaleSettled =
            Math.abs(m.scaleX - 1) < 0.004 &&
            Math.abs(m.scaleY - 1) < 0.004 &&
            Math.hypot(m.vScaleX, m.vScaleY) < 0.02;
          if (
            Math.hypot(m.vx, m.vy) < 0.4 &&
            Math.abs(m.tiltDeg) < 0.08 &&
            Math.abs(bobDecay) < 0.06 &&
            scaleSettled
          ) {
            m.vx = 0;
            m.vy = 0;
            m.tiltDeg = 0;
            m.bobPhase = 0;
            m.scaleX = 1;
            m.scaleY = 1;
            m.vScaleX = 0;
            m.vScaleY = 0;
            syncAnchorPosition(m.x, m.y, 0, 0, 1, 1);
            updatePopupPlacement(m.x, m.y);
            running = false;
            return;
          }
          m.bobPhase *= Math.exp(-6 * dt);
          syncAnchorPosition(
            m.x,
            m.y,
            Math.sin(m.bobPhase) * 3.2,
            m.tiltDeg,
            m.scaleX,
            m.scaleY
          );
          rafId = window.requestAnimationFrame(tick);
          return;
        }
      } else if (
        m.mode === 'arc-glide' ||
        m.mode === 'edge-peek' ||
        m.mode === 'peek-cursor'
      ) {
        const u = clamp((now - m.modeStart) / Math.max(400, m.moveDuration), 0, 1);
        const eased = easeInOutSine(u);
        const dx = m.targetX - m.startX;
        const dy = m.targetY - m.startY;
        const len = Math.max(1, Math.hypot(dx, dy));
        const perpX = -dy / len;
        const perpY = dx / len;
        const arcOffset = Math.sin(Math.PI * u) * m.arcAmp;
        const nextX = clamp(m.startX + dx * eased + perpX * arcOffset, bounds.minX, bounds.maxX);
        const nextY = clamp(m.startY + dy * eased + perpY * arcOffset, bounds.minY, bounds.maxY);

        m.vx = clamp((nextX - m.x) / dt, -260, 260);
        m.vy = clamp((nextY - m.y) / dt, -260, 260);
        m.x = nextX;
        m.y = nextY;

        const targetTilt = clamp(m.vx * 0.065, -9.5, 9.5);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-9 * dt));

        const speed = Math.hypot(m.vx, m.vy);
        if (speed > 10 && !isPointerClaimingGaze(now, m, curSize)) {
          botRef.current?.setGaze([
            clamp(m.vx / 110, -0.82, 0.82),
            clamp(-m.vy / 110, -0.58, 0.58),
          ]);
        }

        if (u >= 1) {
          if (m.mode === 'edge-peek') {
            const lookInward: [number, number] = [m.peekSide === 'left' ? 0.78 : -0.78, 0.08];
            enterRest(m, now, 5400 + Math.random() * 3400, 'curious', true);
            if (!isPointerClaimingGaze(now, m, curSize)) {
              botRef.current?.setGaze(lookInward);
            }
            botRef.current?.poke('nod');
            if (Math.random() < 0.28) {
              speakWithPresence(pickFreshLine(tRef.current.aiPetLines.roamPeek), {
                durationMs: 4000,
                scene: 'selfAction',
              });
            }
          } else if (m.mode === 'peek-cursor') {
            enterRest(m, now, 5200 + Math.random() * 3000, 'happy', true);
            const p = pointerRef.current;
            const span = Math.max(curSize * 1.9, 120);
            botRef.current?.setGaze([
              clamp((p.x - (m.x + curSize / 2)) / span, -0.88, 0.88),
              clamp(-(p.y - (m.y + curSize / 2)) / span, -0.72, 0.72),
            ]);
            botRef.current?.poke('nod');
            botRef.current?.blink();
            if (Math.random() < 0.36) {
              speakWithPresence(pickFreshLine(tRef.current.aiPetLines.approach), {
                durationMs: 4000,
                scene: 'selfAction',
              });
            }
          } else {
            enterRest(m, now, 5200 + Math.random() * 4600, undefined, true);
          }
        }
      } else if (m.mode === 'hop-walk') {
        const u = clamp((now - m.modeStart) / Math.max(600, m.moveDuration), 0, 1);
        const hopProgress = u * m.hopCount;
        const hopIdx = Math.min(m.hopCount - 1, Math.floor(hopProgress));
        const h = hopProgress - hopIdx;

        if (hopIdx !== m.lastHopIndex) {
          m.lastHopIndex = hopIdx;
          if (hopIdx > 0) {
            m.scaleX = 1.13;
            m.scaleY = 0.87;
            m.vScaleX = 0;
            m.vScaleY = 0;
          } else {
            m.scaleX = 0.91;
            m.scaleY = 1.1;
            m.vScaleX = 0;
            m.vScaleY = 0;
          }
        }

        const stepU = (hopIdx + easeInOutSine(h)) / m.hopCount;
        const nextX = clamp(
          m.startX + (m.targetX - m.startX) * stepU,
          bounds.minX,
          bounds.maxX
        );
        const nextY = clamp(
          m.startY + (m.targetY - m.startY) * stepU,
          bounds.minY,
          bounds.maxY
        );
        m.vx = clamp((nextX - m.x) / dt, -260, 260);
        m.vy = clamp((nextY - m.y) / dt, -260, 260);
        m.x = nextX;
        m.y = nextY;

        extraBobY = -Math.sin(Math.PI * h) * m.hopHeight;
        const targetTilt = clamp(m.vx * 0.08 + Math.cos(Math.PI * h) * 3.5, -11, 11);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));

        if (!isPointerClaimingGaze(now, m, curSize)) {
          botRef.current?.setGaze([
            clamp((m.targetX - m.x) / 140, -0.82, 0.82),
            clamp(-(m.targetY - m.y) / 140 + Math.sin(Math.PI * h) * 0.25, -0.6, 0.65),
          ]);
        }

        if (u >= 1) {
          enterRest(m, now, 5200 + Math.random() * 4200, 'happy', true);
          botRef.current?.poke('nod');
        }
      } else if (m.mode === 'orbit-play') {
        const u = clamp((now - m.modeStart) / Math.max(800, m.moveDuration), 0, 1);
        const eased = easeInOutSine(u);
        const angle = eased * Math.PI * 2 * m.orbitTurns * m.orbitDir;
        const env = Math.sin(Math.PI * u);
        const nextX = clamp(
          m.orbitCenterX + Math.sin(angle) * m.orbitRx * env,
          bounds.minX,
          bounds.maxX
        );
        const nextY = clamp(
          m.orbitCenterY + (1 - Math.cos(angle)) * m.orbitRy * 0.65 * env,
          bounds.minY,
          bounds.maxY
        );
        m.vx = clamp((nextX - m.x) / dt, -260, 260);
        m.vy = clamp((nextY - m.y) / dt, -260, 260);
        m.x = nextX;
        m.y = nextY;
        const targetTilt = clamp(m.vx * 0.09, -12, 12);
        m.tiltDeg += (targetTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));

        if (!isPointerClaimingGaze(now, m, curSize)) {
          botRef.current?.setGaze([
            clamp(m.vx / 95, -0.85, 0.85),
            clamp(-m.vy / 95, -0.6, 0.6),
          ]);
        }

        if (u >= 1) {
          enterRest(m, now, 5000 + Math.random() * 3600, 'proud', true);
          botRef.current?.poke('bounce');
        }
      } else {
        // rest 阶段：处理惯性滑行、张望微剧本与空闲犯困演变
        const isSlingshot = m.isSlingshotFlight;
        const damp = Math.exp((isSlingshot ? -1.15 : -7.2) * dt);
        const bounceFactor = isSlingshot ? -0.92 : -0.45;
        const stopSpeed = isSlingshot ? 28 : 0.5;
        m.vx *= damp;
        m.vy *= damp;
        const curSpeed = Math.hypot(m.vx, m.vy);
        if (curSpeed > stopSpeed) {
          let nextX = m.x + m.vx * dt;
          let nextY = m.y + m.vy * dt;
          if (nextX < bounds.minX || nextX > bounds.maxX) {
            nextX = clamp(nextX, bounds.minX, bounds.maxX);
            m.vx *= bounceFactor;
            m.scaleX = isSlingshot ? 0.76 : 0.89;
            m.scaleY = isSlingshot ? 1.24 : 1.1;
            if (isSlingshot) {
              botRef.current?.poke('bounce');
            }
          }
          if (nextY < bounds.minY || nextY > bounds.maxY) {
            nextY = clamp(nextY, bounds.minY, bounds.maxY);
            m.vy *= bounceFactor;
            m.scaleX = isSlingshot ? 1.24 : 1.1;
            m.scaleY = isSlingshot ? 0.76 : 0.89;
            if (isSlingshot) {
              botRef.current?.poke('bounce');
            }
          }
          m.x = nextX;
          m.y = nextY;
          if (isSlingshot) {
            const targetFlightTilt = clamp(m.vx * 0.022, -22, 22);
            m.tiltDeg += (targetFlightTilt - m.tiltDeg) * (1 - Math.exp(-10 * dt));
          }
        } else {
          if (m.pendingDizzyAfterSlide) {
            m.isSlingshotFlight = false;
            m.pendingDizzyAfterSlide = false;
            setSlingshotFlying(false);
            m.vx = 0;
            m.vy = 0;
            m.scaleX = 1.18;
            m.scaleY = 0.82;
            m.vScaleX = 0;
            m.vScaleY = 0;
            botRef.current?.setState('confused');
            botRef.current?.setExpression('confused', { throughBlink: true });
            botRef.current?.poke('spin', 2);
            speakWithPresence(pickFreshLine(tRef.current.aiPetLines.pokeDizzy), {
              durationMs: 4400,
              scene: 'pokeDizzy',
            });
          }
          if (m.pendingPersistAfterSlide) {
            m.pendingPersistAfterSlide = false;
            updateSettings({
              aiPetPosition: { x: Math.round(m.x), y: Math.round(m.y) },
            });
          }
        }

        const restTiltTarget =
          m.peekSide === 'left' ? 5.5 : m.peekSide === 'right' ? -5.5 : 0;
        if (!isSlingshot || curSpeed <= stopSpeed) {
          m.tiltDeg += (restTiltTarget - m.tiltDeg) * (1 - Math.exp(-7 * dt));
        }

        if (m.morphPlayUntil > 0 && now >= m.morphPlayUntil) {
          m.morphPlayUntil = 0;
          if (m.restMood === 'active') {
            botRef.current?.setState(Math.random() < 0.55 ? 'happy' : 'idle');
          }
        }

        const idleMs = now - lastUserActivityRef.current;
        const circadian = resolvePetCircadianProfile(new Date());
        if (idleMs > circadian.idleSleepMs && m.restMood !== 'sleeping') {
          const sleepDepth: PetSleepDepth =
            circadian.allowAutoDeepSleep && lifeStateRef.current.energy < 38
              ? 'deep-sleep'
              : 'light-nap';
          syncRestMoodStage('sleeping', sleepDepth);
          m.restGlances = [];
          m.morphPlayUntil = 0;
          m.peekSide = null;
          botRef.current?.setGaze(null);
          botRef.current?.setState('sleeping');
          if (!m.sleepAnnounced) {
            m.sleepAnnounced = true;
            const sleepPool = circadian.allowAutoDeepSleep
              ? tRef.current.aiPetLines.lateNightSleep
              : circadian.phase === 'midday'
              ? tRef.current.aiPetLines.middayNap
              : tRef.current.aiPetLines.sleepy;
            speakWithPresence(pickFreshLine(sleepPool), {
              durationMs: 4200,
              scene: circadian.allowAutoDeepSleep ? 'lateNight' : 'selfAction',
            });
          }
        } else if (
          idleMs > circadian.idleDrowsyMs &&
          m.restMood !== 'drowsy' &&
          m.restMood !== 'sleeping'
        ) {
          syncRestMoodStage('drowsy');
          m.morphPlayUntil = 0;
          m.modeUntil = now + 10000;
          botRef.current?.setState('drowsy');
        } else if (idleMs > circadian.idleBoredMs && m.restMood === 'active') {
          syncRestMoodStage('bored');
          m.morphPlayUntil = 0;
          m.modeUntil = now + 8000;
          botRef.current?.setState('bored');
        }

        const pointerNearby = isPointerClaimingGaze(now, m, curSize);

        if (!pointerNearby && m.restMood !== 'sleeping') {
          for (const step of m.restGlances) {
            if (!step.done && now >= step.at) {
              step.done = true;
              botRef.current?.setGaze(step.gaze);
              if (step.action === 'blink') {
                botRef.current?.blink();
              } else if (step.action === 'nod') {
                botRef.current?.poke('nod');
              } else if (step.action === 'bounce' && m.restMood === 'active') {
                botRef.current?.poke('bounce');
                m.scaleX = 0.92;
                m.scaleY = 1.09;
              }
            }
          }
        }

        if (now >= m.modeUntil && m.restMood !== 'sleeping') {
          startNextRoamScript(m, now, curSize);
        }
      }

      const isSleeping = m.mode === 'rest' && m.restMood === 'sleeping';
      const isLowEnergy = emotionRef.current === 'tired' || emotionRef.current === 'down';
      const bobSpeed = isSleeping
        ? 1.15
        : isLowEnergy
        ? 1.45
        : m.mode !== 'rest' && !isEngaged && !isPaused
        ? 3.6
        : 2.1;
      const bobAmp = isSleeping ? 2.0 : m.mode === 'hop-walk' ? 1.4 : 3.4;
      m.bobPhase += dt * bobSpeed;
      const bobY = Math.sin(m.bobPhase) * bobAmp + extraBobY;
      syncAnchorPosition(m.x, m.y, bobY, m.tiltDeg, m.scaleX, m.scaleY);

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
        syncAnchorPosition(m.x, m.y, 0, 0, 1, 1);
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
    const resumeNow = performance.now();
    lastUserActivityRef.current = resumeNow;
    pointerRef.current.active = false;
    initM.mode = 'rest';
    initM.modeStart = resumeNow;
    initM.modeUntil = resumeNow + 2600;
    initM.targetX = initM.x;
    initM.targetY = initM.y;
    initM.vx = 0;
    initM.vy = 0;
    initM.tiltDeg = 0;
    initM.scaleX = 1;
    initM.scaleY = 1;
    initM.vScaleX = 0;
    initM.vScaleY = 0;
    initM.peekSide = null;
    initM.restGlances = [];
    syncAnchorPosition(initM.x, initM.y, 0, 0, 1, 1);
    wake();

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        const now = performance.now();
        const m = motionRef.current;
        lastUserActivityRef.current = now;
        if (m.mode !== 'rest') {
          m.mode = 'rest';
          m.modeStart = now;
          m.modeUntil = now + 2200;
          m.targetX = m.x;
          m.targetY = m.y;
          m.vx = 0;
          m.vy = 0;
          m.peekSide = null;
          m.restGlances = [];
        }
        wake();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      wakePhysicsRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopLoop();
    };
  }, [pickFreshLine, reducedMotion, speakWithPresence, syncRestMoodStage, updateSettings, visible]);
}
