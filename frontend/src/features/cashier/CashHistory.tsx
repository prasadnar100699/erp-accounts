// src/features/cashier/CashHistory.tsx
//
// Read-only history of settled cash transactions with separate tabs for
// Cash Received (matching Cash Desk layout/columns) and Cash Paid.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  ConfigProvider,
  DatePicker,
  Input,
  message,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  DownloadOutlined,
  EyeOutlined,
  FilePdfOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useCompany } from '@/context/CompanyContext';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  printCashPaymentVoucherPdf,
  printCashSalesReceiveVoucherPdf,
  usePaymentHistory,
} from './api/cashierApi';
import { ALL_DEPARTMENTS, DEPARTMENT_BY_SOURCE } from './api/cashVoucherAdapters';
import { useCashSalesReceiveFilters, useCashSalesReceives } from './hooks/useCashSalesReceives';
import {
  SOURCE_LABEL,
  STATUS_LABEL,
  type CashSourceType,
  type CashStatus,
  type CashVoucherRow,
} from './types/cashVoucher.types';
import { CashTransactionDetailModal } from './components/CashTransactionDetailModal';
import { ImportationCashDetailModal } from './components/ImportationCashDetailModal';
import type { PaymentHistoryRecord } from './types/cashier.types';

const { Text } = Typography;
const { RangePicker } = DatePicker;

const fmtDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—';
const fmtDateTime = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY HH:mm') : '—';
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });

const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
};
const ACTION_BTN_STYLE: React.CSSProperties = {
  height: 22,
  padding: '0 8px',
  fontSize: 12,
};

const departmentOf = (r: PaymentHistoryRecord) =>
  DEPARTMENT_BY_SOURCE[r.expenseType as CashSourceType] ?? '—';
const typeLabel = (r: PaymentHistoryRecord) =>
  SOURCE_LABEL[r.expenseType as CashSourceType] ?? (r.expenseType || '—');

type HistoryTab = 'IN' | 'OUT';

const cashTransactionIdOf = (row: CashVoucherRow): number | null => {
  const id = Number(
    (row.raw as { cashTransactionId?: unknown } | null)?.cashTransactionId,
  );
  return Number.isInteger(id) && id > 0 ? id : null;
};

const CashHistory: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();

  const [tab, setTab] = useState<HistoryTab>('IN');

  // View popups
  const [viewTxId, setViewTxId] = useState<number | null>(null);
  const [viewImport, setViewImport] = useState<{
    sourceType: 'PURCHASE_EXPENSE' | 'DMC';
    sourceId: number;
    cashTransactionId: number;
  } | null>(null);

  // Shared filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(() => [
    dayjs(),
    dayjs(),
  ]);

  // Cash Received (Cash Desk style) filters & pagination
  const [recvDepartmentIds, setRecvDepartmentIds] = useState<number[]>([]);
  const [recvClientIds, setRecvClientIds] = useState<number[]>([]);
  const [recvPage, setRecvPage] = useState(1);
  const [recvPageSize, setRecvPageSize] = useState(20);

  // Cash Paid filters & pagination
  const [paidDepartments, setPaidDepartments] = useState<string[]>([]);
  const [paidTypes, setPaidTypes] = useState<string[]>([]);
  const [cashier, setCashier] = useState<string | null>(null);
  const [paidPage, setPaidPage] = useState(1);
  const [paidPageSize, setPaidPageSize] = useState(20);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setRecvPage(1);
  }, [recvDepartmentIds, recvClientIds, range, debouncedSearch, recvPageSize]);

  useEffect(() => {
    setPaidPage(1);
  }, [paidDepartments, paidTypes, cashier, range, debouncedSearch, paidPageSize]);

  const dateRangeStr = useMemo(
    () =>
      range
        ? ([range[0].format('YYYY-MM-DD'), range[1].format('YYYY-MM-DD')] as [
            string,
            string,
          ])
        : null,
    [range],
  );

  // ── Cash Received Query (mirrors CashDesk, locked to RECEIVED) ───────────
  const recvFilters = useCashSalesReceiveFilters(companyKey);
  const recvQ = useCashSalesReceives({
    companyKey,
    departmentIds: recvDepartmentIds,
    clientIds: recvClientIds,
    status: 'RECEIVED',
    search: debouncedSearch,
    dateRange: dateRangeStr,
    page: recvPage,
    pageSize: recvPageSize,
  });
  const receivedRows = recvQ.data?.rows ?? [];
  const recvSummary = recvQ.data?.summary;

  // ── Cash Paid Query (from cash_transactions history) ─────────────────────
  const historyFilters = useMemo(
    () => ({
      search: debouncedSearch,
      dateRange: dateRangeStr,
    }),
    [debouncedSearch, dateRangeStr],
  );
  const historyQ = usePaymentHistory(historyFilters);
  const allHistory = historyQ.data ?? [];

  const paidHistoryAll = useMemo(
    () => allHistory.filter((h) => h.direction === 'OUT'),
    [allHistory],
  );

  const cashierOptions = useMemo(
    () =>
      Array.from(new Set(paidHistoryAll.map((h) => h.cashier).filter(Boolean))).map(
        (c) => ({ value: c, label: c }),
      ),
    [paidHistoryAll],
  );

  const filteredPaid = useMemo(
    () =>
      paidHistoryAll.filter((h) => {
        if (paidDepartments.length && !paidDepartments.includes(departmentOf(h)))
          return false;
        if (paidTypes.length && !paidTypes.includes(h.expenseType)) return false;
        if (cashier && h.cashier !== cashier) return false;
        return true;
      }),
    [paidHistoryAll, paidDepartments, paidTypes, cashier],
  );

  // ── Totals across Received & Paid ────────────────────────────────────────
  const totals = useMemo(() => {
    const received =
      recvSummary?.receivedAmount ??
      allHistory
        .filter((h) => h.direction === 'IN')
        .reduce((sum, h) => sum + h.amount, 0);
    const paid = filteredPaid.reduce((sum, h) => sum + h.amount, 0);
    return {
      received,
      receivedCount: recvQ.data?.total ?? recvSummary?.receivedCount ?? 0,
      paid,
      paidCount: filteredPaid.length,
      net: received - paid,
    };
  }, [recvSummary, recvQ.data?.total, allHistory, filteredPaid]);

  // ── Voucher Print Handlers ───────────────────────────────────────────────
  const printReceivedVoucher = async (row: CashVoucherRow) => {
    const cashTransactionId = cashTransactionIdOf(row);
    if (cashTransactionId == null) {
      message.warning('No cash transaction for this row');
      return;
    }

    try {
      await printCashSalesReceiveVoucherPdf(cashTransactionId);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : 'Failed to print cash sales receipt voucher',
      );
    }
  };

  const printPaidVoucher = async (record: PaymentHistoryRecord) => {
    try {
      await printCashPaymentVoucherPdf(record.id);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : 'Failed to print cash payment voucher',
      );
    }
  };

  // ── View Handlers ────────────────────────────────────────────────────────
  const viewReceived = (row: CashVoucherRow) => {
    const id = cashTransactionIdOf(row);
    if (id == null) {
      message.warning('No cash transaction for this row');
      return;
    }
    setViewTxId(id);
  };

  const viewPaid = (record: PaymentHistoryRecord) => {
    const type = record.expenseType;
    if (type === 'PURCHASE_EXPENSE' || type === 'DMC') {
      setViewImport({
        sourceType: type,
        sourceId: record.sourceId,
        cashTransactionId: record.id,
      });
      return;
    }
    setViewTxId(record.id);
  };

  // ── CSV Export (adapts to active tab) ────────────────────────────────────
  const exportCsv = () => {
    let head: string[];
    let body: string[][];

    if (tab === 'IN') {
      head = [
        'Sales Invoice No.',
        'Date',
        'Department',
        'Discount',
        'Tax',
        'Total',
        'Client',
        'Status',
      ];
      body = receivedRows.map((r) => [
        r.voucherNo,
        fmtDate(r.date),
        r.department || '—',
        r.discountAmount == null ? '—' : fmtAmount(r.discountAmount, r.currency),
        r.taxAmount == null ? '—' : fmtAmount(r.taxAmount, r.currency),
        fmtAmount(r.amount, r.currency),
        r.party || '—',
        STATUS_LABEL[r.status],
      ]);
    } else {
      head = [
        'Receipt No',
        'Date',
        'Type',
        'Department',
        'Reference',
        'Supplier / Party',
        'Amount',
        'Cashier',
        'Remarks',
      ];
      body = filteredPaid.map((h) => [
        h.receiptNo,
        fmtDateTime(h.paidDate),
        typeLabel(h),
        departmentOf(h),
        h.expenseNo,
        h.client,
        fmtAmount(h.amount),
        h.cashier,
        h.remarks ?? '',
      ]);
    }

    const csv = [head, ...body]
      .map((line) =>
        line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','),
      )
      .join('\n');
    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash-${tab === 'IN' ? 'received' : 'paid'}-history-${dayjs().format('YYYY-MM-DD')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Cash Received Columns (identical to CashDesk) ────────────────────────
  const receivedColumns: ColumnsType<CashVoucherRow> = [
    {
      title: 'Sales Invoice No.',
      dataIndex: 'voucherNo',
      width: 150,
      fixed: 'left',
      sorter: (a, b) => a.voucherNo.localeCompare(b.voucherNo),
      render: (value: string) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {value}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      width: 110,
      align: 'center',
      sorter: (a, b) =>
        new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime(),
      render: fmtDate,
    },
    {
      title: 'Department',
      dataIndex: 'department',
      width: 140,
      ellipsis: { showTitle: false },
      render: (value: string) => <Tooltip title={value}>{value || '—'}</Tooltip>,
    },
    {
      title: 'Discount',
      dataIndex: 'discountAmount',
      width: 130,
      align: 'right',
      render: (value: number | null, row) =>
        value == null ? (
          '—'
        ) : (
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {fmtAmount(value, row.currency)}
          </Text>
        ),
    },
    {
      title: 'Tax',
      dataIndex: 'taxAmount',
      width: 130,
      align: 'right',
      render: (value: number | null, row) =>
        value == null ? (
          '—'
        ) : (
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {fmtAmount(value, row.currency)}
          </Text>
        ),
    },
    {
      title: 'Total',
      dataIndex: 'amount',
      width: 145,
      align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (value: number, row) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {fmtAmount(value, row.currency)}
        </Text>
      ),
    },
    {
      title: 'Client',
      dataIndex: 'party',
      width: 240,
      ellipsis: { showTitle: false },
      render: (value: string) => <Tooltip title={value}>{value || '—'}</Tooltip>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 115,
      align: 'center',
      render: (value: CashStatus) => (
        <Tag color="green" style={{ ...TAG_STYLE, fontWeight: 500 }}>
          {STATUS_LABEL[value] ?? 'Received'}
        </Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      width: 120,
      align: 'center',
      fixed: 'right',
      render: (_, row) => (
        <Space size={2}>
          <Tooltip title="View details">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<EyeOutlined />}
              onClick={() => viewReceived(row)}
            />
          </Tooltip>
          <Tooltip title="Print sales invoice (PDF)">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<FilePdfOutlined />}
              loading={printingId === row.sourceId}
              onClick={() => printSalesInvoice(Number(row.sourceId), 'SI')}
            />
          </Tooltip>
          <Tooltip title="Print cash sales receipt voucher">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<PrinterOutlined />}
              onClick={() => printReceivedVoucher(row)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  // ── Cash Paid Columns ────────────────────────────────────────────────────
  const paidColumns: ColumnsType<PaymentHistoryRecord> = [
    {
      title: 'Receipt No',
      dataIndex: 'receiptNo',
      width: 130,
      fixed: 'left',
      render: (v: string) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {v}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'paidDate',
      width: 165,
      sorter: (a, b) =>
        new Date(a.paidDate || 0).getTime() - new Date(b.paidDate || 0).getTime(),
      render: (v: string) => fmtDateTime(v),
    },
    {
      title: 'Type',
      key: 'type',
      width: 150,
      render: (_, r) => <Tag style={TAG_STYLE}>{typeLabel(r)}</Tag>,
    },
    {
      title: 'Department',
      key: 'dept',
      width: 120,
      render: (_, r) => departmentOf(r),
    },
    {
      title: 'Reference',
      dataIndex: 'expenseNo',
      width: 140,
      ellipsis: true,
      render: (v: string) => (
        <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{v || '—'}</Text>
      ),
    },
    {
      title: 'Client / Supplier / Ledger',
      dataIndex: 'client',
      width: 220,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      width: 140,
      align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (v: number) => (
        <Text
          strong
          style={{ fontFamily: 'monospace', fontSize: 12, color: '#cf1322' }}
        >
          − {fmtAmount(v)}
        </Text>
      ),
    },
    {
      title: 'Cashier',
      dataIndex: 'cashier',
      width: 150,
      render: (v: string) => v || '—',
    },
    {
      title: 'Remarks',
      dataIndex: 'remarks',
      width: 200,
      ellipsis: { showTitle: false },
      render: (v: string | null) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Action',
      key: 'action',
      width: 90,
      align: 'center',
      fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title="View details">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<EyeOutlined />}
              onClick={() => viewPaid(r)}
            />
          </Tooltip>
          <Tooltip title="Print cash payment voucher">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<PrinterOutlined />}
              onClick={() => printPaidVoucher(r)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} md={6}>
      <Card
        size="small"
        style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }}
        styles={{ body: { padding: '8px 12px' } }}
      >
        <Text type="secondary" style={{ fontSize: 12 }}>
          {label}
        </Text>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      </Card>
    </Col>
  );

  const isRefreshing = tab === 'IN' ? recvQ.isFetching : historyQ.isFetching;
  const isExportDisabled =
    tab === 'IN' ? receivedRows.length === 0 : filteredPaid.length === 0;

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      {/* Top Tab Bar: Separate Cash Received & Cash Paid tabs */}
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: 0 } }}
      >
        <Tabs
          size="small"
          tabBarGutter={16}
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey={tab}
          onChange={(k) => setTab(k as HistoryTab)}
          items={[
            {
              key: 'IN',
              label: `Cash Received (${totals.receivedCount})`,
            },
            {
              key: 'OUT',
              label: `Cash Paid (${totals.paidCount})`,
            },
          ]}
        />
      </Card>

      {/* KPI Row */}
      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi(
          tab === 'IN' ? 'Received Entries' : 'Paid Entries',
          tab === 'IN' ? totals.receivedCount : totals.paidCount,
          '#722ed1',
        )}
        {kpi('Total Received', fmtAmount(totals.received), '#52c41a')}
        {kpi('Total Paid', fmtAmount(totals.paid), '#f5222d')}
        {kpi('Net Cash', fmtAmount(totals.net), '#1677ff')}
      </Row>

      {/* Filter Bar (tailored per tab) */}
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <Space
            wrap={false}
            size={6}
            style={{ width: 'max-content', minWidth: '100%' }}
          >
            {tab === 'IN' ? (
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
                  value={recvDepartmentIds}
                  onChange={setRecvDepartmentIds}
                  style={{ width: 200 }}
                  options={(recvFilters.data?.departments ?? []).map(
                    (department) => ({
                      value: department.id,
                      label: `${department.name} (${department.count})`,
                    }),
                  )}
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
                  options={(recvFilters.data?.clients ?? []).map((client) => ({
                    value: client.id,
                    label: `${client.name} (${client.count})`,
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
                  value={paidDepartments}
                  onChange={setPaidDepartments}
                  style={{ width: 190 }}
                  options={ALL_DEPARTMENTS.map((d) => ({ value: d, label: d }))}
                />
                <Select
                  size="small"
                  mode="multiple"
                  allowClear
                  maxTagCount="responsive"
                  placeholder="Type (all)"
                  value={paidTypes}
                  onChange={setPaidTypes}
                  style={{ width: 190 }}
                  options={(Object.keys(SOURCE_LABEL) as CashSourceType[])
                    .filter((k) => k !== 'CASH_SALES_INVOICE')
                    .map((k) => ({ value: k, label: SOURCE_LABEL[k] }))}
                />
                <Select
                  size="small"
                  allowClear
                  showSearch
                  placeholder="Cashier"
                  value={cashier}
                  onChange={(v) => setCashier(v ?? null)}
                  style={{ width: 160 }}
                  options={cashierOptions}
                />
              </>
            )}

            <RangePicker
              size="small"
              value={range}
              onChange={(v) =>
                setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)
              }
              format="DD-MMM-YYYY"
              style={{ width: 220 }}
            />
            <Input
              size="small"
              placeholder={
                tab === 'IN'
                  ? 'Invoice no or client…'
                  : 'Receipt, reference, party…'
              }
              prefix={<SearchOutlined />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              style={{ width: 210 }}
            />
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={() =>
                tab === 'IN' ? recvQ.refetch() : historyQ.refetch()
              }
              loading={isRefreshing}
            >
              Refresh
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              onClick={exportCsv}
              disabled={isExportDisabled}
            >
              Export CSV
            </Button>
          </Space>
        </div>
      </Card>

      {/* Table Card */}
      <Card
        size="small"
        style={{ borderRadius: 8 }}
        styles={{ body: { padding: 0 } }}
      >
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
          {tab === 'IN' ? (
            <Table<CashVoucherRow>
              columns={receivedColumns}
              dataSource={receivedRows}
              rowKey="key"
              loading={recvQ.isLoading}
              size="small"
              scroll={{ x: 1200 }}
              pagination={{
                current: recvPage,
                pageSize: recvPageSize,
                total: recvQ.data?.total ?? 0,
                size: 'small',
                showSizeChanger: true,
                showTotal: (total, rangeValues) =>
                  `${rangeValues[0]}-${rangeValues[1]} of ${total}`,
                onChange: (nextPage, nextPageSize) => {
                  setRecvPage(nextPage);
                  if (nextPageSize !== recvPageSize)
                    setRecvPageSize(nextPageSize);
                },
              }}
              locale={{
                emptyText: recvQ.error
                  ? 'Cash received history failed to load. Try Refresh.'
                  : 'No received cash sales found',
              }}
            />
          ) : (
            <Table<PaymentHistoryRecord>
              columns={paidColumns}
              dataSource={filteredPaid}
              rowKey="id"
              loading={historyQ.isLoading}
              size="small"
              scroll={{ x: 1400 }}
              pagination={{
                current: paidPage,
                pageSize: paidPageSize,
                total: filteredPaid.length,
                size: 'small',
                showSizeChanger: true,
                showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
                onChange: (nextPage, nextPageSize) => {
                  setPaidPage(nextPage);
                  if (nextPageSize !== paidPageSize)
                    setPaidPageSize(nextPageSize);
                },
              }}
              locale={{ emptyText: 'No cash payments found' }}
            />
          )}
        </ConfigProvider>
      </Card>

      <CashTransactionDetailModal
        cashTransactionId={viewTxId}
        onClose={() => setViewTxId(null)}
      />
      <ImportationCashDetailModal
        open={!!viewImport}
        sourceType={viewImport?.sourceType ?? null}
        sourceId={viewImport?.sourceId ?? null}
        cashTransactionId={viewImport?.cashTransactionId ?? null}
        onClose={() => setViewImport(null)}
      />
    </div>
  );
};

export default CashHistory;