import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LANGS,
  getT,
  isSupportedLang,
  normalizeLang,
} from '../index';
import { zh } from '../locales/zh';
import { zhTW } from '../locales/zh-TW';
import { en } from '../locales/en';
import { ja } from '../locales/ja';
import { ko } from '../locales/ko';
import { es } from '../locales/es';
import { fr } from '../locales/fr';
import { de } from '../locales/de';
import { zhCore } from '../locales/zh/core';
import { zhSettings } from '../locales/zh/settings';
import { zhProductivity } from '../locales/zh/productivity';
import { zhWeather } from '../locales/zh/weather';
import { zhBrowser } from '../locales/zh/browser';
import { zhWidgets } from '../locales/zh/widgets';
import { zhAi } from '../locales/zh/ai';
import { zhTwCore } from '../locales/zh-TW/core';
import { zhTwSettings } from '../locales/zh-TW/settings';
import { zhTwProductivity } from '../locales/zh-TW/productivity';
import { zhTwWeather } from '../locales/zh-TW/weather';
import { zhTwBrowser } from '../locales/zh-TW/browser';
import { zhTwWidgets } from '../locales/zh-TW/widgets';
import { zhTwAi } from '../locales/zh-TW/ai';
import { enCore } from '../locales/en/core';
import { enSettings } from '../locales/en/settings';
import { enProductivity } from '../locales/en/productivity';
import { enWeather } from '../locales/en/weather';
import { enBrowser } from '../locales/en/browser';
import { enWidgets } from '../locales/en/widgets';
import { enAi } from '../locales/en/ai';
import { jaCore } from '../locales/ja/core';
import { jaSettings } from '../locales/ja/settings';
import { jaProductivity } from '../locales/ja/productivity';
import { jaWeather } from '../locales/ja/weather';
import { jaBrowser } from '../locales/ja/browser';
import { jaWidgets } from '../locales/ja/widgets';
import { jaAi } from '../locales/ja/ai';
import { koCore } from '../locales/ko/core';
import { koSettings } from '../locales/ko/settings';
import { koProductivity } from '../locales/ko/productivity';
import { koWeather } from '../locales/ko/weather';
import { koBrowser } from '../locales/ko/browser';
import { koWidgets } from '../locales/ko/widgets';
import { koAi } from '../locales/ko/ai';
import { esCore } from '../locales/es/core';
import { esSettings } from '../locales/es/settings';
import { esProductivity } from '../locales/es/productivity';
import { esWeather } from '../locales/es/weather';
import { esBrowser } from '../locales/es/browser';
import { esWidgets } from '../locales/es/widgets';
import { esAi } from '../locales/es/ai';
import { frCore } from '../locales/fr/core';
import { frSettings } from '../locales/fr/settings';
import { frProductivity } from '../locales/fr/productivity';
import { frWeather } from '../locales/fr/weather';
import { frBrowser } from '../locales/fr/browser';
import { frWidgets } from '../locales/fr/widgets';
import { frAi } from '../locales/fr/ai';
import { deCore } from '../locales/de/core';
import { deSettings } from '../locales/de/settings';
import { deProductivity } from '../locales/de/productivity';
import { deWeather } from '../locales/de/weather';
import { deBrowser } from '../locales/de/browser';
import { deWidgets } from '../locales/de/widgets';
import { deAi } from '../locales/de/ai';

function extractPlaceholders(text: string): string[] {
  return Array.from(new Set(text.match(/\{[a-zA-Z0-9_]+\}/g) ?? [])).sort();
}

const ALL_BUNDLES = [
  ['zh-CN', zh, [['core', zhCore], ['settings', zhSettings], ['productivity', zhProductivity], ['weather', zhWeather], ['browser', zhBrowser], ['widgets', zhWidgets], ['ai', zhAi]]],
  ['zh-TW', zhTW, [['core', zhTwCore], ['settings', zhTwSettings], ['productivity', zhTwProductivity], ['weather', zhTwWeather], ['browser', zhTwBrowser], ['widgets', zhTwWidgets], ['ai', zhTwAi]]],
  ['en', en, [['core', enCore], ['settings', enSettings], ['productivity', enProductivity], ['weather', enWeather], ['browser', enBrowser], ['widgets', enWidgets], ['ai', enAi]]],
  ['ja', ja, [['core', jaCore], ['settings', jaSettings], ['productivity', jaProductivity], ['weather', jaWeather], ['browser', jaBrowser], ['widgets', jaWidgets], ['ai', jaAi]]],
  ['ko', ko, [['core', koCore], ['settings', koSettings], ['productivity', koProductivity], ['weather', koWeather], ['browser', koBrowser], ['widgets', koWidgets], ['ai', koAi]]],
  ['es', es, [['core', esCore], ['settings', esSettings], ['productivity', esProductivity], ['weather', esWeather], ['browser', esBrowser], ['widgets', esWidgets], ['ai', esAi]]],
  ['fr', fr, [['core', frCore], ['settings', frSettings], ['productivity', frProductivity], ['weather', frWeather], ['browser', frBrowser], ['widgets', frWidgets], ['ai', frAi]]],
  ['de', de, [['core', deCore], ['settings', deSettings], ['productivity', deProductivity], ['weather', deWeather], ['browser', deBrowser], ['widgets', deWidgets], ['ai', deAi]]],
] as const;

describe('i18n modular locales', () => {
  it('keeps all supported locales top-level keys identical to zh-CN', () => {
    const zhKeys = Object.keys(zh).sort();
    for (const [code, bundle] of ALL_BUNDLES) {
      expect(Object.keys(bundle).sort(), `top-level keys mismatch for ${code}`).toEqual(zhKeys);
    }
  });

  it('has no duplicate keys across domain modules in any locale', () => {
    for (const [code, bundle, modules] of ALL_BUNDLES) {
      const seen = new Map<string, string>();
      const duplicates: string[] = [];

      for (const [name, mod] of modules) {
        for (const key of Object.keys(mod)) {
          const prev = seen.get(key);
          if (prev) {
            duplicates.push(`${key} (${prev} & ${name})`);
          } else {
            seen.set(key, name);
          }
        }
      }

      expect(duplicates, `duplicate keys in ${code}`).toEqual([]);
      expect(seen.size + 1, `module key count mismatch in ${code}`).toBe(
        Object.keys(bundle).length,
      );
    }
  });

  it('keeps interpolation placeholders consistent across all locales', () => {
    const zhKeys = Object.keys(zh) as Array<keyof typeof zh>;
    for (const [code, bundle] of ALL_BUNDLES) {
      if (code === 'zh-CN') continue;
      for (const key of zhKeys) {
        const zhVal = zh[key];
        const otherVal = bundle[key];
        if (typeof zhVal === 'string' && typeof otherVal === 'string') {
          expect(
            extractPlaceholders(otherVal),
            `placeholder mismatch in ${code} at key "${key}"`,
          ).toEqual(extractPlaceholders(zhVal));
        }
      }
    }
  });

  it('keeps aiPetLines categories aligned and non-empty across all locales', () => {
    const zhCategories = Object.keys(zh.aiPetLines).sort();
    for (const [code, bundle] of ALL_BUNDLES) {
      expect(Object.keys(bundle.aiPetLines).sort(), `aiPetLines mismatch in ${code}`).toEqual(
        zhCategories,
      );
      for (const category of zhCategories as Array<keyof typeof zh.aiPetLines>) {
        expect(bundle.aiPetLines[category].length, `${code}.${category} empty`).toBeGreaterThan(0);
        for (const line of bundle.aiPetLines[category]) {
          expect(typeof line).toBe('string');
          expect(line.trim().length, `${code}.${category} blank line`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('returns the requested locale from getT', () => {
    for (const [code, bundle] of ALL_BUNDLES) {
      expect(getT(code)).toBe(bundle);
    }
  });

  it('validates and normalizes supported language codes', () => {
    for (const code of SUPPORTED_LANGS) {
      expect(isSupportedLang(code)).toBe(true);
      expect(normalizeLang(code)).toBe(code);
    }
    expect(isSupportedLang('unknown')).toBe(false);
    expect(normalizeLang('unknown')).toBe('zh-CN');
    expect(normalizeLang(undefined)).toBe('zh-CN');
  });
});
