import { describe, expect, it } from 'vitest';
import { getT } from '../index';
import { zh } from '../locales/zh';
import { en } from '../locales/en';
import { zhCore } from '../locales/zh/core';
import { zhSettings } from '../locales/zh/settings';
import { zhProductivity } from '../locales/zh/productivity';
import { zhWeather } from '../locales/zh/weather';
import { zhBrowser } from '../locales/zh/browser';
import { zhWidgets } from '../locales/zh/widgets';
import { zhAi } from '../locales/zh/ai';
import { enCore } from '../locales/en/core';
import { enSettings } from '../locales/en/settings';
import { enProductivity } from '../locales/en/productivity';
import { enWeather } from '../locales/en/weather';
import { enBrowser } from '../locales/en/browser';
import { enWidgets } from '../locales/en/widgets';
import { enAi } from '../locales/en/ai';

function extractPlaceholders(text: string): string[] {
  return Array.from(new Set(text.match(/\{[a-zA-Z0-9_]+\}/g) ?? [])).sort();
}

describe('i18n modular locales', () => {
  it('keeps zh and en top-level keys identical', () => {
    const zhKeys = Object.keys(zh).sort();
    const enKeys = Object.keys(en).sort();
    expect(zhKeys).toEqual(enKeys);
  });

  it('has no duplicate keys across domain modules', () => {
    const zhModules = [
      ['core', zhCore],
      ['settings', zhSettings],
      ['productivity', zhProductivity],
      ['weather', zhWeather],
      ['browser', zhBrowser],
      ['widgets', zhWidgets],
      ['ai', zhAi],
    ] as const;

    const enModules = [
      ['core', enCore],
      ['settings', enSettings],
      ['productivity', enProductivity],
      ['weather', enWeather],
      ['browser', enBrowser],
      ['widgets', enWidgets],
      ['ai', enAi],
    ] as const;

    const checkNoDuplicates = (
      modules: ReadonlyArray<readonly [string, Record<string, string>]>,
      totalKeys: number,
    ) => {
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

      expect(duplicates).toEqual([]);
      expect(seen.size + 1).toBe(totalKeys);
    };

    checkNoDuplicates(zhModules, Object.keys(zh).length);
    checkNoDuplicates(enModules, Object.keys(en).length);
  });

  it('keeps interpolation placeholders consistent between zh and en', () => {
    for (const key of Object.keys(zh) as Array<keyof typeof zh>) {
      const zhVal = zh[key];
      const enVal = en[key];
      if (typeof zhVal === 'string' && typeof enVal === 'string') {
        expect(extractPlaceholders(enVal), `placeholder mismatch at key "${key}"`).toEqual(
          extractPlaceholders(zhVal),
        );
      }
    }
  });

  it('keeps aiPetLines categories aligned and non-empty', () => {
    const zhCategories = Object.keys(zh.aiPetLines).sort();
    const enCategories = Object.keys(en.aiPetLines).sort();
    expect(zhCategories).toEqual(enCategories);

    for (const category of zhCategories as Array<keyof typeof zh.aiPetLines>) {
      expect(zh.aiPetLines[category].length).toBeGreaterThan(0);
      expect(en.aiPetLines[category].length).toBeGreaterThan(0);
      for (const line of zh.aiPetLines[category]) {
        expect(typeof line).toBe('string');
        expect(line.trim().length).toBeGreaterThan(0);
      }
      for (const line of en.aiPetLines[category]) {
        expect(typeof line).toBe('string');
        expect(line.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('returns the requested locale from getT', () => {
    expect(getT('zh-CN')).toBe(zh);
    expect(getT('en')).toBe(en);
  });
});
