import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  prepareWindowEnterStyles,
  type WindowEnterStyleTarget,
} from '../useMacWindowMotion';
import {
  computeLaunchVelocity,
  sampleAnalyticSpring,
} from '../../../utils/spring';
import {
  buildSnapshotSvgMarkup,
  computeGenieLayerBounds,
  computeGenieShadowParams,
  drawGenieCanvas2D,
  parseCssShadowValue,
  resolveFallbackSnapshotRadius,
  resolveGenieFinishResetState,
  SNAPSHOT_DEFAULT_SCROLLBAR_CSS,
  withElementVisibleForSnapshot,
  type GenieOffscreenBuffers,
  type GenieRect,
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
    const contentStyle: WindowEnterStyleTarget = {
      opacity: '0',
    };

    expect(() =>
      prepareWindowEnterStyles(dialogStyle, null, true, contentStyle)
    ).not.toThrow();
    expect(dialogStyle.opacity).toBe('0');
    expect(dialogStyle.visibility).toBe('hidden');
    expect(dialogStyle.transform).toBe('');
    expect(contentStyle.opacity).toBe('0');
  });

  it('skipEnterAnimation 为 false 且传入 contentStyle 时同步清空内容层残留透明度', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
    };
    const contentStyle: WindowEnterStyleTarget = {
      opacity: '0',
    };

    prepareWindowEnterStyles(dialogStyle, null, false, contentStyle);

    expect(dialogStyle.opacity).toBe('');
    expect(contentStyle.opacity).toBe('');
  });
});

describe('窗口高速入场发射弹簧特性', () => {
  it('注入发射初速度与亚像素收敛阈值后首帧快速推进、全程单调无过冲且在 250ms 内完成收敛', () => {
    const response = 0.21;
    const launchV = computeLaunchVelocity(0, 1, response, 0.85);
    const spring = sampleAnalyticSpring(0, 1, launchV, {
      response,
      dampingRatio: 1.0,
      precision: 0.0035,
      velocityThreshold: 0.08,
      maxDurationMs: 280,
    });

    expect(spring.values[0]).toBeCloseTo(0, 5);
    expect(spring.values[1]).toBeGreaterThan(0.28);
    expect(spring.durationMs).toBeLessThanOrEqual(250);
    expect(spring.durationMs).toBeGreaterThanOrEqual(160);

    for (let i = 1; i < spring.values.length; i += 1) {
      expect(spring.values[i]).toBeGreaterThanOrEqual(spring.values[i - 1] - 1e-6);
      expect(spring.values[i]).toBeLessThanOrEqual(1 + 1e-6);
    }
    expect(spring.values[spring.values.length - 1]).toBe(1);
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

class MockPath2D {
  ops: Array<[string, ...number[]]> = [];
  moveTo(x: number, y: number) {
    this.ops.push(['moveTo', x, y]);
  }
  lineTo(x: number, y: number) {
    this.ops.push(['lineTo', x, y]);
  }
  closePath() {
    this.ops.push(['closePath']);
  }
}

interface RecordedCall {
  op: string;
  args: unknown[];
  globalAlpha: number;
  globalCompositeOperation: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
}

function createMockCanvas2D(name: string, width = 1280, height = 720) {
  const calls: RecordedCall[] = [];
  const canvas = { __name: name, width, height } as unknown as HTMLCanvasElement;
  const ctx = {
    canvas,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    fillStyle: '#000',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    saveCount: 0,
    restoreCount: 0,
    record(op: string, args: unknown[]) {
      calls.push({
        op,
        args,
        globalAlpha: this.globalAlpha,
        globalCompositeOperation: this.globalCompositeOperation,
        shadowColor: this.shadowColor,
        shadowBlur: this.shadowBlur,
        shadowOffsetX: this.shadowOffsetX,
        shadowOffsetY: this.shadowOffsetY,
      });
    },
    save() {
      this.saveCount += 1;
      this.record('save', []);
    },
    restore() {
      this.restoreCount += 1;
      this.record('restore', []);
    },
    setTransform(...args: unknown[]) {
      this.record('setTransform', args);
    },
    clearRect(...args: unknown[]) {
      this.record('clearRect', args);
    },
    beginPath() {
      this.record('beginPath', []);
    },
    rect(...args: unknown[]) {
      this.record('rect', args);
    },
    roundRect(...args: unknown[]) {
      this.record('roundRect', args);
    },
    fill(...args: unknown[]) {
      this.record('fill', args);
    },
    clip(...args: unknown[]) {
      this.record('clip', args);
    },
    drawImage(...args: unknown[]) {
      this.record('drawImage', args);
    },
  };
  return {
    canvas,
    ctx: ctx as unknown as CanvasRenderingContext2D,
    rawCtx: ctx,
    calls,
  };
}

function createMockBuffers(): {
  buffers: GenieOffscreenBuffers;
  layer: ReturnType<typeof createMockCanvas2D>;
  shadow: ReturnType<typeof createMockCanvas2D>;
} {
  const layer = createMockCanvas2D('layer', 0, 0);
  const shadow = createMockCanvas2D('shadow', 0, 0);
  return {
    buffers: {
      layerCanvas: layer.canvas,
      layerCtx: layer.ctx,
      shadowCanvas: shadow.canvas,
      shadowCtx: shadow.ctx,
    },
    layer,
    shadow,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('computeGenieShadowParams', () => {
  it('返回未预乘外部 alpha 的原始阴影参数并在 [0, 1] 间单调过渡', () => {
    const start = computeGenieShadowParams(0);
    const mid = computeGenieShadowParams(0.5);
    const end = computeGenieShadowParams(1);

    expect(start).toEqual({ blurCss: 48, offsetYCss: 24, rawAlpha: 0.32 });
    expect(end).toEqual({ blurCss: 10, offsetYCss: 3, rawAlpha: 0.36 });
    expect(mid.blurCss).toBeLessThan(start.blurCss);
    expect(mid.blurCss).toBeGreaterThan(end.blurCss);
    expect(mid.offsetYCss).toBeLessThan(start.offsetYCss);
    expect(mid.offsetYCss).toBeGreaterThan(end.offsetYCss);
    expect(mid.rawAlpha).toBeGreaterThan(start.rawAlpha);
    expect(mid.rawAlpha).toBeLessThan(end.rawAlpha);

    expect(computeGenieShadowParams(-0.5)).toEqual(start);
    expect(computeGenieShadowParams(1.8)).toEqual(end);

    const customRest = { blurCss: 64, offsetXCss: 4, offsetYCss: 28, rawAlpha: 0.44 };
    expect(computeGenieShadowParams(0, customRest)).toEqual(customRest);
    const customMid = computeGenieShadowParams(0.5, customRest);
    expect(customMid.blurCss).toBeCloseTo(37, 5);
    expect(customMid.offsetXCss).toBeCloseTo(2, 5);
    expect(customMid.offsetYCss).toBeCloseTo(15.5, 5);
    expect(customMid.rawAlpha).toBeCloseTo(0.4, 5);
  });
});

describe('parseCssShadowValue', () => {
  it('解析 box-shadow、drop-shadow 与多段阴影并忽略 inset 与透明阴影', () => {
    expect(parseCssShadowValue('rgba(0, 0, 0, 0.32) 0px 26px 58px 0px')).toEqual({
      blurCss: 58,
      offsetYCss: 26,
      rawAlpha: 0.32,
    });
    expect(parseCssShadowValue('0 24px 60px rgba(0, 0, 0, 0.34)')).toEqual({
      blurCss: 60,
      offsetYCss: 24,
      rawAlpha: 0.34,
    });
    expect(
      parseCssShadowValue('drop-shadow(rgba(0, 0, 0, 0.34) 0px 24px 64px)')
    ).toEqual({
      blurCss: 128,
      offsetYCss: 24,
      rawAlpha: 0.34,
    });
    expect(
      parseCssShadowValue(
        'inset rgba(255, 255, 255, 0.4) 0px 1px 0px 0px, rgba(0, 0, 0, 0) 0px 10px 80px 0px, rgba(15, 23, 42, 0.38) 2px 24px 68px 0px'
      )
    ).toEqual({
      blurCss: 68,
      offsetXCss: 2,
      offsetYCss: 24,
      rawAlpha: 0.38,
    });
    expect(parseCssShadowValue('none')).toBeNull();
    expect(parseCssShadowValue('inset rgba(0, 0, 0, 0.5) 0px 0px 10px 0px')).toBeNull();
  });
});

describe('computeGenieLayerBounds', () => {
  const win: GenieRect = { left: 220, top: 80, width: 840, height: 520 };
  const dock: GenieRect = { left: 600, top: 640, width: 72, height: 48 };
  const topDock: GenieRect = { left: 600, top: 12, width: 72, height: 44 };

  it('在各阶段与 DPR 下均输出整数物理像素并完整覆盖本体与阴影扩散区', () => {
    for (const dpr of [1, 1.5, 2]) {
      for (const p of [0, 0.2, 0.8]) {
        const b = computeGenieLayerBounds(p, win, dock, dpr);
        const vals = [
          b.originX,
          b.originY,
          b.layerW,
          b.layerH,
          b.padLeftPx,
          b.padTopPx,
          b.padRightPx,
          b.padBottomPx,
          b.shadowW,
          b.shadowH,
        ];
        for (const v of vals) {
          expect(Number.isInteger(v)).toBe(true);
        }
        expect(b.shadowW).toBe(b.layerW + b.padLeftPx + b.padRightPx);
        expect(b.shadowH).toBe(b.layerH + b.padTopPx + b.padBottomPx);

        const shadow = computeGenieShadowParams(p);
        const minSpread = Math.ceil(shadow.blurCss * dpr * 1.5);
        expect(b.padLeftPx).toBeGreaterThanOrEqual(minSpread);
        expect(b.padRightPx).toBeGreaterThanOrEqual(minSpread);
        expect(b.padBottomPx).toBeGreaterThanOrEqual(
          Math.ceil(shadow.blurCss * dpr * 1.5 + shadow.offsetYCss * dpr)
        );
      }
    }
  });

  it('p = 0 与向上吸入场景下包围盒完整囊括窗口物理范围', () => {
    const rest = computeGenieLayerBounds(0, win, dock, 2);
    expect(rest.originX).toBeLessThanOrEqual(win.left * 2);
    expect(rest.originY).toBeLessThanOrEqual(win.top * 2);
    expect(rest.originX + rest.layerW).toBeGreaterThanOrEqual((win.left + win.width) * 2);
    expect(rest.originY + rest.layerH).toBeGreaterThanOrEqual((win.top + win.height) * 2);

    const up = computeGenieLayerBounds(0.45, { ...win, top: 180 }, topDock, 1.5);
    expect(up.originY).toBeLessThanOrEqual(180 * 1.5);
    expect(up.layerH).toBeGreaterThan(0);
  });
});

describe('drawGenieCanvas2D', () => {
  const win: GenieRect = { left: 160, top: 90, width: 800, height: 500 };
  const dock: GenieRect = { left: 520, top: 640, width: 80, height: 48 };
  const source = { width: 1600, height: 1000 } as unknown as HTMLCanvasElement;

  it('不透明帧（alpha = 1）零填充黑块、零 destination-out，直接在主画布带原始阴影单次合成', () => {
    vi.stubGlobal('Path2D', MockPath2D);

    const cases = [
      { progress: 0, borderRadius: 20 },
      { progress: 0.08, borderRadius: 20 },
      { progress: 0.25, borderRadius: 0 },
    ];

    for (const c of cases) {
      const main = createMockCanvas2D('main', 2560, 1440);
      const { buffers, layer, shadow } = createMockBuffers();

      drawGenieCanvas2D(
        main.ctx,
        source,
        c.progress,
        win,
        dock,
        2,
        1,
        c.borderRadius,
        buffers
      );

      expect(main.calls.filter((x) => x.op === 'fill')).toHaveLength(0);
      expect(main.calls.filter((x) => x.op === 'roundRect')).toHaveLength(0);
      expect(main.calls.filter((x) => x.op === 'clip')).toHaveLength(0);
      expect(layer.calls.filter((x) => x.op === 'roundRect')).toHaveLength(0);

      // alpha = 1 时不走离屏阴影合成，避免无谓扩容与 destination-out 边缘叠色
      expect(shadow.calls).toHaveLength(0);
      expect(shadow.canvas.width).toBe(0);
      expect(shadow.canvas.height).toBe(0);

      const expectedShadow = computeGenieShadowParams(c.progress);
      const mainDraws = main.calls.filter((x) => x.op === 'drawImage');
      expect(mainDraws).toHaveLength(1);
      expect(mainDraws[0].args[0]).toBe(layer.canvas);
      expect(mainDraws[0].globalAlpha).toBe(1);
      expect(mainDraws[0].globalCompositeOperation).toBe('source-over');
      expect(mainDraws[0].shadowColor).toBe(
        `rgba(0, 0, 0, ${expectedShadow.rawAlpha.toFixed(4)})`
      );
      expect(mainDraws[0].shadowBlur).toBeCloseTo(expectedShadow.blurCss * 2, 6);
      expect(mainDraws[0].shadowOffsetX).toBe(0);
      expect(mainDraws[0].shadowOffsetY).toBeCloseTo(expectedShadow.offsetYCss * 2, 6);

      const bounds = computeGenieLayerBounds(c.progress, win, dock, 2);
      expect(mainDraws[0].args.slice(5, 9)).toEqual([
        bounds.originX,
        bounds.originY,
        bounds.layerW,
        bounds.layerH,
      ]);

      // 绘制后主画布阴影属性已清零
      expect(main.rawCtx.shadowColor).toBe('transparent');
      expect(main.rawCtx.shadowBlur).toBe(0);
      expect(main.rawCtx.shadowOffsetX).toBe(0);
      expect(main.rawCtx.shadowOffsetY).toBe(0);

      expect(main.rawCtx.saveCount).toBe(main.rawCtx.restoreCount);
      expect(layer.rawCtx.saveCount).toBe(layer.rawCtx.restoreCount);
      expect(shadow.rawCtx.saveCount).toBe(shadow.rawCtx.restoreCount);
    }
  });

  it('淡出帧（alpha < 1）在离屏画布以 alpha = 1 单次合成阴影与本体（零 destination-out），再整体按 alpha 贴回', () => {
    vi.stubGlobal('Path2D', MockPath2D);

    const cases = [
      { progress: 0, alpha: 0.5, borderRadius: 20 },
      { progress: 0.5, alpha: 0.8, borderRadius: 20 },
    ];

    for (const c of cases) {
      const main = createMockCanvas2D('main', 2560, 1440);
      const { buffers, layer, shadow } = createMockBuffers();

      drawGenieCanvas2D(
        main.ctx,
        source,
        c.progress,
        win,
        dock,
        2,
        c.alpha,
        c.borderRadius,
        buffers
      );

      expect(main.calls.filter((x) => x.op === 'fill')).toHaveLength(0);
      expect(main.calls.filter((x) => x.op === 'roundRect')).toHaveLength(0);
      expect(main.calls.filter((x) => x.op === 'clip')).toHaveLength(0);
      expect(main.calls.every((x) => x.shadowBlur === 0)).toBe(true);
      expect(layer.calls.filter((x) => x.op === 'roundRect')).toHaveLength(0);

      // 严格单次 source-over 合成，严禁 destination-out 挖空导致抗锯齿边重复叠色
      expect(
        shadow.calls.some((x) => x.globalCompositeOperation === 'destination-out')
      ).toBe(false);
      const shadowDraws = shadow.calls.filter((x) => x.op === 'drawImage');
      expect(shadowDraws).toHaveLength(1);
      const expectedRawAlpha = computeGenieShadowParams(c.progress).rawAlpha.toFixed(4);
      expect(shadowDraws[0].globalAlpha).toBe(1);
      expect(shadowDraws[0].globalCompositeOperation).toBe('source-over');
      expect(shadowDraws[0].shadowColor).toBe(`rgba(0, 0, 0, ${expectedRawAlpha})`);
      expect(shadowDraws[0].shadowBlur).toBeGreaterThan(0);

      expect(shadow.rawCtx.shadowColor).toBe('transparent');
      expect(shadow.rawCtx.shadowBlur).toBe(0);
      expect(shadow.rawCtx.shadowOffsetX).toBe(0);
      expect(shadow.rawCtx.shadowOffsetY).toBe(0);

      const mainDraws = main.calls.filter((x) => x.op === 'drawImage');
      expect(mainDraws).toHaveLength(1);
      expect(mainDraws[0].args[0]).toBe(shadow.canvas);
      expect(mainDraws[0].globalAlpha).toBeCloseTo(c.alpha, 6);

      const bounds = computeGenieLayerBounds(c.progress, win, dock, 2);
      expect(mainDraws[0].args.slice(5, 9)).toEqual([
        bounds.originX - bounds.padLeftPx,
        bounds.originY - bounds.padTopPx,
        bounds.shadowW,
        bounds.shadowH,
      ]);

      expect(main.rawCtx.saveCount).toBe(main.rawCtx.restoreCount);
      expect(layer.rawCtx.saveCount).toBe(layer.rawCtx.restoreCount);
      expect(shadow.rawCtx.saveCount).toBe(shadow.rawCtx.restoreCount);
    }
  });

  it('alpha 接近 0 时仅清空主画布并早退，不绘制离屏缓冲', () => {
    const main = createMockCanvas2D('main', 1280, 720);
    const { buffers, layer, shadow } = createMockBuffers();

    drawGenieCanvas2D(main.ctx, source, 0.3, win, dock, 1, 0.001, 20, buffers);

    expect(main.calls.map((x) => x.op)).toEqual(['setTransform', 'clearRect']);
    expect(layer.calls).toHaveLength(0);
    expect(shadow.calls).toHaveLength(0);
  });

  it('形变极微弱（p <= 0.025 且边缘偏移不足 0.75px）时切回整图绘制，且条带阶段使用互补像素行 clip', () => {
    vi.stubGlobal('Path2D', MockPath2D);

    const flatMain = createMockCanvas2D('main', 2560, 1440);
    const flatBuf = createMockBuffers();
    drawGenieCanvas2D(
      flatMain.ctx,
      source,
      0.008,
      win,
      dock,
      2,
      1,
      20,
      flatBuf.buffers,
      { blurCss: 64, offsetYCss: 24, rawAlpha: 0.34 }
    );
    expect(flatBuf.layer.calls.filter((x) => x.op === 'clip')).toHaveLength(0);
    expect(flatBuf.layer.calls.filter((x) => x.op === 'drawImage')).toHaveLength(1);
    const flatMainDraw = flatMain.calls.find((x) => x.op === 'drawImage');
    expect(flatMainDraw?.shadowBlur).toBeCloseTo(
      computeGenieShadowParams(0.008, { blurCss: 64, offsetYCss: 24, rawAlpha: 0.34 }).blurCss * 2,
      4
    );

    const midMain = createMockCanvas2D('main', 2560, 1440);
    const midBuf = createMockBuffers();
    drawGenieCanvas2D(midMain.ctx, source, 0.4, win, dock, 2, 1, 20, midBuf.buffers);
    const rectClips = midBuf.layer.calls.filter((x) => x.op === 'rect');
    expect(rectClips.length).toBeGreaterThan(70);
    // 相邻条带的整数物理像素区间必须严格首尾相接、零重叠零间隙
    for (let i = 1; i < rectClips.length; i += 1) {
      const prevY = rectClips[i - 1].args[1] as number;
      const prevH = rectClips[i - 1].args[3] as number;
      const currY = rectClips[i].args[1] as number;
      expect(currY).toBe(prevY + prevH);
    }
    expect(midBuf.layer.rawCtx.saveCount).toBe(midBuf.layer.rawCtx.restoreCount);
  });
});

describe('buildSnapshotSvgMarkup', () => {
  it('foreignObject 宽高使用逻辑像素而非百分比，确保 dpr < 1 超宽屏不裁切右侧与底部', () => {
    const ultrawide = buildSnapshotSvgMarkup('<div/>', 2048, 1152, 2560, 1440, 0.8);
    expect(ultrawide).toContain('width="2048" height="1152"');
    expect(ultrawide).toContain(
      '<foreignObject width="2560" height="1440" transform="scale(0.8)">'
    );
    expect(ultrawide).not.toContain('width="100%"');

    const hidpi = buildSnapshotSvgMarkup('<div/>', 1600, 1000, 800, 500, 2);
    expect(hidpi).toContain('width="1600" height="1000"');
    expect(hidpi).toContain(
      '<foreignObject width="800" height="500" transform="scale(2)">'
    );

    const withFont = buildSnapshotSvgMarkup(
      '<div/>',
      1600,
      1000,
      800,
      500,
      2,
      '@font-face{font-family:"San Francisco Display";src:url("data:font/otf;base64,AA==") format("opentype");}' +
        SNAPSHOT_DEFAULT_SCROLLBAR_CSS
    );
    expect(withFont).toContain('<defs><style><![CDATA[@font-face');
    expect(withFont).toContain('data:font/otf;base64,AA==');
    expect(withFont).toContain('::-webkit-scrollbar{width:6px;height:6px;}');
    expect(withFont).toContain('[data-genie-nosb="1"]::-webkit-scrollbar');
  });
});

describe('resolveFallbackSnapshotRadius', () => {
  it('有 CSS 圆角时按快照 DPR 缩放并反算一致值', () => {
    expect(resolveFallbackSnapshotRadius(1600, 1000, 2, 20)).toEqual({
      radiusPx: 40,
      cssBorderRadius: 20,
    });
    expect(resolveFallbackSnapshotRadius(1200, 800, 1.5, 16)).toEqual({
      radiusPx: 24,
      cssBorderRadius: 16,
    });
  });

  it('显式传入 0（全屏直角）时严格保留直角，不强行回退为圆角', () => {
    expect(resolveFallbackSnapshotRadius(1920, 1080, 2, 0)).toEqual({
      radiusPx: 0,
      cssBorderRadius: 0,
    });
  });

  it('未传或非法 CSS 圆角时使用默认兜底物理圆角并返回一致的 CSS borderRadius', () => {
    expect(resolveFallbackSnapshotRadius(1000, 500, 2, undefined)).toEqual({
      radiusPx: 20,
      cssBorderRadius: 10,
    });
    expect(resolveFallbackSnapshotRadius(2000, 1200, 2, -4)).toEqual({
      radiusPx: 24,
      cssBorderRadius: 12,
    });
  });

  it('圆角超过短边一半时自动钳制', () => {
    expect(resolveFallbackSnapshotRadius(100, 60, 2, 50)).toEqual({
      radiusPx: 30,
      cssBorderRadius: 15,
    });
  });
});
