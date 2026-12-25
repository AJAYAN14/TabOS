import { useEffect, useState } from 'react';
import { isStoredMediaKey, loadImageFromDB } from '../platform/storage';

const MAX_MEMORY_CACHE_ENTRIES = 48;
const imageMemoryCache = new Map<string, string>();

function setMemoryCache(key: string, value: string): void {
  if (imageMemoryCache.has(key)) {
    imageMemoryCache.delete(key);
  } else if (imageMemoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = imageMemoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      imageMemoryCache.delete(oldestKey);
    }
  }
  imageMemoryCache.set(key, value);
}

export function evictStoredImageCache(imageId?: string | null): void {
  if (!imageId) return;
  imageMemoryCache.delete(imageId);
}

function resolveImmediateSrc(imageId?: string | null): string | null {
  if (!imageId) return null;
  if (!isStoredMediaKey(imageId)) {
    return imageId;
  }
  const cached = imageMemoryCache.get(imageId);
  if (cached !== undefined) {
    imageMemoryCache.delete(imageId);
    imageMemoryCache.set(imageId, cached);
    return cached;
  }
  return null;
}

export type StoredImageStatus = 'idle' | 'loading' | 'loaded' | 'missing';

export interface StoredImageState {
  src: string | null;
  status: StoredImageStatus;
}

interface TrackedImageState extends StoredImageState {
  trackedId: string | null | undefined;
}

function deriveInitialTrackedState(imageId?: string | null): TrackedImageState {
  if (!imageId) {
    return { trackedId: imageId, src: null, status: 'idle' };
  }
  const immediate = resolveImmediateSrc(imageId);
  if (immediate) {
    return { trackedId: imageId, src: immediate, status: 'loaded' };
  }
  return { trackedId: imageId, src: null, status: 'loading' };
}

export function useStoredImageState(imageId?: string | null): StoredImageState {
  const [state, setState] = useState<TrackedImageState>(() =>
    deriveInitialTrackedState(imageId)
  );

  useEffect(() => {
    let active = true;
    if (!imageId) {
      setState({ trackedId: imageId, src: null, status: 'idle' });
      return;
    }
    const immediate = resolveImmediateSrc(imageId);
    if (immediate) {
      setState({ trackedId: imageId, src: immediate, status: 'loaded' });
      return;
    }
    setState((prev) =>
      prev.trackedId === imageId && prev.status === 'loading'
        ? prev
        : { trackedId: imageId, src: null, status: 'loading' }
    );
    loadImageFromDB(imageId).then((res) => {
      if (res) {
        setMemoryCache(imageId, res);
      }
      if (active) {
        setState({
          trackedId: imageId,
          src: res,
          status: res ? 'loaded' : 'missing',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [imageId]);

  if (state.trackedId !== imageId) {
    const derived = deriveInitialTrackedState(imageId);
    return { src: derived.src, status: derived.status };
  }

  return { src: state.src, status: state.status };
}

export function useStoredImage(imageId?: string | null): string | null {
  return useStoredImageState(imageId).src;
}
