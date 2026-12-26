// frontend/src/features/ap/SupplierPayments.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  Modal,
  Form,
  DatePicker,
  Upload,
  message,
  Divider,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DownloadOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  CheckSquareOutlined,
  InboxOutlined,
  LoadingOutlined,
  FilePdfOutlined,
  SendOutlined,
  UploadOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import {
  DATE_FILTER_API_FORMAT,
  DateRangeFilter,
  todayDateRange,
} from '../../components/common/DateRangeFilter';
import api from '../../lib/api';
import { openPdfPrintPreview } from '../../lib/pdfPrintPreview';
import { CompletePaymentModal } from '../../components/ap/CompletePaymentModal';
import { PaymentProgressBadge } from '../../components/ap/PaymentStatusBadges';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import { useAuth } from '../../context/AuthContext';
import { formatDate, formatDateTimeUtc } from '../../lib/dateFormat';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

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
  foreign_amount: number;
  exchange_rate: number | null;
  payment_fx_rate: number | null;
  invoice_fx_rate: number | null;
  local_currency: string;
  local_amount: number | null;
  bank_status?:
    | 'PENDING'
    | 'OVP_SENT'
    | 'BANK_PROCESSING'
    | 'ACCEPTED'
    | 'REJECTED_FROM_BANK'
    | string;
  ovp_sent?: boolean;
  ovp_sent_date?: string | null;
  ovp_reference_no?: string | null;
  rejection_type?: string | null;
  rejection_reason?: string | null;
  rejected_by?: number | null;
  rejected_by_name?: string | null;
  rejected_at?: string | null;
}

type StatusFilter =
  | 'All'
  | 'payment_created'
  | 'bank_slip_created'
  | 'paid'
  | 'rejected';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtDate = (iso: string): string =>
  formatDate(iso);

const fmtNum = (n: number | null | undefined, decimals = 2): string =>
  (n ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const fmtRate = (rate: number, currencyCode?: string): string =>
  formatCurrency(rate, {
    currencyCode,
    minimumFractionDigits: 4,
    maximumFractionDigits: 6,
    includeSymbol: Boolean(currencyCode),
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
  const value = s === 'PENDING' ? 'READY_FOR_PAYMENT' : s || 'READY_FOR_PAYMENT';
  return <PaymentProgressBadge value={value} />;
};

// ─── Component ────────────────────────────────────────────────────────────────

export const SupplierPayments: React.FC = () => {
  const { currentFiscalPeriod } = useFiscalPeriod();
  const { user } = useAuth();

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [dateRange, setDateRange] = useState<[string, string]>(todayDateRange);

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

  // Send to Bank (OVP) modal state
  const [sendToBankPayment, setSendToBankPayment] = useState<PaymentRecord | null>(null);
  const [sendingToBank, setSendingToBank] = useState(false);
  const [ovpForm] = Form.useForm();
  const [ovpFile, setOvpFile] = useState<File | null>(null);

  const [rejectPayment, setRejectPayment] = useState<PaymentRecord | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectionForm] = Form.useForm();

  // ─── Fetch ───────────────────────────────────────────────────────────────

  const fetchPayments = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const fiscalId = (currentFiscalPeriod as any)?.id;
      const response = await api.get('/ap/supplier-payments', {
        params: {
          ...(fiscalId ? { fiscal_period_id: fiscalId } : {}),
          fromDate: dateRange[0],
          toDate: dateRange[1],
        },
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
          currency: p.currency || getDefaultCurrencyCode(),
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
          local_currency: p.local_currency || getDefaultCurrencyCode(),
          local_amount: localAmount,
          bank_status: p.bank_status || 'PENDING',
          ovp_sent: Boolean(p.ovp_sent),
          ovp_sent_date: p.ovp_sent_date ?? null,
          ovp_reference_no: p.ovp_reference_no ?? null,
          rejection_type: p.rejection_type ?? null,
          rejection_reason: p.rejection_reason ?? null,
          rejected_by: p.rejected_by != null ? Number(p.rejected_by) : null,
          rejected_by_name: p.rejected_by_name ?? null,
          rejected_at: p.rejected_at ?? null,
        };
      });
      setPayments(mapped);
    } catch (err) {
      console.error(err);
      setError('Failed to load supplier payments');
    } finally {
      setLoading(false);
    }
  }, [currentFiscalPeriod, dateRange]);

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
        if (
          statusFilter === 'rejected' &&
          !['REJECTED', 'REJECTED_FROM_BANK'].includes(s)
        )
          return false;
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
  }, [search, statusFilter, dateRange]);

  const foreignCurrencies = useMemo(
    () => Array.from(new Set(filteredPayments.map((p) => p.currency))),
    [filteredPayments],
  );
  const singleForeignCurrency =
    foreignCurrencies.length === 1 ? foreignCurrencies[0] : null;
  const totalForeign = filteredPayments.reduce((s, p) => s + p.foreign_amount, 0);
  const totalLocal = filteredPayments.reduce((s, p) => s + (p.local_amount ?? 0), 0);
  const footerLocalCurrency = filteredPayments[0]?.local_currency ?? getDefaultCurrencyCode();

  // ─── CSV Export ───────────────────────────────────────────────────────────

  const exportCSV = () => {
    const headers = [
      'Invoice',
      'Date',
      'Supplier',
      'Category',
      'Bank',
      'Mode',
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
      p.supplier_category || 'DOMESTIC',
      p.bank_name,
      p.payment_mode,
      fmtNum(p.foreign_amount),
      p.currency,
      p.currency === p.local_currency
        ? fmtRate(1)
        : p.exchange_rate != null
          ? fmtRate(p.exchange_rate)
          : '—',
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
    a.download = `supplier-payments-${todayYmd()}.csv`;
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

  // ─── Send to Bank (OVP) ───────────────────────────────────────────────────

  const openSendToBankModal = (record: PaymentRecord) => {
    setSendToBankPayment(record);
    setOvpFile(null);
    ovpForm.setFieldsValue({
      sent_date: record.ovp_sent_date ? dayjs(record.ovp_sent_date) : dayjs(todayYmd()),
      reference_number: record.ovp_reference_no || '',
      remarks: '',
    });
  };

  const handleSendToBankSubmit = async () => {
    if (!sendToBankPayment) return;
    try {
      const values = await ovpForm.validateFields();
      setSendingToBank(true);

      const formData = new FormData();
      formData.append('sent_date', values.sent_date.format('YYYY-MM-DD'));
      if (values.reference_number?.trim()) {
        formData.append('reference_number', values.reference_number.trim());
      }
      if (values.remarks?.trim()) {
        formData.append('remarks', values.remarks.trim());
      }
      if (ovpFile) {
        formData.append('document', ovpFile);
      }

      await api.patch(`/ap/payments/${sendToBankPayment.id}/ovp`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      message.success(`Payment ${sendToBankPayment.ref} marked as Sent to Bank`);
      setSendToBankPayment(null);
      setOvpFile(null);
      ovpForm.resetFields();
      fetchPayments();
    } catch (err: any) {
      if (err?.errorFields) return;
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to send payment to bank';
      message.error(msg);
    } finally {
      setSendingToBank(false);
    }
  };

  // ─── Rejection ────────────────────────────────────────────────────────────

  const openRejectModal = (record: PaymentRecord) => {
    setRejectPayment(record);
    rejectionForm.resetFields();
  };

  const submitRejection = async (reason: string) => {
    if (!rejectPayment) return;
    setRejecting(true);
    try {
      await api.patch(`/ap/payments/${rejectPayment.id}/reject`, {
        rejectionReason: reason,
      });
      message.success(`${rejectPayment.ref} rejected by the bank`);
      const rejectedRecord = rejectPayment;
      setRejectPayment(null);
      rejectionForm.resetFields();
      await fetchPayments();
      if (detailData?.payment?.paymentId === rejectedRecord.id) {
        await handleViewDetails(rejectedRecord);
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to reject payment';
      message.error(Array.isArray(msg) ? msg.join(', ') : msg);
      throw err;
    } finally {
      setRejecting(false);
    }
  };

  const handleRejectionConfirm = async () => {
    const selectedPayment = rejectPayment;
    if (!selectedPayment) return;
    try {
      const values = await rejectionForm.validateFields();
      const reason = String(values.rejectionReason ?? '').trim();
      if (!reason) {
        rejectionForm.setFields([
          { name: 'rejectionReason', errors: ['Enter a rejection reason.'] },
        ]);
        return;
      }
      Modal.confirm({
        title: 'Confirm payment rejection',
        content: `Confirm rejection from the bank for ${selectedPayment.ref}? This action cannot be undone.`,
        okText: 'Confirm Rejection',
        okType: 'danger',
        cancelText: 'Cancel',
        onOk: () => submitRejection(reason),
      });
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err?.message || 'Unable to confirm payment rejection');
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
          currency_key: data.invoiceDetails?.currencyKey,
          tax_amount: data.invoiceDetails?.taxAmount,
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
          tax_amount: data.invoiceDetails?.taxAmount ?? 0,
          other_charges: 0,
          foreign_amount: data.foreignAmount ?? data.amount,
          exchange_rate: data.paymentFxRate ?? data.exchangeRate,
          invoice_fx_rate: data.invoiceFxRate,
          local_currency: data.localCurrency,
          local_amount: data.localAmount,
          currency: data.currency,
          partial_paid_amount: Number(data.partialPaidAmount ?? 0),
          credit_amount: Number(data.creditAmount ?? 0),
        },
        payment: {
          payment_id: data.paymentId,
          voucher_number: data.voucherNumber,
          payment_mode: data.paymentMode,
          payment_date: data.paymentDate,
          bank_name: data.bank?.bankName,
          bank_id: data.bank?.bankId,
          ledger_account_id: data.bank?.ledgerAccountId,
          ledger_name: data.bank?.ledgerName,
          ledger_code: data.bank?.ledgerCode,
          created_by: data.createdBy,
          created_by_name: data.createdByName,
          created_at: data.createdAt,
          payment_details: data.paymentDetails,
          documents: data.documents,
          slip_generated_by: data.slipGeneratedBy,
          slip_generated_by_name: data.slipGeneratedByName,
          slip_generated_at: data.slipGeneratedAt,
          bank_status: data.bankStatus,
          ovp_sent: data.ovpSent,
          ovp_sent_date: data.ovpSentDate,
          ovp_reference_no: data.ovpReferenceNo,
        },
        rejection: {
          type: data.rejectionType,
          reason: data.rejectionReason,
          rejected_by: data.rejectedBy,
          rejected_by_name: data.rejectedByName,
          rejected_at: data.rejectedAt,
        },
        auditHistory: data.auditHistory ?? [],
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

  // ─── Columns (INVOICE fixed left, ACTIONS fixed right) ────────────────────

  const columns: ColumnsType<PaymentRecord> = [
    {
      title: 'INVOICE',
      dataIndex: 'ref',
      key: 'ref',
      fixed: 'left',
      width: 150,
      sorter: (a, b) => a.ref.localeCompare(b.ref),
      render: (v: string, row: PaymentRecord) => (
        <div>
          <div
            onClick={() => handleViewDetails(row)}
            style={{
              fontFamily: 'monospace',
              fontWeight: 600,
              color: '#1d4ed8',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {v}
          </div>
          {row.ovp_reference_no && (
            <div style={{ fontSize: 11, color: '#64748b' }}>
              OVP: {row.ovp_reference_no}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'DATE',
      dataIndex: 'requested_at',
      key: 'requested_at',
      width: 115,
      sorter: (a, b) =>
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
      width: 200,
      ellipsis: true,
      render: (v: string) => (
        <Tooltip title={v}>
          <span style={{ fontWeight: 500, color: '#1e293b', fontSize: 12 }}>
            {v}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'CATEGORY',
      dataIndex: 'supplier_category',
      key: 'supplier_category',
      width: 125,
      align: 'center',
      render: (v: string) => (
        <Tag
          color={v === 'INTERNATIONAL' ? 'magenta' : 'blue'}
          style={{ fontWeight: 600, fontSize: 11, margin: 0 }}
        >
          {v}
        </Tag>
      ),
    },
    {
      title: 'BANK',
      dataIndex: 'bank_name',
      key: 'bank_name',
      width: 165,
      ellipsis: true,
      render: (v: string) => (
        <span style={{ color: '#475569', fontSize: 12 }}>{v || '—'}</span>
      ),
    },
    {
      title: 'MODE',
      dataIndex: 'payment_mode',
      key: 'payment_mode',
      width: 120,
      align: 'center',
      render: (v: string) => (
        <Tag color="purple" style={{ fontSize: 11, fontWeight: 600, margin: 0 }}>
          {v || '—'}
        </Tag>
      ),
    },
    {
      title: 'FOREIGN AMT',
      dataIndex: 'foreign_amount',
      key: 'foreign_amount',
      width: 145,
      align: 'right',
      sorter: (a, b) => a.foreign_amount - b.foreign_amount,
      render: (v: number, row: PaymentRecord) => (
        <span
          style={{
            fontFamily: 'monospace',
            fontWeight: 600,
            color: '#0f172a',
            fontSize: 12,
          }}
        >
          {formatCurrency(v, { currencyCode: row.currency })}
        </span>
      ),
    },
    {
      title: (
        <Tooltip title="Payment FX rate (foreign → local)">
          <span>FX RATE</span>
        </Tooltip>
      ),
      dataIndex: 'exchange_rate',
      key: 'exchange_rate',
      width: 110,
      align: 'right',
      render: (v: number | null, row: PaymentRecord) => {
        if (row.currency === row.local_currency) {
          return (
            <Tag color="blue" style={{ margin: 0 }}>
              {fmtRate(1, row.local_currency)}
            </Tag>
          );
        }
        return v != null ? (
          <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#1677ff' }}>
            {fmtRate(v, row.local_currency)}
          </span>
        ) : (
          <Tag color="orange" style={{ margin: 0 }}>Missing</Tag>
        );
      },
    },
    {
      title: 'CONVERTED AMT',
      dataIndex: 'local_amount',
      key: 'local_amount',
      width: 155,
      align: 'right',
      sorter: (a, b) => (a.local_amount ?? 0) - (b.local_amount ?? 0),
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
            {formatCurrency(v, { currencyCode: row.local_currency })}
          </span>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'STATUS',
      dataIndex: 'status',
      key: 'status',
      width: 185,
      align: 'center',
      sorter: (a, b) => a.status.localeCompare(b.status),
      render: (v: string) => getStatusTag(v),
    },
    {
      title: 'REJECTION',
      key: 'rejection',
      width: 240,
      render: (_: unknown, record: PaymentRecord) =>
        record.rejection_type ? (
          <div style={{ whiteSpace: 'normal', fontSize: 11, lineHeight: 1.35 }}>
            <Tag color="red" style={{ marginBottom: 2 }}>
              {record.rejection_type === 'REJECTED_FROM_BANK'
                ? 'Rejected from Bank'
                : record.rejection_type}
            </Tag>
            <div style={{ color: '#475569', overflowWrap: 'anywhere' }}>
              {record.rejection_reason}
            </div>
            <div style={{ marginTop: 2, color: '#64748b' }}>
              {record.rejected_by_name ||
                (record.rejected_by != null ? `User #${record.rejected_by}` : '—')}{' '}
              · {formatDateTimeUtc(record.rejected_at)}
            </div>
          </div>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'ACTIONS',
      key: 'actions',
      fixed: 'right',
      align: 'center',
      width: 150,
      render: (_: unknown, record: PaymentRecord) => {
        const s = record.status.toUpperCase();
        const isDomestic =
          (record.supplier_category || '').toUpperCase() === 'DOMESTIC';
        const slipStatuses = ['PAYMENT_CREATED', 'BANK_SLIP_CREATED'];
        const isSlipLoading = slipLoadingId === record.id;
        const bankStatus = (record.bank_status || 'PENDING').toUpperCase();
        const canSendToBank =
          !['PAID', 'REJECTED', 'REJECTED_FROM_BANK'].includes(s) &&
          (bankStatus === 'PENDING' || bankStatus === 'OVP_SENT');
        const canBankReject =
          ['OVP_SENT', 'BANK_PROCESSING'].includes(bankStatus) &&
          record.ovp_sent &&
          !['PAID', 'REJECTED', 'REJECTED_FROM_BANK'].includes(s);
        const canComplete = (() => {
          if (['PAID', 'REJECTED', 'REJECTED_FROM_BANK'].includes(s)) return false;
          // After the payment has been sent to the bank (OVP), completion is allowed
          // for both domestic and international payments.
          if (
            s === 'OVP_SENT' ||
            s === 'IN_PROCESS' ||
            bankStatus === 'OVP_SENT' ||
            bankStatus === 'BANK_PROCESSING'
          ) {
            return true;
          }
          // Before sending to the bank (original rules)
          return (
            (isDomestic && s === 'PAYMENT_CREATED') ||
            (!isDomestic && s === 'BANK_SLIP_CREATED')
          );
        })();

        return (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <Tooltip title="View Details">
              <Button
                type="text"
                size="small"
                icon={<EyeOutlined />}
                onClick={() => handleViewDetails(record)}
                style={{ color: '#475569' }}
              />
            </Tooltip>

            {!isDomestic && slipStatuses.includes(s) && (
              <Tooltip
                title={
                  previewedSlipInfo[record.id]
                    ? 'Reopen Slip Print Preview'
                    : s === 'PAYMENT_CREATED'
                      ? 'Generate & Preview Slip'
                      : 'Slip Print Preview'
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

            {canSendToBank && (
              <Tooltip
                title={
                  record.ovp_sent
                    ? `Sent to Bank (${record.ovp_sent_date || 'OVP Sent'})`
                    : 'Send to Bank (OVP)'
                }
              >
                <Button
                  type="text"
                  size="small"
                  icon={<SendOutlined />}
                  onClick={() => openSendToBankModal(record)}
                  style={{
                    color: record.ovp_sent ? '#16a34a' : '#7c3aed',
                  }}
                />
              </Tooltip>
            )}

            {canComplete && (
              <Tooltip title="Mark as Completed">
                <Button
                  type="text"
                  size="small"
                  icon={<CheckSquareOutlined />}
                  onClick={() => {
                    setSelectedForCompletion(record);
                    setShowCompleteModal(true);
                  }}
                  style={{ color: '#059669' }}
                />
              </Tooltip>
            )}

            {canBankReject && (
              <Tooltip title="Reject from Bank">
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<CloseCircleOutlined />}
                  onClick={() => openRejectModal(record)}
                  aria-label="Reject from bank"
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
            padding: '10px 16px',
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
      {/* Inline styling for crisp sticky column shadows & headers matching ERP theme */}
      <style>{`
        .supplier-payments-table .ant-table-thead > tr > th {
          background: #f8fafc !important;
          color: #475569 !important;
          font-size: 11px !important;
          font-weight: 700 !important;
          letter-spacing: 0.03em;
          border-bottom: 1px solid #e2e8f0 !important;
          padding: 9px 12px !important;
          white-space: nowrap;
        }
        .supplier-payments-table .ant-table-tbody > tr > td {
          padding: 10px 12px !important;
          border-bottom: 1px solid #f1f5f9 !important;
        }
        /* Collapse AntD's hidden column-measurement row so it doesn't create a gap */
        .supplier-payments-table .ant-table-measure-row > td {
          padding: 0 !important;
          height: 0 !important;
          border: none !important;
          line-height: 0 !important;
          display: none !important;
        }
        .supplier-payments-table .ant-table-cell-fix-left,
        .supplier-payments-table .ant-table-cell-fix-right {
          background: #ffffff;
        }
        .supplier-payments-table .ant-table-thead .ant-table-cell-fix-left,
        .supplier-payments-table .ant-table-thead .ant-table-cell-fix-right {
          background: #f8fafc !important;
        }
      `}</style>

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

      {/* ─── Filter & Action Bar ─────────────────────────────────────────── */}
      <div
        style={{
          flexShrink: 0,
          borderBottom: '1px solid #e2e8f0',
          background: '#f8fafc',
          padding: '10px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Input
          prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
          placeholder="Search invoice, supplier, or bank..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ width: 270 }}
        />

        <DateRangeFilter
          value={[dayjs(dateRange[0]), dayjs(dateRange[1])]}
          allowClear={false}
          onChange={(dates) => {
            if (dates?.[0] && dates?.[1]) {
              setDateRange([
                dates[0].format(DATE_FILTER_API_FORMAT),
                dates[1].format(DATE_FILTER_API_FORMAT),
              ]);
            }
          }}
        />

        <Select
          value={statusFilter}
          onChange={(val) => setStatusFilter(val as StatusFilter)}
          style={{ width: 170 }}
          options={[
            { value: 'All', label: 'All Statuses' },
            { value: 'payment_created', label: 'Created' },
            { value: 'bank_slip_created', label: 'Slip Ready' },
            { value: 'paid', label: 'Paid' },
            { value: 'rejected', label: 'Rejected' },
          ]}
        />

        <Button
          icon={<ReloadOutlined />}
          loading={loading}
          onClick={() => {
            setSearch('');
            setStatusFilter('All');
            setDateRange(todayDateRange());
          }}
        >
          Refresh
        </Button>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Button
            icon={<DownloadOutlined />}
            onClick={exportCSV}
            style={{
              color: '#15803d',
              borderColor: '#86efac',
              background: '#f0fdf4',
              fontWeight: 500,
            }}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* ─── Icon & Status Legend Bar (ahead of count bar) ───────────────── */}
      <div
        style={{
          flexShrink: 0,
          padding: '7px 16px',
          borderBottom: '1px solid #f1f5f9',
          background: '#ffffff',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 16,
          fontSize: 12,
          color: '#475569',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <EyeOutlined style={{ color: '#475569', fontSize: 13 }} />
          <span>View Details</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <FilePdfOutlined style={{ color: '#2563eb', fontSize: 13 }} />
          <span>Slip Print Preview</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <SendOutlined style={{ color: '#7c3aed', fontSize: 13 }} />
          <span>Send to Bank (OVP)</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <CheckSquareOutlined style={{ color: '#059669', fontSize: 13 }} />
          <span>Mark as Completed</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <CloseCircleOutlined style={{ color: '#dc2626', fontSize: 13 }} />
          <span>Reject from Bank</span>
        </span>

        <Divider type="vertical" style={{ height: 14, borderColor: '#cbd5e1' }} />

        <span style={{ color: '#64748b', fontWeight: 500 }}>Status:</span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#16a34a',
              display: 'inline-block',
            }}
          />
          <span>Paid</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#2563eb',
              display: 'inline-block',
            }}
          />
          <span>Slip Ready</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#94a3b8',
              display: 'inline-block',
            }}
          />
          <span>Created</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#dc2626',
              display: 'inline-block',
            }}
          />
          <span>Rejected</span>
        </span>
      </div>

      {/* ─── Showing X of Y Bar ──────────────────────────────────────────── */}
      <div
        style={{
          flexShrink: 0,
          padding: '5px 16px',
          borderBottom: '1px solid #e2e8f0',
          background: '#fafafa',
          fontSize: 12,
          minHeight: 30,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <Text type="secondary" style={{ fontSize: 12 }}>
          {loading
            ? 'Refreshing…'
            : `Showing ${filteredPayments.length} of ${payments.length} payments`}
        </Text>
      </div>

      {/* ─── Table ───────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <Table<PaymentRecord>
          className="supplier-payments-table"
          columns={columns}
          dataSource={filteredPayments.slice(
            (page - 1) * pageSize,
            page * pageSize,
          )}
          rowKey="id"
          loading={loading}
          size="small"
          pagination={false}
          scroll={{ x: 1750, y: 'calc(100vh - 285px)' }}
          onRow={(record) => ({
            style: {
              background:
                record.status === 'PAID'
                  ? 'rgba(240,253,244,0.45)'
                  : record.status === 'BANK_SLIP_CREATED'
                    ? 'rgba(239,246,255,0.45)'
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

      {/* ─── Footer Summary & Pagination ─────────────────────────────────── */}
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
                ? formatCurrency(totalForeign, { currencyCode: singleForeignCurrency })
                : foreignCurrencies.length > 1
                  ? 'Mixed currencies'
                  : '—'}
            </Text>
          </Text>
          <Text style={{ fontSize: 12 }}>
            Local:{' '}
            <Text strong style={{ fontFamily: 'monospace', color: '#059669' }}>
              {formatCurrency(totalLocal, { currencyCode: footerLocalCurrency })}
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

      {/* ─── Modals ──────────────────────────────────────────────────────── */}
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

      <Modal
        title={`Reject Payment — ${rejectPayment?.ref ?? ''}`}
        open={Boolean(rejectPayment)}
        onCancel={() => {
          if (rejecting) return;
          setRejectPayment(null);
          rejectionForm.resetFields();
        }}
        onOk={handleRejectionConfirm}
        okText="Confirm Rejection"
        okButtonProps={{
          danger: true,
          loading: rejecting,
          icon: <CloseCircleOutlined />,
        }}
        cancelButtonProps={{ disabled: rejecting }}
        destroyOnHidden
      >
        {rejectPayment && (
          <>
            <div style={{ marginBottom: 14, fontSize: 12, color: '#475569' }}>
              <div>
                <strong>Rejection Type:</strong> Rejected from Bank
              </div>
              <div>
                <strong>Rejected By:</strong>{' '}
                {user?.username || 'Current authenticated user'}
              </div>
              <div>
                <strong>Rejection Date/Time:</strong> Set by server when confirmed (UTC)
              </div>
              <div style={{ marginTop: 8, color: '#b91c1c' }}>
                Confirming this action changes the payment status and records an audit event.
              </div>
            </div>
            <Form form={rejectionForm} layout="vertical">
              <Form.Item
                name="rejectionReason"
                label="Rejection Reason"
                rules={[
                  { required: true, message: 'Enter a rejection reason.' },
                  {
                    validator: async (_, value) => {
                      if (typeof value !== 'string' || !value.trim()) {
                        throw new Error('Enter a non-whitespace rejection reason.');
                      }
                    },
                  },
                  { max: 500, message: 'Reason cannot exceed 500 characters.' },
                ]}
              >
                <Input.TextArea
                  rows={4}
                  maxLength={500}
                  showCount
                  placeholder="Explain why this payment is being rejected"
                />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>

      <Modal
        title={`Send Payment to Bank — ${sendToBankPayment?.ref ?? ''}`}
        open={Boolean(sendToBankPayment)}
        onCancel={() => {
          setSendToBankPayment(null);
          setOvpFile(null);
          ovpForm.resetFields();
        }}
        onOk={handleSendToBankSubmit}
        okText="Send to Bank"
        okButtonProps={{
          icon: <SendOutlined />,
          loading: sendingToBank,
        }}
        destroyOnHidden
      >
        {sendToBankPayment && (
          <div style={{ marginBottom: 12, fontSize: 12, color: '#475569' }}>
            <div>
              <strong>Supplier:</strong> {sendToBankPayment.supplier_name}
            </div>
            <div>
              <strong>Bank:</strong> {sendToBankPayment.bank_name}
            </div>
            <div>
              <strong>Amount:</strong>{' '}
              {formatCurrency(sendToBankPayment.foreign_amount, {
                currencyCode: sendToBankPayment.currency,
              })}
            </div>
          </div>
        )}

        <Form form={ovpForm} layout="vertical">
          <Form.Item
            name="sent_date"
            label="Sent Date"
            rules={[{ required: true, message: 'Please select sent date' }]}
          >
            <DatePicker
              format="DD/MM/YYYY"
              style={{ width: '100%' }}
              disabledDate={(current) =>
                current && current > dayjs(todayYmd()).endOf('day')
              }
            />
          </Form.Item>

          <Form.Item
            name="reference_number"
            label="OVP / Bank Reference Number"
          >
            <Input
              placeholder="Enter OVP or bank transfer reference"
              maxLength={100}
            />
          </Form.Item>

          <Form.Item label="OVP Document (Optional)">
            <Upload
              maxCount={1}
              beforeUpload={(file) => {
                setOvpFile(file);
                return false;
              }}
              onRemove={() => setOvpFile(null)}
              accept=".pdf,.jpg,.jpeg,.png"
            >
              <Button icon={<UploadOutlined />} size="small">
                Attach OVP Copy (PDF / Image)
              </Button>
            </Upload>
          </Form.Item>

          <Form.Item name="remarks" label="Remarks">
            <Input.TextArea
              rows={2}
              placeholder="Optional notes..."
              maxLength={500}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default SupplierPayments;