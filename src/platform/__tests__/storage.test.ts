import { afterEach, describe, expect, it } from 'vitest';
import {
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  loadPersistedState,
  loadPersistedStateSync,
  readWidgetSnapshot,
  removeWidgetSnapshot,
  writeWidgetSnapshot,
} from '../storage';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
const originalChrome = (globalThis as { chrome?: unknown }).chrome;

afterEach(() => {
  if (originalLocalStorage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
  if (originalChrome === undefined) {
    delete (globalThis as { chrome?: unknown }).chrome;
  } else {
    (globalThis as { chrome?: unknown }).chrome = originalChrome;
  }
});

describe('storage legacy key migration', () => {
  it('migrates legacy localStorage key synchronously and asynchronously', async () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    const legacyPayload = { version: 6, activeScreenId: 's1' };
    const mockStorage = createMockStorage({
      [LEGACY_STORAGE_KEY]: JSON.stringify(legacyPayload),
    });
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    const syncLoaded = loadPersistedStateSync<typeof legacyPayload>();
    expect(syncLoaded).toEqual(legacyPayload);
    expect(mockStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(legacyPayload));

    mockStorage.removeItem(STORAGE_KEY);
    const asyncLoaded = await loadPersistedState<typeof legacyPayload>();
    expect(asyncLoaded).toEqual(legacyPayload);
    expect(mockStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(legacyPayload));
  });

  it('migrates legacy chrome.storage.local key while preferring new key', async () => {
    const legacyPayload = { version: 6, activeScreenId: 'legacy-screen' };
    const newPayload = { version: 6, activeScreenId: 'new-screen' };
    const data: Record<string, unknown> = {
      [LEGACY_STORAGE_KEY]: legacyPayload,
    };

    (globalThis as { chrome?: unknown }).chrome = {
      storage: {
        local: {
          get: async (keys: string | string[]) => {
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = {};
            for (const k of list) {
              if (k in data) out[k] = data[k];
            }
            return out;
          },
          set: async (items: Record<string, unknown>) => {
            Object.assign(data, items);
          },
        },
      },
    };

    const migrated = await loadPersistedState<typeof legacyPayload>();
    expect(migrated).toEqual(legacyPayload);
    expect(data[STORAGE_KEY]).toEqual(legacyPayload);

    data[STORAGE_KEY] = newPayload;
    const preferred = await loadPersistedState<typeof newPayload>();
    expect(preferred).toEqual(newPayload);
  });
});

describe('widget snapshot helpers', () => {
  it('writes and reads validated widget snapshots synchronously', () => {
    const mockStorage = createMockStorage();
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    interface DemoSnap {
      hasPerm: boolean;
      items: string[];
    }
    const isDemoSnap = (v: unknown): v is DemoSnap => {
      if (!v || typeof v !== 'object') return false;
      const obj = v as Partial<DemoSnap>;
      return typeof obj.hasPerm === 'boolean' && Array.isArray(obj.items);
    };

    writeWidgetSnapshot<DemoSnap>('demo_key', { hasPerm: true, items: ['a', 'b'] });
    expect(readWidgetSnapshot('demo_key', isDemoSnap)).toEqual({
      hasPerm: true,
      items: ['a', 'b'],
    });

    mockStorage.setItem('tabos_widget_snap_v1:demo_key', '{broken-json');
    expect(readWidgetSnapshot('demo_key', isDemoSnap)).toBeNull();

    mockStorage.setItem('tabos_widget_snap_v1:demo_key', JSON.stringify({ hasPerm: 'invalid' }));
    expect(readWidgetSnapshot('demo_key', isDemoSnap)).toBeNull();
  });

  it('removes a single widget snapshot without affecting sibling keys', () => {
    const mockStorage = createMockStorage();
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

    writeWidgetSnapshot('first_key', { ok: true });
    writeWidgetSnapshot('second_key', { ok: false });

    removeWidgetSnapshot('first_key');

    expect(readWidgetSnapshot('first_key')).toBeNull();
    expect(readWidgetSnapshot('second_key')).toEqual({ ok: false });
  });
});
