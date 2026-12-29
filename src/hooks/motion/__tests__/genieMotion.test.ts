import { describe, expect, it } from 'vitest';
import {
  prepareWindowEnterStyles,
  type WindowEnterStyleTarget,
} from '../useMacWindowMotion';
import {
  resolveGenieFinishResetState,
  withElementVisibleForSnapshot,
  type StyleVisibilityTarget,
} from '../../../components/ui/MacGenieEffect';
import { computeDockFitMetrics } from '../../../components/desktop/Dock';

describe('prepareWindowEnterStyles', () => {
  it('skipEnterAnimation 为 true 时保留隐藏样式并仅清空 transform', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
      transform: 'translate3d(10px, 20px, 0) scale(0.9)',
    };
    const backdropStyle: WindowEnterStyleTarget = {
      opacity: '0',
    };

    prepareWindowEnterStyles(dialogStyle, backdropStyle, true);

    expect(dialogStyle.opacity).toBe('0');
    expect(dialogStyle.visibility).toBe('hidden');
    expect(dialogStyle.transform).toBe('');
    expect(backdropStyle.opacity).toBe('0');
  });

  it('skipEnterAnimation 为 false 时清空窗口与遮罩的隐藏样式', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
      transform: 'scale(0.95)',
    };
    const backdropStyle: WindowEnterStyleTarget = {
      opacity: '0',
    };

    prepareWindowEnterStyles(dialogStyle, backdropStyle, false);

    expect(dialogStyle.opacity).toBe('');
    expect(dialogStyle.visibility).toBe('');
    expect(backdropStyle.opacity).toBe('');
  });

  it('skipEnterAnimation 为 undefined 且 backdropStyle 为空时不报错并清空窗口样式', () => {
    const dialogStyleNullBackdrop: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
    };
    const dialogStyleUndefinedBackdrop: WindowEnterStyleTarget = {
      opacity: '0.2',
      visibility: 'hidden',
    };

    expect(() =>
      prepareWindowEnterStyles(dialogStyleNullBackdrop, null)
    ).not.toThrow();
    expect(dialogStyleNullBackdrop.opacity).toBe('');
    expect(dialogStyleNullBackdrop.visibility).toBe('');

    expect(() =>
      prepareWindowEnterStyles(dialogStyleUndefinedBackdrop, undefined, undefined)
    ).not.toThrow();
    expect(dialogStyleUndefinedBackdrop.opacity).toBe('');
    expect(dialogStyleUndefinedBackdrop.visibility).toBe('');
  });

  it('skipEnterAnimation 为 true 且 backdropStyle 为空时不报错', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
      transform: 'scale(0.8)',
    };

    expect(() => prepareWindowEnterStyles(dialogStyle, null, true)).not.toThrow();
    expect(dialogStyle.opacity).toBe('0');
    expect(dialogStyle.visibility).toBe('hidden');
    expect(dialogStyle.transform).toBe('');
  });
});

describe('resolveGenieFinishResetState', () => {
  it('minimize 完成后复位神灯标记并关闭窗口，保留最小化态', () => {
    expect(resolveGenieFinishResetState('minimize')).toEqual({
      dockThumbHidden: false,
      windowGenieHiding: false,
      skipEnterAnim: false,
      closeWindow: true,
      clearMinimized: false,
    });
  });

  it('restore 完成后复位神灯标记与跳过入场标记，并清除最小化态', () => {
    expect(resolveGenieFinishResetState('restore')).toEqual({
      dockThumbHidden: false,
      windowGenieHiding: false,
      skipEnterAnim: false,
      closeWindow: false,
      clearMinimized: true,
    });
  });
});

function createMockStyle(initial?: { value: string; priority?: string }) {
  let value = initial?.value ?? '';
  let priority = initial?.priority ?? '';
  const calls: string[] = [];
  const style: StyleVisibilityTarget = {
    getPropertyValue: () => value,
    getPropertyPriority: () => priority,
    setProperty: (_prop, nextValue, nextPriority = '') => {
      value = nextValue;
      priority = nextPriority;
      calls.push(`set:${nextValue}:${nextPriority}`);
    },
    removeProperty: () => {
      const prev = value;
      value = '';
      priority = '';
      calls.push('remove');
      return prev;
    },
  };
  return { style, calls, read: () => ({ value, priority }) };
}

describe('withElementVisibleForSnapshot', () => {
  it('元素因类名处于 visibility: hidden 时临时置为 visible !important 并在结束后移除内联属性', () => {
    const mock = createMockStyle();
    let seenDuringCallback = { value: '', priority: '' };

    const result = withElementVisibleForSnapshot(mock.style, 'hidden', () => {
      seenDuringCallback = mock.read();
      return 'captured';
    });

    expect(result).toBe('captured');
    expect(seenDuringCallback).toEqual({ value: 'visible', priority: 'important' });
    expect(mock.read()).toEqual({ value: '', priority: '' });
    expect(mock.calls).toEqual(['set:visible:important', 'remove']);
  });

  it('元素原本存在内联 visibility 时在回调结束或抛错后均按原值与优先级恢复', () => {
    const mock = createMockStyle({ value: 'hidden', priority: 'important' });

    expect(() =>
      withElementVisibleForSnapshot(mock.style, 'hidden', () => {
        expect(mock.read()).toEqual({ value: 'visible', priority: 'important' });
        throw new Error('boom');
      })
    ).toThrow('boom');

    expect(mock.read()).toEqual({ value: 'hidden', priority: 'important' });
    expect(mock.calls).toEqual(['set:visible:important', 'set:hidden:important']);
  });

  it('元素本身可见时不触碰内联 style', () => {
    const mock = createMockStyle();

    const result = withElementVisibleForSnapshot(mock.style, 'visible', () => 42);

    expect(result).toBe(42);
    expect(mock.calls).toEqual([]);
  });
});

describe('computeDockFitMetrics', () => {
  it('满载 14 主图标与 7 个最小化缩略图时，各桌面视口静止与悬停峰值均不超过 96vw', () => {
    const cases = [
      { w: 768, h: 1024, base: 32 },
      { w: 1024, h: 768, base: 45 },
      { w: 1280, h: 720, base: 59 },
      { w: 1440, h: 900, base: 69 },
      { w: 1920, h: 1080, base: 83 },
      { w: 2560, h: 1440, base: 110 },
    ];
    for (const c of cases) {
      const m = computeDockFitMetrics({
        viewportWidth: c.w,
        viewportHeight: c.h,
        dockItemSize: c.base,
        mainCount: 14,
        hasMainSection: true,
        minimizedCount: 7,
      });
      expect(m.restingWidth + m.hoverExtraPx).toBeLessThanOrEqual(m.availableWidth + 0.01);
      expect(m.fitScale).toBeGreaterThanOrEqual(0.56);
      expect(m.fitScale).toBeLessThanOrEqual(1);
      expect(m.effectiveMaxScale).toBeGreaterThanOrEqual(1);
      expect(m.effectiveMaxScale).toBeLessThanOrEqual(1.4);
    }
  });

  it('视口宽裕且项数较少时保持 1 倍尺寸与完整 1.4x 放大倍率', () => {
    const m = computeDockFitMetrics({
      viewportWidth: 1440,
      viewportHeight: 900,
      dockItemSize: 64,
      mainCount: 6,
      hasMainSection: true,
      minimizedCount: 2,
    });
    expect(m.fitScale).toBe(1);
    expect(m.effectiveItemSize).toBe(64);
    expect(m.effectiveMaxScale).toBe(1.4);
  });

  it('minimizedCount 在 0 到 2 浮点连续插值期间 restingWidth 单调连续且无阶跃突变', () => {
    const samples: Array<{ count: number; restingWidth: number; fitScale: number }> = [];
    for (let step = 0; step <= 40; step += 1) {
      const count = step * 0.05;
      const m = computeDockFitMetrics({
        viewportWidth: 1280,
        viewportHeight: 720,
        dockItemSize: 59,
        mainCount: 13,
        hasMainSection: true,
        minimizedCount: count,
      });
      samples.push({
        count,
        restingWidth: m.restingWidth,
        fitScale: m.fitScale,
      });
    }

    for (let i = 1; i < samples.length; i += 1) {
      const prev = samples[i - 1];
      const curr = samples[i];
      expect(curr.fitScale).toBeLessThanOrEqual(prev.fitScale + 1e-6);
      // 步长 0.05 下相邻采样点静止总宽变化平滑（远小于整槽位或整分隔线阶跃）
      expect(Math.abs(curr.restingWidth - prev.restingWidth)).toBeLessThan(8);
    }

    // 宽裕视口（fitScale 恒为 1）下 0 -> 1 -> 2 全程严格线性分段连续
    const roomy0 = computeDockFitMetrics({
      viewportWidth: 1920,
      viewportHeight: 1080,
      dockItemSize: 60,
      mainCount: 4,
      hasMainSection: true,
      minimizedCount: 0,
    });
    const roomyNearZero = computeDockFitMetrics({
      viewportWidth: 1920,
      viewportHeight: 1080,
      dockItemSize: 60,
      mainCount: 4,
      hasMainSection: true,
      minimizedCount: 0.01,
    });
    const roomy1 = computeDockFitMetrics({
      viewportWidth: 1920,
      viewportHeight: 1080,
      dockItemSize: 60,
      mainCount: 4,
      hasMainSection: true,
      minimizedCount: 1,
    });
    expect(roomyNearZero.restingWidth - roomy0.restingWidth).toBeGreaterThan(0);
    expect(roomyNearZero.restingWidth - roomy0.restingWidth).toBeLessThan(1.5);
    expect(roomy1.restingWidth).toBeGreaterThan(roomyNearZero.restingWidth);
  });
});
