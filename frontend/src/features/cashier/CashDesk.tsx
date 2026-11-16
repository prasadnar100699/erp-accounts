// src/features/cashier/CashDesk.tsx
//
// Single cashier screen: Cash Sales Receive / Cash Payment tabs, department
// multi-select filter, one unified table. Replaces the separate
// SI Expenses / Purchase Cash Expenses / Payment History pages.

import React, { useMemo, useState } from 'react';
import {
  Button, Card, Col, DatePicker, Form, Input, message, Modal, Row, Select,
  Space, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd';
import {
  CheckCircleOutlined, DownloadOutlined, DollarOutlined,
  PrinterOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useCashVouchers } from './hooks/useCashVouchers';
import {
  printCashPaymentVoucherPdf,
  printCashSalesReceiveVoucherPdf,
  useMarkExpensePaid,
  receiveCashSalesInvoice,
} from './api/cashierApi';
import { confirmCashPayment } from './api/purchaseCashExpenseApi';
import { confirmDmcCashPayment } from './api/dmcApi';
import { ALL_DEPARTMENTS } from './api/cashVoucherAdapters';
import PaymentReceiptPrint from '../chart-of-accounts/cashier/components/PaymentReceiptPrint';
import {
  isSettled, STATUS_LABEL,
  type CashDirection, type CashStatus, type CashVoucherRow,
} from './types/cashVoucher.types';
import type { SIExpense } from './types/cashier.types';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—');
const fmtAmount = (n: number) =>
  Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const todayStr = () => dayjs().format('YYYY-MM-DD');

const STATUS_OPTIONS: Record<CashDirection, { value: CashStatus; label: string }[]> = {
  PAYMENT: [
    { value: 'PAID', label: 'Paid' },
    { value: 'UNPAID', label: 'Unpaid' },
  ],
  RECEIVE: [
    { value: 'RECEIVED', label: 'Received' },
    { value: 'NOT_RECEIVED', label: 'Not Received' },
  ],
};

const CashDesk: React.FC = () => {
  const [direction, setDirection] = useState<CashDirection>('PAYMENT');
  const [departments, setDepartments] = useState<string[]>([]);
  const [status, setStatus] = useState<CashStatus | null>(null);
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [payRow, setPayRow] = useState<CashVoucherRow | null>(null);
  const [form] = Form.useForm<{ receiverName: string; narration?: string }>();
  const [receipt, setReceipt] = useState<SIExpense | null>(null);

  const [recvRow, setRecvRow] = useState<CashVoucherRow | null>(null);
  const [recvForm] = Form.useForm<{ receivedFrom: string; narration?: string }>();
  const recvMutation = useMutation({ mutationFn: receiveCashSalesInvoice });

  const { payments, receipts, isLoading, isFetching, hasError, refetch } = useCashVouchers();
  const queryClient = useQueryClient();
  const siPaid = useMarkExpensePaid();

  const peMutation = useMutation({ mutationFn: confirmCashPayment });
  const dmcMutation = useMutation({ mutationFn: confirmDmcCashPayment });

  const rowsForTab = direction === 'PAYMENT' ? payments : receipts;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rowsForTab.filter((r) => {
      if (departments.length && !departments.includes(r.department)) return false;
      if (status && r.status !== status) return false;
      if (range) {
        const d = dayjs(r.date);
        if (!d.isValid() || d.isBefore(range[0].startOf('day')) || d.isAfter(range[1].endOf('day'))) return false;
      }
      if (!q) return true;
      return [r.voucherNo, r.party, r.voucherType, r.preparedBy, r.approvedBy]
        .some((v) => (v ?? '').toLowerCase().includes(q));
    });
  }, [rowsForTab, departments, status, range, search]);

  const totals = useMemo(() => {
    const settled = filtered.filter((r) => isSettled(r.status));
    const open = filtered.filter((r) => !isSettled(r.status));
    const sum = (rs: CashVoucherRow[]) => rs.reduce((s, r) => s + r.amount, 0);
    return { total: sum(filtered), settledAmt: sum(settled), openAmt: sum(open), settledN: settled.length, openN: open.length };
  }, [filtered]);

  // ── Confirm cash paid (payment tab) ───────────────────────────
  const openPay = (row: CashVoucherRow) => {
    form.resetFields();
    form.setFieldsValue({
      receiverName: '',
      narration: `Being cash paid towards ${row.party || row.voucherType}`,
    });
    setPayRow(row);
  };

  const submitPay = async () => {
    if (!payRow) return;
    const values = await form.validateFields();
    const row = payRow;
    setBusyKey(row.key);
    const done = {
      onSuccess: () => {
        message.success('Cash payment recorded');
        queryClient.invalidateQueries({ queryKey: ['cashier'] });
        setPayRow(null);
        form.resetFields();
      },
      onError: (e: any) =>
        message.error(e?.response?.data?.message || (e instanceof Error ? e.message : 'Failed to record cash payment')),
      onSettled: () => setBusyKey(null),
    };
    const receiverName = values.receiverName.trim();
    const narration = values.narration?.trim() || undefined;

    if (row.sourceType === 'SI_EXPENSE') {
      siPaid.mutate({ expenseId: row.sourceId, paymentDate: todayStr(), receiverName, narration }, done);
    } else if (row.sourceType === 'PURCHASE_EXPENSE') {
      peMutation.mutate({
        expense_id: row.sourceId,
        payment_date: todayStr(),
        receiver_name: receiverName,
        narration,
      }, done);
    } else if (row.sourceType === 'DMC') {
      dmcMutation.mutate({
        dmc_id: row.sourceId,
        payment_date: todayStr(),
        receiver_name: receiverName,
        narration,
      }, done);
    } else {
      setBusyKey(null);
      message.error('Cash payment confirmation is not supported for this source');
    }
  };

  // ── Confirm cash sales receipt ────────────────────────────────
  const openReceive = (row: CashVoucherRow) => {
    recvForm.resetFields();
    recvForm.setFieldsValue({
      receivedFrom: row.party || '',
      narration: `Cash sales received - Sales Invoice ${row.voucherNo}`,
    });
    setRecvRow(row);
  };

  const submitReceive = async () => {
    if (!recvRow) return;
    const values = await recvForm.validateFields();
    const row = recvRow;
    setBusyKey(row.key);
    recvMutation.mutate(
      {
        invoiceId: row.sourceId,
        receiptDate: todayStr(),
        receivedFrom: values.receivedFrom.trim(),
        narration: values.narration?.trim() || undefined,
      },
      {
        onSuccess: () => {
          message.success('Cash sales receipt recorded and posted to ledger');
          queryClient.invalidateQueries({ queryKey: ['cashier'] });
          setRecvRow(null);
          recvForm.resetFields();
        },
        onError: (e: any) =>
          message.error(e?.response?.data?.message || (e instanceof Error ? e.message : 'Failed to receive cash sales')),
        onSettled: () => setBusyKey(null),
      },
    );
  };

  const printVoucher = async (row: CashVoucherRow) => {
    const raw = row.raw;
    const cashTransactionId =
      typeof raw === 'object' && raw !== null && 'cashTransactionId' in raw
        ? raw.cashTransactionId
        : null;
    if (typeof cashTransactionId !== 'number' || !Number.isInteger(cashTransactionId) || cashTransactionId <= 0) {
      message.warning('No cash transaction for this row');
      return;
    }

    try {
      if (row.direction === 'RECEIVE') {
        await printCashSalesReceiveVoucherPdf(cashTransactionId);
      } else {
        await printCashPaymentVoucherPdf(cashTransactionId);
      }
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : `Failed to print cash ${row.direction === 'RECEIVE' ? 'sales receipt' : 'payment'} voucher`,
      );
    }
  };

  const exportCsv = () => {
    const head = [
      'Voucher No', 'Date', 'Voucher Type', 'Department', 'Amount',
      'Client/Supplier/Expense/Ledger', 'Status', 'Prepared By', 'Approved By',
      ...(direction === 'RECEIVE' ? ['Discount', 'Tax'] : []),
    ];
    const body = filtered.map((r) => [
      r.voucherNo, fmtDate(r.date), r.voucherType, r.department, r.amount.toFixed(2),
      r.party, STATUS_LABEL[r.status], r.preparedBy ?? '', r.approvedBy ?? '',
      ...(direction === 'RECEIVE'
        ? [(r.discountAmount ?? 0).toFixed(2), (r.taxAmount ?? 0).toFixed(2)]
        : []),
    ]);
    const csv = [head, ...body].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash-${direction.toLowerCase()}-${todayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const receiveBreakdownCols: ColumnsType<CashVoucherRow> =
    direction === 'RECEIVE'
      ? [
          {
            title: 'Discount', dataIndex: 'discountAmount', width: 120, align: 'right',
            render: (v: number | null) => (v == null ? '—' : fmtAmount(v)),
          },
          {
            title: 'Tax', dataIndex: 'taxAmount', width: 110, align: 'right',
            render: (v: number | null) => (v == null ? '—' : fmtAmount(v)),
          },
        ]
      : [];

  const columns: ColumnsType<CashVoucherRow> = [
    {
      title: 'Voucher No.', dataIndex: 'voucherNo', width: 140, fixed: 'left',
      sorter: (a, b) => a.voucherNo.localeCompare(b.voucherNo),
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Date', dataIndex: 'date', width: 115,
      sorter: (a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime(),
      render: (v: string) => fmtDate(v),
    },
    { title: 'Type', dataIndex: 'voucherType', width: 150, render: (v: string) => <Tag>{v}</Tag> },
    { title: 'Department', dataIndex: 'department', width: 120 },
    ...receiveBreakdownCols,
    {
      title: direction === 'RECEIVE' ? 'Total' : 'Amount', dataIndex: 'amount', width: 150, align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (v: number, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          <Text type="secondary" style={{ fontSize: 11, marginRight: 4 }}>{r.currency}</Text>
          {fmtAmount(v)}
        </Text>
      ),
    },
    {
      title: direction === 'RECEIVE' ? 'Client' : 'Client / Supplier / Expense / Ledger',
      dataIndex: 'party', width: 230, ellipsis: true,
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Status', dataIndex: 'status', width: 130, align: 'center',
      render: (s: CashStatus) => (
        <Tag color={isSettled(s) ? 'green' : 'red'} style={{ margin: 0, fontWeight: 500 }}>{STATUS_LABEL[s]}</Tag>
      ),
    },
    // { title: 'Cash Paid By', dataIndex: 'preparedBy', width: 140, render: (v: string | null) => v || '—' },
    // { title: 'Approved By', dataIndex: 'approvedBy', width: 140, render: (v: string | null) => v || '—' },
    // {
    //   title: 'Attachment', dataIndex: 'attachmentUrl', width: 100, align: 'center',
    //   render: (url: string | null) =>
    //     url ? (
    //       <Tooltip title="Open attachment">
    //         <Button type="text" size="small" icon={<PaperClipOutlined />} href={url} target="_blank" />
    //       </Tooltip>
    //     ) : (
    //       <Text type="secondary">—</Text>
    //     ),
    // },
    {
      title: 'Action', key: 'action', width: 150, align: 'center', fixed: 'right',
      render: (_, r) => {
        const settled = isSettled(r.status);
        if (settled) {
          return (
            <Tooltip
              title={
                r.direction === 'PAYMENT'
                  ? 'Print cash payment voucher'
                  : 'Print cash sales receipt voucher'
              }
            >
              <Button
                type="text"
                size="small"
                icon={<PrinterOutlined />}
                onClick={() => printVoucher(r)}
              />
            </Tooltip>
          );
        }
        if (r.direction === 'RECEIVE') {
          return (
            <Button
              size="small"
              type="primary"
              icon={<CheckCircleOutlined />}
              loading={busyKey === r.key}
              onClick={() => openReceive(r)}
            >
              Receive Sales Cash
            </Button>
          );
        }
        return (
          <Button
            size="small"
            type="primary"
            icon={<DollarOutlined />}
            loading={busyKey === r.key}
            onClick={() => openPay(r)}
          >
            Cash Paid
          </Button>
        );
      },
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

  const settledWord = direction === 'PAYMENT' ? 'Paid' : 'Received';
  const openWord = direction === 'PAYMENT' ? 'Unpaid' : 'Not Received';

  return (
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>


      <Row gutter={8} style={{ marginBottom: 8 }}>
        {kpi('Total Amount', fmtAmount(totals.total), '#1677ff')}
        {kpi('Entries', filtered.length, '#722ed1')}
        {kpi(`${openWord} (${totals.openN})`, fmtAmount(totals.openAmt), '#f5222d')}
        {kpi(`${settledWord} (${totals.settledN})`, fmtAmount(totals.settledAmt), '#52c41a')}
      </Row>

      <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
        <Space wrap size={8}>
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Department (all)"
            value={departments}
            onChange={setDepartments}
            style={{ minWidth: 220 }}
            options={ALL_DEPARTMENTS.map((d) => ({ value: d, label: d }))}
          />
          <Select
            allowClear
            placeholder="Status"
            value={status}
            onChange={(v) => setStatus(v ?? null)}
            style={{ width: 150 }}
            options={STATUS_OPTIONS[direction]}
          />
          <RangePicker
            value={range}
            onChange={(v) => setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)}
            format="DD-MMM-YYYY"
            style={{ width: 250 }}
          />
          <Input
            placeholder="Voucher no, party, user…"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 240 }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>Refresh</Button>
          <Button icon={<DownloadOutlined />} onClick={exportCsv} disabled={!filtered.length}>Export CSV</Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          activeKey={direction}
          onChange={(k) => { setDirection(k as CashDirection); setStatus(null); }}
          style={{ padding: '0 12px' }}
          items={[
            { key: 'RECEIVE', label: `Cash Sales Receive (${receipts.length})` },
            { key: 'PAYMENT', label: `Cash Payment (${payments.length})` },
          ]}
        />
        <Table<CashVoucherRow>
          columns={columns}
          dataSource={filtered}
          rowKey="key"
          loading={isLoading}
          size="small"
          scroll={{ x: 1500 }}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}` }}
          locale={{
            emptyText: hasError
              ? 'Some sources failed to load. Try Refresh.'
              : direction === 'RECEIVE'
                ? 'No cash receipts found'
                : 'No cash payments found',
          }}
        />
      </Card>

      <Modal
        title="Confirm Cash Paid"
        open={!!payRow}
        centered
        okText="Cash Paid"
        confirmLoading={!!(payRow && busyKey === payRow.key)}
        onCancel={() => {
          setPayRow(null);
          form.resetFields();
        }}
        onOk={submitPay}
        destroyOnClose
      >
        <div style={{ marginBottom: 18, color: '#667085' }}>
          Record the cash payment now. Ledger posting will be completed later by Accounts.
        </div>
        {payRow && (
          <div style={{ marginBottom: 20, padding: '14px 16px', border: '1px solid #e8edf3', borderRadius: 10, background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div style={{ minWidth: 0 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Voucher</Text>
                <div style={{ marginTop: 4, fontWeight: 600, overflowWrap: 'anywhere' }}>{payRow.voucherNo || '—'}</div>
                <Tag color="blue" style={{ margin: '8px 0 0', borderRadius: 6 }}>{payRow.voucherType}</Tag>
              </div>
              <div style={{ flexShrink: 0, textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Amount</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>
                  {payRow.currency} {fmtAmount(payRow.amount)}
                </Title>
              </div>
            </div>
          </div>
        )}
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

      <Modal
        title="Confirm Cash Sales Receipt"
        open={!!recvRow}
        centered
        okText="Receive Sales Cash"
        confirmLoading={!!(recvRow && busyKey === recvRow.key)}
        onCancel={() => { setRecvRow(null); recvForm.resetFields(); }}
        onOk={submitReceive}
        destroyOnClose
      >
        <div style={{ marginBottom: 18, color: '#667085' }}>
          Receiving this cash posts the invoice to the ledger immediately.
        </div>
        {recvRow && (
          <div style={{ marginBottom: 20, padding: '14px 16px', border: '1px solid #e8edf3', borderRadius: 10, background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ minWidth: 0 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Invoice</Text>
                <div style={{ marginTop: 4, fontWeight: 600 }}>{recvRow.voucherNo}</div>
                <Text type="secondary">{recvRow.party}</Text>
              </div>
              <div style={{ textAlign: 'right' }}>
                {recvRow.subtotalAmount != null && (
                  <div style={{ fontSize: 12, color: '#667085', lineHeight: 1.7 }}>
                    <div>Subtotal: {fmtAmount(recvRow.subtotalAmount)}</div>
                    <div>Discount: − {fmtAmount(recvRow.discountAmount ?? 0)}</div>
                    <div>Tax: + {fmtAmount(recvRow.taxAmount ?? 0)}</div>
                  </div>
                )}
                <Text type="secondary" style={{ fontSize: 12 }}>Total to collect</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>
                  {recvRow.currency} {fmtAmount(recvRow.amount)}
                </Title>
              </div>
            </div>
          </div>
        )}
        <Form form={recvForm} layout="vertical">
          <Form.Item
            name="receivedFrom"
            label="Received From"
            rules={[{ required: true, whitespace: true, message: 'Enter who handed over the cash' }]}
          >
            <Input maxLength={255} autoFocus />
          </Form.Item>
          <Form.Item name="narration" label="Narration">
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <PaymentReceiptPrint open={!!receipt} expense={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
};

export default CashDesk;