import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useViewportMode } from '../../hooks/useViewportMode';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { useT } from '../../i18n';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { prefersReducedMotion, rubberBand } from '../../utils/spring';
import {
  ONBOARDING_STEPS,
  buildStepEnterAnimation,
  buildStepExitAnimation,
  clampOnboardingStepIndex,
  type OnboardingFinishAction,
} from './onboardingMotion';
import {
  AppearanceStep,
  CompanionStep,
  HelloIntroStage,
  HelloStep,
  PreferencesStep,
  ReadyStep,
  WallpaperStep,
} from './OnboardingSteps';

interface OnboardingFlowProps {
  open: boolean;
  onFinish: (action: OnboardingFinishAction) => void;
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  open,
  onFinish,
}) => {
  const t = useT();
  const isDark = useSystemDark();
  const isMobile = useViewportMode() === 'mobile';
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const surfaceSquircleRef = useRef<HTMLDivElement | null>(null);
  const borderSquircleRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentWrapperRef = useRef<HTMLDivElement | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [transitioning, setTransitioning] = useState(false);
  const [closing, setClosing] = useState(false);
  const [introPhase, setIntroPhase] = useState<'drawing' | 'fading' | 'revealed'>('revealed');
  const [introShouldAnimateReveal, setIntroShouldAnimateReveal] = useState(false);

  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const swipeLockedRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const swipeOffsetRef = useRef(0);
  const pendingDirectionRef = useRef<1 | -1 | null>(null);
  const closingRef = useRef(false);
  const introTimersRef = useRef<number[]>([]);

  const clearIntroTimers = useCallback(() => {
    introTimersRef.current.forEach((id) => window.clearTimeout(id));
    introTimersRef.current = [];
  }, []);

  const revealIntroContent = useCallback(
    (animateReveal = true) => {
      clearIntroTimers();
      setIntroShouldAnimateReveal(animateReveal);
      setIntroPhase('revealed');
    },
    [clearIntroTimers]
  );

  const handleIntroDrawComplete = useCallback(() => {
    clearIntroTimers();
    const pauseTimer = window.setTimeout(() => {
      setIntroPhase('fading');
      const revealTimer = window.setTimeout(() => {
        setIntroShouldAnimateReveal(true);
        setIntroPhase('revealed');
      }, 290);
      introTimersRef.current.push(revealTimer);
    }, 220);
    introTimersRef.current.push(pauseTimer);
  }, [clearIntroTimers]);

  const radiusPx = isMobile ? 0 : 28;
  useSquircle(surfaceSquircleRef, {
    radius: radiusPx,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: open && !isMobile,
    syncKey: isMobile ? 'm' : 'w',
  });
  useSquircle(borderSquircleRef, {
    radius: radiusPx,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    enabled: open && !isMobile,
    border: {
      width: 1,
      color: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.72)',
    },
    syncKey: `${isDark ? 'd' : 'l'}-${isMobile ? 'm' : 'w'}`,
  });

  useEffect(() => {
    if (!open) return;
    setStepIndex(0);
    setClosing(false);
    closingRef.current = false;
    clearIntroTimers();
    if (prefersReducedMotion()) {
      setIntroShouldAnimateReveal(false);
      setIntroPhase('revealed');
    } else {
      setIntroShouldAnimateReveal(false);
      setIntroPhase('drawing');
    }
    registerModal();
    return () => {
      clearIntroTimers();
      unregisterModal();
    };
  }, [clearIntroTimers, open, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    WALLPAPER_PRESETS.forEach((preset) => {
      const img = new Image();
      img.src = preset.src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    });
  }, [open]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    dialog.focus({ preventScroll: true });
    const cardEl = cardRef.current;
    const reduced = prefersReducedMotion();
    if (cardEl && !reduced) {
      cardEl.animate(
        [
          { transform: 'translate3d(0, 14px, 0) scale(0.965)' },
          { transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        {
          duration: 360,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
        }
      );
    }
    if (contentWrapperRef.current) {
      contentWrapperRef.current.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: reduced ? 160 : 240, easing: 'ease-out', fill: 'both' }
      );
    }
    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, [open]);

  const finishWithAction = useCallback(
    (action: OnboardingFinishAction = 'none') => {
      if (closingRef.current) return;
      closingRef.current = true;
      setClosing(true);

      const reduced = prefersReducedMotion();
      const duration = reduced ? 160 : 220;
      const cardEl = cardRef.current;
      const contentEl = contentWrapperRef.current;

      if (cardEl && !reduced) {
        cardEl.animate(
          [
            { transform: 'translate3d(0, 0, 0) scale(1)' },
            { transform: 'translate3d(0, 8px, 0) scale(0.97)' },
          ],
          {
            duration,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            fill: 'forwards',
          }
        );
      }
      if (contentEl) {
        contentEl.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration, easing: 'ease-in', fill: 'forwards' }
        );
      }

      window.setTimeout(() => {
        if (dialogRef.current?.open) {
          dialogRef.current.close();
        }
        onFinish(action);
      }, duration);
    },
    [onFinish]
  );

  const navigateToStep = useCallback(
    (targetIdx: number) => {
      const nextIdx = clampOnboardingStepIndex(targetIdx);
      if (nextIdx === stepIndex || transitioning || closingRef.current) return;
      if (introShouldAnimateReveal) {
        setIntroShouldAnimateReveal(false);
      }
      const direction: 1 | -1 = nextIdx > stepIndex ? 1 : -1;
      const stage = stageRef.current;
      const reduced = prefersReducedMotion();

      if (!stage) {
        setStepIndex(nextIdx);
        return;
      }

      setTransitioning(true);
      pendingDirectionRef.current = direction;
      const exitAnim = buildStepExitAnimation(direction, reduced);
      const anim = stage.animate(exitAnim.keyframes, {
        duration: exitAnim.durationMs,
        easing: 'cubic-bezier(0.4, 0, 1, 1)',
        fill: 'forwards',
      });

      const finalizeExit = () => {
        setStepIndex(nextIdx);
      };
      anim.onfinish = finalizeExit;
      anim.oncancel = finalizeExit;
    },
    [introShouldAnimateReveal, stepIndex, transitioning]
  );

  useLayoutEffect(() => {
    const dir = pendingDirectionRef.current;
    const stage = stageRef.current;
    if (dir === null || !stage) return;
    pendingDirectionRef.current = null;
    const reduced = prefersReducedMotion();
    const enterAnim = buildStepEnterAnimation(dir, reduced);
    const anim = stage.animate(enterAnim.keyframes, {
      duration: enterAnim.durationMs,
      easing: 'linear',
      fill: 'both',
    });
    const done = () => {
      stage.style.transform = '';
      stage.style.opacity = '';
      setTransitioning(false);
    };
    anim.onfinish = done;
    anim.oncancel = done;
  }, [stepIndex]);

  const handlePrimary = useCallback(() => {
    if (stepIndex >= ONBOARDING_STEPS.length - 1) {
      finishWithAction('none');
      return;
    }
    navigateToStep(stepIndex + 1);
  }, [finishWithAction, navigateToStep, stepIndex]);

  const handleBack = useCallback(() => {
    if (stepIndex <= 0) return;
    navigateToStep(stepIndex - 1);
  }, [navigateToStep, stepIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (closingRef.current || e.isComposing) return;
      if (introPhase !== 'revealed') {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
          e.preventDefault();
          revealIntroContent(true);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.getAttribute('role') === 'slider';

      if (e.key === 'ArrowRight' && !inInput) {
        e.preventDefault();
        if (stepIndex < ONBOARDING_STEPS.length - 1) {
          navigateToStep(stepIndex + 1);
        }
      } else if (e.key === 'ArrowLeft' && !inInput) {
        e.preventDefault();
        if (stepIndex > 0) {
          navigateToStep(stepIndex - 1);
        }
      } else if (
        e.key === 'Enter' &&
        !inInput &&
        tag !== 'BUTTON' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        handlePrimary();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePrimary, introPhase, navigateToStep, open, revealIntroContent, stepIndex]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (transitioning || closingRef.current || e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, [role="slider"]')) return;
    swipeStartXRef.current = e.clientX;
    swipeStartYRef.current = e.clientY;
    swipeLockedRef.current = 'none';
    swipeOffsetRef.current = 0;
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartXRef.current === null || swipeStartYRef.current === null) return;
    const dx = e.clientX - swipeStartXRef.current;
    const dy = e.clientY - swipeStartYRef.current;
    if (swipeLockedRef.current === 'none') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      swipeLockedRef.current = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    }
    if (swipeLockedRef.current !== 'horizontal' || !stageRef.current) return;
    const atStart = stepIndex === 0 && dx > 0;
    const atEnd = stepIndex === ONBOARDING_STEPS.length - 1 && dx < 0;
    const nextOffset = atStart || atEnd ? rubberBand(dx, 48) : dx * 0.45;
    swipeOffsetRef.current = nextOffset;
    stageRef.current.style.transform = `translate3d(${nextOffset.toFixed(1)}px, 0, 0)`;
  };

  const handleStagePointerEnd = () => {
    const startX = swipeStartXRef.current;
    const offset = swipeOffsetRef.current;
    swipeStartXRef.current = null;
    swipeStartYRef.current = null;
    const wasHorizontal = swipeLockedRef.current === 'horizontal';
    swipeLockedRef.current = 'none';
    swipeOffsetRef.current = 0;
    if (startX === null || !wasHorizontal || !stageRef.current) return;

    if (offset < -32 && stepIndex < ONBOARDING_STEPS.length - 1) {
      stageRef.current.style.transform = '';
      navigateToStep(stepIndex + 1);
    } else if (offset > 32 && stepIndex > 0) {
      stageRef.current.style.transform = '';
      navigateToStep(stepIndex - 1);
    } else {
      stageRef.current.animate(
        [
          { transform: `translate3d(${offset}px, 0, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
      stageRef.current.style.transform = '';
    }
  };

  if (!open) return null;

  const currentStepId = ONBOARDING_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ONBOARDING_STEPS.length - 1;
  const isPreviewStep = currentStepId === 'appearance' || currentStepId === 'wallpaper';
  const progressText = t.onboardingStepProgress
    .replace('{current}', String(stepIndex + 1))
    .replace('{total}', String(ONBOARDING_STEPS.length));

  const primaryLabel = isFirst
    ? t.onboardingBegin
    : isLast
    ? t.onboardingStart
    : t.onboardingNext;

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-label="TabOS Setup Assistant"
      onCancel={(e) => {
        e.preventDefault();
        finishWithAction('none');
      }}
      className="tabos-onboarding-dialog m-0 h-screen max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 outline-none"
    >
      <div
        className={`relative flex h-full w-full items-center justify-center transition-opacity duration-240 ${
          closing ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div
          aria-hidden="true"
          style={{
            backgroundColor: isPreviewStep
              ? isDark
                ? 'rgba(0, 0, 0, 0.14)'
                : 'rgba(15, 23, 42, 0.05)'
              : isDark
              ? 'rgba(8, 9, 12, 0.24)'
              : 'rgba(15, 23, 42, 0.10)',
            transition: 'background-color 280ms ease',
          }}
          className="pointer-events-none absolute inset-0"
        />
        <div
          aria-hidden="true"
          data-theme={isDark ? 'dark' : 'light'}
          style={{
            backdropFilter: 'blur(8px) saturate(120%)',
            WebkitBackdropFilter: 'blur(8px) saturate(120%)',
            opacity: isPreviewStep ? 0 : 1,
            transition: 'opacity 280ms ease',
          }}
          className="mac-modal-glass pointer-events-none absolute inset-0"
        />

        <div
          ref={cardRef}
          style={{
            borderRadius: `${radiusPx}px`,
            width: isMobile ? '100vw' : 'min(92vw, 700px)',
            height: isMobile ? '100dvh' : 'min(86vh, 520px)',
          }}
          className="relative"
        >
          {!isMobile && (
            <div
              aria-hidden="true"
              style={{
                borderRadius: `${radiusPx}px`,
                boxShadow: isDark
                  ? '0 40px 100px rgba(0, 0, 0, 0.56), 0 10px 28px rgba(0, 0, 0, 0.34), 0 0 0 0.5px rgba(255, 255, 255, 0.08)'
                  : '0 36px 90px rgba(15, 23, 42, 0.22), 0 8px 24px rgba(15, 23, 42, 0.09), 0 0 0 0.5px rgba(15, 23, 42, 0.08)',
              }}
              className="pointer-events-none absolute inset-0"
            />
          )}

          <div
            aria-hidden="true"
            data-theme={isDark ? 'dark' : 'light'}
            style={{
              borderRadius: `${radiusPx}px`,
              backdropFilter: 'blur(32px) saturate(185%)',
              WebkitBackdropFilter: 'blur(32px) saturate(185%)',
              backgroundColor: 'transparent',
            }}
            className="mac-modal-glass pointer-events-none absolute inset-0"
          />

          <div
            ref={surfaceSquircleRef}
            aria-hidden="true"
            style={{
              borderRadius: `${radiusPx}px`,
              backgroundColor: isDark
                ? 'rgba(30, 31, 36, 0.84)'
                : 'rgba(246, 246, 248, 0.88)',
              transition: 'background-color 220ms ease',
            }}
            className="pointer-events-none absolute inset-0"
          />

          <div
            ref={borderSquircleRef}
            aria-hidden="true"
            style={{
              borderRadius: `${radiusPx}px`,
              backgroundColor: 'transparent',
            }}
            className="pointer-events-none absolute inset-0 z-20"
          />

          {introPhase !== 'revealed' && (
            <HelloIntroStage
              fading={introPhase === 'fading'}
              onDrawComplete={handleIntroDrawComplete}
              onSkip={() => revealIntroContent(true)}
            />
          )}

          <div
            ref={contentWrapperRef}
            style={{ borderRadius: `${radiusPx}px` }}
            className="relative z-10 flex h-full w-full flex-col overflow-hidden"
          >
            <span aria-live="polite" className="sr-only">
              {progressText}
            </span>

            <main
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerEnd}
              onPointerCancel={handleStagePointerEnd}
              className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y"
            >
              <div ref={stageRef} className="min-h-full w-full">
                {currentStepId === 'hello' && introPhase === 'revealed' && (
                  <HelloStep
                    isDark={isDark}
                    animateReveal={introShouldAnimateReveal}
                  />
                )}
                {currentStepId === 'appearance' && (
                  <AppearanceStep isDark={isDark} />
                )}
                {currentStepId === 'wallpaper' && (
                  <WallpaperStep isDark={isDark} />
                )}
                {currentStepId === 'preferences' && (
                  <PreferencesStep isDark={isDark} />
                )}
                {currentStepId === 'companion' && (
                  <CompanionStep isDark={isDark} />
                )}
                {currentStepId === 'ready' && (
                  <ReadyStep isDark={isDark} onQuickAction={finishWithAction} />
                )}
              </div>
            </main>

            <footer
              style={
                introPhase === 'revealed' && introShouldAnimateReveal
                  ? { animationDelay: '150ms' }
                  : undefined
              }
              className={`flex h-[68px] shrink-0 items-center justify-between gap-3 px-6 sm:px-8 ${
                !isFirst
                  ? isDark
                    ? 'border-t border-white/[0.06]'
                    : 'border-t border-black/[0.055]'
                  : ''
              } ${
                introPhase === 'revealed'
                  ? introShouldAnimateReveal
                    ? 'onboarding-reveal-item'
                    : ''
                  : 'pointer-events-none opacity-0'
              }`}
            >
              <div className="flex min-w-[84px] items-center justify-start">
                {!isFirst ? (
                  <button
                    type="button"
                    onClick={handleBack}
                    disabled={transitioning}
                    className={`inline-flex h-[32px] items-center gap-0.5 rounded-full px-3 text-[13px] font-medium transition-[background-color,transform] duration-100 active:scale-[0.97] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 ${
                      isDark
                        ? 'bg-white/[0.09] text-white/88 ring-1 ring-inset ring-white/[0.10] hover:bg-white/[0.14]'
                        : 'bg-white text-[#1d1d1f] ring-1 ring-inset ring-black/[0.09] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-black/[0.03]'
                    }`}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 -ml-0.5" strokeWidth={2.2} />
                    <span>{t.onboardingBack}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => finishWithAction('none')}
                    className={`rounded-full px-2.5 py-1 text-[13px] font-normal transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 ${
                      isDark
                        ? 'text-white/50 hover:text-white/86'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {t.onboardingSkip}
                  </button>
                )}
              </div>

              <div className="flex flex-1 items-center justify-center">
                {!isLast && !isFirst && (
                  <button
                    type="button"
                    onClick={() => finishWithAction('none')}
                    className={`rounded-full px-3 py-1 text-[12.5px] font-normal transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 ${
                      isDark
                        ? 'text-white/48 hover:text-white/82'
                        : 'text-[#86868b] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {t.onboardingSkip}
                  </button>
                )}
              </div>

              <div className="flex min-w-[84px] items-center justify-end">
                <button
                  ref={primaryBtnRef}
                  type="button"
                  onClick={handlePrimary}
                  disabled={transitioning}
                  className={`inline-flex h-[32px] items-center justify-center rounded-full px-5 text-[13px] font-medium text-white transition-[background-color,transform] duration-100 active:scale-[0.97] disabled:opacity-60 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 focus-visible:ring-offset-2 ${
                    isDark
                      ? 'bg-[#0a84ff] hover:bg-[#1f8eff] focus-visible:ring-offset-[#1e1f24] shadow-[0_1px_2px_rgba(0,0,0,0.28),inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                      : 'bg-[#007aff] hover:bg-[#006be0] focus-visible:ring-offset-[#f6f6f8] shadow-[0_1px_2px_rgba(0,0,0,0.12),inset_0_0.5px_0_rgba(255,255,255,0.26)]'
                  }`}
                >
                  {primaryLabel}
                </button>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </dialog>
  );
};
