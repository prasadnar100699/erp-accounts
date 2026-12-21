import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  ConfigProvider,
  Input,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BookOutlined,
  ClearOutlined,
  DownloadOutlined,
  EyeOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';
import { getSalesCreditNotes, SalesCreditNote } from '../../lib/salesCreditNoteApi';
import SalesCreditNoteDetailsModal from './SalesCreditNoteDetailsModal';
import SalesCreditNoteAccountingModal from './SalesCreditNoteAccountingModal';
import DirectPaymentRequests from './DirectPaymentRequests';

const { Title, Text } = Typography;

/* Fields returned by the API that may not be on the shared type yet */
type Row = SalesCreditNote & {
  return_reason?: string | null;
  invoice_date?: string | null;
  obr_status?: string | null;
  obr_invoice_no?: string | null;
};

/* ───────────────────────── status derivation ───────────────────────── */

type Approval = 'APPROVED' | 'PENDING' | 'REJECTED';
type InvoiceType = 'CASH' | 'CREDIT' | 'OTHER';
type InvoiceJv = 'CREATED' | 'PENDING';
type CnJv = 'POSTED' | 'PENDING';
type CashStage = 'NOT_SENT' | 'SENT' | 'PAID' | 'OUTSTANDING' | 'NA';
type ObrState = 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'NONE';

const approvalOf = (n: Row): Approval => {
  const v = (n.approval_status ?? 'PENDING').toUpperCase();
  return v === 'APPROVED' || v === 'REJECTED' ? v : 'PENDING';
};

/** SIG_CSH0208_2026 → cash sale, SIB_CRE0024_2026 → credit sale */
const invoiceTypeOf = (n: Row): InvoiceType => {
  const no = n.sales_invoice_no ?? '';
  if (/_CSH/i.test(no)) return 'CASH';
  if (/_CRE/i.test(no)) return 'CREDIT';
  return 'OTHER';
};

/**
 * Use the source invoice posting flag as the eligibility gate. Raw SQL drivers
 * can return booleans, numbers, or numeric strings. A journal id or voucher
 * number alone does not prove that the source invoice journal is posted.
 */
const sourceInvoiceIsPosted = (n: Row): boolean => {
  const value = n.source_invoice_posted as unknown;
  return value === true || value === 1 || value === '1';
};

const invoiceJvOf = (n: Row): InvoiceJv =>
  sourceInvoiceIsPosted(n) ? 'CREATED' : 'PENDING';

const paymentCategoryOf = (n: Row): 'DIRECT_PAYMENT' | 'MANAGE_OUTSTANDING' | 'OTHER' => {
  const value = String(n.payment_mode_category ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (value === 'DIRECT_PAYMENT' || value === 'DIRECTPAYMENT') return 'DIRECT_PAYMENT';
  if (value === 'MANAGE_OUTSTANDING' || value === 'MANAGEOUTSTANDING') return 'MANAGE_OUTSTANDING';
  return 'OTHER';
};

const cnJvOf = (n: Row): CnJv => {
  // A Cashier-payee Direct Payment defers its journal until Mark Paid.
  // The paid refund is the authoritative completion signal for that branch.
  if (paymentCategoryOf(n) === 'DIRECT_PAYMENT') {
    return String(n.pv_status ?? '').toUpperCase() === 'PAID' ? 'POSTED' : 'PENDING';
  }
  return n.accounting_posted || n.journal_entry_id ? 'POSTED' : 'PENDING';
};

const cashStageOf = (n: Row): CashStage => {
  if (paymentCategoryOf(n) === 'MANAGE_OUTSTANDING') return 'OUTSTANDING';
  if (paymentCategoryOf(n) !== 'DIRECT_PAYMENT') return 'NA';
  const pv = String(n.pv_status ?? '').toUpperCase();
  if (pv === 'PAID') return 'PAID';
  if (pv === 'PENDING') return 'SENT';
  return 'NOT_SENT';
};

const obrOf = (n: Row): ObrState => {
  const v = (n.obr_status ?? '').toUpperCase();
  return v === 'SUCCESS' || v === 'FAILED' || v === 'CANCELLED' ? v : 'NONE';
};

const CASH_STAGE_META: Record<CashStage, { label: string; color?: string }> = {
  NOT_SENT: { label: 'Refund not initiated', color: 'default' },
  SENT: { label: 'Sent to Cashier', color: 'gold' },
  PAID: { label: 'Paid — GL posted', color: 'green' },
  OUTSTANDING: { label: 'Adjusted against outstanding', color: 'blue' },
  NA: { label: 'Not applicable', color: 'default' },
};

const OBR_COLOR: Record<ObrState, string> = {
  SUCCESS: 'green',
  FAILED: 'red',
  CANCELLED: 'volcano',
  NONE: 'default',
};

const APPROVAL_COLOR: Record<Approval, string> = {
  APPROVED: 'green',
  PENDING: 'orange',
  REJECTED: 'red',
};

/* ───────────────────────── filter options ───────────────────────── */

const APPROVAL_OPTIONS = [
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'REJECTED', label: 'Rejected' },
];
const INVOICE_TYPE_OPTIONS = [
  { value: 'CASH', label: 'Cash sale' },
  { value: 'CREDIT', label: 'Credit sale' },
];
const INVOICE_JV_OPTIONS = [
  { value: 'CREATED', label: 'Invoice JV created' },
  { value: 'PENDING', label: 'Invoice JV pending' },
];
const CN_JV_OPTIONS = [
  { value: 'POSTED', label: 'Credit note JV posted' },
  { value: 'PENDING', label: 'Credit note JV pending' },
];
const CASH_OPTIONS = (['NOT_SENT', 'SENT', 'PAID', 'OUTSTANDING', 'NA'] as CashStage[]).map((v) => ({
  value: v,
  label: CASH_STAGE_META[v].label,
}));
const OBR_OPTIONS = [
  { value: 'SUCCESS', label: 'OBR success' },
  { value: 'FAILED', label: 'OBR failed' },
  { value: 'CANCELLED', label: 'OBR cancelled' },
  { value: 'NONE', label: 'No OBR' },
];

/* ───────────────────────── helpers ───────────────────────── */

const MONO: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12 };
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px' };
const SUB: React.CSSProperties = { fontSize: 11 };
const ACTION_BTN_STYLE: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

const toNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  const d = dayjs(val);
  return d.isValid() ? d.format('DD/MM/YYYY') : val;
}

function formatAmount(val: string | number | null | undefined): string {
  return val == null || !Number.isFinite(Number(val)) ? '—' : formatCurrencyFromMaster(val);
}

const reasonOf = (n: Row) => n.reason || n.return_reason || '';
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const todayRange = (): [dayjs.Dayjs, dayjs.Dayjs] => [dayjs(todayYmd()), dayjs(todayYmd())];

const stack: React.CSSProperties = { display: 'grid', gap: 2, justifyItems: 'start' };

/* ───────────────────────── component ───────────────────────── */

const SalesCreditNotes: React.FC = () => {
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();

  const [notes, setNotes] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('credit-notes');
  const [loadError, setLoadError] = useState(false);

  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(todayRange);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [clientIds, setClientIds] = useState<string[]>([]);
  const [approval, setApproval] = useState<Approval | null>(null);
  const [invoiceType, setInvoiceType] = useState<InvoiceType | null>(null);
  const [invoiceJv, setInvoiceJv] = useState<InvoiceJv | null>(null);
  const [cnJv, setCnJv] = useState<CnJv | null>(null);
  const [cashStage, setCashStage] = useState<CashStage | null>(null);
  const [obr, setObr] = useState<ObrState | null>(null);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedNo, setSelectedNo] = useState('');
  const [accountingModalId, setAccountingModalId] = useState<number | null>(null);

  const fetchNotes = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await getSalesCreditNotes({
        fromDate: dateRange?.[0].format('YYYY-MM-DD'),
        toDate: dateRange?.[1].format('YYYY-MM-DD'),
      });
      setNotes((data ?? []) as Row[]);
    } catch (err) {
      console.error('Failed to fetch sales credit notes:', err);
      setNotes([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [dateRange]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, clientIds, approval, invoiceType, invoiceJv, cnJv, cashStage, obr, dateRange, pageSize]);

  const clientOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    notes.forEach((n) => {
      const key = String(n.client_id ?? n.client_name ?? '');
      if (!key) return;
      const cur = map.get(key);
      map.set(key, { label: n.client_name || `#${n.client_id}`, count: (cur?.count ?? 0) + 1 });
    });
    return [...map.entries()]
      .sort((a, b) => a[1].label.localeCompare(b[1].label))
      .map(([value, v]) => ({ value, label: `${v.label} (${v.count})` }));
  }, [notes]);

  const filtered = useMemo(
    () =>
      notes.filter((n) => {
        // The Accounts credit-note work queue is for Manage Outstanding only.
        // Direct Payment notes are handled by Cashier and their voucher-review tab.
        if (paymentCategoryOf(n) !== 'MANAGE_OUTSTANDING') return false;
        if (debouncedSearch) {
          const hay = [
            n.credit_note_no,
            n.sales_invoice_no,
            n.client_name,
            reasonOf(n),
            n.source_voucher_number,
            n.accounting_voucher_number,
            n.payment_voucher_number,
            n.obr_invoice_no,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(debouncedSearch)) return false;
        }
        if (clientIds.length && !clientIds.includes(String(n.client_id ?? n.client_name ?? ''))) return false;
        if (approval && approvalOf(n) !== approval) return false;
        if (invoiceType && invoiceTypeOf(n) !== invoiceType) return false;
        if (invoiceJv && invoiceJvOf(n) !== invoiceJv) return false;
        if (cnJv && cnJvOf(n) !== cnJv) return false;
        if (cashStage && cashStageOf(n) !== cashStage) return false;
        if (obr && obrOf(n) !== obr) return false;
        return true;
      }),
    [notes, debouncedSearch, clientIds, approval, invoiceType, invoiceJv, cnJv, cashStage, obr],
  );

  // Keep unposted source invoices visible, but isolate them from all row actions.
  const invoiceNotPosted = useMemo(
    () => filtered.filter((n) => !sourceInvoiceIsPosted(n)),
    [filtered],
  );
  const invoicePosted = useMemo(
    () => filtered.filter((n) => sourceInvoiceIsPosted(n)),
    [filtered],
  );

  const activeFilterCount = [
    debouncedSearch,
    clientIds.length,
    approval,
    invoiceType,
    invoiceJv,
    cnJv,
    cashStage,
    obr,
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearch('');
    setClientIds([]);
    setApproval(null);
    setInvoiceType(null);
    setInvoiceJv(null);
    setCnJv(null);
    setCashStage(null);
    setObr(null);
  };

  const openDetailsModal = (n: Row) => {
    setSelectedId(n.credit_note_id);
    setSelectedNo(n.credit_note_no || '');
  };

  const exportCSV = () => {
    const headers = [
      'Credit Note No', 'Date', 'Client', 'Sales Invoice No', 'Invoice Type', 'Payment Mode Category',
      'Total', 'Tax', 'Discount', 'Final', 'Approval', 'Invoice JV', 'Invoice Voucher',
      'Credit Note JV', 'Credit Note Voucher', 'Cash / Refund Status', 'PV No', 'PV Paid Date',
      'OBR Status', 'OBR Invoice No', 'Reason',
    ];
    const rows = filtered.map((n) => [
      n.credit_note_no || '',
      formatDate(n.credit_note_date),
      n.client_name || '',
      n.sales_invoice_no || '',
      invoiceTypeOf(n),
      paymentCategoryOf(n) === 'DIRECT_PAYMENT' ? 'Direct Payment' : paymentCategoryOf(n) === 'MANAGE_OUTSTANDING' ? 'Manage Outstanding' : (n.payment_mode_category || ''),
      toNum(n.total_amount).toFixed(2),
      toNum(n.tax_amount).toFixed(2),
      toNum(n.discount_amount).toFixed(2),
      toNum(n.final_amount).toFixed(2),
      approvalOf(n),
      invoiceJvOf(n) === 'CREATED' ? 'CREATED' : 'PENDING',
      n.source_voucher_number ?? '',
      cnJvOf(n),
      n.accounting_voucher_number ?? '',
      CASH_STAGE_META[cashStageOf(n)].label,
      n.payment_voucher_number ?? '',
      formatDate(n.pv_paid_at),
      n.obr_status ?? '',
      n.obr_invoice_no ?? '',
      reasonOf(n),
    ]);
    const csv = [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-credit-notes-${todayYmd()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ── columns ── */

  const columns: ColumnsType<Row> = [
    {
      title: 'Credit Note No.',
      dataIndex: 'credit_note_no',
      width: 150,
      fixed: 'left',
      sorter: (a, b) => (a.credit_note_no || '').localeCompare(b.credit_note_no || ''),
      render: (v: string) => (
        <Text strong style={{ ...MONO, color: '#1677ff' }}>{v}</Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'credit_note_date',
      width: 100,
      align: 'center',
      sorter: (a, b) =>
        new Date(a.credit_note_date ?? 0).getTime() - new Date(b.credit_note_date ?? 0).getTime(),
      render: (v) => <Text style={{ fontSize: 12 }}>{formatDate(v)}</Text>,
    },
    {
      title: 'Client',
      dataIndex: 'client_name',
      width: 220,
      ellipsis: { showTitle: false },
      sorter: (a, b) => (a.client_name || '').localeCompare(b.client_name || ''),
      render: (v: string | null, r) => {
        const text = v || `#${r.client_id ?? '—'}`;
        return (
          <Tooltip title={text}>
            <Text strong style={{ fontSize: 12 }}>{text}</Text>
          </Tooltip>
        );
      },
    },
    {
      title: 'Sales Invoice',
      dataIndex: 'sales_invoice_no',
      width: 175,
      render: (v: string | null, r) => {
        const t = invoiceTypeOf(r);
        return (
          <div style={stack}>
            <Text style={MONO}>{v || '—'}</Text>
            <Space size={4}>
              {t !== 'OTHER' && (
                <Tag color={t === 'CASH' ? 'cyan' : 'purple'} style={TAG_STYLE}>
                  {t === 'CASH' ? 'Cash sale' : 'Credit sale'}
                </Tag>
              )}
              {r.invoice_date && (
                <Text type="secondary" style={SUB}>{formatDate(r.invoice_date)}</Text>
              )}
            </Space>
          </div>
        );
      },
    },
    {
      title: 'Total',
      dataIndex: 'total_amount',
      width: 125,
      align: 'right',
      sorter: (a, b) => toNum(a.total_amount) - toNum(b.total_amount),
      render: (v) => <Text style={MONO}>{formatAmount(v)}</Text>,
    },
    {
      title: 'Tax',
      dataIndex: 'tax_amount',
      width: 105,
      align: 'right',
      render: (v) => <Text style={MONO}>{formatAmount(v)}</Text>,
    },
    {
      title: 'Discount',
      dataIndex: 'discount_amount',
      width: 105,
      align: 'right',
      render: (v) => <Text style={MONO}>{formatAmount(v)}</Text>,
    },
    {
      title: 'Final Amount',
      dataIndex: 'final_amount',
      width: 135,
      align: 'right',
      sorter: (a, b) => toNum(a.final_amount) - toNum(b.final_amount),
      render: (v) => <Text strong style={MONO}>{formatAmount(v)}</Text>,
    },
    {
      title: 'Approval',
      key: 'approval',
      width: 95,
      align: 'center',
      render: (_, r) => {
        const a = approvalOf(r);
        return <Tag color={APPROVAL_COLOR[a]} style={{ ...TAG_STYLE, fontWeight: 500 }}>{a}</Tag>;
      },
    },
    {
      title: 'Invoice JV',
      key: 'invoice_jv',
      width: 160,
      render: (_, r) => {
        const created = invoiceJvOf(r) === 'CREATED';
        return (
          <div style={stack}>
            <Tag color={created ? 'green' : 'orange'} style={TAG_STYLE}>
              {created ? 'Invoice JV created' : 'Invoice JV pending'}
            </Tag>
            {created && (
              <Text type="secondary" style={SUB}>
                {r.source_voucher_number || (r.source_journal_id ? `JE #${r.source_journal_id}` : '')}
              </Text>
            )}
          </div>
        );
      },
    },
    {
      title: 'Credit Note JV',
      key: 'cn_jv',
      width: 190,
      render: (_, r) => {
        const posted = cnJvOf(r) === 'POSTED';
        return (
          <div style={stack}>
            <Tag color={posted ? 'green' : 'orange'} style={TAG_STYLE}>
              {posted ? 'Credit note JV posted' : 'Credit note JV pending'}
            </Tag>
            {posted && (
              <Text type="secondary" style={SUB}>
                {r.accounting_voucher_number || (r.journal_entry_id ? `JE #${r.journal_entry_id}` : '')}
                {r.accounting_posted_at ? ` · ${formatDate(r.accounting_posted_at)}` : ''}
              </Text>
            )}
          </div>
        );
      },
    },
    {
      title: 'Settlement / Refund Flow',
      key: 'cash',
      width: 190,
      render: (_, r) => {
        const stage = cashStageOf(r);
        const meta = CASH_STAGE_META[stage];
        return (
          <div style={stack}>
            <Tag color={meta.color} style={TAG_STYLE}>{meta.label}</Tag>
            {r.payment_mode_category && (
              <Text type="secondary" style={SUB}>{paymentCategoryOf(r) === 'DIRECT_PAYMENT' ? 'Direct Payment' : paymentCategoryOf(r) === 'MANAGE_OUTSTANDING' ? 'Manage Outstanding' : r.payment_mode_category}</Text>
            )}
            {(r.payment_voucher_number || r.pv_paid_at) && (
              <Text type="secondary" style={SUB}>
                {r.payment_voucher_number || 'PV pending'}
                {r.pv_paid_at ? ` · ${formatDate(r.pv_paid_at)}` : ''}
              </Text>
            )}
          </div>
        );
      },
    },
    {
      title: 'OBR',
      key: 'obr',
      width: 120,
      render: (_, r) => {
        const s = obrOf(r);
        if (s === 'NONE') return <Text type="secondary" style={{ fontSize: 12 }}>—</Text>;
        return (
          <div style={stack}>
            <Tag color={OBR_COLOR[s]} style={TAG_STYLE}>{s}</Tag>
            {r.obr_invoice_no && <Text type="secondary" style={SUB}>{r.obr_invoice_no}</Text>}
          </div>
        );
      },
    },
    {
      title: 'Reason',
      key: 'reason',
      width: 200,
      ellipsis: { showTitle: false },
      render: (_, r) => {
        const text = reasonOf(r);
        return (
          <Tooltip title={text}>
            <Text type="secondary" style={{ fontSize: 12 }}>{text || '—'}</Text>
          </Tooltip>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      align: 'center',
      fixed: 'right',
      render: (_, r) => {
        // No details, print, accounting, refund, or other row action is exposed
        // until the source sales invoice is posted.
        if (!sourceInvoiceIsPosted(r)) {
          return (
            <Tooltip title="Blocked: post the source sales invoice before taking any action on this credit note.">
              <Tag color="red" style={{ ...TAG_STYLE, cursor: 'not-allowed' }}>
                Actions blocked
              </Tag>
            </Tooltip>
          );
        }

        return (
          <Space size={2}>
            <Tooltip title="View details">
              <Button
                type="text"
                size="small"
                style={{ ...ACTION_BTN_STYLE, color: '#64748B' }}
                icon={<EyeOutlined />}
                onClick={() => openDetailsModal(r)}
              />
            </Tooltip>
            {r.sales_invoice_id && (
              <Tooltip title="Print sales invoice (PDF)">
                <Button
                  type="text"
                  size="small"
                  style={{ ...ACTION_BTN_STYLE, color: '#0F766E' }}
                  icon={<PrinterOutlined />}
                  loading={printingId === r.sales_invoice_id}
                  onClick={() => printSalesInvoice(r.sales_invoice_id!, 'SI')}
                />
              </Tooltip>
            )}
            <Tooltip title="Accounting entry">
              <Button
                type="text"
                size="small"
                style={{ ...ACTION_BTN_STYLE, color: r.accounting_posted ? '#2563EB' : '#0EA5E9' }}
                icon={<BookOutlined />}
                onClick={() => setAccountingModalId(r.credit_note_id)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  /* ── render ── */

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden" style={{ background: '#f5f6f8', minWidth: 0 }}>
      <Card size="small" className="shrink-0" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Title level={5} style={{ margin: 0 }}>Sales Credit Notes -  Manage Outstanding</Title>
          <Space size={6}>
            <Button size="small" icon={<ReloadOutlined />} onClick={fetchNotes} loading={loading}>
              Refresh
            </Button>
            <Button size="small" icon={<DownloadOutlined />} onClick={exportCSV} disabled={filtered.length === 0}>
              Export CSV
            </Button>
          </Space>
        </div>
      </Card>

      {/* All filters in a single row (scrolls sideways on narrow screens) */}
      <Card size="small" className="shrink-0" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <Space wrap={false} size={6} style={{ width: 'max-content', minWidth: '100%' }}>
            <Input
              size="small"
              placeholder="Credit note, invoice, client, voucher…"
              prefix={<SearchOutlined />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              style={{ width: 230 }}
            />
            <DateRangeFilter
              value={dateRange}
              onChange={(dates) => setDateRange(dates?.[0] && dates[1] ? [dates[0], dates[1]] : null)}
              format="DD/MM/YYYY"
              placeholder={['From date', 'To date']}
              style={{ width: 230 }}
            />
            <Select
              size="small"
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              maxTagTextLength={12}
              placeholder="Client (all)"
              value={clientIds}
              onChange={setClientIds}
              options={clientOptions}
              style={{ width: 190 }}
            />
            <Select size="small" allowClear placeholder="Approval" value={approval}
              onChange={(v) => setApproval(v ?? null)} options={APPROVAL_OPTIONS} style={{ width: 110 }} />
            <Select size="small" allowClear placeholder="Sale type" value={invoiceType}
              onChange={(v) => setInvoiceType(v ?? null)} options={INVOICE_TYPE_OPTIONS} style={{ width: 115 }} />
            <Select size="small" allowClear placeholder="Invoice JV" value={invoiceJv}
              onChange={(v) => setInvoiceJv(v ?? null)} options={INVOICE_JV_OPTIONS} style={{ width: 150 }} />
            <Select size="small" allowClear placeholder="Credit note JV" value={cnJv}
              onChange={(v) => setCnJv(v ?? null)} options={CN_JV_OPTIONS} style={{ width: 175 }} />
            <Select size="small" allowClear placeholder="Cash / refund" value={cashStage}
              onChange={(v) => setCashStage(v ?? null)} options={CASH_OPTIONS} style={{ width: 160 }} />
            <Select size="small" allowClear placeholder="OBR" value={obr}
              onChange={(v) => setObr(v ?? null)} options={OBR_OPTIONS} style={{ width: 125 }} />
            <Button size="small" icon={<ClearOutlined />} onClick={clearFilters} disabled={activeFilterCount === 0}>
              Clear{activeFilterCount ? ` (${activeFilterCount})` : ''}
            </Button>
          </Space>
        </div>
      </Card>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        size="small"
        items={[
          { key: 'credit-notes', label: 'Sales Credit Notes' },
          { key: 'direct-payment-requests', label: 'Direct Payment Voucher Approvals' },
        ]}
        style={{ marginBottom: 0 }}
      />
      {activeTab === 'direct-payment-requests' ? <DirectPaymentRequests /> : <div className="min-h-0 flex-1 overflow-auto pb-2">
        <ConfigProvider
          theme={{
            components: {
              Table: { cellPaddingBlockSM: 5, cellPaddingInlineSM: 8, cellFontSizeSM: 12, headerBg: '#fafafa' },
            },
          }}
        >
          <Card
            size="small"
            style={{ borderRadius: 8, marginBottom: 8 }}
            styles={{ body: { padding: 0 } }}
            title={
              <Space size={8} wrap>
                <Title level={5} style={{ margin: 0, fontSize: 14 }}>Sales Invoice Not Posted</Title>
                <Tag color="red">{invoiceNotPosted.length}</Tag>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  All row actions are blocked until the source invoice is posted.
                </Text>
              </Space>
            }
          >
            <Table<Row>
              columns={columns}
              dataSource={invoiceNotPosted}
              rowKey="credit_note_id"
              loading={loading}
              size="small"
              sticky
              scroll={{ x: 2200 }}
              pagination={{
                pageSize: 20,
                size: 'small',
                showSizeChanger: true,
                pageSizeOptions: ['20', '50', '100'],
                showTotal: (total) => `${total} credit note(s)`,
                style: { margin: '6px 12px' },
              }}
              locale={{
                emptyText: loading
                  ? 'Loading credit notes…'
                  : loadError
                    ? 'Credit notes failed to load. Try Refresh.'
                    : 'No credit notes with an unposted source invoice.',
              }}
            />
          </Card>

          <Card
            size="small"
            style={{ borderRadius: 8 }}
            styles={{ body: { padding: 0 } }}
            title={
              <Space size={8} wrap>
                <Title level={5} style={{ margin: 0, fontSize: 14 }}>Eligible Sales Credit Notes</Title>
                <Tag color="green">{invoicePosted.length}</Tag>
                <Text type="secondary" style={{ fontSize: 11 }}>Source sales invoice is posted.</Text>
              </Space>
            }
          >
            <Table<Row>
              columns={columns}
              dataSource={invoicePosted}
              rowKey="credit_note_id"
              loading={loading}
              size="small"
              sticky
              scroll={{ x: 2200 }}
              pagination={{
                current: page,
                pageSize,
                size: 'small',
                showSizeChanger: true,
                pageSizeOptions: ['20', '50', '100'],
                showTotal: (total) => `${total} eligible credit note(s)`,
                onChange: (p, ps) => {
                  setPage(p);
                  if (ps !== pageSize) setPageSize(ps);
                },
                style: { margin: '6px 12px' },
              }}
              locale={{
                emptyText: loading
                  ? 'Loading credit notes…'
                  : loadError
                    ? 'Credit notes failed to load. Try Refresh.'
                    : activeFilterCount > 0
                      ? 'No eligible credit notes match these filters.'
                      : 'No eligible sales credit notes found for this date range.',
              }}
            />
          </Card>
        </ConfigProvider>
      </div>}

      {selectedId !== null && (
        <SalesCreditNoteDetailsModal
          creditNoteId={selectedId}
          creditNoteNo={selectedNo}
          onClose={() => {
            setSelectedId(null);
            setSelectedNo('');
          }}
        />
      )}

      {accountingModalId !== null && (
        <SalesCreditNoteAccountingModal
          creditNoteId={accountingModalId}
          onClose={() => setAccountingModalId(null)}
          onPosted={() => fetchNotes()}
        />
      )}
    </div>
  );
};

export default SalesCreditNotes;