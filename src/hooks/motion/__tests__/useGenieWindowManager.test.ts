import { describe, expect, it } from 'vitest';
import type { GenieWindowSnapshot } from '../../../components/ui/MacGenieEffect';
import {
  CLOSED_GENIE_WINDOW_ENTRY,
  createInitialGenieWindows,
  getOrderedMinimizedWindowIds,
  resolveGenieWindowFlags,
  transitionWindowPhase,
} from '../useGenieWindowManager';

function createMockSnapshot(width = 800, height = 600): GenieWindowSnapshot {
  return {
    canvas: {} as HTMLCanvasElement,
    width,
    height,
  };
}

describe('transitionWindowPhase', () => {
  it('完整覆盖 closed -> open -> minimizing -> minimized -> restoring -> open 生命周期', () => {
    const snap = createMockSnapshot();

    const opened = transitionWindowPhase(CLOSED_GENIE_WINDOW_ENTRY, { type: 'open' });
    expect(opened.phase).toBe('open');
    expect(resolveGenieWindowFlags(opened)).toEqual({
      mounted: true,
      open: true,
      minimized: false,
      hiddenForGenie: false,
      skipEnterAnimation: false,
      dockThumbHidden: false,
    });

    const minimizing = transitionWindowPhase(opened, {
      type: 'start-minimize',
      snapshot: snap,
      order: 1,
    });
    expect(minimizing.phase).toBe('minimizing');
    expect(minimizing.snapshot).toBe(snap);
    expect(minimizing.minimizedOrder).toBe(1);
    expect(resolveGenieWindowFlags(minimizing)).toEqual({
      mounted: true,
      open: true,
      minimized: true,
      hiddenForGenie: false,
      skipEnterAnimation: false,
      dockThumbHidden: true,
    });

    const minimizingFirstFrame = transitionWindowPhase(minimizing, {
      type: 'first-frame-minimize',
    });
    expect(resolveGenieWindowFlags(minimizingFirstFrame)).toEqual({
      mounted: true,
      open: true,
      minimized: true,
      hiddenForGenie: true,
      skipEnterAnimation: false,
      dockThumbHidden: true,
    });

    const minimized = transitionWindowPhase(minimizingFirstFrame, {
      type: 'finish-minimize',
    });
    expect(minimized.phase).toBe('minimized');
    expect(minimized.snapshot).toBe(snap);
    expect(minimized.minimizedOrder).toBe(1);
    expect(resolveGenieWindowFlags(minimized)).toEqual({
      mounted: true,
      open: false,
      minimized: true,
      hiddenForGenie: false,
      skipEnterAnimation: false,
      dockThumbHidden: false,
    });

    const restoring = transitionWindowPhase(minimized, { type: 'start-restore' });
    expect(restoring.phase).toBe('restoring');
    expect(restoring.snapshot).toBe(snap);
    expect(resolveGenieWindowFlags(restoring)).toEqual({
      mounted: true,
      open: true,
      minimized: false,
      hiddenForGenie: true,
      skipEnterAnimation: true,
      dockThumbHidden: false,
    });

    const restoringFirstFrame = transitionWindowPhase(restoring, {
      type: 'first-frame-restore',
    });
    expect(restoringFirstFrame.slotCollapsing).toBe(false);
    expect(resolveGenieWindowFlags(restoringFirstFrame)).toEqual({
      mounted: true,
      open: true,
      minimized: false,
      hiddenForGenie: true,
      skipEnterAnimation: true,
      dockThumbHidden: true,
    });

    const restoringCollapsing = transitionWindowPhase(restoringFirstFrame, {
      type: 'collapse-restore-slot',
    });
    expect(restoringCollapsing.slotCollapsing).toBe(true);
    expect(
      transitionWindowPhase(restoringCollapsing, { type: 'collapse-restore-slot' })
    ).toBe(restoringCollapsing);

    const restored = transitionWindowPhase(restoringCollapsing, {
      type: 'finish-restore',
    });
    expect(restored).toEqual({
      phase: 'open',
      snapshot: null,
      minimizedOrder: null,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    });
  });

  it('非 restoring 阶段忽略 collapse-restore-slot 动作', () => {
    const opened = transitionWindowPhase(CLOSED_GENIE_WINDOW_ENTRY, { type: 'open' });
    expect(transitionWindowPhase(opened, { type: 'collapse-restore-slot' })).toBe(opened);

    const minimized = transitionWindowPhase(opened, {
      type: 'complete-minimize-immediate',
      order: 1,
    });
    expect(transitionWindowPhase(minimized, { type: 'collapse-restore-slot' })).toBe(
      minimized
    );
  });

  it('minimized -> closed 强制释放快照与排序号，且忽略迟到的 finish 回调', () => {
    const snap = createMockSnapshot();
    const minimized = {
      phase: 'minimized' as const,
      snapshot: snap,
      minimizedOrder: 3,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    };

    const closed = transitionWindowPhase(minimized, { type: 'close' });
    expect(closed).toEqual(CLOSED_GENIE_WINDOW_ENTRY);
    expect(transitionWindowPhase(closed, { type: 'finish-restore' })).toBe(closed);
    expect(transitionWindowPhase(closed, { type: 'finish-minimize' })).toBe(closed);
    expect(transitionWindowPhase(closed, { type: 'close' })).toBe(closed);
  });

  it('飞行中忽略不合法的并发状态转移', () => {
    const snap = createMockSnapshot();
    const minimizing = transitionWindowPhase(
      transitionWindowPhase(CLOSED_GENIE_WINDOW_ENTRY, { type: 'open' }),
      { type: 'start-minimize', snapshot: snap, order: 2 }
    );
    expect(transitionWindowPhase(minimizing, { type: 'open' })).toBe(minimizing);
    expect(transitionWindowPhase(minimizing, { type: 'start-restore' })).toBe(minimizing);
    expect(
      transitionWindowPhase(minimizing, {
        type: 'start-minimize',
        snapshot: createMockSnapshot(400, 300),
        order: 9,
      })
    ).toBe(minimizing);

    const restoring = transitionWindowPhase(
      transitionWindowPhase(minimizing, { type: 'finish-minimize' }),
      { type: 'start-restore' }
    );
    expect(transitionWindowPhase(restoring, { type: 'open' })).toBe(restoring);
    expect(
      transitionWindowPhase(restoring, {
        type: 'start-minimize',
        snapshot: snap,
        order: 5,
      })
    ).toBe(restoring);
    expect(transitionWindowPhase(restoring, { type: 'finish-minimize' })).toBe(restoring);
  });

  it('源元素缺失时 complete-minimize-immediate 直接落入 minimized 且无快照残留', () => {
    const opened = transitionWindowPhase(CLOSED_GENIE_WINDOW_ENTRY, { type: 'open' });
    const immediate = transitionWindowPhase(opened, {
      type: 'complete-minimize-immediate',
      order: 4,
    });
    expect(immediate).toEqual({
      phase: 'minimized',
      snapshot: null,
      minimizedOrder: 4,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    });
    expect(
      transitionWindowPhase(CLOSED_GENIE_WINDOW_ENTRY, {
        type: 'complete-minimize-immediate',
        order: 5,
      })
    ).toBe(CLOSED_GENIE_WINDOW_ENTRY);
  });

  it('cancel-restore-to-open 在恢复失败时平滑打开并释放快照', () => {
    const snap = createMockSnapshot();
    const restoring = {
      phase: 'restoring' as const,
      snapshot: snap,
      minimizedOrder: 7,
      genieHiding: true,
      dockThumbHidden: false,
      slotCollapsing: true,
    };
    expect(transitionWindowPhase(restoring, { type: 'cancel-restore-to-open' })).toEqual({
      phase: 'open',
      snapshot: null,
      minimizedOrder: null,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    });
  });

  it('getOrderedMinimizedWindowIds 按最小化先后稳定排序', () => {
    const windows = createInitialGenieWindows();
    windows.settings = {
      phase: 'minimized',
      snapshot: createMockSnapshot(),
      minimizedOrder: 3,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    };
    windows.calendar = {
      phase: 'minimized',
      snapshot: createMockSnapshot(),
      minimizedOrder: 1,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    };
    windows.todo = {
      phase: 'minimizing',
      snapshot: createMockSnapshot(),
      minimizedOrder: 2,
      genieHiding: false,
      dockThumbHidden: true,
      slotCollapsing: false,
    };
    windows.weather = {
      phase: 'restoring',
      snapshot: createMockSnapshot(),
      minimizedOrder: 4,
      genieHiding: true,
      dockThumbHidden: false,
      slotCollapsing: false,
    };
    windows.habits = {
      phase: 'open',
      snapshot: null,
      minimizedOrder: null,
      genieHiding: false,
      dockThumbHidden: false,
      slotCollapsing: false,
    };

    expect(getOrderedMinimizedWindowIds(windows)).toEqual([
      'calendar',
      'todo',
      'settings',
      'weather',
    ]);
  });

  it('注册 mail 窗口并支持完整最小化排序', () => {
    const windows = createInitialGenieWindows();
    expect(windows.mail).toEqual(CLOSED_GENIE_WINDOW_ENTRY);
    windows.mail = transitionWindowPhase(
      transitionWindowPhase(windows.mail, { type: 'open' }),
      { type: 'start-minimize', snapshot: createMockSnapshot(), order: 1 }
    );
    expect(getOrderedMinimizedWindowIds(windows)).toEqual(['mail']);
  });
});
