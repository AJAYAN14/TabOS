import { describe, expect, it } from 'vitest';
import {
  computeCategoryMorphGeometry,
  POD_RADIUS_RATIO,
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
