import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Badge,
  Button,
  Input,
  Form,
  DatePicker,
  Upload,
  message,
  Modal,
  Popover,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  SearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  EyeOutlined,
  PlusOutlined,
  BankOutlined,
  FilePdfOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
  FilterOutlined,
  SendOutlined,
  UploadOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

import { getAgentInvoices, AgentInvoice } from '../../lib/agentInvoiceApi';
import AgentInvoiceDetailsModal from './AgentInvoiceDetailsModal';
import AgentInvoicePaymentModal from './AgentInvoicePaymentModal';
import AgentPaymentConfirmationModal from './AgentPaymentConfirmationModal';

import api from '../../lib/api';
import { openPdfPrintPreview } from '../../lib/pdfPrintPreview';
import { formatCurrency as formatCurrencyFromMaster } from '../../lib/currencyFormatting';
import { formatDate as formatDisplayDate, todayYmd } from '../../lib/dateFormat';

import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import {
  CASHIER_API_DATE_FORMAT,
  CASHIER_DISPLAY_DATE_FORMAT,
} from '../cashier/components/CashierDateRangeFilter';

import { ApPageLayout } from '../ap/components/ApPageLayout';

const { Text } = Typography;

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

const actionBtnStyle = (color: string): React.CSSProperties => ({ color });

const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
};

const MONO: React.CSSProperties = {
  fontFamily: 'monospace',
  fontSize: 12,
};

function formatDate(val: string | null | undefined): string {
  return formatDisplayDate(val);
}

function formatAmount(
  val: string | number | null | undefined,
  currencyCode?: string | null,
): string {
  return val == null || !Number.isFinite(Number(val))
    ? '—'
    : formatCurrencyFromMaster(val, { currencyCode });
}

const PAYMENT_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'ACCOUNTED', label: 'Accounted' },
  { value: 'PAYMENT_CREATED', label: 'Payment Created' },
  { value: 'BANK_SLIP_GENERATED', label: 'Bank Slip Generated' },
  { value: 'OVP_SENT', label: 'Sent to Bank' },
  { value: 'BANK_REJECTED', label: 'Bank Rejected' },
  { value: 'PAID', label: 'Paid' },
];

const TRANSACTION_OPTIONS = [
  { value: 'local', label: 'Domestic' },
  { value: 'international', label: 'International' },
];

const FilterField: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <div>
    <Text
      type="secondary"
      style={{
        display: 'block',
        fontSize: 11,
        marginBottom: 3,
      }}
    >
      {label}
    </Text>
    {children}
  </div>
);

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

const AgentInvoices: React.FC = () => {
  const [invoices, setInvoices] = useState<AgentInvoice[]>([]);
  const [loading, setLoading] = useState(true);

  // Search
  const [search, setSearch] = useState('');

  // Filters
  const [dateRange, setDateRange] = useState<[string, string] | null>(null);
  const [paymentStatuses, setPaymentStatuses] = useState<string[]>([]);
  const [transactionTypes, setTransactionTypes] = useState<string[]>([]);

  // Action state
  const [slipGeneratingId, setSlipGeneratingId] = useState<number | null>(null);
  const [paidIds, setPaidIds] = useState<Set<number>>(new Set());

  // Send-to-bank (OVP) modal state
  const [sendToBankPayment, setSendToBankPayment] = useState<any>(null);
  const [sendingToBank, setSendingToBank] = useState(false);
  const [ovpForm] = Form.useForm();
  const [ovpFile, setOvpFile] = useState<File | null>(null);

  // Details modal
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedNo, setSelectedNo] = useState('');

  // Payment modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPaymentData, setSelectedPaymentData] = useState<any>(null);

  // Payment confirmation modal
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [selectedPaymentRecord, setSelectedPaymentRecord] = useState<any>(null);

  // ---------------------------------------------------------------------------
  // Fetch invoices
  // ---------------------------------------------------------------------------

  const fetchInvoices = useCallback(async () => {
    setLoading(true);

    try {
      const [data, paymentResponse] = await Promise.all([
        getAgentInvoices(),
        api.get('/agent-payments').catch(() => ({ data: [] })),
      ]);
      const payments = Array.isArray(paymentResponse.data) ? paymentResponse.data : [];
      const paymentByWaitingId = new Map<number, any>(
        payments.map((payment: any) => [Number(payment.payment_waiting_id), payment]),
      );
      setInvoices((data ?? []).map((invoice: AgentInvoice) => {
        const payment = paymentByWaitingId.get(Number(invoice.payment_waiting_id));
        return payment ? ({
          ...invoice,
          payment_id: payment.id,
          payment_status: payment.payment_status ?? invoice.payment_status,
          bank_status: payment.bank_status ?? 'PENDING',
          ovp_sent: Boolean(payment.ovp_sent),
          ovp_sent_date: payment.ovp_sent_date ?? null,
          ovp_reference_no: payment.ovp_reference_no ?? null,
          ovp_document_name: payment.ovp_document_name ?? null,
        } as AgentInvoice) : invoice;
      }));
    } catch (err) {
      console.error('Failed to fetch agent invoices:', err);
      message.error('Failed to load agent invoices');
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  // ---------------------------------------------------------------------------
  // Filter helpers
  // ---------------------------------------------------------------------------

  const applyFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return invoices.filter((inv) => {
      // Search
      const matchesSearch =
        !q ||
        (inv.invoice_number ?? '').toLowerCase().includes(q) ||
        (inv.agent_name ?? '').toLowerCase().includes(q) ||
        (inv.supplier_name ?? '').toLowerCase().includes(q) ||
        (inv.order_for ?? '').toLowerCase().includes(q) ||
        (inv.bank_name ?? '').toLowerCase().includes(q) ||
        (inv.remark ?? '').toLowerCase().includes(q);

      // Invoice date
      let matchesDate = true;

      if (dateRange) {
        if (!inv.invoice_date) {
          matchesDate = false;
        } else {
          const invoiceDate = dayjs(inv.invoice_date);

          matchesDate =
            invoiceDate.isValid() &&
            !invoiceDate.isBefore(dayjs(dateRange[0]), 'day') &&
            !invoiceDate.isAfter(dayjs(dateRange[1]), 'day');
        }
      }

      // Payment status
      const status = String(inv.payment_status || 'PENDING').toUpperCase();

      const matchesPaymentStatus =
        paymentStatuses.length === 0 ||
        paymentStatuses.includes(status);

      // Domestic / International
      const transactionType = String(
        inv.transaction_type || 'local',
      ).toLowerCase();

      const matchesTransaction =
        transactionTypes.length === 0 ||
        transactionTypes.includes(transactionType);

      return (
        matchesSearch &&
        matchesDate &&
        matchesPaymentStatus &&
        matchesTransaction
      );
    });
  }, [
    invoices,
    search,
    dateRange,
    paymentStatuses,
    transactionTypes,
  ]);

  // ---------------------------------------------------------------------------
  // Totals
  // ---------------------------------------------------------------------------

  const totals = useMemo(
    () => ({
      total_amount: filtered.reduce(
        (sum, inv) => sum + Number(inv.total_amount ?? 0),
        0,
      ),

      amount_need_to_pay: filtered.reduce(
        (sum, inv) => sum + Number(inv.amount_need_to_pay ?? 0),
        0,
      ),
    }),
    [filtered],
  );

  // ---------------------------------------------------------------------------
  // Active filter chips
  // ---------------------------------------------------------------------------

  const chips = [
    ...(dateRange
      ? [
          {
            key: 'date',
            label: `${dayjs(dateRange[0]).format(
              CASHIER_DISPLAY_DATE_FORMAT,
            )} - ${dayjs(dateRange[1]).format(
              CASHIER_DISPLAY_DATE_FORMAT,
            )}`,
            remove: () => setDateRange(null),
          },
        ]
      : []),

    ...paymentStatuses.map((status) => ({
      key: `payment-${status}`,
      label:
        PAYMENT_STATUS_OPTIONS.find((o) => o.value === status)?.label ??
        status,
      remove: () =>
        setPaymentStatuses((prev) => prev.filter((x) => x !== status)),
    })),

    ...transactionTypes.map((type) => ({
      key: `transaction-${type}`,
      label:
        TRANSACTION_OPTIONS.find((o) => o.value === type)?.label ?? type,
      remove: () =>
        setTransactionTypes((prev) => prev.filter((x) => x !== type)),
    })),
  ];

  const hasActiveFilters =
    chips.length > 0 || search.trim().length > 0;

  const resetFilters = () => {
    setSearch('');
    setDateRange(null);
    setPaymentStatuses([]);
    setTransactionTypes([]);
  };

  // ---------------------------------------------------------------------------
  // Generate bank slip
  // ---------------------------------------------------------------------------

  const handleGenerateBankSlip = (record: AgentInvoice) => {
    if (!record.payment_waiting_id) {
      message.error('Payment waiting ID is missing');
      return;
    }

    Modal.confirm({
      title: 'Generate Bank Slip?',
      content: `Generate bank slip for invoice ${record.invoice_number}?`,
      okText: 'Generate Bank Slip',
      cancelText: 'Cancel',
      okButtonProps: { loading: slipGeneratingId === record.payment_waiting_id },

      onOk: async () => {
        try {
          setSlipGeneratingId(record.payment_waiting_id);

          console.log(
            '[AgentInvoices] Starting bank-slip generation',
            { paymentWaitingId: record.payment_waiting_id, invoiceNo: record.invoice_number },
          );

          const check = await api.get(
            `/agent-payments/check/${record.payment_waiting_id}`,
          );

          const paymentId = check.data?.payment_id;

          if (!paymentId) {
            throw new Error('No payment record found for this invoice');
          }

          console.log('[AgentInvoices] Payment found', { paymentId });

          await api.post(
            `/agent-payments/${paymentId}/generate-bank-slip`,
          );

          const slip = await api.get(
            `/agent-payments/${paymentId}/bank-slip`,
            { responseType: 'blob' },
          );

          await openPdfPrintPreview(async () => slip.data);

          message.success('Bank slip generated successfully');
          await fetchInvoices();
        } catch (err: any) {
          console.error('[AgentInvoices] Bank-slip generation failed:', err);

          message.error(
            err?.response?.data?.message ||
              err?.response?.data?.detail ||
              err?.message ||
              'Failed to generate bank slip',
          );
        } finally {
          setSlipGeneratingId(null);
        }
      },
    });
  };

  // ---------------------------------------------------------------------------
  // Send to Bank (OVP) — mirrors AP supplier payment workflow
  // ---------------------------------------------------------------------------

  const openSendToBankModal = (record: AgentInvoice) => {
    const paymentId = Number((record as any).payment_id);
    if (!paymentId) {
      message.error('Agent payment record was not found. Refresh and try again.');
      return;
    }
    setSendToBankPayment({ ...record, id: paymentId });
    setOvpFile(null);
    ovpForm.setFieldsValue({
      sent_date: dayjs((record as any).ovp_sent_date || todayYmd()),
      reference_number: (record as any).ovp_reference_no || '',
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
      if (values.reference_number?.trim()) formData.append('reference_number', values.reference_number.trim());
      if (values.remarks?.trim()) formData.append('remarks', values.remarks.trim());
      if (ovpFile) formData.append('document', ovpFile);

      await api.patch(`/agent-payments/${sendToBankPayment.id}/ovp`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      message.success(`Agent payment ${sendToBankPayment.invoice_number} marked as Sent to Bank`);
      setSendToBankPayment(null);
      setOvpFile(null);
      ovpForm.resetFields();
      await fetchInvoices();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err?.response?.data?.message || err?.response?.data?.detail || err?.message || 'Failed to send payment to bank');
    } finally {
      setSendingToBank(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Reject bank-sent payment
  // ---------------------------------------------------------------------------

  const rejectBankSentPayment = (record: AgentInvoice) => {
    const paymentId = Number((record as any).payment_id);
    if (!paymentId) {
      message.error('Payment record not found');
      return;
    }

    let rejectionReason = '';
    Modal.confirm({
      title: 'Reject Bank Payment?',
      content: (
        <div>
          <p>
            Reject the bank submission for invoice <strong>{record.invoice_number}</strong>?
          </p>
          <Input.TextArea
            rows={3}
            maxLength={500}
            showCount
            placeholder="Enter rejection reason (required)"
            onChange={(event) => {
              rejectionReason = event.target.value;
            }}
          />
        </div>
      ),
      okText: 'Reject Payment',
      okButtonProps: { danger: true },
      cancelText: 'Cancel',
      onOk: async () => {
        const reason = rejectionReason.trim();
        if (!reason) {
          message.error('Please enter a rejection reason');
          return Promise.reject(new Error('Rejection reason is required'));
        }

        try {
          await api.patch(`/agent-payments/${paymentId}/reject`, {
            reason,
          });
          message.success(`Bank payment for ${record.invoice_number} rejected`);
          await fetchInvoices();
        } catch (error: any) {
          message.error(
            error?.response?.data?.message || 'Failed to reject bank payment',
          );
          return Promise.reject(error);
        }
      },
    });
  };

  // ---------------------------------------------------------------------------
  // Payment status helpers
  // ---------------------------------------------------------------------------

  const hasPaymentMade = (inv: AgentInvoice): boolean => {
    return (
      inv.payment_status === 'PAID' ||
      inv.payment_status === 'PAYMENT_CREATED' ||
      inv.payment_status === 'BANK_SLIP_GENERATED' ||
      String(inv.payment_status || '') === 'OVP_SENT' ||
      !!(inv as any).payment_id ||
      !!(inv as any).payment_voucher_id ||
      paidIds.has(inv.payment_waiting_id)
    );
  };

  // ---------------------------------------------------------------------------
  // Details modal
  // ---------------------------------------------------------------------------

  const openDetailsModal = (inv: AgentInvoice) => {
    setSelectedId(inv.payment_waiting_id);
    setSelectedNo(inv.invoice_number || '');
  };

  const closeDetailsModal = () => {
    setSelectedId(null);
    setSelectedNo('');
  };

  // ---------------------------------------------------------------------------
  // Payment modal
  // ---------------------------------------------------------------------------

  const openPaymentModal = (inv: AgentInvoice) => {
    setSelectedPaymentData({
      ...inv,
      remaining_amount: Number(inv.amount_need_to_pay ?? 0),
      remaining_amount_local: inv.amount_need_to_pay_local,
      currency_code: inv.currency_code,
      local_currency: inv.local_currency,
      invoice_fx_rate: inv.invoice_fx_rate,
      fx_rate_missing: inv.fx_rate_missing,

      supplier_category:
        (inv.transaction_type ?? '').toLowerCase() === 'international'
          ? 'INTERNATIONAL'
          : 'LOCAL',
    });

    setPaymentModalOpen(true);
  };

  const closePaymentModal = () => {
    setPaymentModalOpen(false);
    setSelectedPaymentData(null);
  };

  // ---------------------------------------------------------------------------
  // PDF preview
  // ---------------------------------------------------------------------------

  const openPaymentPdf = async (
    record: AgentInvoice,
    type: 'voucher' | 'bank-slip',
  ) => {
    try {
      await openPdfPrintPreview(async () => {
        const check = await api.get(
          `/agent-payments/check/${record.payment_waiting_id}`,
        );

        const paymentId = check.data.payment_id;

        if (!paymentId) {
          throw new Error('Payment not found');
        }

        const endpoint =
          type === 'bank-slip'
            ? `/agent-payments/${paymentId}/bank-slip`
            : `/agent-payments/${paymentId}/pdf`;

        const res = await api.get(endpoint, {
          responseType: 'blob',
        });

        return res.data;
      });

      message.success(
        type === 'bank-slip'
          ? 'Bank slip print preview opened'
          : 'Payment voucher print preview opened',
      );
    } catch (err: any) {
      message.error(
        err?.response?.data?.message ||
          err?.response?.data?.detail ||
          err?.message ||
          'Failed to open PDF preview',
      );
    }
  };

  // ---------------------------------------------------------------------------
  // Confirm payment
  // ---------------------------------------------------------------------------

  const openConfirmPayment = async (record: AgentInvoice) => {
    try {
      const check = await api.get(
        `/agent-payments/check/${record.payment_waiting_id}`,
      );

      if (!check.data.payment_id) {
        throw new Error('Payment record not found');
      }

      setSelectedPaymentRecord({
        ...record,
        payment_id: check.data.payment_id,
      });

      setConfirmModalOpen(true);
    } catch {
      message.error('Payment record not found');
    }
  };

  // ---------------------------------------------------------------------------
  // Export CSV
  // ---------------------------------------------------------------------------

  const exportCSV = () => {
    const headers = [
      'Invoice No',
      'Date',
      'Total Amount',
      'Outstanding',
      'Agent Name',
      'Transaction',
      'Currency',
      'FX Rate',
      'Local Amount',
      'Payment Status',
      'Bank',
      'Order For',
      'Remark',
    ];

    const rows = filtered.map((inv) => [
      inv.invoice_number || '',
      formatDate(inv.invoice_date),
      Number(inv.total_amount ?? 0).toFixed(2),
      Number(inv.amount_need_to_pay ?? 0).toFixed(2),
      inv.agent_name || inv.supplier_name || '',
      inv.transaction_type ?? '',
      inv.currency_code ?? '',
      inv.invoice_fx_rate ?? '',
      inv.total_amount_local ?? '',
      inv.payment_status || 'PENDING',
      inv.bank_name ?? '',
      inv.order_for ?? '',
      inv.remark ?? '',
    ]);

    // Escape CSV cells and prevent spreadsheet formula execution.
    const csvCell = (value: unknown) => {
      const str = String(value ?? '');

      const safe =
        /^[=+\-@]/.test(str) ? `'${str}` : str;

      return `"${safe.replace(/"/g, '""')}"`;
    };

    const csv = [headers, ...rows]
      .map((row) => row.map(csvCell).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF', csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = `agent-invoices-${todayYmd()}.csv`;
    a.click();

    URL.revokeObjectURL(url);

    message.success(`Exported ${filtered.length} invoices`);
  };

  // ---------------------------------------------------------------------------
  // Table columns
  // ---------------------------------------------------------------------------

  const columns: ColumnsType<AgentInvoice> = [
    {
      title: 'Invoice No',
      dataIndex: 'invoice_number',
      key: 'invoice_number',
      width: 145,
      fixed: 'left',
      ellipsis: true,
      sorter: (a, b) =>
        (a.invoice_number || '').localeCompare(b.invoice_number || ''),
      render: (val: string) => (
        <Text
          strong
          style={{
            ...MONO,
            color: '#2563eb',
          }}
        >
          {val || '—'}
        </Text>
      ),
    },

    {
      title: 'Date',
      dataIndex: 'invoice_date',
      key: 'invoice_date',
      width: 105,
      align: 'center',
      sorter: (a, b) =>
        new Date(a.invoice_date ?? 0).getTime() -
        new Date(b.invoice_date ?? 0).getTime(),
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {formatDate(val)}
        </span>
      ),
    },

    {
      title: 'Agent Name',
      dataIndex: 'agent_name',
      key: 'agent_name',
      width: 170,
      ellipsis: true,
      sorter: (a, b) =>
        (a.agent_name || '').localeCompare(b.agent_name || ''),
      render: (val: string | null) => (
        <Tooltip title={val || ''}>
          <span
            className="font-medium text-slate-800"
            style={{ fontSize: 12 }}
          >
            {val || '—'}
          </span>
        </Tooltip>
      ),
    },

    {
      title: 'Total Amt',
      dataIndex: 'total_amount',
      key: 'total_amount',
      width: 145,
      align: 'right',
      sorter: (a, b) =>
        Number(a.total_amount ?? 0) - Number(b.total_amount ?? 0),
      render: (val, record) => (
        <Text style={MONO}>
          {formatAmount(val, record.currency_code)}
        </Text>
      ),
    },

    {
      title: 'CCY',
      dataIndex: 'currency_code',
      key: 'currency_code',
      width: 70,
      align: 'center',
      render: (val: string | null) => (
        <Tag style={TAG_STYLE}>
          {val || '—'}
        </Tag>
      ),
    },

    {
      title: 'FX Rate',
      dataIndex: 'invoice_fx_rate',
      key: 'invoice_fx_rate',
      width: 105,
      align: 'right',
      render: (val: number | null, record: any) => {
        if (record.fx_rate_missing) {
          return (
            <Tag color="red" style={TAG_STYLE}>
              Missing
            </Tag>
          );
        }

        if (val == null) return '—';

        return (
          <Text style={MONO}>
            {Number(val).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 6,
            })}
          </Text>
        );
      },
    },

    {
      title: 'Local Amt',
      dataIndex: 'total_amount_local',
      key: 'total_amount_local',
      width: 145,
      align: 'right',
      render: (val: number | null, record: any) => (
        <Text style={MONO}>
          {val == null
            ? '—'
            : formatAmount(val, record.local_currency)}
        </Text>
      ),
    },

    {
      title: 'Outstanding',
      dataIndex: 'amount_need_to_pay',
      key: 'amount_need_to_pay',
      width: 145,
      align: 'right',
      sorter: (a, b) =>
        Number(a.amount_need_to_pay ?? 0) -
        Number(b.amount_need_to_pay ?? 0),
      render: (val, record) => {
        const amount = Number(val ?? 0);

        return (
          <Text
            strong
            style={{
              ...MONO,
              color: amount > 0 ? '#ea580c' : '#16a34a',
            }}
          >
            {formatAmount(val, record.currency_code)}
          </Text>
        );
      },
    },

    {
      title: 'Payment',
      key: 'payment_status',
      width: 155,
      align: 'center',
      render: (_, record) => {
        const status = String(
          record.payment_status || 'PENDING',
        ).toUpperCase();

        const colorMap: Record<string, string> = {
          PAID: 'green',
          ACCOUNTED: 'blue',
          PAYMENT_CREATED: 'cyan',
          BANK_SLIP_GENERATED: 'purple',
          BANK_REJECTED: 'red',
        };

        return (
          <Tag
            color={colorMap[status] ?? 'orange'}
            style={{
              ...TAG_STYLE,
              fontWeight: 500,
            }}
          >
            {status.replace(/_/g, ' ')}
          </Tag>
        );
      },
    },

    {
      title: 'Transaction',
      dataIndex: 'transaction_type',
      key: 'transaction_type',
      width: 115,
      align: 'center',
      render: (val: string | null) => {
        const international =
          (val ?? '').toLowerCase() === 'international';

        return (
          <Tag
            color={international ? 'blue' : 'green'}
            style={{
              ...TAG_STYLE,
              borderRadius: 99,
            }}
          >
            {international ? 'International' : 'Domestic'}
          </Tag>
        );
      },
    },

    {
      title: 'Bank',
      dataIndex: 'bank_name',
      key: 'bank_name',
      width: 150,
      ellipsis: true,
      render: (val: string | null, record) => (
        <Tooltip title={val || ''}>
          <span style={{ fontSize: 12 }} className="text-slate-600">
            {val ||
              ((record as any).bank_key
                ? `#${(record as any).bank_key}`
                : '—')}
          </span>
        </Tooltip>
      ),
    },

    {
      title: 'Actions',
      key: 'actions',
      width: 170,
      align: 'center',
      fixed: 'right',

      render: (_, record) => {
        const hasOutstanding =
          Number(record.amount_need_to_pay ?? 0) > 0;

        const paymentAlreadyMade = hasPaymentMade(record);

        const isInternational =
          (record.transaction_type ?? '').toLowerCase() ===
          'international';

        const canGenerateBankSlip =
          isInternational &&
          record.payment_status === 'PAYMENT_CREATED';

        const canDownloadBankSlip =
          isInternational &&
          (
            record.payment_status === 'BANK_SLIP_GENERATED' ||
            record.payment_status === 'PAID' ||
            String(record.payment_status || '') === 'OVP_SENT'
          );

        const canSendToBank =
          isInternational && record.payment_status === 'BANK_SLIP_GENERATED' &&
          !(record as any).ovp_sent;

        const canConfirmPayment =
          isInternational &&
          ['BANK_SLIP_GENERATED', 'OVP_SENT'].includes(record.payment_status || '');

        const canDownloadPaymentVoucher =
          record.payment_status === 'PAID' ||
          (!isInternational && paymentAlreadyMade);

        return (
          <Space size={2}>
            <Tooltip title="View Invoice Details">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle('#64748B')}
                onClick={() => openDetailsModal(record)}
              />
            </Tooltip>

            {!paymentAlreadyMade && (
              <Tooltip
                title={
                  !hasOutstanding
                    ? 'No outstanding amount'
                    : 'Create Payment Voucher'
                }
              >
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={!hasOutstanding}
                  style={actionBtnStyle(
                    hasOutstanding ? '#1677FF' : '#bfbfbf',
                  )}
                  onClick={() => openPaymentModal(record)}
                />
              </Tooltip>
            )}

            {canGenerateBankSlip && (
              <Tooltip title="Generate Bank Slip">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<BankOutlined />}
                  loading={
                    slipGeneratingId === record.payment_waiting_id
                  }
                  style={actionBtnStyle('#FA8C16')}
                  onClick={() => handleGenerateBankSlip(record)}
                />
              </Tooltip>
            )}

            {canDownloadBankSlip && (
              <Tooltip title="Bank Slip Print Preview">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FilePdfOutlined />}
                  style={actionBtnStyle('#722ED1')}
                  onClick={() => openPaymentPdf(record, 'bank-slip')}
                />
              </Tooltip>
            )}

            {canSendToBank && (
              <Tooltip title="Send to Bank (OVP)">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<SendOutlined />}
                  style={actionBtnStyle('#1677FF')}
                  onClick={() => openSendToBankModal(record)}
                />
              </Tooltip>
            )}

            {(record as any).ovp_sent && record.payment_status !== 'BANK_REJECTED' && (
              <Tooltip title={`Sent to Bank on ${formatDate((record as any).ovp_sent_date)}${(record as any).ovp_reference_no ? ` · Ref: ${(record as any).ovp_reference_no}` : ''}`}>
                <Tag color="blue" style={TAG_STYLE}>OVP SENT</Tag>
              </Tooltip>
            )}

            {record.payment_status === 'OVP_SENT' && (
              <Tooltip title="Reject Bank Payment">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  danger
                  icon={<CloseCircleOutlined />}
                  onClick={() => rejectBankSentPayment(record)}
                />
              </Tooltip>
            )}

            {record.payment_status === 'BANK_REJECTED' && (
              <Tag color="red" style={TAG_STYLE}>BANK REJECTED</Tag>
            )}

            {canConfirmPayment && (
              <Tooltip title="Confirm Payment">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<CheckCircleOutlined />}
                  style={actionBtnStyle('#52C41A')}
                  onClick={() => openConfirmPayment(record)}
                />
              </Tooltip>
            )}

            {/* {canDownloadPaymentVoucher && (
              <Tooltip title="Payment Voucher Print Preview">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FileDoneOutlined />}
                  style={actionBtnStyle('#13C2C2')}
                  onClick={() => openPaymentPdf(record, 'voucher')}
                />
              </Tooltip>
            )} */}
          </Space>
        );
      },
    },
  ];

  // ---------------------------------------------------------------------------
  // Compact filter popover
  // ---------------------------------------------------------------------------

  const filterPanel = (
    <Space
      direction="vertical"
      size={9}
      style={{ width: 'min(270px, 80vw)' }}
    >
      <FilterField label="Payment Status">
        <Select
          mode="multiple"
          allowClear
          showSearch
          optionFilterProp="label"
          maxTagCount="responsive"
          placeholder="All payment statuses"
          value={paymentStatuses}
          onChange={applyFilter(setPaymentStatuses)}
          style={{ width: '100%' }}
          options={PAYMENT_STATUS_OPTIONS}
        />
      </FilterField>

      <FilterField label="Transaction Category">
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          placeholder="All transactions"
          value={transactionTypes}
          onChange={applyFilter(setTransactionTypes)}
          style={{ width: '100%' }}
          options={TRANSACTION_OPTIONS}
        />
      </FilterField>
    </Space>
  );

  // ---------------------------------------------------------------------------
  // Date presets
  // ---------------------------------------------------------------------------

  const today = dayjs(todayYmd());
  const lastMonth = today.subtract(1, 'month');

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <>
      <ApPageLayout
        count={filtered.length}
        loading={loading}
        onRefresh={fetchInvoices}

        search={
          <Input
            placeholder="Search invoice, agent, bank..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            size="small"
            style={{ width: 285 }}
          />
        }

        actions={
          <Button
            size="small"
            icon={<DownloadOutlined />}
            onClick={exportCSV}
            disabled={filtered.length === 0}
          >
            Export CSV
          </Button>
        }

        filters={
          <>
            <DateRangeFilter
              size="small"
              style={{ width: 240 }}
              format={CASHIER_DISPLAY_DATE_FORMAT}
              placeholder={['Invoice from', 'Invoice to']}
              allowClear
              value={
                dateRange
                  ? [dayjs(dateRange[0]), dayjs(dateRange[1])]
                  : null
              }
              presets={[
                {
                  label: 'Today',
                  value: [today, today],
                },
                {
                  label: 'Last 30 days',
                  value: [today.subtract(29, 'day'), today],
                },
                {
                  label: 'This month',
                  value: [
                    today.startOf('month'),
                    today.endOf('month'),
                  ],
                },
                {
                  label: 'Last month',
                  value: [
                    lastMonth.startOf('month'),
                    lastMonth.endOf('month'),
                  ],
                },
                {
                  label: 'This year',
                  value: [
                    today.startOf('year'),
                    today.endOf('year'),
                  ],
                },
              ]}
              onChange={(dates) =>
                setDateRange(
                  dates?.[0] && dates?.[1]
                    ? [
                        dates[0].format(CASHIER_API_DATE_FORMAT),
                        dates[1].format(CASHIER_API_DATE_FORMAT),
                      ]
                    : null,
                )
              }
            />

            <Popover
              trigger="click"
              placement="bottomLeft"
              title="Agent Invoice Filters"
              content={filterPanel}
            >
              <Badge count={paymentStatuses.length + transactionTypes.length} size="small">
                <Button
                  size="small"
                  icon={<FilterOutlined />}
                >
                  Filters
                </Button>
              </Badge>
            </Popover>

            {chips.map((chip) => (
              <Tag
                key={chip.key}
                closable
                onClose={(e) => {
                  e.preventDefault();
                  chip.remove();
                }}
                style={TAG_STYLE}
              >
                {chip.label}
              </Tag>
            ))}

            <Button
              size="small"
              onClick={resetFilters}
              disabled={!hasActiveFilters}
            >
              Reset
            </Button>
          </>
        }

        legend={[
          {
            icon: <EyeOutlined />,
            label: 'View Details',
            color: '#64748B',
          },
          {
            icon: <PlusOutlined />,
            label: 'Create Payment',
            color: '#1677FF',
          },
          {
            icon: <BankOutlined />,
            label: 'Generate Bank Slip',
            color: '#FA8C16',
          },
          {
            icon: <FilePdfOutlined />,
            label: 'Bank Slip Preview',
            color: '#722ED1',
          },
          {
            icon: <CheckCircleOutlined />,
            label: 'Confirm Payment',
            color: '#52C41A',
          },
          {
            icon: <FileDoneOutlined />,
            label: 'Voucher Preview',
            color: '#13C2C2',
          },
        ]}
      >
        {/* Compact totals */}
        <div className="flex items-center flex-wrap gap-x-7 gap-y-1 px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs">
          <span>
            <Text type="secondary">Total Invoice Amount: </Text>
            <Text strong>
              {formatAmount(totals.total_amount)}
            </Text>
          </span>

          <span>
            <Text type="secondary">Total Outstanding: </Text>
            <Text strong style={{ color: '#ea580c' }}>
              {formatAmount(totals.amount_need_to_pay)}
            </Text>
          </span>

          <span className="ml-auto">
            <Text type="secondary">
              Showing {filtered.length} of {invoices.length}
            </Text>
          </span>
        </div>

        <Table<AgentInvoice>
          columns={columns}
          dataSource={filtered}
          rowKey="payment_waiting_id"
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{
            x: 1510,
            y: 'calc(100vh - 315px)',
          }}
          pagination={{
            pageSize: 50,
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (total, range) =>
              `${range[0]}-${range[1]} of ${total}`,
            size: 'small',
            style: { margin: '4px 12px' },
          }}
          rowClassName={() => 'hover:bg-slate-50 transition'}
          bordered={false}
          className="agent-invoices-table"
          locale={{
            emptyText: loading
              ? 'Loading agent invoices...'
              : 'No agent invoices found for the selected filters',
          }}
        />
      </ApPageLayout>

      {/* Table styles */}
      <style>{`
        .agent-invoices-table .ant-table-thead > tr > th {
          background: #f1f5f9;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          padding: 7px 8px;
          white-space: nowrap;
        }

        .agent-invoices-table .ant-table-tbody > tr > td {
          padding: 5px 8px;
          font-size: 12px;
          border-bottom: 1px solid #f1f5f9;
        }

        .agent-invoices-table .ant-table-tbody > tr:hover > td {
          background: rgba(248, 250, 252, 0.7) !important;
        }

        .agent-invoices-table .ant-pagination {
          margin: 4px 12px !important;
        }
      `}</style>

      {/* Invoice details */}
      {selectedId !== null && (
        <AgentInvoiceDetailsModal
          paymentWaitingId={selectedId}
          invoiceNo={selectedNo}
          onClose={closeDetailsModal}
        />
      )}

      {/* Create payment */}
      <AgentInvoicePaymentModal
        open={paymentModalOpen}
        onClose={closePaymentModal}
        paymentData={selectedPaymentData}
        onSuccess={() => {
          fetchInvoices();

          if (selectedPaymentData?.payment_waiting_id) {
            setPaidIds((prev) => {
              const next = new Set(prev);
              next.add(selectedPaymentData.payment_waiting_id);
              return next;
            });
          }
        }}
      />

      {/* Send to Bank (OVP) */}
      <Modal
        title="Send Agent Payment to Bank"
        open={!!sendToBankPayment}
        onCancel={() => {
          if (sendingToBank) return;
          setSendToBankPayment(null);
          setOvpFile(null);
          ovpForm.resetFields();
        }}
        onOk={handleSendToBankSubmit}
        okText="Mark as Sent to Bank"
        confirmLoading={sendingToBank}
        destroyOnClose
      >
        {sendToBankPayment && (
          <div style={{ marginBottom: 16, padding: 12, background: '#f5f7fa', borderRadius: 6 }}>
            <div><Text type="secondary">Invoice</Text></div>
            <Text strong>{sendToBankPayment.invoice_number}</Text>
            <div style={{ marginTop: 4 }}><Text type="secondary">Agent: {sendToBankPayment.agent_name || '—'}</Text></div>
          </div>
        )}
        <Form form={ovpForm} layout="vertical">
          <Form.Item name="sent_date" label="Sent Date" rules={[{ required: true, message: 'Please select sent date' }]}>
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} disabledDate={(current) => current && current > dayjs(todayYmd()).endOf('day')} />
          </Form.Item>
          <Form.Item name="reference_number" label="OVP / Bank Reference Number">
            <Input placeholder="Enter OVP or bank transfer reference" maxLength={100} />
          </Form.Item>
          <Form.Item label="OVP Document (Optional)">
            <Upload maxCount={1} beforeUpload={(file) => { setOvpFile(file); return false; }} onRemove={() => setOvpFile(null)} accept=".pdf,.jpg,.jpeg,.png">
              <Button icon={<UploadOutlined />} size="small">Attach OVP Copy (PDF / Image)</Button>
            </Upload>
          </Form.Item>
          <Form.Item name="remarks" label="Remarks">
            <Input.TextArea rows={2} placeholder="Optional notes..." maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Confirm international payment */}
      <AgentPaymentConfirmationModal
        open={confirmModalOpen}
        paymentId={selectedPaymentRecord?.payment_id}
        invoiceNo={selectedPaymentRecord?.invoice_number}
        onClose={() => {
          setConfirmModalOpen(false);
          setSelectedPaymentRecord(null);
        }}
        onSuccess={() => {
          fetchInvoices();
          setConfirmModalOpen(false);
          setSelectedPaymentRecord(null);
        }}
      />
    </>
  );
};

export default AgentInvoices;