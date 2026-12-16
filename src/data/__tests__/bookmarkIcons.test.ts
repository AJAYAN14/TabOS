import { describe, expect, it } from 'vitest';

const svgModules = import.meta.glob<string>('../../../public/static/images/bookmarks/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const svgEntries = Object.entries(svgModules).map(([filePath, content]) => ({
  fileName: filePath.split('/').pop() ?? filePath,
  content,
}));

describe('built-in bookmark SVG assets', () => {
  it('has built-in SVG assets to verify', () => {
    expect(svgEntries.length).toBeGreaterThan(0);
  });

  it.each(svgEntries)('$fileName uses a 1:1 square viewBox with full-bleed background rect', ({ fileName, content }) => {
    const vbMatch = content.match(/viewBox="([^"]+)"/);
    expect(vbMatch, `${fileName} must declare viewBox`).not.toBeNull();

    const parts = vbMatch![1].trim().split(/[\s,]+/).map(Number);
    expect(parts).toHaveLength(4);
    const [vx, vy, vw, vh] = parts;
    expect(vw).toBeGreaterThan(0);
    expect(vh).toBeGreaterThan(0);
    expect(vw, `${fileName} viewBox width and height must be equal`).toBe(vh);

    const rectMatches = [...content.matchAll(/<rect\b([^>]*)\/?>/gi)];
    const hasFullBleedRect = rectMatches.some((m) => {
      const attrs = m[1];
      const rx = Number(attrs.match(/\bx="([^"]+)"/)?.[1] ?? 0);
      const ry = Number(attrs.match(/\by="([^"]+)"/)?.[1] ?? 0);
      const rw = Number(attrs.match(/\bwidth="([^"]+)"/)?.[1] ?? NaN);
      const rh = Number(attrs.match(/\bheight="([^"]+)"/)?.[1] ?? NaN);
      return rx <= vx && ry <= vy && rw >= vw && rh >= vh;
    });
    expect(hasFullBleedRect, `${fileName} must include a full-bleed background <rect>`).toBe(true);

    const hasWhiteRect = rectMatches.some((m) =>
      /\bfill="#fff(?:fff)?"/i.test(m[1])
    );
    if (hasWhiteRect) {
      const hasOuterBoxMaskPath = new RegExp(
        `\\bd="(?:M0\\s+0|M${vw}\\s+0H0v${vh}h${vw}|[^"]*V0H0v${vh}h${vw})`,
        'i'
      ).test(content);
      expect(
        hasOuterBoxMaskPath,
        `${fileName} must not stack a full-canvas cutout path on top of a white <rect>`
      ).toBe(false);
    }
  });
});
