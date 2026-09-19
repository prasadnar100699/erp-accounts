// src/features/payroll/BankPayroll.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  Table, Tag, Button, Space, message, Input, Select,
  Typography, Card, Row, Col, Dropdown, Modal,
} from 'antd';
import type { MenuProps } from 'antd';
import {
  SearchOutlined, ReloadOutlined, BankOutlined, EyeOutlined,
  PrinterOutlined, ArrowLeftOutlined, MoreOutlined, TeamOutlined,
  CloudSyncOutlined, CheckCircleOutlined, FileTextOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { bankPayrollApi } from './api/bankPayrollApi';
import { payrollApi } from './api/payrollApi';
import type { BankPayrollRow } from './types/bankPayroll.types';
import type { BankPeriodSummary } from './api/bankPayrollApi';
import type { BankPaymentPreview, PeriodPreview } from './types/payroll.types';
import SalaryPreviewDrawer from './components/SalaryPreviewDrawer';
import BankPaymentModal from './components/BankPaymentModal';
import PeriodPreviewDrawer from './components/PeriodPreviewDrawer';
import PeriodDetailsModal from './components/PeriodDetailsModal';

const { Title, Text } = Typography;

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

type StatusFilter = 'PENDING' | 'ACCRUED' | 'PAID' | 'ALL';
type PeriodStatusFilter = 'ALL' | 'PENDING_ACCRUAL' | 'PENDING_BANK' | 'CLOSED';

interface BankAccountOption {
  id: string;
  code?: string;
  name: string;
}

const BankPayroll: React.FC = () => {
  const queryClient = useQueryClient();

  const [selectedPeriod, setSelectedPeriod] = useState<{
    year: number;
    month: number;
  } | null>(null);
  const [detailsPeriod, setDetailsPeriod] = useState<BankPeriodSummary | null>(null);
  const [accrualPreviewOpen, setAccrualPreviewOpen] = useState(false);
  const [accrualPreviewData, setAccrualPreviewData] = useState<PeriodPreview | null>(null);
  const [accrualPreviewLoading, setAccrualPreviewLoading] = useState(false);
  const [busyPeriodKey, setBusyPeriodKey] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [periodStatus, setPeriodStatus] = useState<PeriodStatusFilter>('ALL');

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payRow, setPayRow] = useState<BankPayrollRow | null>(null);
  const [accruingRowId, setAccruingRowId] = useState<number | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [bankAccountId, setBankAccountId] = useState<string>();
  const [bankAccountsLoading, setBankAccountsLoading] = useState(false);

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

  // Period list + grand totals from backend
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
    period_count: 0,
  };

  // Employees for selected month (detail view)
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
  const moneyCell = (v?: number) =>
    n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const totalBank = filteredRows.reduce((s, r) => s + n(r.bank_amount), 0);
  const readyToPayCount = monthRows.filter(
    (r) => r.accounting_posted && !r.bank_paid && r.payment_status !== 'PAID',
  ).length;
  const pendingCount = monthRows.filter((r) => !r.accounting_posted).length;

  const getPeriodStatus = (period: BankPeriodSummary): Exclude<PeriodStatusFilter, 'ALL'> => {
    if (period.pending > 0) return 'PENDING_ACCRUAL';
    if (period.ready > 0) return 'PENDING_BANK';
    return 'CLOSED';
  };

  const visiblePeriods = useMemo(
    () => periodStatus === 'ALL'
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

  const openAccrualPreview = async (period: BankPeriodSummary) => {
    setAccrualPreviewOpen(true);
    setAccrualPreviewLoading(true);
    setAccrualPreviewData(null);
    try {
      const data = await payrollApi.getPeriodPreview(period.salary_year, period.salary_month, false);
      setAccrualPreviewData(data);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load accrual preview');
      setAccrualPreviewOpen(false);
    } finally {
      setAccrualPreviewLoading(false);
    }
  };

  const openBankPreview = async (period: BankPeriodSummary) => {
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
        message.info((data as any).message || 'No bank entries ready to pay');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load bank payment preview');
      setBankPreviewOpen(false);
    } finally {
      setBankPreviewLoading(false);
    }
  };

  const confirmAccrueAll = (period: BankPeriodSummary) => {
    const key = `${period.salary_year}-${period.salary_month}`;
    Modal.confirm({
      title: 'Accrue all pending entries?',
      content: `Posts one batch accrual voucher for ${MONTH_NAMES[period.salary_month]} ${period.salary_year} (${period.pending} pending).`,
      okText: 'Accrue All',
      onOk: async () => {
        setBusyPeriodKey(key);
        try {
          const res = await payrollApi.accruePeriod(period.salary_year, period.salary_month, false);
          message.success(`Accrued ${res.success} of ${res.total} entries` + (res.failed ? ` (${res.failed} failed)` : ''));
          invalidatePayrollQueries();
          refetchPeriods();
        } catch (err: any) {
          message.error(err?.response?.data?.message || 'Accrue failed');
        } finally {
          setBusyPeriodKey(null);
        }
      },
    });
  };

  const confirmPayBankAll = (period: BankPeriodSummary) => {
    Modal.confirm({
      title: 'Pay Bank All',
      content: (
        <Select
          showSearch
          value={bankAccountId}
          loading={bankAccountsLoading}
          placeholder="Select bank account"
          optionFilterProp="label"
          style={{ width: '100%' }}
          options={bankAccounts.map((account) => ({
            value: account.id,
            label: `${account.code || ''} - ${account.name}`,
          }))}
          onChange={setBankAccountId}
        />
      ),
      okText: 'Pay Bank All',
      onOk: async () => {
        if (!bankAccountId) {
          message.error('Select a bank account before posting');
          throw new Error('Bank account is required');
        }
        try {
          const result = await payrollApi.payBankPeriod(
            period.salary_year,
            period.salary_month,
            { bankAccountId: Number(bankAccountId) },
          );
          message.success(`Bank paid ${result.success} of ${result.total} entries`);
          invalidatePayrollQueries();
          refetchPeriods();
        } catch (err: any) {
          message.error(err?.response?.data?.message || 'Bank pay failed');
        }
      },
    });
  };

  const confirmAccrueAllInMonth = () => {
    if (!selectedPeriod) return;
    Modal.confirm({
      title: 'Accrue all pending entries?',
      content: `Posts one batch accrual voucher for this period (${pendingCount} pending).`,
      okText: 'Accrue All',
      onOk: async () => {
        try {
          const res = await payrollApi.accruePeriod(selectedPeriod.year, selectedPeriod.month, false);
          message.success(`Accrued ${res.success} of ${res.total} entries` + (res.failed ? ` (${res.failed} failed)` : ''));
          invalidatePayrollQueries();
          refetchMonth();
          refetchPeriods();
        } catch (err: any) {
          message.error(err?.response?.data?.message || 'Accrue failed');
        }
      },
    });
  };

  const periodMenuItems = (period: BankPeriodSummary): MenuProps['items'] => [
    {
      key: 'view-employees', icon: <TeamOutlined />, label: 'View Employee Details',
      onClick: () => openPeriod(period),
    },
    {
      key: 'view-totals', icon: <FileTextOutlined />, label: 'View Totals',
      onClick: () => setDetailsPeriod(period),
    },
    { type: 'divider' },
    {
      key: 'accrue-all', icon: <CloudSyncOutlined />, label: 'Accrue All Pending',
      disabled: period.pending === 0, onClick: () => confirmAccrueAll(period),
    },
    {
      key: 'pay-bank-all', icon: <BankOutlined />, label: 'Pay Bank All',
      disabled: period.ready === 0, onClick: () => confirmPayBankAll(period),
    },
    { type: 'divider' },
    {
      key: 'accrual-preview', icon: <EyeOutlined />, label: 'Accrual Preview',
      onClick: () => openAccrualPreview(period),
    },
    {
      key: 'bank-preview', icon: <EyeOutlined />, label: 'Bank Payment Preview',
      onClick: () => openBankPreview(period),
    },
  ];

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
    console.log('[BankPayroll] Opening Pay Bank modal:', r);

    // Set selected employee
    setPayRow(r);

    // Open modal
    setPayModalOpen(true);
  };

  const handlePayBankRow = (r: BankPayrollRow) => {
    if (!r.accounting_posted) {
      message.warning('Accrue this salary before paying the bank portion');
      return;
    }
    if (r.payment_status === 'PAID' || r.bank_paid) {
      message.info('This bank payment has already been posted');
      return;
    }
    if (Number(r.bank_amount || 0) <= 0) {
      message.warning('This employee has no bank amount to pay');
      return;
    }
    openPayModal(r);
  };

  const handleAccrueRow = async (r: BankPayrollRow) => {
    setAccruingRowId(r.salary_id);
    try {
      const res = await payrollApi.accrue(r.salary_id);
      if (res.status === 'SUCCESS' || (res as any).status === 'ALREADY_POSTED') {
        message.success(
          (res as any).status === 'ALREADY_POSTED'
            ? 'Already accrued'
            : `Accrued - Voucher ${(res as any).voucherNumber || (res as any).journalEntryId}`,
        );
        invalidatePayrollQueries();
        refetchMonth();
        refetchPeriods();
      } else {
        message.error((res as any).error || 'Accrual failed');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Accrual failed');
    } finally {
      setAccruingRowId(null);
    }
  };

  const handlePrint = (r: BankPayrollRow) => {
    message.info(`Print coming next for ${r.employee_name}`);
  };

  const openBankPaymentPreview = async () => {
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
            'No bank entries ready to pay (accrue first if still pending)',
        );
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load bank payment preview');
      setBankPreviewOpen(false);
    } finally {
      setBankPreviewLoading(false);
    }
  };

  const statusTag = (r: BankPayrollRow) => {
    if (r.payment_status === 'PAID' || r.bank_paid) return <Tag color="success">Paid</Tag>;
    if (r.accounting_posted) return <Tag color="processing">Ready to pay</Tag>;
    return <Tag color="default">Awaiting accrual</Tag>;
  };

  const periodColumns: ColumnsType<BankPeriodSummary> = [
    {
      title: 'Period',
      key: 'period',
      fixed: 'left',
      width: 140,
      render: (_, r) => (
        <div>
          <Text strong style={{ fontSize: 14 }}>
            {MONTH_NAMES[r.salary_month]} {r.salary_year}
          </Text>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {String(r.salary_month).padStart(2, '0')}/{r.salary_year}
              {r.entries ? ` · ${r.entries} emp` : ''}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      key: 'period_status',
      width: 170,
      render: (_, r) => {
        const state = getPeriodStatus(r);
        if (state === 'PENDING_ACCRUAL') {
          return <Tag color="warning">Pending Accrued</Tag>;
        }
        if (state === 'PENDING_BANK') {
          return <Tag color="processing">Pending Bank Payment</Tag>;
        }
        return <Tag color="success">Payroll Closed</Tag>;
      },
    },
    { title: 'Base Salary', dataIndex: 'base_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Transport Allowance', dataIndex: 'transport_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Family Allowance', dataIndex: 'family_allowance', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Housing Allowance', dataIndex: 'housing_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Base', dataIndex: 'payable_base_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Transport', dataIndex: 'payable_transport_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Family', dataIndex: 'payable_family_allowance', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Housing', dataIndex: 'payable_housing_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'OT Amount', dataIndex: 'overtime_amount', width: 110, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Gross Salary', dataIndex: 'gross_salary', width: 120, align: 'right', render: (v) => <Text strong>{moneyCell(v)}</Text> },
    { title: 'Pension', dataIndex: 'pension', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'INSSQT', dataIndex: 'employee_social_security', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'INSSQP', dataIndex: 'employer_social_security', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Taxable Salary', dataIndex: 'taxable_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'IPR Tax', dataIndex: 'ipr_tax', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Monthly Recovery', dataIndex: 'monthly_recovery_amount', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Net Salary', dataIndex: 'net_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Rounded Salary', dataIndex: 'rounded_salary', width: 120, align: 'right', render: (v) => <Text strong>{moneyCell(v)}</Text> },
    { title: 'Cash', dataIndex: 'cash_payment', width: 110, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Bank Transfer', dataIndex: 'bank_transfer', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Bank Amount', dataIndex: 'bank_amount', width: 120, align: 'right', fixed: 'right', render: (v) => <Text strong>{moneyCell(v)}</Text> },
    {
      title: '',
      key: 'actions',
      width: 60,
      fixed: 'right',
      render: (_, r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Dropdown
            menu={{ items: periodMenuItems(r) }}
            trigger={['click']}
            disabled={busyPeriodKey === `${r.salary_year}-${r.salary_month}`}
          >
            <Button
              size="small"
              type="text"
              icon={<MoreOutlined style={{ fontSize: 18 }} />}
              loading={busyPeriodKey === `${r.salary_year}-${r.salary_month}`}
            />
          </Dropdown>
        </span>
      ),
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
    { title: 'Base Salary', dataIndex: 'base_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Transport Allowance', dataIndex: 'transport_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Family Allowance', dataIndex: 'family_allowance', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Housing Allowance', dataIndex: 'housing_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Base', dataIndex: 'payable_base_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Transport', dataIndex: 'payable_transport_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Family', dataIndex: 'payable_family_allowance', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Payable Housing', dataIndex: 'payable_housing_allowance', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'OT Amount', dataIndex: 'overtime_amount', width: 110, align: 'right', render: (v) => moneyCell(v) },
    {
      title: 'Gross Salary',
      dataIndex: 'gross_salary',
      width: 120,
      align: 'right',
      render: (v) => <Text strong>{moneyCell(v)}</Text>,
    },
    { title: 'Pension', dataIndex: 'pension', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'INSSQT', dataIndex: 'employee_social_security', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'INSSQP', dataIndex: 'employer_social_security', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Taxable Salary', dataIndex: 'taxable_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
    { title: 'IPR Tax', dataIndex: 'ipr_tax', width: 100, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Monthly Recovery', dataIndex: 'monthly_recovery_amount', width: 130, align: 'right', render: (v) => moneyCell(v) },
    { title: 'Net Salary', dataIndex: 'net_salary', width: 120, align: 'right', render: (v) => moneyCell(v) },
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
    { title: 'Cash', dataIndex: 'cash_payment', width: 110, align: 'right', render: (v) => moneyCell(v) },
    {
      title: 'Bank Transfer',
      key: 'bank_transfer_col',
      width: 120,
      align: 'right',
      render: (_, r) => moneyCell(r.bank_transfer ?? r.bank_amount),
    },
    {
      title: 'Bank Amount',
      dataIndex: 'bank_amount',
      width: 120,
      align: 'right',
      fixed: 'right',
      render: (v) => <Text strong>{moneyCell(v)}</Text>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 180,
      fixed: 'right',
      render: (_, r) => {
        const readyToPay =
          r.accounting_posted && r.payment_status !== 'PAID' && !r.bank_paid;
        const isPaid = r.payment_status === 'PAID' || r.bank_paid;
        return (
          <Space size="small">
            <Button size="small" icon={<EyeOutlined />} onClick={() => openPreview(r.salary_id)} />
            {!r.accounting_posted && (
              <Button
                size="small"
                type="primary"
                ghost
                icon={<CheckCircleOutlined />}
                loading={accruingRowId === r.salary_id}
                onClick={() => handleAccrueRow(r)}
              >
                Accrue
              </Button>
            )}
            {readyToPay && (
              <Button
                size="small"
                type="primary"
                icon={<BankOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  handlePayBankRow(r);
                }}
              >
                Pay Bank
              </Button>
            )}
            {isPaid && (
              <Button size="small" icon={<PrinterOutlined />} onClick={() => handlePrint(r)}>
                Print
              </Button>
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
      <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
        <Space style={{ marginBottom: 12 }}>
          <Button icon={<ArrowLeftOutlined />} onClick={() => setSelectedPeriod(null)}>
            Periods
          </Button>
          <Title level={5} style={{ margin: 0 }}>
            Bank Payroll — {label}
          </Title>
        </Space>
        <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 12 }}>
          Pending, ready to pay, and paid bank entries for this month.
        </Text>

        <Row gutter={8} style={{ marginBottom: 8 }}>
          <Col span={8}>
            <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
              <Text type="secondary" style={{ fontSize: 12 }}>Total bank (filtered)</Text>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{money(totalBank)}</div>
            </Card>
          </Col>
          <Col span={8}>
            <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
              <Text type="secondary" style={{ fontSize: 12 }}>Showing</Text>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{filteredRows.length}</div>
            </Card>
          </Col>
          <Col span={8}>
            <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
              <Text type="secondary" style={{ fontSize: 12 }}>Ready to pay</Text>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{readyToPayCount}</div>
            </Card>
          </Col>
        </Row>

        <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
          <Space wrap size={8}>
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
                { value: 'PENDING', label: 'Awaiting accrual' },
                { value: 'ACCRUED', label: 'Ready to pay' },
                { value: 'PAID', label: 'Paid' },
              ]}
            />
            <Button
              icon={<ReloadOutlined />}
              onClick={() => refetchMonth()}
              loading={monthFetching}
            >
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<CloudSyncOutlined />}
              disabled={pendingCount === 0}
              onClick={confirmAccrueAllInMonth}
            >
              Accrue All ({pendingCount})
            </Button>
            <Button icon={<EyeOutlined />} onClick={openBankPaymentPreview}>
              Bank preview
            </Button>
            <Button
              type="primary"
              icon={<BankOutlined />}
              disabled={readyToPayCount === 0}
              onClick={() => selectedPeriod && confirmPayBankAll({
                salary_year: selectedPeriod.year,
                salary_month: selectedPeriod.month,
                entries: monthRows.length,
                pending: pendingCount,
                ready: readyToPayCount,
                paid: monthRows.filter((item) => item.bank_paid || item.payment_status === 'PAID').length,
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
              })}
            >
              Pay Bank All
            </Button>
          </Space>
        </Card>

        <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
          <Table
            columns={employeeColumns}
            dataSource={filteredRows}
            rowKey="salary_id"
            loading={monthLoading}
            size="small"
            scroll={{ x: 3200 }}
            pagination={{ pageSize: 20, showSizeChanger: true }}
            locale={{ emptyText: 'No bank entries for this filter' }}
            summary={() => (
              <Table.Summary fixed>
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={2}>
                    <Text strong>Total ({filteredRows.length})</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right"><Text strong>{moneyCell(totals.base_salary)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right"><Text strong>{moneyCell(totals.transport_allowance)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={4} align="right"><Text strong>{moneyCell(totals.family_allowance)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={5} align="right"><Text strong>{moneyCell(totals.housing_allowance)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={6} align="right"><Text strong>{moneyCell(totals.payable_base_salary)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={7} align="right"><Text strong>{moneyCell(totals.payable_transport_allowance)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={8} align="right"><Text strong>{moneyCell(totals.payable_family_allowance)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={9} align="right"><Text strong>{moneyCell(totals.payable_housing_allowance)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={10} align="right"><Text strong>{moneyCell(totals.overtime_amount)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={11} align="right"><Text strong>{moneyCell(totals.gross_salary)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={12} align="right"><Text strong>{moneyCell(totals.pension)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={13} align="right"><Text strong>{moneyCell(totals.employee_social_security)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={14} align="right"><Text strong>{moneyCell(totals.employer_social_security)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={15} align="right"><Text strong>{moneyCell(totals.taxable_salary)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={16} align="right"><Text strong>{moneyCell(totals.ipr_tax)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={17} align="right"><Text strong>{moneyCell(totals.monthly_recovery_amount)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={18} align="right"><Text strong>{moneyCell(totals.net_salary)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={19} align="right"><Text strong>{moneyCell(totals.rounded_salary)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={20} />
                  <Table.Summary.Cell index={21} align="right"><Text strong>{moneyCell(totals.cash_payment)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={22} align="right"><Text strong>{moneyCell(totals.bank_transfer)}</Text></Table.Summary.Cell>
                  <Table.Summary.Cell index={23} align="right"><Text strong>{moneyCell(totals.bank_amount)}</Text></Table.Summary.Cell>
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
      </div>
    );
  }

  // ——— Period list (totals from backend) ———
  return (
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <div>
          <Title level={5} style={{ margin: 0 }}>Bank Payroll</Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Select a month · View pending, ready, and paid bank entries · Preview &amp; pay
          </Text>
        </div>
        <Button
          size="small"
          icon={<ReloadOutlined />}
          onClick={() => refetchPeriods()}
          loading={periodsLoading || periodsFetching}
        >
          Refresh
        </Button>
      </div>

      <Row gutter={[8, 8]} style={{ marginBottom: 12 }}>
        <Col xs={12} sm={6} md={4}>
          <Card size="small" styles={{ body: { padding: '10px 12px' } }}>
            <Text type="secondary" style={{ fontSize: 11 }}>Gross (all)</Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{moneyCell(grandTotals.gross_salary)}</div>
          </Card>
        </Col>
        <Col xs={12} sm={6} md={4}>
          <Card size="small" styles={{ body: { padding: '10px 12px' } }}>
            <Text type="secondary" style={{ fontSize: 11 }}>Net (all)</Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{moneyCell(grandTotals.net_salary)}</div>
          </Card>
        </Col>
        <Col xs={12} sm={6} md={4}>
          <Card size="small" styles={{ body: { padding: '10px 12px' } }}>
            <Text type="secondary" style={{ fontSize: 11 }}>Rounded (all)</Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{moneyCell(grandTotals.rounded_salary)}</div>
          </Card>
        </Col>
        <Col xs={12} sm={6} md={4}>
          <Card size="small" styles={{ body: { padding: '10px 12px' } }}>
            <Text type="secondary" style={{ fontSize: 11 }}>Bank amount (all)</Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{moneyCell(grandTotals.bank_amount)}</div>
          </Card>
        </Col>
        <Col xs={12} sm={6} md={4}>
          <Card size="small" styles={{ body: { padding: '10px 12px' } }}>
            <Text type="secondary" style={{ fontSize: 11 }}>Ready / Paid</Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>
              {grandTotals.ready ?? 0} / {grandTotals.paid ?? 0}
            </div>
          </Card>
        </Col>
        <Col xs={12} sm={6} md={4}>
          <Card size="small" styles={{ body: { padding: '10px 12px' } }}>
            <Text type="secondary" style={{ fontSize: 11 }}>Periods · Employees</Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>
              {grandTotals.period_count} · {grandTotals.entries}
            </div>
          </Card>
        </Col>
      </Row>

      <Card size="small" style={{ marginBottom: 12 }} styles={{ body: { padding: 8 } }}>
        <Space wrap size={8}>
          <Button
            type={periodStatus === 'ALL' ? 'primary' : 'default'}
            onClick={() => setPeriodStatus('ALL')}
          >
            All Periods ({periods.length})
          </Button>
          <Button
            type={periodStatus === 'PENDING_ACCRUAL' ? 'primary' : 'default'}
            onClick={() => setPeriodStatus('PENDING_ACCRUAL')}
          >
            Pending Accrued ({periods.filter((period) => getPeriodStatus(period) === 'PENDING_ACCRUAL').length})
          </Button>
          <Button
            type={periodStatus === 'PENDING_BANK' ? 'primary' : 'default'}
            onClick={() => setPeriodStatus('PENDING_BANK')}
          >
            Pending Bank Payment ({periods.filter((period) => getPeriodStatus(period) === 'PENDING_BANK').length})
          </Button>
          <Button
            type={periodStatus === 'CLOSED' ? 'primary' : 'default'}
            onClick={() => setPeriodStatus('CLOSED')}
          >
            Payroll Closed ({periods.filter((period) => getPeriodStatus(period) === 'CLOSED').length})
          </Button>
        </Space>
      </Card>

      <Card size="small" styles={{ body: { padding: 0 } }} style={{ borderRadius: 8 }}>
        <Table
          rowKey={(r) => `${r.salary_year}-${r.salary_month}`}
          columns={periodColumns}
          dataSource={visiblePeriods}
          loading={periodsLoading}
          size="middle"
          pagination={false}
          scroll={{ x: 2800 }}
          locale={{ emptyText: 'No bank / online salary periods' }}
          summary={() => (
            <Table.Summary fixed>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0}>
                  <Text strong>Total ({grandTotals.period_count} periods)</Text>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={1} />
                <Table.Summary.Cell index={2} align="right"><Text strong>{moneyCell(grandTotals.base_salary)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="right"><Text strong>{moneyCell(grandTotals.transport_allowance)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={4} align="right"><Text strong>{moneyCell(grandTotals.family_allowance)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right"><Text strong>{moneyCell(grandTotals.housing_allowance)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={6} align="right"><Text strong>{moneyCell(grandTotals.payable_base_salary)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={7} align="right"><Text strong>{moneyCell(grandTotals.payable_transport_allowance)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={8} align="right"><Text strong>{moneyCell(grandTotals.payable_family_allowance)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={9} align="right"><Text strong>{moneyCell(grandTotals.payable_housing_allowance)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={10} align="right"><Text strong>{moneyCell(grandTotals.overtime_amount)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={11} align="right"><Text strong>{moneyCell(grandTotals.gross_salary)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={12} align="right"><Text strong>{moneyCell(grandTotals.pension)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={13} align="right"><Text strong>{moneyCell(grandTotals.employee_social_security)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={14} align="right"><Text strong>{moneyCell(grandTotals.employer_social_security)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={15} align="right"><Text strong>{moneyCell(grandTotals.taxable_salary)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={16} align="right"><Text strong>{moneyCell(grandTotals.ipr_tax)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={17} align="right"><Text strong>{moneyCell(grandTotals.monthly_recovery_amount)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={18} align="right"><Text strong>{moneyCell(grandTotals.net_salary)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={19} align="right"><Text strong>{moneyCell(grandTotals.rounded_salary)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={20} align="right"><Text strong>{moneyCell(grandTotals.cash_payment)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={21} align="right"><Text strong>{moneyCell(grandTotals.bank_transfer)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={22} align="right"><Text strong>{moneyCell(grandTotals.bank_amount)}</Text></Table.Summary.Cell>
                <Table.Summary.Cell index={23} />
              </Table.Summary.Row>
            </Table.Summary>
          )}
          onRow={(r) => ({
            onClick: () => {
              openPeriod(r);
            },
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
    </div>
  );
};

export default BankPayroll;