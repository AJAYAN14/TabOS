import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useUpdateStore } from '../../../store/useUpdateStore';
import { useSquircle } from '../../../hooks/useSquircle';
import { LiquidSwitch } from '../../ui/LiquidControls';
import {
  SettingsGroup,
  SettingsRow,
  getSettingsButtonClasses,
  type SettingsStatusMsg,
} from './settingsPrimitives';

interface UpdateSectionProps {
  isDark: boolean;
  onStatusMsg: (msg: SettingsStatusMsg | null) => void;
}

function formatCheckTime(ts: number | null): string {
  if (!ts) return '尚未检查';
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '刚刚';
  }
}

function formatReleaseDate(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return '';
  }
}

export const UpdateSection: React.FC<UpdateSectionProps> = ({ isDark, onStatusMsg }) => {
  const status = useUpdateStore((s) => s.status);
  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const latestRelease = useUpdateStore((s) => s.latestRelease);
  const isMandatory = useUpdateStore((s) => s.isMandatory);
  const lastCheckedAt = useUpdateStore((s) => s.lastCheckedAt);
  const dismissedVersion = useUpdateStore((s) => s.dismissedVersion);
  const autoCheckEnabled = useUpdateStore((s) => s.autoCheckEnabled);
  const errorMessage = useUpdateStore((s) => s.errorMessage);
  const hydrate = useUpdateStore((s) => s.hydrate);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const setAutoCheckEnabled = useUpdateStore((s) => s.setAutoCheckEnabled);
  const dismissCurrentUpdate = useUpdateStore((s) => s.dismissCurrentUpdate);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const hasUpdate = status === 'update_available' && Boolean(latestRelease);
  const isDismissed = Boolean(
    hasUpdate && !isMandatory && latestRelease && dismissedVersion === latestRelease.version
  );

  useSquircle(cardRef, { radius: 14, enabled: hasUpdate });

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);

  const handleManualCheck = async () => {
    await checkForUpdates(true);
    const next = useUpdateStore.getState();
    if (next.status === 'update_available' && next.latestRelease) {
      next.openNoticeModal();
    } else if (next.status === 'up_to_date') {
      onStatusMsg({ type: 'ok', text: `当前已是最新版本 v${next.currentVersion}` });
    } else if (next.status === 'unconfigured') {
      onStatusMsg({ type: 'err', text: '尚未配置 Supabase 云服务，无法检查更新' });
    } else if (next.status === 'error') {
      onStatusMsg({ type: 'err', text: next.errorMessage || '检查更新失败，请稍后重试' });
    }
  };

  const handleOpenExternal = (url: string) => {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const renderStatusPill = () => {
    if (status === 'checking') {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isDark ? 'bg-white/[0.08] text-white/70' : 'bg-black/[0.05] text-[#6c6c70]'
          }`}
        >
          <Loader2 className="h-3 w-3 animate-spin" />
          检查中…
        </span>
      );
    }

    if (hasUpdate && latestRelease) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isMandatory
              ? isDark
                ? 'bg-[#ff453a]/18 text-[#ff6961]'
                : 'bg-[#ff3b30]/10 text-[#d70015]'
              : isDark
              ? 'bg-[#0a84ff]/20 text-[#64d2ff]'
              : 'bg-[#007aff]/10 text-[#007aff]'
          }`}
        >
          <ArrowUpCircle className="h-3 w-3" />
          发现 v{latestRelease.version}
        </span>
      );
    }

    if (status === 'up_to_date') {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isDark ? 'bg-[#30d158]/16 text-[#63e686]' : 'bg-[#34c759]/12 text-[#248a3d]'
          }`}
        >
          <CheckCircle2 className="h-3 w-3" />
          已是最新
        </span>
      );
    }

    if (status === 'error') {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isDark ? 'bg-[#ff9f0a]/16 text-[#ffd60a]' : 'bg-[#ff9500]/10 text-[#b25000]'
          }`}
        >
          <AlertCircle className="h-3 w-3" />
          检查失败
        </span>
      );
    }

    if (status === 'unconfigured') {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            isDark ? 'bg-white/[0.08] text-white/55' : 'bg-black/[0.05] text-[#6c6c70]'
          }`}
        >
          离线模式
        </span>
      );
    }

    return null;
  };

  const descriptionParts = [`上次检查：${formatCheckTime(lastCheckedAt)}`];
  if (status === 'error' && errorMessage) {
    descriptionParts.push(errorMessage);
  } else if (status === 'unconfigured') {
    descriptionParts.push('未配置 Supabase 环境变量');
  }

  return (
    <SettingsGroup title="关于与更新" dark={isDark}>
      <SettingsRow
        label={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>当前版本 v{currentVersion}</span>
            {renderStatusPill()}
          </span>
        }
        description={descriptionParts.join(' · ')}
        dark={isDark}
      >
        <button
          type="button"
          disabled={status === 'checking'}
          onClick={() => void handleManualCheck()}
          className={secondaryBtnClass}
        >
          {status === 'checking' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>检查更新</span>
        </button>
      </SettingsRow>

      <SettingsRow
        label="自动检查更新"
        description="启动时及每 6 小时静默检查新版本，发现更新时轻提示"
        dark={isDark}
        divided
      >
        <LiquidSwitch
          checked={autoCheckEnabled}
          onChange={(checked) => void setAutoCheckEnabled(checked)}
          dark={isDark}
          ariaLabel="自动检查更新"
        />
      </SettingsRow>

      {hasUpdate && latestRelease && (
        <div
          className={`border-t px-4 py-3 ${
            isDark ? 'border-white/[0.08]' : 'border-black/[0.055]'
          }`}
        >
          <div
            ref={cardRef}
            className={`rounded-[14px] p-3.5 ${
              isMandatory
                ? isDark
                  ? 'bg-[#ff453a]/12 ring-1 ring-inset ring-[#ff453a]/28'
                  : 'bg-[#ff3b30]/[0.06] ring-1 ring-inset ring-[#ff3b30]/20'
                : isDark
                ? 'bg-[#0a84ff]/12 ring-1 ring-inset ring-[#0a84ff]/26'
                : 'bg-[#007aff]/[0.06] ring-1 ring-inset ring-[#007aff]/18'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className={`text-[13px] font-semibold ${
                    isDark ? 'text-white/95' : 'text-[#1c1c1e]'
                  }`}
                >
                  {latestRelease.title || `TabOS v${latestRelease.version}`}
                  {isMandatory && (
                    <span
                      className={`ml-2 inline-flex rounded-full px-1.5 py-[1px] text-[10px] font-semibold ${
                        isDark
                          ? 'bg-[#ff453a]/25 text-[#ff6961]'
                          : 'bg-[#ff3b30]/14 text-[#d70015]'
                      }`}
                    >
                      建议尽快更新
                    </span>
                  )}
                </div>
                <div
                  className={`mt-0.5 text-[11.5px] ${
                    isDark ? 'text-white/56' : 'text-[#6c6c70]'
                  }`}
                >
                  v{currentVersion} → v{latestRelease.version}
                  {latestRelease.published_at
                    ? ` · 发布于 ${formatReleaseDate(latestRelease.published_at)}`
                    : ''}
                  {isDismissed ? ' · 已忽略角标提醒' : ''}
                </div>
              </div>
            </div>

            {latestRelease.release_notes && (
              <p
                className={`mt-2.5 whitespace-pre-wrap break-words text-[12px] leading-relaxed ${
                  isDark ? 'text-white/78' : 'text-[#3a3a3c]'
                }`}
              >
                {latestRelease.release_notes}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenExternal(latestRelease.download_url)}
                className={primaryBtnClass}
              >
                <Download className="h-3.5 w-3.5" />
                <span>下载更新包</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenExternal(latestRelease.release_page_url)}
                className={secondaryBtnClass}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>查看详情</span>
              </button>
              {!isMandatory && !isDismissed && (
                <button
                  type="button"
                  onClick={() => void dismissCurrentUpdate()}
                  className={`ml-auto text-[12px] transition-colors cursor-pointer ${
                    isDark
                      ? 'text-white/50 hover:text-white/80'
                      : 'text-[#8e8e93] hover:text-[#3a3a3c]'
                  }`}
                >
                  忽略此版本
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </SettingsGroup>
  );
};
