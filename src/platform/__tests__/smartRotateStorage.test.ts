import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSmartRotateData,
  clearStackManualPin,
  getSmartRotateRuntime,
  getSmartRotateSignals,
  readDownloadsSignal,
  readScreenTimeSignal,
  recordStackAutoSwitch,
  recordStackInteraction,
  setStackManualPin,
  SMART_ROTATE_RUNTIME_KEY,
  SMART_ROTATE_SIGNALS_KEY,
} from '../smartRotateStorage';
import { writeWidgetSnapshot } from '../storage';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('smartRotateStorage', () => {
  beforeEach(async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    await clearSmartRotateData();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists and clears manual pin cooldown and auto switch timestamp', () => {
    const now = new Date('2026-05-06T14:00:00');
    const until = setStackManualPin('stk-1', now);
    expect(until).toBeGreaterThan(now.getTime());

    const runtime = getSmartRotateRuntime(now);
    expect(runtime.pins['stk-1']?.pinnedUntil).toBe(until);
    expect(localStorage.getItem(SMART_ROTATE_RUNTIME_KEY)).toContain('stk-1');

    recordStackAutoSwitch('stk-1', now.getTime());
    expect(getSmartRotateRuntime(now).lastAutoSwitchAt['stk-1']).toBe(now.getTime());

    clearStackManualPin('stk-1', now);
    expect(getSmartRotateRuntime(now).pins['stk-1']).toBeUndefined();
  });

  it('throttles repeated interaction signals for the same widget type', () => {
    const now = new Date('2026-05-06T14:00:00');
    recordStackInteraction('todo', now);
    recordStackInteraction('todo', new Date(now.getTime() + 3000));
    const afterThrottled = getSmartRotateSignals();
    const key = Object.keys(afterThrottled.buckets)[0];
    expect(afterThrottled.buckets[key]?.score).toBe(1);

    recordStackInteraction('todo', new Date(now.getTime() + 12_000));
    const afterNext = getSmartRotateSignals();
    expect(afterNext.buckets[key]?.score).toBeGreaterThan(1.9);
    expect(localStorage.getItem(SMART_ROTATE_SIGNALS_KEY)).toContain('todo');
  });

  it('safely extracts downloads and screen-time signals from snapshots', () => {
    const now = new Date('2026-05-06T14:00:00');
    writeWidgetSnapshot('downloads', {
      hasPerm: true,
      items: [
        { state: 'in_progress', startTime: now.toISOString(), exists: true },
        {
          state: 'complete',
          startTime: new Date(now.getTime() - 10 * 60_000).toISOString(),
          endTime: new Date(now.getTime() - 5 * 60_000).toISOString(),
          exists: true,
        },
        {
          state: 'complete',
          startTime: new Date(now.getTime() - 5 * 60_000).toISOString(),
          exists: false,
        },
      ],
    });
    expect(readDownloadsSignal(now)).toEqual({
      activeCount: 1,
      recentCompletedCount: 1,
    });

    writeWidgetSnapshot('screen_time_v1', {
      hasPerm: true,
      stats: { totalVisits: 88, deltaPercent: 32 },
    });
    expect(readScreenTimeSignal()).toEqual({
      totalVisits: 88,
      deltaPercent: 32,
    });
  });
});
