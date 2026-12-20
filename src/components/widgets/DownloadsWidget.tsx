import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, FolderOpen } from 'lucide-react';
import type { DownloadsWidgetData } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  hasOptionalPermissions,
  isExtensionEnv,
  openDownloadedItem,
  queryBrowserDownloads,
  requestOptionalPermissions,
  type BrowserDownloadEntry,
} from '../../platform/browser';
import { ExtensionPermissionCard } from './BrowserWidgetShared';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface DownloadsWidgetProps {
  data: DownloadsWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
}

const PREVIEW_DOWNLOADS: BrowserDownloadEntry[] = [
  {
    id: 1,
    filename: 'TabOS-v1.2-Release.zip',
    url: 'https://github.com',
    state: 'complete',
    bytesReceived: 4_820_000,
    totalBytes: 4_820_000,
    startTime: new Date().toISOString(),
  },
  {
    id: 2,
    filename: 'Design-Guidelines.pdf',
    url: 'https://apple.com',
    state: 'in_progress',
    bytesReceived: 1_240_000,
    totalBytes: 2_000_000,
    startTime: new Date().toISOString(),
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** idx;
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export const DownloadsWidget: React.FC<DownloadsWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [hasPerm, setHasPerm] = useState<boolean | null>(preview ? true : null);
  const [items, setItems] = useState<BrowserDownloadEntry[]>(preview ? PREVIEW_DOWNLOADS : []);

  const isExt = isExtensionEnv();
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const loadDownloads = useCallback(async () => {
    if (preview || !isExt) return;
    const granted = await hasOptionalPermissions(['downloads']);
    setHasPerm(granted);
    if (!granted) return;
    const rows = await queryBrowserDownloads(10);
    setItems(rows);
  }, [isExt, preview]);

  useEffect(() => {
    if (preview || !isExt) return;
    void loadDownloads();
    const id = window.setInterval(() => void loadDownloads(), 4000);
    return () => window.clearInterval(id);
  }, [isExt, loadDownloads, preview]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['downloads']);
    await loadDownloads();
  };

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  return (
    <div
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.7vmin] select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-[0.6vmin]">
        <div className="flex min-w-0 items-center gap-[0.65vmin]">
          <span className="flex h-[2.4vmin] w-[2.4vmin] shrink-0 items-center justify-center rounded-lg bg-[#0a84ff] text-white">
            <Download className="h-[1.35vmin] w-[1.35vmin]" />
          </span>
          <span className="truncate text-[1.4vmin] font-semibold">{t.downloadsWidget}</span>
        </div>
      </div>

      {!preview && !isExt ? (
        <ExtensionPermissionCard
          title={t.extensionRequiredTitle}
          desc={t.downloadsWebTip}
          isDark={isDark}
        />
      ) : hasPerm === false ? (
        <ExtensionPermissionCard
          title={t.downloadsAuthTitle}
          desc={t.downloadsAuthDesc}
          actionLabel={t.grantDownloadsPermission}
          isDark={isDark}
          onAction={() => void handleGrant()}
        />
      ) : items.length === 0 ? (
        <div className={`flex flex-1 items-center justify-center text-[1.2vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
          {t.downloadsEmptyTip}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-start gap-[0.55vmin] overflow-hidden">
          {items.slice(0, is2x2 ? 4 : 2).map((dl) => {
            const pct =
              dl.state === 'in_progress' && dl.totalBytes > 0
                ? Math.min(100, Math.round((dl.bytesReceived / dl.totalBytes) * 100))
                : 100;
            return (
              <div
                key={dl.id}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!preview && dl.state === 'complete') {
                    void openDownloadedItem(dl.id, 'open');
                  }
                }}
                className={`group flex items-center gap-[0.7vmin] rounded-xl px-[0.8vmin] py-[0.5vmin] cursor-pointer transition ${
                  isDark ? 'bg-white/7 hover:bg-white/12' : 'bg-black/4 hover:bg-black/8'
                }`}
              >
                <FileText className="h-[1.8vmin] w-[1.8vmin] shrink-0 text-[#0a84ff]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[1.2vmin] font-medium">{dl.filename}</div>
                  <div className={`flex items-center gap-1.5 text-[1vmin] ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`}>
                    <span>
                      {dl.state === 'in_progress'
                        ? `${t.downloadsInProgress} ${pct}%`
                        : dl.state === 'interrupted'
                        ? t.downloadsInterrupted
                        : formatBytes(dl.totalBytes || dl.bytesReceived)}
                    </span>
                  </div>
                </div>
                {!preview && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void openDownloadedItem(dl.id, 'show');
                    }}
                    aria-label={t.downloadsShowFolder}
                    className={`flex h-[2.5vmin] w-[2.5vmin] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark ? 'hover:bg-white/15 text-white/70' : 'hover:bg-black/10 text-[#6e6e73]'
                    }`}
                  >
                    <FolderOpen className="h-[1.3vmin] w-[1.3vmin]" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
