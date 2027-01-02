import { describe, expect, it } from 'vitest';
import type { AiQuotaSnapshot } from '../../types';
import {
  buildHeatmapGrid,
  buildHourlySeries,
  createEmptyAiQuotaHistory,
  formatLocalDateKey,
  hasAnyHistoryDelta,
  recordQuotaSnapshotSample,
} from '../aiQuotaHistory';

function makeSnap(accountId: string, percentage: number, updatedAt: number, windowId = '5h'): AiQuotaSnapshot {
  return {
    accountId,
    providerId: 'claude',
    status: 'ok',
    windows: [{ id: windowId, label: '5 小时窗口', percentage, resetsAt: null }],
    balances: [],
    updatedAt,
  };
}

describe('aiQuotaHistory', () => {
  it('累加同一窗口的正向消耗增量，且忽略重置回落', () => {
    const base = new Date(2027, 0, 2, 10, 15, 0).getTime();
    let store = createEmptyAiQuotaHistory();

    // 首次采样只建立基线
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 20, base), base);
    expect(hasAnyHistoryDelta(store)).toBe(false);

    // 上升 +18%
    const t2 = new Date(2027, 0, 2, 10, 45, 0).getTime();
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 38, t2), t2);

    // 跨小时上升 +12%
    const t3 = new Date(2027, 0, 2, 11, 10, 0).getTime();
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 50, t3), t3);

    // 窗口重置回落到 5%，不应计入负消耗
    const t4 = new Date(2027, 0, 2, 15, 5, 0).getTime();
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 5, t4), t4);

    // 重置后再消耗 +10%
    const t5 = new Date(2027, 0, 2, 15, 35, 0).getTime();
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 15, t5), t5);

    const dateKey = formatLocalDateKey(base);
    const series = buildHourlySeries(store, dateKey);
    expect(series.totalDelta).toBe(40);
    expect(series.points[10].delta).toBe(18);
    expect(series.points[11].delta).toBe(12);
    expect(series.points[15].delta).toBe(10);
    expect(series.peakHour).toBe(10);
    expect(series.points[23].cumulative).toBe(40);
  });

  it('构建 12 周热力图网格并正确标记今日与未来日期', () => {
    const today = new Date(2027, 0, 2, 12, 0, 0).getTime();
    const yesterday = new Date(2027, 0, 1, 12, 0, 0).getTime();
    let store = createEmptyAiQuotaHistory();

    store = recordQuotaSnapshotSample(store, makeSnap('a1', 10, yesterday), yesterday);
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 60, yesterday + 60_000), yesterday + 60_000);
    store = recordQuotaSnapshotSample(store, makeSnap('a1', 75, today), today);

    const grid = buildHeatmapGrid(store, 12, today);
    expect(grid.columns).toHaveLength(12);
    expect(grid.columns[0]).toHaveLength(7);
    expect(grid.activeDays).toBe(2);
    expect(grid.maxValue).toBe(50);

    const flat = grid.columns.flat();
    const todayCell = flat.find((c) => c.dateKey === grid.todayKey);
    expect(todayCell?.isToday).toBe(true);
    expect(todayCell?.value).toBe(15);
    expect(todayCell?.level).toBe(2);
  });
});
