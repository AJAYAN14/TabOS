import { useSyncExternalStore } from 'react';

export type ViewportMode = 'mobile' | 'desktop';

const MOBILE_QUERY = '(max-width: 767px)';

function getSnapshot(): ViewportMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'desktop';
  }
  return window.matchMedia(MOBILE_QUERY).matches ? 'mobile' : 'desktop';
}

function subscribe(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_QUERY);
  const handler = () => listener();
  mql.addEventListener('change', handler);
  return () => mql.removeEventListener('change', handler);
}

export function useViewportMode(): ViewportMode {
  return useSyncExternalStore(subscribe, getSnapshot, () => 'desktop');
}
