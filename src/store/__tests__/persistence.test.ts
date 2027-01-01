import { describe, expect, it } from 'vitest';
import {
  AI_PET_DEFAULT_COLOR,
  AI_PET_DEFAULT_SIZE,
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  CURRENT_SCHEMA_VERSION,
  createDefaultState,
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
    expect(result!.settings.background.type).toBe('preset');
    expect(result!.settings.aiPetEnabled).toBe(true);
    expect(result!.settings.aiPetSize).toBe(AI_PET_DEFAULT_SIZE);
    expect(result!.settings.aiPetColor).toBe(AI_PET_DEFAULT_COLOR);
    expect(result!.settings.aiPetRoamPaused).toBe(false);
    expect(result!.settings.aiPetPosition).toBeNull();
  });

  it('normalizes and clamps aiPet settings from untrusted payloads', () => {
    const baseScreens = [
      {
        id: 's1',
        name: 'Screen 1',
        layout: [
          {
            id: 'clock-1',
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: { type: 'clock', viewType: 'analog' },
          },
        ],
      },
    ];

    const oversized = migrateAndNormalizePersistedState({
      version: CURRENT_SCHEMA_VERSION,
      activeScreenId: 's1',
      screens: baseScreens,
      settings: {
        aiPetEnabled: false,
        aiPetSize: 999,
        aiPetColor: '#0AF',
        aiPetRoamPaused: true,
        aiPetPosition: { x: 320.6, y: 480.2 },
      },
    });
    expect(oversized!.settings.aiPetEnabled).toBe(false);
    expect(oversized!.settings.aiPetSize).toBe(AI_PET_MAX_SIZE);
    expect(oversized!.settings.aiPetColor).toBe('#00aaff');
    expect(oversized!.settings.aiPetRoamPaused).toBe(true);
    expect(oversized!.settings.aiPetPosition).toEqual({ x: 321, y: 480 });

    const malformed = migrateAndNormalizePersistedState({
      version: CURRENT_SCHEMA_VERSION,
      activeScreenId: 's1',
      screens: baseScreens,
      settings: {
        aiPetEnabled: 'no',
        aiPetSize: -20,
        aiPetColor: 'not-a-color',
        aiPetRoamPaused: 1,
        aiPetPosition: { x: Number.NaN, y: 100 },
      },
    });
    expect(malformed!.settings.aiPetEnabled).toBe(true);
    expect(malformed!.settings.aiPetSize).toBe(AI_PET_MIN_SIZE);
    expect(malformed!.settings.aiPetColor).toBe(AI_PET_DEFAULT_COLOR);
    expect(malformed!.settings.aiPetRoamPaused).toBe(false);
    expect(malformed!.settings.aiPetPosition).toBeNull();
  });

  it('migrates v6 6x3 layout to v7 12x6 half-grid idempotently without double-scaling', () => {
    const v6Payload = {
      version: 6,
      activeScreenId: 's1',
      screens: [
        {
          id: 's1',
          name: 'Screen 1',
          layout: [
            {
              id: 'search-1',
              position: { x: 0, y: 0, w: 2, h: 1 },
              data: { type: 'search', searchEngine: 'baidu', searchCategory: 'web' },
            },
            {
              id: 'bm-1',
              position: { x: 2, y: 1, w: 1, h: 1 },
              data: { type: 'bookmark', title: 'Google', url: 'https://google.com', background: '#fff', previewType: 'icon' },
            },
            {
              id: 'cd-large',
              position: { x: 4, y: 0, w: 2, h: 2 },
              data: { type: 'countdown', mode: 'date', title: 'Test' },
            },
          ],
        },
      ],
    };

    const migrated = migrateAndNormalizePersistedState(v6Payload);
    expect(migrated).not.toBeNull();
    expect(migrated!.version).toBe(7);
    const layout = migrated!.screens[0].layout;
    expect(layout.find((i) => i.id === 'search-1')?.position).toEqual({ x: 0, y: 0, w: 4, h: 2 });
    expect(layout.find((i) => i.id === 'bm-1')?.position).toEqual({ x: 4, y: 2, w: 1, h: 1 });
    expect(layout.find((i) => i.id === 'cd-large')?.position).toEqual({ x: 8, y: 0, w: 4, h: 2 });

    const reMigrated = migrateAndNormalizePersistedState(migrated);
    expect(reMigrated!.screens[0].layout.find((i) => i.id === 'search-1')?.position).toEqual({ x: 0, y: 0, w: 4, h: 2 });
    expect(reMigrated!.screens[0].layout.find((i) => i.id === 'bm-1')?.position).toEqual({ x: 4, y: 2, w: 1, h: 1 });
    expect(reMigrated!.screens[0].layout.find((i) => i.id === 'cd-large')?.position).toEqual({ x: 8, y: 0, w: 4, h: 2 });
  });

  it('defaults onboardingCompleted to false for fresh installs and true for legacy saves', () => {
    const fresh = createDefaultState();
    expect(fresh.settings.onboardingCompleted).toBe(false);

    const legacy = {
      version: CURRENT_SCHEMA_VERSION,
      activeScreenId: 's1',
      screens: [
        {
          id: 's1',
          name: 'Screen 1',
          layout: [
            {
              id: 'clock-1',
              position: { x: 0, y: 0, w: 2, h: 2 },
              data: { type: 'clock', viewType: 'analog' },
            },
          ],
        },
      ],
      settings: {},
    };
    const migratedLegacy = migrateAndNormalizePersistedState(legacy);
    expect(migratedLegacy!.settings.onboardingCompleted).toBe(true);

    const explicitFalse = migrateAndNormalizePersistedState({
      ...legacy,
      settings: { onboardingCompleted: false },
    });
    expect(explicitFalse!.settings.onboardingCompleted).toBe(false);

    const malformed = migrateAndNormalizePersistedState({
      ...legacy,
      settings: { onboardingCompleted: 'nope' },
    });
    expect(malformed!.settings.onboardingCompleted).toBe(true);
  });

  it('migrates legacy widget countdown dates into global countdownItems without resurrecting cleared lists', () => {
    const legacy = {
      version: CURRENT_SCHEMA_VERSION,
      activeScreenId: 's1',
      screens: [
        {
          id: 's1',
          name: 'Screen 1',
          layout: [
            {
              id: 'cd-1',
              position: { x: 0, y: 0, w: 2, h: 2 },
              data: {
                type: 'countdown',
                mode: 'date',
                title: '新年旅行',
                accentColor: '#ff2d55',
                targetDate: '2027-02-14',
                dates: [
                  {
                    id: 'cd_trip',
                    title: '新年旅行',
                    targetDate: '2027-02-14',
                    accentColor: '#ff2d55',
                    repeat: 'none',
                  },
                ],
              },
            },
          ],
        },
      ],
      settings: {},
    };

    const migrated = migrateAndNormalizePersistedState(legacy);
    expect(migrated!.countdownItems).toHaveLength(1);
    expect(migrated!.countdownItems![0]).toMatchObject({
      id: 'cd_trip',
      title: '新年旅行',
      targetDate: '2027-02-14',
      accentColor: '#ff2d55',
      repeat: 'none',
    });

    const cleared = migrateAndNormalizePersistedState({
      ...legacy,
      countdownItems: [],
    });
    expect(cleared!.countdownItems).toEqual([]);
  });
});
