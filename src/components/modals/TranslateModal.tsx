import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUp,
  Check,
  Copy,
  Loader2,
  PanelLeft,
  Settings,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { AppleTranslateIcon } from '../widgets/TranslateWidget';
import type {
  TranslateHistoryItem,
  TranslateLangCode,
  TranslateTargetLang,
  TranslateWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  getTranslateLanguageOption,
  hasUsableAiConfig,
  TRANSLATE_LANGUAGES,
  translateWithAi,
  type TranslateErrorCode,
} from '../../platform/translate';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls } from '../ui/Modal';
import { MacSelect } from '../ui/MacPickers';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getTranslateModalRadius = () => getViewportVminPx(3);

interface TranslateModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    el: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.RefObject<HTMLDivElement | null>;
  backdropElementRef?: React.RefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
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
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  data,
  onUpdate,
  onOpenAiSettings,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const aiSettings = useAppStore((s) => s.settings.ai);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const systemDark = useSystemDark();

  const [sourceText, setSourceText] = useState('');
  const [resultText, setResultText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [copied, setCopied] = useState(false);
  const [swapRotated, setSwapRotated] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'favorites'>('all');
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getTranslateModalRadius,
    enabled: open && !isFullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen: isFullscreen,
    skipEnterAnimation,
    offsetDamp: 0.24,
    initialScale: 0.92,
    response: 0.28,
    dampingRatio: 1.0,
    exitDurationMs: 190,
    animateBackdropOpacity: false,
  });

  const {
    isDormantMinimized,
    handleMinimizeClick,
    genieBackdropClassName,
    genieDialogClassName,
  } = useGenieWindowBinding({
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onClose,
  });

  useEffect(() => {
    if (!open || minimized) return;
    registerModal();
    return () => unregisterModal();
  }, [open, minimized, registerModal, unregisterModal]);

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

  const sourceLang: TranslateLangCode = data?.sourceLang ?? 'auto';
  const targetLang: TranslateTargetLang = data?.targetLang ?? 'en';
  const historyList = useMemo(() => data?.history ?? [], [data?.history]);
  const filteredHistory = useMemo(
    () => (historyFilter === 'favorites' ? historyList.filter((item) => item.favorite) : historyList),
    [historyFilter, historyList]
  );
  const currentHistoryItem = useMemo(
    () =>
      historyList.find(
        (item) =>
          (activeHistoryId && item.id === activeHistoryId) ||
          (item.sourceText === sourceText.trim() &&
            item.resultText === resultText &&
            item.targetLang === targetLang)
      ) ?? null,
    [activeHistoryId, historyList, resultText, sourceText, targetLang]
  );

  if ((!open && !minimized) || !data) return null;
  const aiReady = hasUsableAiConfig(aiSettings);
  const appleBlue = systemDark ? '#0a84ff' : '#007aff';
  const textPrimary = systemDark ? 'text-[#f2f2f7]' : 'text-[#1c1c1e]';
  const labelClass = systemDark ? 'text-[#98989d]' : 'text-[#6c6c70]';
  const tertiaryClass = systemDark ? 'text-white/38' : 'text-[#8e8e93]';
  const pillBtnClass = systemDark
    ? 'bg-[#2c2c2e] text-[#f2f2f7] hover:bg-[#3a3a3c]'
    : 'bg-[#f2f2f7] text-[#1c1c1e] hover:bg-[#e5e5ea]';

  const sourceOpt = getTranslateLanguageOption(sourceLang);
  const targetOpt = getTranslateLanguageOption(targetLang);
  const targetLabel = lang === 'zh-CN' || lang === 'zh-TW' ? targetOpt.labelZh : targetOpt.labelEn;
  const hasInput = Boolean(sourceText.trim());
  const canTranslate = hasInput && !loading;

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
      const duplicate = historyList.find(
        (item) =>
          item.sourceText === input &&
          item.resultText === res.text &&
          item.sourceLang === sourceLang &&
          item.targetLang === targetLang
      );
      if (duplicate) {
        setActiveHistoryId(duplicate.id);
      } else {
        const newItem: TranslateHistoryItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sourceText: input,
          resultText: res.text,
          sourceLang,
          targetLang,
          favorite: false,
          createdAt: Date.now(),
        };
        const nextHistory = [newItem, ...historyList].slice(0, 50);
        setActiveHistoryId(newItem.id);
        onUpdate({ history: nextHistory });
      }
    } else {
      setErrorText(mapError(res.error, res.detail));
    }
  };

  const handleToggleFavorite = () => {
    const trimmedSource = sourceText.trim();
    if (!resultText || !trimmedSource) return;
    if (currentHistoryItem) {
      const nextHistory = historyList.map((item) =>
        item.id === currentHistoryItem.id ? { ...item, favorite: !item.favorite } : item
      );
      onUpdate({ history: nextHistory });
      return;
    }
    const newItem: TranslateHistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceText: trimmedSource,
      resultText,
      sourceLang,
      targetLang,
      favorite: true,
      createdAt: Date.now(),
    };
    setActiveHistoryId(newItem.id);
    onUpdate({ history: [newItem, ...historyList].slice(0, 50) });
  };

  const handleToggleItemFavorite = (id: string) => {
    const nextHistory = historyList.map((item) =>
      item.id === id ? { ...item, favorite: !item.favorite } : item
    );
    onUpdate({ history: nextHistory });
  };

  const handleDeleteHistoryItem = (id: string) => {
    const nextHistory = historyList.filter((item) => item.id !== id);
    if (activeHistoryId === id) setActiveHistoryId(null);
    onUpdate({ history: nextHistory });
  };

  const handleClearUnfavorited = () => {
    const nextHistory = historyList.filter((item) => item.favorite);
    onUpdate({ history: nextHistory });
  };

  const handleApplyHistory = (item: TranslateHistoryItem) => {
    setActiveHistoryId(item.id);
    setSourceText(item.sourceText);
    setResultText(item.resultText);
    setErrorText('');
    onUpdate({ sourceLang: item.sourceLang, targetLang: item.targetLang });
  };

  const handleSwapLangs = () => {
    setSwapRotated((prev) => !prev);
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

  const translateShortcutHandlersRef = useRef({
    swap: () => {},
    copy: () => {},
    hasResult: false,
  });
  translateShortcutHandlersRef.current = {
    swap: handleSwapLangs,
    copy: () => void handleCopy(),
    hasResult: Boolean(resultText),
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 's') {
          e.preventDefault();
          translateShortcutHandlersRef.current.swap();
          return;
        }
        if (lower === 'c' && translateShortcutHandlersRef.current.hasResult) {
          e.preventDefault();
          translateShortcutHandlersRef.current.copy();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const handleFullscreenChange = (next: boolean) => {
    setIsFullscreen(next);
    setSidebarOpen(next);
  };

  const headerIconBtnClass = systemDark
    ? 'text-white/70 hover:bg-white/[0.12] hover:text-white'
    : 'text-[#5c5f66] hover:bg-black/[0.06] hover:text-[#1c1c1e]';

  return (
    <div
      ref={backdropRef}
      aria-hidden={isDormantMinimized || undefined}
      inert={isDormantMinimized ? true : undefined}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[#1c1c20]/34 backdrop-blur-[8px] ${
        isFullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${genieDialogClassName} ${
          isFullscreen
            ? 'h-screen w-screen'
            : `${MAC_APP_WINDOW_SIZE_CLASS} drop-shadow-[0_24px_64px_rgba(0,0,0,0.34)]`
        }`}
      >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            systemDark
              ? 'bg-[#1c1c1e] text-[#f2f2f7] ring-1 ring-inset ring-white/[0.12]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${isFullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-3 top-[20px]"
            variant={systemDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={() => handleFullscreenChange(!isFullscreen)}
            fullscreen={isFullscreen}
          />

          <div className="flex flex-1 min-h-0 flex-row overflow-hidden">
            <CollapsibleSidebar
              open={sidebarOpen}
              widthClass="w-[270px] sm:w-[290px]"
              className={`${
                sidebarOpen
                  ? systemDark
                    ? 'border-white/[0.08]'
                    : 'border-black/[0.06]'
                  : ''
              } ${systemDark ? 'bg-[#242426]' : 'bg-[#f7f7f9]'}`}
            >
              <header className="flex h-[52px] shrink-0 items-center justify-end px-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label={t.translateToggleSidebar}
                  title={t.translateHistoryTitle}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${headerIconBtnClass}`}
                >
                  <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
                </button>
              </header>

              <div
                className={`px-4 pb-3 pt-1 space-y-3 border-b ${
                  systemDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
                }`}
              >
              <div className="flex items-center justify-between">
                <span className={`text-[13px] font-semibold ${textPrimary}`}>
                  {t.translateHistoryTitle}
                </span>
                {historyList.some((item) => !item.favorite) && (
                  <button
                    type="button"
                    onClick={handleClearUnfavorited}
                    className={`text-[11.5px] transition cursor-pointer ${labelClass} hover:opacity-80`}
                  >
                    {t.translateClearHistory}
                  </button>
                )}
              </div>

              <div
                className={`grid grid-cols-2 rounded-[10px] p-0.5 text-[12px] font-medium ${
                  systemDark ? 'bg-[#2c2c2e]' : 'bg-[#e5e5ea]/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setHistoryFilter('all')}
                  className={`rounded-[8px] py-1 transition cursor-pointer ${
                    historyFilter === 'all'
                      ? systemDark
                        ? 'bg-[#3a3a3c] text-white'
                        : 'bg-white text-[#1c1c1e] shadow-xs'
                      : labelClass
                  }`}
                >
                  {t.translateTabAll.replace('{count}', String(historyList.length))}
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('favorites')}
                  className={`rounded-[8px] py-1 transition cursor-pointer ${
                    historyFilter === 'favorites'
                      ? systemDark
                        ? 'bg-[#3a3a3c] text-white'
                        : 'bg-white text-[#1c1c1e] shadow-xs'
                      : labelClass
                  }`}
                >
                  {t.translateTabSaved.replace('{count}', String(historyList.filter((i) => i.favorite).length))}
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {filteredHistory.length === 0 ? (
                <div className={`flex h-full flex-col items-center justify-center px-4 text-center ${tertiaryClass}`}>
                  <p className="text-[12.5px]">
                    {historyFilter === 'favorites'
                      ? t.translateEmptySaved
                      : t.translateEmptyHistory}
                  </p>
                </div>
              ) : (
                filteredHistory.map((item) => {
                  const isActive = currentHistoryItem?.id === item.id;
                  const srcShort = getTranslateLanguageOption(item.sourceLang).shortLabel;
                  const tgtShort = getTranslateLanguageOption(item.targetLang).shortLabel;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleApplyHistory(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleApplyHistory(item);
                        }
                      }}
                      className={`group rounded-xl p-3 transition cursor-pointer ring-1 ${
                        isActive
                          ? systemDark
                            ? 'bg-[#2c2c2e] ring-[#0a84ff]'
                            : 'bg-white ring-[#007aff] shadow-sm'
                          : systemDark
                          ? 'bg-[#2c2c2e]/75 ring-white/[0.06] hover:bg-[#2c2c2e]'
                          : 'bg-white ring-black/[0.05] hover:shadow-xs'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span
                          className="text-[11px] font-semibold tracking-wide"
                          style={{ color: appleBlue }}
                        >
                          {srcShort} → {tgtShort}
                        </span>
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleToggleItemFavorite(item.id)}
                            aria-label="Favorite"
                            className={`rounded-full p-0.5 transition cursor-pointer ${
                              item.favorite
                                ? 'text-[#ff9f0a]'
                                : `${tertiaryClass} opacity-0 group-hover:opacity-100 hover:text-[#ff9f0a]`
                            }`}
                          >
                            <Star className={`h-3.5 w-3.5 ${item.favorite ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHistoryItem(item.id)}
                            aria-label="Delete"
                            className={`rounded-full p-0.5 opacity-0 transition group-hover:opacity-100 cursor-pointer ${tertiaryClass} hover:text-[#ff3b30]`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className={`truncate text-[13px] font-medium ${textPrimary}`}>
                        {item.sourceText}
                      </p>
                      <p className={`mt-0.5 truncate text-[12px] ${labelClass}`}>
                        {item.resultText}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
        </CollapsibleSidebar>

        {/* 右侧主画布 */}
        <div className="flex flex-1 min-w-0 flex-col">
          <header
            className={`flex h-[52px] shrink-0 items-center justify-between gap-2 pr-4 ${
              sidebarOpen ? 'pl-4' : 'pl-[84px]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label={t.translateToggleSidebar}
                  title={t.translateHistoryTitle}
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${headerIconBtnClass}`}
                >
                  <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
                </button>
              )}
            </div>

            <div
              className={`grid w-[280px] sm:w-[360px] grid-cols-[1fr_auto_1fr] items-center gap-1 rounded-full p-1 ${
                systemDark ? 'bg-[#2c2c2e]' : 'bg-[#f2f2f7]'
              }`}
            >
              <MacSelect<TranslateLangCode>
                value={sourceLang}
                onChange={(next) => onUpdate({ sourceLang: next })}
                options={TRANSLATE_LANGUAGES.map((opt) => ({
                  value: opt.code,
                  label: lang === 'zh-CN' || lang === 'zh-TW' ? opt.labelZh : opt.labelEn,
                }))}
                dark={systemDark}
                size="none"
                variant="plain"
                className={`w-full rounded-full px-3 py-1 text-center text-[13px] font-medium ${
                  systemDark
                    ? 'bg-[#3a3a3c] text-white hover:bg-[#48484a]'
                    : 'bg-white text-[#1c1c1e] shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:bg-white'
                }`}
              />
              <button
                type="button"
                onClick={handleSwapLangs}
                aria-label={t.translateSwapLangs}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none hover:opacity-75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/40 cursor-pointer ${
                  swapRotated ? 'rotate-180' : ''
                }`}
                style={{ color: appleBlue }}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
              <MacSelect<TranslateTargetLang>
                value={targetLang}
                onChange={(next) => onUpdate({ targetLang: next })}
                options={TARGET_LANGUAGES.map((opt) => ({
                  value: opt.code,
                  label: lang === 'zh-CN' || lang === 'zh-TW' ? opt.labelZh : opt.labelEn,
                }))}
                dark={systemDark}
                size="none"
                variant="plain"
                className={`w-full rounded-full px-3 py-1 text-center text-[13px] font-semibold ${
                  systemDark
                    ? 'bg-[#3a3a3c] text-[#0a84ff] hover:bg-[#48484a]'
                    : 'bg-white text-[#007aff] shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:bg-white'
                }`}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                requestClose();
                onOpenAiSettings();
              }}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${pillBtnClass}`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.aiSettingsTab}</span>
            </button>
          </header>

        {!aiReady && (
          <div className="px-6 pt-4">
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
                className="rounded-lg bg-[#007aff] px-3 py-1 text-[12px] font-medium text-white hover:bg-[#007aff] transition cursor-pointer"
              >
                {t.translateGoSettings}
              </button>
            </div>
          </div>
        )}

        {/* 全纯白/纯炭黑对称大画布 */}
        <div className="grid flex-1 min-h-0 grid-cols-1 sm:grid-cols-2">
          {/* 原文侧 */}
          <div
            className={`flex flex-col ${
              isFullscreen ? 'p-8 sm:p-10' : 'min-h-[320px] sm:min-h-[420px] p-7 sm:p-8'
            }`}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AppleTranslateIcon className="h-[18px] w-[18px] shrink-0" />
                <span className={`text-[12px] font-medium ${labelClass}`}>
                  {sourceOpt.code === 'auto'
                    ? lang === 'zh-CN' || lang === 'zh-TW'
                      ? sourceOpt.labelZh
                      : sourceOpt.labelEn
                    : t.translateSourceLabel}
                </span>
              </div>
              {sourceText && (
                <button
                  type="button"
                  onClick={() => {
                    setSourceText('');
                    setResultText('');
                    setErrorText('');
                  }}
                  className={`inline-flex items-center gap-1 text-[12px] transition cursor-pointer ${tertiaryClass} hover:opacity-85`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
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
              className={`w-full flex-1 resize-none bg-transparent font-normal leading-[1.6] tracking-[-0.01em] outline-none ${
                isFullscreen ? 'text-[18.5px]' : 'text-[17px]'
              } ${
                systemDark
                  ? 'text-[#f2f2f7] placeholder:text-white/30'
                  : 'text-[#1c1c1e] placeholder:text-black/30'
              }`}
            />

            <div className="flex items-center justify-between gap-2 pt-4">
              <span className={`text-[12px] ${tertiaryClass}`}>
                {sourceText.length > 0 ? `${sourceText.length} · ` : ''}
                {t.translateCtrlEnterHint}
              </span>
              <button
                type="button"
                disabled={!canTranslate}
                onClick={() => void handleTranslate()}
                className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13.5px] font-semibold transition active:scale-[0.97] ${
                  canTranslate
                    ? 'text-white shadow-sm cursor-pointer hover:opacity-92'
                    : systemDark
                    ? 'bg-[#2c2c2e] text-white/30 cursor-default'
                    : 'bg-[#f2f2f7] text-black/30 cursor-default'
                }`}
                style={canTranslate ? { backgroundColor: appleBlue } : undefined}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4 stroke-[2.4]" />
                )}
                <span>{loading ? t.translateTranslating : t.translateButton}</span>
              </button>
            </div>
          </div>

          {/* 译文侧 */}
          <div
            className={`flex flex-col border-t sm:border-t-0 sm:border-l ${
              isFullscreen ? 'p-8 sm:p-10' : 'min-h-[320px] sm:min-h-[420px] p-7 sm:p-8'
            } ${systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'}`}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold" style={{ color: appleBlue }}>
                {targetLabel}
              </span>
              <div className="flex items-center gap-2">
                <span className={`text-[12px] ${tertiaryClass}`}>
                  {aiSettings?.model?.trim() || 'AI'}
                </span>
                {resultText && (
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    aria-label={t.translateSaveAria}
                    className={`rounded-full p-1 transition cursor-pointer ${
                      currentHistoryItem?.favorite
                        ? 'text-[#ff9f0a]'
                        : `${tertiaryClass} hover:text-[#ff9f0a]`
                    }`}
                  >
                    <Star
                      className={`h-4 w-4 ${currentHistoryItem?.favorite ? 'fill-current' : ''}`}
                    />
                  </button>
                )}
              </div>
            </div>

            <div
              className={`flex-1 overflow-y-auto whitespace-pre-wrap break-words font-semibold leading-[1.55] tracking-[-0.015em] select-text ${
                isFullscreen ? 'text-[20px]' : 'text-[18.5px]'
              }`}
            >
              {errorText ? (
                <p className={`text-[14px] font-normal ${systemDark ? 'text-[#ff6961]' : 'text-[#ff3b30]'}`}>
                  {errorText}
                </p>
              ) : (
                <p className={resultText ? textPrimary : `font-normal ${tertiaryClass}`}>
                  {resultText || t.translateResultPlaceholder}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end pt-4">
              <button
                type="button"
                disabled={!resultText}
                onClick={() => void handleCopy()}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition active:scale-[0.97] ${
                  resultText
                    ? `${pillBtnClass} cursor-pointer`
                    : systemDark
                    ? 'bg-[#2c2c2e] text-white/25 cursor-default'
                    : 'bg-[#f2f2f7] text-black/25 cursor-default'
                }`}
              >
                {copied ? <Check className="h-4 w-4 text-[#34c759]" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? t.translateCopied : t.translateCopy}</span>
              </button>
            </div>
          </div>
        </div>
        </div>
          </div>
        </div>
      </div>
    </div>
  );
};
