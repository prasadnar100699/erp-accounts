// All Cash Expense: employee advances + claims paid in cash.
import React, { useEffect, useState } from 'react';
import {
  Button, Card, Col, ConfigProvider, Input, message, Modal,
  Row, Select, Space, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd';
import {
  DollarOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useCompany } from '@/context/CompanyContext';
import { useCashExpenses } from './hooks/useCashExpenses';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import { confirmEmployeeCashPayment } from './api/cashierApi';
import {
  isSettled, STATUS_LABEL,
  type CashStatus, type CashVoucherRow,
} from './types/cashVoucher.types';
import { CashierDateRangeFilter } from './components/CashierDateRangeFilter';

const { Title, Text } = Typography;

const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const todayStr = todayYmd;
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px' };
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

type TypeTab = 'ALL' | 'EMPLOYEE_ADVANCE' | 'EMPLOYEE_CLAIM';

const CashExpenses: React.FC<{ paidOnly?: boolean }> = ({ paidOnly = false }) => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const queryClient = useQueryClient();

  const [typeTab, setTypeTab] = useState<TypeTab>('ALL');
  const [status, setStatus] = useState<CashStatus | null>(paidOnly ? 'PAID' : null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // Load the full approved cash-expense history by default; users can narrow the range.
  const [range, setRange] = useState<[string, string]>(['2000-01-01', todayStr()]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [payRow, setPayRow] = useState<CashVoucherRow | null>(null);
  const payMutation = useMutation({ mutationFn: confirmEmployeeCashPayment });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { setPage(1); }, [typeTab, status, range, debouncedSearch, pageSize]);

  const q = useCashExpenses({
    companyKey,
    status,
    sourceType: typeTab === 'ALL' ? null : typeTab,
    search: debouncedSearch,
    dateRange: range,
    page,
    pageSize,
  });

  const s = q.data?.summary;

  const openPay = (row: CashVoucherRow) => setPayRow(row);

  const submitPay = () => {
    if (!payRow) return;
    const row = payRow;
    payMutation.mutate(
      {
        kind: row.sourceType === 'EMPLOYEE_ADVANCE' ? 'advance' : 'claim',
        recordId: row.sourceId,
        paymentDate: todayStr(),
        // Kept for compatibility with the shared request DTO; employee Cashier
        // confirmation only updates HRMS payment_status and ignores these fields.
        receiverName: row.party?.split(' | ')[0]?.trim() || 'Employee',
      },
      {
        onSuccess: () => {
          message.success('Marked as paid');
          queryClient.invalidateQueries({ queryKey: ['cashier'] });
          window.dispatchEvent(new Event('daily-cash-report:refresh'));
          setPayRow(null);
        },
        onError: (e: any) =>
          message.error(e?.response?.data?.message || (e instanceof Error ? e.message : 'Failed to mark as paid')),
      },
    );
  };

  const columns: ColumnsType<CashVoucherRow> = [
    {
      title: 'Ref No.', dataIndex: 'voucherNo', width: 145, fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Expense JV', key: 'expenseJv', width: 150,
      render: (_, r) => {
        const jv = (r.raw as any)?.expenseVoucherNumber;
        const bookedAt = (r.raw as any)?.expenseBookedAt;
        return jv ? (
          <Tooltip title={bookedAt ? `Booked on ${fmtDate(bookedAt)}` : 'Expense Journal Voucher'}>
            <Tag color="purple" style={{ ...TAG_STYLE, fontFamily: 'monospace' }}>{jv}</Tag>
          </Tooltip>
        ) : '—';
      },
    },
    { title: 'Date', dataIndex: 'date', width: 100, align: 'center', render: fmtDate },
    {
      title: 'Type', dataIndex: 'voucherType', width: 130,
      render: (v: string) => <Tag style={TAG_STYLE}>{v}</Tag>,
    },
    {
      title: 'Employee | Expense', dataIndex: 'party', width: 280,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Purpose / Remarks', dataIndex: 'remarks', width: 200,
      ellipsis: { showTitle: false },
      render: (_: unknown, r) => {
        const text = (r.raw as any)?.purpose || r.receipt?.remarks;
        return text ? <Tooltip title={text}>{text}</Tooltip> : '—';
      },
    },
    {
      title: 'Amount', dataIndex: 'amount', width: 140, align: 'right',
      render: (v: number, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {fmtAmount(v, r.currency)}
        </Text>
      ),
    },
    {
      title: 'Status', dataIndex: 'status', width: 100, align: 'center',
      render: (st: CashStatus) => (
        <Tag color={isSettled(st) ? 'green' : 'red'} style={{ ...TAG_STYLE, fontWeight: 500 }}>
          {STATUS_LABEL[st]}
        </Tag>
      ),
    },
    {
      title: 'Action', key: 'action', width: 120, align: 'center', fixed: 'right',
      render: (_, r) =>
        isSettled(r.status) ? (
          <Tag color="green" style={{ ...TAG_STYLE, fontWeight: 600 }}>Paid</Tag>
        ) : (
          <Button
            size="small" type="primary" style={BTN} icon={<DollarOutlined />}
            loading={payMutation.isPending && payRow?.key === r.key}
            onClick={() => openPay(r)}
          >
            Mark Paid
          </Button>
        ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} md={6}>
      <Card size="small" style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }} styles={{ body: { padding: '8px 12px' } }}>
        <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      </Card>
    </Col>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarGutter={16}
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey={typeTab}
          onChange={(k) => setTypeTab(k as TypeTab)}
          items={[
            { key: 'ALL', label: 'All Cash Expense' },
            { key: 'EMPLOYEE_CLAIM', label: 'Expense Claims' },
            { key: 'EMPLOYEE_ADVANCE', label: 'Advances' },
          ]}
        />
      </Card>

      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi('Total Amount', fmtAmount(s?.totalAmount ?? 0), '#1677ff')}
        {kpi('Entries', s?.totalCount ?? 0, '#722ed1')}
        {kpi(`Unpaid (${s?.pendingCount ?? 0})`, fmtAmount(s?.pendingAmount ?? 0), '#f5222d')}
        {kpi(`Paid (${s?.receivedCount ?? 0})`, fmtAmount(s?.receivedAmount ?? 0), '#52c41a')}
      </Row>

      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
        <Space wrap size={6}>
          {!paidOnly && <Select
            size="small" allowClear placeholder="Status" style={{ width: 120 }}
            value={status} onChange={(v) => setStatus(v ?? null)}
            options={[{ value: 'PAID', label: 'Paid' }, { value: 'UNPAID', label: 'Unpaid' }]}
          />}
          <CashierDateRangeFilter value={range} onChange={setRange} />
          <Input
            size="small" placeholder="Ref no, employee, expense…" prefix={<SearchOutlined />}
            value={search} onChange={(e) => setSearch(e.target.value)} allowClear style={{ width: 220 }}
          />
          <Button size="small" icon={<ReloadOutlined />} onClick={() => q.refetch()} loading={q.isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: 3, cellPaddingInlineSM: 8, cellFontSizeSM: 12, headerBg: '#fafafa' } } }}>
          <Table<CashVoucherRow>
            columns={columns}
            dataSource={q.data?.rows ?? []}
            rowKey="key"
            loading={q.isLoading}
            size="small"
            scroll={{ x: 1100 }}
            pagination={{
              current: page, pageSize, total: q.data?.total ?? 0, size: 'small', showSizeChanger: true,
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
              onChange: (p, ps) => { setPage(p); if (ps !== pageSize) setPageSize(ps); },
            }}
            locale={{ emptyText: q.error ? 'Failed to load. Try Refresh.' : 'No cash expenses found' }}
          />
        </ConfigProvider>
      </Card>

      <Modal
        title="Mark Employee Expense as Paid"
        open={!!payRow}
        centered
        okText="Mark Paid"
        confirmLoading={payMutation.isPending}
        onCancel={() => setPayRow(null)}
        onOk={submitPay}
        destroyOnHidden
      >
        {payRow && (
          <div style={{ padding: '14px 16px', border: '1px solid #e8edf3', borderRadius: 10, background: '#f8fafc' }}>
            <Space direction="vertical" size={4} style={{ width: '100%' }}>
              <Text type="secondary">{payRow.voucherType} · {payRow.voucherNo}</Text>
              <Text strong>{payRow.party}</Text>
              <Title level={4} style={{ margin: '4px 0' }}>
                {fmtAmount(payRow.amount, payRow.currency)}
              </Title>
              <Text type="secondary" style={{ fontSize: 12 }}>
                This confirms the cash disbursement and records it in the Accounts cash book for Daily Cash Report reconciliation. It does not create a duplicate General Ledger journal.
              </Text>
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default CashExpenses;