// src/features/payroll/BankPayroll.tsx
import React, { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  Table,
  Tag,
  Button,
  Space,
  message,
  Input,
  Select,
  Typography,
  Card,
  Tooltip,
  Drawer,
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  EyeOutlined,
  ArrowLeftOutlined,
  TeamOutlined,
  FileTextOutlined,
  PlusOutlined,
  FileDoneOutlined,
  DollarOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
import { bankPayrollApi } from './api/bankPayrollApi';
import { payrollApi } from './api/payrollApi';
import type { BankPayrollRow } from './types/bankPayroll.types';
import type { BankPeriodSummary } from './api/bankPayrollApi';
import type { BankPaymentPreview, PeriodPreview } from './types/payroll.types';
import SalaryPreviewDrawer from './components/SalaryPreviewDrawer';
import BankPaymentModal from './components/BankPaymentModal';
import PeriodPreviewDrawer from './components/PeriodPreviewDrawer';
import PeriodDetailsModal from './components/PeriodDetailsModal';
import BookPayrollExpenseModal from './components/BookPayrollExpenseModal';
import PayrollExpensePaymentModal from './components/PayrollExpensePaymentModal';
import CashPaymentModal from './components/CashPaymentModal';
import PayrollAccountingSettings from './PayrollAccountingSettings';

const { Title, Text } = Typography;

const MONTH_NAMES = [
  '',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const money = (v?: number) => formatCurrency(v);

const actionBtnStyle = (color: string): CSSProperties => ({ color });

/** Employee row still has an unpaid cash leg (booked, cash > 0, not cash-paid). */
const isRowCashReady = (r: BankPayrollRow): boolean =>
  !!r.accounting_posted &&
  !(r as any).cash_paid &&
  r.payment_status !== 'PAID' &&
  Number(r.cash_payment || 0) > 0;

/**
 * Period still has cash left to pay. Prefers API `cash_ready` (count of booked,
 * unpaid cash rows), then `cash_paid_amount`, then the old booked/ready guard.
 */
const isPeriodCashPayable = (p: BankPeriodSummary): boolean => {
  const cash = Number(p.cash_payment || 0);
  if (cash <= 0) return false;
  const cashReady = (p as any).cash_ready;
  if (cashReady != null) return Number(cashReady) > 0;
  if (p.cash_paid_amount != null) {
    return Number(p.cash_paid_amount) < cash - 0.01 && p.pending === 0;
  }
  return p.pending === 0 && p.ready > 0;
};

type StatusFilter = 'PENDING' | 'ACCRUED' | 'PAID' | 'ALL';
type PeriodStatusFilter = 'ALL' | 'PENDING_ACCRUAL' | 'PENDING_BANK' | 'CLOSED';

interface BankAccountOption {
  id: string;
  code?: string;
  name: string;
}

/** Same icon set / colors as Purchase Expense ActionLegend */
const ICON = {
  view: '#64748B',
  book: '#722ED1',
  payment: '#1677FF',
  cash: '#13C2C2',
  voucher: '#13C2C2',
} as const;

/** Purchase-Expense-style thin action legend strip. */
const IconLegend: React.FC = () => (
  <div
    style={{
      background: '#fff',
      borderBottom: '1px solid #e2e8f0',
      padding: '8px 12px',
      marginBottom: 12,
      display: 'flex',
      flexWrap: 'wrap',
      gap: '4px 20px',
      alignItems: 'center',
    }}
  >
    {[
      { icon: <TeamOutlined />, label: 'View employees', color: ICON.view },
      { icon: <EyeOutlined />, label: 'Preview', color: ICON.view },
      { icon: <FileTextOutlined />, label: 'Book expense', color: ICON.book },
      { icon: <PlusOutlined />, label: 'Expense payment', color: ICON.payment },
      { icon: <DollarOutlined />, label: 'Cash payment', color: ICON.cash },
      { icon: <FileDoneOutlined />, label: 'Print voucher', color: ICON.voucher },
    ].map((item) => (
      <span
        key={item.label}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 12,
        }}
      >
        <span style={{ color: item.color, fontSize: 13 }}>{item.icon}</span>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {item.label}
        </Text>
      </span>
    ))}
  </div>
);

type StepState = 'pending' | 'active' | 'done';

const stepColor = (s: StepState) =>
  s === 'done' ? '#52c41a' : s === 'active' ? '#1677FF' : '#d9d9d9';

const StepDot: React.FC<{ state: StepState }> = ({ state }) => (
  <span
    style={{
      width: 7,
      height: 7,
      borderRadius: '50%',
      display: 'inline-block',
      flexShrink: 0,
      background: stepColor(state),
    }}
  />
);

/**
 * Per-period progress: Expense booked → Bank payment → Cash payment
 * (cash step only shown when the period actually has a cash leg).
 *
 * Uses period.pending / period.ready to derive Booked + Payment progress.
 * Prefers period.bank_paid_amount / period.cash_paid_amount (already
 * declared on BankPeriodSummary) when the backend populates them, so the
 * bank vs. cash legs light up independently once that split exists;
 * until then it falls back to "everything booked & nothing left ready"
 * as a combined paid signal for both legs.
 */
const PeriodProgress: React.FC<{ period: BankPeriodSummary }> = ({ period }) => {
  const entries = period.entries || 0;
  const pending = period.pending || 0;
  const ready = period.ready || 0;
  const hasBank = Number(period.bank_amount || 0) > 0;
  const hasCash = Number(period.cash_payment || 0) > 0;

  const bookedState: StepState =
    entries === 0 ? 'pending' : pending === 0 ? 'done' : pending < entries ? 'active' : 'pending';

  const fullyPaidFallback = pending === 0 && ready === 0 && entries > 0;
  const paymentActiveFallback = pending === 0 && ready > 0;

  const legState = (paidAmount: number | undefined, dueAmount: number): StepState => {
    if (paidAmount != null) {
      if (paidAmount >= dueAmount - 0.01) return 'done';
      return pending === 0 ? 'active' : 'pending';
    }
    if (fullyPaidFallback) return 'done';
    if (paymentActiveFallback) return 'active';
    return 'pending';
  };

  const bankState = legState(period.bank_paid_amount, period.bank_amount ?? 0);
  const cashState = legState(period.cash_paid_amount, period.cash_payment ?? 0);

  const steps: { label: string; state: StepState }[] = [
    { label: 'Expense booked', state: bookedState },
    ...(hasBank ? [{ label: 'Bank payment', state: bankState }] : []),
    ...(hasCash ? [{ label: 'Cash payment', state: cashState }] : []),
  ];

  const stateLabel = (s: StepState) =>
    s === 'done' ? 'Done' : s === 'active' ? 'In progress' : 'Not started';

  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
      {steps.map((s, i) => (
        <React.Fragment key={s.label}>
          {i > 0 && <span style={{ width: 10, height: 1, background: '#d9d9d9' }} />}
          <Tooltip title={`${s.label}: ${stateLabel(s.state)}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <StepDot state={s.state} />
              <Text type="secondary" style={{ fontSize: 10, whiteSpace: 'nowrap' }}>
                {s.label}
              </Text>
            </span>
          </Tooltip>
        </React.Fragment>
      ))}
    </div>
  );
};

/** Purchase-Expense-style single-line totals strip (replaces the stat-card grid). */
const TotalsStrip: React.FC<{ items: { label: string; value: React.ReactNode }[] }> = ({
  items,
}) => (
  <div
    style={{
      display: 'flex',
      flexWrap: 'wrap',
      gap: 24,
      alignItems: 'baseline',
      padding: '8px 4px',
      marginBottom: 12,
      fontSize: 13,
    }}
  >
    {items.map((it) => (
      <span key={it.label}>
        <Text type="secondary">{it.label}: </Text>
        <Text strong>{it.value}</Text>
      </span>
    ))}
  </div>
);

const BankPayroll: React.FC = () => {
  const [accountingSetupOpen, setAccountingSetupOpen] = useState(false);
  const queryClient = useQueryClient();

  const [selectedPeriod, setSelectedPeriod] = useState<{
    year: number;
    month: number;
  } | null>(null);
  const [detailsPeriod, setDetailsPeriod] = useState<BankPeriodSummary | null>(null);
  const [accrualPreviewOpen, setAccrualPreviewOpen] = useState(false);
  const [accrualPreviewData, setAccrualPreviewData] = useState<PeriodPreview | null>(null);
  const [accrualPreviewLoading, setAccrualPreviewLoading] = useState(false);
  const [busyPeriodKey] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [periodStatus, setPeriodStatus] = useState<PeriodStatusFilter>('ALL');

  const [bookExpensePeriod, setBookExpensePeriod] = useState<BankPeriodSummary | null>(null);
  const [expensePaymentPeriod, setExpensePaymentPeriod] =
    useState<BankPeriodSummary | null>(null);
  // Period-level (batch) cash payment modal
  const [cashPayPeriod, setCashPayPeriod] = useState<BankPeriodSummary | null>(null);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payRow, setPayRow] = useState<BankPayrollRow | null>(null);
  const [accruingRowId, setAccruingRowId] = useState<number | null>(null);
  const [, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [, setBankAccountsLoading] = useState(false);

  const [previewId, setPreviewId] = useState<number | null>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [bankPreviewOpen, setBankPreviewOpen] = useState(false);
  const [bankPreviewData, setBankPreviewData] = useState<BankPaymentPreview | null>(null);
  const [bankPreviewLoading, setBankPreviewLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const loadBankAccounts = async () => {
      setBankAccountsLoading(true);
      try {
        const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id'));
        const response = await api.get('/general-ledger/coa/flat', {
          params: { is_active: true, fiscal_period_id: fiscalPeriodId || undefined },
        });
        const rows = Array.isArray(response.data) ? response.data : response.data?.data || [];
        setBankAccounts(
          rows
            .filter((account: any) => account.allow_posting && !account.is_group)
            .map((account: any) => ({
              id: String(account.id),
              code: account.code,
              name: account.name,
            })),
        );
      } catch {
        message.error('Failed to load bank accounts');
      } finally {
        setBankAccountsLoading(false);
      }
    };

    loadBankAccounts();
  }, []);

  const {
    data: summaryData,
    isLoading: periodsLoading,
    refetch: refetchPeriods,
    isFetching: periodsFetching,
  } = useQuery({
    queryKey: ['bank-payroll-periods'],
    queryFn: () => bankPayrollApi.getPeriodsSummary(),
    staleTime: 20_000,
  });

  const periods: BankPeriodSummary[] = summaryData?.periods ?? [];
  const grandTotals = summaryData?.totals ?? {
    entries: 0,
    pending: 0,
    ready: 0,
    paid: 0,
    base_salary: 0,
    transport_allowance: 0,
    family_allowance: 0,
    housing_allowance: 0,
    payable_base_salary: 0,
    payable_transport_allowance: 0,
    payable_family_allowance: 0,
    payable_housing_allowance: 0,
    overtime_amount: 0,
    gross_salary: 0,
    pension: 0,
    employee_social_security: 0,
    employer_social_security: 0,
    taxable_salary: 0,
    ipr_tax: 0,
    monthly_recovery_amount: 0,
    net_salary: 0,
    rounded_salary: 0,
    cash_payment: 0,
    bank_transfer: 0,
    bank_amount: 0,
    cash_paid_amount: 0,
    bank_paid_amount: 0,
    period_count: 0,
  };

  const {
    data: monthRows = [],
    isLoading: monthLoading,
    refetch: refetchMonth,
    isFetching: monthFetching,
  } = useQuery<BankPayrollRow[]>({
    queryKey: ['bank-payroll-month', selectedPeriod?.year, selectedPeriod?.month],
    queryFn: () =>
      bankPayrollApi.getEntries({ status: 'ALL' }).then((rows) =>
        rows.filter(
          (r) =>
            r.salary_year === selectedPeriod!.year &&
            r.salary_month === selectedPeriod!.month,
        ),
      ),
    enabled: !!selectedPeriod,
    staleTime: 20_000,
  });

  const filteredRows = useMemo(() => {
    let list = monthRows;
    if (status === 'PENDING') {
      list = list.filter((r) => !r.accounting_posted);
    } else if (status === 'ACCRUED') {
      list = list.filter(
        (r) => r.accounting_posted && !r.bank_paid && r.payment_status !== 'PAID',
      );
    } else if (status === 'PAID') {
      list = list.filter((r) => r.bank_paid || r.payment_status === 'PAID');
    }
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (r) =>
          r.employee_name?.toLowerCase().includes(q) ||
          r.employee_code?.toLowerCase().includes(q),
      );
    }
    return list;
  }, [monthRows, status, search]);

  const n = (v?: number) => Number(v || 0);
  const moneyCell = (v?: number) => formatCurrency(n(v));

  const totalBank = filteredRows.reduce((s, r) => s + n(r.bank_amount), 0);
  const readyToPayCount = monthRows.filter(
    (r) => r.accounting_posted && !r.bank_paid && r.payment_status !== 'PAID',
  ).length;
  const pendingCount = monthRows.filter((r) => !r.accounting_posted).length;
  const cashReadyCount = monthRows.filter(isRowCashReady).length;

  const getPeriodStatus = (period: BankPeriodSummary): Exclude<PeriodStatusFilter, 'ALL'> => {
    if (period.pending > 0) return 'PENDING_ACCRUAL';
    if (period.ready > 0) return 'PENDING_BANK';
    return 'CLOSED';
  };

  const visiblePeriods = useMemo(
    () =>
      periodStatus === 'ALL'
        ? periods
        : periods.filter((period) => getPeriodStatus(period) === periodStatus),
    [periods, periodStatus],
  );

  const totals = useMemo(() => {
    const sum = (key: keyof BankPayrollRow) =>
      filteredRows.reduce((s, r) => s + n(r[key] as number), 0);
    return {
      base_salary: sum('base_salary'),
      transport_allowance: sum('transport_allowance'),
      family_allowance: sum('family_allowance'),
      housing_allowance: sum('housing_allowance'),
      payable_base_salary: sum('payable_base_salary'),
      payable_transport_allowance: sum('payable_transport_allowance'),
      payable_family_allowance: sum('payable_family_allowance'),
      payable_housing_allowance: sum('payable_housing_allowance'),
      overtime_amount: sum('overtime_amount'),
      gross_salary: sum('gross_salary'),
      pension: sum('pension'),
      employee_social_security: sum('employee_social_security'),
      employer_social_security: sum('employer_social_security'),
      taxable_salary: sum('taxable_salary'),
      ipr_tax: sum('ipr_tax'),
      monthly_recovery_amount: sum('monthly_recovery_amount'),
      net_salary: sum('net_salary'),
      rounded_salary: sum('rounded_salary'),
      cash_payment: sum('cash_payment'),
      bank_transfer: filteredRows.reduce(
        (s, r) => s + n(r.bank_transfer ?? r.bank_amount),
        0,
      ),
      bank_amount: sum('bank_amount'),
    };
  }, [filteredRows]);

  /** Builds a period summary from the currently selected month (month view). */
  const monthPeriodSummary = (): BankPeriodSummary => ({
    salary_year: selectedPeriod!.year,
    salary_month: selectedPeriod!.month,
    entries: monthRows.length,
    pending: pendingCount,
    ready: readyToPayCount,
    paid: monthRows.filter((r) => r.bank_paid || r.payment_status === 'PAID').length,
    net_salary: 0,
    rounded_salary: 0,
    cash_payment: totals.cash_payment,
    bank_transfer: 0,
    bank_amount: 0,
  });

  const invalidatePayrollQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['bank-payroll-periods'] });
    queryClient.invalidateQueries({ queryKey: ['bank-payroll-month'] });
    queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
  };

  const openPeriod = (period: BankPeriodSummary) => {
    setSelectedPeriod({ year: period.salary_year, month: period.salary_month });
    setStatus('ALL');
    setSearchInput('');
    setSearch('');
  };

  const openBookExpensePreview = async (period: BankPeriodSummary) => {
    setAccrualPreviewOpen(true);
    setAccrualPreviewLoading(true);
    setAccrualPreviewData(null);
    try {
      const data = await payrollApi.getPeriodPreview(
        period.salary_year,
        period.salary_month,
        false,
      );
      setAccrualPreviewData(data);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load book expense preview');
      setAccrualPreviewOpen(false);
    } finally {
      setAccrualPreviewLoading(false);
    }
  };

  const openExpensePaymentPreview = async (period: BankPeriodSummary) => {
    setBankPreviewOpen(true);
    setBankPreviewLoading(true);
    setBankPreviewData(null);
    try {
      const data = await payrollApi.getBankPaymentPreview(
        period.salary_year,
        period.salary_month,
      );
      setBankPreviewData(data);
      if (!data.employeeCount) {
        message.info((data as any).message || 'No bank entries ready for expense payment');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load expense payment preview');
      setBankPreviewOpen(false);
    } finally {
      setBankPreviewLoading(false);
    }
  };

  const openPreview = async (salaryId: number) => {
    setPreviewId(salaryId);
    setPreviewLoading(true);
    try {
      const data = await bankPayrollApi.getPreview(salaryId);
      setPreviewData(data);
    } catch {
      message.error('Failed to load preview');
      setPreviewId(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openPayModal = (r: BankPayrollRow) => {
    setPayRow(r);
    setPayModalOpen(true);
  };

  /** Employee-row cash: opens the same period batch modal. */
  const handleCashPaymentRow = (r: BankPayrollRow) => {
    if (!r.accounting_posted) {
      message.warning('Book expense for this salary before cash payment');
      return;
    }
    if ((r as any).cash_paid || r.payment_status === 'PAID') {
      message.info('Cash payment has already been posted');
      return;
    }
    if (Number(r.cash_payment || 0) <= 0) {
      message.warning('This employee has no cash amount to pay');
      return;
    }
    setCashPayPeriod(monthPeriodSummary()); // pays the whole month batch
  };

  const handleExpensePaymentRow = (r: BankPayrollRow) => {
    if (!r.accounting_posted) {
      message.warning('Book expense for this salary before expense payment');
      return;
    }
    if (r.payment_status === 'PAID' || r.bank_paid) {
      message.info('This expense payment has already been posted');
      return;
    }
    if (Number(r.bank_amount || 0) <= 0) {
      message.warning('This employee has no bank amount to pay');
      return;
    }
    openPayModal(r);
  };

  const handleBookExpenseRow = async (r: BankPayrollRow) => {
    setAccruingRowId(r.salary_id);
    try {
      const res = await payrollApi.accrue(r.salary_id);
      if (res.status === 'SUCCESS' || (res as any).status === 'ALREADY_POSTED') {
        message.success(
          (res as any).status === 'ALREADY_POSTED'
            ? 'Already booked'
            : `Booked — Voucher ${(res as any).voucherNumber || (res as any).journalEntryId}`,
        );
        invalidatePayrollQueries();
        refetchMonth();
        refetchPeriods();
      } else {
        message.error((res as any).error || 'Book expense failed');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Book expense failed');
    } finally {
      setAccruingRowId(null);
    }
  };

  const handlePrint = (r: BankPayrollRow) => {
    message.info(`Print coming next for ${r.employee_name}`);
  };

  const openMonthExpensePaymentPreview = async () => {
    if (!selectedPeriod) return;
    setBankPreviewOpen(true);
    setBankPreviewLoading(true);
    setBankPreviewData(null);
    try {
      const data = await payrollApi.getBankPaymentPreview(
        selectedPeriod.year,
        selectedPeriod.month,
      );
      setBankPreviewData(data);
      if (!data.employeeCount) {
        message.info(
          (data as any).message ||
            'No bank entries ready for expense payment (book expense first if still pending)',
        );
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load expense payment preview');
      setBankPreviewOpen(false);
    } finally {
      setBankPreviewLoading(false);
    }
  };

  const statusTag = (r: BankPayrollRow) => {
    if (r.payment_status === 'PAID' || r.bank_paid) return <Tag color="success">Paid</Tag>;
    if (r.accounting_posted) return <Tag color="processing">Ready to pay</Tag>;
    return <Tag color="default">Awaiting book</Tag>;
  };

  /** Shared period-level cash modal (rendered in both month and period trees). */
  const cashModal = cashPayPeriod && (
    <CashPaymentModal
      open
      year={cashPayPeriod.salary_year}
      month={cashPayPeriod.salary_month}
      readyCount={cashPayPeriod.ready}
      onClose={() => setCashPayPeriod(null)}
      onSuccess={() => {
        invalidatePayrollQueries();
        refetchPeriods();
        if (selectedPeriod) refetchMonth();
        setCashPayPeriod(null);
      }}
    />
  );

  const periodColumns: ColumnsType<BankPeriodSummary> = [
    {
      title: 'Period',
      key: 'period',
      fixed: 'left',
      width: 240,
      render: (_, r) => (
        <div>
          <Text strong>
            {MONTH_NAMES[r.salary_month]} {r.salary_year}
          </Text>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {r.entries ?? 0} emp
            </Text>
          </div>
          <PeriodProgress period={r} />
        </div>
      ),
    },
    {
      title: 'Salary Payable',
      key: 'total_payable',
      align: 'right',
      width: 130,
      render: (_, r) => moneyCell(r.rounded_salary ?? r.net_salary),
    },
    {
      title: 'Total Bank Salary Payment',
      key: 'bank_payable',
      align: 'right',
      width: 140,
      render: (_, r) => moneyCell(r.bank_amount ?? r.bank_transfer),
    },
    {
      title: 'Total Cash Salary Payment',
      key: 'cash_payable',
      align: 'right',
      width: 140,
      render: (_, r) => moneyCell(r.cash_payment),
    },
    {
      title: 'Actions',
      key: 'actions',
      fixed: 'right',
      align: 'right',
      width: 220,
      render: (_, period) => {
        const key = `${period.salary_year}-${period.salary_month}`;
        const cashPayable = isPeriodCashPayable(period);

        return (
          <Space size={2} onClick={(e) => e.stopPropagation()}>
            <Tooltip title="View employees">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<TeamOutlined />}
                style={actionBtnStyle(ICON.view)}
                onClick={() => openPeriod(period)}
              />
            </Tooltip>

            <Tooltip title="Preview (book expense)">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle(ICON.view)}
                onClick={() => openBookExpensePreview(period)}
              />
            </Tooltip>

            <Tooltip title={`Book expense${period.pending ? ` (${period.pending})` : ''}`}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileTextOutlined />}
                style={actionBtnStyle(ICON.book)}
                disabled={period.pending === 0}
                loading={busyPeriodKey === key}
                onClick={() => setBookExpensePeriod(period)}
              />
            </Tooltip>

            <Tooltip title={`Expense payment${period.ready ? ` (${period.ready})` : ''}`}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<PlusOutlined />}
                style={actionBtnStyle(ICON.payment)}
                disabled={period.ready === 0}
                onClick={() => setExpensePaymentPeriod(period)}
              />
            </Tooltip>

            <Tooltip title={cashPayable ? 'Cash payment' : 'Cash payment (nothing pending)'}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<DollarOutlined />}
                style={actionBtnStyle(ICON.cash)}
                disabled={!cashPayable}
                onClick={() => setCashPayPeriod(period)}
              />
            </Tooltip>

            <Tooltip title="Expense payment preview">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileDoneOutlined />}
                style={actionBtnStyle(ICON.voucher)}
                onClick={() => openExpensePaymentPreview(period)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  const employeeColumns: ColumnsType<BankPayrollRow> = [
    {
      title: 'Employee',
      dataIndex: 'employee_name',
      key: 'employee_name',
      fixed: 'left',
      width: 160,
      render: (t: string, r) => (
        <div>
          <div style={{ fontWeight: 500 }}>{t}</div>
          <div style={{ fontSize: 12, color: '#888' }}>{r.employee_code}</div>
        </div>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 130,
      fixed: 'left',
      render: (_, r) => statusTag(r),
    },
    {
      title: 'Base Salary',
      dataIndex: 'base_salary',
      width: 120,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Transport Allowance',
      dataIndex: 'transport_allowance',
      width: 130,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Family Allowance',
      dataIndex: 'family_allowance',
      width: 120,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Housing Allowance',
      dataIndex: 'housing_allowance',
      width: 130,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Payable Base',
      dataIndex: 'payable_base_salary',
      width: 120,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Payable Transport',
      dataIndex: 'payable_transport_allowance',
      width: 130,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Payable Family',
      dataIndex: 'payable_family_allowance',
      width: 120,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Payable Housing',
      dataIndex: 'payable_housing_allowance',
      width: 130,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'OT Amount',
      dataIndex: 'overtime_amount',
      width: 110,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Gross Salary',
      dataIndex: 'gross_salary',
      width: 120,
      align: 'right',
      render: (v) => <Text strong>{moneyCell(v)}</Text>,
    },
    {
      title: 'Pension',
      dataIndex: 'pension',
      width: 100,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'INSSQT',
      dataIndex: 'employee_social_security',
      width: 100,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'INSSQP',
      dataIndex: 'employer_social_security',
      width: 100,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Taxable Salary',
      dataIndex: 'taxable_salary',
      width: 120,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'IPR Tax',
      dataIndex: 'ipr_tax',
      width: 100,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Monthly Recovery',
      dataIndex: 'monthly_recovery_amount',
      width: 130,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Net Salary',
      dataIndex: 'net_salary',
      width: 120,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Rounded Salary',
      dataIndex: 'rounded_salary',
      width: 120,
      align: 'right',
      render: (v) => <Text strong>{moneyCell(v)}</Text>,
    },
    {
      title: 'Payment Mode',
      dataIndex: 'payment_mode',
      width: 110,
      render: (m) => <Tag>{m || '—'}</Tag>,
    },
    {
      title: 'Bank Transfer',
      key: 'bank_transfer_col',
      width: 120,
      align: 'right',
      render: (_, r) => moneyCell(r.bank_transfer ?? r.bank_amount),
    },
    {
      title: 'Cash Transfer',
      dataIndex: 'cash_payment',
      width: 110,
      align: 'right',
      render: (v) => moneyCell(v),
    },
    {
      title: 'Bank Amount',
      dataIndex: 'bank_amount',
      width: 120,
      align: 'right',
      render: (v) => <Text strong>{moneyCell(v)}</Text>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 170,
      fixed: 'right',
      align: 'right',
      render: (_, r) => {
        const readyToPay =
          r.accounting_posted && r.payment_status !== 'PAID' && !r.bank_paid;
        const readyForCash = isRowCashReady(r);
        const readyForBank = readyToPay && Number(r.bank_amount || 0) > 0;
        const isPaid = r.payment_status === 'PAID' || r.bank_paid;
        return (
          <Space size={2}>
            <Tooltip title="Preview">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle(ICON.view)}
                onClick={() => openPreview(r.salary_id)}
              />
            </Tooltip>
            {!r.accounting_posted && (
              <Tooltip title="Book expense">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FileTextOutlined />}
                  style={actionBtnStyle(ICON.book)}
                  loading={accruingRowId === r.salary_id}
                  onClick={() => handleBookExpenseRow(r)}
                />
              </Tooltip>
            )}
            {readyForBank && (
              <Tooltip title="Expense payment (bank)">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<PlusOutlined />}
                  style={actionBtnStyle(ICON.payment)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleExpensePaymentRow(r);
                  }}
                />
              </Tooltip>
            )}
            {readyForCash && (
              <Tooltip title="Cash payment (whole period)">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<DollarOutlined />}
                  style={actionBtnStyle(ICON.cash)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCashPaymentRow(r);
                  }}
                />
              </Tooltip>
            )}
            {isPaid && (
              <Tooltip title="Print voucher">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FileDoneOutlined />}
                  style={actionBtnStyle(ICON.voucher)}
                  onClick={() => handlePrint(r)}
                />
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  // ——— Month detail ———
  if (selectedPeriod) {
    const label = `${MONTH_NAMES[selectedPeriod.month]} ${selectedPeriod.year}`;

    return (
      <div style={{ padding: 12, background: '#fff', minHeight: '100%' }}>
        <Space style={{ marginBottom: 4 }}>
          <Tooltip title="Back to periods">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<ArrowLeftOutlined />}
              onClick={() => setSelectedPeriod(null)}
            />
          </Tooltip>
          <Title level={5} style={{ margin: 0 }}>
            Bank Payroll — {label}
          </Title>
        </Space>
        <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>
          Pending, ready to pay, and paid bank entries for this month.
        </Text>

        <TotalsStrip
          items={[
            { label: 'Total bank (filtered)', value: money(totalBank) },
            { label: 'Showing', value: filteredRows.length },
            { label: 'Ready to pay', value: readyToPayCount },
            { label: 'Awaiting book', value: pendingCount },
          ]}
        />

        <IconLegend />

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            marginBottom: 12,
          }}
        >
          <Input
            placeholder="Search employee / code"
            prefix={<SearchOutlined />}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            allowClear
            style={{ width: 220 }}
          />
          <Select
            value={status}
            style={{ width: 170 }}
            onChange={(v) => setStatus(v)}
            options={[
              { value: 'ALL', label: 'All statuses' },
              { value: 'PENDING', label: 'Awaiting book' },
              { value: 'ACCRUED', label: 'Ready to pay' },
              { value: 'PAID', label: 'Paid' },
            ]}
          />
          <Tooltip title="Refresh">
            <Button
              icon={<ReloadOutlined />}
              onClick={() => refetchMonth()}
              loading={monthFetching}
            >
              Refresh
            </Button>
          </Tooltip>
          <Tooltip title={`Book expense (${pendingCount})`}>
            <Button
              icon={<FileTextOutlined />}
              style={actionBtnStyle(ICON.book)}
              disabled={pendingCount === 0}
              onClick={() =>
                setBookExpensePeriod({
                  ...monthPeriodSummary(),
                  cash_payment: 0,
                })
              }
            >
              Book expense
            </Button>
          </Tooltip>
          <Tooltip title="Preview expense payment">
            <Button icon={<EyeOutlined />} onClick={openMonthExpensePaymentPreview}>
              Preview payment
            </Button>
          </Tooltip>
          <Tooltip title={`Expense payment (${readyToPayCount})`}>
            <Button
              icon={<PlusOutlined />}
              style={actionBtnStyle(ICON.payment)}
              disabled={readyToPayCount === 0}
              onClick={() =>
                setExpensePaymentPeriod({
                  ...monthPeriodSummary(),
                  cash_payment: 0,
                })
              }
            >
              Expense payment
            </Button>
          </Tooltip>
          <Tooltip title={`Cash payment (${cashReadyCount})`}>
            <Button
              icon={<DollarOutlined />}
              style={actionBtnStyle(ICON.cash)}
              disabled={cashReadyCount === 0}
              onClick={() => setCashPayPeriod(monthPeriodSummary())}
            >
              Cash payment
            </Button>
          </Tooltip>
        </div>

        <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
          <Table
            columns={employeeColumns}
            dataSource={filteredRows}
            rowKey="salary_id"
            loading={monthLoading}
            size="small"
            scroll={{ x: 3100 }}
            pagination={{ pageSize: 20, showSizeChanger: true }}
            locale={{ emptyText: 'No bank entries for this filter' }}
            summary={() => (
              <Table.Summary fixed>
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={2}>
                    <Text strong>Total ({filteredRows.length})</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">
                    <Text strong>{moneyCell(totals.base_salary)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right">
                    <Text strong>{moneyCell(totals.transport_allowance)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={4} align="right">
                    <Text strong>{moneyCell(totals.family_allowance)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={5} align="right">
                    <Text strong>{moneyCell(totals.housing_allowance)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={6} align="right">
                    <Text strong>{moneyCell(totals.payable_base_salary)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={7} align="right">
                    <Text strong>{moneyCell(totals.payable_transport_allowance)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={8} align="right">
                    <Text strong>{moneyCell(totals.payable_family_allowance)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={9} align="right">
                    <Text strong>{moneyCell(totals.payable_housing_allowance)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={10} align="right">
                    <Text strong>{moneyCell(totals.overtime_amount)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={11} align="right">
                    <Text strong>{moneyCell(totals.gross_salary)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={12} align="right">
                    <Text strong>{moneyCell(totals.pension)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={13} align="right">
                    <Text strong>{moneyCell(totals.employee_social_security)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={14} align="right">
                    <Text strong>{moneyCell(totals.employer_social_security)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={15} align="right">
                    <Text strong>{moneyCell(totals.taxable_salary)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={16} align="right">
                    <Text strong>{moneyCell(totals.ipr_tax)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={17} align="right">
                    <Text strong>{moneyCell(totals.monthly_recovery_amount)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={18} align="right">
                    <Text strong>{moneyCell(totals.net_salary)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={19} align="right">
                    <Text strong>{moneyCell(totals.rounded_salary)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={20} />
                  <Table.Summary.Cell index={21} align="right">
                    <Text strong>{moneyCell(totals.bank_transfer)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={22} align="right">
                    <Text strong>{moneyCell(totals.cash_payment)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={23} align="right">
                    <Text strong>{moneyCell(totals.bank_amount)}</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={24} />
                </Table.Summary.Row>
              </Table.Summary>
            )}
          />
        </Card>

        <SalaryPreviewDrawer
          open={previewId !== null}
          salaryId={previewId}
          data={previewData}
          loading={previewLoading}
          onClose={() => {
            setPreviewId(null);
            setPreviewData(null);
          }}
        />
        <BankPaymentModal
          open={payModalOpen}
          row={payRow}
          onClose={() => {
            setPayModalOpen(false);
            setPayRow(null);
          }}
          onSuccess={() => {
            invalidatePayrollQueries();
            refetchMonth();
            refetchPeriods();
          }}
        />
        <PeriodPreviewDrawer
          open={bankPreviewOpen}
          data={bankPreviewData}
          loading={bankPreviewLoading}
          mode="bank"
          onClose={() => {
            setBankPreviewOpen(false);
            setBankPreviewData(null);
          }}
        />

        {bookExpensePeriod && (
          <BookPayrollExpenseModal
            open={!!bookExpensePeriod}
            year={bookExpensePeriod.salary_year}
            month={bookExpensePeriod.salary_month}
            pendingCount={bookExpensePeriod.pending}
            onClose={() => setBookExpensePeriod(null)}
            onSuccess={() => {
              invalidatePayrollQueries();
              refetchMonth();
              refetchPeriods();
            }}
          />
        )}
        {expensePaymentPeriod && (
          <PayrollExpensePaymentModal
            open={!!expensePaymentPeriod}
            year={expensePaymentPeriod.salary_year}
            month={expensePaymentPeriod.salary_month}
            readyCount={expensePaymentPeriod.ready}
            onClose={() => setExpensePaymentPeriod(null)}
            onSuccess={() => {
              invalidatePayrollQueries();
              refetchMonth();
              refetchPeriods();
            }}
          />
        )}

        {cashModal}
      </div>
    );
  }

  // ——— Period list ———
  return (
    <div style={{ padding: 12, background: '#fff', minHeight: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
        <Button icon={<SettingOutlined />} onClick={() => setAccountingSetupOpen(true)}>Payroll Accounting Setup</Button>
      </div>
      <TotalsStrip
        items={[
          { label: 'Gross (all)', value: moneyCell(grandTotals.gross_salary) },
          { label: 'Net (all)', value: moneyCell(grandTotals.net_salary) },
          { label: 'Rounded (all)', value: moneyCell(grandTotals.rounded_salary) },
          { label: 'Bank amount (all)', value: moneyCell(grandTotals.bank_amount) },
          { label: 'Cash payment (all)', value: moneyCell(grandTotals.cash_payment) },
          { label: 'Ready / Paid', value: `${grandTotals.ready ?? 0} / ${grandTotals.paid ?? 0}` },
          {
            label: 'Periods · Employees',
            value: `${grandTotals.period_count} · ${grandTotals.entries}`,
          },
        ]}
      />

      <IconLegend />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <Button
          type={periodStatus === 'ALL' ? 'primary' : 'default'}
          onClick={() => setPeriodStatus('ALL')}
        >
          All periods ({periods.length})
        </Button>
        <Button
          type={periodStatus === 'PENDING_ACCRUAL' ? 'primary' : 'default'}
          onClick={() => setPeriodStatus('PENDING_ACCRUAL')}
        >
          Pending book (
          {periods.filter((p) => getPeriodStatus(p) === 'PENDING_ACCRUAL').length})
        </Button>
        <Button
          type={periodStatus === 'PENDING_BANK' ? 'primary' : 'default'}
          onClick={() => setPeriodStatus('PENDING_BANK')}
        >
          Pending payment (
          {periods.filter((p) => getPeriodStatus(p) === 'PENDING_BANK').length})
        </Button>
        <Button
          type={periodStatus === 'CLOSED' ? 'primary' : 'default'}
          onClick={() => setPeriodStatus('CLOSED')}
        >
          Closed ({periods.filter((p) => getPeriodStatus(p) === 'CLOSED').length})
        </Button>
        <Tooltip title="Refresh">
          <Button
            icon={<ReloadOutlined />}
            onClick={() => refetchPeriods()}
            loading={periodsLoading || periodsFetching}
          >
            Refresh
          </Button>
        </Tooltip>
      </div>

      <Card size="small" styles={{ body: { padding: 0 } }} style={{ borderRadius: 8 }}>
        <Table
          rowKey={(r) => `${r.salary_year}-${r.salary_month}`}
          loading={periodsLoading || periodsFetching}
          columns={periodColumns}
          dataSource={visiblePeriods}
          pagination={false}
          size="middle"
          scroll={{ x: 970 }}
          onRow={(period) => ({
            onClick: () => setDetailsPeriod(period),
            style: { cursor: 'pointer' },
          })}
        />
      </Card>

      <PeriodDetailsModal
        open={detailsPeriod !== null}
        period={detailsPeriod}
        onClose={() => setDetailsPeriod(null)}
      />
      <PeriodPreviewDrawer
        open={accrualPreviewOpen}
        data={accrualPreviewData}
        loading={accrualPreviewLoading}
        mode="accrual"
        onClose={() => {
          setAccrualPreviewOpen(false);
          setAccrualPreviewData(null);
        }}
      />
      <PeriodPreviewDrawer
        open={bankPreviewOpen}
        data={bankPreviewData}
        loading={bankPreviewLoading}
        mode="bank"
        onClose={() => {
          setBankPreviewOpen(false);
          setBankPreviewData(null);
        }}
      />

      {bookExpensePeriod && (
        <BookPayrollExpenseModal
          open={!!bookExpensePeriod}
          year={bookExpensePeriod.salary_year}
          month={bookExpensePeriod.salary_month}
          pendingCount={bookExpensePeriod.pending}
          onClose={() => setBookExpensePeriod(null)}
          onSuccess={() => {
            invalidatePayrollQueries();
            refetchPeriods();
          }}
        />
      )}
      {expensePaymentPeriod && (
        <PayrollExpensePaymentModal
          open={!!expensePaymentPeriod}
          year={expensePaymentPeriod.salary_year}
          month={expensePaymentPeriod.salary_month}
          readyCount={expensePaymentPeriod.ready}
          onClose={() => setExpensePaymentPeriod(null)}
          onSuccess={() => {
            invalidatePayrollQueries();
            refetchPeriods();
          }}
        />
      )}

      {cashModal}
      <Drawer title="Payroll Accounting Setup" open={accountingSetupOpen} onClose={() => setAccountingSetupOpen(false)} width={Math.min(1180, window.innerWidth - 40)} destroyOnClose>
        <PayrollAccountingSettings />
      </Drawer>
    </div>
  );
};

export default BankPayroll;