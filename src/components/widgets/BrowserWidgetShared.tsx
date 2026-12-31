import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { formatDisplayDomain, getSafeFaviconUrl } from '../../platform/browser';

export const SiteTinyFavicon: React.FC<{
  url: string;
  title?: string;
  iconSrc?: string;
  useExtensionFavicon?: boolean;
  size?: number;
  className?: string;
  textClassName?: string;
}> = ({
  url,
  title,
  iconSrc,
  useExtensionFavicon = false,
  size = 32,
  className = 'h-[20px] w-[20px] rounded-md',
  textClassName = 'text-[10px]',
}) => {
  const [failed, setFailed] = useState(false);
  const resolved =
    iconSrc || getSafeFaviconUrl(url, { useExtensionFavicon, size });

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const initial = (title || formatDisplayDomain(url) || '?').trim().slice(0, 1).toUpperCase();

  if (!resolved || failed) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center bg-[#007aff]/15 font-semibold text-[#007aff] ${className} ${textClassName}`}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={resolved}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain ${className}`}
    />
  );
};

export const ExtensionPermissionCard: React.FC<{
  title: string;
  desc: string;
  actionLabel?: string;
  isDark: boolean;
  compact?: boolean;
  onAction?: () => void;
}> = ({ title, desc, actionLabel, isDark, compact = false, onAction }) => (
  <div
    className={`flex min-h-0 flex-1 flex-col items-center justify-center text-center ${
      compact ? 'gap-[4px] px-[4px]' : 'gap-[6px] px-[8px]'
    }`}
  >
    <ShieldCheck
      className={`shrink-0 text-[#007aff] ${
        compact ? 'h-[19px] w-[19px]' : 'h-[24px] w-[24px]'
      }`}
    />
    <div
      className={`font-semibold leading-tight ${
        compact ? 'text-[11px]' : 'text-[12px]'
      }`}
    >
      {title}
    </div>
    <div
      className={`line-clamp-2 leading-snug ${
        compact ? 'text-[9.5px]' : 'text-[10.5px]'
      } ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}
    >
      {desc}
    </div>
    {actionLabel && onAction && (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onAction();
        }}
        className={`shrink-0 rounded-full bg-[#007aff] font-medium text-white shadow-xs hover:bg-[#007aff] transition cursor-pointer ${
          compact
            ? 'mt-[2px] px-[10px] py-[3px] text-[10px]'
            : 'mt-[3px] px-[12px] py-[4px] text-[11px]'
        }`}
      >
        {actionLabel}
      </button>
    )}
  </div>
);
