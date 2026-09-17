// src/features/payroll/BankPayroll.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  Table, Tag, Button, Space, message, Input, Select,
  Typography, Card, Row, Col, Popconfirm,
} from 'antd';
import {
  SearchOutlined, ReloadOutlined, BankOutlined, EyeOutlined,
  PrinterOutlined, CloudUploadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bankPayrollApi } from './api/bankPayrollApi';
import { payrollApi } from './api/payrollApi';
import type { BankPayrollRow } from './types/bankPayroll.types';
import type { BankPaymentPreview } from './types/payroll.types';
import SalaryPreviewDrawer from './components/SalaryPreviewDrawer';
import BankPaymentModal from './components/BankPaymentModal';
import PeriodPreviewDrawer from './components/PeriodPreviewDrawer';

const { Title, Text } = Typography;
const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

const BankPayroll: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'PENDING' | 'ACCRUED' | 'PAID' | 'ALL'>('ACCRUED');
  const [periodKey, setPeriodKey] = useState<string>('ALL'); // "YYYY-M" or ALL
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payRow, setPayRow] = useState<BankPayrollRow | null>(null);
  const [payingBank, setPayingBank] = useState(false);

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

  const { data: rows = [], isLoading, refetch, isFetching } = useQuery<BankPayrollRow[]>({
    queryKey: ['bank-payroll', search, status],
    queryFn: () => bankPayrollApi.getEntries({ search: search || undefined, status }),
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });

  // Unique periods from loaded rows (for filter + batch actions)
  const periodOptions = useMemo(() => {
    const map = new Map<string, { year: number; month: number; label: string }>();
    for (const r of rows) {
      const k = `${r.salary_year}-${r.salary_month}`;
      if (!map.has(k)) {
        map.set(k, {
          year: r.salary_year,
          month: r.salary_month,
          label: `${MONTH_NAMES[r.salary_month]} ${r.salary_year}`,
        });
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].year - a[1].year || b[1].month - a[1].month)
      .map(([value, p]) => ({ value, label: p.label, year: p.year, month: p.month }));
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (periodKey === 'ALL') return rows;
    const [y, m] = periodKey.split('-').map(Number);
    return rows.filter((r) => r.salary_year === y && r.salary_month === m);
  }, [rows, periodKey]);

  const totalBank = filteredRows.reduce((s, r) => s + Number(r.bank_amount || 0), 0);
  const readyToPayCount = filteredRows.filter(
    (r) => r.accounting_posted && !r.bank_paid && r.payment_status !== 'PAID',
  ).length;

  const selectedPeriod = periodKey !== 'ALL'
    ? periodOptions.find((p) => p.value === periodKey)
    : null;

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

  const handlePrint = (r: BankPayrollRow) => {
    message.info(`Print coming next for ${r.employee_name}`);
  };

  const openBankPaymentPreview = async () => {
    if (!selectedPeriod) {
      message.warning('Select a period first to preview bank payment');
      return;
    }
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
            'No bank entries ready to pay for this period (accrue first if still pending)',
        );
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load bank payment preview');
      setBankPreviewOpen(false);
    } finally {
      setBankPreviewLoading(false);
    }
  };

  const handlePayBankPeriod = async () => {
    if (!selectedPeriod) {
      message.warning('Select a period first');
      return;
    }
    setPayingBank(true);
    try {
      const res = await payrollApi.payBankPeriod(
        selectedPeriod.year,
        selectedPeriod.month,
        {},
      );
      message.success(
        `Bank paid ${res.success} of ${res.total}` +
          (res.failed ? ` (${res.failed} failed)` : ''),
      );
      queryClient.invalidateQueries({ queryKey: ['bank-payroll'] });
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      refetch();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Bank pay failed');
    } finally {
      setPayingBank(false);
    }
  };

  const statusTag = (r: BankPayrollRow) => {
    if (r.payment_status === 'PAID' || r.bank_paid) return <Tag color="success">Paid</Tag>;
    if (r.accounting_posted) return <Tag color="processing">Accrued</Tag>;
    return <Tag color="default">Awaiting Accrual</Tag>;
  };

  const columns: ColumnsType<BankPayrollRow> = [
    {
      title: 'Employee',
      dataIndex: 'employee_name',
      key: 'employee_name',
      render: (t: string, r) => (
        <div>
          <div style={{ fontWeight: 500 }}>{t}</div>
          <div style={{ fontSize: 12, color: '#888' }}>{r.employee_code}</div>
        </div>
      ),
    },
    {
      title: 'Period',
      key: 'period',
      width: 120,
      render: (_: any, r) => `${MONTH_NAMES[r.salary_month]} ${r.salary_year}`,
    },
    {
      title: 'Bank Amount',
      dataIndex: 'bank_amount',
      align: 'right' as const,
      width: 140,
      render: (v: number) => <Text strong>{money(v)}</Text>,
    },
    {
      title: 'Bank Details',
      key: 'bank',
      width: 180,
      render: (_: any, r) =>
        r.account_number ? (
          <div style={{ fontSize: 12 }}>
            <div>{r.account_number}</div>
            <div style={{ color: '#888' }}>{r.branch_name || r.ifsc_number || '—'}</div>
          </div>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Voucher',
      key: 'voucher',
      width: 150,
      render: (_: any, r) => {
        if (!r.accounting_posted) return <Text type="secondary">—</Text>;
        return (
          <div style={{ fontSize: 12, lineHeight: 1.5 }}>
            <div>
              <Text type="secondary">Accrual: </Text>
              <Text strong>{r.journal_entry_id ?? '—'}</Text>
            </div>
            {(r.payment_status === 'PAID' || r.bank_paid) && (
              <div>
                <Text type="secondary">Payment: </Text>
                <Text strong>{r.payment_journal_entry_id ?? '—'}</Text>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: 'Status',
      key: 'status',
      width: 120,
      render: (_: any, r) => statusTag(r),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 200,
      fixed: 'right' as const,
      render: (_: any, r) => {
        const readyToPay =
          r.accounting_posted && r.payment_status !== 'PAID' && !r.bank_paid;
        const isPaid = r.payment_status === 'PAID' || r.bank_paid;

        return (
          <Space size="small">
            <Button size="small" icon={<EyeOutlined />} onClick={() => openPreview(r.salary_id)} />
            {readyToPay && (
              <Button
                size="small"
                type="primary"
                icon={<BankOutlined />}
                onClick={() => openPayModal(r)}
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

  return (
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      <Title level={5} style={{ margin: '0 0 4px' }}>Bank Payroll</Title>
      <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 12 }}>
        Bank / online salary disbursement. Accrue in Payroll first — here you preview the bank
        voucher and mark bank paid (single or by period).
      </Text>

      <Row gutter={8} style={{ marginBottom: 8 }}>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <BankOutlined style={{ color: '#1677ff', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Total Bank ({status.toLowerCase()})
                </Text>
                <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                  {money(totalBank)}
                </div>
              </div>
            </Space>
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <BankOutlined style={{ color: '#52c41a', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>Entries</Text>
                <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                  {filteredRows.length}
                </div>
              </div>
            </Space>
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <CloudUploadOutlined style={{ color: '#fa8c16', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>Ready to pay</Text>
                <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                  {readyToPayCount}
                </div>
              </div>
            </Space>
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
            style={{ width: 160 }}
            onChange={(v) => setStatus(v)}
            options={[
              { value: 'PENDING', label: 'Awaiting Accrual' },
              { value: 'ACCRUED', label: 'Ready to Pay' },
              { value: 'PAID', label: 'Paid' },
              { value: 'ALL', label: 'All' },
            ]}
          />
          <Select
            value={periodKey}
            style={{ width: 180 }}
            onChange={setPeriodKey}
            options={[
              { value: 'ALL', label: 'All periods' },
              ...periodOptions.map((p) => ({ value: p.value, label: p.label })),
            ]}
          />
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>

          <Button
            icon={<EyeOutlined />}
            onClick={openBankPaymentPreview}
            disabled={!selectedPeriod}
          >
            Bank preview
          </Button>

          <Popconfirm
            title="Pay bank for all ready entries in this period?"
            description="Posts SALARY_PAYMENT (BANK) for each accrued employee with bank amount > 0."
            okText="Pay Bank All"
            onConfirm={handlePayBankPeriod}
            disabled={!selectedPeriod || readyToPayCount === 0}
          >
            <Button
              type="primary"
              icon={<BankOutlined />}
              loading={payingBank}
              disabled={!selectedPeriod || readyToPayCount === 0}
            >
              Pay Bank All
            </Button>
          </Popconfirm>
        </Space>
        {!selectedPeriod && (
          <div style={{ marginTop: 8 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Select a period to enable Bank preview and Pay Bank All.
            </Text>
          </div>
        )}
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={filteredRows}
          rowKey="salary_id"
          loading={isLoading}
          size="small"
          scroll={{ x: 1000 }}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          locale={{ emptyText: 'No bank salary entries found' }}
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
        onSuccess={() => refetch()}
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