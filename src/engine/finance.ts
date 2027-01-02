import type { FinanceLoanContract } from '../types';

export type LoanPeriodPhase = 'subsidized' | 'grace' | 'repaying';

export interface LoanSchedulePeriod {
  contractId: string;
  contractName: string;
  periodKey: string; // YYYY-MM-DD
  year: number;
  month: number;
  day: number;
  dueDate: string; // YYYY-MM-DD
  phase: LoanPeriodPhase;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  remainingPrincipalAfter: number;
  paid: boolean;
}

export interface YearlyLoanSummaryRow {
  year: number;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  paidTotal: number;
  unpaidTotal: number;
  allPaid: boolean;
  phases: LoanPeriodPhase[];
  periods: LoanSchedulePeriod[];
}

export interface FinanceLoanOverview {
  contractCount: number;
  totalPrincipal: number;
  totalPaidPrincipal: number;
  totalRemainingPrincipal: number;
  totalScheduledInterest: number;
  totalPaidAmount: number;
  totalRemainingAmount: number;
  progressPercent: number;
  currentYear: number;
  currentYearDue: number;
  currentYearUnpaid: number;
  monthlyReserveAmount: number;
  nextDueDate: string | null;
  nextDueAmount: number;
  daysUntilNextDue: number | null;
  allPeriods: LoanSchedulePeriod[];
  yearlyRows: YearlyLoanSummaryRow[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatCny(value: number, compact = false): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (compact && Math.abs(safe) >= 10000) {
    return `¥${(safe / 10000).toFixed(2)}万`;
  }
  return `¥${safe.toLocaleString('zh-CN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function pad2(n: number): string {
  return String(Math.max(1, Math.floor(n))).padStart(2, '0');
}

function makeDateKey(year: number, month: number, day: number): string {
  const safeMonth = Math.max(1, Math.min(12, Math.floor(month)));
  const maxDay = new Date(year, safeMonth, 0).getDate();
  const safeDay = Math.max(1, Math.min(maxDay, Math.floor(day)));
  return `${year}-${pad2(safeMonth)}-${pad2(safeDay)}`;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((s) => Number(s));
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffDaysLocal(from: Date, toDateKey: string): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const target = parseDateKeyLocal(toDateKey);
  return Math.round((target.getTime() - start.getTime()) / MS_PER_DAY);
}

/**
 * 为单笔贷款合同生成完整还款计划表。
 *
 * - cdb_annual（国开行生源地助学贷款默认规则）：
 *   1. 在校期间（graduationYear 之前）：财政贴息，不产生个人还款期次；
 *   2. 毕业当年（graduationYear）：9月1日至12月20日（约 111 天）自付利息，12月20日结息；
 *   3. 还本宽限期（graduationYear + 1 .. graduationYear + graceYears）：每年12月20日仅还当年利息；
 *   4. 正常还本付息期（宽限期后至到期年）：等额本金逐年还本 + 当年利息，最后一年默认 9月20日结清（按 274/360 折算利息）。
 * - monthly_equal_installment / monthly_equal_principal：
 *   自毕业当年 9 月起按月生成等额本息 / 等额本金计划，支持宽限期按月付息。
 */
export function buildContractSchedule(contract: FinanceLoanContract): LoanSchedulePeriod[] {
  const principal = Math.max(0, Number(contract.principal) || 0);
  if (principal <= 0) return [];

  const annualRate = Math.max(0, Number(contract.annualRate) || 0) / 100;
  const disbursementYear = Math.max(2000, Math.min(2100, Math.floor(contract.disbursementYear)));
  const graduationYear = Math.max(
    disbursementYear,
    Math.min(2100, Math.floor(contract.graduationYear))
  );
  const graceYears = Math.max(0, Math.min(10, Math.floor(contract.graceYears)));
  const loanYears = Math.max(1, Math.min(30, Math.floor(contract.loanYears)));
  const maturityYear = Math.max(graduationYear + 1, disbursementYear + loanYears);
  const paidSet = new Set(Array.isArray(contract.paidPeriodKeys) ? contract.paidPeriodKeys : []);

  const repayMonth = Math.max(1, Math.min(12, Math.floor(contract.repayMonth ?? 12)));
  const repayDay = Math.max(1, Math.min(28, Math.floor(contract.repayDay ?? 20)));
  const finalMonth = Math.max(1, Math.min(12, Math.floor(contract.finalYearRepayMonth ?? 9)));
  const finalDay = Math.max(1, Math.min(28, Math.floor(contract.finalYearRepayDay ?? 20)));

  const periods: LoanSchedulePeriod[] = [];

  if (contract.repayMode === 'cdb_annual') {
    const graceEndYear = Math.min(maturityYear - 1, graduationYear + graceYears);
    const principalRepayYears = Math.max(1, maturityYear - graceEndYear);
    const baseAnnualPrincipal = roundCurrency(principal / principalRepayYears);

    let remaining = principal;

    for (let year = graduationYear; year <= maturityYear; year += 1) {
      const isGradYear = year === graduationYear;
      const isFinalYear = year === maturityYear;
      const isGrace = year <= graceEndYear;

      const month = isFinalYear ? finalMonth : repayMonth;
      const day = isFinalYear ? finalDay : repayDay;
      const dueDate = makeDateKey(year, month, day);

      let interestDue = 0;
      if (isGradYear) {
        // 毕业当年 9 月 1 日至 12 月 20 日（默认 111 天 / 360）
        const gradStart = new Date(year, 8, 1);
        const gradDue = parseDateKeyLocal(dueDate);
        const days = Math.max(1, Math.round((gradDue.getTime() - gradStart.getTime()) / MS_PER_DAY) + 1);
        interestDue = roundCurrency(remaining * annualRate * (days / 360));
      } else if (isFinalYear) {
        // 到期当年：上一年 12 月 21 日至到期日（默认 9 月 20 日，约 274 天 / 360）
        const prevAnchor = new Date(year - 1, repayMonth - 1, repayDay);
        const finalDue = parseDateKeyLocal(dueDate);
        const days = Math.max(1, Math.round((finalDue.getTime() - prevAnchor.getTime()) / MS_PER_DAY));
        interestDue = roundCurrency(remaining * annualRate * (days / 360));
      } else {
        interestDue = roundCurrency(remaining * annualRate);
      }

      let principalDue = 0;
      if (!isGrace) {
        principalDue = isFinalYear
          ? roundCurrency(remaining)
          : roundCurrency(Math.min(remaining, baseAnnualPrincipal));
      }

      remaining = roundCurrency(Math.max(0, remaining - principalDue));
      const totalDue = roundCurrency(principalDue + interestDue);

      periods.push({
        contractId: contract.id,
        contractName: contract.name,
        periodKey: dueDate,
        year,
        month,
        day,
        dueDate,
        phase: isGrace ? 'grace' : 'repaying',
        principalDue,
        interestDue,
        totalDue,
        remainingPrincipalAfter: remaining,
        paid: paidSet.has(dueDate),
      });
    }

    return periods;
  }

  // 月供模式：自毕业当年 9 月起按月还款，支持宽限期按月还息
  const startYear = graduationYear;
  const startMonth = 9;
  const totalMonths = Math.max(12, (maturityYear - graduationYear) * 12);
  const graceMonths = Math.min(totalMonths - 1, graceYears * 12);
  const repayMonths = Math.max(1, totalMonths - graceMonths);
  const monthlyRate = annualRate / 12;

  let remaining = principal;
  const fixedMonthlyPayment =
    contract.repayMode === 'monthly_equal_installment'
      ? monthlyRate === 0
        ? principal / repayMonths
        : (principal * monthlyRate * Math.pow(1 + monthlyRate, repayMonths)) /
          (Math.pow(1 + monthlyRate, repayMonths) - 1)
      : 0;
  const fixedMonthlyPrincipal = principal / repayMonths;

  for (let i = 0; i < totalMonths; i += 1) {
    const absMonth = startYear * 12 + (startMonth - 1) + i;
    const year = Math.floor(absMonth / 12);
    const month = (absMonth % 12) + 1;
    const dueDate = makeDateKey(year, month, repayDay);
    const isGrace = i < graceMonths;
    const isLast = i === totalMonths - 1;

    const interestDue = roundCurrency(remaining * monthlyRate);
    let principalDue = 0;
    if (!isGrace) {
      if (isLast) {
        principalDue = roundCurrency(remaining);
      } else if (contract.repayMode === 'monthly_equal_installment') {
        principalDue = roundCurrency(Math.min(remaining, Math.max(0, fixedMonthlyPayment - interestDue)));
      } else {
        principalDue = roundCurrency(Math.min(remaining, fixedMonthlyPrincipal));
      }
    }

    remaining = roundCurrency(Math.max(0, remaining - principalDue));
    const totalDue = roundCurrency(principalDue + interestDue);

    periods.push({
      contractId: contract.id,
      contractName: contract.name,
      periodKey: dueDate,
      year,
      month,
      day: Number(dueDate.slice(8, 10)),
      dueDate,
      phase: isGrace ? 'grace' : 'repaying',
      principalDue,
      interestDue,
      totalDue,
      remainingPrincipalAfter: remaining,
      paid: paidSet.has(dueDate),
    });
  }

  return periods;
}

export function computeFinanceLoanOverview(
  contracts: FinanceLoanContract[],
  now = new Date()
): FinanceLoanOverview {
  const safeContracts = Array.isArray(contracts) ? contracts : [];
  const currentYear = now.getFullYear();

  const allPeriods = safeContracts
    .flatMap((c) => buildContractSchedule(c))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const totalPrincipal = roundCurrency(
    safeContracts.reduce((sum, c) => sum + Math.max(0, Number(c.principal) || 0), 0)
  );
  const totalPaidPrincipal = roundCurrency(
    allPeriods.filter((p) => p.paid).reduce((sum, p) => sum + p.principalDue, 0)
  );
  const totalRemainingPrincipal = roundCurrency(Math.max(0, totalPrincipal - totalPaidPrincipal));
  const totalScheduledInterest = roundCurrency(
    allPeriods.reduce((sum, p) => sum + p.interestDue, 0)
  );
  const totalPaidAmount = roundCurrency(
    allPeriods.filter((p) => p.paid).reduce((sum, p) => sum + p.totalDue, 0)
  );
  const totalRemainingAmount = roundCurrency(
    allPeriods.filter((p) => !p.paid).reduce((sum, p) => sum + p.totalDue, 0)
  );

  const progressPercent =
    totalPrincipal > 0
      ? Math.max(0, Math.min(100, Math.round((totalPaidPrincipal / totalPrincipal) * 100)))
      : 0;

  // 按年份聚合
  const yearMap = new Map<number, LoanSchedulePeriod[]>();
  for (const period of allPeriods) {
    const list = yearMap.get(period.year);
    if (list) {
      list.push(period);
    } else {
      yearMap.set(period.year, [period]);
    }
  }

  const yearlyRows: YearlyLoanSummaryRow[] = Array.from(yearMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, periods]) => {
      const principalDue = roundCurrency(periods.reduce((s, p) => s + p.principalDue, 0));
      const interestDue = roundCurrency(periods.reduce((s, p) => s + p.interestDue, 0));
      const totalDue = roundCurrency(periods.reduce((s, p) => s + p.totalDue, 0));
      const paidTotal = roundCurrency(
        periods.filter((p) => p.paid).reduce((s, p) => s + p.totalDue, 0)
      );
      const unpaidTotal = roundCurrency(
        periods.filter((p) => !p.paid).reduce((s, p) => s + p.totalDue, 0)
      );
      const phases = Array.from(new Set(periods.map((p) => p.phase)));
      return {
        year,
        principalDue,
        interestDue,
        totalDue,
        paidTotal,
        unpaidTotal,
        allPaid: periods.length > 0 && periods.every((p) => p.paid),
        phases,
        periods,
      };
    });

  // 确定当前参考年度（优先本年，否则取最近一个有未还记录的未来年度）
  const currentYearRow = yearlyRows.find((r) => r.year === currentYear);
  const nextActiveYearRow =
    currentYearRow ??
    yearlyRows.find((r) => r.year > currentYear && !r.allPaid) ??
    yearlyRows.find((r) => !r.allPaid);

  const currentYearDue = nextActiveYearRow ? nextActiveYearRow.totalDue : 0;
  const currentYearUnpaid = nextActiveYearRow ? nextActiveYearRow.unpaidTotal : 0;
  const monthlyReserveAmount = roundCurrency(currentYearDue / 12);

  // 计算下一次未还还款日（按日期合并同一天的多笔合同）
  const unpaidByDate = new Map<string, number>();
  for (const period of allPeriods) {
    if (period.paid) continue;
    unpaidByDate.set(period.dueDate, roundCurrency((unpaidByDate.get(period.dueDate) ?? 0) + period.totalDue));
  }
  const sortedUnpaidDates = Array.from(unpaidByDate.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  let nextDueDate: string | null = null;
  let nextDueAmount = 0;
  let daysUntilNextDue: number | null = null;

  if (sortedUnpaidDates.length > 0) {
    const [dateKey, amount] = sortedUnpaidDates[0];
    nextDueDate = dateKey;
    nextDueAmount = amount;
    daysUntilNextDue = diffDaysLocal(now, dateKey);
  }

  return {
    contractCount: safeContracts.length,
    totalPrincipal,
    totalPaidPrincipal,
    totalRemainingPrincipal,
    totalScheduledInterest,
    totalPaidAmount,
    totalRemainingAmount,
    progressPercent,
    currentYear: nextActiveYearRow ? nextActiveYearRow.year : currentYear,
    currentYearDue,
    currentYearUnpaid,
    monthlyReserveAmount,
    nextDueDate,
    nextDueAmount,
    daysUntilNextDue,
    allPeriods,
    yearlyRows,
  };
}

/**
 * 提供国开行生源地助学贷款示例合同（方便用户一键体验和参照修改）
 */
export function createSampleCdbStudentLoans(now = new Date()): Omit<FinanceLoanContract, 'id' | 'createdAt'>[] {
  const gradYear = now.getFullYear();
  return [
    {
      name: `${gradYear - 4} 学年生源地助学贷款`,
      lender: 'cdb_student',
      principal: 12000,
      annualRate: 2.8,
      disbursementYear: gradYear - 4,
      graduationYear: gradYear,
      graceYears: 5,
      loanYears: 15,
      repayMode: 'cdb_annual',
      repayMonth: 12,
      repayDay: 20,
      finalYearRepayMonth: 9,
      finalYearRepayDay: 20,
      paidPeriodKeys: [],
      note: '大一合同（5年期LPR减点，在校期间财政贴息）',
    },
    {
      name: `${gradYear - 3} 学年生源地助学贷款`,
      lender: 'cdb_student',
      principal: 12000,
      annualRate: 2.8,
      disbursementYear: gradYear - 3,
      graduationYear: gradYear,
      graceYears: 5,
      loanYears: 15,
      repayMode: 'cdb_annual',
      repayMonth: 12,
      repayDay: 20,
      finalYearRepayMonth: 9,
      finalYearRepayDay: 20,
      paidPeriodKeys: [],
      note: '大二合同',
    },
    {
      name: `${gradYear - 2} 学年生源地助学贷款`,
      lender: 'cdb_student',
      principal: 16000,
      annualRate: 2.8,
      disbursementYear: gradYear - 2,
      graduationYear: gradYear,
      graceYears: 5,
      loanYears: 15,
      repayMode: 'cdb_annual',
      repayMonth: 12,
      repayDay: 20,
      finalYearRepayMonth: 9,
      finalYearRepayDay: 20,
      paidPeriodKeys: [],
      note: '大三合同',
    },
    {
      name: `${gradYear - 1} 学年生源地助学贷款`,
      lender: 'cdb_student',
      principal: 16000,
      annualRate: 2.8,
      disbursementYear: gradYear - 1,
      graduationYear: gradYear,
      graceYears: 5,
      loanYears: 15,
      repayMode: 'cdb_annual',
      repayMonth: 12,
      repayDay: 20,
      finalYearRepayMonth: 9,
      finalYearRepayDay: 20,
      paidPeriodKeys: [],
      note: '大四合同',
    },
  ];
}
