import React, { useCallback, useEffect, useState } from 'react';

const MAX_LOADED_AVATAR_CACHE = 64;
const loadedAvatarUrls = new Set<string>();

function rememberLoadedAvatar(url: string): void {
  if (!url) return;
  if (loadedAvatarUrls.has(url)) {
    loadedAvatarUrls.delete(url);
  } else if (loadedAvatarUrls.size >= MAX_LOADED_AVATAR_CACHE) {
    const oldest = loadedAvatarUrls.values().next().value;
    if (oldest !== undefined) {
      loadedAvatarUrls.delete(oldest);
    }
  }
  loadedAvatarUrls.add(url);
}

export const AccountAvatarSkeleton: React.FC<{ isDark?: boolean; className?: string }> = ({
  isDark = false,
  className = 'h-full w-full',
}) => (
  <span
    aria-hidden="true"
    data-theme={isDark ? 'dark' : 'light'}
    data-avatar-skeleton="true"
    className={`avatar-skeleton block ${className}`}
  />
);

type AvatarLoadStatus = 'loading' | 'loaded' | 'error';

interface TrackedAvatarState {
  trackedUrl: string;
  status: AvatarLoadStatus;
  instant: boolean;
  revealed: boolean;
}

function createInitialState(url: string): TrackedAvatarState {
  if (url && loadedAvatarUrls.has(url)) {
    return { trackedUrl: url, status: 'loaded', instant: true, revealed: true };
  }
  return { trackedUrl: url, status: 'loading', instant: false, revealed: false };
}

interface AccountAvatarProps {
  src: string;
  alt: string;
  fallback: React.ReactNode;
  loadingPlaceholder?: React.ReactNode;
  isDark?: boolean;
  imgClassName?: string;
  imgStyle?: React.CSSProperties;
}

export const AccountAvatar: React.FC<AccountAvatarProps> = ({
  src,
  alt,
  fallback,
  loadingPlaceholder,
  isDark = false,
  imgClassName = 'h-full w-full object-cover',
  imgStyle,
}) => {
  const normalizedSrc = src.trim();
  const [state, setState] = useState<TrackedAvatarState>(() =>
    createInitialState(normalizedSrc)
  );

  const effective =
    state.trackedUrl === normalizedSrc ? state : createInitialState(normalizedSrc);

  // 过渡事件因隐藏标签页等原因未触发时，兜底卸载骨架底衬避免透明头像透底
  useEffect(() => {
    if (!normalizedSrc || effective.status !== 'loaded' || effective.revealed) return;
    const timer = window.setTimeout(() => {
      setState((prev) =>
        prev.trackedUrl === normalizedSrc && prev.status === 'loaded' && !prev.revealed
          ? { ...prev, revealed: true }
          : prev
      );
    }, 160);
    return () => window.clearTimeout(timer);
  }, [normalizedSrc, effective.status, effective.revealed]);

  // 通过 commit 阶段 ref 同步检测浏览器缓存命中，避免首帧闪烁骨架
  const handleImgRef = useCallback(
    (el: HTMLImageElement | null) => {
      if (!el || !normalizedSrc) return;
      if (el.complete && el.naturalWidth > 0) {
        rememberLoadedAvatar(normalizedSrc);
        setState((prev) =>
          prev.trackedUrl === normalizedSrc && prev.status === 'loaded'
            ? prev
            : { trackedUrl: normalizedSrc, status: 'loaded', instant: true, revealed: true }
        );
      }
    },
    [normalizedSrc]
  );

  const handleLoad = useCallback(() => {
    if (!normalizedSrc) return;
    rememberLoadedAvatar(normalizedSrc);
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    setState((prev) =>
      prev.trackedUrl === normalizedSrc && prev.status === 'loaded'
        ? prev
        : {
            trackedUrl: normalizedSrc,
            status: 'loaded',
            instant: reduced,
            revealed: reduced,
          }
    );
  }, [normalizedSrc]);

  const handleTransitionEnd = useCallback(
    (e: React.TransitionEvent<HTMLImageElement>) => {
      if (e.propertyName !== 'opacity' || !normalizedSrc) return;
      setState((prev) =>
        prev.trackedUrl === normalizedSrc && prev.status === 'loaded' && !prev.revealed
          ? { ...prev, revealed: true }
          : prev
      );
    },
    [normalizedSrc]
  );

  const handleError = useCallback(() => {
    if (!normalizedSrc) return;
    loadedAvatarUrls.delete(normalizedSrc);
    setState({ trackedUrl: normalizedSrc, status: 'error', instant: true, revealed: false });
  }, [normalizedSrc]);

  if (!normalizedSrc || effective.status === 'error') {
    return <>{fallback}</>;
  }

  const isLoaded = effective.status === 'loaded';
  const showSkeleton = !isLoaded || !effective.revealed;
  const skeletonNode =
    loadingPlaceholder ?? <AccountAvatarSkeleton isDark={isDark} />;

  return (
    <>
      {showSkeleton ? skeletonNode : null}
      <img
        key={normalizedSrc}
        ref={handleImgRef}
        src={normalizedSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        draggable={false}
        style={imgStyle}
        onLoad={handleLoad}
        onTransitionEnd={handleTransitionEnd}
        onError={handleError}
        className={`${imgClassName} absolute inset-0 ${
          effective.instant
            ? isLoaded
              ? 'opacity-100'
              : 'opacity-0'
            : `transition-opacity duration-[90ms] ease-out motion-reduce:transition-none ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`
        }`}
      />
    </>
  );
};
