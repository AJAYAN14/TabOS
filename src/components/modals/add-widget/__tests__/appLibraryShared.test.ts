import { describe, expect, it } from 'vitest';
import {
  APP_LIBRARY_ICON_RADIUS_RATIO,
  computeCategoryMorphGeometry,
  computeOverlayEnterGeometry,
  interpolateOverlayShellPose,
  POD_COLLAPSE_RESPONSE,
  POD_RADIUS_RATIO,
  unscaleStageOriginRect,
} from '../appLibraryShared';

describe('computeCategoryMorphGeometry', () => {
  it('正常矩形原点与目标面板返回有效几何参数', () => {
    const origin = { left: 100, top: 200, width: 160, height: 160 };
    const target = { left: 300, top: 100, width: 640, height: 480 };

    const geom = computeCategoryMorphGeometry(origin, target, 30);

    expect(geom.hasOrigin).toBe(true);
    expect(geom.tw).toBe(640);
    expect(geom.th).toBe(480);
    expect(geom.targetCenterX).toBe(620);
    expect(geom.targetCenterY).toBe(340);
    expect(geom.dx).toBe(180 - 620);
    expect(geom.dy).toBe(280 - 340);
    expect(geom.s0).toBeCloseTo(160 / 480, 6);
    expect(geom.localW0).toBeCloseTo(480, 6);
    expect(geom.localH0).toBeCloseTo(480, 6);
    expect(geom.insetX0).toBeCloseTo(80, 6);
    expect(geom.insetY0).toBeCloseTo(0, 6);
    expect(geom.r0).toBeCloseTo((160 * POD_RADIUS_RATIO) / geom.s0, 6);
    expect(geom.targetRadius).toBe(30);
  });

  it('缺失 origin 或 target 时回退至 hasOrigin=false 并保留默认尺寸', () => {
    const target = { left: 40, top: 60, width: 500, height: 300 };

    const noOrigin = computeCategoryMorphGeometry(null, target, 24);
    expect(noOrigin).toEqual({
      hasOrigin: false,
      targetCenterX: 290,
      targetCenterY: 210,
      tw: 500,
      th: 300,
      dx: 0,
      dy: 16,
      s0: 0.9,
      localW0: 500,
      localH0: 300,
      insetX0: 0,
      insetY0: 0,
      r0: 24,
      targetRadius: 24,
    });

    const noTarget = computeCategoryMorphGeometry(
      { left: 10, top: 20, width: 100, height: 100 },
      undefined,
      20
    );
    expect(noTarget.hasOrigin).toBe(false);
    expect(noTarget.tw).toBe(640);
    expect(noTarget.th).toBe(320);
    expect(noTarget.targetCenterX).toBe(320);
    expect(noTarget.targetCenterY).toBe(160);
  });

  it('退化零尺寸或负尺寸时触发安全回退', () => {
    const validTarget = { left: 0, top: 0, width: 400, height: 200 };
    const zeroOrigin = computeCategoryMorphGeometry(
      { left: 10, top: 10, width: 0, height: 120 },
      validTarget,
      30
    );
    expect(zeroOrigin.hasOrigin).toBe(false);

    const negOrigin = computeCategoryMorphGeometry(
      { left: 10, top: 10, width: 120, height: -5 },
      validTarget,
      30
    );
    expect(negOrigin.hasOrigin).toBe(false);

    const negTarget = computeCategoryMorphGeometry(
      { left: 10, top: 10, width: 120, height: 120 },
      { left: 50, top: 60, width: 0, height: -10 },
      30
    );
    expect(negTarget.hasOrigin).toBe(false);
    expect(negTarget.tw).toBe(1);
    expect(negTarget.th).toBe(1);
    expect(negTarget.targetCenterX).toBe(50.5);
    expect(negTarget.targetCenterY).toBe(60.5);
  });

  it('targetRadius 小于 12 时被钳制到下限 12', () => {
    const origin = { left: 0, top: 0, width: 120, height: 120 };
    const target = { left: 0, top: 0, width: 400, height: 300 };

    expect(computeCategoryMorphGeometry(origin, target, 4).targetRadius).toBe(12);
    expect(computeCategoryMorphGeometry(origin, target, -20).targetRadius).toBe(12);
    expect(computeCategoryMorphGeometry(null, target, 0).targetRadius).toBe(12);
    expect(computeCategoryMorphGeometry(null, target, 0).r0).toBe(12);
  });

  it('极小原点相对于超大面板时缩放比 s0 被钳制到下限 0.08', () => {
    const origin = { left: 0, top: 0, width: 10, height: 10 };
    const target = { left: 0, top: 0, width: 1000, height: 1000 };

    const geom = computeCategoryMorphGeometry(origin, target, 30);
    expect(geom.hasOrigin).toBe(true);
    expect(geom.s0).toBe(0.08);
    expect(geom.localW0).toBeCloseTo(125, 6);
    expect(geom.localH0).toBeCloseTo(125, 6);
    expect(geom.insetX0).toBeCloseTo((1000 - 125) / 2, 6);
    expect(geom.insetY0).toBeCloseTo((1000 - 125) / 2, 6);
  });

  it('高瘦 Pod 或目标面板较矮时允许 s0 > 1 且保持等比覆盖', () => {
    const tallOrigin = { left: 20, top: 40, width: 120, height: 360 };
    const shortTarget = { left: 100, top: 100, width: 600, height: 240 };

    const geom = computeCategoryMorphGeometry(tallOrigin, shortTarget, 30);
    expect(geom.hasOrigin).toBe(true);
    expect(geom.s0).toBeCloseTo(1.5, 6);
    expect(geom.localW0).toBeCloseTo(80, 6);
    expect(geom.localH0).toBeCloseTo(240, 6);
    expect(geom.insetX0).toBeCloseTo(260, 6);
    expect(geom.insetY0).toBeCloseTo(0, 6);
    expect(geom.r0).toBeCloseTo((120 * POD_RADIUS_RATIO) / 1.5, 6);
  });

  it('NaN 输入按既有现状传播（原函数未做 Number.isFinite 守卫）', () => {
    const geomWithNaNOrigin = computeCategoryMorphGeometry(
      { left: 0, top: 0, width: Number.NaN, height: 100 },
      { left: 0, top: 0, width: 400, height: 200 },
      30
    );
    expect(geomWithNaNOrigin.hasOrigin).toBe(true);
    expect(Number.isNaN(geomWithNaNOrigin.s0)).toBe(true);
    expect(Number.isNaN(geomWithNaNOrigin.dx)).toBe(true);

    const geomWithNaNRadius = computeCategoryMorphGeometry(
      null,
      { left: 0, top: 0, width: 400, height: 200 },
      Number.NaN
    );
    expect(Number.isNaN(geomWithNaNRadius.targetRadius)).toBe(true);
  });
});

describe('computeOverlayEnterGeometry & interpolateOverlayShellPose', () => {
  it('Dock 正方形图标源矩形生成精确起点圆角与全屏直角终点', () => {
    const origin = { left: 680, top: 820, width: 56, height: 56 };
    const geom = computeOverlayEnterGeometry(origin, 1440, 900);

    expect(geom.hasOrigin).toBe(true);
    expect(geom.from.left).toBe(680);
    expect(geom.from.top).toBe(820);
    expect(geom.from.width).toBe(56);
    expect(geom.from.height).toBe(56);
    expect(geom.from.radius).toBeCloseTo(56 * APP_LIBRARY_ICON_RADIUS_RATIO, 6);
    expect(geom.to).toEqual({
      left: 0,
      top: 0,
      width: 1440,
      height: 900,
      radius: 0,
    });
  });

  it('外部扁矩形菜单项优先使用捕获的真实圆角并钳制在短边一半以内', () => {
    const menuOrigin = {
      left: 220,
      top: 180,
      width: 184,
      height: 32,
      radiusPx: 9,
    };
    const geom = computeOverlayEnterGeometry(menuOrigin, 1280, 800);
    expect(geom.hasOrigin).toBe(true);
    expect(geom.from.radius).toBe(9);

    const oversizedRadiusOrigin = {
      left: 100,
      top: 100,
      width: 160,
      height: 28,
      radiusPx: 99,
    };
    const clampedGeom = computeOverlayEnterGeometry(oversizedRadiusOrigin, 1280, 800);
    expect(clampedGeom.from.radius).toBe(14);
  });

  it('缺失或非法源矩形时安全回退至居中微缩起点', () => {
    const fallback = computeOverlayEnterGeometry(null, 1000, 600);
    expect(fallback.hasOrigin).toBe(false);
    expect(fallback.from.width).toBeCloseTo(940, 6);
    expect(fallback.from.height).toBeCloseTo(564, 6);
    expect(fallback.to.width).toBe(1000);
    expect(fallback.to.height).toBe(600);
    expect(fallback.to.radius).toBe(0);

    const invalid = computeOverlayEnterGeometry(
      { left: 10, top: 10, width: 0, height: -20 },
      0,
      Number.NaN
    );
    expect(invalid.hasOrigin).toBe(false);
    expect(invalid.viewportWidth).toBe(1);
    expect(invalid.viewportHeight).toBe(1);
  });

  it('interpolateOverlayShellPose 在首尾与中间进度保持严格连续且圆角合法', () => {
    const from = { left: 600, top: 800, width: 60, height: 60, radius: 15.36 };
    const to = { left: 0, top: 0, width: 1440, height: 900, radius: 0 };

    expect(interpolateOverlayShellPose(from, to, 0)).toEqual(from);
    expect(interpolateOverlayShellPose(from, to, 1)).toEqual(to);

    const mid = interpolateOverlayShellPose(from, to, 0.5);
    expect(mid.left).toBeCloseTo(300, 6);
    expect(mid.top).toBeCloseTo(400, 6);
    expect(mid.width).toBeCloseTo(750, 6);
    expect(mid.height).toBeCloseTo(480, 6);
    expect(mid.radius).toBeCloseTo(7.68, 6);
  });
});

describe('unscaleStageOriginRect & POD_COLLAPSE_RESPONSE', () => {
  it('收起弹簧响应时间更新为 0.26s', () => {
    expect(POD_COLLAPSE_RESPONSE).toBe(0.26);
  });

  it('当网格舞台处于微缩态时精确逆还原卡片在 scale(1) 下的静止视口矩形', () => {
    const unscaledStage = { left: 100, top: 80, width: 1000, height: 600 };
    const unscaledPod = { left: 160, top: 140, width: 180, height: 180 };
    const scale = 0.974;

    const stageCx = unscaledStage.left + unscaledStage.width / 2;
    const stageCy = unscaledStage.top + unscaledStage.height / 2;
    const scaledStage = {
      left: stageCx - (unscaledStage.width * scale) / 2,
      top: stageCy - (unscaledStage.height * scale) / 2,
      width: unscaledStage.width * scale,
      height: unscaledStage.height * scale,
    };

    const podCx = unscaledPod.left + unscaledPod.width / 2;
    const podCy = unscaledPod.top + unscaledPod.height / 2;
    const scaledPodCx = stageCx + (podCx - stageCx) * scale;
    const scaledPodCy = stageCy + (podCy - stageCy) * scale;
    const scaledPod = {
      left: scaledPodCx - (unscaledPod.width * scale) / 2,
      top: scaledPodCy - (unscaledPod.height * scale) / 2,
      width: unscaledPod.width * scale,
      height: unscaledPod.height * scale,
    };

    const restored = unscaleStageOriginRect(scaledPod, scaledStage, scale);
    expect(restored).not.toBeNull();
    expect(restored!.left).toBeCloseTo(unscaledPod.left, 6);
    expect(restored!.top).toBeCloseTo(unscaledPod.top, 6);
    expect(restored!.width).toBeCloseTo(unscaledPod.width, 6);
    expect(restored!.height).toBeCloseTo(unscaledPod.height, 6);
  });

  it('scale=1 或舞台矩形缺失时原样返回源矩形，源矩形非法时返回 null', () => {
    const pod = { left: 50, top: 60, width: 140, height: 140 };
    const stage = { left: 0, top: 0, width: 800, height: 600 };

    expect(unscaleStageOriginRect(pod, stage, 1)).toEqual(pod);
    expect(unscaleStageOriginRect(pod, null, 0.97)).toEqual(pod);
    expect(unscaleStageOriginRect(null, stage, 0.97)).toBeNull();
    expect(
      unscaleStageOriginRect({ left: 0, top: 0, width: 0, height: 100 }, stage, 0.97)
    ).toBeNull();
  });
});
