// src/features/cashier/CashPayroll.tsx
import React, { useEffect, useState } from 'react';
import {
  Table, Tag, Button, Space, message, Popconfirm, Input, Select,
  Typography, Card, Row, Col,
} from 'antd';
import {
  SearchOutlined, ReloadOutlined, DollarOutlined, EyeOutlined, PrinterOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { cashPayrollApi } from './api/cashPayrollApi';
import type { CashPayrollRow, CashPaymentVoucher } from './types/cashPayroll.types';
import SalaryPreviewDrawer from '@/features/payroll/components/SalaryPreviewDrawer';
import { openCashVoucherPrint } from './utils/printCashVoucher';

const { Title, Text } = Typography;
const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

const CashPayroll: React.FC = () => {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  // Default view is "ready to pay" — accrual happens in the Payroll module,
  // not here, so ACCRUED is the natural landing tab for a cashier.
  const [status, setStatus] = useState<'PENDING' | 'ACCRUED' | 'PAID' | 'ALL'>('ACCRUED');
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);

  const [previewId, setPreviewId] = useState<number | null>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data: rows = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ['cash-payroll', search, status],
    queryFn: () => cashPayrollApi.getEntries({ search: search || undefined, status }),
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });

  const totalCash = rows.reduce((s, r) => s + Number(r.cash_amount || 0), 0);

  const openPreview = async (salaryId: number) => {
    setPreviewId(salaryId);
    setPreviewLoading(true);
    try {
      const data = await cashPayrollApi.getPreview(salaryId);
      setPreviewData(data);
    } catch {
      message.error('Failed to load preview');
      setPreviewId(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCashPaid = async (id: number) => {
    setRowBusyId(id);
    try {
      const res = await cashPayrollApi.pay(id);
      if (res.status === 'SUCCESS') {
        message.success(`Cash disbursed — Voucher ${res.voucherNumber || res.journalEntryId}`);
        openCashVoucherPrint(res);          // ← opens new tab + print
        refetch();
      } else {
        message.error(res.error || 'Payment failed');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Payment failed');
    } finally {
      setRowBusyId(null);
    }
  };

  const handlePrintVoucher = (r: CashPayrollRow) => {
    const voucherData: CashPaymentVoucher = {
      salaryId: r.salary_id,
      status: 'SUCCESS',
      journalEntryId: r.payment_journal_entry_id ?? r.journal_entry_id ?? 0,
      voucherNumber: (r as any).cash_voucher_no ?? String(r.payment_journal_entry_id ?? r.journal_entry_id ?? ''),
      employeeName: r.employee_name,
      employeeCode: r.employee_code,
      salaryMonth: r.salary_month,
      salaryYear: r.salary_year,
      amount: r.cash_amount,
      paymentMode: 'CASH',
      cashierName: (r as any).cash_paid_by ?? null,
      paymentDate: (r as any).cash_paid_at
        ? new Date((r as any).cash_paid_at).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    };
    openCashVoucherPrint(voucherData);     // ← opens new tab + print
  };

  const statusTag = (r: CashPayrollRow) => {
    if (r.payment_status === 'PAID') return <Tag color="success">Paid</Tag>;
    if (r.accounting_posted) return <Tag color="processing">Accrued</Tag>;
    return <Tag color="default">Awaiting Accrual</Tag>;
  };

  const columns: ColumnsType<CashPayrollRow> = [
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
      title: 'Cash Amount',
      dataIndex: 'cash_amount',
      align: 'right' as const,
      width: 140,
      render: (v: number) => <Text strong>{money(v)}</Text>,
    },
    {
      title: 'Voucher No',
      key: 'voucher',
      width: 160,
      render: (_: any, r) => {
        if (!r.accounting_posted) return <Text type="secondary">—</Text>;
        return (
          <div style={{ fontSize: 12, lineHeight: 1.5 }}>
            <div>
              <Text type="secondary">Accrual: </Text>
              <Text strong>{r.journal_entry_id ?? '—'}</Text>
            </div>
            {r.payment_status === 'PAID' && (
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
      width: 130,
      render: (_: any, r) => statusTag(r),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 220,
      fixed: 'right' as const,
      render: (_: any, r) => {
        const busy = rowBusyId === r.salary_id;
        const readyToPay = r.accounting_posted && r.payment_status !== 'PAID';
        const isPaid = r.payment_status === 'PAID';

        return (
          <Space size="small">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => openPreview(r.salary_id)}
            />

            {readyToPay && (
              <Popconfirm
                title="Confirm cash disbursed?"
                description="A Cash Payment Voucher will be generated with your name as cashier."
                okText="Cash Paid"
                onConfirm={() => handleCashPaid(r.salary_id)}
              >
                <Button
                  size="small"
                  type="primary"
                  icon={<DollarOutlined />}
                  loading={busy}
                >
                  Cash Paid
                </Button>
              </Popconfirm>
            )}

            {isPaid && (
              <Button
                size="small"
                icon={<PrinterOutlined />}
                onClick={() => handlePrintVoucher(r)}
              >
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
      <Title level={5} style={{ margin: '0 0 4px' }}>Cash Payroll</Title>
      <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 12 }}>
        Cash-mode salary entries ready for disbursement. Accrual is handled in Payroll —
        this screen is only for marking cash paid and printing the voucher.
      </Text>

      <Row gutter={8} style={{ marginBottom: 8 }}>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <DollarOutlined style={{ color: '#1677ff', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Total Cash ({status.toLowerCase()})
                </Text>
                <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                  {money(totalCash)}
                </div>
              </div>
            </Space>
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <DollarOutlined style={{ color: '#52c41a', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>Entries</Text>
                <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>{rows.length}</div>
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
            style={{ width: 240 }}
          />
          <Select
            value={status}
            style={{ width: 170 }}
            onChange={(v) => setStatus(v)}
            options={[
              { value: 'PENDING', label: 'Awaiting Accrual' },
              { value: 'ACCRUED', label: 'Ready to Pay' },
              { value: 'PAID', label: 'Paid' },
              { value: 'ALL', label: 'All' },
            ]}
          />
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={rows}
          rowKey="salary_id"
          loading={isLoading}
          size="small"
          scroll={{ x: 900 }}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          locale={{ emptyText: 'No cash salary entries found' }}
        />
      </Card>

      <SalaryPreviewDrawer
        open={previewId !== null}
        salaryId={previewId}
        data={previewData}
        loading={previewLoading}
        onClose={() => { setPreviewId(null); setPreviewData(null); }}
      />

    </div>
  );
};

export default CashPayroll;