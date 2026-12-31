import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import {
  getFaviconUrl,
  isFullBleedSvgIcon,
  openLink,
} from '../../../platform/browser';
import { getAppleIconRadiusPx, useSquircle } from '../../../hooks/useSquircle';
import { useStoredImage } from '../../../hooks/useStoredImage';
import { useT, type SupportedLang } from '../../../i18n';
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
import { MacSelect } from '../../ui/MacPickers';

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
  lang: SupportedLang;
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
    : 'bg-white/85 border-black/[0.09] text-[#1c1c1e] placeholder:text-black/36 focus:border-[#007aff] focus:bg-white';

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
        <MacSelect
          value={bmCategory}
          onChange={onChangeCategory}
          dark={isDark}
          size="md"
          variant="bordered"
          className="min-w-[160px] max-w-[230px] flex-1 justify-between"
          options={categoryOptions.map((opt) => ({
            value: opt.id,
            label: opt.label,
          }))}
          ariaLabel={t.appLibraryCategoryLabel}
        />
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
              ? 'bg-[#0a84ff] hover:bg-[#409cff]'
              : 'bg-[#007aff] hover:bg-[#007aff]'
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
  fixedSizePx?: number;
  eager?: boolean;
}

function isLightHexColor(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 186;
}

const BookmarkIconArtwork: React.FC<BookmarkArtworkProps> = ({
  data,
  appearance,
  useSquircleMask = true,
  fixedSizePx,
  eager = false,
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
    updateOnResize: !fixedSizePx,
    syncKey: fixedSizePx,
  });

  const showFullImage =
    (data.previewType === 'created' || data.previewType === 'uploaded') &&
    Boolean(storedPreview);
  const showLetter =
    !showFullImage && (data.previewType === 'text' || stage === 'letter');

  const fallbackBg = data.iconBg || data.background || '#ffffff';
  const letterBg =
    data.background && !/^#fff(?:fff)?$/i.test(data.background.trim())
      ? data.background
      : '#007aff';
  const isPrimaryFullBleed =
    !showFullImage &&
    !showLetter &&
    stage === 'primary' &&
    isFullBleedSvgIcon(data.icon);

  const resolvedBg = showFullImage
    ? '#1e2025'
    : showLetter
    ? appearance.tileBg ?? letterBg
    : appearance.tileBg ?? (isPrimaryFullBleed ? 'transparent' : fallbackBg);

  const resolvedLetterColor = appearance.tileBg
    ? appearance.letterFill
    : isLightHexColor(letterBg)
    ? '#1c1c1e'
    : '#ffffff';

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
        containerType: 'size',
        ...(showLetter && !appearance.tileBg
          ? {
              backgroundImage:
                'linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.08) 100%)',
            }
          : {}),
        ...(showFullImage ? {} : appearance.tileStyle),
      }}
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
    >
      {showLetter ? (
        <span
          style={{
            fontFamily: MAC_ROUNDED_FONT,
            color: resolvedLetterColor,
            fontSize: '48cqw',
          }}
          className="font-semibold leading-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.14)]"
        >
          {initial}
        </span>
      ) : (
        <img
          src={imgSrc}
          alt={data.title}
          draggable={false}
          loading={eager ? 'eager' : 'lazy'}
          style={mediaStyle}
          className={
            isFullCover
              ? 'h-full w-full object-cover select-none'
              : 'h-[72%] w-[72%] rounded-[14%] object-contain select-none'
          }
          onLoad={(e) => {
            if (showFullImage || stage !== 'favicon') return;
            const img = e.currentTarget;
            if (img.naturalWidth < 48 || img.naturalHeight < 48) {
              setStage('letter');
            }
          }}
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
      {!showFullImage && !showLetter && !isFullCover && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[25.6%] ring-1 ring-inset ring-black/[0.06]"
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
  iconSize?: number;
  pushing?: boolean;
  showLabel?: boolean;
  eager?: boolean;
  useSquircleMask?: boolean;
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
  iconSize,
  pushing = false,
  showLabel = true,
  eager = false,
  useSquircleMask = true,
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
      className={`group/tile relative flex w-full flex-col items-center gap-1.5 focus:outline-none cursor-pointer ${
        pushing ? 'push-animation' : ''
      }`}
    >
      <div
        style={iconSize ? { width: iconSize, height: iconSize } : undefined}
        className={`relative transition-transform duration-150 ease-out group-hover/tile:scale-[1.045] group-active/tile:scale-[0.93] ${
          iconSize ? 'shrink-0' : 'aspect-square w-full'
        }`}
      >
        <BookmarkIconArtwork
          data={entry.data}
          appearance={appearance}
          useSquircleMask={useSquircleMask}
          fixedSizePx={iconSize}
          eager={eager}
        />
      </div>

      {showLabel && (
        <span
          className={`w-full truncate text-center text-[12px] font-medium leading-tight select-none ${
            isDark
              ? 'text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
              : 'text-[#1c1c1e] drop-shadow-[0_1px_1px_rgba(255,255,255,0.55)]'
          }`}
        >
          {entry.data.title}
        </span>
      )}
    </button>
  );
};

export interface AppLibraryCategoryPodProps {
  categoryId: string;
  title: string;
  entries: LibraryDisplayEntry[];
  iconStyle: IconStyle;
  isDark: boolean;
  iconSize?: number;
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
  registerPodTitleEl?: (categoryId: string, el: HTMLElement | null) => void;
}

export interface AppLibraryPodMiniGridProps {
  entries: LibraryDisplayEntry[];
  iconStyle: IconStyle;
  isDark: boolean;
  pushingKey?: string | null;
  interactive?: boolean;
  title?: string;
  onLaunchEntry?: (entry: LibraryDisplayEntry) => void;
  onContextMenuEntry?: (
    entry: LibraryDisplayEntry,
    pos: { x: number; y: number }
  ) => void;
  onExpandMiniCluster?: () => void;
  onContextMenuPod?: (e: React.MouseEvent) => void;
}

export const AppLibraryPodMiniGrid: React.FC<AppLibraryPodMiniGridProps> = ({
  entries,
  iconStyle,
  isDark,
  pushingKey = null,
  interactive = false,
  title = '',
  onLaunchEntry,
  onContextMenuEntry,
  onExpandMiniCluster,
  onContextMenuPod,
}) => {
  const appearance = getIconTileAppearance(iconStyle);
  // 对齐原生 iPadOS：条目数 <= 4 时 4 格全部渲染可直接启动的大图标；> 4 时右下角第 4 格聚合为 2×2 迷你四宫格展开入口
  const hasMiniCluster = entries.length > 4;
  const directEntries = hasMiniCluster ? entries.slice(0, 3) : entries.slice(0, 4);
  const miniEntries = hasMiniCluster ? entries.slice(3, 7) : [];

  return (
    <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[11.5%]">
      {directEntries.map((entry) => (
        <div
          key={entry.entryId}
          className={`min-h-0 min-w-0 ${interactive ? '' : 'pointer-events-none'}`}
        >
          <AppLibrarySiteTile
            entry={entry}
            iconStyle={iconStyle}
            isDark={isDark}
            pushing={interactive && pushingKey === entry.entryId}
            showLabel={false}
            eager={!interactive}
            useSquircleMask
            onLaunch={(it) => onLaunchEntry?.(it)}
            onContextMenuEntry={(it, pos) => onContextMenuEntry?.(it, pos)}
          />
        </div>
      ))}

      {hasMiniCluster &&
        (interactive ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExpandMiniCluster?.();
            }}
            onContextMenu={onContextMenuPod}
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
        ) : (
          <div className="pointer-events-none grid h-full w-full min-h-0 min-w-0 grid-cols-2 grid-rows-2 gap-[13%] p-[3%] rounded-[24%]">
            {miniEntries.map((entry) => (
              <div
                key={`mini-${entry.entryId}`}
                className="pointer-events-none relative min-h-0 min-w-0"
              >
                <BookmarkIconArtwork
                  data={entry.data}
                  appearance={appearance}
                  useSquircleMask={false}
                  eager
                />
              </div>
            ))}
          </div>
        ))}
    </div>
  );
};

export const AppLibraryCategoryPod: React.FC<AppLibraryCategoryPodProps> = ({
  categoryId,
  title,
  entries,
  iconStyle,
  isDark,
  iconSize,
  pushingKey,
  hiddenAsMorphOrigin = false,
  dimmed = false,
  onLaunchEntry,
  onContextMenuEntry,
  onContextMenuPod,
  onExpandCategory,
  registerPodEl,
  registerPodTitleEl,
}) => {
  const podBoxRef = useRef<HTMLDivElement | null>(null);

  const setPodRef = (el: HTMLDivElement | null) => {
    podBoxRef.current = el;
    registerPodEl?.(categoryId, el);
  };

  const setPodTitleRef = (el: HTMLButtonElement | null) => {
    registerPodTitleEl?.(categoryId, el);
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

  const podSize = iconSize ? Math.round(iconSize / (0.4425 * 0.73)) : undefined;

  const podSurfaceStyle: React.CSSProperties = isDark
    ? {
        background:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.08) 100%)',
        boxShadow: '0 14px 32px rgba(0, 0, 0, 0.24)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        ...(podSize ? { maxWidth: podSize } : {}),
      }
    : {
        background:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.50) 100%)',
        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.10)',
        border: '1px solid rgba(255, 255, 255, 0.85)',
        ...(podSize ? { maxWidth: podSize } : {}),
      };

  return (
    <div
      className={`flex w-full flex-col items-center gap-2.5 ${
        hiddenAsMorphOrigin || dimmed ? 'pointer-events-none' : ''
      }`}
    >
      <div
        ref={setPodRef}
        onClick={triggerExpand}
        onContextMenu={handlePodContextMenu}
        style={podSurfaceStyle}
        className={`relative aspect-square w-full rounded-[22.5%] cursor-pointer ${
          hiddenAsMorphOrigin
            ? 'opacity-0 pointer-events-none'
            : 'transition-transform duration-200 ease-out hover:scale-[1.015]'
        }`}
      >
        <div className="h-full w-full p-[13.5%]">
          <AppLibraryPodMiniGrid
            entries={entries}
            iconStyle={iconStyle}
            isDark={isDark}
            pushingKey={pushingKey}
            interactive
            title={title}
            onLaunchEntry={onLaunchEntry}
            onContextMenuEntry={onContextMenuEntry}
            onExpandMiniCluster={triggerExpand}
            onContextMenuPod={handlePodContextMenu}
          />
        </div>
      </div>

      <button
        ref={setPodTitleRef}
        type="button"
        onClick={triggerExpand}
        onContextMenu={handlePodContextMenu}
        className={`max-w-full truncate px-2 text-center text-[13.5px] font-medium tracking-[-0.01em] cursor-pointer focus:outline-none ${
          isDark
            ? 'text-white/92 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)] hover:text-white'
            : 'text-[#1c1c1e] drop-shadow-[0_1px_2px_rgba(255,255,255,0.65)] hover:text-black'
        }`}
      >
        {title}
      </button>
    </div>
  );
};
