import React, { useEffect, useState } from 'react';
import {
  Table,
  Tag,
  Button,
  Space,
  message,
  Popconfirm,
  Input,
  Select,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  EyeOutlined,
  CloudSyncOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { payrollApi } from '../api/payrollApi';
import type {
  PendingSalaryRow,
  SalaryPeriodSummary,
  PeriodPreview,
} from '../types/payroll.types';
import PeriodPreviewDrawer from './PeriodPreviewDrawer';

const { Text, Title } = Typography;
const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface Props {
  period: SalaryPeriodSummary;
  onBack: () => void;
}

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

const moneyOrDash = (v?: number) => {
  const n = Number(v ?? 0);
  return n > 0 ? money(n) : <Text type="secondary">—</Text>;
};

interface PaymentSplit {
  online: number;
  cash: number;
  isSplit: boolean;
}

const getPaymentSplit = (r: PendingSalaryRow): PaymentSplit => {
  const bank = Number(r.bank_transfer || 0);
  const cash = Number(r.cash_payment || 0);
  const net = Number(r.rounded_salary ?? r.net_salary ?? 0);
  const modeStr = (r.payment_mode || '').toUpperCase();

  if (bank > 0 && cash > 0) {
    return { online: bank, cash, isSplit: true };
  }
  if (cash <= 0 && modeStr !== 'CASH') {
    return { online: bank > 0 ? bank : net, cash: 0, isSplit: false };
  }
  if (modeStr === 'CASH' && bank <= 0) {
    return { online: 0, cash: cash > 0 ? cash : net, isSplit: false };
  }
  return { online: bank, cash, isSplit: false };
};

/**
 * Employee list for a period — shows salary component amounts only
 * (gross, PF/SS, tax, pension, loan, net). Full ledger Dr/Cr is on the
 * period-level Accounting Preview drawer, not here.
 */
const SalaryMonthView: React.FC<Props> = ({ period, onBack }) => {
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<string | undefined>();
  const [status, setStatus] = useState<'PENDING' | 'ACCRUED' | 'PAID' | 'ALL'>('PENDING');
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewData, setPreviewData] = useState<PeriodPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: [
      'payroll-period',
      period.salary_year,
      period.salary_month,
      search,
      mode,
      status,
    ],
    queryFn: () =>
      payrollApi.getByPeriod(period.salary_year, period.salary_month, {
        search: search || undefined,
        mode,
        status,
      }),
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });

  const pendingCount = rows.filter((r) => !r.accounting_posted).length;

  const openPreview = async () => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    try {
      const data = await payrollApi.getPeriodPreview(
        period.salary_year,
        period.salary_month,
        false,
      );
      setPreviewData(data);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load preview');
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAccrueAll = async () => {
    setBusy(true);
    try {
      const res = await payrollApi.accruePeriod(
        period.salary_year,
        period.salary_month,
        false,
      );
      message.success(
        `Accrued ${res.success} of ${res.total} entries` +
          (res.failed ? ` (${res.failed} failed)` : ''),
      );
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      refetch();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Accrue failed');
    } finally {
      setBusy(false);
    }
  };

  const statusTag = (r: PendingSalaryRow) => {
    if (r.payment_status === 'PAID') return <Tag color="success">Paid</Tag>;
    if (r.accounting_posted) return <Tag color="processing">Accrued</Tag>;
    return <Tag color="warning">Pending</Tag>;
  };

  const columns: ColumnsType<PendingSalaryRow> = [
    {
      title: 'Employee',
      dataIndex: 'employee_name',
      key: 'employee_name',
      fixed: 'left' as const,
      width: 180,
      render: (t: string, r) => (
        <div>
          <div style={{ fontWeight: 500 }}>{t}</div>
          <div style={{ fontSize: 12, color: '#888' }}>{r.employee_code}</div>
        </div>
      ),
    },
    {
      title: 'Gross Salary',
      dataIndex: 'gross_salary',
      align: 'right' as const,
      width: 120,
      render: (v: number) => money(v),
    },
    {
      title: 'Employer SS / PF',
      dataIndex: 'employer_social_security',
      align: 'right' as const,
      width: 120,
      render: (v: number) => moneyOrDash(v),
    },
    {
      title: 'Employee SS / PF',
      dataIndex: 'employee_social_security',
      align: 'right' as const,
      width: 120,
      render: (v: number) => moneyOrDash(v),
    },
    {
      title: 'IPR / Tax',
      dataIndex: 'ipr_tax',
      align: 'right' as const,
      width: 100,
      render: (v: number) => moneyOrDash(v),
    },
    {
      title: 'Pension',
      dataIndex: 'pension',
      align: 'right' as const,
      width: 100,
      render: (v: number) => moneyOrDash(v),
    },
    {
      title: 'Loan Recovery',
      dataIndex: 'loan_recovery',
      align: 'right' as const,
      width: 110,
      render: (v: number) => moneyOrDash(v),
    },
    {
      title: 'Other Recovery',
      dataIndex: 'monthly_recovery_amount',
      align: 'right' as const,
      width: 110,
      render: (v: number) => moneyOrDash(v),
    },
    {
      title: 'Net Payable',
      dataIndex: 'rounded_salary',
      align: 'right' as const,
      width: 120,
      render: (v: number, r) => (
        <Text strong>{money(v ?? r.net_salary)}</Text>
      ),
    },
    {
      title: 'Mode / Split',
      key: 'payment_split',
      width: 140,
      render: (_: any, r) => {
        const { online, cash, isSplit } = getPaymentSplit(r);
        if (isSplit) {
          return (
            <div style={{ fontSize: 12, lineHeight: 1.4 }}>
              <div>
                <Tag color="blue" style={{ margin: 0 }}>
                  Bank
                </Tag>{' '}
                {online.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
              <div style={{ marginTop: 2 }}>
                <Tag color="green" style={{ margin: 0 }}>
                  Cash
                </Tag>{' '}
                {cash.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
            </div>
          );
        }
        if (cash > 0) return <Tag color="green">Cash</Tag>;
        if (online > 0) return <Tag color="blue">Bank / Online</Tag>;
        return <Tag>{r.payment_mode || '—'}</Tag>;
      },
    },
    {
      title: 'Voucher',
      key: 'voucher',
      width: 120,
      render: (_: any, r) => {
        if (!r.accounting_posted) return <Text type="secondary">—</Text>;
        return (
          <Text strong style={{ fontSize: 12 }}>
            {r.journal_entry_id ?? '—'}
          </Text>
        );
      },
    },
    {
      title: 'Status',
      key: 'status',
      width: 100,
      fixed: 'right' as const,
      render: (_: any, r) => statusTag(r),
    },
  ];

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={onBack}>
            Periods
          </Button>
          <Title level={4} style={{ margin: 0 }}>
            {MONTH_NAMES[period.salary_month]} {period.salary_year}
          </Title>
          <Tag color="orange">
            {rows.length} {status === 'ALL' ? 'total' : status.toLowerCase()}
          </Tag>
        </Space>

        <Space wrap>
          <Button icon={<EyeOutlined />} onClick={openPreview}>
            Accounting Entries
          </Button>

          <Popconfirm
            title="Accrue all pending entries?"
            description="All pending salaries for this period will be posted as one batch voucher (totals on fixed ledgers, one line per employee payable)."
            okText="Accrue All"
            onConfirm={handleAccrueAll}
            disabled={pendingCount === 0}
          >
            <Button
              type="primary"
              icon={<CloudSyncOutlined />}
              loading={busy}
              disabled={pendingCount === 0}
            >
              Accrue All ({pendingCount})
            </Button>
          </Popconfirm>
        </Space>
      </div>

      <Space style={{ marginBottom: 12 }} wrap>
        <Input.Search
          placeholder="Search employee / code"
          allowClear
          style={{ width: 220 }}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <Select
          placeholder="Payment mode"
          allowClear
          size="small"
          style={{ width: 170 }}
          value={mode}
          onChange={(v) => setMode(v)}
          options={[
            { value: 'ONLINE', label: 'Online / Bank' },
            { value: 'CASH', label: 'Cash' },
            { value: 'SPLIT', label: 'Split (Bank + Cash)' },
          ]}
        />
        <Select
          value={status}
          style={{ width: 150 }}
          onChange={(v) => setStatus(v)}
          options={[
            { value: 'PENDING', label: 'Pending' },
            { value: 'ACCRUED', label: 'Accrued' },
            { value: 'PAID', label: 'Paid' },
            { value: 'ALL', label: 'All' },
          ]}
        />
      </Space>

      <Table
        rowKey="salary_id"
        loading={isLoading}
        columns={columns}
        dataSource={rows}
        pagination={{ pageSize: 20, showSizeChanger: true }}
        size="middle"
        scroll={{ x: 1400 }}
        locale={{ emptyText: 'No salary entries match the current filters' }}
      />

      {/* Full period accounting entries (aggregated ledgers + employee list) */}
      <PeriodPreviewDrawer
        open={previewOpen}
        data={previewData}
        loading={previewLoading}
        onClose={() => {
          setPreviewOpen(false);
          setPreviewData(null);
        }}
      />
    </div>
  );
};

export default SalaryMonthView;