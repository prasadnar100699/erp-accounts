// frontend/src/features/ap/PurchaseInvoices.tsx
//
// All purchase invoices of all suppliers on one page (replaces Suppliers +
// Supplier Detail). Layout/theme mirrors the Cashier module.

import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Input,
  message,
  Modal,
  Popover,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  PlusOutlined,
  DollarOutlined,
  DownloadOutlined,
  EyeOutlined,
  FilterOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import { PaymentProgressBadge } from '@/components/ap/PaymentStatusBadges';
import { DateRangeFilter, todayDateRange } from '../../components/common/DateRangeFilter';
import {
  CASHIER_API_DATE_FORMAT,
  CASHIER_DISPLAY_DATE_FORMAT,
} from '../cashier/components/CashierDateRangeFilter';
import { ApPageLayout, ROW_COLORS, swatch } from './components/ApPageLayout';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';
import AddPaymentModal from './AddPaymentModal';
import DailyRatesBulkModal from '../fx-revaluation/components/DailyRatesBulkModal';
import {
  fetchPurchaseInvoices,
  usePurchaseInvoiceFilters,
  usePurchaseInvoices,
  type PostingStatus,
  type PurchaseInvoiceParams,
  type PurchaseInvoiceRow,
} from './api/purchaseInvoicesApi';

const { Text } = Typography;

// ─── Shared cashier-style helpers ───────────────────────────────────────────

const fmtDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format(CASHIER_DISPLAY_DATE_FORMAT) : '—';
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const isSpi = (r: PurchaseInvoiceRow) =>
  String(r.againstType ?? '').trim().toUpperCase() === 'SPI';

const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
};
const MONO: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12 };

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

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Categories' },
  { value: 'domestic', label: 'Domestic' },
  { value: 'international', label: 'International' },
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

/**
 * A payment-waiting row can remain PARTIALLY_PAID at invoice level even when
 * this particular request has already been fully settled. In that case the
 * paid amount for this request must be compared with its current request
 * amount; payment_status alone is not sufficient.
 */
const isCurrentRequestPaid = (r: PurchaseInvoiceRow) => {
  const status = String(r.paymentStatus ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (status === 'PAID') return true;

  const requestAmount = Number(r.currentRequestAmount ?? 0);
  const paidAmount = Number(r.paidAmount ?? 0);
  return (
    Number.isFinite(requestAmount) &&
    Number.isFinite(paidAmount) &&
    requestAmount > 0 &&
    paidAmount + 0.009 >= requestAmount
  );
};

const canCreateVoucher = (r: PurchaseInvoiceRow) => {
  const status = String(r.paymentStatus ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  return (
    r.approvalStatus === 'APPROVED' &&
    !NON_PAYABLE.includes(status) &&
    !isCurrentRequestPaid(r)
  );
};

const STATUS_GROUPS = [
  { value: 'unpaid', label: 'Unpaid', statuses: ['READY_FOR_PAYMENT'] },
  { value: 'progress', label: 'In progress',
    statuses: ['PAYMENT_CREATED', 'BANK_SLIP_CREATED', 'OVP_SENT', 'IN_PROCESS', 'PARTIALLY_PAID'] },
  { value: 'paid', label: 'Paid', statuses: ['PAID'] },
  { value: 'rejected', label: 'Rejected', statuses: ['REJECTED_FROM_BANK', 'REJECTED'] },
] as const;

const groupOf = (status?: string) =>
  STATUS_GROUPS.find((g) => (g.statuses as readonly string[]).includes(status || 'READY_FOR_PAYMENT'))?.value;

const FilterField: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <Text type="secondary" style={{ display: 'block', fontSize: 12, marginBottom: 2 }}>
      {label}
    </Text>
    {children}
  </div>
);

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
  const [dateRange, setDateRange] = useState<[string, string] | null>(todayDateRange);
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
  const [fxRow, setFxRow] = useState<PurchaseInvoiceRow | null>(null);
  const viewRequest = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      if (search.trim() !== debouncedSearch) setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search, debouncedSearch]);

  /** Change a filter and go back to page 1 in the same render (one request). */
  const applyFilter = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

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
  const total = q.data?.total ?? 0;

  // If the current page empties (e.g. after creating a voucher), step back.
  useEffect(() => {
    if (!q.isFetching && total > 0 && rows.length === 0 && page > 1) {
      setPage(Math.ceil(total / pageSize));
    }
  }, [q.isFetching, total, rows.length, page, pageSize]);

  const refreshAll = () => {
    q.refetch();
    filtersQ.refetch();
  };

  // ─── Filter state for badge and chips ─────────────────────────────────────
  // ─── Invoice FX rate ──────────────────────────────────────────────────────
  const openDailyRates = (r: PurchaseInvoiceRow) => {
    if (!r.invoiceCreationDate) {
      message.error('This invoice has no creation date, so its FX rate date is unknown.');
      return;
    }
    setFxRow(r);
  };

  const startVoucher = (r: PurchaseInvoiceRow) => {
    if (!r.fxRateMissing) {
      setVoucherRow(r);
      return;
    }
    Modal.confirm({
      title: 'Add the daily FX rate first',
      content: `No ${r.currency} rate for ${fmtDate(r.invoiceCreationDate)}. Add it, then create the voucher.`,
      okText: 'Add daily rate',
      onOk: () => openDailyRates(r),
    });
  };

  const supplierOptions = (filtersQ.data?.suppliers ?? []).map((s) => ({
    value: s.id,
    label: `${s.name} (${s.count})`,
  }));

  const activeGroup = STATUS_GROUPS.find((g) => g.statuses.join() === paymentStatuses.join());

  const chips = [
    ...supplierIds.map((id) => ({
      key: `s-${id}`,
      label: filtersQ.data?.suppliers.find((s) => s.id === id)?.name ?? `Supplier #${id}`,
      remove: () => applyFilter(setSupplierIds)(supplierIds.filter((x) => x !== id)),
    })),
    ...(category !== 'all'
      ? [{
          key: 'category',
          label: CATEGORY_OPTIONS.find((o) => o.value === category)?.label,
          remove: () => applyFilter(setCategory)('all'),
        }]
      : []),
    ...(postingStatus
      ? [{
          key: 'posting',
          label: POSTING_OPTIONS.find((o) => o.value === postingStatus)?.label,
          remove: () => applyFilter(setPostingStatus)(null),
        }]
      : []),
    ...(activeGroup ? [] : paymentStatuses).map((v) => ({
      key: `p-${v}`,
      label: PAYMENT_STATUS_OPTIONS.find((o) => o.value === v)?.label ?? v,
      remove: () => applyFilter(setPaymentStatuses)(paymentStatuses.filter((x) => x !== v)),
    })),
    ...(dateRange && dateRange.join() !== todayDateRange().join()
      ? [{
          key: 'date',
          label: `Invoice date: ${fmtDate(dateRange[0])} – ${fmtDate(dateRange[1])}`,
          remove: () => applyFilter(setDateRange)(todayDateRange()),
        }]
      : []),
  ];

  const hasActiveFilters = chips.length > 0 || paymentStatuses.length > 0 || !!search;

  const resetFilters = () => {
    setSupplierIds([]);
    setCategory('all');
    setPostingStatus(null);
    setPaymentStatuses([]);
    setDateRange(todayDateRange());
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  };

  // ─── View invoice (same payload shaping as the old SupplierDetail page) ───
  const handleView = async (row: PurchaseInvoiceRow) => {
    const requestId = ++viewRequest.current;
    setShowPopup(true);
    setPopupLoading(true);
    setPopupError(null);
    setPopupData(null);
    try {
      const res = await api.get(`/invoice/${row.id}/details`);
      if (requestId !== viewRequest.current) return; // a newer row was opened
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
      if (requestId !== viewRequest.current) return;
      const detail = err?.response?.data?.detail;
      setPopupError(typeof detail === 'string' ? detail : 'Failed to load invoice details');
    } finally {
      if (requestId === viewRequest.current) setPopupLoading(false);
    }
  };

  // ─── CSV export (all rows matching the filters, not just the page) ────────
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = await fetchPurchaseInvoices({ ...params, search: search.trim(), page: 1, pageSize: 5000 });
      const head = [
        'SPI No.', 'Commercial Invoice No.', 'Invoice Date', 'Payment Request Date', 'Invoice Creation Date', 'Supplier', 'Category',
        'Currency', 'Total CI/SPI Amount', 'FX Conversion Rate', 'FX Converted Amount (Local)', 'Current Request', 'Paid',
        'Posting', 'Payment', 'Bank',
      ];
      const body = all.rows.map((r) => [
        r.proformaInvoiceNumber || (isSpi(r) ? r.invoiceNumber : ''),
        isSpi(r) ? '' : r.invoiceNumber ?? '',
        fmtDate(r.invoiceDate),
        fmtDate(r.updatedAt),
        fmtDate(r.invoiceCreationDate),
        r.supplierName,
        r.supplierCategory,
        r.currency,
        r.commercialInvoiceAmount,
        r.invoiceFxRate ?? '',
        r.fxConvertedAmount ?? '',
        r.currentRequestAmount,
        r.paidAmount,
        r.postingStatus === 'POSTED' ? 'Posted' : 'Not Posted',
        r.paymentStatus,
        r.bankName ?? '',
      ]);
      // Stop spreadsheet apps from running text cells as formulas.
      const cell = (v: unknown) => {
        const s = String(v ?? '');
        const safe = typeof v === 'string' && /^[=+\-@]/.test(s) && s !== '—' ? `'${s}` : s;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const csv = [head, ...body].map((line) => line.map(cell).join(',')).join('\n');
      // BOM so Excel reads UTF-8 correctly.
      const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `purchase-invoices-${todayYmd()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      if (all.total > all.rows.length) {
        message.warning(`Exported ${all.rows.length} of ${all.total} invoices. Narrow the filters for the rest.`);
      }
    } catch {
      message.error('Failed to export purchase invoices');
    } finally {
      setExporting(false);
    }
  };

  // ─── Columns ──────────────────────────────────────────────────────────────
  const columns: ColumnsType<PurchaseInvoiceRow> = [
    {
      title: 'SPI No.',
      dataIndex: 'proformaInvoiceNumber',
      width: 145,
      fixed: 'left',
      render: (v: string | null, r) => (
        <Text strong style={MONO}>{(r.proformaInvoiceNumber || (isSpi(r) ? r.invoiceNumber : v)) || '—'}</Text>
      ),
    },
    {
      title: 'CI No.',
      dataIndex: 'invoiceNumber',
      width: 120,
      render: (v: string, r) =>
        isSpi(r) || !v ? '—' : (
          <a onClick={() => handleView(r)}>
            <Text strong style={{ ...MONO, color: '#1d4ed8' }}>{v}</Text>
          </a>
        ),
    },
    { title: 'Invoice Date', dataIndex: 'invoiceDate', width: 105, align: 'center', render: fmtDate },
    {
      title: 'Payment Request Date',
      dataIndex: 'updatedAt',
      width: 155,
      align: 'center',
      render: (v?: string | null) => v ? fmtDate(v) : '—',
    },
    // { title: 'Invoice Creation Date', dataIndex: 'invoiceCreationDate', width: 145, align: 'center', render: fmtDate },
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
      title: 'Total CI/SPI Amount',
      dataIndex: 'commercialInvoiceAmount',
      width: 155,
      align: 'right',
      render: (v: number, r) => <Text style={MONO}>{fmtAmount(v, r.currency)}</Text>,
    },
    {
      title: 'FX Conversion Rate',
      dataIndex: 'invoiceFxRate',
      width: 135,
      align: 'right',
      render: (v: number | null, r) => r.fxRateMissing || v == null
        ? <Tag color="red" style={TAG_STYLE}>Missing</Tag>
        : <Text style={MONO}>{Number(v).toFixed(6)}</Text>,
    },
    {
      title: 'FX Converted Amount (Local)',
      dataIndex: 'fxConvertedAmount',
      width: 175,
      align: 'right',
      render: (v: number | null, r) => v == null
        ? <Text type="secondary">—</Text>
        : <Text strong style={MONO}>{fmtAmount(v, r.localCurrency)}</Text>,
    },
    {
      title: 'Paid',
      dataIndex: 'paidAmount',
      width: 130,
      align: 'right',
      render: (v: number, r) => (
        <Text style={{ ...MONO, color: '#389e0d' }}>{fmtAmount(v, r.currency)}</Text>
      ),
    },
    {
      title: 'Current Request',
      dataIndex: 'currentRequestAmount',
      width: 155,
      align: 'right',
      render: (v: number, r) => <Text strong style={MONO}>{fmtAmount(v, r.currency)}</Text>,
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
      width: 170,
      ellipsis: { showTitle: false },
      render: (v: string | null) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 120,
      align: 'center',
      fixed: 'right',
      render: (_, r) => {
        const payable = canCreateVoucher(r);
        const createLabel = payable
          ? 'Create payment voucher'
          : r.approvalStatus !== 'APPROVED'
            ? 'Invoice not approved'
            : isCurrentRequestPaid(r)
              ? 'Current payment request already paid'
              : r.paymentStatus === 'REJECTED_FROM_BANK'
                ? 'Rejected from bank'
                : 'Voucher already created';
        return (
          <Space size={2}>
            <Tooltip title="View invoice details">
              <Button type="text" shape="circle" size="small" aria-label="View invoice details"
                icon={<EyeOutlined />} style={{ color: '#64748B' }} onClick={() => handleView(r)} />
            </Tooltip>
            {r.fxRateMissing && (
              <Tooltip title="Add daily FX rate">
                <Button type="text" shape="circle" size="small" aria-label="Add daily FX rate"
                  icon={<DollarOutlined />} style={{ color: '#d4380d' }} onClick={() => openDailyRates(r)} />
              </Tooltip>
            )}
            <Tooltip title={createLabel}>
              <Button type="text" shape="circle" size="small" aria-label={createLabel}
                icon={<PlusOutlined />} disabled={!payable}
                style={{ color: payable ? '#1677FF' : '#bfbfbf' }} onClick={() => startVoucher(r)} />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  const filterPanel = (
    <Space direction="vertical" size={8} style={{ width: 'min(280px, 80vw)' }}>
      <FilterField label="Supplier">
        <Select
          mode="multiple"
          allowClear
          showSearch
          optionFilterProp="label"
          maxTagCount="responsive"
          placeholder="All suppliers"
          loading={filtersQ.isLoading}
          value={supplierIds}
          onChange={applyFilter(setSupplierIds)}
          style={{ width: '100%' }}
          options={supplierOptions}
        />
      </FilterField>
      <FilterField label="Category">
        <Select
          value={category}
          onChange={applyFilter(setCategory)}
          style={{ width: '100%' }}
          options={CATEGORY_OPTIONS}
        />
      </FilterField>
      <FilterField label="Posting status">
        <Select
          allowClear
          placeholder="Any"
          value={postingStatus}
          onChange={(v) => applyFilter(setPostingStatus)(v ?? null)}
          style={{ width: '100%' }}
          options={POSTING_OPTIONS}
        />
      </FilterField>
      <FilterField label="Payment status">
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          placeholder="All statuses"
          value={paymentStatuses}
          onChange={applyFilter(setPaymentStatuses)}
          style={{ width: '100%' }}
          options={PAYMENT_STATUS_OPTIONS}
        />
      </FilterField>
    </Space>
  );

  return (
    <>
      <ApPageLayout
        count={total}
        loading={q.isFetching}
        onRefresh={refreshAll}
        search={
          <Input
            size="small"
            placeholder="Search invoice no or supplier"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 190 }}
          />
        }
        actions={
          <Button
            size="small"
            title="Export CSV"
            aria-label="Export CSV"
            icon={<DownloadOutlined />}
            onClick={exportCsv}
            loading={exporting}
            disabled={!rows.length}
          />
        }
        filters={
          <>
          <DateRangeFilter
            size="small"
            style={{ width: 210 }}
            format={CASHIER_DISPLAY_DATE_FORMAT}
            placeholder={['Invoice from', 'Invoice to']}
            allowClear={false}
            value={dateRange ? [dayjs(dateRange[0]), dayjs(dateRange[1])] : null}
            onChange={(dates) =>
              applyFilter(setDateRange)(
                dates?.[0] && dates?.[1]
                  ? [dates[0].format(CASHIER_API_DATE_FORMAT), dates[1].format(CASHIER_API_DATE_FORMAT)]
                  : null,
              )
            }
          />
          <Popover trigger="click" placement="bottomLeft" title="Filters" content={filterPanel}>
            <Badge count={chips.length} size="small">
              <Button size="small" icon={<FilterOutlined />}>Filters</Button>
            </Badge>
          </Popover>
          <Segmented
            size="small"
            value={paymentStatuses.length ? activeGroup?.value ?? '' : 'all'}
            onChange={(v) =>
              applyFilter(setPaymentStatuses)([...(STATUS_GROUPS.find((g) => g.value === v)?.statuses ?? [])])
            }
            options={[
              { value: 'all', label: 'All' },
              ...STATUS_GROUPS.map((g) => ({ value: g.value, label: swatch(ROW_COLORS[g.value], g.label) })),
            ]}
          />
          <Button size="small" onClick={resetFilters} disabled={!hasActiveFilters}>Reset</Button>
          </>
        }
        legend={[
          { icon: <EyeOutlined />, label: 'View invoice details', color: '#64748B' },
          { icon: <PlusOutlined />, label: 'Create payment voucher', color: '#1677FF' },
          { icon: <DollarOutlined />, label: 'Add missing FX rate', color: '#d4380d' },
        ]}
      >
          <Table<PurchaseInvoiceRow>
            columns={columns}
            dataSource={rows}
            rowKey="id"
            rowClassName={(r) => `ap-row-${groupOf(r.paymentStatus)}`}
            loading={q.isLoading}
            size="small"
            scroll={{ x: 2150, y: 'calc(100vh - 290px)' }}
            className="purchase-expense-table"
            pagination={{
              current: page,
              pageSize,
              total,
              size: 'small',
              showSizeChanger: true,
              showTotal: (count, range) => `${range[0]}-${range[1]} of ${count}`,
              onChange: (nextPage, nextSize) => {
                setPage(nextSize !== pageSize ? 1 : nextPage);
                setPageSize(nextSize);
              },
            }}
            locale={{
              emptyText: q.error
                ? 'Purchase invoices failed to load. Try Refresh.'
                : 'No purchase invoices found',
            }}
          />
      </ApPageLayout>

      <InvoiceDetailsPopup
        showPopup={showPopup}
        setShowPopup={setShowPopup}
        popupLoading={popupLoading}
        popupError={popupError}
        popupData={popupData}
      />

      {fxRow && (
        <DailyRatesBulkModal
          open
          companyKey={Number(fxRow.companyKey ?? companyKey ?? 1)}
          initialRateDate={dayjs(fxRow.invoiceCreationDate).format('YYYY-MM-DD')}
          requiredCurrency={fxRow.currency}
          onClose={() => setFxRow(null)}
          onSuccess={refreshAll}
        />
      )}

      {voucherRow && (
        <AddPaymentModal
          open
          onClose={() => setVoucherRow(null)}
          onSuccess={refreshAll}
          paymentData={{
            supplier_id: String(voucherRow.supplierId),
            supplier_key: voucherRow.supplierId,
            supplier_name: voucherRow.supplierName,
            supplier_category: voucherRow.supplierCategory,
            invoice_number: voucherRow.invoiceNumber,
            invoice_creation_date: voucherRow.invoiceCreationDate,
            invoice_fx_rate: voucherRow.invoiceFxRate,
            fx_rate_missing: voucherRow.fxRateMissing,
            company_key: voucherRow.companyKey,
            local_currency: voucherRow.localCurrency,
            against_type: voucherRow.againstType ?? undefined,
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
    </>
  );
};

export default PurchaseInvoices;