import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText } from 'lucide-react';
import { JellyDownload, type JellyHandle } from 'madeofjelly';
import { useAppStore } from '../../store/useAppStore';
import { useUpdateStore } from '../../store/useUpdateStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import { prefersReducedMotion } from '../../utils/spring';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

interface UpdateNoticeModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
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

export const UpdateNoticeModal: React.FC<UpdateNoticeModalProps> = ({
  open,
  onClose,
  onOpenSettings,
}) => {
  const isDark = useSystemDark();
  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const latestRelease = useUpdateStore((s) => s.latestRelease);
  const isMandatory = useUpdateStore((s) => s.isMandatory);
  const dismissCurrentUpdate = useUpdateStore((s) => s.dismissCurrentUpdate);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const badgeRef = useRef<HTMLDivElement | null>(null);
  const notesRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const jellyRef = useRef<JellyHandle | null>(null);

  useSquircle(surfaceRef, { radius: 26, enabled: open });
  useSquircle(badgeRef, { radius: 18, enabled: open });
  useSquircle(notesRef, { radius: 16, enabled: open });

  useEffect(() => {
    if (!open) return;
    registerModal();
    const timer = window.setTimeout(() => {
      if (!prefersReducedMotion()) {
        jellyRef.current?.play();
      }
    }, 120);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, onClose, registerModal, unregisterModal]);

  if (!open || !latestRelease) return null;

  const releaseDate = formatReleaseDate(latestRelease.published_at);
  const notesText = latestRelease.release_notes?.trim() || '包含性能改进与稳定性优化。';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tabos-update-notice-title"
      className="fixed inset-0 z-[11000] flex items-center justify-center bg-[#000000]/30 p-5 backdrop-blur-[10px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[480px] rounded-[26px]"
        style={{
          boxShadow: isDark
            ? '0 28px 64px rgba(0, 0, 0, 0.56)'
            : '0 28px 64px rgba(15, 23, 42, 0.22), 0 6px 20px rgba(15, 23, 42, 0.08)',
        }}
      >
        <div
          ref={surfaceRef}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`rounded-[26px] p-7 ${
            isDark
              ? 'bg-[#1c1c1e] text-white/92 ring-1 ring-inset ring-white/[0.12]'
              : 'bg-[#ffffff] text-[#1c1c1e] ring-1 ring-inset ring-black/[0.06]'
          }`}
        >
          <div className="flex flex-col items-center text-center">
            <div
              className="rounded-[18px]"
              style={{
                boxShadow: isMandatory
                  ? '0 10px 26px rgba(255, 59, 48, 0.30)'
                  : '0 10px 26px rgba(0, 122, 255, 0.28)',
              }}
              onMouseEnter={() => {
                if (!prefersReducedMotion()) {
                  jellyRef.current?.play();
                }
              }}
            >
              <div
                ref={badgeRef}
                style={{
                  background: isMandatory
                    ? 'linear-gradient(180deg, #ff6961 0%, #ff3b30 100%)'
                    : 'linear-gradient(180deg, #409cff 0%, #007aff 100%)',
                }}
                className="flex h-16 w-16 items-center justify-center rounded-[18px] text-white"
              >
                <JellyDownload ref={jellyRef} size={34} color="#ffffff" />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <h3
                id="tabos-update-notice-title"
                className={`text-[20px] font-semibold tracking-[-0.02em] ${
                  isDark ? 'text-white/96' : 'text-[#1c1c1e]'
                }`}
              >
                {latestRelease.title || `发现新版本 v${latestRelease.version}`}
              </h3>
              {isMandatory && (
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isDark
                      ? 'bg-[#ff453a]/22 text-[#ff6961]'
                      : 'bg-[#ff3b30]/12 text-[#d70015]'
                  }`}
                >
                  重要更新
                </span>
              )}
            </div>

            <p
              className={`mt-1.5 text-[13px] ${
                isDark ? 'text-white/58' : 'text-[#6c6c70]'
              }`}
            >
              v{currentVersion} → v{latestRelease.version}
              {releaseDate ? ` · 发布于 ${releaseDate}` : ''}
            </p>
          </div>

          <div className="mt-5">
            <div
              className={`mb-2 flex items-center gap-1.5 px-1 text-[12px] font-semibold tracking-[-0.005em] ${
                isDark ? 'text-white/70' : 'text-[#48484a]'
              }`}
            >
              <FileText className="h-3.5 w-3.5 opacity-80" />
              <span>更新日志</span>
            </div>
            <div
              ref={notesRef}
              className={`max-h-[220px] min-h-[96px] overflow-y-auto rounded-[16px] px-4 py-3.5 text-left text-[13px] leading-[1.7] whitespace-pre-wrap break-words [scrollbar-width:thin] ${
                isDark
                  ? 'bg-white/[0.06] text-white/82 ring-1 ring-inset ring-white/[0.09]'
                  : 'bg-black/[0.035] text-[#2c2c2e] ring-1 ring-inset ring-black/[0.055]'
              }`}
            >
              {notesText}
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className={`flex h-[40px] flex-1 items-center justify-center rounded-full text-[13.5px] font-medium transition active:scale-[0.98] cursor-pointer ${
                isDark
                  ? 'bg-white/[0.1] text-white/88 hover:bg-white/[0.16] ring-1 ring-inset ring-white/[0.1]'
                  : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09] ring-1 ring-inset ring-black/[0.05]'
              }`}
            >
              稍后提醒
            </button>
            <button
              type="button"
              onClick={() => {
                if (latestRelease.download_url) {
                  window.open(latestRelease.download_url, '_blank', 'noopener,noreferrer');
                }
                onClose();
              }}
              className={`flex h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-semibold text-white transition active:scale-[0.98] cursor-pointer ${
                isDark
                  ? 'bg-[#0a84ff] hover:bg-[#409cff] shadow-[0_3px_10px_rgba(10,132,255,0.36)]'
                  : 'bg-[#007aff] hover:bg-[#0a84ff] shadow-[0_3px_10px_rgba(0,122,255,0.28)]'
              }`}
            >
              <Download className="h-4 w-4" />
              <span>立即下载</span>
            </button>
          </div>

          <div className="mt-3.5 flex items-center justify-center gap-5 text-[12.5px]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className={`transition-colors cursor-pointer ${
                isDark
                  ? 'text-white/54 hover:text-white/84'
                  : 'text-[#6c6c70] hover:text-[#1c1c1e]'
              }`}
            >
              查看详情
            </button>
            {!isMandatory && (
              <button
                type="button"
                onClick={() => {
                  void dismissCurrentUpdate();
                  onClose();
                }}
                className={`transition-colors cursor-pointer ${
                  isDark
                    ? 'text-white/44 hover:text-white/76'
                    : 'text-[#8e8e93] hover:text-[#3a3a3c]'
                }`}
              >
                忽略此版本
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
