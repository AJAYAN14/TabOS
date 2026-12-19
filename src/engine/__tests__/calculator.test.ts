import { describe, expect, it } from 'vitest';
import { convertUnit, evaluateExpression, formatCalcNumber } from '../calculator';

describe('calculator engine', () => {
  it('evaluates basic arithmetic and precedence safely', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14);
    expect(evaluateExpression('(2 + 3) × 4 ÷ 2')).toBe(10);
    expect(evaluateExpression('-5 + 12.5')).toBe(7.5);
    expect(evaluateExpression('10 % 3')).toBe(1);
  });

  it('rejects invalid expressions and division by zero', () => {
    expect(evaluateExpression('10 / 0')).toBeNull();
    expect(evaluateExpression('2 + * 3')).toBeNull();
    expect(evaluateExpression('alert(1)')).toBeNull();
    expect(evaluateExpression('')).toBeNull();
  });

  it('converts length, weight, temperature, and storage units', () => {
    expect(convertUnit(1, 'length', 'km', 'm')).toBeCloseTo(1000);
    expect(convertUnit(100, 'temp', 'C', 'F')).toBeCloseTo(212);
    expect(convertUnit(1, 'storage', 'GB', 'MB')).toBeCloseTo(1024);
    expect(formatCalcNumber(12.34567890123)).toBe('12.3456789');
  });
});
