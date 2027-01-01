import { describe, expect, it } from 'vitest';
import {
  calculateBMI,
  calculateIncomeTax,
  calculateMortgage,
  calculateRegionTax,
  convertRadix,
  convertUnit,
  evaluateExpression,
  formatCalcNumber,
  formatPowerDisplay,
  numberToChineseRMB,
  numberToEnglishWords,
} from '../calculator';

describe('calculator engine', () => {
  it('evaluates basic arithmetic and precedence safely', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14);
    expect(evaluateExpression('(2 + 3) × 4 ÷ 2')).toBe(10);
    expect(evaluateExpression('-5 + 12.5')).toBe(7.5);
    expect(evaluateExpression('10 % 3')).toBe(1);
  });

  it('evaluates scientific functions, powers, factorials, and constants', () => {
    expect(evaluateExpression('sin(30)', { angleUnit: 'deg' })).toBe(0.5);
    expect(evaluateExpression('cos(0)', { angleUnit: 'rad' })).toBe(1);
    expect(evaluateExpression('sqrt(81) + 2^3')).toBe(17);
    expect(evaluateExpression('5!')).toBe(120);
    expect(evaluateExpression('log(1000)')).toBe(3);
    expect(evaluateExpression('2π')).toBeCloseTo(Math.PI * 2);
    expect(evaluateExpression('2³')).toBe(8);
    expect(evaluateExpression('2⁻¹⁰')).toBeCloseTo(1 / 1024);
    expect(formatPowerDisplay('2^3')).toBe('2³');
    expect(formatPowerDisplay('2^10+1')).toBe('2¹⁰+1');
    expect(formatPowerDisplay('2^-3')).toBe('2⁻³');
    expect(formatPowerDisplay('(5)^2')).toBe('(5)²');
    expect(formatPowerDisplay('2^0.5')).toBe('2^0.5');
    expect(formatPowerDisplay('2^')).toBe('2^');
    expect(formatPowerDisplay('2^3^2')).toBe('2^3²');
    expect(formatPowerDisplay('2^3', false)).toBe('2^3');
    expect(formatPowerDisplay('2^10', false)).toBe('2^10');
    expect(formatPowerDisplay('2^10+', false)).toBe('2¹⁰+');
    expect(formatPowerDisplay('2^3×4', false)).toBe('2³×4');
    expect(formatPowerDisplay('2^0.5+', false)).toBe('2^0.5+');
  });

  it('evaluates extended 2nd-screen scientific functions and Ans', () => {
    expect(evaluateExpression('cbrt(27)')).toBe(3);
    expect(evaluateExpression('yroot(8,3)')).toBeCloseTo(2);
    expect(evaluateExpression('exp(0)')).toBe(1);
    expect(evaluateExpression('pow10(3)')).toBe(1000);
    expect(evaluateExpression('pow2(5)')).toBe(32);
    expect(evaluateExpression('sinh(0)')).toBe(0);
    expect(evaluateExpression('cosh(0)')).toBe(1);
    expect(evaluateExpression('tanh(0)')).toBe(0);
    expect(evaluateExpression('npr(5,2)')).toBe(20);
    expect(evaluateExpression('ncr(5,2)')).toBe(10);
    expect(evaluateExpression('Ans * 2', { ans: 21 })).toBe(42);
  });

  it('rejects invalid expressions and division by zero', () => {
    expect(evaluateExpression('10 / 0')).toBeNull();
    expect(evaluateExpression('2 + * 3')).toBeNull();
    expect(evaluateExpression('alert(1)')).toBeNull();
    expect(evaluateExpression('sqrt(-4)')).toBeNull();
    expect(evaluateExpression('tan(90)', { angleUnit: 'deg' })).toBeNull();
    expect(evaluateExpression('ncr(3,5)')).toBeNull();
    expect(evaluateExpression('')).toBeNull();
  });

  it('converts standard and extended units', () => {
    expect(convertUnit(1, 'length', 'km', 'm')).toBeCloseTo(1000);
    expect(convertUnit(100, 'temp', 'C', 'F')).toBeCloseTo(212);
    expect(convertUnit(1, 'storage', 'GB', 'MB')).toBeCloseTo(1024);
    expect(convertUnit(1, 'area', 'ha', 'm2')).toBeCloseTo(10000);
    expect(convertUnit(1, 'volume', 'L', 'mL')).toBeCloseTo(1000);
    expect(convertUnit(36, 'speed', 'kmh', 'ms')).toBeCloseTo(10);
    expect(convertUnit(2, 'time', 'h', 'min')).toBeCloseTo(120);
    expect(formatCalcNumber(12.34567890123)).toBe('12.3456789');
  });

  it('converts radix and Chinese RMB words accurately', () => {
    expect(convertRadix('255', 10)).toEqual({
      valid: true,
      bin: '11111111',
      oct: '377',
      dec: '255',
      hex: 'FF',
    });
    expect(convertRadix('102', 2).valid).toBe(false);
    expect(numberToChineseRMB(0)).toBe('零元整');
    expect(numberToChineseRMB(12345.67)).toBe('壹万贰仟叁佰肆拾伍元陆角柒分');
  });

  it('calculates income tax, mortgage, BMI, and international modes correctly', () => {
    const tax = calculateIncomeTax(18000, 3500, 2000);
    expect(tax.taxable).toBe(7500);
    expect(tax.tax).toBe(540);
    expect(tax.afterTax).toBe(13960);

    const hkTax = calculateRegionTax('HK', 300000, 0, 0);
    expect(hkTax.taxable).toBe(168000);
    expect(hkTax.tax).toBeGreaterThan(0);

    const usTax = calculateRegionTax('US', 100000, 0, 0);
    expect(usTax.taxable).toBe(85400);
    expect(usTax.tax).toBeGreaterThan(0);

    const ukTax = calculateRegionTax('UK', 60000, 0, 0);
    expect(ukTax.taxable).toBe(47430);
    expect(ukTax.tax).toBeGreaterThan(0);

    const loan = calculateMortgage(100, 30, 3.5);
    expect(loan.monthlyPayment).toBeCloseTo(4490.45, 2);

    const loanUsd = calculateMortgage(400000, 30, 6.5, 'equal_payment', 1);
    expect(loanUsd.monthlyPayment).toBeCloseTo(2528.27, 2);

    const loanPrincipal = calculateMortgage(100, 30, 3.5, 'equal_principal', 10000);
    expect(loanPrincipal.monthlyPayment).toBeGreaterThan(loanPrincipal.lastMonthPayment ?? 0);

    const bmiCn = calculateBMI(175, 75, 'cn');
    expect(bmiCn?.value).toBe(24.5);
    expect(bmiCn?.levelZh).toBe('超重');

    const bmiWho = calculateBMI(175, 75, 'who');
    expect(bmiWho?.value).toBe(24.5);
    expect(bmiWho?.levelZh).toBe('正常');

    expect(numberToEnglishWords(123.45)).toBe('One Hundred Twenty-Three Dollars and Forty-Five Cents');
    expect(numberToEnglishWords(0)).toBe('Zero Dollars Only');
  });
});
