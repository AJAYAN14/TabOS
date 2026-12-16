const STORAGE_KEY = 'mytab_state_v6';
const DB_NAME = 'mytab_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'images';

let cachedDBPromise: Promise<IDBDatabase> | null = null;

export function isExtensionStorageAvailable(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local;
}

export function loadPersistedStateSync<T>(): T | null {
  try {
    if (isExtensionStorageAvailable() || typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (err) {
    console.error('[MYTAB] Failed to load state synchronously:', err);
    return null;
  }
}

export async function loadPersistedState<T>(): Promise<T | null> {
  try {
    if (isExtensionStorageAvailable()) {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      return (result?.[STORAGE_KEY] as T) ?? null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (err) {
    console.error('[MYTAB] Failed to load state:', err);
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
    console.error('[MYTAB] Failed to save state:', err);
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
        resolve(db);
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
