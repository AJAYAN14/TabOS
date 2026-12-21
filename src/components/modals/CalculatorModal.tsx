import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Delete,
  PanelLeft,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  CalculatorAngleUnit,
  CalculatorHistoryItem,
  CalculatorMode,
  CalculatorWidgetData,
  UnitCategory,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  convertUnit,
  evaluateExpression,
  formatCalcNumber,
  UNIT_DEFINITIONS,
} from '../../engine/calculator';
import {
  fetchCurrencyRates,
  getFallbackRates,
  SUPPORTED_CURRENCIES,
} from '../../platform/currency';
import { MacSegmentedControl, Modal } from '../ui/Modal';
import { MacSelect } from '../ui/MacPickers';
import { AppleCalculatorIcon } from '../widgets/CalculatorWidget';

interface CalculatorModalProps {
  open: boolean;
  data: CalculatorWidgetData | null;
  onUpdate: (patch: Partial<CalculatorWidgetData>) => void;
  onClose: () => void;
}

const STANDARD_KEYS = [
  ['AC', '±', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '.', '⌫', '='],
];

const SCIENTIFIC_KEYS = [
  ['(', ')', 'x²', 'x³'],
  ['xʸ', '√', '1/x', 'x!'],
  ['sin', 'cos', 'tan', 'ln'],
  ['asin', 'acos', 'atan', 'log'],
  ['π', 'e', 'abs', 'mod'],
];

const CONVERTER_QUICK_AMOUNTS = ['1', '100', '500', '1000', '10000'];

export const CalculatorModal: React.FC<CalculatorModalProps> = ({
  open,
  data,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();

  const [expr, setExpr] = useState('0');
  const [subExpr, setSubExpr] = useState('');
  const [evaluated, setEvaluated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [convInput, setConvInput] = useState('100');
  const [unitCat, setUnitCat] = useState<UnitCategory>(data?.unitCategory ?? 'length');
  const [fromUnit, setFromUnit] = useState(
    UNIT_DEFINITIONS[data?.unitCategory ?? 'length'][0].id
  );
  const [toUnit, setToUnit] = useState(
    UNIT_DEFINITIONS[data?.unitCategory ?? 'length'][1]?.id ??
      UNIT_DEFINITIONS[data?.unitCategory ?? 'length'][0].id
  );

  const [baseCur, setBaseCur] = useState(data?.baseCurrency || 'USD');
  const [targetCur, setTargetCur] = useState(data?.targetCurrency || 'CNY');
  const [ratesMap, setRatesMap] = useState<Record<string, number>>(() =>
    getFallbackRates(data?.baseCurrency || 'USD')
  );
  const [isOfflineRate, setIsOfflineRate] = useState(true);
  const [refreshingRates, setRefreshingRates] = useState(false);
  const [swapRotated, setSwapRotated] = useState(false);

  const copyTimerRef = useRef<number | null>(null);

  const mode: CalculatorMode = data?.mode ?? 'calc';
  const isScientific = Boolean(data?.scientific);
  const angleUnit: CalculatorAngleUnit = data?.angleUnit ?? 'deg';
  const historyList = useMemo(() => data?.history ?? [], [data?.history]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    if (data.unitCategory && data.unitCategory !== unitCat) {
      const defs = UNIT_DEFINITIONS[data.unitCategory];
      setUnitCat(data.unitCategory);
      setFromUnit(defs[0].id);
      setToUnit(defs[1]?.id ?? defs[0].id);
    }
  }, [data, unitCat]);

  useEffect(() => {
    if (!data) return;
    if (data.baseCurrency && data.baseCurrency !== baseCur) {
      setBaseCur(data.baseCurrency);
    }
    if (data.targetCurrency && data.targetCurrency !== targetCur) {
      setTargetCur(data.targetCurrency);
    }
  }, [data, baseCur, targetCur]);

  const loadRates = useCallback(async (base: string) => {
    setRefreshingRates(true);
    const res = await fetchCurrencyRates(base);
    setRatesMap(res.rates);
    setIsOfflineRate(res.isOfflineFallback);
    setRefreshingRates(false);
  }, []);

  useEffect(() => {
    if (!open || mode !== 'currency') return;
    void loadRates(baseCur);
  }, [open, mode, baseCur, loadRates]);

  const appendHistory = useCallback(
    (expression: string, result: string, historyMode: CalculatorMode) => {
      const latest = historyList[0];
      if (latest && latest.expression === expression && latest.result === result) return;
      const item: CalculatorHistoryItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        expression,
        result,
        mode: historyMode,
        createdAt: Date.now(),
      };
      onUpdate({ history: [item, ...historyList].slice(0, 50) });
    },
    [historyList, onUpdate]
  );

  const evaluateCurrent = useCallback(
    (targetExpr?: string) => {
      const source = targetExpr ?? expr;
      const res = evaluateExpression(source, { angleUnit });
      if (res !== null) {
        const formatted = formatCalcNumber(res);
        setSubExpr(`${source} =`);
        setExpr(formatted);
        setEvaluated(true);
        appendHistory(source, formatted, 'calc');
      } else {
        setSubExpr(source);
        setExpr('Error');
        setEvaluated(true);
      }
    },
    [angleUnit, appendHistory, expr]
  );

  const pressKey = useCallback(
    (key: string) => {
      if (key === 'AC') {
        setExpr('0');
        setSubExpr('');
        setEvaluated(false);
        return;
      }
      if (key === '⌫') {
        setExpr((prev) => (prev.length <= 1 || prev === 'Error' ? '0' : prev.slice(0, -1)));
        setEvaluated(false);
        return;
      }
      if (key === '=') {
        evaluateCurrent();
        return;
      }
      if (key === '±') {
        setExpr((prev) => {
          if (prev === '0' || prev === 'Error') return prev;
          if (/^-?\d*\.?\d+$/.test(prev)) {
            return prev.startsWith('-') ? prev.slice(1) : `-${prev}`;
          }
          return prev.startsWith('-(') && prev.endsWith(')')
            ? prev.slice(2, -1)
            : `-(${prev})`;
        });
        setEvaluated(false);
        return;
      }
      if (key === '%') {
        const val = evaluateExpression(expr, { angleUnit });
        if (val !== null) {
          const next = formatCalcNumber(val / 100);
          setSubExpr(`${expr}% =`);
          setExpr(next);
          setEvaluated(true);
        }
        return;
      }
      if (key === 'x²' || key === 'x³' || key === '1/x') {
        const current = expr === 'Error' ? '0' : expr;
        const nextExpr =
          key === 'x²'
            ? `(${current})^2`
            : key === 'x³'
            ? `(${current})^3`
            : `1÷(${current})`;
        evaluateCurrent(nextExpr);
        return;
      }
      if (key === 'x!') {
        const current = expr === 'Error' ? '0' : expr;
        const target = /^\d+$/.test(current) ? `${current}!` : `(${current})!`;
        evaluateCurrent(target);
        return;
      }

      const funcTokens: Record<string, string> = {
        sin: 'sin(',
        cos: 'cos(',
        tan: 'tan(',
        asin: 'asin(',
        acos: 'acos(',
        atan: 'atan(',
        ln: 'ln(',
        log: 'log(',
        sqrt: 'sqrt(',
        '√': 'sqrt(',
        abs: 'abs(',
      };

      let token = key;
      if (key === 'xʸ') token = '^';
      else if (key === 'mod') token = '%';
      else if (funcTokens[key]) token = funcTokens[key];

      const isBinaryOp = ['+', '-', '×', '÷', '^', '%'].includes(token);
      setExpr((prev) => {
        const current = prev === 'Error' ? '0' : prev;
        if (evaluated && !isBinaryOp && token !== '.') {
          setEvaluated(false);
          setSubExpr('');
          return token;
        }
        setEvaluated(false);
        if (current === '0' && !isBinaryOp && token !== '.') {
          return token;
        }
        return current + token;
      });
    },
    [angleUnit, evaluateCurrent, evaluated, expr]
  );

  useEffect(() => {
    if (!open || mode !== 'calc') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key;
      if (/^[0-9.()^]$/.test(k)) {
        e.preventDefault();
        pressKey(k);
        return;
      }
      if (k === '+' || k === '-') {
        e.preventDefault();
        pressKey(k);
        return;
      }
      if (k === '*') {
        e.preventDefault();
        pressKey('×');
        return;
      }
      if (k === '/') {
        e.preventDefault();
        pressKey('÷');
        return;
      }
      if (k === '%') {
        e.preventDefault();
        pressKey('%');
        return;
      }
      if (k === 'Enter' || k === '=') {
        e.preventDefault();
        pressKey('=');
        return;
      }
      if (k === 'Backspace') {
        e.preventDefault();
        pressKey('⌫');
        return;
      }
      if (k === 'Escape' || k === 'Delete') {
        e.preventDefault();
        pressKey('AC');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, mode, pressKey]);

  if (!open || !data) return null;

  const handleCopy = async () => {
    const textToCopy =
      mode === 'calc' ? expr : mode === 'unit' ? unitOutput : curOutput;
    if (!textToCopy || textToCopy === 'Error') return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // 忽略剪贴板受限环境异常
    }
  };

  const handleUnitCatChange = (nextCat: UnitCategory) => {
    setUnitCat(nextCat);
    const defs = UNIT_DEFINITIONS[nextCat];
    setFromUnit(defs[0].id);
    setToUnit(defs[1]?.id ?? defs[0].id);
    onUpdate({ unitCategory: nextCat });
  };

  const handleApplyHistory = (item: CalculatorHistoryItem) => {
    onUpdate({ mode: 'calc' });
    setSubExpr(`${item.expression} =`);
    setExpr(item.result);
    setEvaluated(true);
  };

  const handleDeleteHistoryItem = (id: string) => {
    onUpdate({ history: historyList.filter((item) => item.id !== id) });
  };

  const handleClearHistory = () => {
    onUpdate({ history: [] });
  };

  const numericConv = Number(convInput);
  const unitOutput = Number.isFinite(numericConv)
    ? formatCalcNumber(convertUnit(numericConv, unitCat, fromUnit, toUnit))
    : '0';
  const curRate = ratesMap[targetCur] ?? 1;
  const curOutput = Number.isFinite(numericConv)
    ? formatCalcNumber(numericConv * curRate)
    : '0';

  const appleBlue = systemDark ? '#0a84ff' : '#007aff';
  const textPrimary = systemDark ? 'text-[#f5f5f7]' : 'text-[#1d1d1f]';
  const labelClass = systemDark ? 'text-[#98989d]' : 'text-[#6e6e73]';
  const cardBgClass = systemDark
    ? 'bg-white/[0.06] border border-white/[0.08]'
    : 'bg-[#f5f5f7] border border-black/[0.05]';
  const pillBtnClass = systemDark
    ? 'bg-[#2c2c2e] text-[#f5f5f7] hover:bg-[#3a3a3c]'
    : 'bg-[#f2f2f7] text-[#1d1d1f] hover:bg-[#e5e5ea]';

  const maxWidthClass = isFullscreen
    ? 'max-w-[96vw]'
    : isScientific && mode === 'calc'
    ? sidebarOpen
      ? 'max-w-[980px]'
      : 'max-w-[740px]'
    : sidebarOpen
    ? 'max-w-[780px]'
    : 'max-w-[500px]';

  const displayFontSizeClass =
    expr.length > 16
      ? 'text-[28px] sm:text-[32px]'
      : expr.length > 11
      ? 'text-[36px] sm:text-[42px]'
      : 'text-[44px] sm:text-[52px]';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.calculatorWidget}
      maxWidthClass={maxWidthClass}
      bodyClassName="p-0 flex flex-1 min-h-0 flex-col overflow-hidden"
      allowFullscreen
      onFullscreenChange={setIsFullscreen}
      headerLeftExtra={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-label={t.calculatorHistory}
            title={t.calculatorHistory}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
              sidebarOpen
                ? systemDark
                  ? 'bg-white/15 text-white'
                  : 'bg-black/[0.08] text-[#1d1d1f]'
                : systemDark
                ? 'text-white/60 hover:bg-white/10 hover:text-white'
                : 'text-[#6e6e73] hover:bg-black/[0.05] hover:text-[#1d1d1f]'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <AppleCalculatorIcon className="h-5 w-5 rounded-[5px]" />
          <span className={`hidden sm:inline text-[13px] font-semibold ${textPrimary}`}>
            {t.calculatorWidget}
          </span>
        </div>
      }
      headerCenter={
        <MacSegmentedControl<CalculatorMode>
          value={mode}
          onChange={(next) => onUpdate({ mode: next })}
          dark={systemDark}
          className="w-[210px] sm:w-[240px]"
          options={[
            { id: 'calc', label: t.calculatorModeCalc },
            { id: 'unit', label: t.calculatorModeUnit },
            { id: 'currency', label: t.calculatorModeCurrency },
          ]}
        />
      }
      headerRight={
        mode === 'calc' ? (
          <div className="flex items-center gap-1.5">
            {isScientific && (
              <button
                type="button"
                onClick={() =>
                  onUpdate({ angleUnit: angleUnit === 'deg' ? 'rad' : 'deg' })
                }
                className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition cursor-pointer ${pillBtnClass}`}
              >
                {angleUnit.toUpperCase()}
              </button>
            )}
            <button
              type="button"
              onClick={() => onUpdate({ scientific: !isScientific })}
              className={`rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                isScientific
                  ? 'bg-[#ff9500] text-white'
                  : pillBtnClass
              }`}
            >
              {isScientific ? t.calculatorScientific : t.calculatorStandard}
            </button>
          </div>
        ) : mode === 'currency' ? (
          <button
            type="button"
            onClick={() => void loadRates(baseCur)}
            disabled={refreshingRates}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${pillBtnClass}`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
            <span>{t.calculatorRefreshRate}</span>
          </button>
        ) : null
      }
    >
      <div className="flex flex-1 min-h-0 flex-row overflow-hidden">
        {/* 左侧可折叠历史记录侧边栏 */}
        <aside
          aria-hidden={!sidebarOpen}
          className={`shrink-0 overflow-hidden transition-[width,opacity,border-color] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            sidebarOpen
              ? `w-[240px] sm:w-[260px] opacity-100 border-r ${
                  systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                }`
              : 'w-0 opacity-0 border-r-0 pointer-events-none'
          } ${systemDark ? 'bg-[#242426]' : 'bg-[#f7f7f9]'}`}
        >
          <div
            className={`flex h-full w-[240px] sm:w-[260px] flex-col transition-transform duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              sidebarOpen ? 'translate-x-0' : '-translate-x-3'
            }`}
          >
            <div
              className={`flex items-center justify-between px-4 py-3 border-b ${
                systemDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
              }`}
            >
              <span className={`text-[13px] font-semibold ${textPrimary}`}>
                {t.calculatorHistory} ({historyList.length})
              </span>
              {historyList.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className={`text-[12px] transition cursor-pointer ${labelClass} hover:opacity-80`}
                >
                  {t.calculatorClearHistory}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {historyList.length === 0 ? (
                <div className={`py-10 text-center text-[12.5px] ${labelClass}`}>
                  {t.calculatorHistoryEmpty}
                </div>
              ) : (
                historyList.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleApplyHistory(item)}
                    className={`group relative rounded-xl px-3 py-2.5 transition cursor-pointer ${
                      systemDark
                        ? 'hover:bg-white/[0.08]'
                        : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <div className={`truncate pr-6 text-right text-[12px] tabular-nums ${labelClass}`}>
                      {item.expression} =
                    </div>
                    <div className={`truncate text-right text-[16px] font-semibold tabular-nums ${textPrimary}`}>
                      {item.result}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteHistoryItem(item.id);
                      }}
                      aria-label={t.delete}
                      className={`absolute top-2 left-2 hidden h-6 w-6 items-center justify-center rounded-md group-hover:flex cursor-pointer ${
                        systemDark
                          ? 'text-white/50 hover:bg-white/10 hover:text-white'
                          : 'text-[#8e8e93] hover:bg-black/8 hover:text-[#1d1d1f]'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>

        {/* 主工作区 */}
        <div className="flex flex-1 min-w-0 flex-col justify-between p-5 gap-4 overflow-y-auto">
          {mode === 'calc' ? (
            <>
              {/* 双行数字显示屏 */}
              <div className={`relative rounded-2xl px-5 py-4 ${cardBgClass}`}>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleCopy}
                    title={t.calculatorCopyResult}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                      systemDark
                        ? 'bg-white/10 text-white/75 hover:bg-white/16 hover:text-white'
                        : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.09] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#34c759]" />
                        <span className="text-[#34c759]">{t.calculatorCopied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{t.calculatorCopyResult}</span>
                      </>
                    )}
                  </button>
                  <div className={`min-h-[20px] truncate text-right text-[14px] tabular-nums ${labelClass}`}>
                    {subExpr || ' '}
                  </div>
                </div>
                <div
                  className={`mt-1 truncate text-right font-semibold leading-tight tracking-tight tabular-nums ${displayFontSizeClass} ${textPrimary}`}
                >
                  {expr}
                </div>
              </div>

              {/* 键盘矩阵 */}
              <div
                className={`grid gap-2.5 flex-1 min-h-[280px] ${
                  isScientific ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {isScientific && (
                  <div className="grid grid-cols-4 grid-rows-5 gap-2">
                    {SCIENTIFIC_KEYS.flat().map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => pressKey(key)}
                        className={`flex items-center justify-center rounded-2xl text-[14px] font-medium transition active:scale-95 cursor-pointer ${
                          systemDark
                            ? 'bg-white/[0.09] text-white/90 hover:bg-white/[0.15]'
                            : 'bg-black/[0.055] text-[#1d1d1f] hover:bg-black/[0.09]'
                        }`}
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-4 grid-rows-5 gap-2">
                  {STANDARD_KEYS.flat().map((key) => {
                    const isOrange = ['+', '-', '×', '÷', '='].includes(key);
                    const isUtility = ['AC', '±', '%'].includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => pressKey(key)}
                        className={`flex items-center justify-center rounded-2xl text-[18px] font-semibold transition active:scale-95 cursor-pointer ${
                          isOrange
                            ? 'bg-[#ff9500] text-white hover:brightness-105 shadow-xs'
                            : isUtility
                            ? systemDark
                              ? 'bg-white/22 text-white hover:bg-white/28'
                              : 'bg-black/[0.12] text-[#1d1d1f] hover:bg-black/[0.16]'
                            : systemDark
                            ? 'bg-white/11 text-white hover:bg-white/17'
                            : 'bg-black/[0.05] text-[#1d1d1f] hover:bg-black/[0.09]'
                        }`}
                      >
                        {key === '⌫' ? <Delete className="h-5 w-5" /> : key}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={`text-center text-[11.5px] ${labelClass}`}>
                {t.calculatorKeyboardTip}
              </div>
            </>
          ) : mode === 'unit' ? (
            <div className="flex flex-1 flex-col justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'length', label: t.unitLength },
                    { id: 'weight', label: t.unitWeight },
                    { id: 'temp', label: t.unitTemp },
                    { id: 'storage', label: t.unitStorage },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleUnitCatChange(c.id)}
                    className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                      unitCat === c.id
                        ? 'text-white shadow-xs'
                        : systemDark
                        ? 'bg-white/10 text-white/75 hover:bg-white/16'
                        : 'bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.09]'
                    }`}
                    style={unitCat === c.id ? { backgroundColor: appleBlue } : undefined}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className={`rounded-2xl p-4 ${cardBgClass}`}>
                  <MacSelect
                    value={fromUnit}
                    onChange={setFromUnit}
                    options={UNIT_DEFINITIONS[unitCat].map((u) => ({
                      value: u.id,
                      label: lang === 'zh-CN' ? u.labelZh : u.labelEn,
                    }))}
                    dark={systemDark}
                    size="none"
                    variant="plain"
                    className="w-full text-[13px] font-semibold"
                  />
                  <input
                    type="number"
                    value={convInput}
                    onChange={(e) => setConvInput(e.target.value)}
                    className={`mt-3 w-full bg-transparent text-[32px] font-semibold tabular-nums outline-none ${textPrimary}`}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSwapRotated((prev) => !prev);
                    setFromUnit(toUnit);
                    setToUnit(fromUnit);
                  }}
                  aria-label="Swap"
                  className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer ${
                    swapRotated ? 'rotate-180' : ''
                  }`}
                  style={{ backgroundColor: `${appleBlue}1f`, color: appleBlue }}
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </button>

                <div className={`rounded-2xl p-4 ${cardBgClass}`}>
                  <MacSelect
                    value={toUnit}
                    onChange={setToUnit}
                    options={UNIT_DEFINITIONS[unitCat].map((u) => ({
                      value: u.id,
                      label: lang === 'zh-CN' ? u.labelZh : u.labelEn,
                    }))}
                    dark={systemDark}
                    size="none"
                    variant="plain"
                    className="w-full text-[13px] font-semibold"
                  />
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div
                      className="truncate text-[32px] font-semibold tabular-nums"
                      style={{ color: appleBlue }}
                    >
                      {unitOutput}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className={`shrink-0 rounded-full p-2 transition cursor-pointer ${pillBtnClass}`}
                      title={t.calculatorCopyResult}
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-[#34c759]" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {CONVERTER_QUICK_AMOUNTS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setConvInput(val)}
                    className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium tabular-nums transition cursor-pointer ${pillBtnClass}`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className={`rounded-2xl p-4 ${cardBgClass}`}>
                  <MacSelect
                    value={baseCur}
                    onChange={(next) => {
                      setBaseCur(next);
                      onUpdate({ baseCurrency: next });
                    }}
                    options={SUPPORTED_CURRENCIES.map((c) => ({
                      value: c.code,
                      label: lang === 'zh-CN' ? `${c.code} ${c.nameZh}` : `${c.code} ${c.nameEn}`,
                    }))}
                    dark={systemDark}
                    size="none"
                    variant="plain"
                    className="w-full text-[13.5px] font-semibold"
                  />
                  <input
                    type="number"
                    value={convInput}
                    onChange={(e) => setConvInput(e.target.value)}
                    className={`mt-3 w-full bg-transparent text-[32px] font-semibold tabular-nums outline-none ${textPrimary}`}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSwapRotated((prev) => !prev);
                    setBaseCur(targetCur);
                    setTargetCur(baseCur);
                    onUpdate({ baseCurrency: targetCur, targetCurrency: baseCur });
                  }}
                  aria-label="Swap"
                  className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#34c759]/15 text-[#34c759] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer ${
                    swapRotated ? 'rotate-180' : ''
                  }`}
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </button>

                <div className={`rounded-2xl p-4 ${cardBgClass}`}>
                  <MacSelect
                    value={targetCur}
                    onChange={(next) => {
                      setTargetCur(next);
                      onUpdate({ targetCurrency: next });
                    }}
                    options={SUPPORTED_CURRENCIES.map((c) => ({
                      value: c.code,
                      label: lang === 'zh-CN' ? `${c.code} ${c.nameZh}` : `${c.code} ${c.nameEn}`,
                    }))}
                    dark={systemDark}
                    size="none"
                    variant="plain"
                    className="w-full text-[13.5px] font-semibold"
                  />
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="truncate text-[32px] font-semibold text-[#34c759] tabular-nums">
                      {curOutput}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className={`shrink-0 rounded-full p-2 transition cursor-pointer ${pillBtnClass}`}
                      title={t.calculatorCopyResult}
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-[#34c759]" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {CONVERTER_QUICK_AMOUNTS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setConvInput(val)}
                      className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium tabular-nums transition cursor-pointer ${pillBtnClass}`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 text-[12px]">
                  <span className={labelClass}>
                    1 {baseCur} ≈ {formatCalcNumber(curRate)} {targetCur}
                  </span>
                  {isOfflineRate && (
                    <span className="text-[#ff9500]">{t.calculatorOfflineRateTip}</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
