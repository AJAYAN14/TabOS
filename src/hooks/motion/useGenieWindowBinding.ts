import { useCallback, useLayoutEffect, useRef } from 'react';

export interface UseGenieWindowBindingOptions {
  open: boolean;
  minimized?: boolean;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  dialogRef: React.RefObject<HTMLDivElement | null>;
  backdropRef: React.RefObject<HTMLDivElement | null>;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  onBeforeMinimize?: () => void;
  onClose: () => void;
}

export interface UseGenieWindowBindingResult {
  isDormantMinimized: boolean;
  hiddenForGenieRef: React.MutableRefObject<boolean>;
  minimizedRef: React.MutableRefObject<boolean>;
  skipEnterAnimationRef: React.MutableRefObject<boolean>;
  handleMinimizeClick: (() => void) | undefined;
  isRestoringOpen: (wasMinimized: boolean) => boolean;
  genieBackdropClassName: string;
  genieDialogClassName: string;
}

export function useGenieWindowBinding({
  open,
  minimized = false,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  dialogRef,
  backdropRef,
  dialogElementRef,
  backdropElementRef,
  onMinimizeWindow,
  onBeforeMinimize,
}: UseGenieWindowBindingOptions): UseGenieWindowBindingResult {
  const hiddenForGenieRef = useRef(hiddenForGenie);
  hiddenForGenieRef.current = hiddenForGenie;
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;
  const skipEnterAnimationRef = useRef(skipEnterAnimation);
  skipEnterAnimationRef.current = skipEnterAnimation;
  const onBeforeMinimizeRef = useRef(onBeforeMinimize);
  onBeforeMinimizeRef.current = onBeforeMinimize;
  const onMinimizeWindowRef = useRef(onMinimizeWindow);
  onMinimizeWindowRef.current = onMinimizeWindow;

  const isDormantMinimized = !open && minimized;
  const keepRefsAlive = open || minimized;

  useLayoutEffect(() => {
    if (dialogElementRef) {
      dialogElementRef.current = keepRefsAlive ? dialogRef.current : null;
    }
    if (backdropElementRef) {
      backdropElementRef.current = keepRefsAlive ? backdropRef.current : null;
    }
    if (open && skipEnterAnimation && hiddenForGenie && backdropRef.current) {
      backdropRef.current.style.opacity = '0';
    }
    return () => {
      if (dialogElementRef && dialogElementRef.current === dialogRef.current) {
        dialogElementRef.current = null;
      }
      if (backdropElementRef && backdropElementRef.current === backdropRef.current) {
        backdropElementRef.current = null;
      }
    };
  }, [
    open,
    keepRefsAlive,
    dialogElementRef,
    backdropElementRef,
    dialogRef,
    backdropRef,
    skipEnterAnimation,
    hiddenForGenie,
  ]);

  const handleMinimize = useCallback(() => {
    if (hiddenForGenieRef.current) return;
    onMinimizeWindowRef.current?.(dialogRef.current, onBeforeMinimizeRef.current);
  }, [dialogRef]);

  const handleMinimizeClick = onMinimizeWindow ? handleMinimize : undefined;

  const isRestoringOpen = useCallback(
    (wasMinimized: boolean) => wasMinimized || Boolean(skipEnterAnimationRef.current),
    []
  );

  return {
    isDormantMinimized,
    hiddenForGenieRef,
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
    isRestoringOpen,
    genieBackdropClassName: isDormantMinimized
      ? 'pointer-events-none opacity-0 invisible ![backdrop-filter:none] ![-webkit-backdrop-filter:none]'
      : hiddenForGenie
      ? 'pointer-events-none'
      : '',
    genieDialogClassName:
      hiddenForGenie || isDormantMinimized
        ? 'pointer-events-none opacity-0 invisible'
        : '',
  };
}
