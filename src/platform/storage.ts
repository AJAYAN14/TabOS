export const STORAGE_KEY = 'tabos_state_v6';
export const LEGACY_STORAGE_KEY = 'mytab_state_v6';
const DB_NAME = 'tabos_media_db';
const LEGACY_DB_NAME = 'mytab_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'images';

let cachedDBPromise: Promise<IDBDatabase> | null = null;
let legacyMigrationDone = false;
let legacyMigrationPromise: Promise<void> | null = null;

export function isExtensionStorageAvailable(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local;
}

export function loadPersistedStateSync<T>(): T | null {
  try {
    if (isExtensionStorageAvailable() || typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as T;
    }
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return null;
    const parsed = JSON.parse(legacyRaw) as T;
    try {
      localStorage.setItem(STORAGE_KEY, legacyRaw);
    } catch {
      // ignore migration write errors (e.g. quota exceeded)
    }
    return parsed;
  } catch (err) {
    console.error('[TabOS] Failed to load state synchronously:', err);
    return null;
  }
}

export async function loadPersistedState<T>(): Promise<T | null> {
  try {
    if (isExtensionStorageAvailable()) {
      const result = await chrome.storage.local.get([STORAGE_KEY, LEGACY_STORAGE_KEY]);
      if (result?.[STORAGE_KEY] !== undefined) {
        return result[STORAGE_KEY] as T;
      }
      const legacyState = result?.[LEGACY_STORAGE_KEY] as T | undefined;
      if (legacyState !== undefined) {
        try {
          await chrome.storage.local.set({ [STORAGE_KEY]: legacyState });
        } catch {
          // ignore migration write errors
        }
        return legacyState;
      }
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as T;
    }
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return null;
    const parsed = JSON.parse(legacyRaw) as T;
    try {
      localStorage.setItem(STORAGE_KEY, legacyRaw);
    } catch {
      // ignore migration write errors
    }
    return parsed;
  } catch (err) {
    console.error('[TabOS] Failed to load state:', err);
    return null;
  }
}

export async function savePersistedState<T>(state: T): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('[TabOS] Failed to save state:', err);
  }
}

export async function clearPersistedState(): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.remove([STORAGE_KEY, LEGACY_STORAGE_KEY]);
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  } catch (err) {
    console.error('[TabOS] Failed to clear state:', err);
  }
}

export async function loadAuxData<T>(key: string): Promise<T | null> {
  try {
    if (isExtensionStorageAvailable()) {
      const result = await chrome.storage.local.get(key);
      return (result?.[key] as T) ?? null;
    }
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function saveAuxData<T>(key: string, value: T): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [key]: value });
      return;
    }
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore auxiliary cache storage errors
  }
}

export async function removeAuxData(key: string): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.remove(key);
      return;
    }
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // ignore auxiliary cache removal errors
  }
}

export async function removeAuxDataByPrefix(prefix: string): Promise<void> {
  if (!prefix) return;
  try {
    if (isExtensionStorageAvailable()) {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all ?? {}).filter((k) => k.startsWith(prefix));
      if (keys.length > 0) {
        await chrome.storage.local.remove(keys);
      }
      return;
    }
    if (typeof localStorage === 'undefined') return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore prefix cleanup errors
  }
}

const WIDGET_SNAPSHOT_PREFIX = 'tabos_widget_snap_v1:';
const widgetSnapshotListeners = new Set<(key: string) => void>();

function notifyWidgetSnapshotChange(key: string): void {
  widgetSnapshotListeners.forEach((listener) => listener(key));
}

export function subscribeWidgetSnapshot(
  listener: (key: string) => void
): () => void {
  widgetSnapshotListeners.add(listener);
  return () => {
    widgetSnapshotListeners.delete(listener);
  };
}

/**
 * 同步读取小组件首屏快照，用于新标签页打开或刷新时立即呈现上次渲染内容（SWR 模式）。
 */
export function readWidgetSnapshot<T>(
  key: string,
  validate?: (value: unknown) => value is T
): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${WIDGET_SNAPSHOT_PREFIX}${key}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

/**
 * 同步写入小组件首屏快照；忽略隐私模式或配额超限异常。
 */
export function writeWidgetSnapshot<T>(key: string, value: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const storageKey = `${WIDGET_SNAPSHOT_PREFIX}${key}`;
    const nextRaw = JSON.stringify(value);
    const prevRaw = localStorage.getItem(storageKey);
    if (prevRaw === nextRaw) return;
    localStorage.setItem(storageKey, nextRaw);
    notifyWidgetSnapshotChange(key);
  } catch {
    // ignore private mode or storage quota errors
  }
}

export function removeWidgetSnapshot(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const storageKey = `${WIDGET_SNAPSHOT_PREFIX}${key}`;
    if (localStorage.getItem(storageKey) === null) return;
    localStorage.removeItem(storageKey);
    notifyWidgetSnapshotChange(key);
  } catch {
    // ignore storage errors
  }
}

export function clearWidgetSnapshots(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(WIDGET_SNAPSHOT_PREFIX)) {
        keys.push(k);
      }
    }
    for (const k of keys) {
      localStorage.removeItem(k);
      notifyWidgetSnapshotChange(k.slice(WIDGET_SNAPSHOT_PREFIX.length));
    }
  } catch {
    // ignore storage errors
  }
}

export function isStoredMediaKey(id?: string | null): id is string {
  if (!id) return false;
  return !(
    id.startsWith('data:') ||
    id.startsWith('http://') ||
    id.startsWith('https://') ||
    id.startsWith('./') ||
    id.startsWith('/')
  );
}

async function migrateLegacyMediaDB(targetDB: IDBDatabase): Promise<void> {
  if (legacyMigrationDone) return;
  if (legacyMigrationPromise) {
    await legacyMigrationPromise;
    return;
  }

  legacyMigrationPromise = (async () => {
    try {
      if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
        legacyMigrationDone = true;
        return;
      }
      const dbs = await indexedDB.databases();
      const legacyInfo = dbs.find((item) => item.name === LEGACY_DB_NAME);
      if (!legacyInfo) {
        legacyMigrationDone = true;
        return;
      }

      const legacyDB = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(LEGACY_DB_NAME, legacyInfo.version);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

      try {
        if (legacyDB.objectStoreNames.contains(STORE_NAME)) {
          const entries = await new Promise<Array<[IDBValidKey, unknown]>>((resolve, reject) => {
            const tx = legacyDB.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const items: Array<[IDBValidKey, unknown]> = [];
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = () => {
              const cursor = cursorReq.result;
              if (cursor) {
                items.push([cursor.key, cursor.value]);
                cursor.continue();
              } else {
                resolve(items);
              }
            };
            cursorReq.onerror = () => reject(cursorReq.error);
          });

          if (entries.length > 0) {
            await new Promise<void>((resolve, reject) => {
              const tx = targetDB.transaction(STORE_NAME, 'readwrite');
              const targetStore = tx.objectStore(STORE_NAME);
              const existingReq = targetStore.getAllKeys();
              existingReq.onsuccess = () => {
                const existing = new Set(existingReq.result.map((k) => String(k)));
                for (const [key, val] of entries) {
                  if (!existing.has(String(key))) {
                    targetStore.put(val, key);
                  }
                }
              };
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error);
            });
          }
        }
      } finally {
        legacyDB.close();
      }

      await new Promise<void>((resolve) => {
        const delReq = indexedDB.deleteDatabase(LEGACY_DB_NAME);
        delReq.onsuccess = () => resolve();
        delReq.onerror = () => resolve();
        delReq.onblocked = () => resolve();
      });
      legacyMigrationDone = true;
    } catch {
      // Leave legacyMigrationDone false only if an unexpected transient error occurred,
      // or mark done to avoid blocking subsequent reads.
      legacyMigrationDone = true;
    } finally {
      legacyMigrationPromise = null;
    }
  })();

  await legacyMigrationPromise;
}

function openMediaDB(): Promise<IDBDatabase> {
  if (!cachedDBPromise) {
    cachedDBPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedDBPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          cachedDBPromise = null;
        };
        void migrateLegacyMediaDB(db).then(() => resolve(db));
      };
      req.onerror = () => {
        cachedDBPromise = null;
        reject(req.error);
      };
    });
  }
  return cachedDBPromise;
}

export async function saveImageToDB(id: string, dataUrl: string): Promise<void> {
  const db = await openMediaDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(dataUrl, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadImageFromDB(id: string): Promise<string | null> {
  if (!id) return null;
  if (id.startsWith('data:') || id.startsWith('http://') || id.startsWith('https://')) {
    return id;
  }
  try {
    const db = await openMediaDB();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as string) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteImageFromDB(id: string): Promise<void> {
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup errors
  }
}

export async function clearAllImagesFromDB(): Promise<void> {
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore clear errors
  }
}

export async function getAllImagesFromDB(): Promise<Record<string, string>> {
  try {
    const db = await openMediaDB();
    return await new Promise<Record<string, string>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const out: Record<string, string> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          out[String(cursor.key)] = String(cursor.value);
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });
  } catch {
    return {};
  }
}

export async function compressImageFile(
  file: File,
  maxWidth = 1920,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result);
      // Preserve animated GIFs without canvas flattening
      if (file.type === 'image/gif') {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = rawDataUrl;
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
