import React from 'react';
import type { PresetSite } from '../../../data/presets';
import { getFaviconUrl, isFullBleedSvgIcon, openLink } from '../../../platform/browser';
import { useT } from '../../../i18n';
import type { BookmarkPreviewType } from '../../../types';
import { BookmarkPreviewSelect } from '../BookmarkPreviewSelect';

interface ManualBookmarkPaneProps {
  lang: 'zh-CN' | 'en';
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  bmTitle: string;
  bmUrl: string;
  bmBg: string;
  bmPreviewType: BookmarkPreviewType;
  bmPreviewImageId?: string;
  bmUrlError: string;
  onChangeTitle: (val: string) => void;
  onChangeUrl: (val: string) => void;
  onChangePreview: (patch: { previewType: BookmarkPreviewType; previewImageId?: string }) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export const ManualBookmarkPane: React.FC<ManualBookmarkPaneProps> = ({
  lang,
  nameInputRef,
  bmTitle,
  bmUrl,
  bmBg,
  bmPreviewType,
  bmPreviewImageId,
  bmUrlError,
  onChangeTitle,
  onChangeUrl,
  onChangePreview,
  onSubmit,
  onCancel,
}) => {
  const t = useT();
  return (
    <div className="flex-1 overflow-y-auto px-10 py-4 flex items-center justify-center">
      <form onSubmit={onSubmit} className="w-full max-w-[440px] space-y-4">
        <input
          ref={nameInputRef}
          type="text"
          value={bmTitle}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder={t.title}
          className="h-[6vmin] min-h-[42px] w-full rounded-[1.2vmin] border border-[#e3e7f3] bg-white px-4 text-sm text-[#363636] outline-none focus:border-[#007aff]"
        />

        <div>
          <input
            type="text"
            value={bmUrl}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="https://example.com"
            className={`h-[6vmin] min-h-[42px] w-full rounded-[1.2vmin] border bg-white px-4 text-sm text-[#363636] outline-none focus:border-[#007aff] ${
              bmUrlError ? 'border-rose-500' : 'border-[#e3e7f3]'
            }`}
          />
          {bmUrlError && <p className="mt-1 text-xs text-rose-500">{bmUrlError}</p>}
        </div>

        <BookmarkPreviewSelect
          title={bmTitle}
          url={bmUrl}
          background={bmBg}
          previewType={bmPreviewType}
          previewImageId={bmPreviewImageId}
          onChange={onChangePreview}
          lang={lang}
        />

        <div className="flex items-center justify-center gap-4 pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="flex items-center gap-2 rounded-[1.2vmin] bg-[#e9ecf7] hover:bg-[#dce1f2] px-6 py-2.5 text-sm font-medium text-[#555b70] transition cursor-pointer"
          >
            <img src="./static/svg/cancel-icon.svg" alt="" className="h-4 w-4" />
            {t.cancel}
          </button>
          <button
            type="submit"
            className="flex items-center gap-2 rounded-[1.2vmin] bg-[#007aff] hover:bg-[#0066d6] px-7 py-2.5 text-sm font-medium text-white transition cursor-pointer"
          >
            <img
              src="./static/svg/save-icon.svg"
              alt=""
              className="h-4 w-4 brightness-0 invert"
            />
            {t.save}
          </button>
        </div>
      </form>
    </div>
  );
};

interface PresetSitesPaneProps {
  lang: 'zh-CN' | 'en';
  sites: PresetSite[];
  pushingKey: string | null;
  onAddSite: (site: PresetSite) => void;
}

export const PresetSitesPane: React.FC<PresetSitesPaneProps> = ({
  lang,
  sites,
  pushingKey,
  onAddSite,
}) => (
  <div className="flex-1 overflow-y-auto px-8 py-4">
    {sites.length === 0 ? (
      <div className="flex h-full items-center justify-center text-sm text-slate-400">
        {lang === 'zh-CN' ? '未找到相关书签' : 'Bookmarks not found'}
      </div>
    ) : (
      <div className="grid grid-cols-5 gap-y-6 gap-x-4">
        {sites.map((site) => {
          const key = `site-${site.url}`;
          const iconSrc = site.icon || getFaviconUrl(site.url);
          const fallbackBg = site.iconBg || site.background || '#ffffff';
          return (
            <a
              key={`${site.category}-${site.url}`}
              href={site.url}
              onClick={(e) => {
                e.preventDefault();
                onAddSite(site);
              }}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  openLink(site.url, 'newTab');
                }
              }}
              className={`flex flex-col items-center gap-2 cursor-pointer focus:outline-none ${
                pushingKey === key ? 'push-animation' : ''
              }`}
            >
              <div
                className="flex h-[7.5vmin] w-[7.5vmin] min-h-[54px] min-w-[54px] items-center justify-center rounded-[25.6%] overflow-hidden shadow-sm"
                style={{
                  backgroundColor: isFullBleedSvgIcon(site.icon) ? 'transparent' : fallbackBg,
                }}
              >
                <img
                  src={iconSrc}
                  alt={site.title}
                  className={
                    site.icon ? 'h-full w-full object-cover' : 'h-[60%] w-[60%] object-contain'
                  }
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (site.icon && img.src !== getFaviconUrl(site.url)) {
                      img.src = getFaviconUrl(site.url);
                      img.className = 'h-[60%] w-[60%] object-contain';
                      if (img.parentElement) {
                        img.parentElement.style.backgroundColor = fallbackBg;
                      }
                    }
                  }}
                />
              </div>
              <span className="max-w-[84px] truncate text-center text-xs text-[#363636]">
                {site.title}
              </span>
            </a>
          );
        })}
      </div>
    )}
  </div>
);
