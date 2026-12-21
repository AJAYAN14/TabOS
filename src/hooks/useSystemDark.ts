import { useSyncExternalStore } from 'react';
import { useAppStore } from '../store/useAppStore';

function getSystemDarkSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const listeners = new Set<() => void>();
let mediaQuery: MediaQueryList | null = null;

function handleMediaChange() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
    } else {
      mediaQuery.addListener(handleMediaChange);
    }
  }
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && mediaQuery) {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleMediaChange);
      } else {
        mediaQuery.removeListener(handleMediaChange);
      }
      mediaQuery = null;
    }
  };
}

/**
 * 订阅系统底层深浅色偏好（不含应用内手动覆写）。
 */
export function useOsDark(): boolean {
  return useSyncExternalStore(subscribe, getSystemDarkSnapshot, () => false);
}

/**
 * 解析全站最终深浅色状态：支持全局「自动 / 浅色 / 深色」。
 */
export function useSystemDark(): boolean {
  const osDark = useOsDark();
  const theme = useAppStore((s) => s.settings.theme);
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return osDark;
}
