// All Cash Expense: employee advances + claims paid in cash.
import React, { useEffect, useState } from 'react';
import {
  Button, Card, Col, ConfigProvider, Form, Input, message, Modal,
  Row, Select, Space, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd';
import {
  DollarOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useCompany } from '@/context/CompanyContext';
import { useCashExpenses } from './hooks/useCashExpenses';
import { formatCurrency } from '@/lib/currencyFormatting';
import { confirmEmployeeCashPayment, printCashPaymentVoucherPdf } from './api/cashierApi';
import {
  isSettled, STATUS_LABEL,
  type CashStatus, type CashVoucherRow,
} from './types/cashVoucher.types';
import { CashierDateRangeFilter, todayDateRange } from './components/CashierDateRangeFilter';

const { Title, Text } = Typography;

const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—');
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const todayStr = () => dayjs().format('YYYY-MM-DD');
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px' };
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

type TypeTab = 'ALL' | 'EMPLOYEE_ADVANCE' | 'EMPLOYEE_CLAIM';

const CashExpenses: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const queryClient = useQueryClient();

  const [typeTab, setTypeTab] = useState<TypeTab>('ALL');
  const [status, setStatus] = useState<CashStatus | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [range, setRange] = useState<[string, string]>(todayDateRange);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [payRow, setPayRow] = useState<CashVoucherRow | null>(null);
  const [form] = Form.useForm<{ receiverName: string; narration?: string }>();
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

  const openPay = (row: CashVoucherRow) => {
    form.resetFields();
    form.setFieldsValue({
      receiverName: row.party?.split(' | ')[0] ?? '', // employee name
      narration: `Being cash paid towards ${row.voucherType} ${row.voucherNo}`,
    });
    setPayRow(row);
  };

  const submitPay = async () => {
    if (!payRow) return;
    const values = await form.validateFields();
    const row = payRow;
    payMutation.mutate(
      {
        kind: row.sourceType === 'EMPLOYEE_ADVANCE' ? 'advance' : 'claim',
        recordId: row.sourceId,
        paymentDate: todayStr(),
        receiverName: values.receiverName.trim(),
        narration: values.narration?.trim() || undefined,
      },
      {
        onSuccess: () => {
          message.success('Cash payment recorded');
          queryClient.invalidateQueries({ queryKey: ['cashier'] });
          setPayRow(null);
          form.resetFields();
        },
        onError: (e: any) =>
          message.error(e?.response?.data?.message || (e instanceof Error ? e.message : 'Failed to record cash payment')),
      },
    );
  };

  const printVoucher = async (row: CashVoucherRow) => {
    const id = (row.raw as any)?.cashTransactionId;
    if (!Number.isInteger(id) || id <= 0) return message.warning('No cash transaction for this row');
    try {
      await printCashPaymentVoucherPdf(id);
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Failed to print voucher');
    }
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
      title: 'Payment Voucher', key: 'paymentVoucher', width: 145,
      render: (_, r) => {
        const pv = (r.raw as any)?.paymentVoucherNumber;
        return pv ? (
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12, color: '#389e0d' }}>{pv}</Text>
        ) : '—';
      },
    },
    { title: 'Paid By', dataIndex: 'preparedBy', width: 140, render: (v: string | null) => v || '—' },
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
          <Tooltip title="Print cash payment voucher">
            <Button type="text" size="small" style={BTN} icon={<PrinterOutlined />} onClick={() => printVoucher(r)} />
          </Tooltip>
        ) : (
          <Button
            size="small" type="primary" style={BTN} icon={<DollarOutlined />}
            loading={payMutation.isPending && payRow?.key === r.key}
            onClick={() => openPay(r)}
          >
            Cash Paid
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
          <Select
            size="small" allowClear placeholder="Status" style={{ width: 120 }}
            value={status} onChange={(v) => setStatus(v ?? null)}
            options={[{ value: 'PAID', label: 'Paid' }, { value: 'UNPAID', label: 'Unpaid' }]}
          />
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
        title="Confirm Cash Paid"
        open={!!payRow}
        centered
        okText="Cash Paid"
        confirmLoading={payMutation.isPending}
        onCancel={() => { setPayRow(null); form.resetFields(); }}
        onOk={submitPay}
        destroyOnHidden
      >
        {payRow && (
          <div style={{ marginBottom: 20, padding: '14px 16px', border: '1px solid #e8edf3', borderRadius: 10, background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ minWidth: 0 }}>
                <Space size={6}>
                  <Text type="secondary" style={{ fontSize: 12 }}>{payRow.voucherType}</Text>
                  {(payRow.raw as any)?.expenseVoucherNumber && (
                    <Tag color="purple" style={{ margin: 0, fontFamily: 'monospace', fontSize: 11 }}>
                      JV: {(payRow.raw as any).expenseVoucherNumber}
                    </Tag>
                  )}
                </Space>
                <div style={{ marginTop: 4, fontWeight: 600 }}>{payRow.voucherNo}</div>
                <Text type="secondary">{payRow.party}</Text>
                {(payRow.raw as any)?.purpose && (
                  <div style={{ fontSize: 12, color: '#667085', marginTop: 4 }}>
                    Purpose: {(payRow.raw as any).purpose}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Amount</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>
                  {fmtAmount(payRow.amount, payRow.currency)}
                </Title>
              </div>
            </div>
          </div>
        )}
        <Form form={form} layout="vertical">
          <Form.Item name="receiverName" label="Receiver's Name"
            rules={[{ required: true, whitespace: true, message: 'Enter the receiver name' }]}>
            <Input maxLength={255} autoFocus />
          </Form.Item>
          <Form.Item name="narration" label="Narration">
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default CashExpenses;