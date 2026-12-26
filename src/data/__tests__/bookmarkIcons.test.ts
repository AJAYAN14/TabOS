import { describe, expect, it } from 'vitest';
import { PRESET_SITE_CATEGORIES, PRESET_SITES } from '../presets';

const svgModules = import.meta.glob<string>('../../../public/static/images/bookmarks/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const allBookmarkAssetPaths = new Set(
  Object.keys(
    import.meta.glob('../../../public/static/images/bookmarks/*.{svg,png,webp,jpg,jpeg}', {
      eager: false,
    })
  ).map((filePath) => filePath.split('/').pop() ?? filePath)
);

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

      // 防套娃：禁止在白底 <rect> 内部再缩放包裹自带圆角正方形底框的满幅 App 图标
      const insetGroup = content.match(/<g\b[^>]*transform="translate\([^)]*\)\s*scale\([^)]*\)"[^>]*>([\s\S]*?)<\/g>/i);
      if (insetGroup) {
        const innerWithoutMasks = insetGroup[1].replace(/<mask\b[\s\S]*?<\/mask>/gi, '');
        const hasSquareRoundedBgRect = [...innerWithoutMasks.matchAll(/<rect\b([^>]*)\/?>/gi)].some((m) => {
          const attrs = m[1];
          const fill = attrs.match(/\bfill="([^"]+)"/i)?.[1] ?? '';
          const rx = Number(attrs.match(/\brx="([^"]+)"/i)?.[1] ?? 0);
          const rw = Number(attrs.match(/\bwidth="([^"]+)"/i)?.[1] ?? 0);
          const rh = Number(attrs.match(/\bheight="([^"]+)"/i)?.[1] ?? 0);
          return (
            rx > 0 &&
            rw > 0 &&
            rh > 0 &&
            Math.abs(rw - rh) / Math.max(rw, rh) < 0.1 &&
            fill !== '' &&
            fill !== 'none' &&
            !/^#fff(?:fff)?$/i.test(fill)
          );
        });
        const firstSubpath = innerWithoutMasks.match(/<path\b([^>]*)\/?>/i);
        const pFill = firstSubpath?.[1].match(/\bfill="([^"]+)"/i)?.[1] ?? '';
        const pRule = firstSubpath?.[1].match(/\bfill-rule="evenodd"/i);
        const isGradientRoundedTile = /^url\(#/i.test(pFill) && Boolean(pRule);
        expect(
          hasSquareRoundedBgRect || isGradientRoundedTile,
          `${fileName} must not wrap a rounded App icon tile inside a white padded <rect>`
        ).toBe(false);
      }
    }
  });
});

describe('PRESET_SITES icon hygiene', () => {
  it('never references external tiles.tabrr.com icons', () => {
    const external = PRESET_SITES.filter((s) => s.icon?.includes('tiles.tabrr.com'));
    expect(external.map((s) => `${s.category}:${s.title}`)).toEqual([]);
  });

  it('assigns a local icon to every preset site', () => {
    const missing = PRESET_SITES.filter((s) => !s.icon?.startsWith('./static/images/bookmarks/'));
    expect(missing.map((s) => `${s.category}:${s.title}`)).toEqual([]);
  });

  it('references only existing local bookmark icon files', () => {
    const missing: string[] = [];
    for (const site of PRESET_SITES) {
      if (!site.icon) continue;
      const m = site.icon.match(/^\.\/static\/images\/bookmarks\/(.+)$/);
      if (!m) continue;
      if (!allBookmarkAssetPaths.has(m[1])) {
        missing.push(`${site.title} -> ${site.icon}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('has no duplicate URLs within the same category', () => {
    const duplicates: string[] = [];
    for (const cat of PRESET_SITE_CATEGORIES) {
      const seen = new Set<string>();
      for (const site of PRESET_SITES.filter((s) => s.category === cat.id)) {
        const key = site.url.replace(/\/+$/, '').toLowerCase();
        if (seen.has(key)) {
          duplicates.push(`${cat.id}:${site.title} (${site.url})`);
        }
        seen.add(key);
      }
    }
    expect(duplicates).toEqual([]);
  });

  it('uses distinct icons across the first 7 visible slots of each category', () => {
    const collisions: string[] = [];
    for (const cat of PRESET_SITE_CATEGORIES) {
      const top = PRESET_SITES.filter((s) => s.category === cat.id).slice(0, 7);
      const seenIcons = new Map<string, string>();
      for (const site of top) {
        if (!site.icon) continue;
        const prev = seenIcons.get(site.icon);
        if (prev) {
          collisions.push(`${cat.id}: ${prev} & ${site.title} share ${site.icon}`);
        } else {
          seenIcons.set(site.icon, site.title);
        }
      }
    }
    expect(collisions).toEqual([]);
  });
});
