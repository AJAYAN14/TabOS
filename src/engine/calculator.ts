import type { CalculatorAngleUnit, UnitCategory } from '../types';

export interface UnitDefinition {
  id: string;
  labelZh: string;
  labelEn: string;
  toBase: (val: number) => number;
  fromBase: (base: number) => number;
}

export type ExtendedUnitCategory =
  | UnitCategory
  | 'area'
  | 'volume'
  | 'speed'
  | 'time';

export const UNIT_DEFINITIONS: Record<UnitCategory, UnitDefinition[]> = {
  length: [
    { id: 'm', labelZh: '米 (m)', labelEn: 'Meter (m)', toBase: (v) => v, fromBase: (b) => b },
    { id: 'km', labelZh: '千米 (km)', labelEn: 'Kilometer (km)', toBase: (v) => v * 1000, fromBase: (b) => b / 1000 },
    { id: 'cm', labelZh: '厘米 (cm)', labelEn: 'Centimeter (cm)', toBase: (v) => v / 100, fromBase: (b) => b * 100 },
    { id: 'mm', labelZh: '毫米 (mm)', labelEn: 'Millimeter (mm)', toBase: (v) => v / 1000, fromBase: (b) => b * 1000 },
    { id: 'in', labelZh: '英寸 (in)', labelEn: 'Inch (in)', toBase: (v) => v * 0.0254, fromBase: (b) => b / 0.0254 },
    { id: 'ft', labelZh: '英尺 (ft)', labelEn: 'Foot (ft)', toBase: (v) => v * 0.3048, fromBase: (b) => b / 0.3048 },
    { id: 'mi', labelZh: '英里 (mi)', labelEn: 'Mile (mi)', toBase: (v) => v * 1609.344, fromBase: (b) => b / 1609.344 },
  ],
  weight: [
    { id: 'kg', labelZh: '千克 (kg)', labelEn: 'Kilogram (kg)', toBase: (v) => v, fromBase: (b) => b },
    { id: 'g', labelZh: '克 (g)', labelEn: 'Gram (g)', toBase: (v) => v / 1000, fromBase: (b) => b * 1000 },
    { id: 'lb', labelZh: '磅 (lb)', labelEn: 'Pound (lb)', toBase: (v) => v * 0.45359237, fromBase: (b) => b / 0.45359237 },
    { id: 'oz', labelZh: '盎司 (oz)', labelEn: 'Ounce (oz)', toBase: (v) => v * 0.0283495, fromBase: (b) => b / 0.0283495 },
  ],
  temp: [
    { id: 'C', labelZh: '摄氏度 (°C)', labelEn: 'Celsius (°C)', toBase: (v) => v, fromBase: (b) => b },
    { id: 'F', labelZh: '华氏度 (°F)', labelEn: 'Fahrenheit (°F)', toBase: (v) => ((v - 32) * 5) / 9, fromBase: (b) => (b * 9) / 5 + 32 },
    { id: 'K', labelZh: '开尔文 (K)', labelEn: 'Kelvin (K)', toBase: (v) => v - 273.15, fromBase: (b) => b + 273.15 },
  ],
  storage: [
    { id: 'GB', labelZh: 'GB', labelEn: 'GB', toBase: (v) => v * 1024, fromBase: (b) => b / 1024 },
    { id: 'MB', labelZh: 'MB', labelEn: 'MB', toBase: (v) => v, fromBase: (b) => b },
    { id: 'TB', labelZh: 'TB', labelEn: 'TB', toBase: (v) => v * 1024 * 1024, fromBase: (b) => b / (1024 * 1024) },
    { id: 'KB', labelZh: 'KB', labelEn: 'KB', toBase: (v) => v / 1024, fromBase: (b) => b * 1024 },
  ],
};

export const EXTENDED_UNIT_DEFINITIONS: Record<ExtendedUnitCategory, UnitDefinition[]> = {
  ...UNIT_DEFINITIONS,
  area: [
    { id: 'm2', labelZh: '平方米 (m²)', labelEn: 'Square Meter (m²)', toBase: (v) => v, fromBase: (b) => b },
    { id: 'km2', labelZh: '平方千米 (km²)', labelEn: 'Square Kilometer (km²)', toBase: (v) => v * 1_000_000, fromBase: (b) => b / 1_000_000 },
    { id: 'mu', labelZh: '亩 (mu)', labelEn: 'Mu (mu)', toBase: (v) => v * (2000 / 3), fromBase: (b) => b / (2000 / 3) },
    { id: 'ha', labelZh: '公顷 (ha)', labelEn: 'Hectare (ha)', toBase: (v) => v * 10_000, fromBase: (b) => b / 10_000 },
    { id: 'ft2', labelZh: '平方英尺 (ft²)', labelEn: 'Square Foot (ft²)', toBase: (v) => v * 0.09290304, fromBase: (b) => b / 0.09290304 },
  ],
  volume: [
    { id: 'L', labelZh: '升 (L)', labelEn: 'Liter (L)', toBase: (v) => v, fromBase: (b) => b },
    { id: 'mL', labelZh: '毫升 (mL)', labelEn: 'Milliliter (mL)', toBase: (v) => v / 1000, fromBase: (b) => b * 1000 },
    { id: 'm3', labelZh: '立方米 (m³)', labelEn: 'Cubic Meter (m³)', toBase: (v) => v * 1000, fromBase: (b) => b / 1000 },
    { id: 'gal', labelZh: '美制加仑 (gal)', labelEn: 'US Gallon (gal)', toBase: (v) => v * 3.785411784, fromBase: (b) => b / 3.785411784 },
  ],
  speed: [
    { id: 'kmh', labelZh: '千米/时 (km/h)', labelEn: 'km/h', toBase: (v) => v / 3.6, fromBase: (b) => b * 3.6 },
    { id: 'ms', labelZh: '米/秒 (m/s)', labelEn: 'm/s', toBase: (v) => v, fromBase: (b) => b },
    { id: 'mph', labelZh: '英里/时 (mph)', labelEn: 'mph', toBase: (v) => v * 0.44704, fromBase: (b) => b / 0.44704 },
    { id: 'kn', labelZh: '节 (kn)', labelEn: 'Knot (kn)', toBase: (v) => v * 0.514444, fromBase: (b) => b / 0.514444 },
  ],
  time: [
    { id: 'h', labelZh: '小时 (h)', labelEn: 'Hour (h)', toBase: (v) => v * 3600, fromBase: (b) => b / 3600 },
    { id: 'min', labelZh: '分钟 (min)', labelEn: 'Minute (min)', toBase: (v) => v * 60, fromBase: (b) => b / 60 },
    { id: 's', labelZh: '秒 (s)', labelEn: 'Second (s)', toBase: (v) => v, fromBase: (b) => b },
    { id: 'd', labelZh: '天 (d)', labelEn: 'Day (d)', toBase: (v) => v * 86400, fromBase: (b) => b / 86400 },
  ],
};

export function convertUnit(
  value: number,
  category: ExtendedUnitCategory,
  fromId: string,
  toId: string
): number {
  if (!Number.isFinite(value)) return 0;
  const defs = EXTENDED_UNIT_DEFINITIONS[category];
  const fromDef = defs.find((d) => d.id === fromId) ?? defs[0];
  const toDef = defs.find((d) => d.id === toId) ?? defs[1] ?? defs[0];
  const base = fromDef.toBase(value);
  return toDef.fromBase(base);
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' | '^' | 'neg' | '!' }
  | { type: 'func'; value: ScientificFunc }
  | { type: 'comma' }
  | { type: 'lparen' }
  | { type: 'rparen' };

type UnaryFunc =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'sinh'
  | 'cosh'
  | 'tanh'
  | 'ln'
  | 'log'
  | 'sqrt'
  | 'cbrt'
  | 'exp'
  | 'pow10'
  | 'pow2'
  | 'abs';

type BinaryFunc = 'yroot' | 'npr' | 'ncr';

type ScientificFunc = UnaryFunc | BinaryFunc;

const BINARY_FUNCTIONS = new Set<string>(['yroot', 'npr', 'ncr']);

const FUNCTIONS = new Set<string>([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'ln',
  'log',
  'sqrt',
  'cbrt',
  'exp',
  'pow10',
  'pow2',
  'abs',
  'yroot',
  'npr',
  'ncr',
]);

function factorial(n: number): number | null {
  if (!Number.isInteger(n) || n < 0 || n > 170) return null;
  let res = 1;
  for (let i = 2; i <= n; i += 1) {
    res *= i;
  }
  return res;
}

function permutation(n: number, r: number): number | null {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 170) {
    return null;
  }
  const top = factorial(n);
  const bottom = factorial(n - r);
  if (top === null || bottom === null || bottom === 0) return null;
  return top / bottom;
}

function combination(n: number, r: number): number | null {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 170) {
    return null;
  }
  const p = permutation(n, r);
  const rf = factorial(r);
  if (p === null || rf === null || rf === 0) return null;
  return p / rf;
}

function shouldInsertImplicitMul(prev: Token | undefined, nextType: Token['type']): boolean {
  if (!prev) return false;
  const prevProducesValue =
    prev.type === 'num' ||
    prev.type === 'rparen' ||
    (prev.type === 'op' && prev.value === '!');
  if (!prevProducesValue) return false;
  return nextType === 'lparen' || nextType === 'func' || nextType === 'num';
}

export interface EvaluateOptions {
  angleUnit?: CalculatorAngleUnit;
  ans?: number;
}

const DIGIT_TO_SUPERSCRIPT: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
};

const SUPERSCRIPT_TO_ASCII: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁻': '-',
};

/**
 * 将幂运算 `^` 后的纯整数指数（含可选负号）格式化为 Unicode 上标字符。
 * 指数后紧跟小数点或 `^` 时保留原样；`commitTrailing` 为 `false` 时，末尾仍在输入中的指数也保留原样。
 */
export function formatPowerDisplay(expr: string, commitTrailing = true): string {
  const pattern = commitTrailing ? /\^(-?\d+)(?![0-9.^])/g : /\^(-?\d+)(?![0-9.^]|$)/g;
  return expr.replace(pattern, (_match, exp: string) => {
    let out = '';
    for (const ch of exp) {
      out += DIGIT_TO_SUPERSCRIPT[ch] ?? ch;
    }
    return out;
  });
}

/**
 * 安全四则与科学表达式求值（调度场算法，无 eval/Function）。
 */
export function evaluateExpression(expr: string, options?: EvaluateOptions): number | null {
  const angleUnit: CalculatorAngleUnit = options?.angleUnit ?? 'deg';
  const ansVal = options?.ans ?? 0;
  const cleaned = expr
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (sup) => {
      let raw = '';
      for (const ch of sup) {
        raw += SUPERSCRIPT_TO_ASCII[ch] ?? ch;
      }
      return `^(${raw})`;
    })
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/∛/g, 'cbrt')
    .replace(/√/g, 'sqrt')
    .replace(/\s+/g, '');
  if (!cleaned) return null;

  const tokens: Token[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    const prev = tokens[tokens.length - 1];

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        numStr += cleaned[i];
        i += 1;
      }
      if (!/^(?:\d+\.?\d*|\.\d+)$/.test(numStr)) return null;

      if (i < cleaned.length && (cleaned[i] === 'e' || cleaned[i] === 'E')) {
        const nextCh = cleaned[i + 1];
        const afterNext = cleaned[i + 2];
        const hasSignExp =
          (nextCh === '+' || nextCh === '-') && afterNext !== undefined && /[0-9]/.test(afterNext);
        const hasDigitExp = nextCh !== undefined && /[0-9]/.test(nextCh);
        if (hasSignExp || hasDigitExp) {
          numStr += cleaned[i];
          i += 1;
          if (cleaned[i] === '+' || cleaned[i] === '-') {
            numStr += cleaned[i];
            i += 1;
          }
          while (i < cleaned.length && /[0-9]/.test(cleaned[i])) {
            numStr += cleaned[i];
            i += 1;
          }
        }
      }

      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) return null;
      if (shouldInsertImplicitMul(prev, 'num')) {
        tokens.push({ type: 'op', value: '*' });
      }
      tokens.push({ type: 'num', value: parsed });
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let ident = '';
      while (i < cleaned.length && /[a-zA-Z0-9]/.test(cleaned[i])) {
        ident += cleaned[i].toLowerCase();
        i += 1;
      }
      if (ident === 'pi') {
        if (shouldInsertImplicitMul(prev, 'num')) {
          tokens.push({ type: 'op', value: '*' });
        }
        tokens.push({ type: 'num', value: Math.PI });
        continue;
      }
      if (ident === 'e') {
        if (shouldInsertImplicitMul(prev, 'num')) {
          tokens.push({ type: 'op', value: '*' });
        }
        tokens.push({ type: 'num', value: Math.E });
        continue;
      }
      if (ident === 'ans') {
        if (shouldInsertImplicitMul(prev, 'num')) {
          tokens.push({ type: 'op', value: '*' });
        }
        tokens.push({ type: 'num', value: Number.isFinite(ansVal) ? ansVal : 0 });
        continue;
      }
      if (FUNCTIONS.has(ident)) {
        if (shouldInsertImplicitMul(prev, 'func')) {
          tokens.push({ type: 'op', value: '*' });
        }
        tokens.push({ type: 'func', value: ident as ScientificFunc });
        continue;
      }
      return null;
    }

    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }

    if (ch === '(') {
      if (shouldInsertImplicitMul(prev, 'lparen')) {
        tokens.push({ type: 'op', value: '*' });
      }
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }

    if (ch === '!') {
      tokens.push({ type: 'op', value: '!' });
      i += 1;
      continue;
    }

    if (
      ch === '-' &&
      (!prev || prev.type === 'lparen' || prev.type === 'comma' || (prev.type === 'op' && prev.value !== '!'))
    ) {
      tokens.push({ type: 'op', value: 'neg' });
      i += 1;
      continue;
    }

    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch as '+' | '-' | '*' | '/' | '%' | '^' });
      i += 1;
      continue;
    }

    return null;
  }

  const output: Token[] = [];
  const ops: Token[] = [];

  const prec: Record<string, number> = {
    '+': 1,
    '-': 1,
    '*': 2,
    '/': 2,
    '%': 2,
    neg: 3,
    '^': 4,
    '!': 5,
  };

  const isRightAssoc = (op: string) => op === '^' || op === 'neg';

  for (const tok of tokens) {
    if (tok.type === 'num') {
      output.push(tok);
    } else if (tok.type === 'func') {
      ops.push(tok);
    } else if (tok.type === 'comma') {
      while (ops.length > 0 && ops[ops.length - 1].type !== 'lparen') {
        output.push(ops.pop()!);
      }
      if (ops.length === 0) return null;
    } else if (tok.type === 'lparen') {
      ops.push(tok);
    } else if (tok.type === 'rparen') {
      while (ops.length > 0 && ops[ops.length - 1].type !== 'lparen') {
        output.push(ops.pop()!);
      }
      if (ops.pop()?.type !== 'lparen') return null;
      if (ops.length > 0 && ops[ops.length - 1].type === 'func') {
        output.push(ops.pop()!);
      }
    } else if (tok.type === 'op') {
      if (tok.value === '!') {
        while (
          ops.length > 0 &&
          ops[ops.length - 1].type === 'op' &&
          prec[(ops[ops.length - 1] as { value: string }).value] >= prec['!']
        ) {
          output.push(ops.pop()!);
        }
        output.push(tok);
        continue;
      }

      if (tok.value === 'neg') {
        ops.push(tok);
        continue;
      }

      while (ops.length > 0) {
        const top = ops[ops.length - 1];
        if (top.type === 'func') {
          output.push(ops.pop()!);
          continue;
        }
        if (top.type === 'op') {
          const topPrec = prec[top.value];
          const curPrec = prec[tok.value];
          if (topPrec > curPrec || (topPrec === curPrec && !isRightAssoc(tok.value))) {
            output.push(ops.pop()!);
            continue;
          }
        }
        break;
      }
      ops.push(tok);
    }
  }

  while (ops.length > 0) {
    const op = ops.pop()!;
    if (op.type === 'lparen' || op.type === 'rparen' || op.type === 'comma') return null;
    output.push(op);
  }

  const stack: number[] = [];
  const toRad = (v: number) => (angleUnit === 'deg' ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (angleUnit === 'deg' ? (v * 180) / Math.PI : v);

  for (const item of output) {
    if (item.type === 'num') {
      stack.push(item.value);
      continue;
    }

    if (item.type === 'func') {
      if (BINARY_FUNCTIONS.has(item.value)) {
        if (stack.length < 2) return null;
        const b = stack.pop()!;
        const a = stack.pop()!;
        let res: number | null = null;
        switch (item.value) {
          case 'yroot':
            if (b === 0) return null;
            if (a < 0 && Number.isInteger(b) && Math.abs(b % 2) === 1) {
              res = -Math.pow(-a, 1 / b);
            } else {
              res = Math.pow(a, 1 / b);
            }
            break;
          case 'npr':
            res = permutation(a, b);
            break;
          case 'ncr':
            res = combination(a, b);
            break;
        }
        if (res === null || !Number.isFinite(res)) return null;
        stack.push(res);
        continue;
      }

      if (stack.length < 1) return null;
      const a = stack.pop()!;
      let res: number;
      switch (item.value) {
        case 'sin':
          res = Math.sin(toRad(a));
          break;
        case 'cos':
          res = Math.cos(toRad(a));
          break;
        case 'tan': {
          const cosVal = Math.cos(toRad(a));
          if (Math.abs(cosVal) < 1e-12) return null;
          res = Math.tan(toRad(a));
          break;
        }
        case 'asin':
          if (a < -1 || a > 1) return null;
          res = fromRad(Math.asin(a));
          break;
        case 'acos':
          if (a < -1 || a > 1) return null;
          res = fromRad(Math.acos(a));
          break;
        case 'atan':
          res = fromRad(Math.atan(a));
          break;
        case 'sinh':
          res = Math.sinh(a);
          break;
        case 'cosh':
          res = Math.cosh(a);
          break;
        case 'tanh':
          res = Math.tanh(a);
          break;
        case 'ln':
          if (a <= 0) return null;
          res = Math.log(a);
          break;
        case 'log':
          if (a <= 0) return null;
          res = Math.log10(a);
          break;
        case 'sqrt':
          if (a < 0) return null;
          res = Math.sqrt(a);
          break;
        case 'cbrt':
          res = Math.cbrt(a);
          break;
        case 'exp':
          res = Math.exp(a);
          break;
        case 'pow10':
          res = Math.pow(10, a);
          break;
        case 'pow2':
          res = Math.pow(2, a);
          break;
        case 'abs':
          res = Math.abs(a);
          break;
        default:
          return null;
      }
      if (!Number.isFinite(res)) return null;
      stack.push(res);
      continue;
    }

    if (item.type !== 'op') continue;

    if (item.value === 'neg') {
      if (stack.length < 1) return null;
      stack.push(-stack.pop()!);
      continue;
    }

    if (item.value === '!') {
      if (stack.length < 1) return null;
      const fact = factorial(stack.pop()!);
      if (fact === null || !Number.isFinite(fact)) return null;
      stack.push(fact);
      continue;
    }

    if (stack.length < 2) return null;
    const b = stack.pop()!;
    const a = stack.pop()!;
    switch (item.value) {
      case '+':
        stack.push(a + b);
        break;
      case '-':
        stack.push(a - b);
        break;
      case '*':
        stack.push(a * b);
        break;
      case '/':
        if (b === 0) return null;
        stack.push(a / b);
        break;
      case '%':
        if (b === 0) return null;
        stack.push(a % b);
        break;
      case '^':
        stack.push(Math.pow(a, b));
        break;
    }
  }

  if (stack.length !== 1 || !Number.isFinite(stack[0])) return null;
  const finalVal = Math.abs(stack[0]) < 1e-14 ? 0 : stack[0];
  return Number(finalVal.toPrecision(12));
}

export function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  const normalized = Math.abs(num) < 1e-14 ? 0 : num;
  const rounded = Number(normalized.toPrecision(10));
  if (Math.abs(rounded) >= 1e10 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-6)) {
    return rounded.toExponential(4);
  }
  return String(rounded);
}

export type RadixBase = 2 | 8 | 10 | 16;

export interface RadixConversionResult {
  valid: boolean;
  bin: string;
  oct: string;
  dec: string;
  hex: string;
}

export function convertRadix(raw: string, fromBase: RadixBase): RadixConversionResult {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) {
    return { valid: true, bin: '0', oct: '0', dec: '0', hex: '0' };
  }
  const patterns: Record<RadixBase, RegExp> = {
    2: /^-?[01]+$/,
    8: /^-?[0-7]+$/,
    10: /^-?\d+$/,
    16: /^-?[0-9a-fA-F]+$/,
  };
  if (!patterns[fromBase].test(cleaned)) {
    return { valid: false, bin: '-', oct: '-', dec: '-', hex: '-' };
  }
  const parsed = Number.parseInt(cleaned, fromBase);
  if (!Number.isSafeInteger(parsed)) {
    return { valid: false, bin: '-', oct: '-', dec: '-', hex: '-' };
  }
  return {
    valid: true,
    bin: parsed.toString(2),
    oct: parsed.toString(8),
    dec: parsed.toString(10),
    hex: parsed.toString(16).toUpperCase(),
  };
}

export function numberToChineseRMB(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0 || amount >= 1e12) {
    return '请输入有效金额';
  }
  const rounded = Math.round(amount * 100);
  if (rounded === 0) return '零元整';

  const digit = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  const radices = ['', '拾', '佰', '仟'];
  const bigRadices = ['', '万', '亿'];

  const intPart = Math.floor(rounded / 100);
  const jiao = Math.floor((rounded % 100) / 10);
  const fen = rounded % 10;

  let intStr = '';
  if (intPart > 0) {
    const numStr = String(intPart);
    let zeroCount = 0;
    for (let i = 0; i < numStr.length; i += 1) {
      const p = numStr.length - i - 1;
      const q = Math.floor(p / 4);
      const m = p % 4;
      const d = Number(numStr[i]);
      if (d === 0) {
        zeroCount += 1;
      } else {
        if (zeroCount > 0) intStr += digit[0];
        zeroCount = 0;
        intStr += digit[d] + radices[m];
      }
      if (m === 0 && zeroCount < 4) {
        intStr += bigRadices[q];
      }
    }
    intStr += '元';
  }

  let fracStr = '';
  if (jiao === 0 && fen === 0) {
    fracStr = '整';
  } else {
    if (jiao > 0) fracStr += `${digit[jiao]}角`;
    else if (intPart > 0 && fen > 0) fracStr += '零';
    if (fen > 0) fracStr += `${digit[fen]}分`;
  }

  return intStr + fracStr;
}

export function numberToEnglishWords(
  amount: number,
  currencyUnit = 'Dollars',
  subUnit = 'Cents'
): string {
  if (!Number.isFinite(amount) || amount < 0 || amount >= 1e12) {
    return 'Please enter a valid amount';
  }
  const totalCents = Math.round(amount * 100);
  if (totalCents === 0) return `Zero ${currencyUnit} Only`;

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const scales = ['', 'Thousand', 'Million', 'Billion'];

  const chunkToWords = (n: number): string => {
    const parts: string[] = [];
    if (n >= 100) {
      parts.push(`${ones[Math.floor(n / 100)]} Hundred`);
      n %= 100;
    }
    if (n >= 20) {
      const t = tens[Math.floor(n / 10)];
      const o = ones[n % 10];
      parts.push(o ? `${t}-${o}` : t);
    } else if (n > 0) {
      parts.push(ones[n]);
    }
    return parts.join(' ');
  };

  let intPart = Math.floor(totalCents / 100);
  const cents = totalCents % 100;
  const intParts: string[] = [];
  let scaleIdx = 0;

  while (intPart > 0) {
    const chunk = intPart % 1000;
    if (chunk > 0) {
      const words = chunkToWords(chunk);
      intParts.unshift(scales[scaleIdx] ? `${words} ${scales[scaleIdx]}` : words);
    }
    intPart = Math.floor(intPart / 1000);
    scaleIdx += 1;
  }

  const intWords = intParts.length > 0 ? `${intParts.join(' ')} ${currencyUnit}` : `Zero ${currencyUnit}`;
  if (cents === 0) return `${intWords} Only`;
  return `${intWords} and ${chunkToWords(cents)} ${subUnit}`;
}

export type TaxRegion = 'CN' | 'HK' | 'US' | 'UK';

export interface IncomeTaxResult {
  taxable: number;
  tax: number;
  afterTax: number;
}

export function calculateIncomeTax(
  monthlySalary: number,
  socialInsurance: number,
  specialDeduction: number
): IncomeTaxResult {
  const salary = Math.max(0, Number.isFinite(monthlySalary) ? monthlySalary : 0);
  const insurance = Math.max(0, Number.isFinite(socialInsurance) ? socialInsurance : 0);
  const deduction = Math.max(0, Number.isFinite(specialDeduction) ? specialDeduction : 0);
  const taxable = Math.max(0, salary - 5000 - insurance - deduction);

  let tax = 0;
  if (taxable <= 3000) tax = taxable * 0.03;
  else if (taxable <= 12000) tax = taxable * 0.1 - 210;
  else if (taxable <= 25000) tax = taxable * 0.2 - 1410;
  else if (taxable <= 35000) tax = taxable * 0.25 - 2660;
  else if (taxable <= 55000) tax = taxable * 0.3 - 4410;
  else if (taxable <= 80000) tax = taxable * 0.35 - 7160;
  else tax = taxable * 0.45 - 15160;

  return {
    taxable: Number(taxable.toFixed(2)),
    tax: Number(Math.max(0, tax).toFixed(2)),
    afterTax: Number(Math.max(0, salary - insurance - tax).toFixed(2)),
  };
}

function calcProgressiveTax(amount: number, brackets: Array<[number, number]>): number {
  let remaining = Math.max(0, amount);
  let prevCap = 0;
  let total = 0;
  for (const [cap, rate] of brackets) {
    if (remaining <= 0) break;
    const slice = Math.min(remaining, cap - prevCap);
    total += slice * rate;
    remaining -= slice;
    prevCap = cap;
  }
  return total;
}

export function calculateRegionTax(
  region: TaxRegion,
  grossIncome: number,
  deductionA: number,
  deductionB: number
): IncomeTaxResult {
  if (region === 'CN') {
    return calculateIncomeTax(grossIncome, deductionA, deductionB);
  }
  const gross = Math.max(0, Number.isFinite(grossIncome) ? grossIncome : 0);
  const extraDeduction = Math.max(0, Number.isFinite(deductionA) ? deductionA : 0);

  if (region === 'HK') {
    // 香港年度薪俸税：标准扣除额 HK$132,000，累进税率与 15% 标准税率取较低者
    const taxable = Math.max(0, gross - 132000 - extraDeduction);
    const progressive = calcProgressiveTax(taxable, [
      [50000, 0.02],
      [100000, 0.06],
      [150000, 0.1],
      [200000, 0.14],
      [Infinity, 0.17],
    ]);
    const standard = Math.max(0, gross - extraDeduction) * 0.15;
    const tax = Math.min(progressive, standard);
    return {
      taxable: Number(taxable.toFixed(2)),
      tax: Number(tax.toFixed(2)),
      afterTax: Number(Math.max(0, gross - tax).toFixed(2)),
    };
  }

  if (region === 'US') {
    // 美国联邦年度税（单身标准扣除 $14,600，不含州税及 FICA）
    const taxable = Math.max(0, gross - 14600 - extraDeduction);
    const tax = calcProgressiveTax(taxable, [
      [11600, 0.1],
      [47150, 0.12],
      [100525, 0.22],
      [191950, 0.24],
      [243725, 0.32],
      [609350, 0.35],
      [Infinity, 0.37],
    ]);
    return {
      taxable: Number(taxable.toFixed(2)),
      tax: Number(tax.toFixed(2)),
      afterTax: Number(Math.max(0, gross - tax).toFixed(2)),
    };
  }

  // 英国年度所得税（英格兰/威尔士基础免税额 £12,570，简易估算不含 NI）
  const personalAllowance =
    gross <= 100000 ? 12570 : Math.max(0, 12570 - (gross - 100000) / 2);
  const taxable = Math.max(0, gross - personalAllowance - extraDeduction);
  const tax = calcProgressiveTax(taxable, [
    [37700, 0.2],
    [112570, 0.4],
    [Infinity, 0.45],
  ]);
  return {
    taxable: Number(taxable.toFixed(2)),
    tax: Number(tax.toFixed(2)),
    afterTax: Number(Math.max(0, gross - tax).toFixed(2)),
  };
}

export type MortgageRepayMode = 'equal_payment' | 'equal_principal';

export interface MortgageResult {
  monthlyPayment: number;
  lastMonthPayment?: number;
  totalInterest: number;
  totalRepayment: number;
}

export function calculateMortgage(
  principalWan: number,
  years: number,
  annualRatePct: number,
  mode: MortgageRepayMode = 'equal_payment',
  unitScale: 10000 | 1 = 10000
): MortgageResult {
  const principal = Math.max(0, Number.isFinite(principalWan) ? principalWan : 0) * unitScale;
  const months = Math.max(1, Math.round((Number.isFinite(years) ? years : 1) * 12));
  const monthlyRate = Math.max(0, Number.isFinite(annualRatePct) ? annualRatePct : 0) / 100 / 12;

  if (principal === 0) {
    return { monthlyPayment: 0, lastMonthPayment: 0, totalInterest: 0, totalRepayment: 0 };
  }

  if (mode === 'equal_principal') {
    const monthlyPrincipal = principal / months;
    const firstMonth = monthlyPrincipal + principal * monthlyRate;
    const lastMonth = monthlyPrincipal + monthlyPrincipal * monthlyRate;
    const totalInterest = ((months + 1) * principal * monthlyRate) / 2;
    const totalRepayment = principal + totalInterest;
    return {
      monthlyPayment: Number(firstMonth.toFixed(2)),
      lastMonthPayment: Number(lastMonth.toFixed(2)),
      totalInterest: Number(totalInterest.toFixed(2)),
      totalRepayment: Number(totalRepayment.toFixed(2)),
    };
  }

  const monthlyPayment =
    monthlyRate === 0
      ? principal / months
      : (principal * monthlyRate * Math.pow(1 + monthlyRate, months)) /
        (Math.pow(1 + monthlyRate, months) - 1);
  const totalRepayment = monthlyPayment * months;
  const totalInterest = totalRepayment - principal;

  return {
    monthlyPayment: Number(monthlyPayment.toFixed(2)),
    totalInterest: Number(totalInterest.toFixed(2)),
    totalRepayment: Number(totalRepayment.toFixed(2)),
  };
}

export type BMIStandard = 'cn' | 'who';

export interface BMIResult {
  value: number;
  levelZh: '偏瘦' | '正常' | '超重' | '肥胖';
  levelEn: 'Underweight' | 'Normal' | 'Overweight' | 'Obese';
}

export function calculateBMI(
  heightCm: number,
  weightKg: number,
  standard: BMIStandard = 'cn'
): BMIResult | null {
  if (!Number.isFinite(heightCm) || !Number.isFinite(weightKg) || heightCm <= 0 || weightKg <= 0) {
    return null;
  }
  const h = heightCm / 100;
  const val = weightKg / (h * h);
  if (!Number.isFinite(val)) return null;
  const value = Number(val.toFixed(1));
  const overweightAt = standard === 'who' ? 25 : 24;
  const obeseAt = standard === 'who' ? 30 : 28;
  if (value < 18.5) return { value, levelZh: '偏瘦', levelEn: 'Underweight' };
  if (value < overweightAt) return { value, levelZh: '正常', levelEn: 'Normal' };
  if (value < obeseAt) return { value, levelZh: '超重', levelEn: 'Overweight' };
  return { value, levelZh: '肥胖', levelEn: 'Obese' };
}
