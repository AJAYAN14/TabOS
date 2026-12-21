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
  className = 'h-[2.3vmin] w-[2.3vmin] rounded-md',
  textClassName = 'text-[1.1vmin]',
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
      compact ? 'gap-[0.45vmin] px-[0.5vmin]' : 'gap-[0.7vmin] px-[1vmin]'
    }`}
  >
    <ShieldCheck
      className={`shrink-0 text-[#007aff] ${
        compact ? 'h-[2.1vmin] w-[2.1vmin]' : 'h-[2.6vmin] w-[2.6vmin]'
      }`}
    />
    <div
      className={`font-semibold leading-tight ${
        compact ? 'text-[1.18vmin]' : 'text-[1.25vmin]'
      }`}
    >
      {title}
    </div>
    <div
      className={`line-clamp-2 leading-snug ${
        compact ? 'text-[0.98vmin]' : 'text-[1.05vmin]'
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
        className={`shrink-0 rounded-full bg-[#007aff] font-medium text-white shadow-xs hover:bg-[#0066d6] transition cursor-pointer ${
          compact
            ? 'mt-[0.1vmin] px-[1.1vmin] py-[0.35vmin] text-[1.02vmin]'
            : 'mt-[0.2vmin] px-[1.4vmin] py-[0.45vmin] text-[1.1vmin]'
        }`}
      >
        {actionLabel}
      </button>
    )}
  </div>
);
