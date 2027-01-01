import React, { useLayoutEffect, useRef } from 'react';

export interface CollapsibleSidebarProps {
  open: boolean;
  widthClass?: string;
  innerWidthClass?: string;
  widthStyle?: string;
  mobileCollapse?: boolean;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}

const OUTER_OPEN_MOTION =
  'transition-[width,max-height,opacity,border-color] duration-[340ms] ease-[cubic-bezier(0.34,1.18,0.64,1)] motion-reduce:transition-none';
const OUTER_CLOSE_MOTION =
  'transition-[width,max-height,opacity,border-color] duration-[220ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none';

const INNER_OPEN_MOTION =
  'transition-[transform,opacity] duration-[360ms] ease-[cubic-bezier(0.34,1.34,0.64,1)] origin-left motion-reduce:transition-none';
const INNER_CLOSE_MOTION =
  'transition-[transform,opacity] duration-[200ms] ease-[cubic-bezier(0.4,0,1,1)] origin-left motion-reduce:transition-none';

export const CollapsibleSidebar: React.FC<CollapsibleSidebarProps> = ({
  open,
  widthClass = '',
  innerWidthClass,
  widthStyle,
  mobileCollapse = false,
  className = '',
  innerClassName = '',
  children,
}) => {
  const asideRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && asideRef.current?.contains(active)) {
      active.blur();
    }
  }, [open]);

  const outerMotion = open ? OUTER_OPEN_MOTION : OUTER_CLOSE_MOTION;
  const innerMotion = open ? INNER_OPEN_MOTION : INNER_CLOSE_MOTION;

  const outerSizeClass = widthStyle
    ? ''
    : mobileCollapse
    ? open
      ? `w-full max-h-[44%] border-b sm:border-b-0 sm:border-r opacity-100 sm:max-h-none ${widthClass}`
      : 'w-full max-h-0 border-b-0 sm:border-r-0 opacity-0 pointer-events-none sm:max-h-none sm:w-0'
    : open
    ? `${widthClass} border-r opacity-100`
    : 'w-0 border-r-0 opacity-0 pointer-events-none';

  const outerStyleState = widthStyle
    ? { width: open ? widthStyle : '0px' }
    : undefined;

  const innerSizeClass = widthStyle
    ? ''
    : innerWidthClass ?? widthClass;

  const innerStyleState = widthStyle ? { width: widthStyle } : undefined;

  const innerTransformClass = mobileCollapse
    ? open
      ? 'translate-y-0 sm:translate-x-0 scale-100 opacity-100'
      : '-translate-y-2 sm:translate-y-0 sm:-translate-x-5 scale-[0.98] opacity-0'
    : open
    ? 'translate-x-0 scale-100 opacity-100'
    : '-translate-x-5 scale-[0.98] opacity-0';

  const borderStateClass =
    widthStyle
      ? open
        ? 'border-r opacity-100'
        : 'border-r-0 opacity-0 pointer-events-none'
      : '';

  return (
    <aside
      ref={asideRef}
      inert={!open}
      style={outerStyleState}
      className={`shrink-0 overflow-hidden will-change-[width,opacity] ${outerMotion} ${outerSizeClass} ${borderStateClass} ${className}`}
    >
      <div
        style={innerStyleState}
        className={`flex h-full flex-col will-change-[transform,opacity] ${innerMotion} ${innerSizeClass} ${innerTransformClass} ${innerClassName}`}
      >
        {children}
      </div>
    </aside>
  );
};
