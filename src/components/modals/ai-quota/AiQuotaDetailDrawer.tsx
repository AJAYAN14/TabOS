import React from 'react';
import {
  AlertTriangle,
  Edit3,
  ExternalLink,
  Pin,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiQuotaAccountConfig,
  AiQuotaPercentageDisplay,
  AiQuotaSnapshot,
} from '../../../types';
import {
  formatQuotaUpdatedAgo,
  formatResetCountdown,
  getAiQuotaProviderMeta,
  getDisplayPercent,
  maskSecret,
} from '../../../engine/aiQuota';
import { GlassSurface } from '../../ui/GlassSurface';
import {
  getQuotaStatusMeta,
  hexToRgba,
  ProviderBrandBadge,
  QuotaProgressBar,
  QuotaRingGauge,
  resolveQuotaAccentColor,
} from '../../widgets/aiQuotaVisuals';

interface AiQuotaDetailDrawerProps {
  account: AiQuotaAccountConfig;
  snapshot?: AiQuotaSnapshot;
  displayMode: AiQuotaPercentageDisplay;
  isDark: boolean;
  hasPermission: boolean;
  isExtension: boolean;
  isRefreshing: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onTogglePin: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export const AiQuotaDetailDrawer: React.FC<AiQuotaDetailDrawerProps> = ({
  account,
  snapshot,
  displayMode,
  isDark,
  hasPermission,
  isExtension,
  isRefreshing,
  onClose,
  onRefresh,
  onTogglePin,
  onEdit,
  onDelete,
}) => {
  const meta = getAiQuotaProviderMeta(account.providerId);
  const accent = resolveQuotaAccentColor(meta.color, snapshot?.status, isDark);
  const statusMeta = getQuotaStatusMeta(snapshot?.status, isDark);
  const primaryWin = snapshot?.windows[0];
  const primaryBalance = snapshot?.balances[0];

  const textPrimary = isDark ? 'text-white/94' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/62' : 'text-[#6e6e73]';
  const textMuted = isDark ? 'text-white/44' : 'text-[#8e8e93]';
  const trackColor = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)';
  const sectionBg = isDark
    ? 'bg-white/[0.045] ring-1 ring-inset ring-white/[0.07]'
    : 'bg-black/[0.03] ring-1 ring-inset ring-black/[0.05]';
  const actionBtnClass = isDark
    ? 'bg-white/[0.07] text-white/84 hover:bg-white/[0.13]'
    : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]';

  return (
    <div
      className="absolute inset-0 z-20 flex justify-end bg-black/24 p-2.5 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <GlassSurface
        theme={isDark ? 'dark' : 'light'}
        radius={20}
        squircle
        blurPx={28}
        saturate={180}
        surfaceBackground={
          isDark ? 'rgba(32, 32, 36, 0.90)' : 'rgba(255, 255, 255, 0.92)'
        }
        shadow={
          isDark
            ? '0 20px 50px rgba(0, 0, 0, 0.50)'
            : '0 20px 50px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.06)'
        }
        borderColor={isDark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(0, 0, 0, 0.08)'}
        innerHighlight={
          isDark
            ? 'inset 0 1px 0 rgba(255, 255, 255, 0.10)'
            : 'inset 0 1px 0 rgba(255, 255, 255, 0.95)'
        }
        clipContent
        contentClassName="flex h-full min-h-0 w-full flex-col"
        className={`flex h-full w-full max-w-[420px] flex-col ${textPrimary}`}
      >
        <div
          className={`flex items-center justify-between gap-3 border-b px-5 py-4 ${
            isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <ProviderBrandBadge meta={meta} isDark={isDark} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate text-[15px] font-semibold tracking-tight">
                  {account.name}
                </h3>
                {account.pinned && (
                  <Pin className="h-3.5 w-3.5 shrink-0 text-[#007aff]" />
                )}
              </div>
              <div className={`mt-0.5 flex items-center gap-1.5 text-[11.5px] ${textMuted}`}>
                <span className="truncate">{meta.name}</span>
                {snapshot?.plan && (
                  <>
                    <span>·</span>
                    <span className="truncate">{snapshot.plan}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14] hover:text-white'
                : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.10] hover:text-[#1c1c1e]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className={`inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${actionBtnClass}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>刷新</span>
            </button>
            <button
              type="button"
              onClick={onTogglePin}
              className={`inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer ${
                account.pinned
                  ? 'bg-[#007aff]/15 text-[#007aff]'
                  : actionBtnClass
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              <span>{account.pinned ? '已置顶' : '置顶'}</span>
            </button>
            <button
              type="button"
              onClick={onEdit}
              className={`inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer ${actionBtnClass}`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>编辑</span>
            </button>
            {meta.consoleUrl && (
              <a
                href={meta.consoleUrl}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-7.5 items-center gap-1 rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer ${actionBtnClass}`}
              >
                <span>控制台</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
            )}
            <button
              type="button"
              onClick={onDelete}
              className="ml-auto inline-flex h-7.5 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium text-[#ff453a] transition-colors hover:bg-[#ff453a]/12 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {!hasPermission && isExtension ? (
            <div
              className="flex items-center justify-between gap-3 rounded-[14px] p-3.5 text-[12.5px]"
              style={{
                backgroundColor: isDark ? 'rgba(255, 159, 10, 0.14)' : 'rgba(255, 149, 0, 0.10)',
                color: isDark ? '#ffb340' : '#b45309',
              }}
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>尚未授予该平台站点访问权限</span>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="shrink-0 rounded-full bg-[#ff9500] px-3 py-1 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
              >
                立即授权
              </button>
            </div>
          ) : snapshot?.error ? (
            <div
              className="rounded-[14px] p-3.5 text-[12.5px]"
              style={{
                backgroundColor: isDark ? 'rgba(255, 69, 58, 0.14)' : 'rgba(255, 59, 48, 0.08)',
                color: isDark ? '#ff6961' : '#dc2626',
              }}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1 leading-relaxed">{snapshot.error}</div>
              </div>
            </div>
          ) : primaryWin ? (
            <div
              className="flex items-center gap-4 rounded-[16px] p-4"
              style={{
                background: isDark
                  ? `linear-gradient(135deg, ${hexToRgba(accent, 0.16)} 0%, rgba(255,255,255,0.03) 100%)`
                  : `linear-gradient(135deg, ${hexToRgba(accent, 0.09)} 0%, rgba(245,245,247,0.92) 100%)`,
                boxShadow: isDark
                  ? 'inset 0 0 0 1px rgba(255,255,255,0.08)'
                  : 'inset 0 0 0 1px rgba(0,0,0,0.05)',
              }}
            >
              <QuotaRingGauge
                percent={
                  displayMode === 'remaining'
                    ? getDisplayPercent(primaryWin.percentage, 'remaining')
                    : primaryWin.percentage
                }
                color={accent}
                trackColor={trackColor}
                sizeClass="h-[78px] w-[78px]"
                strokeWidth={7}
              >
                <span className="text-[16px] font-bold tracking-tight tabular-nums">
                  {Math.round(getDisplayPercent(primaryWin.percentage, displayMode))}%
                </span>
              </QuotaRingGauge>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                    style={{ backgroundColor: statusMeta.softBg, color: statusMeta.textColor }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: statusMeta.dotColor }}
                    />
                    {statusMeta.label}
                  </span>
                  <span className={`text-[11px] ${textMuted}`}>{primaryWin.label}</span>
                </div>
                <div className="mt-1.5 text-[24px] font-bold tracking-[-0.03em] tabular-nums leading-none">
                  {Math.round(getDisplayPercent(primaryWin.percentage, displayMode))}%
                  <span className={`ml-1.5 text-[12px] font-medium ${textSecondary}`}>
                    {displayMode === 'remaining' ? '剩余可用' : '已使用'}
                  </span>
                </div>
                <div className={`mt-1.5 text-[11.5px] ${textSecondary}`}>
                  {formatResetCountdown(primaryWin.resetsAt) ||
                    primaryWin.countLabel ||
                    '当前周期内有效'}
                </div>
              </div>
            </div>
          ) : primaryBalance ? (
            <div
              className="rounded-[16px] p-4"
              style={{
                background: isDark
                  ? `linear-gradient(135deg, ${hexToRgba(accent, 0.16)} 0%, rgba(255,255,255,0.03) 100%)`
                  : `linear-gradient(135deg, ${hexToRgba(accent, 0.09)} 0%, rgba(245,245,247,0.92) 100%)`,
                boxShadow: isDark
                  ? 'inset 0 0 0 1px rgba(255,255,255,0.08)'
                  : 'inset 0 0 0 1px rgba(0,0,0,0.05)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[12px] font-medium ${textSecondary}`}>
                  {primaryBalance.label}
                </span>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{ backgroundColor: statusMeta.softBg, color: statusMeta.textColor }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: statusMeta.dotColor }}
                  />
                  {statusMeta.label}
                </span>
              </div>
              <div className="mt-2 text-[28px] font-bold tracking-[-0.03em] tabular-nums leading-tight">
                {primaryBalance.amount}
              </div>
              {primaryBalance.detail && (
                <div className={`mt-1 text-[12px] ${textSecondary}`}>{primaryBalance.detail}</div>
              )}
            </div>
          ) : null}

          {snapshot?.windows && snapshot.windows.length > 0 && (
            <section className="space-y-2">
              <div className={`px-1 text-[11.5px] font-semibold tracking-wide ${textMuted}`}>
                额度窗口
              </div>
              <div className={`divide-y rounded-[14px] ${sectionBg} ${isDark ? 'divide-white/[0.06]' : 'divide-black/[0.05]'}`}>
                {snapshot.windows.map((win) => {
                  const shown = getDisplayPercent(win.percentage, displayMode);
                  const winAccent = resolveQuotaAccentColor(
                    meta.color,
                    win.percentage >= 92 ? 'exceeded' : win.percentage >= 75 ? 'warning' : 'ok',
                    isDark
                  );
                  return (
                    <div key={win.id} className="space-y-2 p-3.5">
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-medium">{win.label}</span>
                        <span className="font-semibold tabular-nums">
                          {Math.round(shown)}%
                          <span className={`ml-1 text-[11px] font-normal ${textMuted}`}>
                            {displayMode === 'remaining' ? '剩余' : '已用'}
                          </span>
                        </span>
                      </div>
                      <QuotaProgressBar
                        percent={win.percentage}
                        color={winAccent}
                        trackColor={trackColor}
                        heightClass="h-[6px]"
                      />
                      <div className={`flex items-center justify-between text-[11px] ${textMuted}`}>
                        <span>
                          {win.countLabel ||
                            (win.used !== undefined && win.limit !== undefined
                              ? `${win.used} / ${win.limit}`
                              : '按比例计费')}
                        </span>
                        <span>{formatResetCountdown(win.resetsAt) || '周期内有效'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {snapshot?.models && snapshot.models.length > 0 && (
            <section className="space-y-2">
              <div className={`px-1 text-[11.5px] font-semibold tracking-wide ${textMuted}`}>
                分模型 / 附加限额
              </div>
              <div className={`divide-y rounded-[14px] ${sectionBg} ${isDark ? 'divide-white/[0.06]' : 'divide-black/[0.05]'}`}>
                {snapshot.models.map((m) => {
                  const shown = getDisplayPercent(m.percentage, displayMode);
                  const modelAccent = resolveQuotaAccentColor(
                    meta.color,
                    m.percentage >= 92 ? 'exceeded' : m.percentage >= 75 ? 'warning' : 'ok',
                    isDark
                  );
                  return (
                    <div key={m.id} className="space-y-1.5 px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="truncate font-medium">{m.label}</span>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {Math.round(shown)}%
                        </span>
                      </div>
                      <QuotaProgressBar
                        percent={m.percentage}
                        color={modelAccent}
                        trackColor={trackColor}
                        heightClass="h-[4px]"
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {snapshot?.balances && snapshot.balances.length > 0 && (
            <section className="space-y-2">
              <div className={`px-1 text-[11.5px] font-semibold tracking-wide ${textMuted}`}>
                余额明细
              </div>
              <div className={`divide-y rounded-[14px] ${sectionBg} ${isDark ? 'divide-white/[0.06]' : 'divide-black/[0.05]'}`}>
                {snapshot.balances.map((b, idx) => (
                  <div key={`${b.label}-${idx}`} className="px-3.5 py-3">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className={textSecondary}>{b.label}</span>
                      <span className="font-semibold tabular-nums">{b.amount}</span>
                    </div>
                    {b.detail && (
                      <div className={`mt-1 text-[11px] ${textMuted}`}>{b.detail}</div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <div className={`px-1 text-[11.5px] font-semibold tracking-wide ${textMuted}`}>
              账号配置
            </div>
            <div className={`divide-y rounded-[14px] text-[12.5px] ${sectionBg} ${isDark ? 'divide-white/[0.06]' : 'divide-black/[0.05]'}`}>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className={textMuted}>接入方式</span>
                <span>
                  {account.authMode === 'browser'
                    ? '浏览器登录态复用'
                    : account.authMode === 'cookie'
                    ? '控制台 Cookie'
                    : 'API Key / 令牌'}
                </span>
              </div>
              {account.apiKey && (
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className={textMuted}>凭据摘要</span>
                  <span className="font-mono text-[11.5px]">{maskSecret(account.apiKey)}</span>
                </div>
              )}
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className={textMuted}>最近同步</span>
                <span className="tabular-nums">{formatQuotaUpdatedAgo(snapshot?.updatedAt)}</span>
              </div>
            </div>
          </section>
        </div>
      </GlassSurface>
    </div>
  );
};
