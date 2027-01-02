import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  CreditCard,
  Edit3,
  Landmark,
  PanelLeft,
  PiggyBank,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { FinanceLoanContract, FinanceLoanRepayMode } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import {
  MacSegmentedControl,
  MacTrafficLights,
  MacWindowShell,
  macFieldClass,
} from '../ui/Modal';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  buildContractSchedule,
  computeFinanceLoanOverview,
  createSampleCdbStudentLoans,
  formatCny,
} from '../../engine/finance';

const getFinanceModalRadius = () => getViewportVminPx(3);

type FinanceSectionId = 'loans' | 'bookkeeping' | 'budget' | 'subscriptions';
type LoanSubTab = 'yearly' | 'schedule' | 'contracts';

interface LoanFormState {
  id?: string;
  name: string;
  lender: 'cdb_student' | 'custom';
  principal: string;
  annualRate: string;
  disbursementYear: string;
  graduationYear: string;
  graceYears: string;
  loanYears: string;
  repayMode: FinanceLoanRepayMode;
  repayMonth: string;
  repayDay: string;
  finalYearRepayMonth: string;
  finalYearRepayDay: string;
  note: string;
}

interface FinanceModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  onClose: () => void;
}

function createEmptyLoanForm(now = new Date()): LoanFormState {
  const year = now.getFullYear();
  return {
    name: `${year - 1} 学年生源地助学贷款`,
    lender: 'cdb_student',
    principal: '12000',
    annualRate: '2.8',
    disbursementYear: String(year - 1),
    graduationYear: String(year),
    graceYears: '5',
    loanYears: '15',
    repayMode: 'cdb_annual',
    repayMonth: '12',
    repayDay: '20',
    finalYearRepayMonth: '9',
    finalYearRepayDay: '20',
    note: '',
  };
}

function contractToForm(c: FinanceLoanContract): LoanFormState {
  return {
    id: c.id,
    name: c.name,
    lender: c.lender,
    principal: String(c.principal),
    annualRate: String(c.annualRate),
    disbursementYear: String(c.disbursementYear),
    graduationYear: String(c.graduationYear),
    graceYears: String(c.graceYears),
    loanYears: String(c.loanYears),
    repayMode: c.repayMode,
    repayMonth: String(c.repayMonth ?? 12),
    repayDay: String(c.repayDay ?? 20),
    finalYearRepayMonth: String(c.finalYearRepayMonth ?? 9),
    finalYearRepayDay: String(c.finalYearRepayDay ?? 20),
    note: c.note ?? '',
  };
}

export const FinanceModal: React.FC<FinanceModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  onClose,
}) => {
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const isZh = lang === 'zh-CN' || lang === 'zh-TW';

  const financeLoans = useAppStore((s) => s.financeLoans);
  const addFinanceLoan = useAppStore((s) => s.addFinanceLoan);
  const updateFinanceLoan = useAppStore((s) => s.updateFinanceLoan);
  const removeFinanceLoan = useAppStore((s) => s.removeFinanceLoan);
  const toggleFinanceLoanPeriodPaid = useAppStore((s) => s.toggleFinanceLoanPeriodPaid);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<FinanceSectionId>('loans');
  const [loanTab, setLoanTab] = useState<LoanSubTab>('yearly');
  const [selectedContractFilter, setSelectedContractFilter] = useState<string>('all');
  const [formState, setFormState] = useState<LoanFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);

  const loans = useMemo(
    () => (Array.isArray(financeLoans) ? financeLoans : []),
    [financeLoans]
  );

  const overview = useMemo(() => computeFinanceLoanOverview(loans), [loans]);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getFinanceModalRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
  });

  const {
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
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
    if (!open) {
      wasMinimizedRef.current = Boolean(minimizedRef.current);
      prevOpenRef.current = false;
      return;
    }
    registerModal();
    if (!prevOpenRef.current) {
      prevOpenRef.current = true;
      const isRestoring =
        wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
      if (!isRestoring) {
        setFullscreen(false);
        setFormState(null);
        setFormError(null);
      }
    }
    return () => unregisterModal();
  }, [open, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (formState) {
          setFormState(null);
          setFormError(null);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, formState, requestClose]);

  const formPreview = useMemo(() => {
    if (!formState) return null;
    const principal = Number(formState.principal);
    const annualRate = Number(formState.annualRate);
    const disbursementYear = Number(formState.disbursementYear);
    const graduationYear = Number(formState.graduationYear);
    const graceYears = Number(formState.graceYears);
    const loanYears = Number(formState.loanYears);
    if (!Number.isFinite(principal) || principal <= 0) return null;

    const previewContract: FinanceLoanContract = {
      id: '__preview__',
      name: formState.name || 'Preview',
      lender: formState.lender,
      principal,
      annualRate: Number.isFinite(annualRate) ? Math.max(0, annualRate) : 0,
      disbursementYear: Number.isFinite(disbursementYear) ? disbursementYear : 2024,
      graduationYear: Number.isFinite(graduationYear) ? graduationYear : 2027,
      graceYears: Number.isFinite(graceYears) ? Math.max(0, graceYears) : 5,
      loanYears: Number.isFinite(loanYears) ? Math.max(1, loanYears) : 15,
      repayMode: formState.repayMode,
      repayMonth: Number(formState.repayMonth) || 12,
      repayDay: Number(formState.repayDay) || 20,
      finalYearRepayMonth: Number(formState.finalYearRepayMonth) || 9,
      finalYearRepayDay: Number(formState.finalYearRepayDay) || 20,
      paidPeriodKeys: [],
      createdAt: 0,
    };
    const schedule = buildContractSchedule(previewContract);
    const totalInterest = schedule.reduce((s, p) => s + p.interestDue, 0);
    const firstYearTotal = schedule
      .filter((p) => p.year === previewContract.graduationYear)
      .reduce((s, p) => s + p.totalDue, 0);
    const repayPhaseRow = schedule.find((p) => p.phase === 'repaying');
    return {
      periodCount: schedule.length,
      totalInterest,
      firstYearTotal,
      peakSinglePeriod: repayPhaseRow ? repayPhaseRow.totalDue : firstYearTotal,
    };
  }, [formState]);

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;
    const name = formState.name.trim();
    const principal = Number(formState.principal);
    const annualRate = Number(formState.annualRate);
    const disbursementYear = Math.floor(Number(formState.disbursementYear));
    const graduationYear = Math.floor(Number(formState.graduationYear));
    const graceYears = Math.max(0, Math.floor(Number(formState.graceYears) || 0));
    const loanYears = Math.max(1, Math.floor(Number(formState.loanYears) || 15));

    if (!name) {
      setFormError(isZh ? '请填写贷款合同名称' : 'Please enter a contract name');
      return;
    }
    if (!Number.isFinite(principal) || principal <= 0) {
      setFormError(isZh ? '本金必须大于 0' : 'Principal must be greater than 0');
      return;
    }
    if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 30) {
      setFormError(isZh ? '请输入合理的年利率（0 - 30%）' : 'Enter a valid annual rate (0-30%)');
      return;
    }
    if (!Number.isFinite(disbursementYear) || !Number.isFinite(graduationYear) || graduationYear < disbursementYear) {
      setFormError(isZh ? '毕业年份不能早于放款年份' : 'Graduation year cannot be earlier than disbursement year');
      return;
    }

    const payload = {
      name,
      lender: formState.lender,
      principal,
      annualRate,
      disbursementYear,
      graduationYear,
      graceYears,
      loanYears,
      repayMode: formState.repayMode,
      repayMonth: Math.max(1, Math.min(12, Math.floor(Number(formState.repayMonth) || 12))),
      repayDay: Math.max(1, Math.min(28, Math.floor(Number(formState.repayDay) || 20))),
      finalYearRepayMonth: Math.max(
        1,
        Math.min(12, Math.floor(Number(formState.finalYearRepayMonth) || 9))
      ),
      finalYearRepayDay: Math.max(
        1,
        Math.min(28, Math.floor(Number(formState.finalYearRepayDay) || 20))
      ),
      note: formState.note.trim() || undefined,
    };

    if (formState.id) {
      updateFinanceLoan(formState.id, payload);
    } else {
      addFinanceLoan({
        ...payload,
        paidPeriodKeys: [],
      });
    }
    setFormState(null);
    setFormError(null);
  };

  const handleLoadSample = () => {
    const samples = createSampleCdbStudentLoans();
    for (const item of samples) {
      addFinanceLoan(item);
    }
  };

  const handleToggleYearPaid = (year: number, markPaid: boolean) => {
    const row = overview.yearlyRows.find((r) => r.year === year);
    if (!row) return;
    for (const period of row.periods) {
      if (period.paid !== markPaid) {
        toggleFinanceLoanPeriodPaid(period.contractId, period.periodKey);
      }
    }
  };

  const filteredPeriods = useMemo(() => {
    if (selectedContractFilter === 'all') return overview.allPeriods;
    return overview.allPeriods.filter((p) => p.contractId === selectedContractFilter);
  }, [overview.allPeriods, selectedContractFilter]);

  const bgMain = systemDark ? 'bg-[#1c1c1e] text-white/92' : 'bg-[#ffffff] text-[#1c1c1e]';
  const bgSidebar = systemDark ? 'bg-[#242426]' : 'bg-[#f5f5f7]';
  const borderCol = systemDark ? 'border-white/[0.08]' : 'border-black/[0.08]';
  const cardBg = systemDark ? 'bg-[#2c2c2e]' : 'bg-[#f5f5f7]';
  const cardElevated = systemDark ? 'bg-[#252527]' : 'bg-white';
  const textSecondary = systemDark ? 'text-white/60' : 'text-[#6e6e73]';
  const textMuted = systemDark ? 'text-white/42' : 'text-[#8e8e93]';
  const accentText = systemDark ? 'text-[#30d158]' : 'text-[#16a34a]';
  const accentBtn = systemDark
    ? 'bg-[#30d158] text-[#0b1f10] hover:bg-[#3ee066]'
    : 'bg-[#16a34a] text-white hover:bg-[#15803d]';

  const navItems: Array<{
    id: FinanceSectionId;
    label: string;
    icon: React.FC<{ className?: string }>;
    todo?: boolean;
    count?: number;
  }> = [
    {
      id: 'loans',
      label: isZh ? '助学贷款与还款' : 'Student Loans',
      icon: Landmark,
      count: loans.length,
    },
    {
      id: 'bookkeeping',
      label: isZh ? '日常记账' : 'Bookkeeping',
      icon: ReceiptText,
      todo: true,
    },
    {
      id: 'budget',
      label: isZh ? '月度预算' : 'Monthly Budget',
      icon: PiggyBank,
      todo: true,
    },
    {
      id: 'subscriptions',
      label: isZh ? '固定订阅与账单' : 'Subscriptions',
      icon: CreditCard,
      todo: true,
    },
  ];

  const todoContentMap: Record<
    Exclude<FinanceSectionId, 'loans'>,
    { title: string; desc: string; bullets: string[] }
  > = {
    bookkeeping: {
      title: isZh ? '日常记账（TODO）' : 'Bookkeeping (TODO)',
      desc: isZh
        ? '预留用于后续与你的记账软件打通，统一管理收支流水与贷款扣款记录。'
        : 'Reserved for integrating your bookkeeping app to unify transactions and loan payments.',
      bullets: isZh
        ? [
            '支持导入/同步记账软件的收支数据（JSON / CSV / 云端同步）',
            '助学贷款标记“已还款”时自动生成对应支出流水',
            '按月统计净结余与固定还款占比',
          ]
        : [
            'Import or sync transaction logs from your bookkeeping app',
            'Auto-record an expense entry when marking a loan period paid',
            'Track monthly net cashflow vs. repayment ratio',
          ],
    },
    budget: {
      title: isZh ? '月度预算（TODO）' : 'Monthly Budget (TODO)',
      desc: isZh
        ? '把年度助学贷款按月折算成固定预留金，提前平滑每年 12 月 20 日的还款压力。'
        : 'Turn annual student loan dues into monthly reserves so big due dates stay stress-free.',
      bullets: isZh
        ? [
            '自动读取助学贷款模块算出的“月均预留金额”',
            '结合记账支出计算当月可用预算余额',
            '支持自定义存钱目标与预警阈值',
          ]
        : [
            'Pull monthly reserve targets automatically from Student Loans',
            'Combine with expenses to compute remaining safe-to-spend budget',
            'Custom savings goals and alert thresholds',
          ],
    },
    subscriptions: {
      title: isZh ? '固定订阅与账单（TODO）' : 'Subscriptions & Bills (TODO)',
      desc: isZh
        ? '集中管理房租、会员订阅、分期付款等周期性固定支出。'
        : 'Centralize rent, memberships, and recurring bills alongside your loans.',
      bullets: isZh
        ? [
            '支持按月 / 按季 / 按年周期自动提醒',
            '合并计算所有固定周期支出总额',
            '与桌面小组件联动展示近期扣费日历',
          ]
        : [
            'Monthly, quarterly, and yearly recurring schedules',
            'Aggregate fixed obligations across loans and bills',
            'Sync upcoming billing reminders to desktop widgets',
          ],
    },
  };

  return (
    <MacWindowShell
      open={open}
      minimized={minimized}
      fullscreen={fullscreen}
      hiddenForGenie={hiddenForGenie}
      isClosing={isClosing}
      dialogRef={dialogRef}
      backdropRef={backdropRef}
      onBackdropDismiss={requestClose}
      theme={systemDark ? 'dark' : 'light'}
      shadow="0 24px 64px rgba(0, 0, 0, 0.38)"
    >
        <div
          ref={surfaceRef}
          data-theme={systemDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${bgMain} ${
            systemDark
              ? 'ring-1 ring-inset ring-white/[0.14]'
              : 'ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[3vmin]'}`}
        >
          {/* 左侧可折叠导航栏 */}
          <CollapsibleSidebar
            open={sidebarOpen}
            widthClass="w-[224px]"
            className={`${bgSidebar} ${borderCol}`}
          >
            <div className="flex h-[52px] shrink-0 items-center justify-between px-4">
              <MacTrafficLights
                variant={systemDark ? 'dark' : 'light'}
                onClose={requestClose}
                onMinimize={handleMinimizeClick}
                onToggleFullscreen={() => setFullscreen((v) => !v)}
                fullscreen={fullscreen}
              />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title={isZh ? '收起侧边栏' : 'Hide Sidebar'}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                  systemDark ? 'hover:bg-white/10 text-white/65' : 'hover:bg-black/[0.06] text-[#6e6e73]'
                }`}
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 pb-4 pt-1">
              <div className={`px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider ${textMuted}`}>
                {isZh ? '财务中心' : 'Finance'}
              </div>
              <nav className="flex flex-col gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      className={`flex items-center justify-between rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition cursor-pointer ${
                        active
                          ? systemDark
                            ? 'bg-white/[0.12] text-white'
                            : 'bg-black/[0.07] text-[#1c1c1e]'
                          : systemDark
                          ? 'text-white/70 hover:bg-white/[0.06]'
                          : 'text-[#48484a] hover:bg-black/[0.04]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`h-4 w-4 shrink-0 ${active ? accentText : textSecondary}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.todo ? (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase ${
                            systemDark
                              ? 'bg-white/10 text-white/50'
                              : 'bg-black/[0.06] text-[#8e8e93]'
                          }`}
                        >
                          TODO
                        </span>
                      ) : (
                        <span className={`shrink-0 text-[11px] tabular-nums ${textMuted}`}>
                          {item.count ?? 0}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {loans.length > 0 && (
                <div className={`mt-5 rounded-[12px] p-3 ${cardElevated} border ${borderCol}`}>
                  <div className={`text-[11px] font-medium ${textMuted}`}>
                    {isZh ? '助学贷款总进度' : 'Repayment Progress'}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between tabular-nums">
                    <span className="text-[18px] font-bold">{overview.progressPercent}%</span>
                    <span className={`text-[11px] ${textSecondary}`}>
                      {formatCny(overview.totalPaidPrincipal, true)} / {formatCny(overview.totalPrincipal, true)}
                    </span>
                  </div>
                  <div
                    className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                      systemDark ? 'bg-white/10' : 'bg-black/[0.07]'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full ${systemDark ? 'bg-[#30d158]' : 'bg-[#16a34a]'}`}
                      style={{ width: `${Math.max(3, overview.progressPercent)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </CollapsibleSidebar>

          {/* 右侧主内容区 */}
          <div className="flex min-w-0 flex-1 flex-col">
            <header className={`flex h-[52px] shrink-0 items-center justify-between border-b px-5 ${borderCol}`}>
              <div className="flex items-center gap-3 min-w-0">
                {!sidebarOpen && (
                  <>
                    <MacTrafficLights
                      variant={systemDark ? 'dark' : 'light'}
                      onClose={requestClose}
                      onMinimize={handleMinimizeClick}
                      onToggleFullscreen={() => setFullscreen((v) => !v)}
                      fullscreen={fullscreen}
                    />
                    <button
                      type="button"
                      onClick={() => setSidebarOpen(true)}
                      title={isZh ? '展开侧边栏' : 'Show Sidebar'}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                        systemDark ? 'hover:bg-white/10 text-white/70' : 'hover:bg-black/[0.06] text-[#6e6e73]'
                      }`}
                    >
                      <PanelLeft className="h-4 w-4" />
                    </button>
                  </>
                )}
                <h2 className="truncate text-[14px] font-semibold tracking-[-0.015em]">
                  {navItems.find((n) => n.id === activeSection)?.label}
                </h2>
              </div>

              {activeSection === 'loans' && (
                <div className="flex items-center gap-2.5">
                  <MacSegmentedControl<LoanSubTab>
                    dark={systemDark}
                    value={loanTab}
                    onChange={setLoanTab}
                    options={[
                      { id: 'yearly', label: isZh ? '按年汇总' : 'Yearly' },
                      { id: 'schedule', label: isZh ? '逐期明细' : 'Schedule' },
                      { id: 'contracts', label: isZh ? '贷款合同' : 'Contracts' },
                    ]}
                    className="w-[240px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setFormState(createEmptyLoanForm());
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-semibold transition active:scale-[0.98] cursor-pointer ${accentBtn}`}
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                    <span>{isZh ? '添加贷款' : 'Add Loan'}</span>
                  </button>
                </div>
              )}
            </header>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
              {activeSection !== 'loans' ? (
                <div className="mx-auto flex max-w-[540px] flex-col items-start justify-center py-10">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                      systemDark ? 'bg-white/10 text-white/75' : 'bg-black/[0.06] text-[#48484a]'
                    }`}
                  >
                    <BookOpenCheck className="h-3.5 w-3.5" />
                    TODO · {isZh ? '规划中模块' : 'Planned Module'}
                  </span>
                  <h3 className="mt-4 text-[22px] font-bold tracking-[-0.02em]">
                    {todoContentMap[activeSection].title}
                  </h3>
                  <p className={`mt-2 text-[13px] leading-relaxed ${textSecondary}`}>
                    {todoContentMap[activeSection].desc}
                  </p>
                  <div className={`mt-6 w-full rounded-[14px] border p-4 ${borderCol} ${cardBg}`}>
                    <div className={`text-[12px] font-semibold ${textMuted}`}>
                      {isZh ? '后续接入计划' : 'Planned Roadmap'}
                    </div>
                    <ul className="mt-3 flex flex-col gap-2.5 text-[13px]">
                      {todoContentMap[activeSection].bullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <span
                            className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                              systemDark ? 'bg-[#30d158]' : 'bg-[#16a34a]'
                            }`}
                          />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : loans.length === 0 ? (
                <div className="mx-auto flex max-w-[560px] flex-col items-center justify-center py-12 text-center">
                  <div
                    className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
                      systemDark ? 'bg-[#30d158]/16 text-[#30d158]' : 'bg-[#16a34a]/12 text-[#16a34a]'
                    }`}
                  >
                    <Landmark className="h-7 w-7" />
                  </div>
                  <h3 className="mt-4 text-[20px] font-bold tracking-[-0.02em]">
                    {isZh ? '录入你的助学贷款，自动算清每年/每月应还' : 'Add your student loans to calculate annual & monthly dues'}
                  </h3>
                  <p className={`mt-2 max-w-[440px] text-[13px] leading-relaxed ${textSecondary}`}>
                    {isZh
                      ? '内置国开行生源地助学贷款规则（在校贴息、还本宽限期仅还息、每年 12 月 20 日结息还本），也支持自定义按月等额本息 / 等额本金。'
                      : 'Built-in support for CDB student loans (subsidized school years, grace period interest-only, Dec 20 annual due date) as well as monthly amortization.'}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setFormState(createEmptyLoanForm());
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-[13px] font-semibold transition active:scale-[0.98] cursor-pointer ${accentBtn}`}
                    >
                      <Plus className="h-4 w-4" />
                      {isZh ? '录入第一笔贷款' : 'Add First Loan'}
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadSample}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-medium transition active:scale-[0.98] cursor-pointer ${cardBg} hover:opacity-85`}
                    >
                      <Sparkles className="h-4 w-4" />
                      {isZh ? '填入国开行 4 笔示例数据' : 'Load 4 Sample CDB Loans'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {/* 顶部 4 格核心 KPI */}
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className={`rounded-[14px] p-4 ${cardBg}`}>
                      <div className={`text-[11px] font-medium ${textMuted}`}>
                        {isZh ? `${overview.currentYear} 年应还总额` : `${overview.currentYear} Total Due`}
                      </div>
                      <div className="mt-1 text-[22px] font-bold tracking-[-0.02em] tabular-nums">
                        {formatCny(overview.currentYearDue)}
                      </div>
                      <div className={`mt-1 text-[11px] tabular-nums ${textSecondary}`}>
                        {overview.currentYearUnpaid === 0
                          ? isZh
                            ? '本年已还清'
                            : 'Paid for this year'
                          : isZh
                          ? `本年未还 ${formatCny(overview.currentYearUnpaid)}`
                          : `Unpaid ${formatCny(overview.currentYearUnpaid)}`}
                      </div>
                    </div>

                    <div className={`rounded-[14px] p-4 ${cardBg}`}>
                      <div className={`text-[11px] font-medium ${textMuted}`}>
                        {isZh ? '折合每月建议攒钱' : 'Monthly Reserve (÷12)'}
                      </div>
                      <div className={`mt-1 text-[22px] font-bold tracking-[-0.02em] tabular-nums ${accentText}`}>
                        {formatCny(overview.monthlyReserveAmount)}
                      </div>
                      <div className={`mt-1 text-[11px] ${textSecondary}`}>
                        {isZh ? '按年度应还 ÷ 12 个月摊销' : 'Annual due divided by 12'}
                      </div>
                    </div>

                    <div className={`rounded-[14px] p-4 ${cardBg}`}>
                      <div className={`text-[11px] font-medium ${textMuted}`}>
                        {isZh ? '剩余待还本金' : 'Remaining Principal'}
                      </div>
                      <div className="mt-1 text-[22px] font-bold tracking-[-0.02em] tabular-nums">
                        {formatCny(overview.totalRemainingPrincipal)}
                      </div>
                      <div className={`mt-1 text-[11px] tabular-nums ${textSecondary}`}>
                        {isZh
                          ? `总本金 ${formatCny(overview.totalPrincipal)} · 总利息 ${formatCny(overview.totalScheduledInterest)}`
                          : `Total ${formatCny(overview.totalPrincipal)} · Int ${formatCny(overview.totalScheduledInterest)}`}
                      </div>
                    </div>

                    <div className={`rounded-[14px] p-4 ${cardBg}`}>
                      <div className={`text-[11px] font-medium ${textMuted}`}>
                        {isZh ? '下一次还款日' : 'Next Repayment'}
                      </div>
                      <div className="mt-1 text-[20px] font-bold tracking-[-0.02em] tabular-nums">
                        {overview.nextDueDate ?? (isZh ? '全部结清' : 'All Paid')}
                      </div>
                      <div className={`mt-1 flex items-center gap-1.5 text-[11px] tabular-nums ${textSecondary}`}>
                        <CalendarDays className="h-3.5 w-3.5" />
                        {overview.nextDueDate
                          ? isZh
                            ? `应还 ${formatCny(overview.nextDueAmount)} · ${
                                overview.daysUntilNextDue !== null && overview.daysUntilNextDue >= 0
                                  ? `${overview.daysUntilNextDue} 天后`
                                  : `已逾期 ${Math.abs(overview.daysUntilNextDue ?? 0)} 天`
                              }`
                            : `${formatCny(overview.nextDueAmount)}`
                          : isZh
                          ? '恭喜全部还清'
                          : 'Debt free'}
                      </div>
                    </div>
                  </div>

                  {/* 子视图 1：按年汇总 */}
                  {loanTab === 'yearly' && (
                    <div className={`overflow-hidden rounded-[14px] border ${borderCol}`}>
                      <div
                        className={`grid grid-cols-[88px_92px_1fr_1fr_1fr_1fr_92px] items-center gap-2 px-4 py-2.5 text-[11px] font-semibold ${cardBg} ${textMuted}`}
                      >
                        <span>{isZh ? '年份' : 'Year'}</span>
                        <span>{isZh ? '阶段' : 'Phase'}</span>
                        <span className="text-right">{isZh ? '应还本金' : 'Principal'}</span>
                        <span className="text-right">{isZh ? '应还利息' : 'Interest'}</span>
                        <span className="text-right">{isZh ? '当年合计' : 'Year Total'}</span>
                        <span className="text-right">{isZh ? '月均预留' : 'Monthly'}</span>
                        <span className="text-right">{isZh ? '状态' : 'Status'}</span>
                      </div>

                      <div className={`divide-y ${borderCol}`}>
                        {overview.yearlyRows.map((row) => {
                          const isGraceOnly =
                            row.phases.length === 1 && row.phases[0] === 'grace';
                          const isCurrent = row.year === overview.currentYear;
                          return (
                            <div
                              key={row.year}
                              className={`grid grid-cols-[88px_92px_1fr_1fr_1fr_1fr_92px] items-center gap-2 px-4 py-3 text-[13px] tabular-nums ${
                                isCurrent
                                  ? systemDark
                                    ? 'bg-[#30d158]/[0.07]'
                                    : 'bg-[#16a34a]/[0.05]'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5 font-semibold">
                                <span>{row.year}</span>
                                {isCurrent && (
                                  <span
                                    className={`rounded px-1 py-0.5 text-[9.5px] font-semibold ${
                                      systemDark
                                        ? 'bg-[#30d158]/20 text-[#30d158]'
                                        : 'bg-[#16a34a]/12 text-[#15803d]'
                                    }`}
                                  >
                                    {isZh ? '当前' : 'Now'}
                                  </span>
                                )}
                              </div>

                              <div>
                                <span
                                  className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                    isGraceOnly
                                      ? systemDark
                                        ? 'bg-[#0a84ff]/16 text-[#64d2ff]'
                                        : 'bg-[#007aff]/10 text-[#007aff]'
                                      : systemDark
                                      ? 'bg-[#ff9f0a]/16 text-[#ffd60a]'
                                      : 'bg-[#ff9500]/12 text-[#c26700]'
                                  }`}
                                >
                                  {isGraceOnly
                                    ? isZh
                                      ? '宽限付息'
                                      : 'Grace'
                                    : isZh
                                    ? '还本付息'
                                    : 'Repay'}
                                </span>
                              </div>

                              <div className="text-right">{formatCny(row.principalDue)}</div>
                              <div className={`text-right ${textSecondary}`}>
                                {formatCny(row.interestDue)}
                              </div>
                              <div className="text-right font-semibold">
                                {formatCny(row.totalDue)}
                              </div>
                              <div className={`text-right font-medium ${accentText}`}>
                                {formatCny(row.totalDue / 12)}
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => handleToggleYearPaid(row.year, !row.allPaid)}
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                    row.allPaid
                                      ? systemDark
                                        ? 'bg-[#30d158]/20 text-[#30d158]'
                                        : 'bg-[#16a34a]/12 text-[#15803d]'
                                      : systemDark
                                      ? 'bg-white/10 text-white/75 hover:bg-white/16'
                                      : 'bg-black/[0.06] text-[#48484a] hover:bg-black/[0.10]'
                                  }`}
                                >
                                  {row.allPaid ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      {isZh ? '已还' : 'Paid'}
                                    </>
                                  ) : isZh ? (
                                    '标记已还'
                                  ) : (
                                    'Mark Paid'
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 子视图 2：逐期明细 */}
                  {loanTab === 'schedule' && (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedContractFilter('all')}
                          className={`rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                            selectedContractFilter === 'all'
                              ? accentBtn
                              : `${cardBg} ${textSecondary}`
                          }`}
                        >
                          {isZh ? `全部合同 (${loans.length})` : `All (${loans.length})`}
                        </button>
                        {loans.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedContractFilter(c.id)}
                            className={`rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                              selectedContractFilter === c.id
                                ? accentBtn
                                : `${cardBg} ${textSecondary}`
                            }`}
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>

                      <div className={`overflow-hidden rounded-[14px] border ${borderCol}`}>
                        <div className={`divide-y ${borderCol}`}>
                          {filteredPeriods.map((p) => (
                            <div
                              key={`${p.contractId}-${p.periodKey}`}
                              className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleFinanceLoanPeriodPaid(p.contractId, p.periodKey)
                                  }
                                  className={`shrink-0 cursor-pointer transition ${
                                    p.paid ? accentText : textMuted
                                  }`}
                                  aria-label={p.paid ? 'Mark unpaid' : 'Mark paid'}
                                >
                                  {p.paid ? (
                                    <CheckCircle2 className="h-4.5 w-4.5" />
                                  ) : (
                                    <Circle className="h-4.5 w-4.5" />
                                  )}
                                </button>
                                <div className="min-w-0">
                                  <div
                                    className={`truncate font-medium ${
                                      p.paid ? 'line-through opacity-55' : ''
                                    }`}
                                  >
                                    {p.dueDate} · {p.contractName}
                                  </div>
                                  <div className={`text-[11px] tabular-nums ${textMuted}`}>
                                    {isZh
                                      ? `本金 ${formatCny(p.principalDue)} + 利息 ${formatCny(p.interestDue)} · 期后余本 ${formatCny(p.remainingPrincipalAfter)}`
                                      : `Principal ${formatCny(p.principalDue)} + Interest ${formatCny(p.interestDue)}`}
                                  </div>
                                </div>
                              </div>
                              <div className="shrink-0 text-right tabular-nums">
                                <div className="font-semibold">{formatCny(p.totalDue)}</div>
                                <div className={`text-[10.5px] ${textMuted}`}>
                                  {p.phase === 'grace'
                                    ? isZh
                                      ? '宽限期付息'
                                      : 'Grace'
                                    : isZh
                                    ? '还本付息'
                                    : 'Principal+Int'}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 子视图 3：贷款合同管理 */}
                  {loanTab === 'contracts' && (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {loans.map((c) => {
                        const sched = buildContractSchedule(c);
                        const paidCount = sched.filter((s) => s.paid).length;
                        const totalInt = sched.reduce((s, p) => s + p.interestDue, 0);
                        return (
                          <div
                            key={c.id}
                            className={`flex flex-col justify-between rounded-[14px] border p-4 ${borderCol} ${cardBg}`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate text-[14px] font-semibold">
                                    {c.name}
                                  </div>
                                  <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                                    {c.repayMode === 'cdb_annual'
                                      ? isZh
                                        ? '国开行生源地 · 按年结息/等额本金'
                                        : 'CDB Annual'
                                      : c.repayMode === 'monthly_equal_installment'
                                      ? isZh
                                        ? '按月 · 等额本息'
                                        : 'Monthly Equal Installment'
                                      : isZh
                                      ? '按月 · 等额本金'
                                      : 'Monthly Equal Principal'}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormError(null);
                                      setFormState(contractToForm(c));
                                    }}
                                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                                      systemDark
                                        ? 'hover:bg-white/10 text-white/70'
                                        : 'hover:bg-black/[0.06] text-[#48484a]'
                                    }`}
                                    title={isZh ? '编辑' : 'Edit'}
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeFinanceLoan(c.id)}
                                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                                      systemDark
                                        ? 'hover:bg-[#ff453a]/20 text-[#ff6961]'
                                        : 'hover:bg-[#ff3b30]/10 text-[#ff3b30]'
                                    }`}
                                    title={isZh ? '删除' : 'Delete'}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] tabular-nums">
                                <div>
                                  <div className={`text-[10.5px] ${textMuted}`}>
                                    {isZh ? '合同本金' : 'Principal'}
                                  </div>
                                  <div className="font-semibold">{formatCny(c.principal)}</div>
                                </div>
                                <div>
                                  <div className={`text-[10.5px] ${textMuted}`}>
                                    {isZh ? '年利率' : 'Rate'}
                                  </div>
                                  <div className="font-semibold">{c.annualRate}%</div>
                                </div>
                                <div>
                                  <div className={`text-[10.5px] ${textMuted}`}>
                                    {isZh ? '预计总息' : 'Est. Interest'}
                                  </div>
                                  <div className="font-semibold">{formatCny(totalInt)}</div>
                                </div>
                              </div>
                            </div>

                            <div className={`mt-3 flex items-center justify-between border-t pt-2.5 text-[11px] tabular-nums ${borderCol} ${textSecondary}`}>
                              <span>
                                {c.disbursementYear} → {c.disbursementYear + c.loanYears} ·{' '}
                                {isZh ? `毕业 ${c.graduationYear} · 宽限 ${c.graceYears}年` : `Grad ${c.graduationYear} · Grace ${c.graceYears}y`}
                              </span>
                              <span>
                                {paidCount}/{sched.length} {isZh ? '期' : 'paid'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 新增/编辑贷款合同浮层表单 */}
          {formState && (
            <div
              className="absolute inset-0 z-30 flex items-center justify-center bg-black/35 p-4"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                  setFormState(null);
                  setFormError(null);
                }
              }}
            >
              <form
                onSubmit={handleSaveForm}
                className={`flex max-h-[90%] w-full max-w-[520px] flex-col overflow-hidden rounded-[18px] border shadow-2xl ${borderCol} ${
                  systemDark ? 'bg-[#242426] text-white/95' : 'bg-white text-[#1c1c1e]'
                }`}
              >
                <div className={`flex items-center justify-between border-b px-5 py-3.5 ${borderCol}`}>
                  <h3 className="text-[14px] font-semibold">
                    {formState.id
                      ? isZh
                        ? '编辑贷款合同'
                        : 'Edit Loan Contract'
                      : isZh
                      ? '添加助学贷款合同'
                      : 'Add Student Loan Contract'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setFormState(null);
                      setFormError(null);
                    }}
                    className={`flex h-7 w-7 items-center justify-center rounded-full cursor-pointer ${
                      systemDark ? 'hover:bg-white/10' : 'hover:bg-black/[0.06]'
                    }`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3.5">
                  <div>
                    <label className={`mb-1 block text-[12px] font-medium ${textSecondary}`}>
                      {isZh ? '合同名称' : 'Contract Name'}
                    </label>
                    <input
                      type="text"
                      value={formState.name}
                      onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                      placeholder={isZh ? '例如：2024 学年生源地助学贷款' : 'e.g. 2024 Student Loan'}
                      className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                    />
                  </div>

                  <div>
                    <label className={`mb-1 block text-[12px] font-medium ${textSecondary}`}>
                      {isZh ? '还款模式' : 'Repayment Mode'}
                    </label>
                    <select
                      value={formState.repayMode}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          repayMode: e.target.value as FinanceLoanRepayMode,
                        })
                      }
                      className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                    >
                      <option value="cdb_annual">
                        {isZh
                          ? '国开行生源地贷款（按年结息 / 宽限期只还息 / 等额本金）'
                          : 'CDB Student Loan (Annual Interest / Equal Principal)'}
                      </option>
                      <option value="monthly_equal_installment">
                        {isZh ? '按月还款 · 等额本息' : 'Monthly · Equal Installment'}
                      </option>
                      <option value="monthly_equal_principal">
                        {isZh ? '按月还款 · 等额本金' : 'Monthly · Equal Principal'}
                      </option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={`mb-1 block text-[12px] font-medium ${textSecondary}`}>
                        {isZh ? '贷款本金（元）' : 'Principal (CNY)'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        value={formState.principal}
                        onChange={(e) => setFormState({ ...formState, principal: e.target.value })}
                        className={`w-full px-3 py-2 text-[13px] tabular-nums ${macFieldClass(systemDark)}`}
                      />
                    </div>
                    <div>
                      <label className={`mb-1 block text-[12px] font-medium ${textSecondary}`}>
                        {isZh ? '年利率（%）' : 'Annual Rate (%)'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="30"
                        value={formState.annualRate}
                        onChange={(e) => setFormState({ ...formState, annualRate: e.target.value })}
                        className={`w-full px-3 py-2 text-[13px] tabular-nums ${macFieldClass(systemDark)}`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <label className={`mb-1 block text-[11.5px] font-medium ${textSecondary}`}>
                        {isZh ? '放款年份' : 'Disbursed'}
                      </label>
                      <input
                        type="number"
                        value={formState.disbursementYear}
                        onChange={(e) =>
                          setFormState({ ...formState, disbursementYear: e.target.value })
                        }
                        className={`w-full px-2.5 py-2 text-[13px] tabular-nums ${macFieldClass(systemDark)}`}
                      />
                    </div>
                    <div>
                      <label className={`mb-1 block text-[11.5px] font-medium ${textSecondary}`}>
                        {isZh ? '毕业年份' : 'Graduation'}
                      </label>
                      <input
                        type="number"
                        value={formState.graduationYear}
                        onChange={(e) =>
                          setFormState({ ...formState, graduationYear: e.target.value })
                        }
                        className={`w-full px-2.5 py-2 text-[13px] tabular-nums ${macFieldClass(systemDark)}`}
                      />
                    </div>
                    <div>
                      <label className={`mb-1 block text-[11.5px] font-medium ${textSecondary}`}>
                        {isZh ? '宽限期(年)' : 'Grace (Yrs)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={formState.graceYears}
                        onChange={(e) =>
                          setFormState({ ...formState, graceYears: e.target.value })
                        }
                        className={`w-full px-2.5 py-2 text-[13px] tabular-nums ${macFieldClass(systemDark)}`}
                      />
                    </div>
                    <div>
                      <label className={`mb-1 block text-[11.5px] font-medium ${textSecondary}`}>
                        {isZh ? '总年限(年)' : 'Term (Yrs)'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        value={formState.loanYears}
                        onChange={(e) =>
                          setFormState({ ...formState, loanYears: e.target.value })
                        }
                        className={`w-full px-2.5 py-2 text-[13px] tabular-nums ${macFieldClass(systemDark)}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`mb-1 block text-[12px] font-medium ${textSecondary}`}>
                      {isZh ? '备注（可选）' : 'Note (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={formState.note}
                      onChange={(e) => setFormState({ ...formState, note: e.target.value })}
                      placeholder={isZh ? '例如：合同编号、LPR 减点说明' : 'Contract ID or rate note'}
                      className={`w-full px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
                    />
                  </div>

                  {formPreview && (
                    <div className={`rounded-[12px] p-3 text-[12px] tabular-nums ${cardBg}`}>
                      <div className="flex items-center justify-between">
                        <span className={textSecondary}>
                          {isZh ? '预计总期数 / 总利息' : 'Periods / Est. Interest'}
                        </span>
                        <span className="font-semibold">
                          {formPreview.periodCount} {isZh ? '期' : 'periods'} ·{' '}
                          {formatCny(formPreview.totalInterest)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className={textSecondary}>
                          {isZh ? '毕业当年应还 / 正常期首期应还' : 'Grad Yr / Repay Phase'}
                        </span>
                        <span className={`font-semibold ${accentText}`}>
                          {formatCny(formPreview.firstYearTotal)} / {formatCny(formPreview.peakSinglePeriod)}
                        </span>
                      </div>
                    </div>
                  )}

                  {formError && (
                    <div className="rounded-[10px] bg-[#ff3b30]/12 px-3 py-2 text-[12px] font-medium text-[#ff3b30]">
                      {formError}
                    </div>
                  )}
                </div>

                <div className={`flex items-center justify-end gap-2 border-t px-5 py-3 ${borderCol}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setFormState(null);
                      setFormError(null);
                    }}
                    className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-medium cursor-pointer ${cardBg}`}
                  >
                    {isZh ? '取消' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className={`rounded-[9px] px-4 py-1.5 text-[12.5px] font-semibold cursor-pointer ${accentBtn}`}
                  >
                    {isZh ? '保存合同' : 'Save Contract'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
    </MacWindowShell>
  );
};
