import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Languages,
  Loader2,
  Settings,
  Trash2,
} from 'lucide-react';
import type {
  TranslateLangCode,
  TranslateTargetLang,
  TranslateWidgetData,
  WidgetAppearance,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  hasUsableAiConfig,
  TRANSLATE_LANGUAGES,
  translateWithAi,
  type TranslateErrorCode,
} from '../../platform/translate';
import { MacSegmentedControl, Modal, macFieldClass } from '../ui/Modal';

interface TranslateModalProps {
  open: boolean;
  data: TranslateWidgetData | null;
  onUpdate: (patch: Partial<TranslateWidgetData>) => void;
  onOpenAiSettings: () => void;
  onClose: () => void;
}

const TARGET_LANGUAGES = TRANSLATE_LANGUAGES.filter(
  (item): item is (typeof TRANSLATE_LANGUAGES)[number] & { code: TranslateTargetLang } =>
    item.code !== 'auto'
);

export const TranslateModal: React.FC<TranslateModalProps> = ({
  open,
  data,
  onUpdate,
  onOpenAiSettings,
  onClose,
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

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setLoading(false);
      setErrorText('');
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!open || !data) return null;

  const sourceLang: TranslateLangCode = data.sourceLang ?? 'auto';
  const targetLang: TranslateTargetLang = data.targetLang ?? 'en';
  const aiReady = hasUsableAiConfig(aiSettings);
  const labelClass = systemDark ? 'text-white/58' : 'text-[#6e6e73]';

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
    if (sourceLang === 'auto') {
      onUpdate({
        sourceLang: targetLang,
        targetLang: targetLang === 'zh-CN' ? 'en' : 'zh-CN',
      });
    } else {
      onUpdate({
        sourceLang: targetLang,
        targetLang: sourceLang,
      });
    }
    if (resultText) {
      setSourceText(resultText);
      setResultText('');
      setErrorText('');
    }
  };

  const handleCopy = async () => {
    if (!resultText) return;
    try {
      await navigator.clipboard.writeText(resultText);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // 忽略剪贴板受限环境异常
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      showDoneFooter
      maxWidthClass="max-w-[680px]"
      bodyClassName="p-5"
      headerCenter={
        <div
          className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${
            systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          <Languages className="h-4 w-4 text-[#007aff]" />
          <span>{t.translateTitle}</span>
        </div>
      }
      headerRight={
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenAiSettings();
          }}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition cursor-pointer ${
            systemDark
              ? 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
              : 'bg-black/[0.05] text-[#3a3a3c] hover:bg-black/[0.10]'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>{t.aiSettingsTab}</span>
        </button>
      }
    >
      <div className="space-y-4">
        {!aiReady && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-[12.5px] ${
              systemDark
                ? 'border-amber-400/30 bg-amber-500/12 text-amber-200'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <span>{t.translateMissingKeyTip}</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAiSettings();
              }}
              className="rounded-lg bg-[#007aff] px-3 py-1 text-[12px] font-medium text-white hover:bg-[#0066d6] transition cursor-pointer"
            >
              {t.translateGoSettings}
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <select
            value={sourceLang}
            onChange={(e) => onUpdate({ sourceLang: e.target.value as TranslateLangCode })}
            className={`flex-1 px-3 py-2 text-[13px] cursor-pointer ${macFieldClass(systemDark)}`}
          >
            {TRANSLATE_LANGUAGES.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {lang === 'zh-CN' ? opt.labelZh : opt.labelEn}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleSwapLangs}
            aria-label={t.translateSwapLangs}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer ${
              systemDark
                ? 'border-white/[0.12] bg-white/[0.06] text-white/80 hover:bg-white/[0.12]'
                : 'border-black/[0.08] bg-white text-[#3a3a3c] hover:bg-slate-50'
            }`}
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
          <select
            value={targetLang}
            onChange={(e) => onUpdate({ targetLang: e.target.value as TranslateTargetLang })}
            className={`flex-1 px-3 py-2 text-[13px] cursor-pointer ${macFieldClass(systemDark)}`}
          >
            {TARGET_LANGUAGES.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {lang === 'zh-CN' ? opt.labelZh : opt.labelEn}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className={`text-[11.5px] font-medium ${labelClass}`}>{t.translateCtrlEnterHint}</span>
              {sourceText && (
                <button
                  type="button"
                  onClick={() => {
                    setSourceText('');
                    setResultText('');
                    setErrorText('');
                  }}
                  className={`inline-flex items-center gap-1 text-[11.5px] cursor-pointer ${labelClass} hover:opacity-80`}
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{t.translateClear}</span>
                </button>
              )}
            </div>
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleTranslate();
                }
              }}
              placeholder={t.translatePlaceholder}
              rows={7}
              className={`w-full resize-none px-3.5 py-2.5 text-[13.5px] leading-relaxed ${macFieldClass(
                systemDark
              )}`}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className={`text-[11.5px] font-medium ${labelClass}`}>
                {aiSettings?.model?.trim() || 'AI'}
              </span>
              <button
                type="button"
                disabled={!resultText}
                onClick={() => void handleCopy()}
                className={`inline-flex items-center gap-1 text-[11.5px] cursor-pointer disabled:opacity-40 ${labelClass} hover:opacity-80`}
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? t.translateCopied : t.translateCopy}</span>
              </button>
            </div>
            <div
              className={`h-[168px] overflow-y-auto whitespace-pre-wrap break-words rounded-[10px] border px-3.5 py-2.5 text-[13.5px] leading-relaxed select-text ${
                systemDark
                  ? 'border-white/[0.10] bg-white/[0.04] text-white/92'
                  : 'border-black/[0.08] bg-slate-50/90 text-[#1d1d1f]'
              }`}
            >
              {errorText ? (
                <p className={systemDark ? 'text-[#ff6961]' : 'text-[#d93025]'}>{errorText}</p>
              ) : (
                <p className={resultText ? '' : labelClass}>
                  {resultText || t.translateResultPlaceholder}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-[240px]">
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
          <button
            type="button"
            disabled={loading || !sourceText.trim()}
            onClick={() => void handleTranslate()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-[13px] font-medium text-white transition active:scale-[0.98] cursor-pointer disabled:opacity-55 ${
              systemDark ? 'bg-[#0a84ff] hover:bg-[#1e90ff]' : 'bg-[#007aff] hover:bg-[#0066d6]'
            }`}
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{loading ? t.translateTranslating : t.translateButton}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
