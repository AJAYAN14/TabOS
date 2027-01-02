import type {
  AiQuotaAccountConfig,
  AiQuotaCacheMap,
  AiQuotaSettings,
  AiQuotaSnapshot,
  HabitItem,
  PersistedState,
  TodoItem,
} from '../types';
import { isHabitScheduledToday } from '../engine/habits';
import {
  AI_QUOTA_CACHE_KEY,
  normalizeAiQuotaSettings,
} from '../engine/aiQuota';
import {
  fetchAiQuotaForAccount,
  type AiQuotaFetchDeps,
  type AntigravityTokenCacheEntry,
} from '../platform/aiQuotaProviders';

const STORAGE_KEY = 'tabos_state_v6';
const LEGACY_STORAGE_KEY = 'mytab_state_v6';
const NOTIFIED_TODOS_KEY = 'tabos_notified_todos_v1';
const HABIT_ALARM_NAME = 'tabos_habit_reminder_tick';
const LEGACY_HABIT_ALARM_NAME = 'mytab_habit_reminder_tick';
const AI_QUOTA_ALARM_NAME = 'tabos_ai_quota_poll_tick';
const CLAUDE_ORG_CACHE_KEY = 'tabos_ai_quota_claude_org_v1';
const ANTIGRAVITY_TOKEN_CACHE_KEY = 'tabos_ai_quota_ag_token_v1';

function antigravityTokenFingerprint(refreshToken: string): string {
  const trimmed = refreshToken.trim();
  const prefix = trimmed.slice(0, 8);
  const suffix = trimmed.length > 8 ? trimmed.slice(-8) : '';
  return `${prefix}_${trimmed.length}_${suffix}`;
}
const TODO_DEFAULT_NOTIFY_TIME = '09:00';
const NOTIFY_WINDOW_MS = 600_000;

let quotaRefreshInFlight: Promise<AiQuotaCacheMap> | null = null;
let quotaAlarmSyncQueue: Promise<void> = Promise.resolve();

function ensureHabitAlarm() {
  chrome.alarms.clear(LEGACY_HABIT_ALARM_NAME).catch(() => {});
  chrome.alarms.create(HABIT_ALARM_NAME, { periodInMinutes: 1 });
}

async function readAiQuotaSettingsFromStorage(): Promise<AiQuotaSettings> {
  const data = await chrome.storage.local.get([STORAGE_KEY, LEGACY_STORAGE_KEY]);
  const state = (data?.[STORAGE_KEY] ?? data?.[LEGACY_STORAGE_KEY]) as PersistedState | undefined;
  return normalizeAiQuotaSettings(state?.aiQuota);
}

async function readAiQuotaCacheFromStorage(): Promise<AiQuotaCacheMap> {
  const data = await chrome.storage.local.get(AI_QUOTA_CACHE_KEY);
  const raw = data?.[AI_QUOTA_CACHE_KEY];
  return raw && typeof raw === 'object' ? (raw as AiQuotaCacheMap) : {};
}

function buildQuotaFetchDeps(): AiQuotaFetchDeps {
  return {
    getCookie: async (url: string, name: string): Promise<string | null> => {
      try {
        if (!chrome.cookies?.get) return null;
        const cookie = await chrome.cookies.get({ url, name });
        return cookie?.value ?? null;
      } catch {
        return null;
      }
    },
    getCachedClaudeOrgId: async (): Promise<string | null> => {
      try {
        const data = await chrome.storage.local.get(CLAUDE_ORG_CACHE_KEY);
        const val = data?.[CLAUDE_ORG_CACHE_KEY];
        return typeof val === 'string' && val.trim() ? val.trim() : null;
      } catch {
        return null;
      }
    },
    setCachedClaudeOrgId: async (orgId: string | null): Promise<void> => {
      try {
        if (!orgId) {
          await chrome.storage.local.remove(CLAUDE_ORG_CACHE_KEY);
        } else {
          await chrome.storage.local.set({ [CLAUDE_ORG_CACHE_KEY]: orgId });
        }
      } catch {
        // 忽略缓存写入错误
      }
    },
    getCachedAntigravityToken: async (
      refreshToken: string
    ): Promise<AntigravityTokenCacheEntry | null> => {
      const fp = antigravityTokenFingerprint(refreshToken);
      try {
        const data = await chrome.storage.local.get(ANTIGRAVITY_TOKEN_CACHE_KEY);
        const map = data?.[ANTIGRAVITY_TOKEN_CACHE_KEY];
        if (map && typeof map === 'object') {
          const entry = (map as Record<string, unknown>)[fp];
          if (
            entry &&
            typeof entry === 'object' &&
            typeof (entry as AntigravityTokenCacheEntry).accessToken === 'string' &&
            typeof (entry as AntigravityTokenCacheEntry).expiresAt === 'number'
          ) {
            return entry as AntigravityTokenCacheEntry;
          }
        }
      } catch {
        // 忽略缓存读取错误
      }
      return null;
    },
    setCachedAntigravityToken: async (
      refreshToken: string,
      entry: AntigravityTokenCacheEntry | null
    ): Promise<void> => {
      const fp = antigravityTokenFingerprint(refreshToken);
      try {
        const data = await chrome.storage.local.get(ANTIGRAVITY_TOKEN_CACHE_KEY);
        const current =
          data?.[ANTIGRAVITY_TOKEN_CACHE_KEY] &&
          typeof data[ANTIGRAVITY_TOKEN_CACHE_KEY] === 'object'
            ? { ...(data[ANTIGRAVITY_TOKEN_CACHE_KEY] as Record<string, AntigravityTokenCacheEntry>) }
            : {};
        if (!entry) {
          delete current[fp];
        } else {
          current[fp] = entry;
        }
        await chrome.storage.local.set({ [ANTIGRAVITY_TOKEN_CACHE_KEY]: current });
      } catch {
        // 忽略缓存写入错误
      }
    },
  };
}

function syncAiQuotaAlarm(): Promise<void> {
  quotaAlarmSyncQueue = quotaAlarmSyncQueue
    .catch(() => undefined)
    .then(async () => {
      const settings = await readAiQuotaSettingsFromStorage();
      const enabledCount = settings.accounts.filter((a) => a.enabled).length;
      if (settings.refreshMode === 'manual' || enabledCount === 0) {
        await chrome.alarms.clear(AI_QUOTA_ALARM_NAME);
        return;
      }
      const existing = await chrome.alarms.get(AI_QUOTA_ALARM_NAME);
      if (!existing || existing.periodInMinutes !== settings.refreshIntervalMinutes) {
        await chrome.alarms.create(AI_QUOTA_ALARM_NAME, {
          periodInMinutes: settings.refreshIntervalMinutes,
        });
      }
    });
  return quotaAlarmSyncQueue;
}

async function refreshSingleQuotaAccount(account: AiQuotaAccountConfig): Promise<AiQuotaSnapshot> {
  const deps = buildQuotaFetchDeps();
  const snapshot = await fetchAiQuotaForAccount(account, deps);
  const cache = await readAiQuotaCacheFromStorage();
  await chrome.storage.local.set({
    [AI_QUOTA_CACHE_KEY]: {
      ...cache,
      [account.id]: snapshot,
    },
  });
  return snapshot;
}

function refreshAllQuotaAccounts(
  overrideAccounts?: AiQuotaAccountConfig[]
): Promise<AiQuotaCacheMap> {
  if (quotaRefreshInFlight) {
    return quotaRefreshInFlight;
  }
  quotaRefreshInFlight = (async () => {
    const [settings, existingCache] = await Promise.all([
      readAiQuotaSettingsFromStorage(),
      readAiQuotaCacheFromStorage(),
    ]);
    const nextCache: AiQuotaCacheMap = { ...existingCache };
    const sourceAccounts =
      Array.isArray(overrideAccounts) && overrideAccounts.length > 0
        ? overrideAccounts
        : settings.accounts;
    const enabledAccounts = sourceAccounts.filter((a) => a.enabled);
    if (enabledAccounts.length === 0) {
      return nextCache;
    }

    const deps = buildQuotaFetchDeps();
    let writeChain: Promise<void> = Promise.resolve();
    const publishSnapshot = (accountId: string, snap: AiQuotaSnapshot) => {
      writeChain = writeChain
        .catch(() => undefined)
        .then(async () => {
          nextCache[accountId] = snap;
          await chrome.storage.local.set({ [AI_QUOTA_CACHE_KEY]: { ...nextCache } });
        });
      return writeChain;
    };

    await Promise.allSettled(
      enabledAccounts.map(async (account) => {
        const snap = await fetchAiQuotaForAccount(account, deps);
        await publishSnapshot(account.id, snap);
      })
    );
    await writeChain;
    return nextCache;
  })().finally(() => {
    quotaRefreshInFlight = null;
  });
  return quotaRefreshInFlight;
}

chrome.runtime.onInstalled.addListener(() => {
  ensureHabitAlarm();
  void syncAiQuotaAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  ensureHabitAlarm();
  void syncAiQuotaAlarm();
});

void syncAiQuotaAlarm().catch(() => {});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[STORAGE_KEY]) {
    void syncAiQuotaAlarm();
  }
});

async function blobToPngDataUrl(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function buildHabitIconDataUrl(habit: HabitItem): Promise<string> {
  try {
    if (typeof OffscreenCanvas === 'undefined') return 'icons/icon-128.png';
    const iconUrl = chrome.runtime.getURL(habit.icon.replace(/^\.\//, ''));
    const res = await fetch(iconUrl);
    if (!res.ok) return 'icons/icon-128.png';
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);

    const canvas = new OffscreenCanvas(256, 256);
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'icons/icon-128.png';

    ctx.fillStyle = habit.color || '#6946ff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalAlpha = 0.7;
    ctx.drawImage(bitmap, 64, 64, 128, 128);

    const outBlob = await canvas.convertToBlob({ type: 'image/png' });
    return await blobToPngDataUrl(outBlob);
  } catch {
    return 'icons/icon-128.png';
  }
}

async function buildTodoIconDataUrl(color: string): Promise<string> {
  try {
    if (typeof OffscreenCanvas === 'undefined') return 'icons/icon-128.png';
    const canvas = new OffscreenCanvas(256, 256);
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'icons/icon-128.png';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = color || '#007aff';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(128, 128, 76, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = color || '#007aff';
    ctx.beginPath();
    ctx.arc(128, 128, 48, 0, Math.PI * 2);
    ctx.fill();

    const outBlob = await canvas.convertToBlob({ type: 'image/png' });
    return await blobToPngDataUrl(outBlob);
  } catch {
    return 'icons/icon-128.png';
  }
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTodoTargetMs(todo: TodoItem, now: Date): { targetMs: number; timePart: string } | null {
  if (!todo.dueDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todo.dueDate);
  if (!match) return null;
  const timePart =
    todo.dueTime && /^\d{2}:\d{2}$/.test(todo.dueTime)
      ? todo.dueTime
      : TODO_DEFAULT_NOTIFY_TIME;
  const [hh, mm] = timePart.split(':').map(Number);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  const target = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    hh,
    mm,
    0,
    0
  );
  if (Number.isNaN(target.getTime())) return null;
  if (getLocalDateKey(target) !== getLocalDateKey(now)) return null;
  return { targetMs: target.getTime(), timePart };
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === AI_QUOTA_ALARM_NAME) {
    try {
      const settings = await readAiQuotaSettingsFromStorage();
      if (settings.refreshMode !== 'manual') {
        await refreshAllQuotaAccounts();
      }
    } catch (err) {
      console.error('[TabOS] AI Quota alarm error:', err);
    }
    return;
  }
  if (alarm.name !== HABIT_ALARM_NAME) return;
  try {
    const granted = await new Promise<boolean>((resolve) => {
      if (!chrome.notifications?.getPermissionLevel) {
        chrome.permissions.contains({ permissions: ['notifications'] }, resolve);
        return;
      }
      chrome.notifications.getPermissionLevel((lvl) => resolve(lvl === 'granted'));
    });
    if (!granted) return;

    const data = await chrome.storage.local.get([
      STORAGE_KEY,
      LEGACY_STORAGE_KEY,
      NOTIFIED_TODOS_KEY,
    ]);
    const state = (data?.[STORAGE_KEY] ?? data?.[LEGACY_STORAGE_KEY]) as PersistedState | undefined;
    if (!state) return;
    if (data?.[STORAGE_KEY] === undefined && data?.[LEGACY_STORAGE_KEY] !== undefined) {
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
    }

    const now = new Date();
    const nowMs = now.getTime();
    let mutated = false;

    if (state.habits?.length) {
      for (const habit of state.habits) {
        if (!habit.reminders?.length || !isHabitScheduledToday(habit, now)) continue;
        for (const rem of habit.reminders) {
          const target = new Date(now);
          target.setHours(rem.hours, rem.minutes, 0, 0);
          const targetMs = target.getTime();

          const withinWindow = nowMs >= targetMs && nowMs < targetMs + NOTIFY_WINDOW_MS;
          const alreadyShown = rem.lastShow !== undefined && rem.lastShow >= targetMs;
          if (!withinWindow || alreadyShown) continue;

          rem.lastShow = nowMs;
          mutated = true;

          const iconUrl = await buildHabitIconDataUrl(habit);
          chrome.notifications.create(`habit_${habit.id}_${rem.id}_${targetMs}`, {
            type: 'basic',
            iconUrl,
            title: habit.title,
            message: habit.description || habit.title,
            requireInteraction: true,
            priority: 1,
          });
        }
      }
    }

    if (mutated) {
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
    }

    if (state.todos?.length) {
      const rawNotified = data?.[NOTIFIED_TODOS_KEY];
      const notifiedMap: Record<string, number> =
        rawNotified && typeof rawNotified === 'object'
          ? { ...(rawNotified as Record<string, number>) }
          : {};
      let notifiedDirty = false;
      const expireCutoff = nowMs - 86_400_000 * 3;
      for (const [k, ts] of Object.entries(notifiedMap)) {
        if (typeof ts !== 'number' || ts < expireCutoff) {
          delete notifiedMap[k];
          notifiedDirty = true;
        }
      }

      const lists = Array.isArray(state.todoLists) ? state.todoLists : [];
      for (const todo of state.todos) {
        const parsed = parseTodoTargetMs(todo, now);
        if (!parsed) continue;
        const withinWindow =
          nowMs >= parsed.targetMs && nowMs < parsed.targetMs + NOTIFY_WINDOW_MS;
        if (!withinWindow) continue;

        const dedupeKey = `${todo.id}_${todo.dueDate}_${parsed.timePart}`;
        if (notifiedMap[dedupeKey]) continue;

        notifiedMap[dedupeKey] = nowMs;
        notifiedDirty = true;

        const matchedList = lists.find((l) => l.id === todo.listId) ?? lists[0];
        const iconUrl = await buildTodoIconDataUrl(matchedList?.color ?? '#007aff');
        const message =
          todo.text?.trim() ||
          (matchedList?.name ? `${matchedList.name} · ${parsed.timePart}` : parsed.timePart);

        chrome.notifications.create(`todo_${dedupeKey}`, {
          type: 'basic',
          iconUrl,
          title: todo.title,
          message,
          requireInteraction: true,
          priority: 1,
        });
      }

      if (notifiedDirty) {
        await chrome.storage.local.set({ [NOTIFIED_TODOS_KEY]: notifiedMap });
      }
    }
  } catch (err) {
    console.error('[TabOS] Alarm error:', err);
  }
});

chrome.notifications?.onClicked?.addListener((notificationId) => {
  if (!notificationId.startsWith('todo_')) return;
  chrome.notifications.clear(notificationId);
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') }).catch(() => {});
});

const PREVIEW_SESSION_KEY = 'tabos_preview_session_v1';

interface PreviewSessionState {
  tabId: number | null;
  openerTabId: number | null;
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function readPreviewSession(): Promise<PreviewSessionState> {
  try {
    const data = await chrome.storage.session.get(PREVIEW_SESSION_KEY);
    const raw = data?.[PREVIEW_SESSION_KEY] as Partial<PreviewSessionState> | undefined;
    return {
      tabId: typeof raw?.tabId === 'number' ? raw.tabId : null,
      openerTabId: typeof raw?.openerTabId === 'number' ? raw.openerTabId : null,
    };
  } catch {
    return { tabId: null, openerTabId: null };
  }
}

async function writePreviewSession(state: PreviewSessionState): Promise<void> {
  try {
    await chrome.storage.session.set({ [PREVIEW_SESSION_KEY]: state });
  } catch {
    // ignore session storage errors
  }
}

async function clearPreviewSession(): Promise<void> {
  try {
    await chrome.storage.session.remove(PREVIEW_SESSION_KEY);
  } catch {
    // ignore session storage errors
  }
}

chrome.tabs.onUpdated.addListener((updatedTabId, info) => {
  if (info.status !== 'complete') return;
  void (async () => {
    const session = await readPreviewSession();
    if (session.tabId !== updatedTabId) return;
    chrome.scripting
      .executeScript({
        target: { tabId: updatedTabId },
        files: ['previewMaker.js'],
      })
      .catch(() => {});
  })();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const session = await readPreviewSession();
    if (session.tabId !== tabId) return;
    const opener = session.openerTabId;
    await clearPreviewSession();
    if (opener !== null) {
      chrome.tabs.update(opener, { active: true }).catch(() => {});
    }
  })();
});

async function fetchJsonWithTimeout(url: string, timeoutMs = 8_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { credentials: 'omit', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action === 'open_link' && isSafeHttpUrl(message?.url)) {
    if (sender.tab?.id) {
      chrome.tabs.update(sender.tab.id, { url: message.url }).catch(() => {});
    }
    return false;
  }

  if (message?.action === 'checkPermissions' && Array.isArray(message?.permissions)) {
    chrome.permissions.contains({ permissions: message.permissions }, (granted) => {
      sendResponse({ granted });
    });
    return true;
  }

  if (message?.action === 'create_bookmark_preview' && isSafeHttpUrl(message?.bookmark?.url)) {
    const url: string = message.bookmark.url;
    const openerTabId = sender.tab?.id ?? null;

    void (async () => {
      try {
        const tab = await chrome.tabs.create({ url, active: true });
        if (!tab.id) return;
        await writePreviewSession({ tabId: tab.id, openerTabId });
      } catch {
        // ignore tab create error
      }
    })();
    return false;
  }

  if (message?.action === 'make_screenshot') {
    void (async () => {
      const session = await readPreviewSession();
      if (session.tabId !== null && sender.tab?.id !== session.tabId) {
        sendResponse(null);
        return;
      }
      const winId = sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
      try {
        const dataUrl = await chrome.tabs.captureVisibleTab(winId, { format: 'png' });
        sendResponse(dataUrl);
      } catch {
        sendResponse(null);
      }
    })();
    return true;
  }

  if (message?.action === 'close_bookmark_preview_tab') {
    void (async () => {
      const session = await readPreviewSession();
      const tabToClose = sender.tab?.id ?? session.tabId;
      const opener = session.openerTabId;
      await clearPreviewSession();
      if (tabToClose !== null && tabToClose !== undefined) {
        chrome.tabs.remove(tabToClose).catch(() => {});
      }
      if (opener !== null) {
        chrome.tabs.update(opener, { active: true }).catch(() => {});
      }
    })();
    return false;
  }

  if (message?.action === 'sync_ai_quota_alarm') {
    void syncAiQuotaAlarm()
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.action === 'refresh_ai_quota') {
    const overrideAccounts = Array.isArray(message?.accounts)
      ? (message.accounts as AiQuotaAccountConfig[])
      : undefined;
    void refreshAllQuotaAccounts(overrideAccounts)
      .then((cache) => sendResponse({ ok: true, cache }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'refresh_failed',
        })
      );
    return true;
  }

  if (message?.action === 'refresh_ai_quota_account') {
    void (async () => {
      try {
        const passed = message?.account as AiQuotaAccountConfig | undefined;
        let target: AiQuotaAccountConfig | undefined =
          passed && typeof passed.id === 'string' && typeof passed.providerId === 'string'
            ? passed
            : undefined;
        if (!target && typeof message?.accountId === 'string') {
          const settings = await readAiQuotaSettingsFromStorage();
          target = settings.accounts.find((a) => a.id === message.accountId);
        }
        if (!target) {
          sendResponse({ ok: false, error: 'account_not_found' });
          return;
        }
        const snapshot = await refreshSingleQuotaAccount(target);
        sendResponse({ ok: true, snapshot });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'refresh_failed',
        });
      }
    })();
    return true;
  }

  if (message?.action === 'fetch_bing_wallpapers') {
    const hosts = ['https://www.bing.com', 'https://cn.bing.com', 'https://global.bing.com'];
    (async () => {
      let lastErr = 'Network request failed';
      for (const host of hosts) {
        try {
          const r1 = await fetchJsonWithTimeout(
            `${host}/HPImageArchive.aspx?format=js&idx=0&n=8&uhd=1`,
            8_000
          );
          if (!r1.ok) {
            lastErr = `${host} HTTP ${r1.status}`;
            continue;
          }
          const d1 = (await r1.json()) as { images?: unknown[] };
          const images1 = Array.isArray(d1?.images) ? d1.images : [];
          if (images1.length === 0) {
            lastErr = `${host} empty images`;
            continue;
          }
          let images2: unknown[] = [];
          try {
            const r2 = await fetchJsonWithTimeout(
              `${host}/HPImageArchive.aspx?format=js&idx=7&n=8&uhd=1`,
              8_000
            );
            if (r2.ok) {
              const d2 = (await r2.json()) as { images?: unknown[] };
              if (Array.isArray(d2?.images)) {
                images2 = d2.images;
              }
            }
          } catch {
            // Non-fatal: first 8 days are sufficient
          }
          sendResponse({ ok: true, host, images: [...images1, ...images2] });
          return;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
        }
      }
      sendResponse({ ok: false, error: lastErr });
    })();
    return true;
  }

  return false;
});
