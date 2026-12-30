// frontend/src/features/ap/SupplierPayments.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Button,
  Input,
  Segmented,
  Table,
  Tag,
  Typography,
  Tooltip,
  Empty,
  Modal,
  Form,
  DatePicker,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DownloadOutlined,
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
import { ApPageLayout, ROW_COLORS, swatch } from './components/ApPageLayout';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import { useAuth } from '../../context/AuthContext';
import { formatDate, formatDateTimeUtc } from '../../lib/dateFormat';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Text } = Typography;

const isSpi = (r: any) => String(r.purchase?.againstType ?? '').toUpperCase() === 'SPI';
const spiNo = (r: any): string =>
  r.purchase?.proformaInvoiceNumber || (isSpi(r) ? r.purchase.invoiceNumber : '') || '';
const ciNo = (r: any): string => (isSpi(r) ? '' : r.purchase?.invoiceNumber || r.ref || '');

// ─── Types ────────────────────────────────────────────────────────────────────

interface PaymentRecord {
  id: number;
  purchase?: any;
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
          purchase: p.purchase,
          ref: p.ref || p.invoice_number || `PFI-${String(p.id).padStart(6, '0')}`,
          supplier_name: p.supplier_name || 'Unknown',
          bank_name: p.bank_name || 'N/A',
          payment_mode: p.payment_mode || 'N/A',
          currency: p.currency || getDefaultCurrencyCode(),
          requested_payment_amount: foreignAmount,
          total_invoice_amount: foreignAmount,
          remaining_amount: Number(p.remaining_amount || 0),
          status: normalizeStatus(p.status ?? p.payment_status),
          requested_at: p.updated_at || '',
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
        if (statusFilter === 'bank_slip_created' &&
          ['PAID', 'PAYMENT_CREATED', 'REJECTED', 'REJECTED_FROM_BANK'].includes(s)) return false;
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
        spiNo(p).toLowerCase().includes(q) ||
        p.supplier_name.toLowerCase().includes(q) ||
        p.bank_name.toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter]);


  // Amounts are never added across currencies.
  const totalsBy = (ccy: (r: PaymentRecord) => string, amount: (r: PaymentRecord) => number) =>
    Array.from(new Set(filteredPayments.map(ccy))).map((c) => (
      <div key={c}>
        {formatCurrency(filteredPayments.filter((r) => ccy(r) === c).reduce((s, r) => s + amount(r), 0), { currencyCode: c })}
      </div>
    ));

  // ─── CSV Export ───────────────────────────────────────────────────────────

  const exportCSV = () => {
    const headers = [
      'SPI No.',
      'CI No.',
      'Invoice Date',
      'Total CI/SPI Amount',
      'Invoice FX Rate',
      'FX Converted (Local)',
      'Paid',
      'Posting',
      'Payment Request Date',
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
      spiNo(p),
      ciNo(p),
      p.purchase?.invoiceDate ? fmtDate(p.purchase.invoiceDate) : '',
      p.purchase?.commercialInvoiceAmount ?? '',
      p.purchase?.invoiceFxRate ?? '',
      p.purchase?.fxConvertedAmount ?? '',
      p.purchase?.paidAmount ?? '',
      p.purchase?.postingStatus ?? '',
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
      title: 'SPI NO.',
      key: 'spi',
      fixed: 'left',
      width: 145,
      sorter: (a, b) => spiNo(a).localeCompare(spiNo(b)),
      render: (_: unknown, r) => spiNo(r)
        ? <a className="font-mono font-semibold" style={{ fontSize: 12 }} onClick={() => handleViewDetails(r)}>{spiNo(r)}</a>
        : '—',
    },
    {
      title: 'CI NO.',
      key: 'ci',
      fixed: 'left',
      width: 140,
      sorter: (a, b) => ciNo(a).localeCompare(ciNo(b)),
      render: (_: unknown, r) => (
        <div>
          {ciNo(r)
            ? <a className="font-mono font-semibold" style={{ fontSize: 12 }} onClick={() => handleViewDetails(r)}>{ciNo(r)}</a>
            : '—'}
          {r.ovp_reference_no && <div style={{ fontSize: 11, color: '#64748b' }}>OVP: {r.ovp_reference_no}</div>}
        </div>
      ),
    },
    {
      title: 'INVOICE DATE',
      key: 'invoice_date',
      width: 115,
      render: (_: unknown, r) => (r.purchase?.invoiceDate ? fmtDate(r.purchase.invoiceDate) : '—'),
    },
    {
      title: 'PAYMENT REQUEST DATE',
      dataIndex: 'requested_at',
      key: 'requested_at',
      width: 155,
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
      title: 'PAYMENT AMT',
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
      title: 'TOTAL CI/SPI',
      key: 'ci_total',
      width: 145,
      align: 'right',
      render: (_: unknown, r) => r.purchase
        ? formatCurrency(r.purchase.commercialInvoiceAmount, { currencyCode: r.purchase.currency })
        : '—',
    },
    {
      title: 'INVOICE FX RATE',
      key: 'invoice_fx',
      width: 135,
      align: 'right',
      render: (_: unknown, r) => r.purchase?.fxRateMissing
        ? <Tag color="red" style={{ margin: 0 }}>Missing</Tag>
        : r.purchase?.invoiceFxRate != null ? Number(r.purchase.invoiceFxRate).toFixed(6) : '—',
    },
    {
      title: 'FX CONVERTED (INVOICE)',
      key: 'invoice_local',
      width: 185,
      align: 'right',
      render: (_: unknown, r) => r.purchase?.fxConvertedAmount != null
        ? formatCurrency(r.purchase.fxConvertedAmount, { currencyCode: r.purchase.localCurrency })
        : '—',
    },
    {
      title: 'PAID',
      key: 'paid',
      width: 130,
      align: 'right',
      render: (_: unknown, r) => r.purchase
        ? formatCurrency(r.purchase.paidAmount, { currencyCode: r.purchase.currency })
        : '—',
    },
    {
      title: 'POSTING',
      key: 'posting',
      width: 110,
      align: 'center',
      render: (_: unknown, r) => r.purchase ? (
        <Tag color={r.purchase.postingStatus === 'POSTED' ? 'green' : 'orange'} style={{ margin: 0 }}>
          {r.purchase.postingStatus === 'POSTED' ? 'Posted' : 'Not Posted'}
        </Tag>
      ) : '—',
    },
    {
      title: (
        <Tooltip title="Payment FX rate (foreign → local)">
          <span>PAYMENT FX RATE</span>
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
      title: 'PAYMENT (LOCAL)',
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

  return (
    <>
      <style>{`
        .sp-paid > td { background: #dcfce7 !important; }
        .sp-rejected > td { background: #fee2e2 !important; }
        .sp-bank > td { background: #dbeafe !important; }
        .sp-created > td { background: #fef9c3 !important; }
      `}</style>
      <ApPageLayout
        title="Supplier Payments"
        count={filteredPayments.length}
        loading={loading}
        onRefresh={fetchPayments}
        search={
          <Input size="small" prefix={<SearchOutlined />} placeholder="SPI, CI, supplier or bank"
            value={search} onChange={(e) => setSearch(e.target.value)} allowClear style={{ width: 230 }} />
        }
        filters={
          <>
            <DateRangeFilter size="small" style={{ width: 230 }} allowClear={false}
              value={[dayjs(dateRange[0]), dayjs(dateRange[1])]}
              onChange={(d) => d?.[0] && d?.[1] &&
                setDateRange([d[0].format(DATE_FILTER_API_FORMAT), d[1].format(DATE_FILTER_API_FORMAT)])} />
            <Segmented size="small" value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)}
              options={([
                ['All', 'All', ''],
                ['payment_created', 'Created', ROW_COLORS.unpaid],
                ['bank_slip_created', 'Slip / At bank', ROW_COLORS.progress],
                ['paid', 'Paid', ROW_COLORS.paid],
                ['rejected', 'Rejected', ROW_COLORS.rejected],
              ] as const).map(([value, label, color]) => {
                const count = payments.filter((x) =>
                  value === 'All' ? true
                    : value === 'payment_created' ? x.status === 'PAYMENT_CREATED'
                    : value === 'paid' ? x.status === 'PAID'
                    : value === 'rejected' ? x.status.startsWith('REJECTED')
                    : !['PAID', 'PAYMENT_CREATED'].includes(x.status) && !x.status.startsWith('REJECTED')).length;
                const text = `${label} (${count})`;
                return { value, label: color ? swatch(color, text) : text };
              })} />
            <Button size="small" type="link"
              onClick={() => { setSearch(''); setStatusFilter('All'); setDateRange(todayDateRange()); }}>
              Clear
            </Button>
          </>
        }
        actions={<Button size="small" icon={<DownloadOutlined />} onClick={exportCSV}>Export CSV</Button>}
        legend={[
          { icon: <EyeOutlined />, label: 'View details', color: '#64748B' },
          { icon: <FilePdfOutlined />, label: 'Slip print preview', color: '#2563eb' },
          { icon: <SendOutlined />, label: 'Send to bank (OVP)', color: '#7c3aed' },
          { icon: <CheckSquareOutlined />, label: 'Mark as completed', color: '#059669' },
          { icon: <CloseCircleOutlined />, label: 'Reject from bank', color: '#dc2626' },
        ]}
        totals={[
          { label: 'Payment amount', value: totalsBy((r) => r.currency, (r) => r.foreign_amount) },
          { label: 'Local', value: totalsBy((r) => r.local_currency, (r) => r.local_amount ?? 0) },
        ]}
      >
        {(error || slipError) && <div className="px-3 py-1 text-xs text-red-700 bg-red-50">{error || slipError}</div>}
        <Table<PaymentRecord>
          className="purchase-expense-table"
          columns={columns}
          dataSource={filteredPayments}
          rowKey="id"
          size="small"
          tableLayout="fixed"
          loading={loading}
          scroll={{ x: 2600, y: 'calc(100vh - 290px)' }}
          pagination={{ defaultPageSize: 50, showSizeChanger: true, size: 'small' }}
          rowClassName={(r) =>
            r.status === 'PAID' ? 'ap-row-paid'
              : r.status.startsWith('REJECTED') ? 'ap-row-rejected'
                : r.status === 'PAYMENT_CREATED' ? 'ap-row-unpaid' : 'ap-row-progress'}
          locale={{ emptyText: 'No payments match the current filters' }}
        />
      </ApPageLayout>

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
    </>
  );
};

export default SupplierPayments;