import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Calculator, Delete } from 'lucide-react';
import type { CalculatorMode, CalculatorWidgetData, UnitCategory } from '../../types';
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
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface CalculatorWidgetProps {
  data: CalculatorWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<CalculatorWidgetData>) => void;
  onOpenModal?: () => void;
}

const CALC_KEYS = [
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '.', '⌫', '='],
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
  const systemDark = useSystemDark();
  const [expr, setExpr] = useState('0');
  const [evaluated, setEvaluated] = useState(false);

  const [inputVal, setInputVal] = useState('100');
  const [unitCat, setUnitCat] = useState<UnitCategory>(data.unitCategory ?? 'length');
  const [fromUnit, setFromUnit] = useState(UNIT_DEFINITIONS[data.unitCategory ?? 'length'][0].id);
  const [toUnit, setToUnit] = useState(UNIT_DEFINITIONS[data.unitCategory ?? 'length'][1].id);

  const [baseCur, setBaseCur] = useState(data.baseCurrency || 'USD');
  const [targetCur, setTargetCur] = useState(data.targetCurrency || 'CNY');
  const [ratesMap, setRatesMap] = useState<Record<string, number>>(() => getFallbackRates('USD'));
  const [isOfflineRate, setIsOfflineRate] = useState(true);

  const mode: CalculatorMode = data.mode ?? 'calc';
  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x1 = widthCells >= 2 && heightCells === 1;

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

  const handleUnitCatChange = (nextCat: UnitCategory) => {
    setUnitCat(nextCat);
    const defs = UNIT_DEFINITIONS[nextCat];
    setFromUnit(defs[0].id);
    setToUnit(defs[1]?.id ?? defs[0].id);
    onUpdate?.({ unitCategory: nextCat });
  };

  const pressKey = (key: string) => {
    if (key === 'C') {
      setExpr('0');
      setEvaluated(false);
      return;
    }
    if (key === '⌫') {
      setExpr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
      setEvaluated(false);
      return;
    }
    if (key === '=') {
      const res = evaluateExpression(expr);
      if (res !== null) {
        setExpr(formatCalcNumber(res));
        setEvaluated(true);
      }
      return;
    }
    const isOp = ['+', '-', '×', '÷'].includes(key);
    setExpr((prev) => {
      if (evaluated && !isOp && key !== '.') {
        setEvaluated(false);
        return key;
      }
      setEvaluated(false);
      if (prev === '0' && !isOp && key !== '.') return key;
      return prev + key;
    });
  };

  const switchMode = (next: CalculatorMode) => {
    onUpdate?.({ mode: next });
  };

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  const numericInput = Number(inputVal);
  const unitOutput = Number.isFinite(numericInput)
    ? formatCalcNumber(convertUnit(numericInput, unitCat, fromUnit, toUnit))
    : '0';
  const curRate = ratesMap[targetCur] ?? 1;
  const curOutput = Number.isFinite(numericInput)
    ? formatCalcNumber(numericInput * curRate)
    : '0';

  if (is1x1) {
    return (
      <div
        onClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between p-[1.6vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex items-center justify-between">
          <Calculator className="h-[2.2vmin] w-[2.2vmin] text-[#ff9500]" />
          <span className={`text-[1.05vmin] font-semibold ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
            {mode === 'currency' ? `${baseCur}→${targetCur}` : t.calculatorWidget}
          </span>
        </div>
        <div className="truncate text-right text-[2.6vmin] font-semibold tabular-nums">
          {mode === 'currency' ? curOutput : mode === 'unit' ? unitOutput : expr}
        </div>
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="grid grid-cols-4 gap-[0.4vmin]"
        >
          {['7', '8', '9', '+', '4', '5', '6', '='].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => pressKey(k)}
              className={`rounded-[0.6vmin] py-[0.35vmin] text-[1.1vmin] font-semibold cursor-pointer ${
                k === '+' || k === '='
                  ? 'bg-[#ff9500] text-white'
                  : isDark
                  ? 'bg-white/12 text-white'
                  : 'bg-black/6 text-[#1d1d1f]'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      onPointerDown={(e) => e.stopPropagation()}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.5vmin] select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2 pb-[0.6vmin]"
      >
        <div
          className={`inline-flex rounded-full p-[0.25vmin] ${
            isDark ? 'bg-white/10' : 'bg-black/6'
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
              onClick={() => switchMode(tab.id)}
              className={`rounded-full px-[1vmin] py-[0.25vmin] text-[1.1vmin] font-medium transition cursor-pointer ${
                mode === tab.id
                  ? 'bg-[#ff9500] text-white shadow-xs'
                  : isDark
                  ? 'text-white/70 hover:text-white'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === 'calc' && (
          <div className="min-w-0 flex-1 truncate text-right text-[2.2vmin] font-semibold tabular-nums">
            {expr}
          </div>
        )}
      </div>

      {mode === 'calc' ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`grid flex-1 gap-[0.45vmin] ${
            is2x1 ? 'grid-cols-5 grid-rows-2' : 'grid-cols-4 grid-rows-5'
          }`}
        >
          {(is2x1
            ? ['7', '8', '9', '+', 'C', '4', '5', '6', '-', '⌫', '1', '2', '3', '×', '÷', '0', '.', '(', ')', '=']
            : CALC_KEYS.flat()
          )
            .slice(0, is2x1 ? 10 : 20)
            .map((key) => {
              const isOrange = ['+', '-', '×', '÷', '='].includes(key);
              const isUtility = ['C', '(', ')', '⌫'].includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => pressKey(key)}
                  className={`flex items-center justify-center rounded-[0.9vmin] text-[1.35vmin] font-semibold transition active:scale-95 cursor-pointer ${
                    isOrange
                      ? 'bg-[#ff9500] text-white hover:brightness-105'
                      : isUtility
                      ? isDark
                        ? 'bg-white/22 text-white hover:bg-white/28'
                        : 'bg-black/12 text-[#1d1d1f] hover:bg-black/16'
                      : isDark
                      ? 'bg-white/10 text-white hover:bg-white/16'
                      : 'bg-black/5 text-[#1d1d1f] hover:bg-black/9'
                  }`}
                >
                  {key === '⌫' ? <Delete className="h-[1.35vmin] w-[1.35vmin]" /> : key}
                </button>
              );
            })}
        </div>
      ) : mode === 'unit' ? (
        <div onClick={(e) => e.stopPropagation()} className="flex flex-1 flex-col justify-between gap-[0.7vmin]">
          <div className="flex items-center gap-[0.5vmin]">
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
                className={`rounded-lg px-[0.8vmin] py-[0.3vmin] text-[1.05vmin] font-medium cursor-pointer ${
                  unitCat === c.id
                    ? 'bg-[#007aff] text-white'
                    : isDark
                    ? 'bg-white/10 text-white/75'
                    : 'bg-black/5 text-[#6e6e73]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[0.7vmin]">
            <div className={`rounded-xl p-[0.8vmin] ${isDark ? 'bg-white/8' : 'bg-black/4'}`}>
              <select
                value={fromUnit}
                onChange={(e) => setFromUnit(e.target.value)}
                className="w-full bg-transparent text-[1.1vmin] font-medium outline-none"
              >
                {UNIT_DEFINITIONS[unitCat].map((u) => (
                  <option key={u.id} value={u.id} className="text-[#1d1d1f]">
                    {u.labelZh}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                className="mt-[0.3vmin] w-full bg-transparent text-[1.9vmin] font-semibold tabular-nums outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setFromUnit(toUnit);
                setToUnit(fromUnit);
              }}
              className="flex h-[3vmin] w-[3vmin] items-center justify-center rounded-full bg-[#007aff]/12 text-[#007aff] cursor-pointer"
              aria-label="Swap"
            >
              <ArrowLeftRight className="h-[1.35vmin] w-[1.35vmin]" />
            </button>

            <div className={`rounded-xl p-[0.8vmin] ${isDark ? 'bg-white/8' : 'bg-black/4'}`}>
              <select
                value={toUnit}
                onChange={(e) => setToUnit(e.target.value)}
                className="w-full bg-transparent text-[1.1vmin] font-medium outline-none"
              >
                {UNIT_DEFINITIONS[unitCat].map((u) => (
                  <option key={u.id} value={u.id} className="text-[#1d1d1f]">
                    {u.labelZh}
                  </option>
                ))}
              </select>
              <div className="mt-[0.3vmin] truncate text-[1.9vmin] font-semibold text-[#007aff] tabular-nums">
                {unitOutput}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div onClick={(e) => e.stopPropagation()} className="flex flex-1 flex-col justify-between gap-[0.6vmin]">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[0.7vmin]">
            <div className={`rounded-xl p-[0.8vmin] ${isDark ? 'bg-white/8' : 'bg-black/4'}`}>
              <select
                value={baseCur}
                onChange={(e) => {
                  setBaseCur(e.target.value);
                  onUpdate?.({ baseCurrency: e.target.value });
                }}
                className="w-full bg-transparent text-[1.15vmin] font-semibold outline-none"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code} className="text-[#1d1d1f]">
                    {c.code} {c.nameZh}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                className="mt-[0.3vmin] w-full bg-transparent text-[2vmin] font-semibold tabular-nums outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setBaseCur(targetCur);
                setTargetCur(baseCur);
                onUpdate?.({ baseCurrency: targetCur, targetCurrency: baseCur });
              }}
              className="flex h-[3vmin] w-[3vmin] items-center justify-center rounded-full bg-[#34c759]/14 text-[#34c759] cursor-pointer"
              aria-label="Swap"
            >
              <ArrowLeftRight className="h-[1.35vmin] w-[1.35vmin]" />
            </button>

            <div className={`rounded-xl p-[0.8vmin] ${isDark ? 'bg-white/8' : 'bg-black/4'}`}>
              <select
                value={targetCur}
                onChange={(e) => {
                  setTargetCur(e.target.value);
                  onUpdate?.({ targetCurrency: e.target.value });
                }}
                className="w-full bg-transparent text-[1.15vmin] font-semibold outline-none"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code} className="text-[#1d1d1f]">
                    {c.code} {c.nameZh}
                  </option>
                ))}
              </select>
              <div className="mt-[0.3vmin] truncate text-[2vmin] font-semibold text-[#34c759] tabular-nums">
                {curOutput}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[1.05vmin]">
            <span className={isDark ? 'text-white/55' : 'text-[#8e8e93]'}>
              1 {baseCur} ≈ {formatCalcNumber(curRate)} {targetCur}
            </span>
            {isOfflineRate && (
              <span className="text-[#ff9500]">{t.calculatorOfflineRateTip}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
