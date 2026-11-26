// src/features/cashier/CashDesk.tsx
//
// Single cashier screen: Cash Sales Receive / Cash Payment tabs, department
// multi-select filter, one unified table. Replaces the separate
// SI Expenses / Purchase Cash Expenses / Payment History pages.

import React, { useEffect, useMemo, useState } from 'react';
import { useCompany } from '@/context/CompanyContext';
import { useCashSalesReceives, useCashSalesReceiveFilters } from './hooks/useCashSalesReceives';
import {
  Button, Card, Col, ConfigProvider, DatePicker, Form, Input, message, Modal, Row, Select,
  Space, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd';
import {
  CheckCircleOutlined, DownloadOutlined, DollarOutlined,
  PrinterOutlined, ReloadOutlined, SearchOutlined, FilePdfOutlined, 
} from '@ant-design/icons';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';
import { formatCurrency } from '@/lib/currencyFormatting';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useCashVouchers } from './hooks/useCashVouchers';
import {
  downloadCashAttachment,
  printCashPaymentVoucherPdf,
  printCashSalesReceiveVoucherPdf,
  useMarkExpensePaid,
  receiveCashSalesInvoice,
  confirmEmployeeCashPayment,
} from './api/cashierApi';
import { confirmCashPayment } from './api/purchaseCashExpenseApi';
import { confirmDmcCashPayment } from './api/dmcApi';
import { ALL_DEPARTMENTS } from './api/cashVoucherAdapters';
import PaymentReceiptPrint from './components/PaymentReceiptPrint';
import {
  isSettled, STATUS_LABEL,
  type CashDirection, type CashStatus, type CashVoucherRow,
} from './types/cashVoucher.types';
import type { SIExpense } from './types/cashier.types';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—');
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const todayStr = () => dayjs().format('YYYY-MM-DD');
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px' };
const ACTION_BTN_STYLE: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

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
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();
  const [direction, setDirection] = useState<CashDirection>('RECEIVE');
  const [departments, setDepartments] = useState<string[]>([]);
  const [paymentTypes, setPaymentTypes] = useState<string[]>([]);
  const [recvDeptIds, setRecvDeptIds] = useState<number[]>([]);
  const [recvClientIds, setRecvClientIds] = useState<number[]>([]);
  const [status, setStatus] = useState<CashStatus | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(() => [dayjs(), dayjs()]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [payRow, setPayRow] = useState<CashVoucherRow | null>(null);
  const [form] = Form.useForm<{ receiverName: string; narration?: string }>();
  const [receipt, setReceipt] = useState<SIExpense | null>(null);

  const [recvRow, setRecvRow] = useState<CashVoucherRow | null>(null);
  const [recvForm] = Form.useForm<{ receivedFrom: string; narration?: string }>();
  const recvMutation = useMutation({ mutationFn: receiveCashSalesInvoice });

  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const queryClient = useQueryClient();
  const {
    payments,
    isLoading: payLoading,
    isFetching: payFetching,
    hasError: payHasError,
    refetch: refetchPayments,
  } = useCashVouchers();
  const recvFilters = useCashSalesReceiveFilters(companyKey);
  const recvQ = useCashSalesReceives(
    {
      companyKey,
      departmentIds: recvDeptIds,
      clientIds: recvClientIds,
      status,
      search: debouncedSearch,
      dateRange: range ? [range[0].format('YYYY-MM-DD'), range[1].format('YYYY-MM-DD')] : null,
      page,
      pageSize,
    },
    direction === 'RECEIVE',
  );
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    setPage(1);
  }, [recvDeptIds, recvClientIds, status, range, debouncedSearch, direction, pageSize]);

  const isLoading = direction === 'RECEIVE' ? recvQ.isLoading : payLoading;
  const isFetching = direction === 'RECEIVE' ? recvQ.isFetching : payFetching;
  const hasError = direction === 'RECEIVE' ? !!recvQ.error : payHasError;
  const refetch = () => (direction === 'RECEIVE' ? recvQ.refetch() : refetchPayments());
  const siPaid = useMarkExpensePaid();

  const peMutation = useMutation({ mutationFn: confirmCashPayment });
  const dmcMutation = useMutation({ mutationFn: confirmDmcCashPayment });
  const empMutation = useMutation({ mutationFn: confirmEmployeeCashPayment });

  const paymentTypeOptions = useMemo(
    () =>
      [...new Set(payments.map((r) => r.voucherType).filter((type) => type.trim().length > 0))]
        .sort((a, b) => a.localeCompare(b))
        .map((type) => ({ value: type, label: type })),
    [payments],
  );

  const paymentFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((r) => {
      if (departments.length && !departments.includes(r.department)) return false;
      if (paymentTypes.length && !paymentTypes.includes(r.voucherType)) return false;
      if (status && r.status !== status) return false;
      if (range) {
        const d = dayjs(r.date);
        if (!d.isValid() || d.isBefore(range[0].startOf('day')) || d.isAfter(range[1].endOf('day'))) return false;
      }
      if (!q) return true;
      return [r.voucherNo, r.party, r.voucherType, r.preparedBy, r.approvedBy]
        .some((v) => (v ?? '').toLowerCase().includes(q));
    });
  }, [payments, departments, paymentTypes, status, range, search]);

  const filtered = direction === 'RECEIVE' ? (recvQ.data?.rows ?? []) : paymentFiltered;
  const entryCount = direction === 'RECEIVE' ? (recvQ.data?.total ?? 0) : paymentFiltered.length;

  const totals = useMemo(() => {
    if (direction === 'RECEIVE') {
      const s = recvQ.data?.summary;
      return {
        total: s?.totalAmount ?? 0,
        settledAmt: s?.receivedAmount ?? 0,
        openAmt: s?.pendingAmount ?? 0,
        settledN: s?.receivedCount ?? 0,
        openN: s?.pendingCount ?? 0,
      };
    }
    const settled = paymentFiltered.filter((r) => isSettled(r.status));
    const open = paymentFiltered.filter((r) => !isSettled(r.status));
    const sum = (rs: CashVoucherRow[]) => rs.reduce((s, r) => s + r.amount, 0);
    return {
      total: sum(paymentFiltered),
      settledAmt: sum(settled),
      openAmt: sum(open),
      settledN: settled.length,
      openN: open.length,
    };
  }, [direction, recvQ.data, paymentFiltered]);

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
    } else if (row.sourceType === 'EMPLOYEE_ADVANCE' || row.sourceType === 'EMPLOYEE_CLAIM') {
      empMutation.mutate({
        kind: row.sourceType === 'EMPLOYEE_ADVANCE' ? 'advance' : 'claim',
        recordId: row.sourceId,
        paymentDate: todayStr(),
        receiverName,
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
      r.voucherNo, fmtDate(r.date), r.voucherType, r.department, fmtAmount(r.amount, r.currency),
      r.party, STATUS_LABEL[r.status], r.preparedBy ?? '', r.approvedBy ?? '',
      ...(direction === 'RECEIVE'
        ? [fmtAmount(r.discountAmount ?? 0, r.currency), fmtAmount(r.taxAmount ?? 0, r.currency)]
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

  const isRecv = direction === 'RECEIVE';
  const ellipsisCell = (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>;

  const receiveBreakdownCols: ColumnsType<CashVoucherRow> = isRecv
    ? [
        {
          title: 'Discount', dataIndex: 'discountAmount', width: 140, align: 'right',
          render: (v: number | null, r: CashVoucherRow) => v == null ? '—' : (
            <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
              {fmtAmount(v, r.currency)}
            </Text>
          ),
        },
        {
          title: 'Tax', dataIndex: 'taxAmount', width: 140, align: 'right',
          render: (v: number | null, r: CashVoucherRow) => v == null ? '—' : (
            <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
              {fmtAmount(v, r.currency)}
            </Text>
          ),
        },
      ]
    : [];

  const columns: ColumnsType<CashVoucherRow> = [
    {
      title: 'Sales Invoice No.', dataIndex: 'voucherNo', width: 90, fixed: 'left',
      sorter: (a, b) => a.voucherNo.localeCompare(b.voucherNo),
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Date', dataIndex: 'date', width: 70, align: 'center',
      sorter: (a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime(),
      render: (v: string) => fmtDate(v),
    },
    ...(!isRecv
      ? [{
          title: 'Type',
          dataIndex: 'voucherType',
          width: 50,
          render: (v: string) => <Tag style={TAG_STYLE}>{v}</Tag>,
        } as ColumnsType<CashVoucherRow>[number]]
      : []),
    ...(isRecv
      ? [{
          title: 'Department',
          dataIndex: 'department',
          width: 140,
          ellipsis: { showTitle: false },
          render: ellipsisCell,
        } as ColumnsType<CashVoucherRow>[number]]
      : []),
    ...receiveBreakdownCols,
    {
      title: isRecv ? 'Total' : 'Amount', dataIndex: 'amount', width: 135, align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (v: number, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {fmtAmount(v, r.currency)}
        </Text>
      ),
    },
    {
      title: isRecv ? 'Client' : 'Client / Supplier / Expense / Ledger',
      dataIndex: 'party', width: isRecv ? 240 : 260,
      ellipsis: { showTitle: false }, render: ellipsisCell,
    },
    ...(!isRecv
      ? [{
          title: 'Attachment',
          key: 'attachment',
          width: 90,
          align: 'center',
          render: (_: unknown, r: CashVoucherRow) => {
            const files = r.attachments ?? [];
            if (!files.length) return '-';
            return (
              <Space size={2}>
                {files.map((file) => (
                  <Tooltip key={file.documentKey} title={file.fileName}>
                    <Button
                      type="text"
                      size="small"
                      style={ACTION_BTN_STYLE}
                      icon={<DownloadOutlined />}
                      onClick={async () => {
                        try {
                          await downloadCashAttachment(file.documentKey, file.fileName);
                        } catch {
                          message.error('Failed to download attachment');
                        }
                      }}
                    />
                  </Tooltip>
                ))}
              </Space>
            );
          },
        } as ColumnsType<CashVoucherRow>[number]]
      : []),
    {
      title: 'Status', dataIndex: 'status', width: 105, align: 'center',
      render: (s: CashStatus) => (
        <Tag color={isSettled(s) ? 'green' : 'red'} style={{ ...TAG_STYLE, fontWeight: 500 }}>
          {STATUS_LABEL[s]}
        </Tag>
      ),
    },
    {
      title: 'Action', key: 'action', width: isRecv ? 130 : 150, align: 'center', fixed: 'right',
      render: (_, r) => {
        let main: React.ReactNode;
        if (isSettled(r.status)) {
          main = (
            <Tooltip
              title={r.direction === 'PAYMENT' ? 'Print cash payment voucher' : 'Print cash sales receipt voucher'}
            >
              <Button
                type="text"
                size="small"
                style={ACTION_BTN_STYLE}
                icon={<PrinterOutlined />}
                onClick={() => printVoucher(r)}
              />
            </Tooltip>
          );
        } else if (r.direction === 'RECEIVE') {
          main = (
            <Button
              size="small"
              type="primary"
              style={ACTION_BTN_STYLE}
              icon={<CheckCircleOutlined />}
              loading={busyKey === r.key}
              onClick={() => openReceive(r)}
            >
              Received
            </Button>
          );
        } else {
          main = (
            <Button
              size="small"
              type="primary"
              style={ACTION_BTN_STYLE}
              icon={<DollarOutlined />}
              loading={busyKey === r.key}
              onClick={() => openPay(r)}
            >
              Cash Paid
            </Button>
          );
        }

        return (
          <Space size={2}>
            {r.direction === 'RECEIVE' && (
              <Tooltip title="Print sales invoice (PDF)">
                <Button
                  type="text"
                  size="small"
                  style={ACTION_BTN_STYLE}
                  icon={<FilePdfOutlined />}
                  loading={printingId === r.sourceId}
                  onClick={() => printSalesInvoice(Number(r.sourceId), 'SI')}
                />
              </Tooltip>
            )}
            {main}
          </Space>
        );
      },
    },
  ];

  const tableScrollX = isRecv ? 1190 : 1140;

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
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>

      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarGutter={16}
          tabBarStyle={{ margin: 0 }}
          activeKey={direction}
          onChange={(k) => {
            setDirection(k as CashDirection);
            setStatus(null);
            setPage(1);
          }}
          style={{ padding: '0 10px' }}
          items={[
            { key: 'RECEIVE', label: `Cash Sales Receive${direction === 'RECEIVE' ? ` (${recvQ.data?.total ?? 0})` : ''}` },
            { key: 'PAYMENT', label: `Cash Payment (${payments.length})` },
          ]}
        />
      </Card>

      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi('Total Amount', fmtAmount(totals.total), '#1677ff')}
        {kpi('Entries', entryCount, '#722ed1')}
        {kpi(`${openWord} (${totals.openN})`, fmtAmount(totals.openAmt), '#f5222d')}
        {kpi(`${settledWord} (${totals.settledN})`, fmtAmount(totals.settledAmt), '#52c41a')}
      </Row>

      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <Space wrap={false} size={6} style={{ width: 'max-content', minWidth: '100%' }}>
            {direction === 'RECEIVE' ? (
              <>
                <Select
                  size="small"
                  mode="multiple"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  maxTagCount="responsive"
                  placeholder="Department (all)"
                  loading={recvFilters.isLoading}
                  value={recvDeptIds}
                  onChange={setRecvDeptIds}
                  style={{ width: 200, marginRight: 6 }}
                  options={(recvFilters.data?.departments ?? []).map((d) => ({
                    value: d.id,
                    label: `${d.name} (${d.count})`,
                  }))}
                />
                <Select
                  size="small"
                  mode="multiple"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  maxTagCount="responsive"
                  placeholder="Client (all)"
                  loading={recvFilters.isLoading}
                  value={recvClientIds}
                  onChange={setRecvClientIds}
                  style={{ width: 220 }}
                  options={(recvFilters.data?.clients ?? []).map((c) => ({
                    value: c.id,
                    label: `${c.name} (${c.count})`,
                  }))}
                />
              </>
            ) : (
              <>
                <Select
                  size="small"
                  mode="multiple"
                  allowClear
                  maxTagCount="responsive"
                  placeholder="Department (all)"
                  value={departments}
                  onChange={setDepartments}
                  style={{ width: 200 }}
                  options={ALL_DEPARTMENTS.map((d) => ({ value: d, label: d }))}
                />
                <Select
                  size="small"
                  mode="multiple"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  maxTagCount="responsive"
                  placeholder="Type (all)"
                  value={paymentTypes}
                  onChange={setPaymentTypes}
                  style={{ width: 170 }}
                  options={paymentTypeOptions}
                />
              </>
            )}
            <Select
              size="small"
              allowClear
              placeholder="Status"
              value={status}
              onChange={(v) => setStatus(v ?? null)}
              style={{ width: 120 }}
              options={STATUS_OPTIONS[direction]}
            />
            <RangePicker
              size="small"
              value={range}
              onChange={(v) => setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)}
              format="DD-MMM-YYYY"
              style={{ width: 220 }}
            />
            <Input
              size="small"
              placeholder={direction === 'RECEIVE' ? 'Invoice no or client…' : 'Voucher no, party, user…'}
              prefix={<SearchOutlined />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              style={{ width: 200 }}
            />
            <Button size="small" icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
              Refresh
            </Button>
            {/* <Button
              size="small"
              icon={<DownloadOutlined />}
              onClick={exportCsv}
              disabled={!filtered.length}
            >
              {direction === 'RECEIVE' ? 'Export page CSV' : 'Export CSV'}
            </Button> */}
          </Space>
        </div>
      </Card>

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
          <Table<CashVoucherRow>
            columns={columns}
            dataSource={filtered}
            rowKey="key"
            loading={isLoading}
            size="small"
            scroll={{ x: tableScrollX }}
            pagination={
              direction === 'RECEIVE'
                ? {
                    current: page,
                    pageSize,
                    total: recvQ.data?.total ?? 0,
                    size: 'small',
                    showSizeChanger: true,
                    showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
                    onChange: (p, ps) => {
                      setPage(p);
                      if (ps !== pageSize) setPageSize(ps);
                    },
                  }
                : { pageSize: 20, size: 'small', showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}` }
            }
            locale={{
              emptyText: hasError
                ? 'Some sources failed to load. Try Refresh.'
                : direction === 'RECEIVE'
                  ? 'No cash receipts found'
                  : 'No cash payments found',
            }}
          />
        </ConfigProvider>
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
        destroyOnHidden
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
                  {fmtAmount(payRow.amount, payRow.currency)}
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
        destroyOnHidden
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
                    <div>Subtotal: {fmtAmount(recvRow.subtotalAmount, recvRow.currency)}</div>
                    <div>Discount: − {fmtAmount(recvRow.discountAmount ?? 0, recvRow.currency)}</div>
                    <div>Tax: + {fmtAmount(recvRow.taxAmount ?? 0, recvRow.currency)}</div>
                  </div>
                )}
                <Text type="secondary" style={{ fontSize: 12 }}>Total to collect</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>
                  {fmtAmount(recvRow.amount, recvRow.currency)}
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