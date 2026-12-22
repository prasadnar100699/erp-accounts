import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// frontend/src/features/ap/PurchaseInvoices.tsx
//
// All purchase invoices of all suppliers on one page (replaces Suppliers +
// Supplier Detail). Layout/theme mirrors the Cashier module.

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  DollarOutlined,
  DownloadOutlined,
  EyeOutlined,
  ReloadOutlined,
  SearchOutlined,
  ClearOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import { PaymentProgressBadge } from '@/components/ap/PaymentStatusBadges';
import {
  CASHIER_API_DATE_FORMAT,
  CASHIER_DISPLAY_DATE_FORMAT,
} from '../cashier/components/CashierDateRangeFilter';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';
import AddPaymentModal from './AddPaymentModal';
import {
  fetchPurchaseInvoices,
  usePurchaseInvoiceFilters,
  usePurchaseInvoices,
  type PostingStatus,
  type PurchaseInvoiceParams,
  type PurchaseInvoiceRow,
} from './api/purchaseInvoicesApi';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

// ─── Shared cashier-style helpers ───────────────────────────────────────────

const fmtDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format(CASHIER_DISPLAY_DATE_FORMAT) : '—';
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

// ─── Status config ──────────────────────────────────────────────────────────

const PAYMENT_STATUS_OPTIONS = [
  { value: 'READY_FOR_PAYMENT', label: 'Unpaid (Ready)' },
  { value: 'PAYMENT_CREATED', label: 'Voucher Created' },
  { value: 'BANK_SLIP_CREATED', label: 'Slip Ready' },
  { value: 'OVP_SENT', label: 'Sent to Bank' },
  { value: 'IN_PROCESS', label: 'In Process' },
  { value: 'PAID', label: 'Paid' },
  { value: 'REJECTED_FROM_BANK', label: 'Rejected' },
];

const POSTING_OPTIONS = [
  { value: 'POSTED', label: 'Posted' },
  { value: 'NOT_POSTED', label: 'Not Posted' },
];

/** payment_status values that mean a voucher already exists. */
const NON_PAYABLE = [
  'PAYMENT_CREATED',
  'BANK_SLIP_CREATED',
  'BANK_SLIP_GENERATED',
  'OVP_SENT',
  'IN_PROCESS',
  'PAID',
  'REJECTED_FROM_BANK',
];

const canCreateVoucher = (r: PurchaseInvoiceRow) =>
  r.approvalStatus === 'APPROVED' && !NON_PAYABLE.includes(r.paymentStatus);

// ─── Component ──────────────────────────────────────────────────────────────

const PurchaseInvoices: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const [searchParams] = useSearchParams();

  // Filters (supplier can be pre-selected via ?supplier=ID, used by old links)
  const [supplierIds, setSupplierIds] = useState<number[]>(() => {
    const s = Number(searchParams.get('supplier'));
    return Number.isFinite(s) && s > 0 ? [s] : [];
  });
  const [category, setCategory] = useState<PurchaseInvoiceParams['category']>('all');
  const [postingStatus, setPostingStatus] = useState<PostingStatus | null>(null);
  const [paymentStatuses, setPaymentStatuses] = useState<string[]>([]);
  const [dateRange, setDateRange] = useState<[string, string] | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Popups
  const [showPopup, setShowPopup] = useState(false);
  const [popupLoading, setPopupLoading] = useState(false);
  const [popupError, setPopupError] = useState<string | null>(null);
  const [popupData, setPopupData] = useState<any>(null);
  const [voucherRow, setVoucherRow] = useState<PurchaseInvoiceRow | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [
    supplierIds,
    category,
    postingStatus,
    paymentStatuses,
    dateRange,
    debouncedSearch,
    pageSize,
  ]);

  const params: PurchaseInvoiceParams = {
    companyKey,
    supplierIds,
    category,
    postingStatus,
    paymentStatuses,
    search: debouncedSearch,
    dateRange,
    page,
    pageSize,
  };

  const filtersQ = usePurchaseInvoiceFilters(companyKey);
  const q = usePurchaseInvoices(params);
  const rows = q.data?.rows ?? [];
  const summary = q.data?.summary;
  type AmountKey = 'totalAmount' | 'notPostedAmount' | 'unpaidAmount' | 'paidAmount';
  // One line per currency - amounts are never added across currencies.
  const money = (key: AmountKey): React.ReactNode => {
    const list = (summary?.byCurrency ?? []).filter((c) => c[key] !== 0 || (summary?.byCurrency.length ?? 0) === 1);
    if (!list.length) return fmtAmount(0);
    return list.map((c) => (
      <div key={c.currency} style={{ fontSize: list.length > 1 ? 13 : 16, lineHeight: 1.35 }}>
        {fmtAmount(c[key], c.currency)}
      </div>
    ));
  };

  const hasActiveFilters =
    supplierIds.length > 0 ||
    category !== 'all' ||
    !!postingStatus ||
    paymentStatuses.length > 0 ||
    !!dateRange ||
    !!search;

  const resetFilters = () => {
    setSupplierIds([]);
    setCategory('all');
    setPostingStatus(null);
    setPaymentStatuses([]);
    setDateRange(null);
    setSearch('');
  };

  // ─── View invoice (same payload shaping as the old SupplierDetail page) ───
  const handleView = async (row: PurchaseInvoiceRow) => {
    setShowPopup(true);
    setPopupLoading(true);
    setPopupError(null);
    try {
      const res = await api.get(`/invoice/${row.id}/details`);
      const d = res.data;
      const amounts = d.amounts || {};
      setPopupData({
        ...d,
        invoice: {
          ...d.invoice,
          invoice_number: d.invoice.invoice_number || row.invoiceNumber,
          bank_key: d.invoice.bank_key || d.bank_key || '',
          shipment_status: d.invoice.shipment_status || '',
          linked_document: d.invoice.linked_document ?? false,
          payment_type: d.invoice.payment_type,
          against_type: d.invoice.against_type,
          license_number: d.invoice.license_number,
          order_for: d.invoice.order_for,
          payment_terms: d.invoice.payment_terms,
          remark: d.invoice.remark,
        },
        supplier: d.supplier || null,
        amounts: {
          ...amounts,
          gross_amount: amounts.gross_amount ?? 0,
          tax_amount: amounts.credit_amount ?? 0,
          other_charges: amounts.partial_paid_amount ?? 0,
          total_amount: amounts.total_amount ?? 0,
        },
        products: d.products || [],
      });
    } catch (err: any) {
      setPopupError(err?.response?.data?.detail || 'Failed to load invoice details');
    } finally {
      setPopupLoading(false);
    }
  };

  // ─── CSV export (all rows matching the filters, not just the page) ────────
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = await fetchPurchaseInvoices({ ...params, page: 1, pageSize: 5000 });
      const head = [
        'PFI No.', 'Commercial Invoice No.', 'Date', 'Supplier', 'Category',
        'Currency', 'Total CI Amount', 'Current Request', 'Paid',
        'Posting', 'Payment', 'Bank',
      ];
      const body = all.rows.map((r) => [
        r.proformaInvoiceNumber ?? '',
        r.invoiceNumber,
        fmtDate(r.invoiceDate),
        r.supplierName,
        r.supplierCategory,
        r.currency,
        r.commercialInvoiceAmount,
        r.currentRequestAmount,
        r.paidAmount,
        r.postingStatus === 'POSTED' ? 'Posted' : 'Not Posted',
        r.paymentStatus,
        [r.bankName, r.bankBranchName, r.bankAccountNumber].filter(Boolean).join(' | '),
      ]);
      const csv = [head, ...body]
        .map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `purchase-invoices-${todayYmd()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      message.error('Failed to export purchase invoices');
    } finally {
      setExporting(false);
    }
  };

  // ─── Columns ──────────────────────────────────────────────────────────────
  const columns: ColumnsType<PurchaseInvoiceRow> = [
    {
      title: 'PFI No.',
      dataIndex: 'proformaInvoiceNumber',
      width: 145,
      fixed: 'left',
      render: (v: string | null) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {v || '—'}
        </Text>
      ),
    },
    {
      title: 'Commercial Invoice No.',
      dataIndex: 'invoiceNumber',
      width: 175,
      render: (v: string, r) => (
        <a onClick={() => handleView(r)}>
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12, color: '#1d4ed8' }}>
            {v}
          </Text>
        </a>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'invoiceDate',
      width: 105,
      align: 'center',
      render: fmtDate,
    },
    {
      title: 'Supplier',
      dataIndex: 'supplierName',
      width: 230,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Category',
      dataIndex: 'supplierCategory',
      width: 115,
      align: 'center',
      render: (v: string) => (
        <Tag color={v === 'INTERNATIONAL' ? 'orange' : 'blue'} style={{ ...TAG_STYLE, fontWeight: 500 }}>
          {v === 'INTERNATIONAL' ? 'International' : 'Domestic'}
        </Tag>
      ),
    },
    {
      title: 'CCY',
      dataIndex: 'currency',
      width: 70,
      align: 'center',
      render: (v: string) => <Tag style={TAG_STYLE}>{v}</Tag>,
    },
    {
      title: 'Total CI Amount',
      dataIndex: 'commercialInvoiceAmount',
      width: 155,
      align: 'right',
      render: (v: number, r) => (
        <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{fmtAmount(v, r.currency)}</Text>
      ),
    },
    {
      title: 'Paid',
      dataIndex: 'paidAmount',
      width: 130,
      align: 'right',
      render: (v: number, r) => (
        <Text style={{ fontFamily: 'monospace', fontSize: 12, color: '#389e0d' }}>
          {fmtAmount(v, r.currency)}
        </Text>
      ),
    },
    {
      title: 'Current Request',
      dataIndex: 'currentRequestAmount',
      width: 155,
      align: 'right',
      render: (v: number, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {fmtAmount(v, r.currency)}
        </Text>
      ),
    },
    {
      title: 'Posting',
      dataIndex: 'postingStatus',
      width: 105,
      align: 'center',
      render: (v: PostingStatus) => (
        <Tag color={v === 'POSTED' ? 'green' : 'orange'} style={{ ...TAG_STYLE, fontWeight: 500 }}>
          {v === 'POSTED' ? 'Posted' : 'Not Posted'}
        </Tag>
      ),
    },
    {
      title: 'Payment',
      dataIndex: 'paymentStatus',
      width: 185,
      align: 'center',
      render: (v: string) => <PaymentProgressBadge value={v || 'READY_FOR_PAYMENT'} />,
    },
    {
      title: 'Bank',
      dataIndex: 'bankName',
      width: 210,
      ellipsis: { showTitle: false },
      render: (v: string | null, r) => {
        const details = [r.bankBranchName, r.bankAccountNumber].filter(Boolean).join(' • ');
        const label = [v, details].filter(Boolean).join(' — ');
        return <Tooltip title={label}>{label || '—'}</Tooltip>;
      },
    },
    {
      title: 'Action',
      key: 'action',
      width: 130,
      align: 'center',
      fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title="View invoice">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<EyeOutlined />}
              onClick={() => handleView(r)}
            />
          </Tooltip>
          {canCreateVoucher(r) && (
            <Button
              size="small"
              type="primary"
              style={ACTION_BTN_STYLE}
              icon={<DollarOutlined />}
              onClick={() => setVoucherRow(r)}
            >
              Pay
            </Button>
          )}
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

  const today = dayjs(todayYmd());
  const lastMonth = today.subtract(1, 'month');

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      {/* Title */}
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <Title level={5} style={{ margin: 0 }}>Purchase Invoices <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>(approved payment requests)</Text></Title>
      </Card>

      {/* KPIs */}
      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi(`Total Payable (${summary?.totalCount ?? 0})`, money('totalAmount'), '#1677ff')}
        {kpi(`Not Posted (${summary?.notPostedCount ?? 0})`, money('notPostedAmount'), '#fa8c16')}
        {kpi(`Unpaid (${summary?.unpaidCount ?? 0})`, money('unpaidAmount'), '#f5222d')}
        {kpi(`Paid (${summary?.paidCount ?? 0})`, money('paidAmount'), '#52c41a')}
      </Row>

      {/* Filters */}
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <Space wrap={false} size={6} style={{ width: 'max-content', minWidth: '100%' }}>
            <Select
              size="small"
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              placeholder="Supplier (all)"
              loading={filtersQ.isLoading}
              value={supplierIds}
              onChange={setSupplierIds}
              style={{ width: 240 }}
              options={(filtersQ.data?.suppliers ?? []).map((s) => ({
                value: s.id,
                label: `${s.name} (${s.count})`,
              }))}
            />
            <Select
              size="small"
              value={category}
              onChange={setCategory}
              style={{ width: 130 }}
              options={[
                { value: 'all', label: 'All Categories' },
                { value: 'domestic', label: 'Domestic' },
                { value: 'international', label: 'International' },
              ]}
            />
            <Select
              size="small"
              allowClear
              placeholder="Posting status"
              value={postingStatus}
              onChange={(v) => setPostingStatus(v ?? null)}
              style={{ width: 135 }}
              options={POSTING_OPTIONS}
            />
            <Select
              size="small"
              mode="multiple"
              allowClear
              maxTagCount="responsive"
              placeholder="Payment status (all)"
              value={paymentStatuses}
              onChange={setPaymentStatuses}
              style={{ width: 200 }}
              options={PAYMENT_STATUS_OPTIONS}
            />
            <DateRangeFilter
              size="small"
              style={{ width: 240 }}
              format={CASHIER_DISPLAY_DATE_FORMAT}
              placeholder={['Invoice from', 'Invoice to']}
              allowClear
              value={dateRange ? [dayjs(dateRange[0]), dayjs(dateRange[1])] : null}
              presets={[
                { label: 'Today', value: [today, today] },
                { label: 'Last 30 days', value: [today.subtract(29, 'day'), today] },
                { label: 'This month', value: [today.startOf('month'), today.endOf('month')] },
                { label: 'Last month', value: [lastMonth.startOf('month'), lastMonth.endOf('month')] },
                { label: 'This year', value: [today.startOf('year'), today.endOf('year')] },
              ]}
              onChange={(dates) =>
                setDateRange(
                  dates?.[0] && dates?.[1]
                    ? [dates[0].format(CASHIER_API_DATE_FORMAT), dates[1].format(CASHIER_API_DATE_FORMAT)]
                    : null,
                )
              }
            />
            <Input
              size="small"
              placeholder="Invoice no or supplier…"
              prefix={<SearchOutlined />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              style={{ width: 200 }}
            />
            <Button size="small" icon={<ClearOutlined />} onClick={resetFilters} disabled={!hasActiveFilters}>
              Reset
            </Button>
            <Button size="small" icon={<ReloadOutlined />} onClick={() => q.refetch()} loading={q.isFetching}>
              Refresh
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              onClick={exportCsv}
              loading={exporting}
              disabled={!rows.length}
            >
              Export CSV
            </Button>
          </Space>
        </div>
      </Card>

      {/* Table */}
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
          <Table<PurchaseInvoiceRow>
            columns={columns}
            dataSource={rows}
            rowKey="id"
            loading={q.isLoading}
            size="small"
            scroll={{ x: 1750 }}
            pagination={{
              current: page,
              pageSize,
              total: q.data?.total ?? 0,
              size: 'small',
              showSizeChanger: true,
              showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                if (nextSize !== pageSize) setPageSize(nextSize);
              },
            }}
            locale={{
              emptyText: q.error
                ? 'Purchase invoices failed to load. Try Refresh.'
                : 'No purchase invoices found',
            }}
          />
        </ConfigProvider>
      </Card>

      <InvoiceDetailsPopup
        showPopup={showPopup}
        setShowPopup={setShowPopup}
        popupLoading={popupLoading}
        popupError={popupError}
        popupData={popupData}
      />

      {voucherRow && (
        <AddPaymentModal
          open
          onClose={() => setVoucherRow(null)}
          onSuccess={() => q.refetch()}
          paymentData={{
            supplier_id: String(voucherRow.supplierId),
            supplier_key: voucherRow.supplierId,
            supplier_name: voucherRow.supplierName,
            supplier_category: voucherRow.supplierCategory,
            invoice_number: voucherRow.invoiceNumber,
            total_amount: voucherRow.totalAmount,
            proforma_invoice_number: voucherRow.proformaInvoiceNumber ?? undefined,
            commercial_invoice_amount: voucherRow.commercialInvoiceAmount,
            current_request_amount: voucherRow.currentRequestAmount,
            remaining_amount: voucherRow.currentRequestAmount,
            bank_key: voucherRow.bankKey ?? undefined,
            bank_name: voucherRow.bankName ?? undefined,
            ledger_account_id: voucherRow.ledgerAccountId ?? undefined,
            ledger_name: voucherRow.ledgerName ?? undefined,
            ledger_code: voucherRow.ledgerCode ?? undefined,
            bank_mapping_exists: voucherRow.bankMappingExists,
            slip_template_exists: voucherRow.slipTemplateExists,
            currency: voucherRow.currency,
            waiting_id: voucherRow.id,
            payment_waiting_id: voucherRow.id,
          }}
        />
      )}
    </div>
  );
};

export default PurchaseInvoices;
