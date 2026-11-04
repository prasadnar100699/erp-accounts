// frontend/src/features/ap/SupplierPayments.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Input,
  Select,
  Table,
  Tag,
  Typography,
  Tooltip,
  Empty,
  Skeleton,
} from 'antd';
import {
  DownloadOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  CheckSquareOutlined,
  InboxOutlined,
  LoadingOutlined,
  FilePdfOutlined,
} from '@ant-design/icons';
import api from '../../lib/api';
import { openPdfPrintPreview } from '../../lib/pdfPrintPreview';
import { CompletePaymentModal } from '../../components/ap/CompletePaymentModal';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';

const { Text } = Typography;

// ─── Types ────────────────────────────────────────────────────────────────────

interface PaymentRecord {
  id: number;
  ref: string;
  supplier_name: string;
  bank_name: string;
  payment_mode: string;
  currency: string;
  requested_payment_amount: number;
  total_invoice_amount: number;
  remaining_amount: number;
  status: string;
  requested_at: string;
  approved_at?: string;
  items: Array<{
    invoice_number: string;
    invoice_total: number;
    allocated_amount: number;
  }>;
  supplier_category?: 'INTERNATIONAL' | 'DOMESTIC' | string;
  // FX (from /ap/supplier-payments)
  foreign_amount: number;
  exchange_rate: number | null;
  payment_fx_rate: number | null;
  invoice_fx_rate: number | null;
  local_currency: string;
  local_amount: number | null;
}

type StatusFilter = 'All' | 'payment_created' | 'bank_slip_created' | 'paid';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtDate = (iso: string): string =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

// Standard grouping (1,234,567.89)
const fmtNum = (n: number | null | undefined, decimals = 2): string =>
  (n ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const normalizeStatus = (status?: string): string => {
  switch ((status || '').toUpperCase()) {
    case 'BANK_SLIP_GENERATED':
    case 'BANK_SLIP_CREATED':
      return 'BANK_SLIP_CREATED';
    case 'PAYMENT_CREATED':
      return 'PAYMENT_CREATED';
    case 'PAID':
      return 'PAID';
    default:
      return (status || 'PENDING').toUpperCase();
  }
};

const getStatusTag = (status: string) => {
  const s = (status || '').toUpperCase();
  if (s === 'PAID') return <Tag color="success">Paid</Tag>;
  if (s === 'BANK_SLIP_CREATED') return <Tag color="geekblue">Slip Ready</Tag>;
  if (s === 'PAYMENT_CREATED') return <Tag color="blue">Created</Tag>;
  return <Tag color="warning">Pending</Tag>;
};

// ─── Component ────────────────────────────────────────────────────────────────

export const SupplierPayments: React.FC = () => {
  const navigate = useNavigate();
  const { currentFiscalPeriod } = useFiscalPeriod();

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [slipLoadingId, setSlipLoadingId] = useState<number | null>(null);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [previewedSlipInfo, setPreviewedSlipInfo] = useState<Record<number, string>>({});

  const [showDetailModal, setShowDetailModal] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<any>(null);

  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [selectedForCompletion, setSelectedForCompletion] = useState<PaymentRecord | null>(null);

  // ─── Fetch ───────────────────────────────────────────────────────────────

  const fetchPayments = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const fiscalId = (currentFiscalPeriod as any)?.id;
      const response = await api.get('/ap/supplier-payments', {
        params: fiscalId ? { fiscal_period_id: fiscalId } : undefined,
      });
      const data = response.data || [];
      const mapped: PaymentRecord[] = data.map((p: any) => {
        const foreignAmount = Number(p.foreign_amount ?? p.amount ?? 0);
        const fxRate =
          p.payment_fx_rate != null
            ? Number(p.payment_fx_rate)
            : p.exchange_rate != null
              ? Number(p.exchange_rate)
              : null;
        const localAmount =
          p.local_amount != null
            ? Number(p.local_amount)
            : fxRate != null
              ? Math.round(foreignAmount * fxRate * 100) / 100
              : null;

        return {
          id: p.id,
          ref: p.ref || p.invoice_number || `PFI-${String(p.id).padStart(6, '0')}`,
          supplier_name: p.supplier_name || 'Unknown',
          bank_name: p.bank_name || 'N/A',
          payment_mode: p.payment_mode || 'N/A',
          currency: p.currency || 'BIF',
          requested_payment_amount: foreignAmount,
          total_invoice_amount: foreignAmount,
          remaining_amount: Number(p.remaining_amount || 0),
          status: normalizeStatus(p.status ?? p.payment_status),
          requested_at: p.created_at || p.date || '',
          approved_at: p.approved_at,
          items:
            p.invoices_count === 1
              ? [
                  {
                    invoice_number: p.ref || p.invoice_number || '',
                    invoice_total: foreignAmount,
                    allocated_amount: foreignAmount,
                  },
                ]
              : [],
          supplier_category: p.supplier_category || 'DOMESTIC',
          foreign_amount: foreignAmount,
          exchange_rate: fxRate,
          payment_fx_rate: fxRate,
          invoice_fx_rate:
            p.invoice_fx_rate != null ? Number(p.invoice_fx_rate) : null,
          local_currency: p.local_currency || 'BIF',
          local_amount: localAmount,
        };
      });
      setPayments(mapped);
    } catch (err) {
      console.error(err);
      setError('Failed to load supplier payments');
    } finally {
      setLoading(false);
    }
  }, [currentFiscalPeriod]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  // ─── Filtering ────────────────────────────────────────────────────────────

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'All') {
        const s = p.status.toUpperCase();
        if (statusFilter === 'payment_created' && s !== 'PAYMENT_CREATED') return false;
        if (statusFilter === 'bank_slip_created' && s !== 'BANK_SLIP_CREATED') return false;
        if (statusFilter === 'paid' && s !== 'PAID') return false;
      }
      if (!q) return true;
      return (
        p.ref.toLowerCase().includes(q) ||
        p.supplier_name.toLowerCase().includes(q) ||
        p.bank_name.toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  // Foreign amounts in different currencies must not be added together:
  // the foreign total is only shown when the filtered rows share one currency.
  const foreignCurrencies = useMemo(
    () => Array.from(new Set(filteredPayments.map((p) => p.currency))),
    [filteredPayments],
  );
  const singleForeignCurrency =
    foreignCurrencies.length === 1 ? foreignCurrencies[0] : null;
  const totalForeign = filteredPayments.reduce((s, p) => s + p.foreign_amount, 0);
  const totalLocal = filteredPayments.reduce((s, p) => s + (p.local_amount ?? 0), 0);
  const footerLocalCurrency = filteredPayments[0]?.local_currency ?? 'BIF';

  // ─── CSV Export ───────────────────────────────────────────────────────────

  const exportCSV = () => {
    const headers = [
      'Invoice',
      'Date',
      'Supplier',
      'Bank',
      'Foreign Amount',
      'CCY',
      'FX Rate',
      'Local Amount',
      'Local CCY',
      'Status',
    ];
    const rows = filteredPayments.map((p) => [
      p.ref,
      p.requested_at ? fmtDate(p.requested_at) : '—',
      p.supplier_name,
      p.bank_name,
      fmtNum(p.foreign_amount),
      p.currency,
      p.exchange_rate != null ? fmtNum(p.exchange_rate, 4) : '—',
      p.local_amount != null ? fmtNum(p.local_amount) : '—',
      p.local_currency,
      p.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${v}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplier-payments-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ─── Slip action ──────────────────────────────────────────────────────────

  const handleSlipAction = async (payment: PaymentRecord) => {
    setSlipError(null);
    setSlipLoadingId(payment.id);
    try {
      await openPdfPrintPreview(async () => {
        if (payment.status === 'PAYMENT_CREATED') {
          await api.post(`/ap/payments/${payment.id}/generate-slip`);
          await new Promise((r) => setTimeout(r, 800));
        }
        const res = await api.get(`/ap/payments/${payment.id}/slip`, {
          responseType: 'blob',
        });
        return res.data;
      });
      if (!previewedSlipInfo[payment.id]) {
        setPreviewedSlipInfo((prev) => ({
          ...prev,
          [payment.id]: new Date().toISOString(),
        }));
      }
      fetchPayments();
    } catch (err: any) {
      let msg = 'Failed to process bank slip';
      if (err.response?.status === 404) msg = 'Bank slip not found.';
      else if (err.response?.data?.detail) msg = err.response.data.detail;
      else if (err.message) msg = err.message;
      setSlipError(msg);
    } finally {
      setSlipLoadingId(null);
    }
  };

  // ─── View details ─────────────────────────────────────────────────────────

  const handleViewDetails = async (payment: PaymentRecord) => {
    setShowDetailModal(true);
    setDetailLoading(true);
    setDetailError(null);

    try {
      const res = await api.get(`/ap/supplier-payments/${payment.id}`);
      const data = res.data;

      setDetailData({
        invoice: {
          invoice_number: data.invoiceNumber,
          invoice_date: data.invoiceDate,
          bank_name: data.bank?.bankName,
          against_type: data.invoiceDetails?.againstType,
          license_number: data.invoiceDetails?.licenseNumber,
          order_for: data.invoiceDetails?.orderFor,
          payment_terms: data.invoiceDetails?.paymentTerms,
          payment_status: data.paymentStatus,
          remark: data.remark,
        },
        supplier: {
          name: data.supplierName,
          code: data.supplierKey,
        },
        amounts: {
          gross_amount: data.totalAmount,
          total_amount: data.totalAmount,
          tax_amount: 0,
          other_charges: 0,
          foreign_amount: data.foreignAmount ?? data.amount,
          exchange_rate: data.exchangeRate,
          invoice_fx_rate: data.invoiceFxRate,
          local_currency: data.localCurrency,
          local_amount: data.localAmount,
          currency: data.currency,
        },
        payment: {
          voucher_number: data.voucherNumber,
          payment_mode: data.paymentMode,
          bank_name: data.bank?.bankName,
          ledger_name: data.bank?.ledgerName,
          ledger_code: data.bank?.ledgerCode,
        },
        products: [],
        fallback: false,
      });
    } catch (err: any) {
      setDetailError(
        err.response?.data?.message ??
          err.response?.data?.detail ??
          'Failed to load payment details',
      );
    } finally {
      setDetailLoading(false);
    }
  };

  // ─── Columns ──────────────────────────────────────────────────────────────

  const columns = [
    {
      title: 'INVOICE',
      dataIndex: 'ref',
      key: 'ref',
      sorter: (a: PaymentRecord, b: PaymentRecord) => a.ref.localeCompare(b.ref),
      render: (v: string) => (
        <span
          style={{
            fontFamily: 'monospace',
            fontWeight: 600,
            color: '#1d4ed8',
            fontSize: 12,
          }}
        >
          {v}
        </span>
      ),
    },
    {
      title: 'DATE',
      dataIndex: 'requested_at',
      key: 'requested_at',
      sorter: (a: PaymentRecord, b: PaymentRecord) =>
        new Date(a.requested_at).getTime() - new Date(b.requested_at).getTime(),
      render: (v: string) => (
        <span style={{ color: '#475569', fontSize: 12 }}>
          {v ? fmtDate(v) : '—'}
        </span>
      ),
    },
    {
      title: 'SUPPLIER',
      dataIndex: 'supplier_name',
      key: 'supplier_name',
      ellipsis: true,
      render: (v: string) => (
        <span style={{ fontWeight: 500, color: '#1e293b', fontSize: 12 }}>{v}</span>
      ),
    },
    {
      title: 'CATEGORY',
      dataIndex: 'supplier_category',
      key: 'supplier_category',
      align: 'center' as const,
      render: (v: string) => (
        <Tag
          color={v === 'INTERNATIONAL' ? 'magenta' : 'blue'}
          style={{ fontWeight: 600, fontSize: 11 }}
        >
          {v}
        </Tag>
      ),
    },
    {
      title: 'BANK',
      dataIndex: 'bank_name',
      key: 'bank_name',
      ellipsis: true,
      render: (v: string) => (
        <span style={{ color: '#475569', fontSize: 12 }}>{v || '—'}</span>
      ),
    },
    {
      title: 'MODE',
      dataIndex: 'payment_mode',
      key: 'payment_mode',
      align: 'center' as const,
      render: (v: string) => (
        <Tag color="purple" style={{ fontSize: 11, fontWeight: 600 }}>
          {v || '—'}
        </Tag>
      ),
    },
    {
      title: 'FOREIGN AMT',
      dataIndex: 'foreign_amount',
      key: 'foreign_amount',
      align: 'right' as const,
      sorter: (a: PaymentRecord, b: PaymentRecord) =>
        a.foreign_amount - b.foreign_amount,
      render: (v: number, row: PaymentRecord) => (
        <span
          style={{
            fontFamily: 'monospace',
            fontWeight: 600,
            color: '#0f172a',
            fontSize: 12,
          }}
        >
          {row.currency} {fmtNum(v)}
        </span>
      ),
    },
    {
      title: (
        <Tooltip title="Payment FX rate (foreign → local)">
          FX RATE
        </Tooltip>
      ),
      dataIndex: 'exchange_rate',
      key: 'exchange_rate',
      align: 'right' as const,
      render: (v: number | null, row: PaymentRecord) => {
        if (row.currency === row.local_currency) {
          return <Tag color="blue">1.00</Tag>;
        }
        return v != null ? (
          <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#1677ff' }}>
            {fmtNum(v, 4)}
          </span>
        ) : (
          <Tag color="orange">Missing</Tag>
        );
      },
    },
    {
      title: 'Converted AMT',
      dataIndex: 'local_amount',
      key: 'local_amount',
      align: 'right' as const,
      sorter: (a: PaymentRecord, b: PaymentRecord) =>
        (a.local_amount ?? 0) - (b.local_amount ?? 0),
      render: (v: number | null, row: PaymentRecord) =>
        v != null ? (
          <span
            style={{
              fontFamily: 'monospace',
              fontWeight: 600,
              color: '#059669',
              fontSize: 12,
            }}
          >
            {row.local_currency} {fmtNum(v)}
          </span>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'STATUS',
      dataIndex: 'status',
      key: 'status',
      sorter: (a: PaymentRecord, b: PaymentRecord) =>
        a.status.localeCompare(b.status),
      render: (v: string) => getStatusTag(v),
    },
    {
      title: 'ACTIONS',
      key: 'actions',
      align: 'center' as const,
      width: 110,
      render: (_: unknown, record: PaymentRecord) => {
        const s = record.status.toUpperCase();
        const isDomestic =
          (record.supplier_category || '').toUpperCase() === 'DOMESTIC';
        const slipStatuses = ['PAYMENT_CREATED', 'BANK_SLIP_CREATED'];
        const isSlipLoading = slipLoadingId === record.id;

        return (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <Tooltip title="View Invoice Details">
              <Button
                type="text"
                size="small"
                icon={<EyeOutlined />}
                onClick={() => handleViewDetails(record)}
                style={{ color: '#64748b' }}
              />
            </Tooltip>

            {!isDomestic && slipStatuses.includes(s) && (
              <Tooltip
                title={
                  previewedSlipInfo[record.id]
                    ? 'Reopen Slip Print Preview'
                    : s === 'PAYMENT_CREATED'
                      ? 'Generate & Preview Slip'
                      : 'Open Slip Print Preview'
                }
              >
                <Button
                  type="text"
                  size="small"
                  icon={
                    isSlipLoading ? <LoadingOutlined /> : <FilePdfOutlined />
                  }
                  onClick={() => handleSlipAction(record)}
                  disabled={isSlipLoading}
                  style={{
                    color: previewedSlipInfo[record.id] ? '#16a34a' : '#2563eb',
                  }}
                />
              </Tooltip>
            )}

            {((isDomestic && s === 'PAYMENT_CREATED') ||
              (!isDomestic && s === 'BANK_SLIP_CREATED')) && (
              <Tooltip title="Mark as Completed">
                <Button
                  type="text"
                  size="small"
                  icon={<CheckSquareOutlined />}
                  onClick={() => {
                    setSelectedForCompletion(record);
                    setShowCompleteModal(true);
                  }}
                  style={{ color: '#2563eb' }}
                />
              </Tooltip>
            )}
          </div>
        );
      },
    },
  ];

  const handlePageChange = (newPage: number, newSize?: number) => {
    setPage(newPage);
    if (newSize && newSize !== pageSize) {
      setPageSize(newSize);
      setPage(1);
    }
  };

  const startIndex = (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, filteredPayments.length);

  if (loading && payments.length === 0) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          background: '#fff',
        }}
      >
        <div
          style={{
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            padding: '8px 16px',
          }}
        >
          <Skeleton.Input active style={{ width: 480 }} />
        </div>
        <div style={{ padding: '16px' }}>
          <Skeleton active paragraph={{ rows: 10 }} />
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: '#fff',
        overflow: 'hidden',
      }}
    >
      {(error || slipError) && (
        <div
          style={{
            padding: '6px 16px',
            background: '#fef2f2',
            borderBottom: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          {error || slipError}
        </div>
      )}

      <div
        style={{
          flexShrink: 0,
          borderBottom: '1px solid #e2e8f0',
          background: '#f8fafc',
          padding: '8px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Input
          prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
          placeholder="Search invoice or supplier..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          size="small"
          style={{ width: 230 }}
        />

        <Select
          value={statusFilter}
          onChange={(val) => setStatusFilter(val as StatusFilter)}
          size="small"
          style={{ width: 165 }}
          options={[
            { value: 'All', label: 'All Statuses' },
            { value: 'payment_created', label: 'Created' },
            { value: 'bank_slip_created', label: 'Slip Ready' },
            { value: 'paid', label: 'Paid' },
          ]}
        />

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => {
              setSearch('');
              setStatusFilter('All');
              fetchPayments();
            }}
          >
            Refresh
          </Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={exportCSV}>
            Export CSV
          </Button>
        </div>
      </div>

      <div
        style={{
          flexShrink: 0,
          padding: '5px 16px',
          borderBottom: '1px solid #e2e8f0',
          background: '#fff',
          fontSize: 12,
          minHeight: 30,
        }}
      >
        <Text type="secondary">
          {loading
            ? 'Refreshing…'
            : `Showing ${filteredPayments.length} of ${payments.length} payments`}
        </Text>
      </div>

      <div style={{ flex: 1, overflow: 'auto' }}>
        <Table<PaymentRecord>
          columns={columns as any}
          dataSource={filteredPayments.slice(
            (page - 1) * pageSize,
            page * pageSize,
          )}
          rowKey="id"
          loading={loading}
          size="small"
          pagination={false}
          sticky
          scroll={{ x: 'max-content' }}
          onRow={(record) => ({
            style: {
              background:
                record.status === 'PAID'
                  ? 'rgba(240,253,244,0.4)'
                  : record.status === 'BANK_SLIP_CREATED'
                    ? 'rgba(239,246,255,0.4)'
                    : undefined,
            },
          })}
          locale={{
            emptyText: (
              <Empty
                image={
                  <InboxOutlined style={{ fontSize: 40, color: '#cbd5e1' }} />
                }
                description={
                  <Text type="secondary">
                    No payments match the current filters
                  </Text>
                }
              />
            ),
          }}
        />
      </div>

      <div
        style={{
          flexShrink: 0,
          borderTop: '1px solid #e2e8f0',
          background: '#f8fafc',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <Text style={{ fontSize: 12 }}>
            Foreign:{' '}
            <Text strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>
              {singleForeignCurrency
                ? `${singleForeignCurrency} ${fmtNum(totalForeign)}`
                : foreignCurrencies.length > 1
                  ? 'Mixed currencies'
                  : '—'}
            </Text>
          </Text>
          <Text style={{ fontSize: 12 }}>
            Local:{' '}
            <Text strong style={{ fontFamily: 'monospace', color: '#059669' }}>
              {footerLocalCurrency} {fmtNum(totalLocal)}
            </Text>
          </Text>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 12, color: '#64748b' }}>
            {filteredPayments.length > 0
              ? `${startIndex}–${endIndex} of ${filteredPayments.length} payments`
              : '0 payments'}
          </Text>

          <Select
            value={pageSize}
            onChange={(value) => handlePageChange(1, value)}
            size="small"
            style={{ width: 100 }}
            options={['10', '15', '25', '50'].map((size) => ({
              value: Number(size),
              label: `${size} / page`,
            }))}
          />

          <Button
            size="small"
            disabled={page <= 1}
            onClick={() => handlePageChange(page - 1)}
          >
            ‹
          </Button>
          <Text style={{ fontSize: 12, minWidth: 20, textAlign: 'center' }}>
            {page}
          </Text>
          <Button
            size="small"
            disabled={page >= Math.ceil(filteredPayments.length / pageSize)}
            onClick={() => handlePageChange(page + 1)}
          >
            ›
          </Button>
        </div>
      </div>

      <InvoiceDetailsPopup
        showPopup={showDetailModal}
        setShowPopup={setShowDetailModal}
        popupLoading={detailLoading}
        popupError={detailError}
        popupData={detailData}
        slipDownloadDateTime={
          detailData?.invoice &&
          previewedSlipInfo[detailData.invoice.invoice_number]
            ? previewedSlipInfo[detailData.invoice.invoice_number]
            : null
        }
      />

      <CompletePaymentModal
        payment={selectedForCompletion}
        isOpen={showCompleteModal}
        onClose={() => {
          setShowCompleteModal(false);
          setSelectedForCompletion(null);
        }}
        onSuccess={() => fetchPayments()}
      />
    </div>
  );
}

export default SupplierPayments;