import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, FolderOpen } from 'lucide-react';
import type { DownloadsWidgetData } from '../../types';
import { useT } from '../../i18n';
import {
  hasOptionalPermissions,
  isExtensionEnv,
  openDownloadedItem,
  queryBrowserDownloads,
  requestOptionalPermissions,
  type BrowserDownloadEntry,
} from '../../platform/browser';
import { readWidgetSnapshot, writeWidgetSnapshot } from '../../platform/storage';
import { ExtensionPermissionCard } from './BrowserWidgetShared';
import {
  getWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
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

interface DownloadsSnapshot {
  hasPerm: boolean;
  items: BrowserDownloadEntry[];
}

const DOWNLOADS_SNAPSHOT_KEY = 'downloads';

function isDownloadsSnapshot(value: unknown): value is DownloadsSnapshot {
  if (!value || typeof value !== 'object') return false;
  const parsed = value as Partial<DownloadsSnapshot>;
  return typeof parsed.hasPerm === 'boolean' && Array.isArray(parsed.items);
}

export const DownloadsWidget: React.FC<DownloadsWidgetProps> = ({
  preview = false,
}) => {
  const t = useT();
  const surface = useWidgetSurface();
  const isExt = isExtensionEnv();
  const initialSnap = useMemo(
    () =>
      preview || !isExt
        ? null
        : readWidgetSnapshot<DownloadsSnapshot>(DOWNLOADS_SNAPSHOT_KEY, isDownloadsSnapshot),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [hasPerm, setHasPerm] = useState<boolean | null>(
    preview ? true : (initialSnap?.hasPerm ?? null)
  );
  const [loaded, setLoaded] = useState<boolean>(preview || initialSnap !== null);
  const [items, setItems] = useState<BrowserDownloadEntry[]>(
    preview ? PREVIEW_DOWNLOADS : (initialSnap?.items.filter((item) => item.exists !== false) ?? [])
  );

  const isDark = surface.isDark;

  const loadDownloads = useCallback(async () => {
    if (preview || !isExt) return;
    const granted = await hasOptionalPermissions(['downloads']);
    if (!granted) {
      setHasPerm(false);
      setItems([]);
      setLoaded(true);
      writeWidgetSnapshot<DownloadsSnapshot>(DOWNLOADS_SNAPSHOT_KEY, {
        hasPerm: false,
        items: [],
      });
      return;
    }
    const rows = await queryBrowserDownloads(16);
    setHasPerm(true);
    setItems(rows);
    setLoaded(true);
    writeWidgetSnapshot<DownloadsSnapshot>(DOWNLOADS_SNAPSHOT_KEY, {
      hasPerm: true,
      items: rows,
    });
  }, [isExt, preview]);

  useEffect(() => {
    if (preview || !isExt) return;
    void loadDownloads();
    const id = window.setInterval(() => void loadDownloads(), 4000);
    return () => window.clearInterval(id);
  }, [isExt, loadDownloads, preview]);

  const handleGrant = async () => {
    await requestOptionalPermissions(['downloads', 'downloads.open']);
    await loadDownloads();
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  return (
    <div
      style={surfaceStyle}
      className={`h-full w-full select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1c1c1e]'
      }`}
    >
      <div className="flex h-full w-full flex-col justify-between p-[clamp(10px,7cqmin,18px)]">
      <div className="flex shrink-0 items-center justify-between gap-2 pb-[clamp(4px,2.8cqmin,8px)]">
        <div className="flex min-w-0 items-center gap-[clamp(4px,3cqmin,8px)]">
          <span className="flex h-[clamp(18px,11cqmin,26px)] w-[clamp(18px,11cqmin,26px)] shrink-0 items-center justify-center rounded-lg bg-[#0a84ff] text-white">
            <Download className="h-[clamp(10px,6cqmin,14px)] w-[clamp(10px,6cqmin,14px)]" />
          </span>
          <span className="truncate text-[clamp(11px,6.5cqmin,14px)] font-semibold">{t.downloadsWidget}</span>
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
      ) : !loaded ? (
        <div className="flex-1" />
      ) : items.length === 0 ? (
        <div className={`flex flex-1 items-center justify-center text-[clamp(10px,5.5cqmin,12.5px)] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
          {t.downloadsEmptyTip}
        </div>
      ) : (
        <div
          onWheel={(e) => {
            if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
              e.stopPropagation();
            }
          }}
          className="flex min-h-0 flex-1 flex-col justify-start gap-[clamp(4px,2.5cqmin,8px)] overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((dl) => {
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
                className={`group flex items-center gap-[clamp(5px,3cqmin,8px)] rounded-xl px-[clamp(6px,3.6cqmin,10px)] py-[clamp(4px,2.4cqmin,7px)] cursor-pointer transition ${
                  isDark ? 'bg-white/7 hover:bg-white/12' : 'bg-black/4 hover:bg-black/8'
                }`}
              >
                <FileText className="h-[clamp(14px,8cqmin,18px)] w-[clamp(14px,8cqmin,18px)] shrink-0 text-[#0a84ff]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[clamp(10.5px,5.5cqmin,12.5px)] font-medium">{dl.filename}</div>
                  <div className={`flex items-center gap-1.5 text-[clamp(9px,4.5cqmin,11px)] ${isDark ? 'text-white/50' : 'text-[#8e8e93]'}`}>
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
                    className={`flex h-[clamp(20px,11cqmin,26px)] w-[clamp(20px,11cqmin,26px)] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark ? 'hover:bg-white/15 text-white/70' : 'hover:bg-black/10 text-[#6c6c70]'
                    }`}
                  >
                    <FolderOpen className="h-[clamp(11px,5.8cqmin,14px)] w-[clamp(11px,5.8cqmin,14px)]" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
};
