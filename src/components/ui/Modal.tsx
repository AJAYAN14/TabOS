import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { GlassSurface } from './GlassSurface';

export function macFieldClass(dark: boolean): string {
  return dark
    ? 'rounded-[10px] border border-white/12 bg-white/[0.08] text-white/95 placeholder:text-white/38 outline-none transition focus:border-[#0a84ff] focus:ring-[3px] focus:ring-[#0a84ff]/28'
    : 'rounded-[10px] border border-black/12 bg-white text-[#1c1c1e] placeholder:text-[#8e8e93] outline-none transition focus:border-[#007aff] focus:ring-[3px] focus:ring-[#007aff]/24';
}

export interface MacSegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

interface MacSegmentedControlProps<T extends string> {
  options: Array<MacSegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  dark?: boolean;
  shape?: 'rounded' | 'capsule';
  className?: string;
}

export function MacSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  dark = false,
  shape = 'rounded',
  className = '',
}: MacSegmentedControlProps<T>) {
  const count = Math.max(1, options.length);
  const activeIdx = Math.max(
    0,
    options.findIndex((opt) => opt.id === value)
  );
  const isCapsule = shape === 'capsule';
  const trackRadiusClass = isCapsule ? 'rounded-full p-[3px]' : 'rounded-[9px] p-[2.5px]';
  const thumbInsetClass = isCapsule
    ? 'top-[3px] bottom-[3px] left-[3px] rounded-full'
    : 'top-[2.5px] bottom-[2.5px] left-[2.5px] rounded-[7px]';
  const thumbWidth = isCapsule
    ? `calc((100% - 6px) / ${count})`
    : `calc((100% - 5px) / ${count})`;
  const btnRadiusClass = isCapsule ? 'rounded-full' : 'rounded-[7px]';

  return (
    <div
      role="radiogroup"
      className={`relative grid select-none ${trackRadiusClass} ${
        dark
          ? 'bg-white/[0.10] shadow-[inset_0_0.5px_1px_rgba(0,0,0,0.38)]'
          : 'bg-black/[0.065] shadow-[inset_0_0.5px_1px_rgba(0,0,0,0.06)]'
      } ${className}`}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      <div
        aria-hidden="true"
        style={{
          width: thumbWidth,
          transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`pointer-events-none absolute ${thumbInsetClass} ${
          dark
            ? 'bg-[#636366] shadow-[0_1px_3px_rgba(0,0,0,0.38),inset_0_0.5px_0_rgba(255,255,255,0.20)]'
            : 'bg-white shadow-[0_1px_3px_rgba(0,0,0,0.13),0_0.5px_1px_rgba(0,0,0,0.06)]'
        }`}
      />
      {options.map((opt, idx) => {
        const active = idx === activeIdx;
        const showLeftDivider = idx > 0 && idx !== activeIdx && idx - 1 !== activeIdx;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.id)}
            className={`relative z-10 inline-flex items-center justify-center gap-1 ${btnRadiusClass} px-2 py-[5px] text-[12px] font-medium transition-colors duration-150 cursor-pointer active:scale-[0.98] ${
              active
                ? dark
                  ? 'text-white'
                  : 'text-[#1c1c1e]'
                : dark
                ? 'text-white/64 hover:text-white/90'
                : 'text-[#6c6c70] hover:text-[#1c1c1e]'
            }`}
          >
            {showLeftDivider && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 h-3 w-px ${
                  dark ? 'bg-white/14' : 'bg-black/12'
                }`}
              />
            )}
            {opt.icon}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface MacTrafficLightsProps {
  onClose: () => void;
  onMinimize?: () => void;
  onToggleFullscreen?: () => void;
  fullscreen?: boolean;
  variant?: 'light' | 'dark';
  className?: string;
}

export const MacTrafficLights: React.FC<MacTrafficLightsProps> = ({
  onClose,
  onMinimize,
  onToggleFullscreen,
  fullscreen = false,
  variant = 'light',
  className = '',
}) => {
  const t = useT();
  const ringBorder =
    variant === 'dark' ? 'border border-black/35' : 'border border-black/12';
  const disabledDot =
    variant === 'dark'
      ? 'bg-white/14 border border-white/10 cursor-default'
      : 'bg-black/12 border border-black/8 cursor-default';

  return (
    <div
      className={`group/traffic inline-flex shrink-0 items-center gap-[8px] select-none ${className}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t.close}
        title={t.close}
        className={`relative flex h-3 w-3 items-center justify-center rounded-full bg-[#ff453a] ${ringBorder} shadow-[inset_0_0.5px_0_rgba(255,255,255,0.35)] transition-transform duration-150 active:brightness-90 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff453a]/50`}
      >
        <svg
          viewBox="0 0 12 12"
          className="h-[8px] w-[8px] opacity-0 transition-opacity duration-150 group-hover/traffic:opacity-100 group-focus-within/traffic:opacity-100"
          aria-hidden="true"
        >
          <path
            d="M3.2 3.2L8.8 8.8M8.8 3.2L3.2 8.8"
            stroke="#4d0000"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>

      <button
        type="button"
        onClick={onMinimize}
        disabled={!onMinimize}
        aria-label={t.minimize}
        title={onMinimize ? t.minimize : undefined}
        className={`relative flex h-3 w-3 items-center justify-center rounded-full ${
          onMinimize
            ? `bg-[#ffcc00] ${ringBorder} shadow-[inset_0_0.5px_0_rgba(255,255,255,0.4)] active:brightness-90 cursor-pointer`
            : disabledDot
        } transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc00]/50`}
      >
        {onMinimize && (
          <svg
            viewBox="0 0 12 12"
            className="h-[8px] w-[8px] opacity-0 transition-opacity duration-150 group-hover/traffic:opacity-100 group-focus-within/traffic:opacity-100"
            aria-hidden="true"
          >
            <path
              d="M2.6 6H9.4"
              stroke="#5c3c00"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        )}
      </button>

      <button
        type="button"
        onClick={onToggleFullscreen}
        disabled={!onToggleFullscreen}
        aria-label={fullscreen ? t.exitFullscreen : t.enterFullscreen}
        title={onToggleFullscreen ? (fullscreen ? t.exitFullscreen : t.enterFullscreen) : undefined}
        className={`relative flex h-3 w-3 items-center justify-center rounded-full ${
          onToggleFullscreen
            ? `bg-[#28cd41] ${ringBorder} shadow-[inset_0_0.5px_0_rgba(255,255,255,0.35)] active:brightness-90 cursor-pointer`
            : disabledDot
        } transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#28cd41]/50`}
      >
        {onToggleFullscreen && (
          <svg
            viewBox="0 0 12 12"
            className="h-[8px] w-[8px] opacity-0 transition-opacity duration-150 group-hover/traffic:opacity-100 group-focus-within/traffic:opacity-100"
            aria-hidden="true"
          >
            {fullscreen ? (
              <>
                <path d="M5.4 5.4H2.4L5.4 2.4V5.4Z" fill="#004d00" />
                <path d="M6.6 6.6H9.6L6.6 9.6V6.6Z" fill="#004d00" />
              </>
            ) : (
              <>
                <path d="M2.5 5.6V2.5H5.6L2.5 5.6Z" fill="#004d00" />
                <path d="M9.5 6.4V9.5H6.4L9.5 6.4Z" fill="#004d00" />
              </>
            )}
          </svg>
        )}
      </button>
    </div>
  );
};

interface MacWindowCornerControlsProps {
  onClose: () => void;
  onMinimize?: () => void;
  onToggleFullscreen?: () => void;
  fullscreen?: boolean;
  variant?: 'light' | 'dark';
  positionClass?: string;
  zIndexClass?: string;
  children?: React.ReactNode;
}

export const MacWindowCornerControls: React.FC<MacWindowCornerControlsProps> = ({
  onClose,
  onMinimize,
  onToggleFullscreen,
  fullscreen = false,
  variant = 'light',
  positionClass = 'left-4 top-[19px]',
  zIndexClass = 'z-30',
  children,
}) => (
  <div
    className={`pointer-events-auto absolute ${positionClass} ${zIndexClass} flex items-center gap-3 select-none`}
  >
    <MacTrafficLights
      variant={variant}
      onClose={onClose}
      onMinimize={onMinimize}
      onToggleFullscreen={onToggleFullscreen}
      fullscreen={fullscreen}
    />
    {children}
  </div>
);

/** 主应用级窗口统一默认尺寸（以日历窗口为基准） */
export const MAC_APP_WINDOW_SIZE_CLASS =
  'w-[min(124vmin,95vw)] h-[min(82vmin,89vh)] min-w-[min(740px,95vw)] min-h-[min(520px,89vh)] max-w-[95vw] max-h-[89vh]';

export interface MacWindowShellProps {
  open: boolean;
  minimized?: boolean;
  fullscreen?: boolean;
  hiddenForGenie?: boolean;
  isClosing: boolean;
  dialogRef: React.RefObject<HTMLDivElement | null>;
  backdropRef: React.RefObject<HTMLDivElement | null>;
  onBackdropDismiss: () => void;
  theme?: 'dark' | 'light';
  dialogTheme?: 'dark' | 'light';
  backdropClassName?: string;
  sizeClassName?: string;
  radiusClassName?: string;
  shadow?: string | null;
  dialogClassName?: string;
  role?: React.AriaRole;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  portal?: boolean;
  afterDialog?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * 统一窗口动画与合成层外壳：
 * 将背景模糊遮罩（backdropRef）与窗口缩放主体（dialogRef）物理拆分为平级兄弟层，
 * 并使用原生 box-shadow 替代高开销 filter: drop-shadow，避免首帧滤镜重绘与内部毛玻璃采样截断。
 */
export const MacWindowShell: React.FC<MacWindowShellProps> = ({
  open,
  minimized = false,
  fullscreen = false,
  hiddenForGenie = false,
  isClosing,
  dialogRef,
  backdropRef,
  onBackdropDismiss,
  theme,
  dialogTheme,
  backdropClassName = 'bg-[#1c1c1e]/34 backdrop-blur-[10px]',
  sizeClassName = MAC_APP_WINDOW_SIZE_CLASS,
  radiusClassName = 'rounded-[3vmin]',
  shadow = '0 24px 60px rgba(0, 0, 0, 0.34)',
  dialogClassName = 'flex-col',
  role = 'dialog',
  ariaLabel,
  ariaLabelledBy,
  portal = false,
  afterDialog,
  children,
}) => {
  const isDormantMinimized = !open && minimized;
  const shellNode = (
    <div
      data-theme={theme}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center ${
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing || hiddenForGenie ? 'pointer-events-none' : ''} ${
        isDormantMinimized ? 'pointer-events-none opacity-0 invisible' : ''
      }`}
    >
      <div
        ref={backdropRef}
        aria-hidden="true"
        data-theme={theme}
        className={`mac-modal-glass fixed inset-0 ${backdropClassName} ${
          isDormantMinimized
            ? 'pointer-events-none opacity-0 invisible ![backdrop-filter:none] ![-webkit-backdrop-filter:none]'
            : hiddenForGenie
            ? 'pointer-events-none'
            : ''
        }`}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            onBackdropDismiss();
          }
        }}
      />
      <div
        ref={dialogRef}
        role={role}
        aria-modal={role === 'dialog' ? true : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        data-theme={dialogTheme}
        style={!fullscreen && shadow ? { boxShadow: shadow } : undefined}
        className={`relative z-10 flex will-change-transform ${dialogClassName} ${
          hiddenForGenie || isDormantMinimized
            ? 'pointer-events-none opacity-0 invisible'
            : ''
        } ${
          fullscreen
            ? 'h-screen w-screen max-w-none max-h-none rounded-none'
            : `${sizeClassName} ${radiusClassName}`
        }`}
      >
        {children}
      </div>
      {afterDialog}
    </div>
  );

  return portal ? createPortal(shellNode, document.body) : shellNode;
};

interface ModalProps {
  open: boolean;
  minimized?: boolean;
  onClose: () => void;
  onMinimize?: () => void;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  requestCloseRef?: React.MutableRefObject<(() => void) | null>;
  animateOpacity?: boolean;
  animateBackdropOpacity?: boolean;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  title?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  bodyClassName?: string;
  hideHeader?: boolean;
  headerLeftExtra?: React.ReactNode;
  headerCenter?: React.ReactNode;
  headerRight?: React.ReactNode;
  headerClassName?: string;
  surfaceClassName?: string;
  footer?: React.ReactNode;
  showDoneFooter?: boolean;
  allowFullscreen?: boolean;
  useAppWindowSize?: boolean;
  onFullscreenChange?: (fullscreen: boolean) => void;
  appearance?: 'auto' | 'light' | 'dark';
}

export const Modal: React.FC<ModalProps> = ({
  open,
  minimized = false,
  onClose,
  onMinimize,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  requestCloseRef,
  animateOpacity,
  animateBackdropOpacity = true,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  title,
  children,
  maxWidthClass = 'max-w-[650px]',
  bodyClassName = 'p-6',
  hideHeader = false,
  headerLeftExtra,
  headerCenter,
  headerRight,
  headerClassName,
  surfaceClassName,
  footer,
  showDoneFooter = false,
  allowFullscreen = true,
  useAppWindowSize = false,
  onFullscreenChange,
  appearance = 'auto',
}) => {
  const t = useT();
  const titleId = useId();
  const systemDark = useSystemDark();
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const [fullscreen, setFullscreen] = useState(false);
  const onFullscreenChangeRef = useRef(onFullscreenChange);
  onFullscreenChangeRef.current = onFullscreenChange;
  const hiddenForGenieRef = useRef(hiddenForGenie);
  hiddenForGenieRef.current = hiddenForGenie;
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;
  const skipEnterAnimationRef = useRef(skipEnterAnimation);
  skipEnterAnimationRef.current = skipEnterAnimation;
  const wasMinimizedRef = useRef(false);

  const isDark = appearance === 'dark' ? true : appearance === 'light' ? false : systemDark;
  const hasCustomSurface = Boolean(surfaceClassName);
  const glassContentRef = useRef<HTMLDivElement | null>(null);
  const resolvedAnimateOpacity = animateOpacity ?? hasCustomSurface;

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.93,
    response: 0.21,
    dampingRatio: 1.0,
    exitDurationMs: 155,
    animateOpacity: resolvedAnimateOpacity,
    animateBackdropOpacity,
    contentRef: hasCustomSurface ? undefined : glassContentRef,
  });

  const keepRefsAlive = open || minimized;

  useLayoutEffect(() => {
    if (dialogElementRef) {
      dialogElementRef.current = keepRefsAlive ? dialogRef.current : null;
    }
    if (backdropElementRef) {
      backdropElementRef.current = keepRefsAlive ? backdropRef.current : null;
    }
    if (requestCloseRef) {
      requestCloseRef.current = open ? requestClose : null;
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
      if (requestCloseRef && requestCloseRef.current === requestClose) {
        requestCloseRef.current = null;
      }
    };
  }, [
    open,
    keepRefsAlive,
    dialogElementRef,
    backdropElementRef,
    requestCloseRef,
    requestClose,
    dialogRef,
    backdropRef,
    skipEnterAnimation,
    hiddenForGenie,
  ]);

  const handleMinimizeClick = onMinimizeWindow
    ? () => {
        if (hiddenForGenieRef.current) return;
        onMinimizeWindow(dialogRef.current);
      }
    : onMinimize;

  useEffect(() => {
    if (!open) {
      wasMinimizedRef.current = minimizedRef.current;
      return;
    }
    const isRestoring = wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
    wasMinimizedRef.current = false;
    if (!isRestoring) {
      setFullscreen(false);
      onFullscreenChangeRef.current?.(false);
    }
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hiddenForGenieRef.current) requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, requestClose, registerModal, unregisterModal]);

  if (!open && !minimized) return null;

  const resolvedHeaderClass =
    headerClassName ??
    (isDark
      ? 'border-b border-white/[0.08] bg-[#2c2c2e]/78'
      : 'border-b border-black/[0.07] bg-white/75');

  const footerNode =
    footer ??
    (showDoneFooter ? (
      <div
        className={`flex items-center justify-end px-5 py-3 shrink-0 border-t ${
          isDark
            ? 'border-white/[0.08] bg-[#242426]/72'
            : 'border-black/[0.07] bg-white/70'
        }`}
      >
        <button
          type="button"
          onClick={requestClose}
          className={`rounded-[8px] px-4 py-1.5 text-[12.5px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
            isDark
              ? 'bg-[#0a84ff] hover:bg-[#409cff]'
              : 'bg-[#007aff] hover:bg-[#0a84ff]'
          }`}
        >
          {t.done}
        </button>
      </div>
    ) : null);

  const customSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: () => getViewportVminPx(3),
    enabled: open && !fullscreen && hasCustomSurface,
  });
  const surfaceContent = (
    <>
      {!hideHeader && (
        <div
          className={`grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-3 shrink-0 ${resolvedHeaderClass}`}
        >
          <div className="flex items-center justify-start gap-3">
            <MacTrafficLights
              variant={isDark ? 'dark' : 'light'}
              onClose={requestClose}
              onMinimize={handleMinimizeClick}
              onToggleFullscreen={
                allowFullscreen
                  ? () =>
                      setFullscreen((v) => {
                        const next = !v;
                        onFullscreenChange?.(next);
                        return next;
                      })
                  : undefined
              }
              fullscreen={fullscreen}
            />
            {headerLeftExtra}
          </div>
          <div className="flex items-center justify-center min-w-0">
            {headerCenter ??
              (title ? (
                <h2
                  id={titleId}
                  className={`truncate text-[13.5px] font-semibold tracking-tight ${
                    isDark ? 'text-white/92' : 'text-[#1c1c1e]'
                  }`}
                >
                  {title}
                </h2>
              ) : null)}
          </div>
          <div className="flex items-center justify-end">{headerRight}</div>
        </div>
      )}
      <div className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>{children}</div>
      {footerNode}
    </>
  );

  return (
    <MacWindowShell
      portal
      open={open}
      minimized={minimized}
      fullscreen={fullscreen}
      hiddenForGenie={hiddenForGenie}
      isClosing={isClosing}
      dialogRef={dialogRef}
      backdropRef={backdropRef}
      onBackdropDismiss={requestClose}
      theme={isDark ? 'dark' : 'light'}
      sizeClassName={
        useAppWindowSize ? MAC_APP_WINDOW_SIZE_CLASS : `w-full ${maxWidthClass} max-h-[90vh]`
      }
      radiusClassName="rounded-[3vmin]"
      shadow={hasCustomSurface ? '0 24px 48px rgba(0, 0, 0, 0.32)' : null}
      ariaLabelledBy={!hideHeader && !headerCenter && title ? titleId : undefined}
    >
      {hasCustomSurface ? (
        <div
          ref={customSurfaceRef}
          data-theme={isDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mac-modal-glass flex min-h-0 flex-1 flex-col overflow-hidden ${surfaceClassName} ${
            fullscreen ? 'rounded-none' : 'rounded-[3vmin]'
          }`}
        >
          {surfaceContent}
        </div>
      ) : (
        <GlassSurface
          theme={isDark ? 'dark' : 'light'}
          radius={fullscreen ? 0 : '3vmin'}
          squircle={!fullscreen}
          blurPx={24}
          saturate={180}
          surfaceBackground={
            isDark ? 'rgba(30, 30, 34, 0.90)' : 'rgba(245, 245, 247, 0.92)'
          }
          shadow={fullscreen ? undefined : '0 24px 48px rgba(0, 0, 0, 0.32)'}
          borderColor={
            fullscreen
              ? undefined
              : isDark
              ? 'rgba(255, 255, 255, 0.12)'
              : 'rgba(0, 0, 0, 0.07)'
          }
          clipContent
          contentRef={glassContentRef}
          contentClassName="flex min-h-0 flex-1 flex-col"
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`flex min-h-0 flex-1 flex-col ${
            isDark ? 'text-white/95' : 'text-[#1c1c1e]'
          }`}
        >
          {surfaceContent}
        </GlassSurface>
      )}
    </MacWindowShell>
  );
};
