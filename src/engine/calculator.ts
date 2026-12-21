import type { CalculatorAngleUnit, UnitCategory } from '../types';

export interface UnitDefinition {
  id: string;
  labelZh: string;
  labelEn: string;
  toBase: (val: number) => number;
  fromBase: (base: number) => number;
}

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

export function convertUnit(
  value: number,
  category: UnitCategory,
  fromId: string,
  toId: string
): number {
  if (!Number.isFinite(value)) return 0;
  const defs = UNIT_DEFINITIONS[category];
  const fromDef = defs.find((d) => d.id === fromId) ?? defs[0];
  const toDef = defs.find((d) => d.id === toId) ?? defs[1] ?? defs[0];
  const base = fromDef.toBase(value);
  return toDef.fromBase(base);
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' | '^' | 'neg' | '!' }
  | { type: 'func'; value: ScientificFunc }
  | { type: 'lparen' }
  | { type: 'rparen' };

type ScientificFunc =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'ln'
  | 'log'
  | 'sqrt'
  | 'abs';

const FUNCTIONS = new Set<string>([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'ln',
  'log',
  'sqrt',
  'abs',
]);

function factorial(n: number): number | null {
  if (!Number.isInteger(n) || n < 0 || n > 170) return null;
  let res = 1;
  for (let i = 2; i <= n; i += 1) {
    res *= i;
  }
  return res;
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
}

/**
 * 安全四则与科学表达式求值（调度场算法，无 eval/Function）。
 */
export function evaluateExpression(expr: string, options?: EvaluateOptions): number | null {
  const angleUnit: CalculatorAngleUnit = options?.angleUnit ?? 'deg';
  const cleaned = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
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
      while (i < cleaned.length && /[a-zA-Z]/.test(cleaned[i])) {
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
      if (FUNCTIONS.has(ident)) {
        if (shouldInsertImplicitMul(prev, 'func')) {
          tokens.push({ type: 'op', value: '*' });
        }
        tokens.push({ type: 'func', value: ident as ScientificFunc });
        continue;
      }
      return null;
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

    if (ch === '-' && (!prev || prev.type === 'lparen' || (prev.type === 'op' && prev.value !== '!'))) {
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
    if (op.type === 'lparen' || op.type === 'rparen') return null;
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
        case 'abs':
          res = Math.abs(a);
          break;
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
