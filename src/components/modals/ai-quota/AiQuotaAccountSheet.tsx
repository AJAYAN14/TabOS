import React, { useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Search, Upload, X } from 'lucide-react';
import type { AiQuotaAuthMode, AiQuotaProviderId } from '../../../types';
import {
  AI_QUOTA_PROVIDERS,
  getAiQuotaProviderMeta,
  type AiQuotaProviderCategory,
} from '../../../engine/aiQuota';
import { GlassSurface } from '../../ui/GlassSurface';
import { LiquidSwitch } from '../../ui/LiquidControls';
import { MacSegmentedControl, macFieldClass } from '../../ui/Modal';
import { ProviderBrandBadge } from '../../widgets/aiQuotaVisuals';

export interface AiQuotaAccountFormState {
  id?: string;
  providerId: AiQuotaProviderId;
  name: string;
  authMode: AiQuotaAuthMode;
  apiKey: string;
  cookie: string;
  workspaceId: string;
  region: string;
  customConfigJson: string;
  enabled: boolean;
  pinned: boolean;
}

interface AiQuotaAccountSheetProps {
  formState: AiQuotaAccountFormState;
  isDark: boolean;
  onChange: (next: AiQuotaAccountFormState) => void;
  onSelectProvider: (providerId: AiQuotaProviderId) => void;
  onImportCredentialText: (text: string) => void;
  onImportCredentialError: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export const AiQuotaAccountSheet: React.FC<AiQuotaAccountSheetProps> = ({
  formState,
  isDark,
  onChange,
  onSelectProvider,
  onImportCredentialText,
  onImportCredentialError,
  onCancel,
  onSave,
}) => {
  const [providerSearch, setProviderSearch] = useState('');
  const [providerCatFilter, setProviderCatFilter] = useState<'all' | AiQuotaProviderCategory>(
    'all'
  );
  const [showSecret, setShowSecret] = useState(false);
  const credentialFileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredCatalog = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    return AI_QUOTA_PROVIDERS.filter((p) => {
      if (providerCatFilter !== 'all' && p.category !== providerCatFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [providerSearch, providerCatFilter]);

  const meta = getAiQuotaProviderMeta(formState.providerId);
  const isEditing = Boolean(formState.id);

  const textPrimary = isDark ? 'text-white/94' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/62' : 'text-[#6e6e73]';
  const textMuted = isDark ? 'text-white/44' : 'text-[#8e8e93]';
  const groupCardClass = isDark
    ? 'rounded-[14px] bg-white/[0.045] ring-1 ring-inset ring-white/[0.07]'
    : 'rounded-[14px] bg-black/[0.03] ring-1 ring-inset ring-black/[0.05]';

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/32 p-4 backdrop-blur-[4px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <GlassSurface
        theme={isDark ? 'dark' : 'light'}
        radius={22}
        squircle
        blurPx={28}
        saturate={180}
        surfaceBackground={
          isDark ? 'rgba(32, 32, 36, 0.94)' : 'rgba(255, 255, 255, 0.96)'
        }
        shadow={
          isDark
            ? '0 26px 64px rgba(0, 0, 0, 0.56)'
            : '0 24px 60px rgba(15, 23, 42, 0.22), 0 4px 16px rgba(15, 23, 42, 0.08)'
        }
        borderColor={isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)'}
        innerHighlight={
          isDark
            ? 'inset 0 1px 0 rgba(255, 255, 255, 0.10)'
            : 'inset 0 1px 0 rgba(255, 255, 255, 0.95)'
        }
        clipContent
        contentClassName="flex max-h-[84vh] min-h-0 w-full flex-col"
        className={`flex max-h-[84vh] w-full ${
          isEditing ? 'max-w-[500px]' : 'max-w-[740px]'
        } flex-col ${textPrimary}`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-3.5 ${
            isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight">
              {isEditing ? '编辑平台账号' : '添加 AI 平台'}
            </h3>
            {!isEditing && (
              <p className={`mt-0.5 text-[11.5px] ${textMuted}`}>
                支持 27+ 主流模型平台浏览器登录态直连与 API Key 余额查询
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭弹窗"
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14] hover:text-white'
                : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.10] hover:text-[#1c1c1e]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-12">
          {!isEditing && (
            <div
              className={`flex flex-col border-b p-4 md:col-span-5 md:border-r md:border-b-0 ${
                isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
              }`}
            >
              <div className="relative">
                <Search
                  className={`pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 ${textMuted}`}
                />
                <input
                  type="text"
                  value={providerSearch}
                  onChange={(e) => setProviderSearch(e.target.value)}
                  placeholder="搜索平台名称..."
                  className={`h-8 w-full rounded-[9px] pr-3 pl-8 text-[12.5px] outline-none transition ${
                    isDark
                      ? 'bg-white/[0.08] text-white placeholder:text-white/38 focus:ring-2 focus:ring-[#0a84ff]/35'
                      : 'bg-black/[0.05] text-[#1c1c1e] placeholder:text-[#8e8e93] focus:ring-2 focus:ring-[#007aff]/25'
                  }`}
                />
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1">
                {(
                  [
                    ['all', '全部'],
                    ['browser', '登录态'],
                    ['coding-plan', '套餐'],
                    ['api-balance', '余额'],
                    ['custom', '自定义'],
                  ] as const
                ).map(([cat, label]) => {
                  const active = providerCatFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setProviderCatFilter(cat)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#007aff] text-white'
                          : isDark
                          ? 'bg-white/[0.07] text-white/68 hover:bg-white/[0.12]'
                          : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.09]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 max-h-[340px] flex-1 space-y-1 overflow-y-auto pr-1">
                {filteredCatalog.map((p) => {
                  const selected = formState.providerId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProvider(p.id)}
                      className={`flex w-full items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#007aff] text-white'
                          : isDark
                          ? 'hover:bg-white/[0.07]'
                          : 'hover:bg-black/[0.045]'
                      }`}
                    >
                      <ProviderBrandBadge meta={p} isDark={isDark} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium leading-tight">
                          {p.name}
                        </div>
                        <div
                          className={`mt-0.5 truncate text-[10.5px] ${
                            selected ? 'text-white/78' : textMuted
                          }`}
                        >
                          {p.defaultAuthMode === 'browser'
                            ? '浏览器登录态'
                            : p.category === 'api-balance'
                            ? 'API 余额'
                            : 'API Key / 令牌'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div
            className={`space-y-4 p-5 ${isEditing ? 'md:col-span-12' : 'md:col-span-7'}`}
          >
            <div className={`flex items-start gap-3 p-3.5 ${groupCardClass}`}>
              <ProviderBrandBadge meta={meta} isDark={isDark} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold leading-tight">{meta.name}</div>
                <div className={`mt-1 text-[11.5px] leading-relaxed ${textSecondary}`}>
                  {meta.description}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                  账号名称
                </label>
                <input
                  type="text"
                  value={formState.name}
                  onChange={(e) => onChange({ ...formState, name: e.target.value })}
                  className={`h-9 w-full px-3 text-[13px] ${macFieldClass(isDark)}`}
                />
              </div>

              {meta.supportedAuthModes.length > 1 && (
                <div>
                  <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                    接入方式
                  </label>
                  <MacSegmentedControl
                    dark={isDark}
                    value={formState.authMode}
                    onChange={(mode) => onChange({ ...formState, authMode: mode })}
                    options={meta.supportedAuthModes.map((m) => ({
                      id: m,
                      label:
                        m === 'browser'
                          ? '浏览器登录态'
                          : m === 'cookie'
                          ? 'Cookie'
                          : 'API Key',
                    }))}
                  />
                </div>
              )}

              {formState.authMode === 'api-key' && formState.providerId === 'antigravity' && (
                <div className="space-y-2">
                  <label className={`block text-[12px] font-medium ${textSecondary}`}>
                    {meta.keyLabel || 'Antigravity OAuth 凭据'}
                  </label>
                  <textarea
                    rows={4}
                    value={formState.apiKey}
                    onChange={(e) => onChange({ ...formState, apiKey: e.target.value })}
                    placeholder={meta.keyHint || '粘贴凭据内容或导入本机凭据文件'}
                    className={`w-full p-2.5 font-mono text-[11.5px] ${macFieldClass(isDark)}`}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={credentialFileInputRef}
                      type="file"
                      accept=".json,.txt,application/json,text/plain,*/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        void file
                          .text()
                          .then((text) => onImportCredentialText(text.trim()))
                          .catch(() => onImportCredentialError());
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => credentialFileInputRef.current?.click()}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                          : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>导入本机凭据文件</span>
                    </button>
                  </div>
                  <div className={`p-3 text-[11px] leading-relaxed ${groupCardClass} ${textMuted}`}>
                    常见凭据路径（任选其一，导入或粘贴内容均可）：
                    <div className="mt-1 space-y-0.5 font-mono text-[10.5px]">
                      <div>~/.gemini/antigravity-cli/antigravity-oauth-token</div>
                      <div>~/.gemini/oauth_creds.json</div>
                      <div>~/.gemini/jetski-standalone-oauth-token</div>
                    </div>
                  </div>
                </div>
              )}

              {formState.authMode === 'api-key' && formState.providerId !== 'antigravity' && (
                <div>
                  <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                    {meta.keyLabel || 'API Key'}
                  </label>
                  <div className="relative">
                    <input
                      type={showSecret ? 'text' : 'password'}
                      value={formState.apiKey}
                      onChange={(e) => onChange({ ...formState, apiKey: e.target.value })}
                      placeholder={meta.keyHint || '粘贴 API Key'}
                      className={`h-9 w-full pr-9 pl-3 text-[13px] ${macFieldClass(isDark)}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((v) => !v)}
                      aria-label={showSecret ? '隐藏密钥' : '显示密钥'}
                      className={`absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer ${textMuted}`}
                    >
                      {showSecret ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {formState.authMode === 'cookie' && (
                <div>
                  <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                    控制台 Cookie
                  </label>
                  <textarea
                    rows={3}
                    value={formState.cookie}
                    onChange={(e) => onChange({ ...formState, cookie: e.target.value })}
                    placeholder={meta.keyHint || '粘贴请求头中的 Cookie 字符串'}
                    className={`w-full p-2.5 text-[12.5px] ${macFieldClass(isDark)}`}
                  />
                </div>
              )}

              {formState.authMode === 'browser' && (
                <div
                  className="rounded-[12px] p-3 text-[12px] leading-relaxed"
                  style={{
                    backgroundColor: isDark
                      ? 'rgba(10, 132, 255, 0.14)'
                      : 'rgba(0, 122, 255, 0.08)',
                    color: isDark ? '#7cc4ff' : '#0066cc',
                  }}
                >
                  保存时将按需请求该平台的浏览器站点权限，直接复用 Chrome 已登录会话，无需手动填写密钥。
                </div>
              )}

              {meta.extraField === 'workspaceId' && (
                <div>
                  <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                    {meta.extraLabel}
                  </label>
                  <input
                    type="text"
                    value={formState.workspaceId}
                    onChange={(e) =>
                      onChange({ ...formState, workspaceId: e.target.value })
                    }
                    placeholder={meta.extraHint}
                    className={`h-9 w-full px-3 text-[13px] ${macFieldClass(isDark)}`}
                  />
                </div>
              )}

              {meta.extraField === 'region' && (
                <div>
                  <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                    {meta.extraLabel}
                  </label>
                  <input
                    type="text"
                    value={formState.region}
                    onChange={(e) => onChange({ ...formState, region: e.target.value })}
                    placeholder={meta.extraHint}
                    className={`h-9 w-full px-3 text-[13px] ${macFieldClass(isDark)}`}
                  />
                </div>
              )}

              {meta.extraField === 'customConfigJson' && (
                <div>
                  <label className={`mb-1.5 block text-[12px] font-medium ${textSecondary}`}>
                    {meta.extraLabel}
                  </label>
                  <textarea
                    rows={6}
                    value={formState.customConfigJson}
                    onChange={(e) =>
                      onChange({ ...formState, customConfigJson: e.target.value })
                    }
                    placeholder={meta.extraHint}
                    className={`w-full p-2.5 font-mono text-[11.5px] ${macFieldClass(isDark)}`}
                  />
                </div>
              )}

              <div className={`flex items-center justify-between px-3.5 py-2.5 ${groupCardClass}`}>
                <div>
                  <div className="text-[12.5px] font-medium">置顶到桌面小组件</div>
                  <div className={`text-[11px] ${textMuted}`}>
                    优先展示在桌面小组件的首位焦点区域
                  </div>
                </div>
                <LiquidSwitch
                  checked={formState.pinned}
                  onChange={(checked) => onChange({ ...formState, pinned: checked })}
                  ariaLabel="置顶到桌面小组件"
                  dark={isDark}
                />
              </div>
            </div>
          </div>
        </div>

        <div
          className={`flex items-center justify-end gap-2 border-t px-5 py-3 ${
            isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <button
            type="button"
            onClick={onCancel}
            className={`h-8 rounded-full px-4 text-[12.5px] font-medium transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]'
                : 'bg-black/[0.06] text-[#1c1c1e] hover:bg-black/[0.10]'
            }`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={onSave}
            className="h-8 rounded-full bg-[#007aff] px-4 text-[12.5px] font-medium text-white shadow-xs transition-opacity hover:opacity-90 active:scale-[0.98] cursor-pointer"
          >
            {isEditing ? '保存修改' : '保存并查询'}
          </button>
        </div>
      </GlassSurface>
    </div>
  );
};
