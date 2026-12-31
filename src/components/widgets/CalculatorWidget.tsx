import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowUpRight, Delete } from 'lucide-react';
import type {
  CalculatorHistoryItem,
  CalculatorMode,
  CalculatorWidgetData,
  UnitCategory,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { MacSelect } from '../ui/MacPickers';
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
import {
  getWidgetSurfaceStyle,
  MAC_BLUE,
  MAC_BLUE_DARK,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface CalculatorWidgetProps {
  data: CalculatorWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<CalculatorWidgetData>) => void;
  onOpenModal?: () => void;
}

/**
 * 仿 Apple 原生计算器图标：深空灰底座 + 显示屏与圆润橙色运算键
 */
export const AppleCalculatorIcon: React.FC<{ className?: string }> = ({
  className = 'h-6 w-6',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `apple-calc-bg-${uid}`;
  const orangeId = `apple-calc-orange-${uid}`;

  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3a3a3d" />
          <stop offset="100%" stopColor="#1c1c1e" />
        </linearGradient>
        <linearGradient id={orangeId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffaa2b" />
          <stop offset="100%" stopColor="#ff9500" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${bgId})`} />
      <rect x="5" y="4.8" width="22" height="5.6" rx="1.6" fill="#2c2c2e" />
      <rect x="18" y="6.8" width="7" height="1.6" rx="0.8" fill="#ffffff" fillOpacity="0.85" />
      <circle cx="7.4" cy="14" r="2" fill="#8e8e93" fillOpacity="0.55" />
      <circle cx="13" cy="14" r="2" fill="#8e8e93" fillOpacity="0.55" />
      <circle cx="18.6" cy="14" r="2" fill="#8e8e93" fillOpacity="0.55" />
      <circle cx="24.4" cy="14" r="2" fill={`url(#${orangeId})`} />
      <circle cx="7.4" cy="19.5" r="2" fill="#636366" />
      <circle cx="13" cy="19.5" r="2" fill="#636366" />
      <circle cx="18.6" cy="19.5" r="2" fill="#636366" />
      <circle cx="24.4" cy="19.5" r="2" fill={`url(#${orangeId})`} />
      <rect x="5.4" y="23" width="9.6" height="4" rx="2" fill="#636366" />
      <circle cx="18.6" cy="25" r="2" fill="#636366" />
      <circle cx="24.4" cy="25" r="2" fill={`url(#${orangeId})`} />
    </svg>
  );
};

const CALC_KEYS = [
  ['AC', '%', '÷', '⌫'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['00', '0', '.', '='],
];

export const CalculatorWidget: React.FC<CalculatorWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 2,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const surface = useWidgetSurface();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [expr, setExpr] = useState('0');
  const [subExpr, setSubExpr] = useState('');
  const [evaluated, setEvaluated] = useState(false);

  const [inputVal, setInputVal] = useState('100');
  const [unitCat, setUnitCat] = useState<UnitCategory>(data.unitCategory ?? 'length');
  const [fromUnit, setFromUnit] = useState(UNIT_DEFINITIONS[data.unitCategory ?? 'length'][0].id);
  const [toUnit, setToUnit] = useState(
    UNIT_DEFINITIONS[data.unitCategory ?? 'length'][1]?.id ??
      UNIT_DEFINITIONS[data.unitCategory ?? 'length'][0].id
  );

  const [baseCur, setBaseCur] = useState(data.baseCurrency || 'USD');
  const [targetCur, setTargetCur] = useState(data.targetCurrency || 'CNY');
  const [ratesMap, setRatesMap] = useState<Record<string, number>>(() =>
    getFallbackRates(data.baseCurrency || 'USD')
  );
  const [isOfflineRate, setIsOfflineRate] = useState(true);
  const [swapRotated, setSwapRotated] = useState(false);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const pressedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pressedTimerRef.current !== null) window.clearTimeout(pressedTimerRef.current);
    };
  }, []);

  const mode: CalculatorMode = data.mode ?? 'calc';
  const isDark = surface.isDark;
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  useEffect(() => {
    if (data.unitCategory && data.unitCategory !== unitCat) {
      const defs = UNIT_DEFINITIONS[data.unitCategory];
      setUnitCat(data.unitCategory);
      setFromUnit(defs[0].id);
      setToUnit(defs[1]?.id ?? defs[0].id);
    }
  }, [data.unitCategory, unitCat]);

  useEffect(() => {
    if (data.baseCurrency && data.baseCurrency !== baseCur) {
      setBaseCur(data.baseCurrency);
    }
    if (data.targetCurrency && data.targetCurrency !== targetCur) {
      setTargetCur(data.targetCurrency);
    }
  }, [data.baseCurrency, data.targetCurrency, baseCur, targetCur]);

  useEffect(() => {
    if (mode !== 'currency' || preview) return;
    let cancelled = false;
    fetchCurrencyRates(baseCur).then((res) => {
      if (cancelled) return;
      setRatesMap(res.rates);
      setIsOfflineRate(res.isOfflineFallback);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, baseCur, preview]);

  const appendHistory = useCallback(
    (expression: string, result: string, historyMode: CalculatorMode) => {
      if (preview || !onUpdate) return;
      const prevList = data.history ?? [];
      const latest = prevList[0];
      if (latest && latest.expression === expression && latest.result === result) return;
      const item: CalculatorHistoryItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        expression,
        result,
        mode: historyMode,
        createdAt: Date.now(),
      };
      onUpdate({ history: [item, ...prevList].slice(0, 50) });
    },
    [data.history, onUpdate, preview]
  );

  const handleUnitCatChange = (nextCat: UnitCategory) => {
    setUnitCat(nextCat);
    const defs = UNIT_DEFINITIONS[nextCat];
    setFromUnit(defs[0].id);
    setToUnit(defs[1]?.id ?? defs[0].id);
    if (!preview) onUpdate?.({ unitCategory: nextCat });
  };

  const pressKey = useCallback(
    (key: string) => {
      setPressedKey(key);
      if (pressedTimerRef.current !== null) window.clearTimeout(pressedTimerRef.current);
      pressedTimerRef.current = window.setTimeout(() => setPressedKey(null), 110);

      if (key === 'AC' || key === 'C') {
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
        const res = evaluateExpression(expr, { angleUnit: data.angleUnit ?? 'deg' });
        if (res !== null) {
          const formatted = formatCalcNumber(res);
          setSubExpr(`${expr} =`);
          setExpr(formatted);
          setEvaluated(true);
          appendHistory(expr, formatted, 'calc');
        } else {
          setSubExpr(expr);
          setExpr('Error');
          setEvaluated(true);
        }
        return;
      }
      if (key === '%') {
        const val = evaluateExpression(expr, { angleUnit: data.angleUnit ?? 'deg' });
        if (val !== null) {
          const next = formatCalcNumber(val / 100);
          setSubExpr(`${expr}% =`);
          setExpr(next);
          setEvaluated(true);
        }
        return;
      }

      const isOp = ['+', '-', '×', '÷', '^'].includes(key);
      setExpr((prev) => {
        const current = prev === 'Error' ? '0' : prev;
        if (evaluated && !isOp && key !== '.') {
          setEvaluated(false);
          setSubExpr('');
          return key === '00' ? '0' : key;
        }
        setEvaluated(false);
        if (current === '0' && !isOp && key !== '.') return key === '00' ? '0' : key;
        return current + key;
      });
    },
    [appendHistory, data.angleUnit, evaluated, expr]
  );

  const handleWidgetKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (preview || mode !== 'calc' || is1x1) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const k = e.key;
    if (/^[0-9.()^]$/.test(k) || k === '+' || k === '-' || k === '%') {
      e.preventDefault();
      e.stopPropagation();
      pressKey(k);
      return;
    }
    if (k === '*') {
      e.preventDefault();
      e.stopPropagation();
      pressKey('×');
      return;
    }
    if (k === '/') {
      e.preventDefault();
      e.stopPropagation();
      pressKey('÷');
      return;
    }
    if (k === 'Enter' || k === '=') {
      e.preventDefault();
      e.stopPropagation();
      pressKey('=');
      return;
    }
    if (k === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      pressKey('⌫');
      return;
    }
    if (k === 'Escape' || k === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      pressKey('AC');
    }
  };

  const switchMode = (next: CalculatorMode) => {
    if (!preview) onUpdate?.({ mode: next });
  };

  const handleOpen = () => {
    if (preview) return;
    onOpenModal?.();
  };

  const focusWidget = () => {
    if (!preview) rootRef.current?.focus({ preventScroll: true });
  };

  const surfaceStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
  };

  const numericInput = Number(inputVal);
  const unitOutput = Number.isFinite(numericInput)
    ? formatCalcNumber(convertUnit(numericInput, unitCat, fromUnit, toUnit))
    : '0';
  const curRate = ratesMap[targetCur] ?? 1;
  const curOutput = Number.isFinite(numericInput)
    ? formatCalcNumber(numericInput * curRate)
    : '0';

  const appleBlue = isDark ? MAC_BLUE_DARK : MAC_BLUE;
  const accentRed = isDark ? '#ff453a' : '#ff3b30';
  const opTextColor = isDark ? '#ff5e54' : '#ff3b30';
  const textPrimary = isDark ? 'text-white/95' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/60' : 'text-[#5c5f66]';
  const cardBgClass = isDark ? 'bg-white/[0.08]' : 'bg-[#f4f4f6]';
  const latestHistory = data.history?.[0];

  if (is1x1) {
    return (
      <div
        onClick={handleOpen}
        style={surfaceStyle}
        className={`h-full w-full overflow-hidden select-none ${
          preview ? '' : 'cursor-pointer'
        } ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
      >
        <div className="flex h-full w-full flex-col justify-between p-[10cqh]">
          <div className="flex items-start justify-between">
            <AppleCalculatorIcon className="h-[34cqh] w-[34cqh] rounded-[8cqh] shadow-xs" />
            <span
              className={`flex h-[18cqh] w-[18cqh] items-center justify-center rounded-full ${
                isDark ? 'bg-white/10 text-white/65' : 'bg-black/[0.05] text-[#6c6c70]'
              }`}
            >
              <ArrowUpRight className="h-[10cqh] w-[10cqh]" />
            </span>
          </div>

          <div className="min-w-0">
            <div className={`truncate text-[9.5cqh] font-medium ${textSecondary}`}>
              {latestHistory ? latestHistory.expression : t.calculatorWidget}
            </div>
            <div className="truncate text-[17cqh] font-semibold leading-tight tracking-tight tabular-nums">
              {latestHistory ? latestHistory.result : mode === 'currency' ? curOutput : '0'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (is2x1) {
    return (
      <div
        ref={rootRef}
        tabIndex={preview ? undefined : 0}
        onKeyDown={handleWidgetKeyDown}
        onClick={handleOpen}
        style={surfaceStyle}
        className={`h-full w-full overflow-hidden select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b30]/55 ${
          preview ? '' : 'cursor-pointer'
        } ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
      >
        <div className="flex h-full w-full items-center justify-between gap-[4cqw] px-[6cqw] py-[10cqh]">
          <div className="flex min-w-0 items-center gap-[3.5cqw]">
            <AppleCalculatorIcon className="h-[48cqh] w-[48cqh] shrink-0 rounded-[11cqh] shadow-xs" />
            <div className="min-w-0">
              <div className={`truncate text-[12cqh] font-medium whitespace-nowrap ${textSecondary}`}>
                {mode === 'currency'
                  ? `${baseCur} → ${targetCur}`
                  : mode === 'unit'
                  ? `${fromUnit} → ${toUnit}`
                  : subExpr || t.calculatorWidget}
              </div>
              <div className="truncate text-[26cqh] font-semibold leading-tight tracking-tight tabular-nums">
                {mode === 'currency'
                  ? curOutput
                  : mode === 'unit'
                  ? unitOutput
                  : expr !== '0'
                  ? expr
                  : latestHistory?.result ?? '0'}
              </div>
            </div>
          </div>

          {!preview && onOpenModal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpen();
              }}
              aria-label={t.calculatorWidget}
              className={`flex h-[32cqh] w-[32cqh] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                isDark
                  ? 'bg-white/10 text-white/75 hover:bg-white/18 hover:text-white'
                  : 'bg-black/[0.06] text-[#6c6c70] hover:bg-black/10 hover:text-[#1c1c1e]'
              }`}
            >
              <ArrowUpRight className="h-[16cqh] w-[16cqh]" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      tabIndex={preview ? undefined : 0}
      onKeyDown={handleWidgetKeyDown}
      onClick={focusWidget}
      style={surfaceStyle}
      className={`h-full w-full overflow-hidden select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b30]/55 ${MAC_WIDGET_RADIUS_CLASS} ${textPrimary}`}
    >
      <div className="flex h-full w-full flex-col justify-between gap-[1.8cqh] p-[4.5cqh]">
        {/* 顶部栏：极简模式胶囊 + 展开窗口按钮 */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex shrink-0 items-center justify-between gap-[2cqw]"
        >
          <div
            className={`inline-flex shrink-0 items-center rounded-full p-[0.9cqh] ${
              isDark ? 'bg-white/10' : 'bg-black/[0.06]'
            }`}
          >
            {(
              [
                { id: 'calc', label: t.calculatorModeCalc },
                { id: 'unit', label: t.calculatorModeUnit },
                { id: 'currency', label: t.calculatorModeCurrency },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  focusWidget();
                  switchMode(tab.id);
                }}
                className={`whitespace-nowrap rounded-full px-[3.2cqw] py-[0.9cqh] text-[4.1cqh] font-medium transition motion-reduce:transition-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b30]/50 ${
                  mode === tab.id
                    ? 'text-white'
                    : isDark
                    ? 'text-white/70 hover:text-white'
                    : 'text-[#5c5f66] hover:text-[#1c1c1e]'
                }`}
                style={mode === tab.id ? { backgroundColor: accentRed } : undefined}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {!preview && onOpenModal && (
            <button
              type="button"
              onClick={handleOpen}
              aria-label={t.calculatorWidget}
              className={`flex h-[8.5cqh] w-[8.5cqh] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                isDark
                  ? 'bg-white/10 text-white/75 hover:bg-white/18 hover:text-white'
                  : 'bg-black/[0.06] text-[#6c6c70] hover:bg-black/10 hover:text-[#1c1c1e]'
              }`}
            >
              <ArrowUpRight className="h-[4.4cqh] w-[4.4cqh]" />
            </button>
          )}
        </div>

        {mode === 'calc' ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              focusWidget();
            }}
            className="flex min-h-0 flex-1 flex-col justify-between gap-[1.8cqh]"
          >
            {/* 无框悬浮双行显示屏 */}
            <div className="flex shrink-0 flex-col justify-end px-[1.5cqw] pt-[0.5cqh] text-right">
              <div className={`h-[4.6cqh] truncate text-[3.8cqh] tabular-nums ${textSecondary}`}>
                {subExpr || ' '}
              </div>
              <div
                className={`truncate font-semibold leading-[1.08] tracking-tight tabular-nums ${
                  expr.length > 10 ? 'text-[9.5cqh]' : 'text-[12.5cqh]'
                }`}
              >
                {expr}
              </div>
            </div>

            {/* 统一 4x5 按键网格：浅底鲜红运算符，仅 = 实心鲜红无发光 */}
            <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-[1.6cqh]">
              {CALC_KEYS.flat().map((key) => {
                const isEq = key === '=';
                const isOp = ['AC', '%', '÷', '⌫', '×', '-', '+'].includes(key);
                const isPressed = pressedKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={key === '⌫' ? t.delete : key}
                    onClick={() => {
                      focusWidget();
                      pressKey(key);
                    }}
                    className={`flex items-center justify-center rounded-[3.4cqh] text-[5.4cqh] font-semibold transition duration-100 motion-reduce:transition-none active:scale-95 cursor-pointer tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b30]/50 ${
                      isPressed ? 'scale-95' : ''
                    } ${
                      isEq
                        ? 'text-white hover:opacity-90'
                        : isDark
                        ? 'bg-white/11 text-white hover:bg-white/17'
                        : 'bg-[#f4f4f6] text-[#1c1c1e] hover:bg-[#e9e9ed]'
                    }`}
                    style={
                      isEq
                        ? { backgroundColor: accentRed }
                        : isOp
                        ? { color: opTextColor }
                        : undefined
                    }
                  >
                    {key === '⌫' ? <Delete className="h-[5.2cqh] w-[5.2cqh]" /> : key}
                  </button>
                );
              })}
            </div>
          </div>
        ) : mode === 'unit' ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="flex min-h-0 flex-1 flex-col justify-between gap-[2.2cqh]"
          >
            <div className="flex items-center gap-[1.5cqw] overflow-x-auto no-scrollbar">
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
                  className={`whitespace-nowrap rounded-full px-[2.8cqw] py-[1cqh] text-[4cqh] font-medium transition cursor-pointer ${
                    unitCat === c.id
                      ? 'text-white shadow-xs'
                      : isDark
                      ? 'bg-white/10 text-white/75 hover:bg-white/15'
                      : 'bg-black/[0.05] text-[#6c6c70] hover:bg-black/[0.08]'
                  }`}
                  style={unitCat === c.id ? { backgroundColor: appleBlue } : undefined}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-[2cqh]">
              <div
                className={`flex flex-1 items-center justify-between gap-[3cqw] rounded-[4.5cqh] px-[4cqw] ${cardBgClass}`}
              >
                <MacSelect
                  value={fromUnit}
                  onChange={setFromUnit}
                  options={UNIT_DEFINITIONS[unitCat].map((u) => ({
                    value: u.id,
                    label: lang === 'zh-CN' ? u.labelZh : u.labelEn,
                  }))}
                  dark={isDark}
                  size="none"
                  variant="plain"
                  className="max-w-[48%] text-[4.5cqh] font-medium"
                />
                <input
                  type="number"
                  aria-label={t.calculatorModeUnit}
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-right text-[8.5cqh] font-semibold tabular-nums outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setSwapRotated((prev) => !prev);
                  setFromUnit(toUnit);
                  setToUnit(fromUnit);
                }}
                className={`absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 flex h-[9.5cqh] w-[9.5cqh] items-center justify-center rounded-full shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none cursor-pointer ${
                  swapRotated ? 'rotate-180' : ''
                } ${isDark ? 'bg-[#2c2c2e] border border-white/15' : 'bg-white border border-black/10'}`}
                style={{ color: appleBlue }}
                aria-label="Swap"
              >
                <ArrowLeftRight className="h-[4.4cqh] w-[4.4cqh]" />
              </button>

              <div
                className={`flex flex-1 items-center justify-between gap-[3cqw] rounded-[4.5cqh] px-[4cqw] ${cardBgClass}`}
              >
                <MacSelect
                  value={toUnit}
                  onChange={setToUnit}
                  options={UNIT_DEFINITIONS[unitCat].map((u) => ({
                    value: u.id,
                    label: lang === 'zh-CN' ? u.labelZh : u.labelEn,
                  }))}
                  dark={isDark}
                  size="none"
                  variant="plain"
                  className="max-w-[48%] text-[4.5cqh] font-medium"
                />
                <div
                  className="min-w-0 flex-1 truncate text-right text-[8.5cqh] font-semibold tabular-nums"
                  style={{ color: appleBlue }}
                >
                  {unitOutput}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="flex min-h-0 flex-1 flex-col justify-between gap-[1.8cqh]"
          >
            <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-[2cqh]">
              <div
                className={`flex flex-1 items-center justify-between gap-[3cqw] rounded-[4.5cqh] px-[4cqw] ${cardBgClass}`}
              >
                <MacSelect
                  value={baseCur}
                  onChange={(next) => {
                    setBaseCur(next);
                    if (!preview) onUpdate?.({ baseCurrency: next });
                  }}
                  options={SUPPORTED_CURRENCIES.map((c) => ({
                    value: c.code,
                    label: lang === 'zh-CN' ? `${c.code} ${c.nameZh}` : `${c.code} ${c.nameEn}`,
                  }))}
                  dark={isDark}
                  size="none"
                  variant="plain"
                  className="max-w-[52%] text-[4.5cqh] font-semibold"
                />
                <input
                  type="number"
                  aria-label={t.calculatorModeCurrency}
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-right text-[8.5cqh] font-semibold tabular-nums outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setSwapRotated((prev) => !prev);
                  setBaseCur(targetCur);
                  setTargetCur(baseCur);
                  if (!preview) onUpdate?.({ baseCurrency: targetCur, targetCurrency: baseCur });
                }}
                className={`absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 flex h-[9.5cqh] w-[9.5cqh] items-center justify-center rounded-full text-[#34c759] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none cursor-pointer ${
                  swapRotated ? 'rotate-180' : ''
                } ${isDark ? 'bg-[#2c2c2e] border border-white/15' : 'bg-white border border-black/10'}`}
                aria-label="Swap"
              >
                <ArrowLeftRight className="h-[4.4cqh] w-[4.4cqh]" />
              </button>

              <div
                className={`flex flex-1 items-center justify-between gap-[3cqw] rounded-[4.5cqh] px-[4cqw] ${cardBgClass}`}
              >
                <MacSelect
                  value={targetCur}
                  onChange={(next) => {
                    setTargetCur(next);
                    if (!preview) onUpdate?.({ targetCurrency: next });
                  }}
                  options={SUPPORTED_CURRENCIES.map((c) => ({
                    value: c.code,
                    label: lang === 'zh-CN' ? `${c.code} ${c.nameZh}` : `${c.code} ${c.nameEn}`,
                  }))}
                  dark={isDark}
                  size="none"
                  variant="plain"
                  className="max-w-[52%] text-[4.5cqh] font-semibold"
                />
                <div className="min-w-0 flex-1 truncate text-right text-[8.5cqh] font-semibold text-[#34c759] tabular-nums">
                  {curOutput}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between text-[3.8cqh] px-[1cqw]">
              <span className={textSecondary}>
                1 {baseCur} ≈ {formatCalcNumber(curRate)} {targetCur}
              </span>
              {isOfflineRate && <span className="text-[#ff3b30]">{t.calculatorOfflineRateTip}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
