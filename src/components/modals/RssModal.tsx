import React, { useState } from 'react';
import { RefreshCw, Rss } from 'lucide-react';
import type { RssWidgetData, WidgetAppearance } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { Modal } from '../ui/Modal';
import { MAC_BLUE, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { fetchRssFeed, PRESET_RSS_FEEDS } from '../../platform/rss';

interface RssModalProps {
  open: boolean;
  data: RssWidgetData | null;
  onUpdate: (patch: Partial<RssWidgetData>) => void;
  onClose: () => void;
}

export const RssModal: React.FC<RssModalProps> = ({ open, data, onUpdate, onClose }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const [customUrl, setCustomUrl] = useState(data?.feedUrl || '');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  if (!open || !data) return null;

  const currentUrl = data.feedUrl || PRESET_RSS_FEEDS[0].url;

  const applyAndFetch = async (url: string, title?: string) => {
    setCustomUrl(url);
    setLoading(true);
    setStatusMsg('');
    onUpdate({ feedUrl: url, ...(title ? { title } : {}) });
    const res = await fetchRssFeed(url, { requestPermissionIfNeeded: true });
    setLoading(false);
    if (res.items.length > 0) {
      onUpdate({ feedUrl: url, ...(title ? { title } : {}), cachedItems: res.items, updatedAt: Date.now() });
    } else if (res.error) {
      setStatusMsg(t.rssFetchFailedTip);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-[500px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f]">
          <Rss className="h-3.5 w-3.5 text-[#ff9500]" />
          <span>{t.rssTitle}</span>
        </div>
      }
    >
      <div
        className="space-y-4 bg-[#f5f5f7] p-5 text-[#1d1d1f]"
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#6e6e73]">{t.title}</label>
          <input
            type="text"
            value={data.title ?? ''}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder={t.rssWidget}
            className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-sm outline-none focus:border-[#007aff]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#6e6e73]">
            {t.rssPresetFeeds}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {PRESET_RSS_FEEDS.map((preset) => {
              const title = lang === 'zh-CN' ? preset.titleZh : preset.titleEn;
              const active = currentUrl === preset.url;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void applyAndFetch(preset.url, title)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'border-[#007aff] bg-[#007aff]/8 text-[#007aff]'
                      : 'border-black/8 bg-white text-[#1d1d1f] hover:bg-slate-50'
                  }`}
                >
                  {title}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#6e6e73]">
            {t.rssCustomUrl}
          </label>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (customUrl.trim()) void applyAndFetch(customUrl.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://example.com/feed.xml"
              className="flex-1 rounded-xl border border-black/10 bg-white px-3.5 py-2 text-xs outline-none focus:border-[#007aff]"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#007aff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0066d6] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t.rssGrantAndFetch}</span>
            </button>
          </form>
          {statusMsg && <p className="mt-1.5 text-xs text-[#ff3b30]">{statusMsg}</p>}
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-black/8 bg-white p-1">
          {(
            [
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
            ] as Array<{ id: WidgetAppearance; label: string }>
          ).map((opt) => {
            const active = (data.appearance ?? 'auto') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ appearance: opt.id })}
                className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                  active ? 'text-white shadow-xs' : 'text-[#555b70] hover:bg-slate-50'
                }`}
                style={active ? { backgroundColor: MAC_BLUE } : undefined}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};
