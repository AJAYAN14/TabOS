import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { formatDisplayDomain, getSafeFaviconUrl } from '../../platform/browser';

export const SiteTinyFavicon: React.FC<{
  url: string;
  title?: string;
  iconSrc?: string;
  useExtensionFavicon?: boolean;
}> = ({ url, title, iconSrc, useExtensionFavicon = false }) => {
  const [failed, setFailed] = useState(false);
  const resolved =
    iconSrc || getSafeFaviconUrl(url, { useExtensionFavicon, size: 32 });

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const initial = (title || formatDisplayDomain(url) || '?').trim().slice(0, 1).toUpperCase();

  if (!resolved || failed) {
    return (
      <span className="flex h-[2.3vmin] w-[2.3vmin] shrink-0 items-center justify-center rounded-md bg-[#007aff]/15 text-[1.1vmin] font-semibold text-[#007aff]">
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
      className="h-[2.3vmin] w-[2.3vmin] shrink-0 rounded-md object-contain"
    />
  );
};

export const ExtensionPermissionCard: React.FC<{
  title: string;
  desc: string;
  actionLabel?: string;
  isDark: boolean;
  onAction?: () => void;
}> = ({ title, desc, actionLabel, isDark, onAction }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-[0.7vmin] px-[1vmin] text-center">
    <ShieldCheck className="h-[2.6vmin] w-[2.6vmin] text-[#007aff]" />
    <div className="text-[1.25vmin] font-semibold leading-tight">{title}</div>
    <div
      className={`line-clamp-2 text-[1.05vmin] leading-snug ${
        isDark ? 'text-white/55' : 'text-[#8e8e93]'
      }`}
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
        className="mt-[0.2vmin] rounded-full bg-[#007aff] px-[1.4vmin] py-[0.45vmin] text-[1.1vmin] font-medium text-white shadow-xs hover:bg-[#0066d6] transition cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
