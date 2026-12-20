import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveGlassTokens,
  luminanceFromHexColor,
  relativeLuminanceFromRgb,
} from '../wallpaperLuminance';

describe('wallpaperLuminance', () => {
  it('computes Rec. 709 relative luminance accurately', () => {
    expect(relativeLuminanceFromRgb(0, 0, 0)).toBe(0);
    expect(relativeLuminanceFromRgb(255, 255, 255)).toBeCloseTo(1, 5);
    expect(relativeLuminanceFromRgb(255, 0, 0)).toBeCloseTo(0.2126, 4);
  });

  it('parses 3-digit and 6-digit hex colors', () => {
    expect(luminanceFromHexColor('#000')).toBe(0);
    expect(luminanceFromHexColor('#fff')).toBeCloseTo(1, 5);
    expect(luminanceFromHexColor('#16191f')).toBeLessThan(0.15);
    expect(luminanceFromHexColor('invalid')).toBeNull();
  });

  it('adds dark contrast tint and stronger text shadow for bright wallpapers', () => {
    const darkTokens = computeAdaptiveGlassTokens({ overall: 0.18, dock: 0.15 });
    const brightTokens = computeAdaptiveGlassTokens({ overall: 0.9, dock: 0.88 });

    expect(darkTokens.glassBg).not.toContain('rgba(28, 30, 36');
    expect(brightTokens.glassBg).toContain('rgba(28, 30, 36');
    expect(brightTokens.dockBg).toContain('rgba(24, 26, 32');
    expect(brightTokens.glassTextShadow).not.toBe(darkTokens.glassTextShadow);
  });
});
