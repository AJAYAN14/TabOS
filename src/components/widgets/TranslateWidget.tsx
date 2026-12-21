import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Languages,
  Loader2,
  Maximize2,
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
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  getTranslateLanguageOption,
  hasUsableAiConfig,
  TRANSLATE_LANGUAGES,
  translateWithAi,
  type TranslateErrorCode,
} from '../../platform/translate';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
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
  const systemDark = useSystemDark();

  const [sourceText, setSourceText] = useState('');
  const [resultText, setResultText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const sourceLang: TranslateLangCode = data.sourceLang ?? 'auto';
  const targetLang: TranslateTargetLang = data.targetLang ?? 'en';
  const aiReady = hasUsableAiConfig(aiSettings);

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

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
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  const sourceOpt = getTranslateLanguageOption(sourceLang);
  const targetOpt = getTranslateLanguageOption(targetLang);
  const mutedText = isDark ? 'text-white/55' : 'text-[#6e6e73]';
  const fieldBg = isDark
    ? 'bg-white/[0.08] text-white placeholder:text-white/35 border-white/[0.10]'
    : 'bg-black/[0.04] text-[#1d1d1f] placeholder:text-black/35 border-black/[0.06]';
  const accentBtn = isDark
    ? 'bg-[#0a84ff] hover:bg-[#1e90ff] text-white'
    : 'bg-[#007aff] hover:bg-[#0066d6] text-white';

  if (is1x1) {
    return (
      <div
        onClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between p-[1.7vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex items-start justify-between">
          <span
            className="flex h-[3.8vmin] w-[3.8vmin] min-h-[28px] min-w-[28px] items-center justify-center rounded-[26%] text-white shadow-sm"
            style={{ background: 'linear-gradient(145deg, #5e5ce6 0%, #007aff 100%)' }}
          >
            <Languages className="h-[2.1vmin] w-[2.1vmin] min-h-[15px] min-w-[15px]" />
          </span>
          {!aiReady && !preview && (
            <span
              className="h-2 w-2 rounded-full bg-[#ff9500]"
              title={t.translateMissingKeyTip}
            />
          )}
        </div>
        <div className="space-y-0.5 min-w-0">
          <div className="truncate text-[1.45vmin] font-semibold leading-tight">
            {t.translateWidget}
          </div>
          <div className={`truncate text-[1.1vmin] font-medium ${mutedText}`}>
            {sourceOpt.shortLabel} → {targetOpt.shortLabel}
          </div>
        </div>
      </div>
    );
  }

  if (is2x1) {
    return (
      <div
        onClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between gap-[0.9vmin] p-[1.55vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="flex h-[2.5vmin] w-[2.5vmin] min-h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded-[28%] text-white"
              style={{ background: 'linear-gradient(145deg, #5e5ce6 0%, #007aff 100%)' }}
            >
              <Languages className="h-[1.45vmin] w-[1.45vmin] min-h-[12px] min-w-[12px]" />
            </span>
            <span className="truncate text-[1.28vmin] font-semibold">{t.translateWidget}</span>
          </div>
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1 shrink-0"
          >
            <span
              className={`rounded-full px-2 py-0.5 text-[1.02vmin] font-medium ${
                isDark ? 'bg-white/[0.10] text-white/80' : 'bg-black/[0.06] text-[#3a3a3c]'
              }`}
            >
              {sourceOpt.shortLabel} → {targetOpt.shortLabel}
            </span>
            <button
              type="button"
              onClick={handleSwapLangs}
              aria-label={t.translateSwapLangs}
              className={`flex h-[2.2vmin] w-[2.2vmin] min-h-[18px] min-w-[18px] items-center justify-center rounded-full transition cursor-pointer ${
                isDark ? 'hover:bg-white/15 text-white/75' : 'hover:bg-black/10 text-[#555]'
              }`}
            >
              <ArrowLeftRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 min-w-0"
        >
          <input
            type="text"
            value={sourceText}
            readOnly={preview}
            onChange={(e) => setSourceText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleTranslate();
              }
            }}
            placeholder={aiReady || preview ? t.translatePlaceholder : t.translateMissingKeyTip}
            className={`min-w-0 flex-1 rounded-xl border px-2.5 py-[0.65vmin] text-[1.2vmin] outline-none ${fieldBg}`}
          />
          {!aiReady && !preview ? (
            <button
              type="button"
              onClick={onOpenAiSettings}
              className={`shrink-0 rounded-xl px-2.5 py-[0.65vmin] text-[1.1vmin] font-medium transition cursor-pointer ${accentBtn}`}
            >
              {t.translateGoSettings}
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleTranslate()}
              className={`shrink-0 inline-flex items-center justify-center rounded-xl px-2.5 py-[0.65vmin] text-[1.1vmin] font-medium transition cursor-pointer disabled:opacity-60 ${accentBtn}`}
            >
              {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : t.translateButton}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 min-w-0">
          <p
            className={`truncate text-[1.18vmin] leading-snug ${
              errorText
                ? isDark
                  ? 'text-[#ff6961]'
                  : 'text-[#d93025]'
                : resultText
                ? isDark
                  ? 'text-white/92'
                  : 'text-[#1d1d1f]'
                : mutedText
            }`}
          >
            {preview
              ? lang === 'zh-CN'
                ? '你好，TabOS → Hello, TabOS'
                : 'Hello, TabOS → 你好，TabOS'
              : errorText || resultText || t.translateResultPlaceholder}
          </p>
          {resultText && !errorText && !preview && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopy();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={t.translateCopy}
              className={`shrink-0 rounded-md p-1 transition cursor-pointer ${
                isDark ? 'hover:bg-white/15 text-white/75' : 'hover:bg-black/10 text-[#555]'
              }`}
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      style={surfaceStyle}
      className={`flex h-full w-full flex-col gap-[1vmin] p-[1.6vmin] select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="flex h-[2.6vmin] w-[2.6vmin] min-h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded-[28%] text-white"
            style={{ background: 'linear-gradient(145deg, #5e5ce6 0%, #007aff 100%)' }}
          >
            <Languages className="h-[1.5vmin] w-[1.5vmin] min-h-[12px] min-w-[12px]" />
          </span>
          <span className="truncate text-[1.35vmin] font-semibold">{t.translateWidget}</span>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex items-center gap-1 shrink-0"
        >
          {onOpenAiSettings && !preview && (
            <button
              type="button"
              onClick={onOpenAiSettings}
              aria-label={t.aiSettingsTab}
              className={`flex h-6 w-6 items-center justify-center rounded-lg transition cursor-pointer ${
                isDark ? 'hover:bg-white/12 text-white/70' : 'hover:bg-black/[0.06] text-[#555]'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          )}
          {onOpenModal && !preview && (
            <button
              type="button"
              onClick={onOpenModal}
              aria-label={t.translateOpenFull}
              className={`flex h-6 w-6 items-center justify-center rounded-lg transition cursor-pointer ${
                isDark ? 'hover:bg-white/12 text-white/70' : 'hover:bg-black/[0.06] text-[#555]'
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex items-center gap-1.5 min-w-0"
      >
        <select
          value={sourceLang}
          disabled={preview}
          onChange={(e) => onUpdate?.({ sourceLang: e.target.value as TranslateLangCode })}
          className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-[1.1vmin] outline-none cursor-pointer ${fieldBg}`}
        >
          {TRANSLATE_LANGUAGES.map((opt) => (
            <option key={opt.code} value={opt.code} className="text-[#1d1d1f]">
              {lang === 'zh-CN' ? opt.labelZh : opt.labelEn}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleSwapLangs}
          aria-label={t.translateSwapLangs}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
            isDark ? 'hover:bg-white/12 text-white/75' : 'hover:bg-black/[0.06] text-[#555]'
          }`}
        >
          <ArrowLeftRight className="h-3 w-3" />
        </button>
        <select
          value={targetLang}
          disabled={preview}
          onChange={(e) => onUpdate?.({ targetLang: e.target.value as TranslateTargetLang })}
          className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-[1.1vmin] outline-none cursor-pointer ${fieldBg}`}
        >
          {TARGET_LANGUAGES.map((opt) => (
            <option key={opt.code} value={opt.code} className="text-[#1d1d1f]">
              {lang === 'zh-CN' ? opt.labelZh : opt.labelEn}
            </option>
          ))}
        </select>
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="relative flex flex-1 min-h-0 flex-col gap-[0.8vmin]"
      >
        <div className="relative flex-1 min-h-0">
          <textarea
            value={preview ? (lang === 'zh-CN' ? '让灵感即刻跨越语言边界。' : 'Turn ideas across languages.') : sourceText}
            readOnly={preview}
            onChange={(e) => setSourceText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleTranslate();
              }
            }}
            placeholder={t.translatePlaceholder}
            className={`h-full w-full resize-none rounded-xl border px-2.5 py-2 pr-7 text-[1.2vmin] leading-snug outline-none ${fieldBg}`}
          />
          {sourceText && !preview && (
            <button
              type="button"
              onClick={() => {
                setSourceText('');
                setResultText('');
                setErrorText('');
              }}
              aria-label={t.translateClear}
              className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full transition cursor-pointer ${
                isDark ? 'hover:bg-white/15 text-white/60' : 'hover:bg-black/10 text-black/45'
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div
          className={`relative flex-1 min-h-0 overflow-y-auto rounded-xl border px-2.5 py-2 pr-7 text-[1.2vmin] leading-snug select-text ${
            isDark
              ? 'border-white/[0.08] bg-white/[0.05]'
              : 'border-black/[0.05] bg-white/65'
          }`}
        >
          {errorText ? (
            <div className="space-y-1.5">
              <p className={isDark ? 'text-[#ff6961]' : 'text-[#d93025]'}>{errorText}</p>
              {!aiReady && onOpenAiSettings && !preview && (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className={`rounded-lg px-2.5 py-1 text-[1.08vmin] font-medium cursor-pointer ${accentBtn}`}
                >
                  {t.translateGoSettings}
                </button>
              )}
            </div>
          ) : (
            <p className={resultText || preview ? '' : mutedText}>
              {preview
                ? lang === 'zh-CN'
                  ? 'Let inspiration cross language boundaries instantly.'
                  : '让灵感即刻跨越语言边界。'
                : resultText || t.translateResultPlaceholder}
            </p>
          )}
          {resultText && !errorText && !preview && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={t.translateCopy}
              className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-md transition cursor-pointer ${
                isDark ? 'hover:bg-white/15 text-white/70' : 'hover:bg-black/10 text-[#555]'
              }`}
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            </button>
          )}
        </div>
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2 shrink-0"
      >
        <span className={`truncate text-[1.02vmin] ${mutedText}`}>
          {!aiReady && !preview ? t.translateMissingKeyTip : t.translateCtrlEnterHint}
        </span>
        {!aiReady && !preview ? (
          <button
            type="button"
            onClick={onOpenAiSettings}
            className={`shrink-0 rounded-xl px-3 py-1 text-[1.12vmin] font-medium transition cursor-pointer ${accentBtn}`}
          >
            {t.translateGoSettings}
          </button>
        ) : (
          <button
            type="button"
            disabled={loading || !sourceText.trim()}
            onClick={() => void handleTranslate()}
            className={`shrink-0 inline-flex items-center gap-1 rounded-xl px-3 py-1 text-[1.12vmin] font-medium transition cursor-pointer disabled:opacity-50 ${accentBtn}`}
          >
            {loading && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>{loading ? t.translateTranslating : t.translateButton}</span>
          </button>
        )}
      </div>
    </div>
  );
};
