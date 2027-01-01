import type { HabitItem, PersistedState, TodoItem } from '../types';
import { isHabitScheduledToday } from '../engine/habits';

const STORAGE_KEY = 'tabos_state_v6';
const LEGACY_STORAGE_KEY = 'mytab_state_v6';
const NOTIFIED_TODOS_KEY = 'tabos_notified_todos_v1';
const HABIT_ALARM_NAME = 'tabos_habit_reminder_tick';
const LEGACY_HABIT_ALARM_NAME = 'mytab_habit_reminder_tick';
const TODO_DEFAULT_NOTIFY_TIME = '09:00';
const NOTIFY_WINDOW_MS = 600_000;

function ensureHabitAlarm() {
  chrome.alarms.clear(LEGACY_HABIT_ALARM_NAME).catch(() => {});
  chrome.alarms.create(HABIT_ALARM_NAME, { periodInMinutes: 1 });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureHabitAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  ensureHabitAlarm();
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
