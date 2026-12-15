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

export function useStoredImage(imageId?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(() => resolveImmediateSrc(imageId));

  useEffect(() => {
    let active = true;
    const immediate = resolveImmediateSrc(imageId);
    if (!imageId) {
      setSrc(null);
      return;
    }
    if (immediate) {
      setSrc(immediate);
      return;
    }
    loadImageFromDB(imageId).then((res) => {
      if (res) {
        setMemoryCache(imageId, res);
      }
      if (active) setSrc(res);
    });
    return () => {
      active = false;
    };
  }, [imageId]);

  return src;
}
