import React from 'react';
import type { AiQuotaStatus } from '../../types';
import type { AiQuotaProviderMeta } from '../../engine/aiQuota';

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) {
    return `rgba(0, 122, 255, ${alpha})`;
  }
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getHexLuminance(hex: string): number {
  const cleaned = hex.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) return 128;
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

/**
 * 正常水位使用平台品牌色（深色模式下自动提亮过暗品牌色以保证对比度），
 * 高水位或异常状态自动切换为 Apple 语义预警色。
 */
export function resolveQuotaAccentColor(
  providerColor: string,
  status?: AiQuotaStatus,
  isDark = false
): string {
  if (status === 'exceeded' || status === 'error') {
    return isDark ? '#ff453a' : '#ff3b30';
  }
  if (status === 'warning' || status === 'auth-required') {
    return isDark ? '#ff9f0a' : '#ff9500';
  }
  if (isDark && getHexLuminance(providerColor) < 55) {
    return '#a1a1aa';
  }
  return providerColor;
}

export function getQuotaStatusMeta(
  status?: AiQuotaStatus,
  isDark = false
): {
  label: string;
  dotColor: string;
  softBg: string;
  textColor: string;
} {
  switch (status) {
    case 'ok':
      return {
        label: '正常',
        dotColor: isDark ? '#30d158' : '#34c759',
        softBg: isDark ? 'rgba(48, 209, 88, 0.14)' : 'rgba(52, 199, 89, 0.12)',
        textColor: isDark ? '#30d158' : '#15803d',
      };
    case 'warning':
      return {
        label: '接近上限',
        dotColor: isDark ? '#ff9f0a' : '#ff9500',
        softBg: isDark ? 'rgba(255, 159, 10, 0.15)' : 'rgba(255, 149, 0, 0.12)',
        textColor: isDark ? '#ffb340' : '#c26700',
      };
    case 'exceeded':
      return {
        label: '已达上限',
        dotColor: isDark ? '#ff453a' : '#ff3b30',
        softBg: isDark ? 'rgba(255, 69, 58, 0.16)' : 'rgba(255, 59, 48, 0.11)',
        textColor: isDark ? '#ff6961' : '#dc2626',
      };
    case 'auth-required':
      return {
        label: '待登录授权',
        dotColor: isDark ? '#ff9f0a' : '#ff9500',
        softBg: isDark ? 'rgba(255, 159, 10, 0.15)' : 'rgba(255, 149, 0, 0.12)',
        textColor: isDark ? '#ffb340' : '#b45309',
      };
    case 'error':
      return {
        label: '查询异常',
        dotColor: isDark ? '#ff453a' : '#ff3b30',
        softBg: isDark ? 'rgba(255, 69, 58, 0.16)' : 'rgba(255, 59, 48, 0.11)',
        textColor: isDark ? '#ff6961' : '#dc2626',
      };
    default:
      return {
        label: '待同步',
        dotColor: isDark ? '#8e8e93' : '#aeaeb2',
        softBg: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
        textColor: isDark ? 'rgba(255, 255, 255, 0.56)' : '#6e6e73',
      };
  }
}

export function formatCompactReset(
  resetsAt: string | null | undefined,
  nowMs = Date.now()
): string {
  if (!resetsAt) return '';
  const target = new Date(resetsAt).getTime();
  if (!Number.isFinite(target)) return '';
  const diffSec = Math.floor((target - nowMs) / 1000);
  if (diffSec <= 0) return '即将重置';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  if (days > 0) {
    return hours > 0 ? `${days}天${hours}时` : `${days}天后`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}时${minutes}分` : `${hours}小时`;
  }
  return `${Math.max(1, minutes)}分钟`;
}

export type BrandBadgeSize = 'xs' | 'sm' | 'md' | 'lg';

const BADGE_SIZE_MAP: Record<BrandBadgeSize, { box: string; text: string }> = {
  xs: { box: 'h-6 w-6 rounded-[7px]', text: 'text-[9.5px]' },
  sm: { box: 'h-8 w-8 rounded-[9px]', text: 'text-[11px]' },
  md: { box: 'h-10 w-10 rounded-[11px]', text: 'text-[12.5px]' },
  lg: { box: 'h-12 w-12 rounded-[14px]', text: 'text-[14px]' },
};

interface ProviderBrandBadgeProps {
  meta: AiQuotaProviderMeta;
  isDark?: boolean;
  size?: BrandBadgeSize;
  className?: string;
  textClassName?: string;
}

export const ProviderBrandBadge: React.FC<ProviderBrandBadgeProps> = ({
  meta,
  isDark = false,
  size = 'md',
  className,
  textClassName,
}) => {
  const preset = BADGE_SIZE_MAP[size];
  const boxClass = className ?? preset.box;
  const labelClass = textClassName ?? preset.text;

  if (meta.icon) {
    const isSvg = meta.icon.endsWith('.svg');
    return (
      <span
        className={`relative flex shrink-0 items-center justify-center overflow-hidden ${boxClass}`}
        style={{
          backgroundColor: isDark ? 'rgba(245, 245, 247, 0.92)' : '#ffffff',
          boxShadow: isDark
            ? `0 2px 8px rgba(0, 0, 0, 0.28), inset 0 0 0 1px ${hexToRgba(meta.color, 0.28)}`
            : `0 1px 4px rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(0, 0, 0, 0.06)`,
        }}
      >
        <img
          src={meta.icon}
          alt={meta.name}
          draggable={false}
          className={isSvg ? 'h-[68%] w-[68%] object-contain' : 'h-full w-full object-cover'}
        />
      </span>
    );
  }

  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden font-semibold tracking-tight text-white select-none ${boxClass} ${labelClass}`}
      style={{
        backgroundImage: `linear-gradient(145deg, ${meta.color} 0%, ${hexToRgba(meta.color, 0.82)} 100%)`,
        boxShadow: isDark
          ? '0 2px 8px rgba(0, 0, 0, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.24)'
          : '0 2px 6px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
      }}
    >
      {meta.shortName}
    </span>
  );
};

interface QuotaRingGaugeProps {
  percent: number;
  color: string;
  trackColor: string;
  sizeClass?: string;
  strokeWidth?: number;
  children?: React.ReactNode;
}

export const QuotaRingGauge: React.FC<QuotaRingGaugeProps> = ({
  percent,
  color,
  trackColor,
  sizeClass = 'h-12 w-12',
  strokeWidth = 6.5,
  children,
}) => {
  const radius = (64 - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className={`relative flex shrink-0 items-center justify-center ${sizeClass}`}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition:
              'stroke-dashoffset 550ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease',
          }}
        />
      </svg>
      {children && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
};

interface QuotaProgressBarProps {
  percent: number;
  color: string;
  trackColor: string;
  heightClass?: string;
  className?: string;
}

export const QuotaProgressBar: React.FC<QuotaProgressBarProps> = ({
  percent,
  color,
  trackColor,
  heightClass = 'h-[6px]',
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const visibleWidth = clamped > 0 ? Math.max(3, clamped) : 0;

  return (
    <div
      className={`w-full overflow-hidden rounded-full ${heightClass} ${className}`}
      style={{ backgroundColor: trackColor }}
    >
      <div
        className="h-full rounded-full"
        style={{
          width: `${visibleWidth}%`,
          backgroundColor: color,
          transition: 'width 500ms cubic-bezier(0.22, 1, 0.36, 1), background-color 260ms ease',
        }}
      />
    </div>
  );
};

interface QuotaSegmentedBarProps {
  percent: number;
  color: string;
  trackColor: string;
  segments?: number;
  heightClass?: string;
  gapClass?: string;
  className?: string;
}

export const QuotaSegmentedBar: React.FC<QuotaSegmentedBarProps> = ({
  percent,
  color,
  trackColor,
  segments = 12,
  heightClass = 'h-[6px]',
  gapClass = 'gap-[2.5px]',
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const filledCount =
    clamped > 0 ? Math.max(1, Math.round((clamped / 100) * segments)) : 0;

  return (
    <div
      className={`flex w-full items-center ${gapClass} ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: segments }).map((_, idx) => (
        <span
          key={idx}
          className={`flex-1 rounded-full ${heightClass}`}
          style={{
            backgroundColor: idx < filledCount ? color : trackColor,
            transition: 'background-color 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      ))}
    </div>
  );
};
