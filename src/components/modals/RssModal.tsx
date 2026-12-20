import React, { useEffect, useState } from 'react';
import { RefreshCw, Rss } from 'lucide-react';
import type { RssWidgetData, WidgetAppearance } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { MacSegmentedControl, Modal, macFieldClass } from '../ui/Modal';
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
  const systemDark = useSystemDark();
  const [customUrl, setCustomUrl] = useState(data?.feedUrl || '');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (open && data) {
      setCustomUrl(data.feedUrl || '');
      setStatusMsg('');
    }
  }, [open, data?.feedUrl]);

  if (!open || !data) return null;

  const currentUrl = data.feedUrl || PRESET_RSS_FEEDS[0].url;
  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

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
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[480px]"
      bodyClassName="p-5"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <Rss className="h-3.5 w-3.5 text-[#ff9500]" />
          <span>{t.rssTitle}</span>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.title}
          </label>
          <input
            type="text"
            value={data.title ?? ''}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder={t.rssWidget}
            className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
          />
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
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
                  className={`rounded-[10px] border px-3 py-2 text-left text-[12.5px] font-medium transition active:scale-[0.98] cursor-pointer ${
                    active
                      ? systemDark
                        ? 'border-[#0a84ff] bg-[#0a84ff]/16 text-[#64b5ff]'
                        : 'border-[#007aff] bg-[#007aff]/10 text-[#007aff]'
                      : systemDark
                      ? 'border-white/[0.08] bg-white/[0.06] text-white/85 hover:bg-white/[0.11]'
                      : 'border-black/[0.07] bg-white text-[#1d1d1f] hover:bg-black/[0.03]'
                  }`}
                >
                  {title}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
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
              className={`flex-1 px-3 py-2 text-[12.5px] ${macFieldClass(systemDark)}`}
            />
            <button
              type="submit"
              disabled={loading}
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[12px] font-medium text-white transition active:scale-[0.97] cursor-pointer disabled:opacity-55 ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t.rssGrantAndFetch}</span>
            </button>
          </form>
          {statusMsg && (
            <p className={`mt-1.5 text-[12px] ${systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'}`}>
              {statusMsg}
            </p>
          )}
        </div>

        <div>
          <label className={`mb-1.5 block text-[11.5px] font-medium ${labelClass}`}>
            {t.calendarAppearance}
          </label>
          <MacSegmentedControl<WidgetAppearance>
            dark={systemDark}
            value={data.appearance ?? 'auto'}
            onChange={(appearance) => onUpdate({ appearance })}
            options={[
              { id: 'auto', label: t.widgetAppearanceAuto },
              { id: 'light', label: t.todoAppearanceLight },
              { id: 'dark', label: t.todoAppearanceDark },
              { id: 'glass', label: t.todoAppearanceGlass },
            ]}
          />
        </div>
      </div>
    </Modal>
  );
};
