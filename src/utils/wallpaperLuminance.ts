export interface WallpaperLuminanceResult {
  overall: number;
  dock: number;
}

export interface AdaptiveGlassTokens {
  glassBg: string;
  glassBorder: string;
  glassHighlight: string;
  glassTextShadow: string;
  glassLightTextShadow: string;
  dockBg: string;
  dockBorder: string;
  dockHighlight: string;
  dockSpecular: string;
  widgetGlassBg: string;
  widgetGlassBorder: string;
}

export const DEFAULT_DARK_LABEL_SHADOW =
  '0 1px 2px rgba(0, 0, 0, 0.58), 0 2px 8px rgba(0, 0, 0, 0.38)';
export const DEFAULT_LIGHT_LABEL_SHADOW =
  '0 1px 2px rgba(255, 255, 255, 0.65), 0 0 8px rgba(255, 255, 255, 0.40)';

const DARK_TEXT_LUMINANCE_THRESHOLD = 0.45;

const SAMPLE_WIDTH = 32;
const SAMPLE_HEIGHT = 18;
const DEFAULT_LUMINANCE = 0.45;
const luminanceCache = new Map<string, WallpaperLuminanceResult>();

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LUMINANCE;
  return Math.max(0, Math.min(1, value));
}

export function relativeLuminanceFromRgb(r: number, g: number, b: number): number {
  return clamp01((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
}

export function luminanceFromHexColor(hex?: string | null): number | null {
  if (!hex) return null;
  const normalized = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
    const r = parseInt(normalized[0] + normalized[0], 16);
    const g = parseInt(normalized[1] + normalized[1], 16);
    const b = parseInt(normalized[2] + normalized[2], 16);
    return relativeLuminanceFromRgb(r, g, b);
  }
  if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    return relativeLuminanceFromRgb(r, g, b);
  }
  return null;
}

export function getAdaptiveLabelTextShadow(textColor?: string | null): string {
  const lum = luminanceFromHexColor(textColor);
  if (lum !== null && lum < DARK_TEXT_LUMINANCE_THRESHOLD) {
    return `var(--glass-light-text-shadow, ${DEFAULT_LIGHT_LABEL_SHADOW})`;
  }
  return `var(--glass-text-shadow, ${DEFAULT_DARK_LABEL_SHADOW})`;
}

export function computeAdaptiveGlassTokens(
  luminance: WallpaperLuminanceResult
): AdaptiveGlassTokens {
  const overall = clamp01(luminance.overall);
  const dock = clamp01(luminance.dock);

  const brightMain = Math.max(0, (overall - 0.52) / 0.48);
  const darkMain = Math.max(0, (0.48 - overall) / 0.48);
  const brightDock = Math.max(0, (dock - 0.52) / 0.48);

  const folderTopAlpha = (0.3 - brightMain * 0.1).toFixed(3);
  const folderBottomAlpha = (0.17 - brightMain * 0.05).toFixed(3);
  const folderDarkTint = (brightMain * 0.22).toFixed(3);
  const glassBg =
    brightMain > 0.08
      ? `linear-gradient(155deg, rgba(28, 30, 36, ${folderDarkTint}) 0%, rgba(18, 20, 26, ${(
          brightMain * 0.34
        ).toFixed(3)}) 100%), linear-gradient(155deg, rgba(255, 255, 255, ${folderTopAlpha}) 0%, rgba(255, 255, 255, ${folderBottomAlpha}) 100%)`
      : `linear-gradient(155deg, rgba(255, 255, 255, ${folderTopAlpha}) 0%, rgba(255, 255, 255, ${folderBottomAlpha}) 100%)`;

  const glassBorder = `rgba(255, 255, 255, ${(0.36 - brightMain * 0.08).toFixed(3)})`;
  const glassHighlight = `rgba(255, 255, 255, ${(0.44 - brightMain * 0.1).toFixed(3)})`;
  const glassTextShadow = `0 1px 2px rgba(0, 0, 0, ${(0.55 + brightMain * 0.25).toFixed(
    2
  )}), 0 2px ${Math.round(6 + brightMain * 6)}px rgba(0, 0, 0, ${(
    0.36 +
    brightMain * 0.26
  ).toFixed(2)})`;
  const glassLightTextShadow = `0 1px 2px rgba(255, 255, 255, ${(
    0.55 +
    darkMain * 0.3
  ).toFixed(2)}), 0 0 ${Math.round(6 + darkMain * 6)}px rgba(255, 255, 255, ${(
    0.3 +
    darkMain * 0.3
  ).toFixed(2)})`;

  const dockLightTop = (0.38 - brightDock * 0.12).toFixed(3);
  const dockLightBottom = (0.22 - brightDock * 0.08).toFixed(3);
  const dockBg =
    brightDock > 0.1
      ? `linear-gradient(180deg, rgba(24, 26, 32, ${(brightDock * 0.26).toFixed(
          3
        )}) 0%, rgba(24, 26, 32, ${(brightDock * 0.34).toFixed(
          3
        )}) 100%), linear-gradient(160deg, rgba(255, 255, 255, ${dockLightTop}) 0%, rgba(255, 255, 255, ${dockLightBottom}) 100%)`
      : `linear-gradient(160deg, rgba(255, 255, 255, ${dockLightTop}) 0%, rgba(255, 255, 255, ${dockLightBottom}) 100%)`;

  const dockBorder = `rgba(255, 255, 255, ${(0.34 - brightDock * 0.08).toFixed(3)})`;
  const dockHighlight = `rgba(255, 255, 255, ${(0.52 - brightDock * 0.14).toFixed(3)})`;
  const dockSpecular = `rgba(255, 255, 255, ${(0.28 - brightDock * 0.08).toFixed(3)})`;

  const widgetDarkAlpha = (0.26 + brightMain * 0.22).toFixed(3);
  const widgetGlassBg = `linear-gradient(155deg, rgba(255, 255, 255, ${(
    0.22 -
    brightMain * 0.08
  ).toFixed(3)}) 0%, rgba(255, 255, 255, 0.05) 46%, rgba(16, 18, 24, 0.12) 100%), rgba(24, 26, 32, ${widgetDarkAlpha})`;
  const widgetGlassBorder = `rgba(255, 255, 255, ${(0.32 - brightMain * 0.08).toFixed(3)})`;

  return {
    glassBg,
    glassBorder,
    glassHighlight,
    glassTextShadow,
    glassLightTextShadow,
    dockBg,
    dockBorder,
    dockHighlight,
    dockSpecular,
    widgetGlassBg,
    widgetGlassBorder,
  };
}

export function applyAdaptiveGlassTokens(luminance: WallpaperLuminanceResult): void {
  if (typeof document === 'undefined') return;
  const tokens = computeAdaptiveGlassTokens(luminance);
  const root = document.documentElement;
  root.style.setProperty('--glass-bg', tokens.glassBg);
  root.style.setProperty('--glass-border', tokens.glassBorder);
  root.style.setProperty('--glass-highlight', tokens.glassHighlight);
  root.style.setProperty('--glass-text-shadow', tokens.glassTextShadow);
  root.style.setProperty('--glass-light-text-shadow', tokens.glassLightTextShadow);
  root.style.setProperty('--dock-glass-bg', tokens.dockBg);
  root.style.setProperty('--dock-glass-border', tokens.dockBorder);
  root.style.setProperty('--dock-glass-highlight', tokens.dockHighlight);
  root.style.setProperty('--dock-glass-specular', tokens.dockSpecular);
  root.style.setProperty('--widget-glass-bg', tokens.widgetGlassBg);
  root.style.setProperty('--widget-glass-border', tokens.widgetGlassBorder);
}

function sampleImageElementLuminance(img: HTMLImageElement): WallpaperLuminanceResult | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(img, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const { data } = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);

    let overallSum = 0;
    let overallCount = 0;
    let dockSum = 0;
    let dockCount = 0;
    const dockStartRow = Math.floor(SAMPLE_HEIGHT * 0.72);

    for (let y = 0; y < SAMPLE_HEIGHT; y += 1) {
      for (let x = 0; x < SAMPLE_WIDTH; x += 1) {
        const idx = (y * SAMPLE_WIDTH + x) * 4;
        const lum = relativeLuminanceFromRgb(data[idx], data[idx + 1], data[idx + 2]);
        overallSum += lum;
        overallCount += 1;
        if (y >= dockStartRow) {
          dockSum += lum;
          dockCount += 1;
        }
      }
    }

    return {
      overall: overallCount > 0 ? overallSum / overallCount : DEFAULT_LUMINANCE,
      dock: dockCount > 0 ? dockSum / dockCount : DEFAULT_LUMINANCE,
    };
  } catch {
    return null;
  }
}

export async function measureWallpaperLuminance(
  src: string,
  fallbackHex?: string | null
): Promise<WallpaperLuminanceResult> {
  const cached = luminanceCache.get(src);
  if (cached) return cached;

  const fallbackVal = luminanceFromHexColor(fallbackHex) ?? DEFAULT_LUMINANCE;
  const fallbackResult: WallpaperLuminanceResult = {
    overall: fallbackVal,
    dock: fallbackVal,
  };

  if (typeof window === 'undefined' || !src) {
    return fallbackResult;
  }

  const measured = await new Promise<WallpaperLuminanceResult | null>((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => {
      resolve(sampleImageElementLuminance(img));
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = src;
  });

  const result = measured ?? fallbackResult;
  luminanceCache.set(src, result);
  return result;
}
