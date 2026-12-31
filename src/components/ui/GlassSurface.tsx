import React, { forwardRef, useRef } from 'react';
import {
  APPLE_SQUIRCLE_SMOOTHING,
  getViewportVminPx,
  useSquircle,
} from '../../hooks/useSquircle';

export interface GlassSurfaceProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** 主题标识，用于响应 prefers-reduced-transparency 减弱透明度无障碍降级。 */
  theme?: 'dark' | 'light';
  /** 圆角值（数字按 px 处理，或传入 CSS 字符串如 '2.4vmin'）。 */
  radius?: number | string;
  /** 是否在独立描边层与纯内容裁剪层启用 G3（Squircle）超椭圆圆角。 */
  squircle?: boolean;
  /** 可选自定义 G3 圆角像素计算器；未传时自动从 radius 解析。 */
  squircleRadius?: number | ((width: number, height: number) => number);
  /** 毛玻璃模糊半径（px），建议保持在 16~28px 以兼顾清晰度与合成帧率。 */
  blurPx?: number;
  /** 饱和度百分比，默认 180。 */
  saturate?: number;
  /** 毛玻璃底壳背景色或渐变。 */
  surfaceBackground?: string;
  /** 独立阴影层的 box-shadow，严禁改用 filter: drop-shadow。 */
  shadow?: string;
  /** 独立描边层的 1px 描边颜色，采用内阴影绘制避免影响布局尺寸。 */
  borderColor?: string;
  /** 独立高光内阴影（如顶部 1px 高光反射），叠加于描边层。 */
  innerHighlight?: string;
  /** 毛玻璃底壳层附加类名。 */
  glassClassName?: string;
  /** 内容层 ref，入场/退场 opacity 动画仅应作用于该层。 */
  contentRef?: React.Ref<HTMLDivElement>;
  /** 内容层附加类名。 */
  contentClassName?: string;
  /** 内容层内联样式。 */
  contentStyle?: React.CSSProperties;
  /** 是否保留外层 overflow-hidden（圆角裁剪内容）。 */
  clipContent?: boolean;
  /** 额外的覆盖层节点（例如独立定位的弹窗三角尖角），渲染于玻璃底壳之上、内容之下或同层。 */
  overlay?: React.ReactNode;
  children?: React.ReactNode;
}

function resolveRadius(radius: number | string | undefined): string | undefined {
  if (radius === undefined) return undefined;
  return typeof radius === 'number' ? `${radius}px` : radius;
}

function resolveSquircleRadius(
  radius: number | string | undefined,
  custom?: number | ((width: number, height: number) => number)
): number | ((width: number, height: number) => number) | null {
  if (custom !== undefined) return custom;
  if (typeof radius === 'number') return radius > 0 ? radius : 0;
  if (typeof radius === 'string') {
    const trimmed = radius.trim();
    const vminMatch = trimmed.match(/^([0-9.]+)vmin$/);
    if (vminMatch) {
      const value = parseFloat(vminMatch[1]);
      if (Number.isFinite(value)) {
        return () => getViewportVminPx(value);
      }
    }
    const pxMatch = trimmed.match(/^([0-9.]+)px$/);
    if (pxMatch) {
      const value = parseFloat(pxMatch[1]);
      if (Number.isFinite(value)) return value;
    }
  }
  return null;
}

function assignRef<T>(ref: React.Ref<T> | undefined, value: T | null): void {
  if (!ref) return;
  if (typeof ref === 'function') {
    ref(value);
  } else {
    (ref as React.MutableRefObject<T | null>).current = value;
  }
}

/**
 * 四层物理隔离毛玻璃容器：
 * 1. 外层容器仅负责定位、尺寸与 transform 位移缩放；
 * 2. 阴影层仅使用纯 box-shadow；
 * 3. 毛玻璃底壳层为独立无子级兄弟节点，使用纯 CSS border-radius 与 backdrop-filter；
 * 4. 描边层与高光层独立绘制（启用 squircle 时描边层切换为 G3 SVG 描边）；
 * 5. 内容层承载业务子元素并单独接收 opacity 动画（启用 squircle + clipContent 时走 G3 裁剪）。
 */
export const GlassSurface = forwardRef<HTMLDivElement, GlassSurfaceProps>(
  (
    {
      theme = 'light',
      radius = 24,
      squircle = false,
      squircleRadius,
      blurPx = 24,
      saturate = 180,
      surfaceBackground,
      shadow,
      borderColor,
      innerHighlight,
      glassClassName = '',
      contentRef,
      contentClassName = '',
      contentStyle,
      clipContent = false,
      overlay,
      className = '',
      style,
      children,
      ...rest
    },
    ref
  ) => {
    const borderRadius = resolveRadius(radius);
    const radiusStyle: React.CSSProperties = borderRadius ? { borderRadius } : {};
    const blurValue = `blur(${blurPx}px) saturate(${saturate}%)`;

    const resolvedSquircleRadius = squircle
      ? resolveSquircleRadius(radius, squircleRadius)
      : null;
    const isSquircleActive =
      squircle &&
      resolvedSquircleRadius !== null &&
      (typeof resolvedSquircleRadius === 'function' || resolvedSquircleRadius > 0);

    const g3BorderRef = useRef<HTMLDivElement | null>(null);
    const g3ContentClipRef = useRef<HTMLDivElement | null>(null);

    useSquircle(g3BorderRef, {
      radius: resolvedSquircleRadius ?? 0,
      smoothing: APPLE_SQUIRCLE_SMOOTHING,
      enabled: isSquircleActive && Boolean(borderColor),
      border: borderColor ? { width: 1, color: borderColor } : null,
    });

    useSquircle(g3ContentClipRef, {
      radius: resolvedSquircleRadius ?? 0,
      smoothing: APPLE_SQUIRCLE_SMOOTHING,
      enabled: isSquircleActive && clipContent,
    });

    const borderShadowParts: string[] = [];
    if (borderColor && !isSquircleActive) {
      borderShadowParts.push(`inset 0 0 0 1px ${borderColor}`);
    }
    if (innerHighlight) {
      borderShadowParts.push(innerHighlight);
    }
    const borderBoxShadow =
      borderShadowParts.length > 0 ? borderShadowParts.join(', ') : undefined;

    return (
      <div
        ref={ref}
        style={{ ...radiusStyle, ...style }}
        className={`relative ${className}`}
        {...rest}
      >
        {shadow && (
          <div
            aria-hidden="true"
            style={{ ...radiusStyle, boxShadow: shadow }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        <div
          aria-hidden="true"
          data-theme={theme}
          style={{
            ...radiusStyle,
            background: surfaceBackground,
            backdropFilter: blurValue,
            WebkitBackdropFilter: blurValue,
          }}
          className={`mac-modal-glass pointer-events-none absolute inset-0 ${glassClassName}`}
        />

        {borderBoxShadow && (
          <div
            aria-hidden="true"
            style={{ ...radiusStyle, boxShadow: borderBoxShadow }}
            className="pointer-events-none absolute inset-0 z-20"
          />
        )}

        {isSquircleActive && borderColor && (
          <div
            ref={g3BorderRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20"
          />
        )}

        {overlay}

        <div
          ref={(node) => {
            g3ContentClipRef.current = node;
            assignRef(contentRef, node);
          }}
          style={{
            ...(clipContent ? radiusStyle : undefined),
            ...contentStyle,
          }}
          className={`relative z-10 ${
            clipContent ? 'overflow-hidden' : ''
          } ${contentClassName}`}
        >
          {children}
        </div>
      </div>
    );
  }
);

GlassSurface.displayName = 'GlassSurface';
