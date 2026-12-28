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
    const buf = await outBlob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `data:image/png;base64,${btoa(binary)}`;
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
    const buf = await outBlob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `data:image/png;base64,${btoa(binary)}`;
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
  chrome.tabs.create({ url: 'chrome://newtab' }).catch(() => {});
});

// Preview maker tab tracking (no retained sendResponse across tabs!)
let previewTabId: number | null = null;
let previewOpenerTabId: number | null = null;
let previewUpdateListener: ((tabId: number, info: chrome.tabs.TabChangeInfo) => void) | null = null;

function cleanupPreviewListeners() {
  if (previewUpdateListener) {
    chrome.tabs.onUpdated.removeListener(previewUpdateListener);
    previewUpdateListener = null;
  }
  previewTabId = null;
  previewOpenerTabId = null;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === previewTabId) {
    const opener = previewOpenerTabId;
    cleanupPreviewListeners();
    if (opener !== null) {
      chrome.tabs.update(opener, { active: true }).catch(() => {});
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action === 'open_link' && message?.url) {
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

  if (message?.action === 'create_bookmark_preview' && message?.bookmark?.url) {
    const url: string = message.bookmark.url;
    cleanupPreviewListeners();
    previewOpenerTabId = sender.tab?.id ?? null;

    chrome.tabs
      .create({ url, active: true })
      .then((tab) => {
        if (!tab.id) return;
        const createdId = tab.id;
        previewTabId = createdId;

        previewUpdateListener = (updatedTabId, info) => {
          if (updatedTabId !== createdId || info.status !== 'complete') return;
          chrome.scripting
            .executeScript({
              target: { tabId: createdId },
              files: ['previewMaker.js'],
            })
            .catch(() => {});
        };
        chrome.tabs.onUpdated.addListener(previewUpdateListener);
      })
      .catch(() => {});
    return false;
  }

  if (message?.action === 'make_screenshot') {
    const winId = sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
    chrome.tabs
      .captureVisibleTab(winId, { format: 'png' })
      .then((dataUrl) => sendResponse(dataUrl))
      .catch(() => sendResponse(null));
    return true;
  }

  if (message?.action === 'close_bookmark_preview_tab') {
    const tabToClose = sender.tab?.id ?? previewTabId;
    const opener = previewOpenerTabId;
    cleanupPreviewListeners();
    if (tabToClose !== null && tabToClose !== undefined) {
      chrome.tabs.remove(tabToClose).catch(() => {});
    }
    if (opener !== null) {
      chrome.tabs.update(opener, { active: true }).catch(() => {});
    }
    return false;
  }

  if (message?.action === 'fetch_bing_wallpapers') {
    const hosts = ['https://www.bing.com', 'https://cn.bing.com', 'https://global.bing.com'];
    (async () => {
      let lastErr = 'Network request failed';
      for (const host of hosts) {
        try {
          const r1 = await fetch(`${host}/HPImageArchive.aspx?format=js&idx=0&n=8&uhd=1`, {
            credentials: 'omit',
          });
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
            const r2 = await fetch(`${host}/HPImageArchive.aspx?format=js&idx=7&n=8&uhd=1`, {
              credentials: 'omit',
            });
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
