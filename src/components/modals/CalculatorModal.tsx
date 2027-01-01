import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Binary,
  Calculator,
  Check,
  Clock,
  Copy,
  Delete,
  DollarSign,
  Droplets,
  Gauge,
  HardDrive,
  HeartPulse,
  History,
  Home,
  PanelLeft,
  ReceiptText,
  RefreshCw,
  Ruler,
  Scale,
  Sigma,
  Square,
  Thermometer,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  CalculatorAngleUnit,
  CalculatorHistoryItem,
  CalculatorMode,
  CalculatorToolId,
  CalculatorWidgetData,
  UnitCategory,
} from '../../types';
import type { CalculatorFocusRequest } from '../../engine/ai-tools/types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  type BMIStandard,
  calculateBMI,
  calculateMortgage,
  calculateRegionTax,
  convertRadix,
  convertUnit,
  evaluateExpression,
  EXTENDED_UNIT_DEFINITIONS,
  type ExtendedUnitCategory,
  formatCalcNumber,
  formatPowerDisplay,
  type MortgageRepayMode,
  numberToChineseRMB,
  numberToEnglishWords,
  type RadixBase,
  type TaxRegion,
} from '../../engine/calculator';
import {
  type CachedRates,
  fetchCurrencyRates,
  formatRateUpdateDate,
  getFallbackRates,
  SUPPORTED_CURRENCIES,
} from '../../platform/currency';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { MAC_APP_WINDOW_SIZE_CLASS, MacWindowCornerControls } from '../ui/Modal';
import { MacSelect } from '../ui/MacPickers';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

const getCalculatorModalRadius = () => getViewportVminPx(3);

interface CalculatorModalProps {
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
  data: CalculatorWidgetData | null;
  focusRequest?: CalculatorFocusRequest | null;
  onFocusRequestHandled?: () => void;
  onUpdate: (patch: Partial<CalculatorWidgetData>) => void;
  onClose: () => void;
}

interface ToolNavItem {
  id: CalculatorToolId;
  labelZh: string;
  labelEn: string;
  group: 'convert' | 'utility';
  icon: React.FC<{ className?: string }>;
}

const TOOL_NAV_ITEMS: ToolNavItem[] = [
  { id: 'currency', labelZh: '汇率转换', labelEn: 'Currency', group: 'convert', icon: DollarSign },
  { id: 'weight', labelZh: '重量转换', labelEn: 'Weight', group: 'convert', icon: Scale },
  { id: 'area', labelZh: '面积转换', labelEn: 'Area', group: 'convert', icon: Square },
  { id: 'length', labelZh: '长度转换', labelEn: 'Length', group: 'convert', icon: Ruler },
  { id: 'volume', labelZh: '体积转换', labelEn: 'Volume', group: 'convert', icon: Droplets },
  { id: 'temp', labelZh: '温度转换', labelEn: 'Temp', group: 'convert', icon: Thermometer },
  { id: 'speed', labelZh: '速度转换', labelEn: 'Speed', group: 'convert', icon: Gauge },
  { id: 'time', labelZh: '时间转换', labelEn: 'Time', group: 'convert', icon: Clock },
  { id: 'storage', labelZh: '存储转换', labelEn: 'Storage', group: 'convert', icon: HardDrive },
  { id: 'radix', labelZh: '进制转换', labelEn: 'Radix', group: 'utility', icon: Binary },
  { id: 'rmb', labelZh: '大写数字', labelEn: 'RMB Text', group: 'utility', icon: Type },
  { id: 'tax', labelZh: '个税估算', labelEn: 'Tax', group: 'utility', icon: ReceiptText },
  { id: 'mortgage', labelZh: '房贷计算', labelEn: 'Mortgage', group: 'utility', icon: Home },
  { id: 'bmi', labelZh: 'BMI 计算', labelEn: 'BMI', group: 'utility', icon: HeartPulse },
];

const STANDARD_KEYS = [
  ['AC', '%', '÷', '⌫'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['00', '0', '.', '='],
];

const CONV_KEYS = [
  ['C', '%', '÷', '⌫'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['00', '0', '.', '='],
];

const SCI_PAGE_1 = [
  ['2nd', 'ANGLE', '(', ')'],
  ['x²', 'x³', 'xʸ', '1/x'],
  ['√x', '∛x', 'ln', 'log'],
  ['sin', 'cos', 'tan', 'x!'],
  ['π', 'e', 'abs', 'mod'],
];

const SCI_PAGE_2 = [
  ['2nd', 'Ans', 'MC', 'MR'],
  ['M+', 'M-', 'ʸ√x', '2ˣ'],
  ['eˣ', '10ˣ', 'EE', 'Rand'],
  ['asin', 'acos', 'atan', 'sinh'],
  ['cosh', 'tanh', 'nPr', 'nCr'],
];

function getStandardKeyDisplay(key: string): string {
  return key === '-' ? '−' : key;
}

function getStandardKeySizeClass(key: string): string {
  if (key === '+' || key === '-' || key === '×' || key === '÷' || key === '=') {
    return 'text-[21px] leading-none font-medium';
  }
  if (key === 'AC' || key === 'C' || key === '00' || key === '%') {
    return 'text-[15.5px] leading-none font-medium';
  }
  return 'text-[18px] leading-none font-semibold';
}

function getSciKeySizeClass(key: string): string {
  if (key === '(' || key === ')' || key === 'π' || key === 'e') {
    return 'text-[16px] leading-none font-normal';
  }
  if (
    key === 'asin' ||
    key === 'acos' ||
    key === 'atan' ||
    key === 'sinh' ||
    key === 'cosh' ||
    key === 'tanh' ||
    key === 'Rand'
  ) {
    return 'text-[12.5px] leading-none font-medium';
  }
  return 'text-[14px] leading-none font-medium';
}

function closeUnmatchedParens(expression: string): string {
  let depth = 0;
  for (const ch of expression) {
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
  }
  return depth > 0 ? `${expression}${')'.repeat(depth)}` : expression;
}

function buildPreviewExpression(expression: string): string {
  let trimmed = expression;
  while (/[+\-×÷^%.,]$/.test(trimmed)) {
    trimmed = trimmed.slice(0, -1);
  }
  return closeUnmatchedParens(trimmed);
}

function isExtendedUnitCategory(tool: CalculatorToolId): tool is ExtendedUnitCategory {
  return (
    tool === 'length' ||
    tool === 'weight' ||
    tool === 'temp' ||
    tool === 'storage' ||
    tool === 'area' ||
    tool === 'volume' ||
    tool === 'speed' ||
    tool === 'time'
  );
}

function getInitialTool(data: CalculatorWidgetData | null): CalculatorToolId | null {
  if (!data) return null;
  if (data.mode === 'currency') return 'currency';
  if (data.mode === 'unit') return data.activeTool ?? data.unitCategory ?? 'length';
  return null;
}

export const CalculatorModal: React.FC<CalculatorModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  data,
  focusRequest,
  onFocusRequestHandled,
  onUpdate,
  onClose,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);
  const isZh = lang === 'zh-CN' || lang === 'zh-TW';
  const systemDark = useSystemDark();

  const [activeTool, setActiveTool] = useState<CalculatorToolId | null>(() => getInitialTool(data));
  const [sciPage, setSciPage] = useState<0 | 1>(0);
  const [sciRippleTick, setSciRippleTick] = useState(0);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const [expr, setExpr] = useState('0');
  const [resultValue, setResultValue] = useState<string | null>(null);
  const [evaluated, setEvaluated] = useState(false);
  const [lastAns, setLastAns] = useState(0);
  const [memoryVal, setMemoryVal] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  // 换算键盘共用状态
  const [convInput, setConvInput] = useState('1');
  const [convActiveIdx, setConvActiveIdx] = useState(0);
  const [unitRowsByCat, setUnitRowsByCat] = useState<
    Partial<Record<ExtendedUnitCategory, string[]>>
  >({});

  // 汇率 3 行币种状态
  const [curRows, setCurRows] = useState<[string, string, string]>(() => {
    const first = data?.baseCurrency || 'CNY';
    const second = data?.targetCurrency && data.targetCurrency !== first ? data.targetCurrency : 'USD';
    const third = ['EUR', 'JPY', 'HKD'].find((c) => c !== first && c !== second) ?? 'EUR';
    return [first, second, third];
  });
  const [rateInfo, setRateInfo] = useState<CachedRates>(() => ({
    base: data?.baseCurrency || 'CNY',
    rates: getFallbackRates(data?.baseCurrency || 'CNY'),
    fetchedAt: Date.now(),
    isOfflineFallback: true,
  }));
  const [refreshingRates, setRefreshingRates] = useState(false);

  // 进制转换
  const [radixBase, setRadixBase] = useState<RadixBase>(10);
  const [radixInput, setRadixInput] = useState('255');

  // 大写数字 / 个税 / 房贷 / BMI
  const [rmbInput, setRmbInput] = useState('12345.67');
  const [amountWordLang, setAmountWordLang] = useState<'zh' | 'en'>(isZh ? 'zh' : 'en');
  const [taxRegion, setTaxRegion] = useState<TaxRegion>('CN');
  const [taxSalary, setTaxSalary] = useState('18000');
  const [taxInsurance, setTaxInsurance] = useState('3500');
  const [taxDeduction, setTaxDeduction] = useState('2000');
  const [loanMode, setLoanMode] = useState<MortgageRepayMode>('equal_payment');
  const [loanScale, setLoanScale] = useState<10000 | 1>(isZh ? 10000 : 1);
  const [loanCurrencySymbol, setLoanCurrencySymbol] = useState(isZh ? '¥' : '$');
  const [loanAmount, setLoanAmount] = useState(isZh ? '100' : '400000');
  const [loanYears, setLoanYears] = useState('30');
  const [loanRate, setLoanRate] = useState('3.5');
  const [bmiStandard, setBmiStandard] = useState<BMIStandard>(isZh ? 'cn' : 'who');
  const [bmiAge, setBmiAge] = useState('26');
  const [bmiGender, setBmiGender] = useState<'male' | 'female'>('male');
  const [bmiHeight, setBmiHeight] = useState('175');
  const [bmiWeight, setBmiWeight] = useState('68');
  const [bmiCalculated, setBmiCalculated] = useState(false);

  const copyTimerRef = useRef<number | null>(null);
  const pressedTimerRef = useRef<number | null>(null);
  const exprScrollRef = useRef<HTMLDivElement | null>(null);
  const exprInputRef = useRef<HTMLInputElement | null>(null);
  const caretRef = useRef<{ start: number; end: number } | null>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const [pressedKey, setPressedKey] = useState<string | null>(null);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getCalculatorModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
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

  const isScientific = Boolean(data?.scientific);
  const angleUnit: CalculatorAngleUnit = data?.angleUnit ?? 'deg';
  const historyList = useMemo(() => data?.history ?? [], [data?.history]);
  const activeCurBase = curRows[convActiveIdx] ?? curRows[0];

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (pressedTimerRef.current !== null) window.clearTimeout(pressedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const input = exprInputRef.current;
    if (input && pendingCaretRef.current !== null && !evaluated) {
      const pos = Math.max(0, Math.min(pendingCaretRef.current, input.value.length));
      pendingCaretRef.current = null;
      input.setSelectionRange(pos, pos);
      caretRef.current = { start: pos, end: pos };
      if (pos === input.value.length) {
        input.scrollLeft = input.scrollWidth;
      }
      return;
    }
    const el = exprScrollRef.current;
    if (el && !evaluated) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [expr, evaluated]);

  useEffect(() => {
    if (!open || !data) return;
    if (data.mode === 'calc') {
      setActiveTool(null);
    } else if (data.mode === 'currency') {
      setActiveTool('currency');
    } else if (data.mode === 'unit') {
      setActiveTool(data.activeTool ?? data.unitCategory ?? 'length');
    }
  }, [open, data?.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadRates = useCallback(async (base: string, forceRefresh = false) => {
    setRefreshingRates(true);
    const res = await fetchCurrencyRates(base, forceRefresh);
    setRateInfo(res);
    setRefreshingRates(false);
  }, []);

  useEffect(() => {
    if (!open || activeTool !== 'currency') return;
    void loadRates(activeCurBase);
  }, [open, activeTool, activeCurBase, loadRates]);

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
      onUpdate({ history: [item, ...historyList].slice(0, 30) });
    },
    [historyList, onUpdate]
  );

  const evaluateCurrent = useCallback(
    (targetExpr?: string) => {
      const source = targetExpr ?? expr;
      const normalized = buildPreviewExpression(source);
      const res = normalized ? evaluateExpression(normalized, { angleUnit, ans: lastAns }) : null;
      if (targetExpr !== undefined || (res !== null && normalized !== source)) {
        setExpr(res !== null ? normalized : source);
      }
      if (res !== null) {
        const formatted = formatCalcNumber(res);
        setResultValue(formatted);
        setLastAns(res);
        setEvaluated(true);
        appendHistory(normalized, formatted, 'calc');
      } else {
        setResultValue('Error');
        setEvaluated(true);
      }
    },
    [angleUnit, appendHistory, expr, lastAns]
  );

  const flashPressedKey = useCallback((key: string) => {
    setPressedKey(key);
    if (pressedTimerRef.current !== null) window.clearTimeout(pressedTimerRef.current);
    pressedTimerRef.current = window.setTimeout(() => setPressedKey(null), 180);
  }, []);

  const pressKey = useCallback(
    (key: string) => {
      flashPressedKey(key);
      if (key === '2nd') {
        setSciPage((p) => (p === 0 ? 1 : 0));
        setSciRippleTick((tick) => tick + 1);
        return;
      }
      if (key === 'ANGLE') {
        onUpdate({ angleUnit: angleUnit === 'deg' ? 'rad' : 'deg' });
        return;
      }
      if (key === 'MC') {
        setMemoryVal(null);
        return;
      }
      if (key === 'MR') {
        if (memoryVal !== null) {
          const valStr = formatCalcNumber(memoryVal);
          setExpr((prev) => (prev === '0' || prev === 'Error' || evaluated ? valStr : prev + valStr));
          setEvaluated(false);
        }
        return;
      }
      if (key === 'M+' || key === 'M-') {
        const cur = evaluateExpression(expr, { angleUnit, ans: lastAns });
        if (cur !== null) {
          const delta = key === 'M+' ? cur : -cur;
          setMemoryVal((prev) => (prev ?? 0) + delta);
        }
        return;
      }
      if (key === 'Rand') {
        const r = formatCalcNumber(Math.random());
        setExpr((prev) => (prev === '0' || prev === 'Error' || evaluated ? r : prev + r));
        setEvaluated(false);
        return;
      }
      if (key === 'AC' || key === 'C') {
        setExpr('0');
        setResultValue(null);
        setEvaluated(false);
        caretRef.current = { start: 1, end: 1 };
        pendingCaretRef.current = 1;
        return;
      }
      if (key === '⌫') {
        if (evaluated || expr === 'Error') {
          setExpr('0');
          setResultValue(null);
          setEvaluated(false);
          caretRef.current = { start: 1, end: 1 };
          pendingCaretRef.current = 1;
          return;
        }
        const inputEl = exprInputRef.current;
        const hasSelection =
          inputEl && document.activeElement === inputEl
            ? {
                start: inputEl.selectionStart ?? expr.length,
                end: inputEl.selectionEnd ?? expr.length,
              }
            : caretRef.current;
        if (hasSelection && (hasSelection.start !== hasSelection.end || hasSelection.start < expr.length)) {
          const { start, end } = hasSelection;
          if (start === 0 && end === 0) return;
          const cutStart = start === end ? start - 1 : start;
          const next = expr.slice(0, cutStart) + expr.slice(end);
          const safeNext = next.length === 0 ? '0' : next;
          const nextPos = next.length === 0 ? 1 : cutStart;
          setExpr(safeNext);
          setResultValue(null);
          setEvaluated(false);
          caretRef.current = { start: nextPos, end: nextPos };
          pendingCaretRef.current = nextPos;
          return;
        }
        setExpr((prev) => {
          const next = prev.length <= 1 || prev === 'Error' ? '0' : prev.slice(0, -1);
          caretRef.current = { start: next.length, end: next.length };
          pendingCaretRef.current = next.length;
          return next;
        });
        setResultValue(null);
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
        const val = evaluateExpression(expr, { angleUnit, ans: lastAns });
        if (val !== null) {
          const next = formatCalcNumber(val / 100);
          setExpr(`${expr}%`);
          setResultValue(next);
          setLastAns(val / 100);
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
      if (key === 'EE') {
        setExpr((prev) => (prev === 'Error' ? '1E' : `${prev}E`));
        setEvaluated(false);
        return;
      }

      const funcTokens: Record<string, string> = {
        sin: 'sin(',
        cos: 'cos(',
        tan: 'tan(',
        asin: 'asin(',
        acos: 'acos(',
        atan: 'atan(',
        sinh: 'sinh(',
        cosh: 'cosh(',
        tanh: 'tanh(',
        ln: 'ln(',
        log: 'log(',
        '√x': 'sqrt(',
        '∛x': 'cbrt(',
        'eˣ': 'exp(',
        '10ˣ': 'pow10(',
        '2ˣ': 'pow2(',
        abs: 'abs(',
        'ʸ√x': 'yroot(',
        nPr: 'npr(',
        nCr: 'ncr(',
      };

      let token = key;
      if (key === 'xʸ') token = '^';
      else if (key === 'mod') token = '%';
      else if (key === 'Ans') token = 'Ans';
      else if (funcTokens[key]) token = funcTokens[key];

      const isBinaryOp = ['+', '-', '×', '÷', '^', '%'].includes(token);
      if (evaluated) {
        setEvaluated(false);
        setResultValue(null);
        const next = isBinaryOp
          ? `${formatCalcNumber(lastAns)}${token}`
          : token === '.'
          ? '0.'
          : token;
        setExpr(next);
        caretRef.current = { start: next.length, end: next.length };
        pendingCaretRef.current = next.length;
        return;
      }

      const current = expr === 'Error' ? '0' : expr;
      const inputEl = exprInputRef.current;
      const selection =
        inputEl && document.activeElement === inputEl
          ? {
              start: inputEl.selectionStart ?? current.length,
              end: inputEl.selectionEnd ?? current.length,
            }
          : caretRef.current;

      if (
        current === '0' &&
        !isBinaryOp &&
        token !== '.' &&
        (!selection || selection.start === selection.end || (selection.start === 0 && selection.end === 1))
      ) {
        if (!selection || selection.end >= 1) {
          setExpr(token);
          setResultValue(null);
          setEvaluated(false);
          caretRef.current = { start: token.length, end: token.length };
          pendingCaretRef.current = token.length;
          return;
        }
      }

      if (selection && selection.start >= 0 && selection.end <= current.length) {
        const prevChar = selection.start === selection.end && selection.start > 0 ? current[selection.start - 1] : '';
        const isPrevBinaryOp = ['+', '-', '×', '÷', '^', '%'].includes(prevChar);
        const keepAsUnaryMinus = token === '-' && (prevChar === '×' || prevChar === '÷' || prevChar === '^' || prevChar === '%');
        if (isBinaryOp && isPrevBinaryOp && !keepAsUnaryMinus) {
          const next = current.slice(0, selection.start - 1) + token + current.slice(selection.end);
          const nextPos = selection.start - 1 + token.length;
          setExpr(next);
          setResultValue(null);
          setEvaluated(false);
          caretRef.current = { start: nextPos, end: nextPos };
          pendingCaretRef.current = nextPos;
          return;
        }
        const next = current.slice(0, selection.start) + token + current.slice(selection.end);
        const nextPos = selection.start + token.length;
        setExpr(next);
        setResultValue(null);
        setEvaluated(false);
        caretRef.current = { start: nextPos, end: nextPos };
        pendingCaretRef.current = nextPos;
        return;
      }

      const next = current + token;
      setExpr(next);
      setResultValue(null);
      setEvaluated(false);
      caretRef.current = { start: next.length, end: next.length };
      pendingCaretRef.current = next.length;
    },
    [angleUnit, evaluateCurrent, evaluated, expr, flashPressedKey, lastAns, memoryVal, onUpdate]
  );

  const pressConvKey = useCallback(
    (key: string) => {
      flashPressedKey(key);
      if (key === 'C') {
        setConvInput('0');
        return;
      }
      if (key === '⌫') {
        setConvInput((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
        return;
      }
      if (key === '=') {
        const val = evaluateExpression(convInput, { angleUnit });
        if (val !== null) setConvInput(formatCalcNumber(val));
        return;
      }
      if (key === '%') {
        const val = evaluateExpression(convInput, { angleUnit });
        if (val !== null) setConvInput(formatCalcNumber(val / 100));
        return;
      }
      if (key === '.') {
        setConvInput((prev) => (prev.includes('.') ? prev : `${prev}.`));
        return;
      }
      if (['+', '-', '×', '÷'].includes(key)) {
        setConvInput((prev) => `${prev}${key}`);
        return;
      }
      if (key === '00') {
        setConvInput((prev) => (prev === '0' ? '0' : `${prev}00`.slice(0, 16)));
        return;
      }
      setConvInput((prev) => (prev === '0' ? key : `${prev}${key}`.slice(0, 16)));
    },
    [angleUnit, convInput, flashPressedKey]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key;
      const inConvKeypad =
        activeTool === 'currency' || (activeTool !== null && isExtendedUnitCategory(activeTool));

      if (activeTool !== null && !inConvKeypad) return;

      const dispatch = inConvKeypad ? pressConvKey : pressKey;

      if (/^[0-9.]$/.test(k) || (!inConvKeypad && (k === '(' || k === ')' || k === '^' || k === ','))) {
        e.preventDefault();
        dispatch(k);
        return;
      }
      if (k === '+' || k === '-' || k === '%') {
        e.preventDefault();
        dispatch(k);
        return;
      }
      if (k === '*') {
        e.preventDefault();
        dispatch('×');
        return;
      }
      if (k === '/') {
        e.preventDefault();
        dispatch('÷');
        return;
      }
      if (k === 'Enter' || k === '=') {
        e.preventDefault();
        dispatch('=');
        return;
      }
      if (k === 'Backspace') {
        e.preventDefault();
        dispatch('⌫');
        return;
      }
      if (k === 'Delete') {
        e.preventDefault();
        dispatch(inConvKeypad ? 'C' : 'AC');
        return;
      }
      if (k === 'Escape') {
        const hasValue = inConvKeypad ? convInput !== '0' && convInput !== '' : expr !== '0' && expr !== '';
        if (hasValue) {
          e.preventDefault();
          e.stopPropagation();
          dispatch(inConvKeypad ? 'C' : 'AC');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, activeTool, pressKey, pressConvKey, expr, convInput]);

  useEffect(() => {
    if (!open || !focusRequest) return;
    const req = focusRequest;
    const patch: Partial<CalculatorWidgetData> = {};

    if (req.mode) patch.mode = req.mode;
    if (typeof req.scientific === 'boolean') patch.scientific = req.scientific;
    if (req.angleUnit === 'deg' || req.angleUnit === 'rad') patch.angleUnit = req.angleUnit;
    if (req.activeTool !== undefined) {
      if (req.activeTool === null) {
        setActiveTool(null);
        patch.mode = 'calc';
      } else {
        setActiveTool(req.activeTool);
        patch.activeTool = req.activeTool;
        if (req.activeTool === 'currency') {
          patch.mode = 'currency';
        } else {
          patch.mode = 'unit';
          if (
            req.activeTool === 'length' ||
            req.activeTool === 'weight' ||
            req.activeTool === 'temp' ||
            req.activeTool === 'storage'
          ) {
            patch.unitCategory = req.activeTool;
          }
        }
      }
    }
    if (typeof req.historyOpen === 'boolean') setHistoryOpen(req.historyOpen);
    if (typeof req.leftSidebarOpen === 'boolean') setLeftSidebarOpen(req.leftSidebarOpen);
    if (req.baseCurrency) {
      patch.baseCurrency = req.baseCurrency;
      setCurRows((prev) => [req.baseCurrency!, prev[1], prev[2]]);
    }
    if (req.targetCurrency) {
      patch.targetCurrency = req.targetCurrency;
      setCurRows((prev) => [prev[0], req.targetCurrency!, prev[2]]);
    }
    if (req.convInput !== undefined) setConvInput(req.convInput);
    if (req.refreshRates) {
      void loadRates(req.baseCurrency ?? curRows[0], true);
    }
    if (req.radixBase) setRadixBase(req.radixBase);
    if (req.radixInput !== undefined) setRadixInput(req.radixInput);
    if (req.rmbInput !== undefined) setRmbInput(req.rmbInput);
    if (req.amountWordLang) setAmountWordLang(req.amountWordLang);
    if (req.taxRegion) setTaxRegion(req.taxRegion);
    if (req.taxSalary !== undefined) setTaxSalary(req.taxSalary);
    if (req.taxInsurance !== undefined) setTaxInsurance(req.taxInsurance);
    if (req.taxDeduction !== undefined) setTaxDeduction(req.taxDeduction);
    if (req.loanMode) setLoanMode(req.loanMode);
    if (req.loanScale) setLoanScale(req.loanScale);
    if (req.loanCurrencySymbol) setLoanCurrencySymbol(req.loanCurrencySymbol);
    if (req.loanAmount !== undefined) setLoanAmount(req.loanAmount);
    if (req.loanYears !== undefined) setLoanYears(req.loanYears);
    if (req.loanRate !== undefined) setLoanRate(req.loanRate);
    if (req.bmiStandard) setBmiStandard(req.bmiStandard);
    if (req.bmiAge !== undefined) setBmiAge(req.bmiAge);
    if (req.bmiGender) setBmiGender(req.bmiGender);
    if (req.bmiHeight !== undefined) setBmiHeight(req.bmiHeight);
    if (req.bmiWeight !== undefined) setBmiWeight(req.bmiWeight);
    if (req.calculateBmiNow) setBmiCalculated(true);

    if (req.expression !== undefined) {
      setExpr(req.expression);
      if (req.evaluateExpressionNow) {
        const res = evaluateExpression(req.expression, {
          angleUnit: req.angleUnit ?? angleUnit,
          ans: lastAns,
        });
        if (res !== null) {
          const formatted = formatCalcNumber(res);
          setResultValue(formatted);
          setLastAns(res);
          setEvaluated(true);
        } else {
          setResultValue('Error');
          setEvaluated(true);
        }
      } else {
        setResultValue(null);
        setEvaluated(false);
      }
    }

    if (Object.keys(patch).length > 0) {
      onUpdate(patch);
    }
    onFocusRequestHandled?.();
  }, [open, focusRequest, onFocusRequestHandled, onUpdate, loadRates, curRows, angleUnit, lastAns]);

  if ((!open && !minimized) || !data) return null;

  const handleCopyText = async (text: string) => {
    if (!text || text === 'Error') return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // 忽略剪贴板受限环境异常
    }
  };

  const handleSelectCalcMode = (sci: boolean) => {
    setActiveTool(null);
    onUpdate({ mode: 'calc', scientific: sci });
  };

  const handleSelectTool = (toolId: CalculatorToolId) => {
    setActiveTool(toolId);
    setConvActiveIdx(0);
    setConvInput(toolId === 'currency' ? '1' : '10');
    setBmiCalculated(false);

    if (toolId === 'currency') {
      onUpdate({ mode: 'currency', activeTool: 'currency' });
    } else if (
      toolId === 'length' ||
      toolId === 'weight' ||
      toolId === 'temp' ||
      toolId === 'storage'
    ) {
      onUpdate({ mode: 'unit', unitCategory: toolId as UnitCategory, activeTool: toolId });
    } else {
      onUpdate({ mode: 'unit', activeTool: toolId });
    }
  };

  const handleApplyHistory = (item: CalculatorHistoryItem) => {
    setActiveTool(null);
    onUpdate({ mode: 'calc' });
    setExpr(item.expression);
    setResultValue(item.result);
    const parsed = Number(item.result);
    if (Number.isFinite(parsed)) setLastAns(parsed);
    setEvaluated(true);
  };

  const handleDeleteHistoryItem = (id: string) => {
    onUpdate({ history: historyList.filter((item) => item.id !== id) });
  };

  const handleClearHistory = () => {
    onUpdate({ history: [] });
  };

  const activeAccent = systemDark ? '#ff453a' : '#ff3b30';
  const activeBlue = activeAccent;
  const accentOrange = activeAccent;
  const textPrimary = systemDark ? 'text-[#f2f2f7]' : 'text-[#1c1c1e]';
  const textMuted = systemDark ? 'text-[#98989f]' : 'text-[#636366]';
  const sidebarBg = systemDark ? 'bg-[#18181b] border-white/[0.07]' : 'bg-[#f5f5f7] border-black/[0.06]';
  const stageBg = systemDark ? 'bg-[#1f1f22]' : 'bg-white';
  const cardClass = systemDark ? 'bg-[#27272b]' : 'bg-[#f5f5f7]';
  const keyNumClass = systemDark
    ? 'bg-[#2c2c31] text-[#f2f2f7] hover:bg-[#37373d]'
    : 'bg-[#f4f4f6] text-[#1c1c1e] hover:bg-[#e9e9ed]';
  const keyFnClass = systemDark
    ? 'bg-[#252529] text-[#e5e5ea] hover:bg-[#323238]'
    : 'bg-[#ececef] text-[#1c1c1e] hover:bg-[#e0e0e5]';
  const keyOpTextClass = systemDark ? 'text-[#ff5e54]' : 'text-[#ff3b30]';
  const inputLineClass = systemDark
    ? 'border-white/[0.14] text-[#f2f2f7] focus:border-[#ff453a]'
    : 'border-black/[0.12] text-[#1c1c1e] focus:border-[#ff3b30]';
  const focusRingClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b30]/55';

  const livePreview = useMemo(() => {
    if (evaluated) return resultValue;
    if (expr === '0' || expr === 'Error') return null;
    const isPlainNumber = /^-?\d*\.?\d+$/.test(expr);
    if (isPlainNumber) return null;
    const previewExpr = buildPreviewExpression(expr);
    if (!previewExpr || /^-?\d*\.?\d+$/.test(previewExpr)) return null;
    const val = evaluateExpression(previewExpr, { angleUnit, ans: lastAns });
    if (val === null) return null;
    return formatCalcNumber(val);
  }, [angleUnit, evaluated, expr, lastAns, resultValue]);

  const normalizeExprInput = useCallback((raw: string) => {
    return raw
      .replace(/\*/g, '×')
      .replace(/\//g, '÷')
      .replace(/−/g, '-')
      .replace(/（/g, '(')
      .replace(/）/g, ')')
      .replace(/[，、]/g, ',')
      .replace(/[=＝]/g, '')
      .replace(/\s+/g, '');
  }, []);

  const syncExprCaret = useCallback((el: HTMLInputElement | null) => {
    if (!el) return;
    caretRef.current = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }, []);

  const handleExprInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const rawCaret = e.target.selectionStart ?? raw.length;
      let normalized = normalizeExprInput(raw);
      let nextCaret = normalizeExprInput(raw.slice(0, rawCaret)).length;
      if (/^0\d/.test(normalized)) {
        normalized = normalized.slice(1);
        nextCaret = Math.max(0, nextCaret - 1);
      }
      const nextExpr = normalized === '' ? '0' : normalized;
      const finalCaret = normalized === '' ? 1 : nextCaret;
      setExpr(nextExpr);
      setResultValue(null);
      setEvaluated(false);
      caretRef.current = { start: finalCaret, end: finalCaret };
      pendingCaretRef.current = finalCaret;
    },
    [normalizeExprInput]
  );

  const handleExprInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluateCurrent();
        return;
      }
      if (e.key === 'Escape') {
        if (expr !== '0' && expr !== '') {
          e.preventDefault();
          e.stopPropagation();
          setExpr('0');
          setResultValue(null);
          setEvaluated(false);
          caretRef.current = { start: 1, end: 1 };
          pendingCaretRef.current = 1;
        }
      }
    },
    [evaluateCurrent, expr]
  );

  const handleFocusExprEdit = useCallback(() => {
    setEvaluated(false);
    setResultValue(null);
    window.requestAnimationFrame(() => {
      const input = exprInputRef.current;
      if (!input) return;
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
      caretRef.current = { start: len, end: len };
    });
  }, []);

  const copyableCalcText = livePreview && livePreview !== 'Error' ? livePreview : expr;

  const displayExprClass = evaluated
    ? `text-[19px] sm:text-[22px] font-medium ${textMuted}`
    : expr.length > 18
    ? `text-[24px] sm:text-[28px] font-semibold ${textPrimary}`
    : expr.length > 12
    ? `text-[30px] sm:text-[36px] font-semibold ${textPrimary}`
    : `text-[38px] sm:text-[46px] font-semibold ${textPrimary}`;

  const displayResultClass = evaluated
    ? (livePreview?.length ?? 0) > 14
      ? `text-[28px] sm:text-[34px] font-semibold ${textPrimary}`
      : `text-[38px] sm:text-[46px] font-semibold ${textPrimary}`
    : `text-[20px] sm:text-[23px] font-medium ${textMuted}`;

  const convNumeric = useMemo(() => {
    const res = evaluateExpression(convInput, { angleUnit });
    return res !== null && Number.isFinite(res) ? res : 0;
  }, [angleUnit, convInput]);

  const currentSciPageKeys = sciPage === 0 ? SCI_PAGE_1 : SCI_PAGE_2;
  const activeToolMeta = TOOL_NAV_ITEMS.find((i) => i.id === activeTool);

  const renderConvKeypad = () => (
    <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
      {CONV_KEYS.flat().map((key) => {
        const isEq = key === '=';
        const isOp = ['C', '%', '÷', '⌫', '×', '-', '+'].includes(key);
        const isPressed = pressedKey === key;
        return (
          <button
            key={key}
            type="button"
            aria-label={key === '⌫' ? t.delete : key}
            onClick={() => pressConvKey(key)}
            className={`flex h-[48px] sm:h-[52px] items-center justify-center ${getStandardKeySizeClass(key)} transition-[border-radius,transform,background-color,color,opacity] duration-240 ease-[cubic-bezier(0.34,1.35,0.64,1)] motion-reduce:transition-none hover:rounded-2xl focus-visible:rounded-2xl active:rounded-2xl active:scale-95 cursor-pointer tabular-nums ${focusRingClass} ${
              isPressed ? 'rounded-2xl scale-95' : 'rounded-[24px] sm:rounded-[26px]'
            } ${
              isEq
                ? 'text-white hover:opacity-92'
                : `${keyNumClass} ${isOp ? keyOpTextClass : ''}`
            }`}
            style={isEq ? { backgroundColor: accentOrange } : undefined}
          >
            {key === '⌫' ? (
              <Delete className="h-[19px] w-[19px]" strokeWidth={1.75} />
            ) : (
              getStandardKeyDisplay(key)
            )}
          </button>
        );
      })}
    </div>
  );

  const renderCurrencyPanel = () => (
    <div className="flex flex-1 min-h-0 flex-col justify-between gap-4">
      <div className="space-y-2.5">
        {curRows.map((code, idx) => {
          const isActive = idx === convActiveIdx;
          const rate = rateInfo.rates[code] ?? 1;
          const baseRate = rateInfo.rates[activeCurBase] ?? 1;
          const val = isActive
            ? convInput
            : formatCalcNumber((convNumeric * rate) / (baseRate || 1));
          return (
            <div
              key={`${idx}-${code}`}
              role="button"
              tabIndex={0}
              onClick={() => setConvActiveIdx(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setConvActiveIdx(idx);
                }
              }}
              className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 transition cursor-pointer ${focusRingClass} ${
                isActive
                  ? cardClass
                  : systemDark
                  ? 'hover:bg-white/[0.04]'
                  : 'hover:bg-black/[0.03]'
              }`}
            >
              <div onClick={(e) => e.stopPropagation()} className="min-w-[138px]">
                <MacSelect
                  value={code}
                  onChange={(nextCode) => {
                    setCurRows((prev) => {
                      const copy: [string, string, string] = [...prev] as [string, string, string];
                      copy[idx] = nextCode;
                      return copy;
                    });
                    if (idx === 0) onUpdate({ baseCurrency: nextCode });
                    if (idx === 1) onUpdate({ targetCurrency: nextCode });
                  }}
                  options={SUPPORTED_CURRENCIES.map((c) => ({
                    value: c.code,
                    label: isZh ? `${c.nameZh} ${c.code}` : `${c.code} ${c.nameEn}`,
                  }))}
                  dark={systemDark}
                  size="none"
                  variant="plain"
                  className="text-[14px] font-semibold"
                />
              </div>
              <div
                className={`truncate text-right text-[26px] sm:text-[30px] font-semibold tracking-tight tabular-nums ${
                  isActive ? '' : textPrimary
                }`}
                style={isActive ? { color: accentOrange } : undefined}
              >
                {val}
              </div>
            </div>
          );
        })}

        <div className={`flex items-center justify-center gap-2 pt-1 text-[11.5px] ${textMuted}`}>
          <span>{formatRateUpdateDate(rateInfo, lang)}</span>
          {!rateInfo.isOfflineFallback && rateInfo.isPersistedCache && (
            <span className="opacity-75">· {isZh ? '本地缓存' : 'Cached'}</span>
          )}
        </div>
      </div>

      {renderConvKeypad()}
    </div>
  );

  const renderUnitPanel = (category: ExtendedUnitCategory) => {
    const defs = EXTENDED_UNIT_DEFINITIONS[category];
    const rowCount = Math.min(4, defs.length);
    const savedRowIds = unitRowsByCat[category];
    const rowIds = Array.from({ length: rowCount }, (_, i) => {
      const candidate = savedRowIds?.[i];
      if (candidate && defs.some((d) => d.id === candidate)) return candidate;
      return defs[i].id;
    });
    const safeIdx = Math.min(convActiveIdx, rowIds.length - 1);
    const activeDef = defs.find((d) => d.id === rowIds[safeIdx]) ?? defs[0];

    return (
      <div className="flex flex-1 min-h-0 flex-col justify-between gap-4">
        <div className="space-y-2.5">
          {rowIds.map((unitId, idx) => {
            const def = defs.find((d) => d.id === unitId) ?? defs[0];
            const isActive = idx === safeIdx;
            const val = isActive
              ? convInput
              : formatCalcNumber(convertUnit(convNumeric, category, activeDef.id, def.id));
            return (
              <div
                key={`${category}-${idx}`}
                role="button"
                tabIndex={0}
                onClick={() => setConvActiveIdx(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setConvActiveIdx(idx);
                  }
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition cursor-pointer ${focusRingClass} ${
                  isActive
                    ? cardClass
                    : systemDark
                    ? 'hover:bg-white/[0.04]'
                    : 'hover:bg-black/[0.03]'
                }`}
              >
                <div onClick={(e) => e.stopPropagation()} className="min-w-[142px]">
                  <MacSelect
                    value={def.id}
                    onChange={(nextId) => {
                      setUnitRowsByCat((prev) => {
                        const nextRows = [...rowIds];
                        nextRows[idx] = nextId;
                        return { ...prev, [category]: nextRows };
                      });
                    }}
                    options={defs.map((u) => ({
                      value: u.id,
                      label: isZh ? u.labelZh : u.labelEn,
                    }))}
                    dark={systemDark}
                    size="none"
                    variant="plain"
                    className="text-[14px] font-semibold"
                  />
                </div>
                <span
                  className={`truncate text-[26px] sm:text-[30px] font-semibold tracking-tight tabular-nums ${
                    isActive ? '' : textPrimary
                  }`}
                  style={isActive ? { color: activeBlue } : undefined}
                >
                  {val}
                </span>
              </div>
            );
          })}
          <p className={`pt-1 text-center text-[11.5px] ${textMuted}`}>
            {isZh ? '点击单位名可切换（含英寸/英尺等），点击数值行切换输入' : 'Click unit to change, click row to switch input'}
          </p>
        </div>

        {renderConvKeypad()}
      </div>
    );
  };

  const renderRadixPanel = () => {
    const res = convertRadix(radixInput, radixBase);
    const rows: Array<{ base: RadixBase; label: string; value: string }> = [
      { base: 10, label: isZh ? '十进制 DEC' : 'DEC', value: res.dec },
      { base: 16, label: isZh ? '十六进制 HEX' : 'HEX', value: res.hex },
      { base: 2, label: isZh ? '二进制 BIN' : 'BIN', value: res.bin },
      { base: 8, label: isZh ? '八进制 OCT' : 'OCT', value: res.oct },
    ];
    return (
      <div className="flex flex-1 flex-col justify-start gap-4 py-2">
        <div className={`rounded-2xl p-4 ${cardClass}`}>
          <label htmlFor="calc-radix-input" className={`mb-2 block text-[12px] font-medium ${textMuted}`}>
            {isZh ? `输入数值（当前 ${radixBase} 进制）` : `Input value (Base ${radixBase})`}
          </label>
          <input
            id="calc-radix-input"
            type="text"
            value={radixInput}
            onChange={(e) => setRadixInput(e.target.value)}
            className={`w-full border-b bg-transparent pb-2 font-mono text-[26px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
          />
          {!res.valid && (
            <p className="mt-2 text-[12px] text-[#ff3b30]">
              {isZh ? '当前输入不符合所选进制规则' : 'Invalid digits for selected base'}
            </p>
          )}
        </div>

        <div className="space-y-2.5">
          {rows.map((row) => {
            const active = row.base === radixBase;
            return (
              <div
                key={row.base}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (res.valid && row.value !== '-') {
                    setRadixInput(row.value);
                  }
                  setRadixBase(row.base);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (res.valid && row.value !== '-') {
                      setRadixInput(row.value);
                    }
                    setRadixBase(row.base);
                  }
                }}
                className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 transition cursor-pointer ${focusRingClass} ${
                  active
                    ? systemDark
                      ? 'bg-[#ff453a]/18'
                      : 'bg-[#ff3b30]/10'
                    : cardClass
                }`}
              >
                <span className={`text-[12.5px] font-medium ${textMuted}`}>{row.label}</span>
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`truncate font-mono text-[17px] font-semibold tabular-nums ${textPrimary}`}>
                    {row.value}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleCopyText(row.value);
                    }}
                    className={`rounded-lg p-1.5 transition cursor-pointer ${keyFnClass}`}
                    title={t.calculatorCopyResult}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderRmbPanel = () => {
    const rmbText =
      amountWordLang === 'zh'
        ? numberToChineseRMB(Number(rmbInput))
        : numberToEnglishWords(Number(rmbInput));
    return (
      <div className="flex flex-1 flex-col gap-4 py-2">
        <div className={`inline-flex self-start rounded-full p-0.5 ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'}`}>
          {([
            { id: 'zh', label: isZh ? '人民币大写' : 'Chinese RMB' },
            { id: 'en', label: 'English Words' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAmountWordLang(tab.id)}
              className={`rounded-full px-3.5 py-1 text-[12px] font-medium transition cursor-pointer ${
                amountWordLang === tab.id ? 'text-white shadow-xs' : textMuted
              }`}
              style={amountWordLang === tab.id ? { backgroundColor: activeBlue } : undefined}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className={`rounded-2xl p-5 ${cardClass}`}>
          <label htmlFor="calc-rmb-input" className={`mb-2 block text-[12px] font-medium ${textMuted}`}>
            {amountWordLang === 'zh' ? '小写金额（元）' : 'Amount (USD)'}
          </label>
          <input
            id="calc-rmb-input"
            type="number"
            step="0.01"
            value={rmbInput}
            onChange={(e) => setRmbInput(e.target.value)}
            className={`w-full border-b bg-transparent pb-2 text-[32px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
          />
        </div>

        <div className={`rounded-2xl p-5 ${cardClass}`}>
          <div className="mb-2 flex items-center justify-between">
            <span className={`text-[12px] font-medium ${textMuted}`}>
              {amountWordLang === 'zh' ? '财务中文大写' : 'Written Amount'}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyText(rmbText)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-medium transition cursor-pointer ${keyFnClass}`}
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#34c759]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? t.calculatorCopied : t.calculatorCopyResult}</span>
            </button>
          </div>
          <div className={`text-[21px] font-semibold leading-relaxed ${textPrimary}`}>
            {rmbText}
          </div>
        </div>
      </div>
    );
  };

  const renderTaxPanel = () => {
    const meta: Record<
      TaxRegion,
      {
        label: string;
        symbol: string;
        grossLabel: string;
        ded1Label: string;
        ded2Label?: string;
        taxLabel: string;
        note: string;
      }
    > = {
      CN: {
        label: isZh ? '中国大陆（月度）' : 'China Mainland (Monthly)',
        symbol: '¥',
        grossLabel: isZh ? '税前月薪（元）' : 'Monthly Salary',
        ded1Label: isZh ? '五险一金个人（元）' : 'Social Insurance',
        ded2Label: isZh ? '专项附加扣除（元）' : 'Special Deduction',
        taxLabel: isZh ? '预估月个税' : 'Monthly Tax',
        note: isZh
          ? '按月度起征点 5,000 元及现行综合所得累进税率表估算，实际以汇算清缴为准。'
          : 'Estimated using CNY 5,000 monthly threshold and standard brackets.',
      },
      HK: {
        label: isZh ? '中国香港（年度）' : 'Hong Kong (Annual)',
        symbol: 'HK$',
        grossLabel: isZh ? '税前年薪 (HK$)' : 'Annual Income (HK$)',
        ded1Label: isZh ? '其他免税额/强积金' : 'Extra Allowance / MPF',
        taxLabel: isZh ? '预估年薪俸税' : 'Annual Tax',
        note: isZh
          ? '按基本免税额 HK$132,000，取累进税率（2%~17%）与 15% 标准税率较低者估算。'
          : 'Uses HK$132,000 basic allowance; lower of progressive or 15% standard rate.',
      },
      US: {
        label: isZh ? '美国联邦（年度）' : 'US Federal (Annual)',
        symbol: '$',
        grossLabel: isZh ? '税前年薪 (USD)' : 'Annual Income (USD)',
        ded1Label: isZh ? '401(k)/其他扣除' : '401(k) / Extra Deduction',
        taxLabel: isZh ? '联邦预估年税' : 'Federal Tax',
        note: isZh
          ? '按单身标准扣除 $14,600 及联邦 7 级累进税率估算，不含州税与 FICA。'
          : 'Single filer standard deduction ($14,600); excludes state tax and FICA.',
      },
      UK: {
        label: isZh ? '英国（年度）' : 'United Kingdom (Annual)',
        symbol: '£',
        grossLabel: isZh ? '税前年薪 (GBP)' : 'Annual Income (GBP)',
        ded1Label: isZh ? '养老金/其他扣除' : 'Pension / Extra Deduction',
        taxLabel: isZh ? '预估年所得税' : 'Income Tax',
        note: isZh
          ? '按英格兰/威尔士免税额 £12,570（超 £100k 递减）估算，不含国民保险 NI。'
          : 'England/Wales personal allowance (£12,570); excludes National Insurance.',
      },
    };
    const cfg = meta[taxRegion];
    const taxRes = calculateRegionTax(
      taxRegion,
      Number(taxSalary),
      Number(taxInsurance),
      Number(taxDeduction)
    );
    return (
      <div className="flex flex-1 flex-col gap-4 py-2">
        <div className={`flex items-center justify-between rounded-2xl px-4 py-2.5 ${cardClass}`}>
          <span className={`text-[12.5px] font-medium ${textMuted}`}>
            {isZh ? '税制地区' : 'Tax Region'}
          </span>
          <MacSelect
            value={taxRegion}
            onChange={(next) => {
              const r = next as TaxRegion;
              setTaxRegion(r);
              if (r === 'CN') {
                setTaxSalary('18000');
                setTaxInsurance('3500');
                setTaxDeduction('2000');
              } else if (r === 'HK') {
                setTaxSalary('360000');
                setTaxInsurance('18000');
                setTaxDeduction('0');
              } else if (r === 'US') {
                setTaxSalary('100000');
                setTaxInsurance('0');
                setTaxDeduction('0');
              } else {
                setTaxSalary('60000');
                setTaxInsurance('0');
                setTaxDeduction('0');
              }
            }}
            options={(['CN', 'HK', 'US', 'UK'] as TaxRegion[]).map((r) => ({
              value: r,
              label: meta[r].label,
            }))}
            dark={systemDark}
            size="none"
            variant="plain"
            className="text-[13px] font-semibold"
          />
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="calc-tax-salary" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
              {cfg.grossLabel}
            </label>
            <input
              id="calc-tax-salary"
              type="number"
              value={taxSalary}
              onChange={(e) => setTaxSalary(e.target.value)}
              className={`w-full border-b bg-transparent py-2 text-[26px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
            />
          </div>
          <div className={`grid grid-cols-1 gap-4 ${cfg.ded2Label ? 'sm:grid-cols-2' : ''}`}>
            <div>
              <label htmlFor="calc-tax-insurance" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
                {cfg.ded1Label}
              </label>
              <input
                id="calc-tax-insurance"
                type="number"
                value={taxInsurance}
                onChange={(e) => setTaxInsurance(e.target.value)}
                className={`w-full border-b bg-transparent py-2 text-[20px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
              />
            </div>
            {cfg.ded2Label && (
              <div>
                <label htmlFor="calc-tax-deduction" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
                  {cfg.ded2Label}
                </label>
                <input
                  id="calc-tax-deduction"
                  type="number"
                  value={taxDeduction}
                  onChange={(e) => setTaxDeduction(e.target.value)}
                  className={`w-full border-b bg-transparent py-2 text-[20px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
                />
              </div>
            )}
          </div>
        </div>

        <div className={`grid grid-cols-3 gap-3 rounded-2xl p-5 text-center ${cardClass}`}>
          <div>
            <div className={`text-[12px] ${textMuted}`}>{isZh ? '应纳税所得额' : 'Taxable'}</div>
            <div className={`mt-1.5 text-[17px] font-semibold tabular-nums ${textPrimary}`}>
              {cfg.symbol}{taxRes.taxable.toLocaleString()}
            </div>
          </div>
          <div>
            <div className={`text-[12px] ${textMuted}`}>{cfg.taxLabel}</div>
            <div
              className="mt-1.5 text-[17px] font-semibold tabular-nums"
              style={{ color: accentOrange }}
            >
              {cfg.symbol}{taxRes.tax.toLocaleString()}
            </div>
          </div>
          <div>
            <div className={`text-[12px] ${textMuted}`}>{isZh ? '税后实发' : 'After Tax'}</div>
            <div className="mt-1.5 text-[17px] font-semibold text-[#34c759] tabular-nums">
              {cfg.symbol}{taxRes.afterTax.toLocaleString()}
            </div>
          </div>
        </div>
        <p className={`text-[11.5px] leading-relaxed ${textMuted}`}>{cfg.note}</p>
      </div>
    );
  };

  const renderMortgagePanel = () => {
    const res = calculateMortgage(
      Number(loanAmount),
      Number(loanYears),
      Number(loanRate),
      loanMode,
      loanScale
    );
    const fmtBig = (v: number) =>
      loanScale === 10000
        ? `${(v / 10000).toFixed(2)} ${isZh ? '万' : '×10k'}`
        : `${loanCurrencySymbol}${v.toLocaleString()}`;
    return (
      <div className="flex flex-1 flex-col gap-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`inline-flex rounded-full p-0.5 ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'}`}>
            {([
              { id: 'equal_payment', label: isZh ? '等额本息' : 'Fixed Payment' },
              { id: 'equal_principal', label: isZh ? '等额本金' : 'Equal Principal' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLoanMode(m.id)}
                className={`rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                  loanMode === m.id ? 'text-white shadow-xs' : textMuted
                }`}
                style={loanMode === m.id ? { backgroundColor: activeBlue } : undefined}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {([
              { symbol: '¥', scale: 10000 as const, label: isZh ? '¥ 万元' : 'CNY ×10k' },
              { symbol: '$', scale: 1 as const, label: '$ USD' },
              { symbol: '€', scale: 1 as const, label: '€ EUR' },
              { symbol: '£', scale: 1 as const, label: '£ GBP' },
            ]).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  const prevScale = loanScale;
                  setLoanCurrencySymbol(opt.symbol);
                  setLoanScale(opt.scale);
                  const curNum = Number(loanAmount) || 0;
                  if (prevScale !== opt.scale && curNum > 0) {
                    setLoanAmount(
                      opt.scale === 1 ? String(Math.round(curNum * 10000)) : String(Number((curNum / 10000).toFixed(2)))
                    );
                  }
                }}
                className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                  loanCurrencySymbol === opt.symbol ? 'text-white' : keyFnClass
                }`}
                style={loanCurrencySymbol === opt.symbol ? { backgroundColor: accentOrange } : undefined}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="calc-loan-amount" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
              {loanScale === 10000
                ? isZh
                  ? `贷款总额（万元 · ${loanCurrencySymbol}）`
                  : `Loan Amount (×10k ${loanCurrencySymbol})`
                : isZh
                ? `贷款总额（${loanCurrencySymbol}）`
                : `Loan Amount (${loanCurrencySymbol})`}
            </label>
            <input
              id="calc-loan-amount"
              type="number"
              value={loanAmount}
              onChange={(e) => setLoanAmount(e.target.value)}
              className={`w-full border-b bg-transparent py-2 text-[26px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="calc-loan-years" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
                {isZh ? '贷款期限（年）' : 'Term (Years)'}
              </label>
              <input
                id="calc-loan-years"
                type="number"
                value={loanYears}
                onChange={(e) => setLoanYears(e.target.value)}
                className={`w-full border-b bg-transparent py-2 text-[20px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
              />
            </div>
            <div>
              <label htmlFor="calc-loan-rate" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
                {isZh ? '年利率（%）' : 'Annual Rate (%)'}
              </label>
              <input
                id="calc-loan-rate"
                type="number"
                step="0.05"
                value={loanRate}
                onChange={(e) => setLoanRate(e.target.value)}
                className={`w-full border-b bg-transparent py-2 text-[20px] font-semibold tabular-nums outline-none transition ${inputLineClass}`}
              />
            </div>
          </div>
        </div>

        <div className={`space-y-3 rounded-2xl p-5 ${cardClass}`}>
          <div className="flex items-baseline justify-between">
            <span className={`text-[13px] ${textMuted}`}>
              {loanMode === 'equal_payment'
                ? isZh
                  ? '每月月供'
                  : 'Monthly Payment'
                : isZh
                ? '首月月供（逐月递减）'
                : 'First Month Payment'}
            </span>
            <span
              className="text-[28px] font-semibold tabular-nums"
              style={{ color: accentOrange }}
            >
              {loanCurrencySymbol} {res.monthlyPayment.toLocaleString()}
            </span>
          </div>
          {loanMode === 'equal_principal' && res.lastMonthPayment !== undefined && (
            <div className={`text-right text-[12px] tabular-nums ${textMuted}`}>
              {isZh ? '末月月供：' : 'Final Month: '}
              {loanCurrencySymbol} {res.lastMonthPayment.toLocaleString()}
            </div>
          )}
          <div
            className={`flex items-center justify-between border-t pt-3 text-[12.5px] ${
              systemDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
            } ${textMuted}`}
          >
            <span>
              {isZh ? '支付利息' : 'Interest'}：{fmtBig(res.totalInterest)}
            </span>
            <span>
              {isZh ? '还款总额' : 'Total'}：{fmtBig(res.totalRepayment)}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const renderBmiPanel = () => {
    const bmiRes = bmiCalculated
      ? calculateBMI(Number(bmiHeight), Number(bmiWeight), bmiStandard)
      : null;
    return (
      <div className="flex flex-1 flex-col justify-between gap-4 py-2">
        <div className="space-y-4">
          <div className={`inline-flex self-start rounded-full p-0.5 ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'}`}>
            {([
              { id: 'cn', label: isZh ? '中国标准 (18.5/24/28)' : 'China (18.5/24/28)' },
              { id: 'who', label: isZh ? '国际 WHO (18.5/25/30)' : 'WHO (18.5/25/30)' },
            ] as const).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setBmiStandard(s.id)}
                className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                  bmiStandard === s.id ? 'text-white shadow-xs' : textMuted
                }`}
                style={bmiStandard === s.id ? { backgroundColor: activeBlue } : undefined}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[1fr_auto] items-end gap-5">
            <div>
              <label htmlFor="calc-bmi-age" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
                {isZh ? '年龄' : 'Age'}
              </label>
              <input
                id="calc-bmi-age"
                type="number"
                value={bmiAge}
                onChange={(e) => setBmiAge(e.target.value)}
                placeholder={isZh ? '请输入年龄' : 'Age'}
                className={`w-full border-b bg-transparent py-2 text-[22px] font-medium tabular-nums outline-none transition ${inputLineClass}`}
              />
            </div>
            <div>
              <div className={`mb-1.5 text-[12px] font-medium ${textMuted}`}>
                {isZh ? `性别(${bmiGender === 'male' ? '男' : '女'})` : 'Gender'}
              </div>
              <div className="flex items-center gap-2">
                {(['male', 'female'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setBmiGender(g)}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl text-[13px] font-semibold transition cursor-pointer ${
                      bmiGender === g ? 'text-white shadow-xs' : keyFnClass
                    }`}
                    style={bmiGender === g ? { backgroundColor: accentOrange } : undefined}
                  >
                    {g === 'male' ? (isZh ? '男' : 'M') : isZh ? '女' : 'F'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="calc-bmi-height" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
              {isZh ? '身高（厘米）' : 'Height (cm)'}
            </label>
            <input
              id="calc-bmi-height"
              type="number"
              value={bmiHeight}
              onChange={(e) => {
                setBmiHeight(e.target.value);
                setBmiCalculated(false);
              }}
              className={`w-full border-b bg-transparent py-2 text-[22px] font-medium tabular-nums outline-none transition ${inputLineClass}`}
            />
          </div>

          <div>
            <label htmlFor="calc-bmi-weight" className={`mb-1 block text-[12px] font-medium ${textMuted}`}>
              {isZh ? '体重（公斤）' : 'Weight (kg)'}
            </label>
            <input
              id="calc-bmi-weight"
              type="number"
              value={bmiWeight}
              onChange={(e) => {
                setBmiWeight(e.target.value);
                setBmiCalculated(false);
              }}
              className={`w-full border-b bg-transparent py-2 text-[22px] font-medium tabular-nums outline-none transition ${inputLineClass}`}
            />
          </div>

          {bmiRes ? (
            <div aria-live="polite" className={`flex items-center justify-between rounded-2xl p-4 ${cardClass}`}>
              <div>
                <div className={`text-[12px] ${textMuted}`}>{isZh ? 'BMI 指数结果' : 'BMI Result'}</div>
                <div
                  className="mt-0.5 text-[28px] font-bold tabular-nums"
                  style={{ color: accentOrange }}
                >
                  {bmiRes.value}
                </div>
              </div>
              <span
                className="rounded-full px-3.5 py-1 text-[12.5px] font-semibold"
                style={{
                  backgroundColor: `${accentOrange}1f`,
                  color: accentOrange,
                }}
              >
                {isZh ? bmiRes.levelZh : bmiRes.levelEn}
              </span>
            </div>
          ) : (
            <p className={`text-[12px] leading-relaxed ${textMuted}`}>
              <strong className={textPrimary}>BMI 指数：</strong>
              {isZh
                ? '简称体质指数，通过体重公斤除以身高米数平方得出，是衡量人体胖瘦程度及健康状况的常用标准。'
                : 'Body Mass Index (kg/m²), a common indicator of weight status.'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setBmiCalculated(true)}
          className={`h-12 w-full rounded-full text-[14px] font-semibold text-white transition motion-reduce:transition-none hover:opacity-92 active:scale-[0.98] cursor-pointer ${focusRingClass}`}
          style={{ backgroundColor: accentOrange }}
        >
          {isZh ? '开始计算' : 'Calculate'}
        </button>
      </div>
    );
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
        fullscreen ? 'p-0' : 'p-4'
      } ${isClosing ? 'pointer-events-none' : ''} ${genieBackdropClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`flex will-change-transform ${genieDialogClassName} ${
          fullscreen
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
              ? 'bg-[#1f1f22] text-[#f2f2f7] ring-1 ring-inset ring-white/[0.14]'
              : 'bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-3 top-[20px]"
            variant={systemDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={handleMinimizeClick}
            onToggleFullscreen={() => {
              setFullscreen((prev) => {
                const next = !prev;
                if (next) setHistoryOpen(true);
                return next;
              });
            }}
            fullscreen={fullscreen}
          />

          <div className="flex flex-1 min-h-0 flex-row overflow-hidden">
            {/* 左侧通顶可折叠分组侧栏 */}
            <CollapsibleSidebar
              open={leftSidebarOpen}
              widthClass="w-[168px] sm:w-[212px]"
              className={sidebarBg}
              innerClassName="select-none"
            >
              <header className="flex h-[52px] shrink-0 items-center justify-end px-3">
                <button
                  type="button"
                  onClick={() => setLeftSidebarOpen(false)}
                  aria-label={isZh ? '收起导航栏' : 'Hide sidebar'}
                  title={isZh ? '收起导航栏' : 'Hide sidebar'}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${headerIconBtnClass} ${focusRingClass}`}
                >
                  <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
                </button>
              </header>

              <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-3 pt-1 sm:px-2.5">
          <div className="space-y-0.5">
            <div className={`px-2 pb-1 text-[11px] font-medium ${textMuted}`}>
              {isZh ? '主计算' : 'Calculator'}
            </div>
            <button
              type="button"
              onClick={() => handleSelectCalcMode(false)}
              className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-[12.5px] font-medium transition cursor-pointer ${
                activeTool === null && !isScientific
                  ? 'text-white shadow-xs'
                  : `${textPrimary} hover:bg-black/[0.045] dark:hover:bg-white/[0.06]`
              }`}
              style={activeTool === null && !isScientific ? { backgroundColor: activeBlue } : undefined}
            >
              <Calculator className="h-4 w-4 shrink-0 opacity-90" />
              <span className="truncate">{isZh ? '标准计算' : 'Standard'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectCalcMode(true)}
              className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-[12.5px] font-medium transition cursor-pointer ${
                activeTool === null && isScientific
                  ? 'text-white shadow-xs'
                  : `${textPrimary} hover:bg-black/[0.045] dark:hover:bg-white/[0.06]`
              }`}
              style={activeTool === null && isScientific ? { backgroundColor: activeBlue } : undefined}
            >
              <Sigma className="h-4 w-4 shrink-0 opacity-90" />
              <span className="truncate">{isZh ? '科学计算' : 'Scientific'}</span>
            </button>
          </div>

          <div className="space-y-0.5">
            <div className={`px-2 pb-1 text-[11px] font-medium ${textMuted}`}>
              {isZh ? '常用换算' : 'Converters'}
            </div>
            {TOOL_NAV_ITEMS.filter((i) => i.group === 'convert').map((item) => {
              const Icon = item.icon;
              const active = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTool(item.id)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                    active
                      ? 'text-white shadow-xs'
                      : `${textPrimary} hover:bg-black/[0.045] dark:hover:bg-white/[0.06]`
                  }`}
                  style={active ? { backgroundColor: activeBlue } : undefined}
                >
                  <Icon className="h-4 w-4 shrink-0 opacity-85" />
                  <span className="truncate">{isZh ? item.labelZh : item.labelEn}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-0.5">
            <div className={`px-2 pb-1 text-[11px] font-medium ${textMuted}`}>
              {isZh ? '极客与生活' : 'Utilities'}
            </div>
            {TOOL_NAV_ITEMS.filter((i) => i.group === 'utility').map((item) => {
              const Icon = item.icon;
              const active = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTool(item.id)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                    active
                      ? 'text-white shadow-xs'
                      : `${textPrimary} hover:bg-black/[0.045] dark:hover:bg-white/[0.06]`
                  }`}
                  style={active ? { backgroundColor: activeBlue } : undefined}
                >
                  <Icon className="h-4 w-4 shrink-0 opacity-85" />
                  <span className="truncate">{isZh ? item.labelZh : item.labelEn}</span>
                </button>
              );
            })}
          </div>
              </div>
            </CollapsibleSidebar>

            {/* 中间无缝通顶主舞台 */}
            <div className={`flex flex-1 min-w-0 flex-col overflow-hidden ${stageBg}`}>
              <header className="grid h-[52px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:px-5">
                <div className="flex min-w-0 items-center">
                  {!leftSidebarOpen && (
                    <button
                      type="button"
                      onClick={() => setLeftSidebarOpen(true)}
                      aria-label={isZh ? '展开导航栏' : 'Show sidebar'}
                      title={isZh ? '展开导航栏' : 'Show sidebar'}
                      className={`ml-[68px] flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition cursor-pointer sm:ml-[64px] ${headerIconBtnClass} ${focusRingClass}`}
                    >
                      <PanelLeft className="h-[15px] w-[15px] stroke-[1.75]" />
                    </button>
                  )}
                </div>

                <span className={`truncate text-center text-[13.5px] font-semibold ${textPrimary}`}>
                  {activeToolMeta
                    ? isZh
                      ? activeToolMeta.labelZh
                      : activeToolMeta.labelEn
                    : isScientific
                    ? `${t.calculatorWidget} · ${t.calculatorScientific}`
                    : t.calculatorWidget}
                </span>

                <div className="flex shrink-0 items-center justify-end gap-1.5">
                  {activeTool === 'currency' && (
                    <button
                      type="button"
                      onClick={() => void loadRates(activeCurBase, true)}
                      disabled={refreshingRates}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${keyFnClass} ${focusRingClass}`}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          refreshingRates ? 'animate-spin motion-reduce:animate-none' : ''
                        }`}
                      />
                      <span className="hidden sm:inline">{t.calculatorRefreshRate}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setHistoryOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${focusRingClass} ${
                      historyOpen ? 'text-white' : keyFnClass
                    }`}
                    style={historyOpen ? { backgroundColor: activeBlue } : undefined}
                    title={t.calculatorHistory}
                  >
                    <History className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t.calculatorHistory}</span>
                    {historyList.length > 0 && (
                      <span className="tabular-nums opacity-85">({historyList.length})</span>
                    )}
                  </button>
                </div>
              </header>

              <div className="flex flex-1 min-h-0 flex-col justify-between gap-4 overflow-y-auto px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
          {activeTool === null ? (
            <div
              className={`mx-auto flex w-full flex-1 min-h-0 flex-col justify-center gap-3.5 sm:gap-4 ${
                isScientific ? 'max-w-[900px]' : 'max-w-[540px]'
              }`}
            >
              {/* 双行实时预览显示屏（输入中上大下小预览，按 = 后上小下大聚焦结果） */}
              <div className={`relative flex min-h-[126px] flex-col justify-between rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 ${cardClass}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(copyableCalcText)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${keyFnClass}`}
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
                    {memoryVal !== null && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                        style={{ backgroundColor: `${activeBlue}1f`, color: activeBlue }}
                      >
                        M: {formatCalcNumber(memoryVal)}
                      </span>
                    )}
                    {isScientific && (
                      <span className={`text-[11px] font-medium ${textMuted}`}>
                        {angleUnit.toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1 flex flex-col items-end justify-end text-right">
                  {evaluated ? (
                    <div
                      ref={exprScrollRef}
                      role="button"
                      tabIndex={0}
                      title={isZh ? '点击重新编辑算式' : 'Click to edit expression'}
                      data-tooltip-side="top"
                      onClick={handleFocusExprEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleFocusExprEdit();
                        }
                      }}
                      className={`max-w-full whitespace-nowrap leading-tight tracking-tight tabular-nums ${displayExprClass} truncate cursor-pointer hover:opacity-75 ${focusRingClass}`}
                    >
                      {formatPowerDisplay(expr, evaluated)}
                    </div>
                  ) : (
                    <input
                      ref={exprInputRef}
                      type="text"
                      value={expr}
                      spellCheck={false}
                      autoComplete="off"
                      aria-label={isZh ? '计算表达式' : 'Calculator expression'}
                      onChange={handleExprInputChange}
                      onKeyDown={handleExprInputKeyDown}
                      onClick={(e) => syncExprCaret(e.currentTarget)}
                      onKeyUp={(e) => syncExprCaret(e.currentTarget)}
                      onSelect={(e) => syncExprCaret(e.currentTarget)}
                      onFocus={(e) => syncExprCaret(e.currentTarget)}
                      className={`w-full border-0 bg-transparent p-0 text-right leading-tight tracking-tight tabular-nums outline-none ${displayExprClass}`}
                    />
                  )}
                  <div
                    aria-live="polite"
                    className={`mt-1 min-h-[28px] w-full truncate leading-tight tracking-tight tabular-nums transition-opacity duration-150 motion-reduce:transition-none ${displayResultClass} ${
                      livePreview ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    {livePreview ? (livePreview === 'Error' ? 'Error' : `= ${livePreview}`) : ' '}
                  </div>
                </div>
              </div>

              {/* 键盘矩阵：科学模式左 4×5 双屏切换 + 右 4×5 标准数字键 */}
              <div
                className={`grid flex-1 min-h-[268px] max-h-[420px] gap-3 sm:gap-4 ${
                  isScientific ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {isScientific && (
                  <div className="relative flex flex-col gap-2">
                    <style>{`
                      @keyframes tabos-sci-ripple-wave {
                        0% { transform: scale(0.18); opacity: 0.55; }
                        100% { transform: scale(2.8); opacity: 0; }
                      }
                      @keyframes tabos-sci-key-ripple {
                        0% { opacity: 0.22; transform: scale(0.84); }
                        62% { opacity: 1; transform: scale(1.03); }
                        100% { opacity: 1; transform: scale(1); }
                      }
                      @media (prefers-reduced-motion: reduce) {
                        .tabos-sci-ripple-wave,
                        .tabos-sci-key-ripple {
                          animation: none !important;
                        }
                      }
                    `}</style>
                    <div className="relative grid flex-1 grid-cols-4 grid-rows-5 gap-2">
                      {sciRippleTick > 0 && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[22px]"
                        >
                          <span
                            key={`sci-wave-${sciRippleTick}`}
                            className="tabos-sci-ripple-wave pointer-events-none absolute -left-[22%] -top-[28%] h-[210px] w-[210px] rounded-full"
                            style={{
                              transformOrigin: 'center center',
                              background:
                                sciPage === 1
                                  ? systemDark
                                    ? 'radial-gradient(circle, rgba(255,69,58,0.28) 0%, rgba(255,69,58,0.12) 48%, rgba(255,69,58,0) 72%)'
                                    : 'radial-gradient(circle, rgba(255,59,48,0.24) 0%, rgba(255,59,48,0.1) 48%, rgba(255,59,48,0) 72%)'
                                  : systemDark
                                  ? 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.08) 48%, rgba(255,255,255,0) 72%)'
                                  : 'radial-gradient(circle, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.04) 48%, rgba(0,0,0,0) 72%)',
                              animation: 'tabos-sci-ripple-wave 520ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
                            }}
                          />
                        </div>
                      )}
                      {currentSciPageKeys.flat().map((key, idx) => {
                        const isSecond = key === '2nd';
                        const isAngle = key === 'ANGLE';
                        const isPressed = pressedKey === key;
                        const label = isAngle ? angleUnit.toUpperCase() : key;
                        const row = Math.floor(idx / 4);
                        const col = idx % 4;
                        const rippleDelayMs = Math.round(Math.hypot(row, col) * 38);
                        const shouldAnimate = !isSecond && sciRippleTick > 0;
                        return (
                          <button
                            key={shouldAnimate ? `${key}-${sciRippleTick}` : key}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pressKey(key)}
                            className={`flex flex-col items-center justify-center ${getSciKeySizeClass(key)} transition-[border-radius,transform,background-color,color,opacity] duration-240 ease-[cubic-bezier(0.34,1.35,0.64,1)] motion-reduce:transition-none hover:rounded-2xl focus-visible:rounded-2xl active:rounded-2xl active:scale-95 cursor-pointer ${
                              shouldAnimate ? 'tabos-sci-key-ripple' : ''
                            } ${
                              isPressed ? 'rounded-2xl scale-95' : 'rounded-[36px]'
                            } ${
                              isSecond && sciPage === 1
                                ? 'text-white shadow-xs'
                                : isAngle
                                ? `${keyFnClass} ${keyOpTextClass}`
                                : keyFnClass
                            }`}
                            style={{
                              ...(isSecond && sciPage === 1 ? { backgroundColor: accentOrange } : undefined),
                              ...(shouldAnimate
                                ? {
                                    animation: `tabos-sci-key-ripple 320ms cubic-bezier(0.22, 1, 0.36, 1) ${rippleDelayMs}ms both`,
                                  }
                                : undefined),
                            }}
                          >
                            <span>{label}</span>
                            {isSecond && (
                              <span className="mt-0.5 flex items-center gap-1">
                                <span
                                  className={`h-1 w-1 rounded-full ${
                                    sciPage === 0
                                      ? systemDark
                                        ? 'bg-white'
                                        : 'bg-[#ff6900]'
                                      : 'bg-white/45'
                                  }`}
                                />
                                <span
                                  className={`h-1 w-1 rounded-full ${
                                    sciPage === 1 ? 'bg-white' : systemDark ? 'bg-white/30' : 'bg-black/20'
                                  }`}
                                />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-4 grid-rows-5 gap-2">
                  {STANDARD_KEYS.flat().map((key) => {
                    const isEq = key === '=';
                    const isOp = ['AC', '%', '÷', '⌫', '×', '-', '+'].includes(key);
                    const isPressed = pressedKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={key === '⌫' ? t.delete : key}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => pressKey(key)}
                        className={`flex items-center justify-center ${getStandardKeySizeClass(key)} transition-[border-radius,transform,background-color,color,opacity] duration-240 ease-[cubic-bezier(0.34,1.35,0.64,1)] motion-reduce:transition-none hover:rounded-2xl focus-visible:rounded-2xl active:rounded-2xl active:scale-95 cursor-pointer tabular-nums ${focusRingClass} ${
                          isPressed ? 'rounded-2xl scale-95' : 'rounded-[36px]'
                        } ${
                          isEq
                            ? 'text-white hover:opacity-92'
                            : `${keyNumClass} ${isOp ? keyOpTextClass : ''}`
                        }`}
                        style={isEq ? { backgroundColor: accentOrange } : undefined}
                      >
                        {key === '⌫' ? (
              <Delete className="h-[19px] w-[19px]" strokeWidth={1.75} />
            ) : (
              getStandardKeyDisplay(key)
            )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={`text-center text-[11px] opacity-65 ${textMuted}`}>
                {isScientific && sciPage === 1
                  ? isZh
                    ? '提示：yroot(x,n)、nPr(n,r)、nCr(n,r) 支持用键盘逗号分隔参数'
                    : 'Tip: yroot(x,n), nPr(n,r), nCr(n,r) accept comma-separated arguments'
                  : t.calculatorKeyboardTip}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-[540px] flex-1 min-h-0 flex-col">
              {activeTool === 'currency' && renderCurrencyPanel()}
              {isExtendedUnitCategory(activeTool) && renderUnitPanel(activeTool)}
              {activeTool === 'radix' && renderRadixPanel()}
              {activeTool === 'rmb' && renderRmbPanel()}
              {activeTool === 'tax' && renderTaxPanel()}
              {activeTool === 'mortgage' && renderMortgagePanel()}
              {activeTool === 'bmi' && renderBmiPanel()}
            </div>
          )}
              </div>
            </div>

        {/* 右侧可折叠历史纸带抽屉（普通弹窗与全屏均可随时开合） */}
        <aside
          inert={!historyOpen}
          className={`shrink-0 overflow-hidden transition-[width,opacity,border-color] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${sidebarBg} ${
            historyOpen
              ? 'w-[228px] sm:w-[248px] border-l opacity-100'
              : 'w-0 border-l-0 opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex h-full w-[228px] sm:w-[248px] flex-col">
            <div className="flex h-[52px] shrink-0 items-center justify-between px-4">
              <span className={`text-[12.5px] font-semibold ${textPrimary}`}>
                {t.calculatorHistory} ({historyList.length})
              </span>
              {historyList.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className={`text-[12px] transition cursor-pointer ${textMuted} hover:opacity-80`}
                >
                  {t.calculatorClearHistory}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {historyList.length === 0 ? (
                <div className={`py-12 text-center text-[12px] ${textMuted}`}>
                  {t.calculatorHistoryEmpty}
                </div>
              ) : (
                historyList.map((item) => (
                  <div
                    key={item.id}
                    className={`group relative rounded-xl transition ${
                      systemDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.045]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyHistory(item)}
                      className={`w-full rounded-xl px-3 py-2.5 text-right cursor-pointer ${focusRingClass}`}
                    >
                      <div className={`truncate pl-6 text-[11.5px] tabular-nums ${textMuted}`}>
                        {formatPowerDisplay(item.expression)} =
                      </div>
                      <div className={`truncate text-[16px] font-semibold tabular-nums ${textPrimary}`}>
                        {item.result}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteHistoryItem(item.id);
                      }}
                      aria-label={t.delete}
                      className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-md opacity-40 transition hover:opacity-100 focus-visible:opacity-100 cursor-pointer ${focusRingClass} ${
                        systemDark
                          ? 'text-white/75 hover:bg-white/12 hover:text-white'
                          : 'text-[#636366] hover:bg-black/8 hover:text-[#1c1c1e]'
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
          </div>
        </div>
      </div>
    </div>
  );
};
