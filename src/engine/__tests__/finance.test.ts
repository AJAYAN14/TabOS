import { describe, expect, it } from 'vitest';
import type { FinanceLoanContract } from '../../types';
import {
  buildContractSchedule,
  computeFinanceLoanOverview,
  createSampleCdbStudentLoans,
} from '../finance';

function makeCdbContract(overrides: Partial<FinanceLoanContract> = {}): FinanceLoanContract {
  return {
    id: 'loan-1',
    name: '2023 学年生源地助学贷款',
    lender: 'cdb_student',
    principal: 12000,
    annualRate: 2.8,
    disbursementYear: 2023,
    graduationYear: 2027,
    graceYears: 5,
    loanYears: 15, // maturityYear = 2038
    repayMode: 'cdb_annual',
    repayMonth: 12,
    repayDay: 20,
    finalYearRepayMonth: 9,
    finalYearRepayDay: 20,
    paidPeriodKeys: [],
    createdAt: 1700000000000,
    ...overrides,
  };
}

describe('finance loan engine', () => {
  it('generates CDB annual schedule with grace period and exact principal sum', () => {
    const contract = makeCdbContract();
    const schedule = buildContractSchedule(contract);

    // 2027..2038 inclusive => 12 periods
    expect(schedule).toHaveLength(12);
    expect(schedule[0].dueDate).toBe('2027-12-20');
    expect(schedule[0].phase).toBe('grace');
    expect(schedule[0].principalDue).toBe(0);
    expect(schedule[0].interestDue).toBeGreaterThan(0);

    // 2028..2032 are grace years (interest only)
    for (let i = 1; i <= 5; i += 1) {
      expect(schedule[i].phase).toBe('grace');
      expect(schedule[i].principalDue).toBe(0);
      expect(schedule[i].interestDue).toBeCloseTo(12000 * 0.028, 2);
    }

    // 2033..2038 are principal + interest years
    expect(schedule[6].year).toBe(2033);
    expect(schedule[6].phase).toBe('repaying');
    expect(schedule[6].principalDue).toBe(2000);

    // Final year ends on Sep 20 and pays off remaining principal to 0
    const last = schedule[schedule.length - 1];
    expect(last.dueDate).toBe('2038-09-20');
    expect(last.remainingPrincipalAfter).toBe(0);

    const totalPrincipal = schedule.reduce((s, p) => s + p.principalDue, 0);
    expect(totalPrincipal).toBeCloseTo(12000, 2);
  });

  it('aggregates multiple CDB contracts and computes monthly reserve & paid progress', () => {
    const samples = createSampleCdbStudentLoans(new Date(2027, 0, 1)).map((s, idx) => ({
      ...s,
      id: `sample-${idx}`,
      createdAt: 1700000000000 + idx,
    }));

    const overview = computeFinanceLoanOverview(samples, new Date(2027, 0, 1));
    expect(overview.contractCount).toBe(4);
    expect(overview.totalPrincipal).toBe(56000);
    expect(overview.totalRemainingPrincipal).toBe(56000);
    expect(overview.currentYear).toBe(2027);
    expect(overview.currentYearDue).toBeGreaterThan(0);
    expect(overview.monthlyReserveAmount).toBeCloseTo(overview.currentYearDue / 12, 2);
    expect(overview.nextDueDate).toBe('2027-12-20');
    expect(overview.daysUntilNextDue).toBe(353);
  });

  it('supports monthly equal installment amortization cleanly', () => {
    const monthly = makeCdbContract({
      id: 'loan-monthly',
      repayMode: 'monthly_equal_installment',
      graduationYear: 2027,
      graceYears: 0,
      loanYears: 6, // 2023 + 6 = 2029 => 24 months
      annualRate: 3.0,
    });
    const schedule = buildContractSchedule(monthly);
    expect(schedule).toHaveLength(24);
    const totalPrincipal = schedule.reduce((s, p) => s + p.principalDue, 0);
    expect(totalPrincipal).toBeCloseTo(12000, 2);
    expect(schedule[schedule.length - 1].remainingPrincipalAfter).toBe(0);
  });
});
