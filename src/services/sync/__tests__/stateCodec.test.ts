import { describe, expect, it } from 'vitest';
import {
  computeCountdownWideVisibleSlice,
  resolveCountdownCarouselIntervalSec,
} from '../../../components/widgets/CountdownWidget';
import { createDefaultCalendars } from '../../../engine/calendar';
import { GRID_COLS, GRID_ROWS, rectsOverlap } from '../../../engine/grid';
import { createDefaultTodoLists } from '../../../engine/todo';
import { createDefaultState } from '../../../store/slices/persistence';
import {
  TOMBSTONE_TTL_MS,
  attachTombstonesForCloud,
  computeStateChecksum,
  diffDeletedIds,
  extractTombstonesFromRaw,
  hydrateCloudStateForLocal,
  isFactoryDefaultCloudState,
  mergeTabosStates,
  pruneRevivedTombstones,
  pruneTombstones,
  serializeStateForCloud,
} from '../stateCodec';

describe('stateCodec', () => {
  it('strips sensitive local keys and transient caches before upload and restores them locally', () => {
    const local = createDefaultState();
    local.activeScreenId = local.screens[1]?.id ?? local.screens[0].id;
    local.searchHistory = ['tabos', 'weather'];
    local.settings.aiPetPosition = { x: 420, y: 260 };
    local.settings.ai = {
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-local-secret',
      model: 'gpt-4o-mini',
    };
    local.settings.background.unsplashAccessKey = 'unsplash-local-secret';
    local.weatherCities = [
      {
        id: 'wc_1',
        locationId: '101010100',
        name: '北京',
        cached: {
          location: '北京',
          temp: '22',
          tempMax: '25',
          tempMin: '15',
          text: '晴',
          icon: '100',
          feelsLike: '21',
          humidity: '40',
          updatedAt: 1000,
        },
      },
    ];
    local.screens[0].layout.push(
      {
        id: 'w_weather_1',
        position: { x: 0, y: 0, w: 2, h: 1 },
        data: {
          type: 'weather',
          locationMode: 'custom',
          customLocationId: '101010100',
          apiKey: 'qweather-local-secret',
          cached: local.weatherCities[0].cached,
        },
      },
      {
        id: 'w_rss_1',
        position: { x: 2, y: 0, w: 2, h: 1 },
        data: {
          type: 'rss',
          feedUrl: 'https://example.com/rss.xml',
          cachedItems: [{ title: 'Item 1', link: 'https://example.com/1' }],
          updatedAt: 2000,
        },
      },
      {
        id: 'w_cd_1',
        position: { x: 4, y: 0, w: 1, h: 1 },
        data: {
          type: 'countdown',
          mode: 'timer',
          title: 'Focus',
          accentColor: '#007aff',
          durationSec: 300,
          remainingSec: 120,
          endTime: 99999,
          status: 'running',
        },
      }
    );

    const cloud = serializeStateForCloud(local);
    expect(cloud.activeScreenId).toBe('');
    expect(cloud.searchHistory).toEqual([]);
    expect(cloud.settings.aiPetPosition).toBeNull();
    expect(cloud.settings.ai?.apiKey).toBe('');
    expect(cloud.settings.background.unsplashAccessKey).toBe('');
    expect(cloud.weatherCities?.[0].cached).toBeUndefined();

    const cloudWeather = cloud.screens[0].layout.find((it) => it.id === 'w_weather_1');
    expect(cloudWeather?.data.type === 'weather' ? cloudWeather.data.apiKey : undefined).toBeUndefined();
    expect(cloudWeather?.data.type === 'weather' ? cloudWeather.data.cached : undefined).toBeUndefined();

    const cloudRss = cloud.screens[0].layout.find((it) => it.id === 'w_rss_1');
    expect(cloudRss?.data.type === 'rss' ? cloudRss.data.cachedItems : undefined).toBeUndefined();
    expect(cloudRss?.data.type === 'rss' ? cloudRss.data.updatedAt : undefined).toBeUndefined();

    const cloudCd = cloud.screens[0].layout.find((it) => it.id === 'w_cd_1');
    expect(cloudCd?.data.type === 'countdown' ? cloudCd.data.durationSec : undefined).toBe(300);
    expect(cloudCd?.data.type === 'countdown' ? cloudCd.data.remainingSec : undefined).toBeUndefined();
    expect(cloudCd?.data.type === 'countdown' ? cloudCd.data.status : undefined).toBeUndefined();

    const hydrated = hydrateCloudStateForLocal(cloud, local);
    expect(hydrated?.activeScreenId).toBe(local.activeScreenId);
    expect(hydrated?.searchHistory).toEqual(['tabos', 'weather']);
    expect(hydrated?.settings.aiPetPosition).toEqual({ x: 420, y: 260 });
    expect(hydrated?.settings.ai?.apiKey).toBe('sk-local-secret');
    expect(hydrated?.settings.background.unsplashAccessKey).toBe('unsplash-local-secret');
    expect(hydrated?.weatherCities?.[0].cached?.temp).toBe('22');

    const localWeather = hydrated?.screens[0].layout.find((it) => it.id === 'w_weather_1');
    expect(localWeather?.data.type === 'weather' ? localWeather.data.apiKey : undefined).toBe(
      'qweather-local-secret'
    );
    expect(localWeather?.data.type === 'weather' ? localWeather.data.cached?.temp : undefined).toBe('22');

    const localRss = hydrated?.screens[0].layout.find((it) => it.id === 'w_rss_1');
    expect(localRss?.data.type === 'rss' ? localRss.data.cachedItems?.[0].title : undefined).toBe('Item 1');

    const localCd = hydrated?.screens[0].layout.find((it) => it.id === 'w_cd_1');
    expect(localCd?.data.type === 'countdown' ? localCd.data.remainingSec : undefined).toBe(120);
    expect(localCd?.data.type === 'countdown' ? localCd.data.status : undefined).toBe('running');
  });

  it('produces identical checksums for transient-only changes and key order differences', () => {
    const a = createDefaultState();
    const b = createDefaultState();
    b.activeScreenId = b.screens[1]?.id ?? b.screens[0].id;
    b.searchHistory = ['hello'];
    b.settings = {
      ...b.settings,
      aiPetPosition: { x: 100, y: 200 },
      theme: a.settings.theme,
      lang: a.settings.lang,
    };
    expect(computeStateChecksum(a)).toBe(computeStateChecksum(b));
  });

  it('detects zh-CN and en factory default states accurately', () => {
    const zh = createDefaultState();
    const en = createDefaultState();
    en.settings = { ...en.settings, lang: 'en' };
    en.todoLists = createDefaultTodoLists('en');
    en.calendars = createDefaultCalendars('en');

    const modified = createDefaultState();
    modified.notes = [{ id: 'n_user', text: 'custom', dateAdded: 1 }];

    expect(isFactoryDefaultCloudState(zh)).toBe(true);
    expect(isFactoryDefaultCloudState(en)).toBe(true);
    expect(isFactoryDefaultCloudState(modified)).toBe(false);
  });

  it('smart-merges unique notes and todos while preventing deleted items from resurrecting', () => {
    const base = createDefaultState();
    const defaultItemId = base.screens[0].layout[0].id;

    const local = createDefaultState();
    local.notes = [
      { id: 'n_shared', text: 'local newer', dateAdded: 1, dateModified: 200 },
      { id: 'n_local_only', text: 'only local', dateAdded: 2, dateModified: 2 },
    ];
    local.todos = [{ id: 't_local', title: 'local todo', dateAdded: 10 }];

    const remote = createDefaultState();
    remote.screens[0].layout = remote.screens[0].layout.filter((it) => it.id !== defaultItemId);
    remote.notes = [
      { id: 'n_shared', text: 'remote older', dateAdded: 1, dateModified: 100 },
      { id: 'n_remote_only', text: 'only remote', dateAdded: 3, dateModified: 3 },
    ];
    remote.todos = [{ id: 't_remote', title: 'remote todo', dateAdded: 20 }];

    const tombstones = diffDeletedIds(base, remote, 5000);
    const remoteWithTombstones = attachTombstonesForCloud(serializeStateForCloud(remote), tombstones, 5000);

    const merged = mergeTabosStates(local, remoteWithTombstones, { now: 5000 });
    expect(merged.notes.map((n) => n.id)).toEqual(
      expect.arrayContaining(['n_shared', 'n_local_only', 'n_remote_only'])
    );
    expect(merged.notes.find((n) => n.id === 'n_shared')?.text).toBe('local newer');
    expect(merged.todos.map((t) => t.id)).toEqual(expect.arrayContaining(['t_local', 't_remote']));
    expect(merged.screens[0].layout.some((it) => it.id === defaultItemId)).toBe(false);
  });

  it('avoids grid overlaps and creates an overflow screen when merging full screens', () => {
    const remote = createDefaultState();
    const fullLayout = Array.from({ length: GRID_COLS * GRID_ROWS }, (_, i) => ({
      id: `r_${i}`,
      position: { x: i % GRID_COLS, y: Math.floor(i / GRID_COLS), w: 1, h: 1 },
      data: {
        type: 'bookmark' as const,
        title: `R${i}`,
        url: `https://r${i}.example.com`,
        background: '#007aff',
        previewType: 'text' as const,
      },
    }));
    remote.screens = [{ id: 'sc_main', name: 'Main', layout: fullLayout }];

    const local = createDefaultState();
    local.screens = [
      {
        id: 'sc_main',
        name: 'Main',
        layout: [
          {
            id: 'l_extra',
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: {
              type: 'bookmark',
              title: 'Local Extra',
              url: 'https://local.example.com',
              background: '#34c759',
              previewType: 'text',
            },
          },
        ],
      },
    ];

    const merged = mergeTabosStates(local, remote);
    expect(merged.screens.length).toBe(2);
    for (const sc of merged.screens) {
      for (let i = 0; i < sc.layout.length; i++) {
        for (let j = i + 1; j < sc.layout.length; j++) {
          expect(rectsOverlap(sc.layout[i].position, sc.layout[j].position)).toBe(false);
        }
      }
    }
    const allIds = merged.screens.flatMap((sc) => sc.layout.map((it) => it.id));
    expect(allIds).toContain('l_extra');
    expect(allIds).toContain('r_0');
  });

  it('prunes expired tombstones and clears tombstones for re-added items', () => {
    const now = 1_000_000_000_000;
    const raw = {
      _tombstones: {
        notes: {
          n_expired: now - TOMBSTONE_TTL_MS - 10,
          n_fresh: now - 1000,
        },
      },
    };
    const extracted = extractTombstonesFromRaw(raw, now);
    expect(extracted.notes?.n_expired).toBeUndefined();
    expect(extracted.notes?.n_fresh).toBe(now - 1000);

    const state = createDefaultState();
    state.notes = [{ id: 'n_fresh', text: 're-added', dateAdded: now }];
    const revivedPruned = pruneRevivedTombstones(extracted, state, now);
    expect(revivedPruned.notes).toBeUndefined();
    expect(pruneTombstones({ notes: { n_old: now - TOMBSTONE_TTL_MS - 1 } }, now)).toEqual({});
  });

  it('merges same-ID habit check-in dates and picks newer updatedAt attributes', () => {
    const remote = createDefaultState();
    remote.habits = [
      {
        id: 'h_1',
        title: 'Early Title',
        description: '',
        icon: './static/images/habit-icons/1.png',
        color: '#007aff',
        timeframe: 'day',
        dayPeriod: 1,
        weekDays: [],
        monthDays: [],
        reminders: [],
        completedDates: ['2026-12-20', '2026-12-21'],
        createdAt: 100,
        updatedAt: 150,
      },
    ];

    const local = createDefaultState();
    local.habits = [
      {
        ...remote.habits[0],
        title: 'Updated Local Title',
        completedDates: ['2026-12-21', '2026-12-25'],
        updatedAt: 300,
      },
    ];

    const merged = mergeTabosStates(local, remote);
    expect(merged.habits).toHaveLength(1);
    expect(merged.habits[0].title).toBe('Updated Local Title');
    expect(merged.habits[0].completedDates).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-25',
    ]);
  });

  it('merges bookmarks inside same-ID folders while honoring folderItems tombstones', () => {
    const base = createDefaultState();
    base.screens = [
      {
        id: 'sc_1',
        name: 'Main',
        layout: [
          {
            id: 'folder_1',
            position: { x: 0, y: 0, w: 1, h: 1 },
            data: {
              type: 'folder',
              title: 'Dev',
              items: [
                {
                  id: 'fbm_keep',
                  data: {
                    type: 'bookmark',
                    title: 'Keep',
                    url: 'https://keep.example.com',
                    background: '#111111',
                    previewType: 'text',
                  },
                },
                {
                  id: 'fbm_deleted',
                  data: {
                    type: 'bookmark',
                    title: 'DeleteMe',
                    url: 'https://del.example.com',
                    background: '#222222',
                    previewType: 'text',
                  },
                },
              ],
            },
          },
        ],
      },
    ];

    const remote = structuredClone(base);
    if (remote.screens[0].layout[0].data.type === 'folder') {
      remote.screens[0].layout[0].data.items = remote.screens[0].layout[0].data.items.filter(
        (it) => it.id !== 'fbm_deleted'
      );
      remote.screens[0].layout[0].data.items.push({
        id: 'fbm_remote_new',
        data: {
          type: 'bookmark',
          title: 'RemoteNew',
          url: 'https://rnew.example.com',
          background: '#333333',
          previewType: 'text',
        },
      });
    }
    const tombstones = diffDeletedIds(base, remote, 6000);
    expect(tombstones.folderItems?.fbm_deleted).toBe(6000);

    const local = structuredClone(base);
    if (local.screens[0].layout[0].data.type === 'folder') {
      local.screens[0].layout[0].data.items.push({
        id: 'fbm_local_new',
        data: {
          type: 'bookmark',
          title: 'LocalNew',
          url: 'https://lnew.example.com',
          background: '#444444',
          previewType: 'text',
        },
      });
    }

    const remotePayload = attachTombstonesForCloud(
      serializeStateForCloud(remote),
      tombstones,
      6000
    );
    const merged = mergeTabosStates(local, remotePayload, { now: 6000 });
    const mergedFolder = merged.screens[0].layout[0].data;
    expect(mergedFolder.type).toBe('folder');
    if (mergedFolder.type === 'folder') {
      expect(mergedFolder.items.map((it) => it.id)).toEqual([
        'fbm_keep',
        'fbm_remote_new',
        'fbm_local_new',
      ]);
    }
  });

  it('prevents duplicate coexistence across todos and todosHistory and picks newer todo edits', () => {
    const remote = createDefaultState();
    remote.todos = [
      { id: 't_edit', title: 'Old title', dateAdded: 10, updatedAt: 10 },
      { id: 't_done_locally', title: 'Finish report', dateAdded: 20, updatedAt: 20 },
    ];

    const local = createDefaultState();
    local.todos = [{ id: 't_edit', title: 'New local title', dateAdded: 10, updatedAt: 99 }];
    local.todosHistory = [
      {
        id: 't_done_locally',
        title: 'Finish report',
        dateAdded: 20,
        dateCompleted: 80,
        updatedAt: 80,
      },
    ];

    const merged = mergeTabosStates(local, remote);
    expect(merged.todos.map((t) => t.id)).toEqual(['t_edit']);
    expect(merged.todos[0].title).toBe('New local title');
    expect(merged.todosHistory.map((h) => h.id)).toEqual(['t_done_locally']);
  });

  it('restores running timer, weather cache, and rss cache across reordered stack children', () => {
    const local = createDefaultState();
    local.screens = [
      {
        id: 'sc_stack_ephem',
        name: 'Main',
        layout: [
          {
            id: 'stk_ephem_1',
            position: { x: 0, y: 0, w: 2, h: 1 },
            data: {
              type: 'stack',
              activeIndex: 0,
              autoRotate: true,
              items: [
                {
                  type: 'weather',
                  locationMode: 'custom',
                  customLocationId: '101010100',
                  apiKey: 'local-weather-key',
                  cached: {
                    location: '北京',
                    temp: '21',
                    tempMax: '24',
                    tempMin: '13',
                    text: '小雨',
                    icon: '305',
                    feelsLike: '20',
                    humidity: '75',
                    updatedAt: 123456,
                  },
                },
                {
                  type: 'countdown',
                  mode: 'timer',
                  title: '专注番茄钟',
                  accentColor: '#34c759',
                  durationSec: 1500,
                  remainingSec: 900,
                  endTime: 999999999,
                  status: 'running',
                },
                {
                  type: 'rss',
                  feedUrl: 'https://www.v2ex.com/api/topics/hot.json',
                  cachedItems: [{ title: 'Hot Topic', link: 'https://www.v2ex.com/t/1' }],
                  updatedAt: 654321,
                },
              ],
            },
          },
        ],
      },
    ];

    // 远端在同一叠放头部插入新卡片并调换原有子卡顺序
    const remote = serializeStateForCloud(local);
    const remoteStack = remote.screens[0].layout[0].data;
    if (remoteStack.type === 'stack') {
      const [wCard, cdCard, rssCard] = remoteStack.items;
      remoteStack.items = [
        { type: 'calendar', weekStartsOn: 1 },
        rssCard,
        cdCard,
        wCard,
      ];
    }

    const hydrated = hydrateCloudStateForLocal(remote, local);
    expect(hydrated).not.toBeNull();
    const restoredStack = hydrated!.screens[0].layout[0].data;
    expect(restoredStack.type).toBe('stack');
    if (restoredStack.type === 'stack') {
      expect(restoredStack.items[0].type).toBe('calendar');
      const rss = restoredStack.items[1];
      const cd = restoredStack.items[2];
      const weather = restoredStack.items[3];

      expect(rss.type === 'rss' && rss.cachedItems).toHaveLength(1);
      expect(rss.type === 'rss' && rss.updatedAt).toBe(654321);
      expect(cd.type === 'countdown' && cd.status).toBe('running');
      expect(cd.type === 'countdown' && cd.endTime).toBe(999999999);
      expect(weather.type === 'weather' && weather.apiKey).toBe('local-weather-key');
      expect(weather.type === 'weather' && weather.cached?.text).toBe('小雨');
    }
  });

  it('preserves multi-date countdown carousel settings across cloud serialization and computes wide visible slices', () => {
    expect(resolveCountdownCarouselIntervalSec(undefined)).toBe(5);
    expect(resolveCountdownCarouselIntervalSec(Number.NaN)).toBe(5);
    expect(resolveCountdownCarouselIntervalSec(1)).toBe(2);
    expect(resolveCountdownCarouselIntervalSec(8)).toBe(8);
    expect(resolveCountdownCarouselIntervalSec(120)).toBe(60);

    expect(computeCountdownWideVisibleSlice(0, 0, 3)).toEqual({
      start: 0,
      indices: [],
      hiddenCount: 0,
    });
    expect(computeCountdownWideVisibleSlice(2, 1, 3)).toEqual({
      start: 0,
      indices: [0, 1],
      hiddenCount: 0,
    });
    expect(computeCountdownWideVisibleSlice(5, 0, 3)).toEqual({
      start: 0,
      indices: [0, 1, 2],
      hiddenCount: 2,
    });
    expect(computeCountdownWideVisibleSlice(5, 2, 3)).toEqual({
      start: 1,
      indices: [1, 2, 3],
      hiddenCount: 2,
    });
    expect(computeCountdownWideVisibleSlice(5, 4, 3)).toEqual({
      start: 2,
      indices: [2, 3, 4],
      hiddenCount: 2,
    });

    const local = createDefaultState();
    local.screens[0].layout.push({
      id: 'w_cd_multi',
      position: { x: 0, y: 0, w: 2, h: 1 },
      data: {
        type: 'countdown',
        mode: 'date',
        title: '高考',
        accentColor: '#007aff',
        targetDate: '2027-06-07',
        autoCarousel: true,
        carouselIntervalSec: 8,
        dates: [
          { id: 'cd_1', title: '高考', targetDate: '2027-06-07', accentColor: '#007aff' },
          { id: 'cd_2', title: '纪念日', targetDate: '2027-08-18', accentColor: '#ff2d55', repeat: 'yearly' },
        ],
      },
    });

    const cloud = serializeStateForCloud(local);
    const cloudItem = cloud.screens[0].layout.find((it) => it.id === 'w_cd_multi');
    expect(cloudItem?.data.type).toBe('countdown');
    if (cloudItem?.data.type === 'countdown') {
      expect(cloudItem.data.autoCarousel).toBe(true);
      expect(cloudItem.data.carouselIntervalSec).toBe(8);
      expect(cloudItem.data.dates).toHaveLength(2);
    }

    const hydrated = hydrateCloudStateForLocal(cloud, local);
    const restoredItem = hydrated?.screens[0].layout.find((it) => it.id === 'w_cd_multi');
    expect(restoredItem?.data.type).toBe('countdown');
    if (restoredItem?.data.type === 'countdown') {
      expect(restoredItem.data.autoCarousel).toBe(true);
      expect(restoredItem.data.carouselIntervalSec).toBe(8);
      expect(restoredItem.data.dates?.[1].title).toBe('纪念日');
    }
  });

  it('keeps onboardingCompleted local-only across cloud serialization and hydration', () => {
    const local = createDefaultState();
    local.settings.onboardingCompleted = true;

    const cloud = serializeStateForCloud(local);
    expect(cloud.settings.onboardingCompleted).toBeUndefined();

    const remoteWithFalse = {
      ...cloud,
      settings: { ...cloud.settings, onboardingCompleted: false },
    };
    const hydrated = hydrateCloudStateForLocal(remoteWithFalse, local);
    expect(hydrated?.settings.onboardingCompleted).toBe(true);

    const localFresh = createDefaultState();
    localFresh.settings.onboardingCompleted = false;
    const hydratedFresh = hydrateCloudStateForLocal(cloud, localFresh);
    expect(hydratedFresh?.settings.onboardingCompleted).toBe(false);
  });
});
