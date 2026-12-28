import { useCallback, useRef, useState } from 'react';
import {
  CONFETTI_COLORS,
  formatTemplate,
  pickOne,
  type PetAmbientBurst,
  type PetConfettiBurst,
  type PetConfettiPiece,
  type PetDanmakuInlineAction,
  type PetDanmakuItem,
  type PetMessageEntry,
} from './petTypesAndUtils';

export interface UsePetTimersAndOverlaysParams {
  reducedMotion: boolean;
  visibleRef: React.RefObject<boolean>;
  petSizeRef: React.RefObject<number>;
}

export function usePetTimersAndOverlays({
  reducedMotion,
  visibleRef,
  petSizeRef,
}: UsePetTimersAndOverlaysParams) {
  const [danmakuList, setDanmakuList] = useState<PetDanmakuItem[]>([]);
  const [confettiBursts, setConfettiBursts] = useState<PetConfettiBurst[]>([]);
  const [ambientBursts, setAmbientBursts] = useState<PetAmbientBurst[]>([]);

  const confettiSeqRef = useRef(0);
  const ambientSeqRef = useRef(0);
  const danmakuSeqRef = useRef(0);
  const transientTimersRef = useRef<Set<number>>(new Set());
  const danmakuTimersRef = useRef<Map<number, number>>(new Map());
  const recentTextsRef = useRef<string[]>([]);

  const scheduleTransient = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      transientTimersRef.current.delete(id);
      fn();
    }, delayMs);
    transientTimersRef.current.add(id);
    return id;
  }, []);

  const clearTransientTimers = useCallback(() => {
    for (const id of transientTimersRef.current) {
      window.clearTimeout(id);
    }
    transientTimersRef.current.clear();
  }, []);

  const clearDanmakuTimers = useCallback(() => {
    for (const timer of danmakuTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    danmakuTimersRef.current.clear();
  }, []);

  const spawnConfetti = useCallback(
    (count = 15) => {
      if (reducedMotion || !visibleRef.current) return;
      const burstId = ++confettiSeqRef.current;
      const baseRadius = Math.max(46, petSizeRef.current * 0.72);
      const pieces: PetConfettiPiece[] = Array.from({ length: count }, (_, idx) => {
        const angle =
          (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.34;
        const dist = baseRadius * (0.68 + Math.random() * 0.62);
        const shapeRoll = Math.random();
        const round = shapeRoll < 0.36;
        const width = round
          ? 5 + Math.round(Math.random() * 2)
          : 4 + Math.round(Math.random() * 2);
        const height = round ? width : 7 + Math.round(Math.random() * 4);
        return {
          id: idx,
          dx: Math.round(Math.cos(angle) * dist),
          dy: Math.round(Math.sin(angle) * dist - 14),
          rot: Math.round((Math.random() < 0.5 ? -1 : 1) * (150 + Math.random() * 210)),
          width,
          height,
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          round,
          delayMs: Math.round(Math.random() * 70),
        };
      });
      setConfettiBursts((prev) => [...prev.slice(-1), { id: burstId, pieces }]);
      scheduleTransient(() => {
        setConfettiBursts((prev) => prev.filter((b) => b.id !== burstId));
      }, 940);
    },
    [petSizeRef, reducedMotion, scheduleTransient, visibleRef]
  );

  const emitAmbientBurst = useCallback(
    (kind: 'heart' | 'star' | 'note') => {
      if (reducedMotion || !visibleRef.current) return;
      const id = ++ambientSeqRef.current;
      setAmbientBursts((prev) => [...prev.slice(-2), { id, kind }]);
      scheduleTransient(() => {
        setAmbientBursts((prev) => prev.filter((item) => item.id !== id));
      }, 1200);
    },
    [reducedMotion, scheduleTransient, visibleRef]
  );

  const recordSpokenText = useCallback((text: string) => {
    const recent = recentTextsRef.current;
    const next = recent.filter((item) => item !== text);
    next.push(text);
    if (next.length > 14) {
      next.splice(0, next.length - 14);
    }
    recentTextsRef.current = next;
  }, []);

  const pickFreshLine = useCallback(
    (lines: readonly string[], vars?: Record<string, string | number>): string => {
      if (lines.length === 0) return '';
      const rendered = vars
        ? lines.map((tpl) => formatTemplate(tpl, vars))
        : [...lines];
      const recent = recentTextsRef.current;
      const fresh = rendered.filter((item) => !recent.includes(item));
      const pool = fresh.length > 0 ? fresh : rendered;
      const chosen = pickOne(pool);
      recordSpokenText(chosen);
      return chosen;
    },
    [recordSpokenText]
  );

  const pickFreshEntry = useCallback(
    (entries: readonly PetMessageEntry[]): PetMessageEntry | null => {
      if (entries.length === 0) return null;
      const recent = recentTextsRef.current;
      const fresh = entries.filter((entry) => !recent.includes(entry.text));
      const pool = fresh.length > 0 ? fresh : entries;
      const chosen = pickOne(pool);
      recordSpokenText(chosen.text);
      return chosen;
    },
    [recordSpokenText]
  );

  const dismissDanmaku = useCallback((id: number) => {
    const timer = danmakuTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      danmakuTimersRef.current.delete(id);
    }
    setDanmakuList((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushDanmaku = useCallback(
    (
      text: string,
      prompt?: string,
      durationMs = 5600,
      inlineAction?: PetDanmakuInlineAction
    ) => {
      if (!text.trim()) return;
      const id = ++danmakuSeqRef.current;
      setDanmakuList((prev) => [...prev.slice(-1), { id, text, prompt, inlineAction }]);
      const timer = window.setTimeout(() => {
        setDanmakuList((prev) => prev.filter((item) => item.id !== id));
        danmakuTimersRef.current.delete(id);
      }, durationMs);
      danmakuTimersRef.current.set(id, timer);
    },
    []
  );

  const clearOverlayDisplays = useCallback(() => {
    setDanmakuList([]);
    setConfettiBursts([]);
    setAmbientBursts([]);
    clearDanmakuTimers();
    clearTransientTimers();
  }, [clearDanmakuTimers, clearTransientTimers]);

  return {
    danmakuList,
    confettiBursts,
    ambientBursts,
    scheduleTransient,
    clearTransientTimers,
    clearDanmakuTimers,
    clearOverlayDisplays,
    pickFreshLine,
    pickFreshEntry,
    dismissDanmaku,
    pushDanmaku,
    spawnConfetti,
    emitAmbientBurst,
  };
}
