import type { UnitCategory } from '../types';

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

/**
 * 安全四则表达式求值（调度场算法，无 eval/Function）。
 */
export function evaluateExpression(expr: string): number | null {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!cleaned) return null;

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/[0-9.]/.test(ch)) {
      let num = ch;
      i += 1;
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        num += cleaned[i];
        i += 1;
      }
      if (!/^\d*\.?\d+$/.test(num) && !/^\d+\.?$/.test(num)) return null;
      tokens.push(num);
      continue;
    }

    if (ch === '-' && (tokens.length === 0 || ['+', '-', '*', '/', '%', '('].includes(tokens[tokens.length - 1]))) {
      let num = '-';
      i += 1;
      if (i >= cleaned.length || !/[0-9.]/.test(cleaned[i])) {
        if (cleaned[i] === '(') {
          tokens.push('0', '-');
          continue;
        }
        return null;
      }
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        num += cleaned[i];
        i += 1;
      }
      tokens.push(num);
      continue;
    }

    if ('+-*/%()'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    return null;
  }

  const output: (number | string)[] = [];
  const ops: string[] = [];
  const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };

  for (const tok of tokens) {
    if (tok === '(') {
      ops.push(tok);
    } else if (tok === ')') {
      while (ops.length > 0 && ops[ops.length - 1] !== '(') {
        output.push(ops.pop()!);
      }
      if (ops.pop() !== '(') return null;
    } else if (tok in prec) {
      while (
        ops.length > 0 &&
        ops[ops.length - 1] !== '(' &&
        prec[ops[ops.length - 1]] >= prec[tok]
      ) {
        output.push(ops.pop()!);
      }
      ops.push(tok);
    } else {
      const parsed = Number(tok);
      if (!Number.isFinite(parsed)) return null;
      output.push(parsed);
    }
  }

  while (ops.length > 0) {
    const op = ops.pop()!;
    if (op === '(' || op === ')') return null;
    output.push(op);
  }

  const stack: number[] = [];
  for (const item of output) {
    if (typeof item === 'number') {
      stack.push(item);
      continue;
    }
    if (stack.length < 2) return null;
    const b = stack.pop()!;
    const a = stack.pop()!;
    switch (item) {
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
      default:
        return null;
    }
  }

  if (stack.length !== 1 || !Number.isFinite(stack[0])) return null;
  return Number(stack[0].toPrecision(12));
}

export function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  const rounded = Number(num.toPrecision(10));
  if (Math.abs(rounded) >= 1e10 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-6)) {
    return rounded.toExponential(4);
  }
  return String(rounded);
}
