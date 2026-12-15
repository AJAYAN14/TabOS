import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  migrateAndNormalizePersistedState,
  normalizePersistedState,
} from '../slices/persistence';

describe('persistence migration pipeline', () => {
  it('returns null for invalid or empty payloads', () => {
    expect(migrateAndNormalizePersistedState(null)).toBeNull();
    expect(migrateAndNormalizePersistedState({})).toBeNull();
    expect(migrateAndNormalizePersistedState({ screens: [] })).toBeNull();
  });

  it('falls back to default state when saved data is null', () => {
    const state = normalizePersistedState(null);
    expect(state.version).toBe(CURRENT_SCHEMA_VERSION);
    expect(state.screens.length).toBeGreaterThan(0);
  });

  it('upgrades older schema versions and strips deprecated chatgpt items', () => {
    const legacy = {
      version: 4,
      activeScreenId: 'missing-id',
      screens: [
        {
          id: 's1',
          name: 'Screen 1',
          layout: [
            {
              id: 'legacy-ai',
              position: { x: 0, y: 0, w: 2, h: 1 },
              data: { type: 'chatgpt' },
            },
            {
              id: 'clock-1',
              position: { x: 2, y: 0, w: 1, h: 1 },
              data: { type: 'clock', viewType: 'analog' },
            },
          ],
        },
        {
          id: 's-empty',
          name: 'Empty',
          layout: [],
        },
      ],
      settings: {
        backgroundBlur: 12,
      },
    };

    const result = migrateAndNormalizePersistedState(legacy);
    expect(result).not.toBeNull();
    expect(result!.version).toBe(CURRENT_SCHEMA_VERSION);
    expect(result!.screens).toHaveLength(1);
    expect(result!.activeScreenId).toBe('s1');
    expect(result!.screens[0].layout.map((i) => i.id)).toEqual(['clock-1']);
    expect(result!.settings.backgroundBlur).toBe(12);
    expect(result!.settings.screenSaver.delaySec).toBe(20);
    expect(result!.settings.background.type).toBe('preset');
  });
});
