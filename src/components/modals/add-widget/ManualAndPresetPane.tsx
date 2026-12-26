import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import {
  getFaviconUrl,
  isFullBleedSvgIcon,
  openLink,
} from '../../../platform/browser';
import { getAppleIconRadiusPx, useSquircle } from '../../../hooks/useSquircle';
import { useStoredImage } from '../../../hooks/useStoredImage';
import { useT } from '../../../i18n';
import type {
  BookmarkData,
  BookmarkPreviewType,
  IconStyle,
} from '../../../types';
import { getElementOriginRect, type OriginRect } from '../../../utils/originRect';
import {
  getIconTileAppearance,
  MAC_ROUNDED_FONT,
  type IconTileAppearance,
} from '../../widgets/widgetTheme';
import { BookmarkPreviewSelect } from '../BookmarkPreviewSelect';

export interface LibraryCategoryOption {
  id: string;
  label: string;
}

export interface LibraryDisplayEntry {
  entryId: string;
  source: 'preset' | 'custom';
  customId?: string;
  category: string;
  data: BookmarkData;
}

const WEBP_BOOKMARK_ICONS = new Set([
  'gemini',
  'chatgpt',
  'zhipuai',
  'github',
  'x',
  'gmail',
  'douyin',
  'supabase',
  'vqq',
  'iqiyi',
]);

function resolveBookmarkIconSrc(icon?: string): string | undefined {
  if (!icon) return icon;
  const match = icon.match(
    /^(\.?\/static\/images\/bookmarks\/)([a-z0-9-]+)\.svg$/i
  );
  if (match && WEBP_BOOKMARK_ICONS.has(match[2].toLowerCase())) {
    return `${match[1]}${match[2]}.webp`;
  }
  return icon;
}

interface ManualBookmarkPaneProps {
  mode?: 'create' | 'edit';
  lang: 'zh-CN' | 'en';
  isDark?: boolean;
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  bmTitle: string;
  bmUrl: string;
  bmBg: string;
  bmIcon?: string;
  bmIconBg?: string;
  bmPreviewType: BookmarkPreviewType;
  bmPreviewImageId?: string;
  bmCategory: string;
  categoryOptions: LibraryCategoryOption[];
  alsoAddToDesktop?: boolean;
  bmUrlError: string;
  onChangeTitle: (val: string) => void;
  onChangeUrl: (val: string) => void;
  onChangeCategory: (categoryId: string) => void;
  onChangeAlsoAddToDesktop?: (checked: boolean) => void;
  onChangePreview: (patch: {
    previewType: BookmarkPreviewType;
    previewImageId?: string;
    icon?: string;
  }) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export const ManualBookmarkPane: React.FC<ManualBookmarkPaneProps> = ({
  mode = 'create',
  lang,
  isDark = false,
  nameInputRef,
  bmTitle,
  bmUrl,
  bmBg,
  bmIcon,
  bmIconBg,
  bmPreviewType,
  bmPreviewImageId,
  bmCategory,
  categoryOptions,
  alsoAddToDesktop = false,
  bmUrlError,
  onChangeTitle,
  onChangeUrl,
  onChangeCategory,
  onChangeAlsoAddToDesktop,
  onChangePreview,
  onSubmit,
  onCancel,
}) => {
  const t = useT();

  const inputBaseClass = isDark
    ? 'bg-white/[0.08] border-white/[0.12] text-white placeholder:text-white/38 focus:border-[#0a84ff] focus:bg-white/[0.11]'
    : 'bg-white/85 border-black/[0.09] text-[#1d1d1f] placeholder:text-black/36 focus:border-[#007aff] focus:bg-white';

  return (
    <form onSubmit={onSubmit} className="w-full space-y-3.5">
      <div>
        <input
          ref={nameInputRef}
          type="text"
          value={bmTitle}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder={t.title}
          className={`h-[42px] w-full rounded-[13px] border px-3.5 text-[13.5px] outline-none transition-colors ${inputBaseClass}`}
        />
      </div>

      <div>
        <input
          type="text"
          value={bmUrl}
          onChange={(e) => onChangeUrl(e.target.value)}
          placeholder="https://example.com"
          className={`h-[42px] w-full rounded-[13px] border px-3.5 text-[13.5px] outline-none transition-colors ${
            bmUrlError
              ? 'border-[#ff453a] bg-[#ff453a]/[0.06] text-inherit'
              : inputBaseClass
          }`}
        />
        {bmUrlError && (
          <p className="mt-1.5 text-[12px] text-[#ff453a]">{bmUrlError}</p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <span
          className={`shrink-0 text-[13px] font-medium ${
            isDark ? 'text-white/75' : 'text-[#3a3a3c]'
          }`}
        >
          {t.appLibraryCategoryLabel}
        </span>
        <select
          value={bmCategory}
          onChange={(e) => onChangeCategory(e.target.value)}
          className={`h-[36px] min-w-[160px] max-w-[230px] flex-1 rounded-[11px] border px-3 text-[13px] outline-none transition-colors cursor-pointer ${
            isDark
              ? 'bg-[#252630] border-white/[0.12] text-white focus:border-[#0a84ff]'
              : 'bg-white/90 border-black/[0.09] text-[#1d1d1f] focus:border-[#007aff]'
          }`}
        >
          {categoryOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="pt-0.5">
        <BookmarkPreviewSelect
          title={bmTitle}
          url={bmUrl}
          background={bmBg}
          icon={bmIcon}
          iconBg={bmIconBg}
          previewType={bmPreviewType}
          previewImageId={bmPreviewImageId}
          onChange={onChangePreview}
          lang={lang}
          dark={isDark}
        />
      </div>

      {mode === 'create' && onChangeAlsoAddToDesktop && (
        <label
          className={`flex items-center gap-2.5 pt-1 text-[13px] select-none cursor-pointer ${
            isDark ? 'text-white/80' : 'text-[#3a3a3c]'
          }`}
        >
          <button
            type="button"
            role="checkbox"
            aria-checked={alsoAddToDesktop}
            onClick={() => onChangeAlsoAddToDesktop(!alsoAddToDesktop)}
            className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition cursor-pointer ${
              alsoAddToDesktop
                ? isDark
                  ? 'border-[#0a84ff] bg-[#0a84ff] text-white'
                  : 'border-[#007aff] bg-[#007aff] text-white'
                : isDark
                ? 'border-white/28 bg-white/[0.06]'
                : 'border-black/22 bg-white'
            }`}
          >
            {alsoAddToDesktop && <Check className="h-3 w-3 stroke-[3]" />}
          </button>
          <span>{t.appLibraryAlsoAddToDesktop}</span>
        </label>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2.5">
        <button
          type="button"
          onClick={onCancel}
          className={`h-[38px] rounded-[11px] px-5 text-[13.5px] font-medium transition-colors cursor-pointer ${
            isDark
              ? 'bg-white/[0.10] hover:bg-white/[0.16] text-white/85'
              : 'bg-black/[0.06] hover:bg-black/[0.10] text-[#3a3a3c]'
          }`}
        >
          {t.cancel}
        </button>
        <button
          type="submit"
          className={`h-[38px] rounded-[11px] px-6 text-[13.5px] font-medium text-white transition-colors cursor-pointer ${
            isDark
              ? 'bg-[#0a84ff] hover:bg-[#1e90ff]'
              : 'bg-[#007aff] hover:bg-[#0066d6]'
          }`}
        >
          {t.save}
        </button>
      </div>
    </form>
  );
};

interface BookmarkArtworkProps {
  data: BookmarkData;
  appearance: IconTileAppearance;
  useSquircleMask?: boolean;
}

const BookmarkIconArtwork: React.FC<BookmarkArtworkProps> = ({
  data,
  appearance,
  useSquircleMask = true,
}) => {
  const resolvedIcon = resolveBookmarkIconSrc(data.icon);
  const [stage, setStage] = useState<'primary' | 'favicon' | 'letter'>(() =>
    resolvedIcon ? 'primary' : 'favicon'
  );

  useEffect(() => {
    setStage(resolvedIcon ? 'primary' : 'favicon');
  }, [resolvedIcon, data.url]);

  const storedPreview = useStoredImage(
    data.previewType === 'created' || data.previewType === 'uploaded'
      ? data.previewImageId
      : null
  );

  const tileRef = useSquircle<HTMLDivElement>(null, {
    radius: getAppleIconRadiusPx,
    enabled: useSquircleMask,
  });

  const showFullImage =
    (data.previewType === 'created' || data.previewType === 'uploaded') &&
    Boolean(storedPreview);
  const showLetter =
    !showFullImage && (data.previewType === 'text' || stage === 'letter');

  const fallbackBg = data.iconBg || data.background || '#ffffff';
  const isPrimaryFullBleed =
    !showFullImage &&
    !showLetter &&
    stage === 'primary' &&
    isFullBleedSvgIcon(data.icon);

  const resolvedBg = showFullImage
    ? '#1e2025'
    : showLetter
    ? appearance.tileBg ?? (data.background || '#007aff')
    : appearance.tileBg ?? (isPrimaryFullBleed ? 'transparent' : fallbackBg);

  const imgSrc = showFullImage
    ? storedPreview!
    : stage === 'primary' && resolvedIcon
    ? resolvedIcon
    : getFaviconUrl(data.url);

  const isFullCover =
    showFullImage || (stage === 'primary' && Boolean(resolvedIcon));
  const mediaStyle = appearance.getMediaStyle(isFullCover);
  const initial = (data.title || data.url || '?')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <div
      ref={tileRef}
      style={{
        borderRadius: '25.6%',
        backgroundColor: resolvedBg,
        ...(showFullImage ? {} : appearance.tileStyle),
      }}
      className="relative flex h-full w-full items-center justify-center overflow-hidden shadow-[0_4px_12px_rgba(0,0,0,0.14)]"
    >
      {showLetter ? (
        <span
          style={{
            fontFamily: MAC_ROUNDED_FONT,
            color: appearance.letterFill,
          }}
          className="text-[44%] font-semibold leading-none select-none"
        >
          {initial}
        </span>
      ) : (
        <img
          src={imgSrc}
          alt={data.title}
          draggable={false}
          loading="lazy"
          style={mediaStyle}
          className={
            isFullCover
              ? 'h-full w-full object-cover select-none'
              : 'h-[62%] w-[62%] object-contain select-none'
          }
          onError={() => {
            if (showFullImage) return;
            if (stage === 'primary') {
              setStage('favicon');
            } else {
              setStage('letter');
            }
          }}
        />
      )}
      {appearance.overlayRingShadow && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[25.6%]"
          style={{ boxShadow: appearance.overlayRingShadow }}
        />
      )}
    </div>
  );
};

export interface AppLibrarySiteTileProps {
  entry: LibraryDisplayEntry;
  iconStyle: IconStyle;
  isDark: boolean;
  pushing?: boolean;
  showLabel?: boolean;
  onLaunch: (entry: LibraryDisplayEntry) => void;
  onContextMenuEntry: (
    entry: LibraryDisplayEntry,
    pos: { x: number; y: number }
  ) => void;
}

export const AppLibrarySiteTile: React.FC<AppLibrarySiteTileProps> = ({
  entry,
  iconStyle,
  isDark,
  pushing = false,
  showLabel = true,
  onLaunch,
  onContextMenuEntry,
}) => {
  const appearance = getIconTileAppearance(iconStyle);

  return (
    <button
      type="button"
      title={entry.data.title}
      onClick={(e) => {
        e.stopPropagation();
        onLaunch(entry);
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
          openLink(entry.data.url, 'newTab');
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenuEntry(entry, { x: e.clientX, y: e.clientY });
      }}
      className={`group/tile relative flex flex-col items-center gap-1.5 focus:outline-none cursor-pointer ${
        pushing ? 'push-animation' : ''
      }`}
    >
      <div className="relative aspect-square w-full transition-transform duration-150 ease-out group-hover/tile:scale-[1.045] group-active/tile:scale-[0.93]">
        <BookmarkIconArtwork data={entry.data} appearance={appearance} />
      </div>

      {showLabel && (
        <span
          className={`w-full truncate text-center text-[12px] font-medium leading-tight select-none ${
            isDark
              ? 'text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
              : 'text-[#1d1d1f] drop-shadow-[0_1px_1px_rgba(255,255,255,0.55)]'
          }`}
        >
          {entry.data.title}
        </span>
      )}
    </button>
  );
};

const getPodSquircleRadius = (w: number, h: number) => Math.min(w, h) * 0.225;

export interface AppLibraryCategoryPodProps {
  categoryId: string;
  title: string;
  entries: LibraryDisplayEntry[];
  iconStyle: IconStyle;
  isDark: boolean;
  pushingKey: string | null;
  hiddenAsMorphOrigin?: boolean;
  dimmed?: boolean;
  onLaunchEntry: (entry: LibraryDisplayEntry) => void;
  onContextMenuEntry: (
    entry: LibraryDisplayEntry,
    pos: { x: number; y: number }
  ) => void;
  onContextMenuPod?: (
    categoryId: string,
    pos: { x: number; y: number }
  ) => void;
  onExpandCategory: (categoryId: string, originRect: OriginRect | null) => void;
  registerPodEl?: (categoryId: string, el: HTMLDivElement | null) => void;
}

export const AppLibraryCategoryPod: React.FC<AppLibraryCategoryPodProps> = ({
  categoryId,
  title,
  entries,
  iconStyle,
  isDark,
  pushingKey,
  hiddenAsMorphOrigin = false,
  dimmed = false,
  onLaunchEntry,
  onContextMenuEntry,
  onContextMenuPod,
  onExpandCategory,
  registerPodEl,
}) => {
  const podBoxRef = useRef<HTMLDivElement | null>(null);
  const appearance = getIconTileAppearance(iconStyle);

  useSquircle<HTMLDivElement>(podBoxRef, {
    radius: getPodSquircleRadius,
    border: {
      width: 1,
      color: isDark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(255, 255, 255, 0.68)',
    },
  });

  const setPodRef = (el: HTMLDivElement | null) => {
    podBoxRef.current = el;
    registerPodEl?.(categoryId, el);
  };

  const triggerExpand = () => {
    onExpandCategory(categoryId, getElementOriginRect(podBoxRef.current));
  };

  const handlePodContextMenu = (e: React.MouseEvent) => {
    if (!onContextMenuPod) return;
    e.preventDefault();
    e.stopPropagation();
    onContextMenuPod(categoryId, { x: e.clientX, y: e.clientY });
  };

  // 对齐原生 iPadOS：条目数 <= 4 时 4 格全部渲染可直接启动的大图标；> 4 时右下角第 4 格聚合为 2×2 迷你四宫格展开入口
  const hasMiniCluster = entries.length > 4;
  const directEntries = hasMiniCluster ? entries.slice(0, 3) : entries.slice(0, 4);
  const miniEntries = hasMiniCluster ? entries.slice(3, 7) : [];

  const podSurfaceStyle: React.CSSProperties = isDark
    ? {
        background:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.125) 0%, rgba(255, 255, 255, 0.075) 100%)',
        boxShadow: '0 14px 32px rgba(0, 0, 0, 0.24)',
      }
    : {
        background:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.62) 0%, rgba(255, 255, 255, 0.44) 100%)',
        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.09)',
      };

  return (
    <div
      className={`flex flex-col items-center gap-2.5 transition-[transform,opacity] duration-250 ease-out ${
        hiddenAsMorphOrigin
          ? 'opacity-0 pointer-events-none'
          : dimmed
          ? 'scale-[0.95] opacity-40 pointer-events-none'
          : 'opacity-100'
      }`}
    >
      <div
        ref={setPodRef}
        onClick={triggerExpand}
        onContextMenu={handlePodContextMenu}
        style={podSurfaceStyle}
        className="relative aspect-square w-full rounded-[22.5%] p-[13.5%] cursor-pointer transition-transform duration-200 ease-out hover:scale-[1.015]"
      >
        <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[11.5%]">
          {directEntries.map((entry) => (
            <div key={entry.entryId} className="min-h-0 min-w-0">
              <AppLibrarySiteTile
                entry={entry}
                iconStyle={iconStyle}
                isDark={isDark}
                pushing={pushingKey === entry.entryId}
                showLabel={false}
                onLaunch={onLaunchEntry}
                onContextMenuEntry={onContextMenuEntry}
              />
            </div>
          ))}

          {hasMiniCluster && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerExpand();
              }}
              onContextMenu={handlePodContextMenu}
              aria-label={title}
              className="group/mini grid h-full w-full min-h-0 min-w-0 grid-cols-2 grid-rows-2 gap-[13%] p-[3%] rounded-[24%] cursor-pointer transition-transform duration-150 ease-out hover:scale-[1.05] active:scale-[0.94] focus:outline-none"
            >
              {miniEntries.map((entry) => (
                <div
                  key={`mini-${entry.entryId}`}
                  className="pointer-events-none relative min-h-0 min-w-0"
                >
                  <BookmarkIconArtwork
                    data={entry.data}
                    appearance={appearance}
                    useSquircleMask={false}
                  />
                </div>
              ))}
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={triggerExpand}
        onContextMenu={handlePodContextMenu}
        className={`max-w-full truncate px-2 text-center text-[13.5px] font-medium tracking-[-0.01em] cursor-pointer focus:outline-none ${
          isDark
            ? 'text-white/92 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)] hover:text-white'
            : 'text-[#1d1d1f] drop-shadow-[0_1px_2px_rgba(255,255,255,0.65)] hover:text-black'
        }`}
      >
        {title}
      </button>
    </div>
  );
};
