import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  Loader2,
  Settings,
  X,
} from 'lucide-react';
import type {
  TranslateLangCode,
  TranslateTargetLang,
  TranslateWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacSelect } from '../ui/MacPickers';
import {
  getTranslateLanguageOption,
  hasUsableAiConfig,
  TRANSLATE_LANGUAGES,
  translateWithAi,
  type TranslateErrorCode,
} from '../../platform/translate';
import {
  getWidgetSurfaceStyle,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface TranslateWidgetProps {
  data: TranslateWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<TranslateWidgetData>) => void;
  onOpenModal?: () => void;
  onOpenAiSettings?: () => void;
}

const TARGET_LANGUAGES = TRANSLATE_LANGUAGES.filter(
  (item): item is (typeof TRANSLATE_LANGUAGES)[number] & { code: TranslateTargetLang } =>
    item.code !== 'auto'
);

/**
 * 仿 Apple 原生「翻译」App 图标：深空灰圆角底 + 白底「A」与苹果蓝「文」双气泡
 */
export const AppleTranslateIcon: React.FC<{ className?: string }> = ({
  className = 'h-6 w-6',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `apple-translate-bg-${uid}`;
  const blueId = `apple-translate-blue-${uid}`;

  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#323338" />
          <stop offset="100%" stopColor="#16171a" />
        </linearGradient>
        <linearGradient id={blueId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#329bff" />
          <stop offset="100%" stopColor="#007aff" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${bgId})`} />
      {/* 左上角白色「A」气泡 */}
      <rect x="5.2" y="5.4" width="14.2" height="12.6" rx="3.4" fill="#ffffff" fillOpacity="0.96" />
      <path d="M7.6 17.6 L7.6 20.1 L10.7 17.6 Z" fill="#ffffff" fillOpacity="0.96" />
      <text
        x="12.3"
        y="14.7"
        textAnchor="middle"
        fill="#1c1c1e"
        fontSize="8.8"
        fontWeight="700"
        fontFamily="-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif"
      >
        A
      </text>
      {/* 右下角苹果蓝「文」气泡 */}
      <rect x="12.6" y="13.8" width="14.2" height="12.6" rx="3.4" fill={`url(#${blueId})`} />
      <path d="M24.4 26 L24.4 28.4 L21.3 26 Z" fill="#007aff" />
      <text
        x="19.7"
        y="23.1"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="8.3"
        fontWeight="600"
        fontFamily="'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif"
      >
        文
      </text>
    </svg>
  );
};

export const TranslateWidget: React.FC<TranslateWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
  onOpenModal,
  onOpenAiSettings,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const aiSettings = useAppStore((s) => s.settings.ai);
  const surface = useWidgetSurface();

  const [sourceText, setSourceText] = useState('');
  const [resultText, setResultText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [copied, setCopied] = useState(false);
  const [swapRotated, setSwapRotated] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const sourceLang: TranslateLangCode = data.sourceLang ?? 'auto';
  const targetLang: TranslateTargetLang = data.targetLang ?? 'en';
  const aiReady = hasUsableAiConfig(aiSettings);

  const isDark = surface.isDark;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleOpenModal = () => {
    if (preview) return;
    onOpenModal?.();
  };

  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (preview || e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpenModal?.();
    }
  };

  const mapError = (code?: TranslateErrorCode, detail?: string): string => {
    switch (code) {
      case 'missing_config':
        return t.translateMissingKeyTip;
      case 'invalid_url':
        return t.translateErrorInvalidUrl;
      case 'permission_denied':
        return t.translateErrorPermissionDenied;
      case 'unauthorized':
        return t.translateErrorUnauthorized;
      case 'rate_limited':
        return t.translateErrorRateLimited;
      case 'network_or_cors':
        return t.translateErrorNetwork;
      case 'empty_response':
        return t.translateErrorEmpty;
      case 'api_error':
        return detail ? `${t.translateErrorApi}: ${detail}` : t.translateErrorApi;
      default:
        return t.translateErrorNetwork;
    }
  };

  const handleTranslate = async () => {
    if (preview) return;
    const input = sourceText.trim();
    if (!input) {
      setResultText('');
      setErrorText('');
      return;
    }
    if (!aiReady) {
      setErrorText(t.translateMissingKeyTip);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorText('');
    const res = await translateWithAi({
      text: input,
      sourceLang,
      targetLang,
      ai: aiSettings,
      signal: controller.signal,
    });
    if (abortRef.current !== controller) return;
    abortRef.current = null;
    setLoading(false);

    if (res.error === 'aborted') return;
    if (res.ok) {
      setResultText(res.text);
    } else {
      setErrorText(mapError(res.error, res.detail));
    }
  };

  const handleSwapLangs = () => {
    if (preview) return;
    setSwapRotated((prev) => !prev);
    const nextTarget: TranslateTargetLang = sourceLang === 'auto' ? 'zh-CN' : sourceLang;
    const nextSource: TranslateLangCode = targetLang;
    if (sourceLang === 'auto' && targetLang === 'zh-CN') {
      onUpdate?.({ sourceLang: 'auto', targetLang: 'en' });
      return;
    }
    onUpdate?.({ sourceLang: nextSource, targetLang: nextTarget });
    if (resultText) {
      setSourceText(resultText);
      setResultText('');
      setErrorText('');
    }
  };

  const handleCopy = async () => {
    if (!resultText || preview) return;
    try {
      await navigator.clipboard.writeText(resultText);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // 忽略剪贴板受限环境异常
    }
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const appleBlue = isDark ? MAC_BLUE_DARK : MAC_BLUE;
  const sourceOpt = getTranslateLanguageOption(sourceLang);
  const targetOpt = getTranslateLanguageOption(targetLang);
  const sourceLabel = lang === 'zh-CN' ? sourceOpt.labelZh : sourceOpt.labelEn;
  const targetLabel = lang === 'zh-CN' ? targetOpt.labelZh : targetOpt.labelEn;

  const textPrimary = isDark ? 'text-white/95' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/56' : 'text-[#6c6c70]';
  const textTertiary = isDark ? 'text-white/36' : 'text-[#8e8e93]';
  const pillSurface = isDark
    ? 'bg-white/[0.09] text-white/88'
    : 'bg-black/[0.055] text-[#1c1c1e]/85';
  const hairlineBg = isDark ? 'bg-white/[0.11]' : 'bg-black/[0.08]';

  // 2x1 中尺寸：Apple 原生无边框上下双区画布（与 2x2 风格统一）
  if (is2x1) {
    const canSubmit = Boolean(sourceText.trim()) && !loading;
    return (
      <div
        onClick={handleOpenModal}
        onKeyDown={handleContainerKeyDown}
        role="button"
        tabIndex={0}
        aria-label={t.translateWidget}
        style={surfaceStyle}
        className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
      >
        <div className="flex h-full w-full flex-col gap-2 px-[clamp(14px,9cqh,18px)] py-[clamp(10px,6.5cqh,14px)]">
          {/* 顶栏：图标 + 一体化语言下拉胶囊 + 展开键 */}
          <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 min-w-0 flex-1"
            >
              <AppleTranslateIcon className="h-[clamp(20px,12cqh,24px)] w-[clamp(20px,12cqh,24px)] shrink-0" />
              <div
                className={`inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-full px-1 py-0.5 ${
                  isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'
                }`}
              >
                <MacSelect<TranslateLangCode>
                  value={sourceLang}
                  disabled={preview}
                  onChange={(next) => onUpdate?.({ sourceLang: next })}
                  options={TRANSLATE_LANGUAGES.map((opt) => ({
                    value: opt.code,
                    label: lang === 'zh-CN' ? opt.labelZh : opt.labelEn,
                  }))}
                  dark={isDark}
                  size="none"
                  variant="plain"
                  className={`min-w-0 rounded-full px-2 py-0.5 text-[clamp(11px,6cqh,12.5px)] font-medium disabled:!opacity-100 ${
                    isDark ? 'text-white/92 hover:bg-white/[0.08]' : 'text-[#1c1c1e] hover:bg-black/[0.05]'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleSwapLangs}
                  aria-label={t.translateSwapLangs}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:opacity-75 cursor-pointer ${
                    swapRotated ? 'rotate-180' : ''
                  }`}
                  style={{ color: appleBlue }}
                >
                  <ArrowLeftRight className="h-3 w-3" />
                </button>
                <MacSelect<TranslateTargetLang>
                  value={targetLang}
                  disabled={preview}
                  onChange={(next) => onUpdate?.({ targetLang: next })}
                  options={TARGET_LANGUAGES.map((opt) => ({
                    value: opt.code,
                    label: lang === 'zh-CN' ? opt.labelZh : opt.labelEn,
                  }))}
                  dark={isDark}
                  size="none"
                  variant="plain"
                  className={`min-w-0 rounded-full px-2 py-0.5 text-[clamp(11px,6cqh,12.5px)] font-semibold disabled:!opacity-100 ${
                    isDark ? 'text-[#409cff] hover:bg-white/[0.08]' : 'text-[#007aff] hover:bg-black/[0.05]'
                  }`}
                />
              </div>
            </div>

            {onOpenModal && !preview && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenModal();
                }}
                aria-label={t.translateOpenFull}
                className={`flex h-[clamp(22px,13cqh,26px)] w-[clamp(22px,13cqh,26px)] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                  isDark
                    ? 'bg-white/[0.08] hover:bg-white/15 text-white/85'
                    : 'bg-black/[0.05] hover:bg-black/[0.09] text-[#3a3a3c]'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* 上下双区无边框画布 */}
          <div className="flex flex-1 min-h-0 flex-col">
            {/* 上半区：原文输入 */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="flex flex-1 min-h-0 items-center gap-2 pb-1.5"
            >
              <textarea
                value={
                  preview
                    ? lang === 'zh-CN'
                      ? '让灵感即刻跨越语言边界。'
                      : 'Let inspiration cross languages.'
                    : sourceText
                }
                readOnly={preview}
                onChange={(e) => setSourceText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleTranslate();
                  }
                }}
                placeholder={aiReady || preview ? t.translatePlaceholder : t.translateMissingKeyTip}
                className={`h-full min-w-0 flex-1 resize-none bg-transparent text-[clamp(12.5px,7cqh,14.5px)] font-normal leading-[1.42] tracking-[-0.01em] outline-none ${
                  isDark ? 'text-white/95 placeholder:text-white/36' : 'text-[#1c1c1e] placeholder:text-black/36'
                }`}
              />
              <div className="flex items-center gap-1.5 shrink-0">
                {sourceText && !preview && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceText('');
                      setResultText('');
                      setErrorText('');
                    }}
                    aria-label={t.translateClear}
                    className={`flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark ? 'bg-white/10 hover:bg-white/18 text-white/70' : 'bg-black/[0.06] hover:bg-black/[0.11] text-black/55'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
                {!aiReady && !preview ? (
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="rounded-full px-3 py-1 text-[clamp(11px,6cqh,12.5px)] font-semibold text-white transition hover:opacity-90 cursor-pointer"
                    style={{ backgroundColor: appleBlue }}
                  >
                    {t.translateGoSettings}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => void handleTranslate()}
                    aria-label={t.translateButton}
                    className="flex h-[clamp(24px,14cqh,28px)] w-[clamp(24px,14cqh,28px)] items-center justify-center rounded-full text-white shadow-sm transition active:scale-95 disabled:opacity-30 cursor-pointer"
                    style={{ backgroundColor: appleBlue }}
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ArrowUp className="h-3.5 w-3.5 stroke-[2.4]" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 极细发丝分隔线 */}
            <div className={`h-px w-full shrink-0 ${hairlineBg}`} />

            {/* 下半区：可换行译文展示 */}
            <div
              onClick={(e) => {
                const selection = window.getSelection?.()?.toString();
                if (selection && selection.length > 0) {
                  e.stopPropagation();
                }
              }}
              className="flex flex-1 min-h-0 items-center justify-between gap-2 pt-1.5"
            >
              <div
                onWheel={(e) => {
                  if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                    e.stopPropagation();
                  }
                }}
                onPointerDown={(e) => {
                  if (resultText && !preview) e.stopPropagation();
                }}
                className={`h-full min-w-0 flex-1 overflow-y-auto text-[clamp(13px,7.3cqh,15px)] leading-[1.42] tracking-[-0.01em] ${
                  resultText && !preview ? 'select-text' : ''
                }`}
              >
                <p
                  className={`break-words ${
                    errorText
                      ? isDark
                        ? 'text-[#ff6961]'
                        : 'text-[#ff3b30]'
                      : resultText || preview
                      ? `font-semibold ${textPrimary}`
                      : `font-normal ${textTertiary}`
                  }`}
                >
                  {preview
                    ? lang === 'zh-CN'
                      ? 'Let inspiration cross language boundaries instantly.'
                      : '让灵感即刻跨越语言边界。'
                    : errorText || resultText || t.translateResultPlaceholder}
                </p>
              </div>
              {resultText && !errorText && !preview && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopy();
                  }}
                  aria-label={t.translateCopy}
                  className={`flex h-[clamp(24px,14cqh,28px)] w-[clamp(24px,14cqh,28px)] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                    isDark ? 'hover:bg-white/14 text-white/75' : 'hover:bg-black/[0.07] text-[#6c6c70]'
                  }`}
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#34c759]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2x2 大尺寸：Apple 原生无边框一体化双区画布（仅单条发丝线分隔）
  const canTranslate = Boolean(sourceText.trim()) && !loading;

  return (
    <div
      onClick={handleOpenModal}
      onKeyDown={handleContainerKeyDown}
      role="button"
      tabIndex={0}
      aria-label={t.translateWidget}
      style={surfaceStyle}
      className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
    >
      <div className="flex h-full w-full flex-col gap-3 p-[clamp(14px,5cqmin,22px)]">
      {/* 顶栏：图标 + 一体化胶囊语言选择器 + 极简操作键 */}
      <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 min-w-0 flex-1"
        >
          <AppleTranslateIcon className="h-[clamp(22px,6.8cqmin,28px)] w-[clamp(22px,6.8cqmin,28px)] shrink-0" />
          <div
            className={`inline-flex min-w-0 max-w-full items-center gap-1 rounded-full px-1.5 py-1 ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'
            }`}
          >
            <MacSelect<TranslateLangCode>
              value={sourceLang}
              disabled={preview}
              onChange={(next) => onUpdate?.({ sourceLang: next })}
              options={TRANSLATE_LANGUAGES.map((opt) => ({
                value: opt.code,
                label: lang === 'zh-CN' ? opt.labelZh : opt.labelEn,
              }))}
              dark={isDark}
              size="none"
              variant="plain"
              className={`min-w-0 rounded-full px-2.5 py-0.5 text-[clamp(11.5px,3.2cqmin,14px)] font-medium disabled:!opacity-100 ${
                isDark ? 'text-white/92 hover:bg-white/[0.08]' : 'text-[#1c1c1e] hover:bg-black/[0.05]'
              }`}
            />
            <button
              type="button"
              onClick={handleSwapLangs}
              aria-label={t.translateSwapLangs}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:opacity-75 cursor-pointer ${
                swapRotated ? 'rotate-180' : ''
              }`}
              style={{ color: appleBlue }}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
            <MacSelect<TranslateTargetLang>
              value={targetLang}
              disabled={preview}
              onChange={(next) => onUpdate?.({ targetLang: next })}
              options={TARGET_LANGUAGES.map((opt) => ({
                value: opt.code,
                label: lang === 'zh-CN' ? opt.labelZh : opt.labelEn,
              }))}
              dark={isDark}
              size="none"
              variant="plain"
              className={`min-w-0 rounded-full px-2.5 py-0.5 text-[clamp(11.5px,3.2cqmin,14px)] font-semibold disabled:!opacity-100 ${
                isDark ? 'text-[#409cff] hover:bg-white/[0.08]' : 'text-[#007aff] hover:bg-black/[0.05]'
              }`}
            />
          </div>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 shrink-0"
        >
          {onOpenAiSettings && !preview && (
            <button
              type="button"
              onClick={onOpenAiSettings}
              aria-label={t.aiSettingsTab}
              className={`flex h-[clamp(26px,7.5cqmin,32px)] w-[clamp(26px,7.5cqmin,32px)] items-center justify-center rounded-full transition cursor-pointer ${
                isDark ? 'hover:bg-white/12 text-white/65' : 'hover:bg-black/[0.06] text-[#6c6c70]'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
          {onOpenModal && !preview && (
            <button
              type="button"
              onClick={handleOpenModal}
              aria-label={t.translateOpenFull}
              className={`flex h-[clamp(26px,7.5cqmin,32px)] w-[clamp(26px,7.5cqmin,32px)] items-center justify-center rounded-full transition cursor-pointer ${
                isDark ? 'bg-white/[0.08] hover:bg-white/15 text-white/85' : 'bg-black/[0.05] hover:bg-black/[0.09] text-[#3a3a3c]'
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* 无边框一体化双区画布 */}
      <div className="flex flex-1 min-h-0 flex-col">
        {/* 上半区：原文输入 */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="relative flex flex-1 min-h-0 flex-col pb-2.5"
        >
          <textarea
            value={
              preview
                ? lang === 'zh-CN'
                  ? '让灵感即刻跨越语言边界。'
                  : 'Let inspiration cross languages.'
                : sourceText
            }
            readOnly={preview}
            onChange={(e) => setSourceText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleTranslate();
              }
            }}
            placeholder={t.translatePlaceholder}
            className={`w-full flex-1 resize-none bg-transparent text-[clamp(14px,3.9cqmin,17px)] font-normal leading-[1.48] tracking-[-0.01em] outline-none ${
              isDark ? 'text-white/95 placeholder:text-white/34' : 'text-[#1c1c1e] placeholder:text-black/34'
            }`}
          />

          {!preview && (
            <div className="flex items-center justify-between gap-2 pt-1.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`truncate text-[clamp(11px,3cqmin,13px)] ${textTertiary}`}>
                  {t.translateCtrlEnterHint}
                </span>
                {sourceText && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceText('');
                      setResultText('');
                      setErrorText('');
                    }}
                    aria-label={t.translateClear}
                    className={`flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
                      isDark ? 'bg-white/10 hover:bg-white/18 text-white/70' : 'bg-black/[0.06] hover:bg-black/[0.11] text-black/55'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {!aiReady ? (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="rounded-full px-3.5 py-1.5 text-[clamp(11.5px,3.1cqmin,13.5px)] font-semibold text-white transition hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: appleBlue }}
                >
                  {t.translateGoSettings}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canTranslate}
                  onClick={() => void handleTranslate()}
                  title={t.translateCtrlEnterHint}
                  aria-label={t.translateButton}
                  className="flex h-[clamp(28px,7.8cqmin,34px)] w-[clamp(28px,7.8cqmin,34px)] items-center justify-center rounded-full text-white shadow-sm transition active:scale-95 disabled:opacity-30 cursor-pointer"
                  style={{ backgroundColor: appleBlue }}
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4 stroke-[2.4]" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 极细发丝分隔线 */}
        <div className={`h-px w-full shrink-0 ${hairlineBg}`} />

        {/* 下半区：高对比度译文展示 */}
        <div
          onClick={(e) => {
            const selection = window.getSelection?.()?.toString();
            if (selection && selection.length > 0) {
              e.stopPropagation();
            }
          }}
          className="relative flex flex-1 min-h-0 flex-col justify-between pt-2.5"
        >
          <div
            onWheel={(e) => {
              if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight) {
                e.stopPropagation();
              }
            }}
            onPointerDown={(e) => {
              if (resultText && !preview) e.stopPropagation();
            }}
            className={`flex-1 min-h-0 overflow-y-auto text-[clamp(15px,4.3cqmin,19px)] leading-[1.44] tracking-[-0.015em] ${
              resultText && !preview ? 'select-text' : ''
            }`}
          >
            {errorText ? (
              <div className="space-y-2">
                <p className={`text-[clamp(12.5px,3.4cqmin,15px)] ${isDark ? 'text-[#ff6961]' : 'text-[#ff3b30]'}`}>
                  {errorText}
                </p>
                {!aiReady && onOpenAiSettings && !preview && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenAiSettings();
                    }}
                    className="rounded-full px-3.5 py-1.5 text-[clamp(11.5px,3.1cqmin,13.5px)] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: appleBlue }}
                  >
                    {t.translateGoSettings}
                  </button>
                )}
              </div>
            ) : (
              <p
                className={
                  resultText || preview
                    ? `font-semibold break-words ${textPrimary}`
                    : `font-normal ${textTertiary}`
                }
              >
                {preview
                  ? lang === 'zh-CN'
                    ? 'Let inspiration cross language boundaries instantly.'
                    : '让灵感即刻跨越语言边界。'
                  : resultText || t.translateResultPlaceholder}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 shrink-0">
            <span
              className="truncate text-[clamp(11.5px,3.2cqmin,14px)] font-semibold tracking-[0.01em]"
              style={{ color: appleBlue }}
            >
              {targetLabel}
            </span>
            {resultText && !errorText && !preview && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopy();
                }}
                aria-label={t.translateCopy}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[clamp(11.5px,3.1cqmin,13.5px)] font-medium transition cursor-pointer ${pillSurface} hover:opacity-85`}
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#34c759]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? t.translateCopied : t.translateCopy}</span>
              </button>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
