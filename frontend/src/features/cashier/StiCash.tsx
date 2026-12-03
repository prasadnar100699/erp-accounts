// STI Cash: pay single STI expenses or merge multiple pending STI expenses of ONE client into a single cash payment.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, Col, ConfigProvider, Form, Input, message, Modal, Row, Select, Space, Table, Tabs, Tag, Typography,
} from 'antd';
import { DollarOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { formatCurrency } from '@/lib/currencyFormatting';
import { printCashPaymentVoucherPdf, useMarkExpensePaid } from './api/cashierApi';
import {
  useMergePay,
  usePendingStis,
  useStiCashHistory,
  useStiCashHistoryItems,
  type PendingSti,
  type StiPaymentGroup,
  type StiPaymentGroupItem,
} from './api/stiCashApi';
import { CashierDateRangeFilter, todayDateRange } from './components/CashierDateRangeFilter';

const { Text, Title } = Typography;
const fmt = (n: number) => formatCurrency(n);
const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—');
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px', fontWeight: 500 };
const ACTION_BTN_STYLE: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

const StiGroupItems: React.FC<{ groupId: number }> = ({ groupId }) => {
  const { data = [], isLoading, error } = useStiCashHistoryItems(groupId);
  const columns: ColumnsType<StiPaymentGroupItem> = [
    { title: 'STI No.', dataIndex: 'expenseNo', width: 150 },
    { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', width: 170 },
    { title: 'Contact', dataIndex: 'contactPerson', width: 180, render: (v: string) => v || '—' },
    { title: 'Type', dataIndex: 'expenseType', width: 130, render: (v: string) => v || '—' },
    {
      title: 'Amount',
      dataIndex: 'amount',
      width: 150,
      align: 'right',
      render: (v: number) => fmt(v),
    },
  ];

  if (error) return <Alert type="error" showIcon message="Could not load STI payment details." />;
  return (
    <Table<StiPaymentGroupItem>
      columns={columns}
      dataSource={data}
      rowKey="id"
      size="small"
      loading={isLoading}
      pagination={false}
      scroll={{ x: 700 }}
    />
  );
};

const StiCashHistory: React.FC = () => {
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<[string, string]>(todayDateRange);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const history = useStiCashHistory({
    search: search.trim(),
    fromDate: range[0],
    toDate: range[1],
    page,
    limit,
  });
  const rows = history.data?.rows ?? [];

  const printVoucher = async (row: StiPaymentGroup) => {
    try {
      await printCashPaymentVoucherPdf(row.cashTransactionId);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Could not open voucher');
    }
  };

  const columns: ColumnsType<StiPaymentGroup> = [
    { title: 'Payment No', dataIndex: 'groupNo', width: 190 },
    { title: 'Date', dataIndex: 'paymentDate', width: 130, render: fmtDate },
    { title: 'Client', dataIndex: 'clientName', width: 200, ellipsis: true },
    { title: 'No. of STIs', dataIndex: 'count', width: 110, align: 'center' },
    {
      title: 'Total',
      dataIndex: 'totalAmount',
      width: 150,
      align: 'right',
      render: (value: number, row) => `${row.currency} ${fmt(value)}`,
    },
    { title: 'Receiver', dataIndex: 'receiverName', width: 180, ellipsis: true },
    { title: 'Paid By', dataIndex: 'paidByName', width: 160, ellipsis: true },
    { title: 'STI numbers', dataIndex: 'expenseNos', width: 260, ellipsis: true },
    {
      title: 'Print',
      key: 'print',
      width: 72,
      align: 'center',
      render: (_, row) => (
        <Button
          type="text"
          size="small"
          style={ACTION_BTN_STYLE}
          icon={<PrinterOutlined />}
          aria-label={`Print ${row.groupNo}`}
          onClick={() => printVoucher(row)}
        />
      ),
    },
  ];

  return (
    <>
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <Space wrap size={6}>
          <Input
            size="small"
            placeholder="Payment no, client, receiver, STI no…"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            allowClear
            style={{ width: 260 }}
          />
          <CashierDateRangeFilter
            value={range}
            onChange={(r) => { setRange(r); setPage(1); }}
          />
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => history.refetch()}
            loading={history.isFetching}
          >
            Refresh
          </Button>
        </Space>
      </Card>
      {history.error && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 4 }}
          message="Failed to load STI cash history."
        />
      )}
      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <ConfigProvider
          theme={{
            components: {
              Table: {
                cellPaddingBlockSM: 3,
                cellPaddingInlineSM: 8,
                cellFontSizeSM: 12,
                headerBg: '#fafafa',
              },
            },
          }}
        >
          <Table<StiPaymentGroup>
            columns={columns}
            dataSource={rows}
            rowKey="id"
            size="small"
            loading={history.isLoading}
            scroll={{ x: 1400 }}
            expandable={{
              expandedRowRender: (row) => <StiGroupItems groupId={row.id} />,
            }}
            pagination={{
              current: page,
              pageSize: limit,
              total: history.data?.total ?? 0,
              size: 'small',
              showSizeChanger: true,
              onChange: (nextPage, nextLimit) => {
                setPage(nextPage);
                if (nextLimit !== limit) setLimit(nextLimit);
              },
            }}
            locale={{ emptyText: history.error ? 'Failed to load history.' : 'No merged STI payments' }}
          />
        </ConfigProvider>
      </Card>
    </>
  );
};

const StiCash: React.FC = () => {
  const [activeTab, setActiveTab] = useState('merge');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [clientId, setClientId] = useState<number | null>(null);
  const [selected, setSelected] = useState<React.Key[]>([]);
  const [range, setRange] = useState<[string, string]>(todayDateRange);

  // Items currently being paid in the confirmation modal (length 1 = single pay, length >= 2 = merged pay)
  const [payItems, setPayItems] = useState<PendingSti[]>([]);
  const [form] = Form.useForm<{ receiverName: string; narration?: string }>();

  const q = usePendingStis(debounced, range);
  const mergePay = useMergePay();
  const singlePay = useMarkExpensePaid();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  const all = q.data ?? [];

  const clients = useMemo(() => {
    const m = new Map<number, { name: string; count: number; total: number }>();
    for (const r of all) {
      if (r.clientId == null) continue;
      const c = m.get(r.clientId) ?? { name: r.clientName, count: 0, total: 0 };
      c.count += 1;
      c.total += r.expenseAmount;
      m.set(r.clientId, c);
    }
    return [...m.entries()]
      .map(([id, c]) => ({ id, ...c }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [all]);

  const rows = useMemo(
    () => (clientId == null ? all : all.filter((r) => r.clientId === clientId)),
    [all, clientId],
  );

  useEffect(() => {
    setSelected((prev) => prev.filter((k) => rows.some((r) => r.id === k)));
  }, [rows]);

  const chosen = rows.filter((r) => selected.includes(r.id));
  const chosenTotal = chosen.reduce((s, r) => s + r.expenseAmount, 0);
  const clientName = clients.find((c) => c.id === clientId)?.name ?? '';

  const isSinglePay = payItems.length === 1;
  const modalTotal = payItems.reduce((s, r) => s + r.expenseAmount, 0);
  const modalClientName = payItems[0]?.clientName || clientName;

  // Open modal for one single STI row
  const openSinglePay = (row: PendingSti) => {
    form.resetFields();
    form.setFieldsValue({
      receiverName: row.contactPerson || '',
      narration: `Being cash paid towards ${row.expenseNo} (${row.salesInvoiceNo}) - ${row.clientName}`,
    });
    setPayItems([row]);
  };

  // Open modal for selected rows (1 or many)
  const openSelectedPay = () => {
    if (!chosen.length) return;
    if (chosen.length === 1) {
      openSinglePay(chosen[0]);
      return;
    }
    form.resetFields();
    form.setFieldsValue({
      receiverName: '',
      narration: `Being cash paid towards ${chosen.length} STI expenses - ${modalClientName}`,
    });
    setPayItems(chosen);
  };

  const submit = async () => {
    if (!payItems.length) return;
    const v = await form.validateFields();
    const paymentDate = dayjs().format('YYYY-MM-DD');
    const receiverName = v.receiverName.trim();
    const narration = v.narration?.trim() || undefined;

    if (payItems.length === 1) {
      const target = payItems[0];
      singlePay.mutate(
        {
          expenseId: target.id,
          paymentDate,
          receiverName,
          narration,
        },
        {
          onSuccess: async (res: any) => {
            message.success(`Paid ${target.expenseNo} (${fmt(target.expenseAmount)})`);
            setPayItems([]);
            setSelected((prev) => prev.filter((k) => k !== target.id));
            const txId = res?.data?.data?.cashTransactionId;
            if (typeof txId === 'number' && txId > 0) {
              try {
                await printCashPaymentVoucherPdf(txId);
              } catch (e) {
                message.warning(e instanceof Error ? e.message : 'Could not open voucher');
              }
            }
          },
          onError: (e: any) =>
            message.error(e?.response?.data?.message || (e instanceof Error ? e.message : 'Payment failed')),
        },
      );
      return;
    }

    mergePay.mutate(
      {
        expenseIds: payItems.map((r) => r.id),
        paymentDate,
        receiverName,
        narration,
      },
      {
        onSuccess: async (res) => {
          message.success(`Paid ${res.count} STI expenses (${fmt(res.totalAmount)}) in one payment`);
          setPayItems([]);
          setSelected([]);
          try {
            await printCashPaymentVoucherPdf(res.cashTransactionId);
          } catch (e) {
            message.warning(e instanceof Error ? e.message : 'Could not open voucher');
          }
        },
        onError: (e: any) =>
          message.error(e?.response?.data?.message || (e instanceof Error ? e.message : 'Payment failed')),
      },
    );
  };

  const isSubmitting = singlePay.isPending || mergePay.isPending;

  const columns: ColumnsType<PendingSti> = [
    {
      title: 'STI No.',
      dataIndex: 'expenseNo',
      width: 120,
      fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Sales Invoice',
      dataIndex: 'salesInvoiceNo',
      width: 150,
      render: (v: string) => <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{v || '—'}</Text>,
    },
    { title: 'Date', dataIndex: 'date', width: 110, align: 'center', render: fmtDate },
    { title: 'Client', dataIndex: 'clientName', width: 210, ellipsis: true },
    { title: 'Contact', dataIndex: 'contactPerson', width: 150, ellipsis: true, render: (v: string) => v || '—' },
    { title: 'Type', dataIndex: 'expenseType', width: 100, render: (v: string) => <Tag style={TAG_STYLE}>{v || '—'}</Tag> },
    { title: 'R2', dataIndex: 'r2', width: 140, ellipsis: true, render: (v: string | null) => v || '—' },
    {
      title: 'Amount',
      dataIndex: 'expenseAmount',
      width: 135,
      align: 'right',
      sorter: (a, b) => a.expenseAmount - b.expenseAmount,
      render: (v: number) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{fmt(v)}</Text>,
    },
    {
      title: 'Action',
      key: 'action',
      width: 110,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Button
          size="small"
          type="primary"
          style={ACTION_BTN_STYLE}
          icon={<DollarOutlined />}
          onClick={() => openSinglePay(record)}
        >
          Cash Paid
        </Button>
      ),
    },
  ];

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarGutter={16}
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            { key: 'merge', label: `Pending STIs (${all.length})` },
            { key: 'history', label: 'Merged History' },
          ]}
        />
      </Card>

      {activeTab === 'merge' ? (
        <>
          <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
            <Space wrap size={6}>
              <Select
                size="small"
                showSearch
                allowClear
                optionFilterProp="label"
                placeholder="Filter by client (to merge multiple)"
                style={{ width: 320 }}
                value={clientId}
                loading={q.isLoading}
                onChange={(v) => { setClientId(v ?? null); setSelected([]); }}
                options={clients.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.count} · ${fmt(c.total)})`,
                }))}
              />
              <CashierDateRangeFilter
                value={range}
                onChange={(r) => { setRange(r); setSelected([]); }}
              />
              <Input
                size="small"
                placeholder="STI no, invoice, client…"
                prefix={<SearchOutlined />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                allowClear
                style={{ width: 220 }}
              />
              <Button size="small" icon={<ReloadOutlined />} onClick={() => q.refetch()} loading={q.isFetching}>
                Refresh
              </Button>
            </Space>
          </Card>

          <Row gutter={8} style={{ marginBottom: 4 }}>
            <Col xs={12} md={6}>
              <Card size="small" style={{ borderRadius: 8, borderLeft: '3px solid #722ed1' }} styles={{ body: { padding: '8px 12px' } }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Pending STIs{clientId ? ` (${clientName})` : ''}</Text>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{rows.length}</div>
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card size="small" style={{ borderRadius: 8, borderLeft: '3px solid #1677ff' }} styles={{ body: { padding: '8px 12px' } }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Selected</Text>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{chosen.length}</div>
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card size="small" style={{ borderRadius: 8, borderLeft: '3px solid #52c41a' }} styles={{ body: { padding: '8px 12px' } }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Selected Total</Text>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{fmt(chosenTotal)}</div>
              </Card>
            </Col>
            <Col xs={12} md={6} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Button
                size="small"
                disabled={clientId == null || !rows.length}
                onClick={() => setSelected(rows.map((r) => r.id))}
              >
                Select all
              </Button>
              <Button
                size="small"
                type="primary"
                icon={<DollarOutlined />}
                disabled={clientId == null || chosen.length < 1}
                onClick={openSelectedPay}
              >
                {chosen.length > 1 ? `Merge & Pay (${chosen.length})` : `Pay Selected (${chosen.length})`}
              </Button>
            </Col>
          </Row>

          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
            <ConfigProvider
              theme={{
                components: {
                  Table: {
                    cellPaddingBlockSM: 3,
                    cellPaddingInlineSM: 8,
                    cellFontSizeSM: 12,
                    headerBg: '#fafafa',
                  },
                },
              }}
            >
              <Table<PendingSti>
                columns={columns}
                dataSource={rows}
                rowKey="id"
                size="small"
                loading={q.isLoading}
                scroll={{ x: 1250 }}
                rowSelection={{
                  selectedRowKeys: selected,
                  onChange: setSelected,
                  getCheckboxProps: () => ({ disabled: clientId == null }),
                }}
                pagination={{ pageSize: 20, size: 'small', showSizeChanger: true }}
                locale={{ emptyText: q.error ? 'Failed to load. Try Refresh.' : 'No pending STI expenses' }}
              />
            </ConfigProvider>
          </Card>

          <Modal
            title={isSinglePay ? 'Confirm Single STI Cash Payment' : 'Merge & Confirm Cash Paid'}
            open={payItems.length > 0}
            centered
            okText="Cash Paid"
            confirmLoading={isSubmitting}
            onCancel={() => setPayItems([])}
            onOk={submit}
            destroyOnHidden
          >
            <div style={{ marginBottom: 20, padding: '14px 16px', border: '1px solid #e8edf3', borderRadius: 10, background: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>Client</Text>
                  <div style={{ marginTop: 4, fontWeight: 600 }}>{modalClientName}</div>
                  <Tag color="blue" style={{ marginTop: 8 }}>
                    {isSinglePay ? payItems[0].expenseNo : `${payItems.length} STI expenses`}
                  </Tag>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>Total to pay</Text>
                  <Title level={4} style={{ margin: '4px 0 0' }}>{fmt(modalTotal)}</Title>
                </div>
              </div>
              <div style={{ marginTop: 8, fontSize: 12, color: '#667085', overflowWrap: 'anywhere' }}>
                {isSinglePay
                  ? `Sales Invoice: ${payItems[0].salesInvoiceNo || '—'}`
                  : payItems.map((r) => r.expenseNo).join(', ')}
              </div>
            </div>
            <Form form={form} layout="vertical">
              <Form.Item
                name="receiverName"
                label="Receiver's Name"
                rules={[{ required: true, whitespace: true, message: 'Enter the receiver name' }]}
              >
                <Input maxLength={255} autoFocus />
              </Form.Item>
              <Form.Item name="narration" label="Narration">
                <Input.TextArea rows={3} maxLength={500} showCount />
              </Form.Item>
            </Form>
          </Modal>
        </>
      ) : (
        <StiCashHistory />
      )}
    </div>
  );
};

export default StiCash;