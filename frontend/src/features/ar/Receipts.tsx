import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// src/features/ar/Receipts.tsx
import React, { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DownloadOutlined,
  ReloadOutlined,
  EyeOutlined,
  FileTextOutlined,
  InboxOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import {
  Button,
  Select,
  Table,
  Tag,
  Space,
  Typography,
  DatePicker,
  Skeleton,
  Empty,
  Modal,
  Descriptions,
} from 'antd';
import type { TablePaginationConfig } from 'antd/es/table';
import dayjs from 'dayjs';
import jsPDF from 'jspdf';
import api from '@/lib/api';
import { openPdfPrintPreview } from '@/lib/pdfPrintPreview';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import toast from 'react-hot-toast';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

const { Text } = Typography;
const { RangePicker } = DatePicker;

// ─── Types ────────────────────────────────────────────────────────────────────

interface Receipt {
  receipt_id: number;
  receipt_no: string;
  receipt_date: string;
  client_name: string;
  receipt_amount: number;
  allocated_amount: number;
  unallocated_amount: number;
  receipt_mode: string;
  payment_type: string;
  receipt_status: string;
  bank_reference?: string;
  bank_name?: string;
  remarks?: string;
  created_by?: string;
  currency?: string;
}

interface ReceiptsApiResponse {
  data: Receipt[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getCleanMode = (mode: string): string => {
  if (!mode) return '—';
  const m = mode.toUpperCase().replace('RECEIPTMODE.', '');
  if (m === 'CASH') return 'Cash';
  if (m === 'UPI') return 'UPI';
  if (m === 'CHEQUE') return 'Cheque';
  if (m === 'DD') return 'Demand Draft';
  if (m.includes('BANK') || m.includes('TRANSFER')) return 'Bank Transfer';
  return m;
};

const normalizeType = (type: string | undefined): string => {
  if (!type) return '';
  return type.toUpperCase().replace(/_/g, ' ').trim();
};

const getTypeBadge = (rawType: string | undefined) => {
  const norm = normalizeType(rawType);
  if (norm.includes('AGAINST INVOICE')) return <Tag color="green">Against Invoice</Tag>;
  if (norm.includes('ON ACCOUNT')) return <Tag color="blue">On Account</Tag>;
  if (norm.includes('ADVANCE')) return <Tag color="purple">Advance</Tag>;
  return <Tag color="default">{norm || '—'}</Tag>;
};

const getStatusBadge = (status: string | undefined) => {
  const norm = (status || '').replace('RECEIPT_', '').toUpperCase();
  if (norm === 'CONFIRMED') return <Tag color="success">Confirmed</Tag>;
  if (norm === 'CREATED') return <Tag color="warning">Pending</Tag>;
  if (norm === 'REVERSED') return <Tag color="error">Reversed</Tag>;
  return <Tag color="default">{norm || 'Unknown'}</Tag>;
};

const formatDateShort = (iso: string) => (iso ? dayjs(iso).format('DD/MM/YYYY') : '—');
const formatNum = (n: number) => formatCurrency(n);

const isApproved = (r: Receipt) => r.receipt_status === 'RECEIPT_CONFIRMED';

// ─── Number-to-words (for the voucher-style PDF) ──────────────────────────────

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function threeDigitsToWords(n: number): string {
  let s = '';
  if (n >= 100) {
    s += `${ONES[Math.floor(n / 100)]} Hundred `;
    n %= 100;
  }
  if (n >= 20) {
    s += `${TENS[Math.floor(n / 10)]} `;
    n %= 10;
  }
  if (n > 0) {
    s += `${ONES[n]} `;
  }
  return s.trim();
}

function amountInWords(amount: number, currency: string): string {
  const whole = Math.floor(amount);
  if (whole === 0) return `Zero ${currency} Only`;

  const groups = ['', ' Thousand', ' Million', ' Billion'];
  let n = whole;
  let groupIndex = 0;
  const parts: string[] = [];

  while (n > 0) {
    const chunk = n % 1000;
    if (chunk > 0) {
      parts.unshift(`${threeDigitsToWords(chunk)}${groups[groupIndex]}`);
    }
    n = Math.floor(n / 1000);
    groupIndex += 1;
  }

  return `${parts.join(' ').trim()} ${currency} Only`;
}

// ─── Voucher-style PDF Generator (mirrors AccountingVoucherPrint design) ──────

const generateReceiptPDF = (record: Receipt): void => {
  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const margin = 8;
  const innerW = W - margin * 2;
  const currency = record.currency || getDefaultCurrencyCode();

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(margin, margin, innerW, H - margin * 2);

  // Title bar
  doc.line(margin, margin + 10, margin + innerW, margin + 10);
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text('CASH RECEIPT VOUCHER', W / 2, margin + 7, { align: 'center' });

  // Company + voucher meta
  doc.line(margin, margin + 22, margin + innerW, margin + 22);
  doc.setFont('times', 'bold');
  doc.setFontSize(16);
  doc.text('ALCHEM', margin + 4, margin + 18);

  doc.setFont('times', 'normal');
  doc.setFontSize(8);
  doc.text(`Voucher No: ${record.receipt_no}`, margin + innerW - 4, margin + 15, { align: 'right' });
  doc.text(`Date: ${dayjs(record.receipt_date).format('DD/MM/YYYY')}`, margin + innerW - 4, margin + 19.5, { align: 'right' });

  // Label/value rows, mirroring VoucherRow layout
  const rows: [string, string][] = [
    ['Reçu De (Received From)', record.client_name || '—'],
    ['Montant (Amount)', formatCurrency(record.receipt_amount, { currencyCode: currency })],
    ['Nous Disons (In Words)', amountInWords(record.receipt_amount, currency)],
    ['Mode De Paiement (Mode)', getCleanMode(record.receipt_mode)],
    ['Type', normalizeType(record.payment_type)],
    ['Alloué (Allocated)', formatCurrency(record.allocated_amount, { currencyCode: currency })],
    ['Non Alloué (Unallocated)', formatCurrency(record.unallocated_amount, { currencyCode: currency })],
    ['Statut (Status)', (record.receipt_status || '').replace('RECEIPT_', '')],
  ];

  const labelW = 62;
  let y = margin + 22;
  const rowH = 10;

  rows.forEach(([label, value]) => {
    doc.line(margin, y + rowH, margin + innerW, y + rowH); // bottom border
    doc.line(margin + labelW, y, margin + labelW, y + rowH); // vertical divider

    doc.setFont('times', 'bold');
    doc.setFontSize(8.5);
    const labelLines = doc.splitTextToSize(label, labelW - 6);
    doc.text(labelLines, margin + 3, y + 6);

    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    const valueLines = doc.splitTextToSize(String(value), innerW - labelW - 6);
    doc.text(valueLines, margin + labelW + 3, y + 6);

    y += rowH;
  });

  // Signature footer
  const footerY = H - margin - 22;
  doc.line(margin, footerY, margin + innerW, footerY);
  const cols = ['Prepared By', 'Verified By', 'Approved By'];
  const colW = innerW / cols.length;
  cols.forEach((label, i) => {
    const x = margin + i * colW;
    if (i > 0) doc.line(x, footerY, x, H - margin);
    doc.setFont('times', 'normal');
    doc.setFontSize(7.5);
    doc.line(x + 8, footerY + 14, x + colW - 8, footerY + 14);
    doc.text(label, x + colW / 2, footerY + 18, { align: 'center' });
  });

  void openPdfPrintPreview(() => Promise.resolve(doc.output('blob')))
    .then(() => toast.success('Receipt print preview opened'))
    .catch((error: unknown) =>
      toast.error(error instanceof Error ? error.message : 'Failed to open receipt preview'),
    );
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function Receipts() {
  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Filter state (passed directly to API)
  const [dateFrom, setDateFrom] = useState(todayYmd);
  const [dateTo, setDateTo] = useState(todayYmd);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(todayYmd()), dayjs(todayYmd())],
  );
  const [modeFilter, setModeFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // Approval state
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const queryClient = useQueryClient();

  // FIX (view eye icon): state for the read-only details modal
  const [viewReceipt, setViewReceipt] = useState<Receipt | null>(null);

  // Get fiscal period from context
  const { currentFiscalPeriod, allFiscalPeriods, switchFiscalPeriod, loading: fpLoading } = useFiscalPeriod();

  // Build query params object — used as React Query key so refetches are automatic
  const queryParams = {
    page,
    limit: pageSize,
    ...(dateFrom && { date_from: dateFrom }),
    ...(dateTo && { date_to: dateTo }),
    ...(currentFiscalPeriod?.id && { fiscal_period_id: currentFiscalPeriod.id }),
    // NOTE: mode/type are not supported by the current backend spec.
    // When the backend adds those query params, wire them here:
    // ...(modeFilter && { mode: modeFilter }),
    // ...(typeFilter && { payment_type: typeFilter }),
  };

  const {
    data,
    isLoading,
    isFetching,
    refetch,
  } = useQuery<ReceiptsApiResponse>({
    queryKey: ['receipts', queryParams],
    queryFn: async () => {
      const res = await api.get('/ar/receipts', { params: queryParams });
      return res.data;
    },
    keepPreviousData: true,   // smooth page transitions
    staleTime: 30_000,
  });

  const receipts: Receipt[] = data?.data ?? [];
  const total: number = data?.total ?? 0;

  // Client-side filtering for mode/type until backend supports those params
  const filteredReceipts = receipts.filter((r) => {
    if (modeFilter && !getCleanMode(r.receipt_mode).toLowerCase().includes(modeFilter.toLowerCase())) return false;
    if (typeFilter && !normalizeType(r.payment_type).includes(normalizeType(typeFilter))) return false;
    return true;
  });

  // Reset to page 1 whenever any filter changes
  const handleFilterChange = useCallback((setter: (v: string) => void) => (val: string) => {
    setter(val);
    setPage(1);
  }, []);

  // FIX (invalid date range): reject To < From instead of silently accepting/swapping it
  const handleDateRangeChange = useCallback((vals: any) => {
    if (!vals || !vals[0] || !vals[1]) {
      setDateRange(null);
      setDateFrom('');
      setDateTo('');
      setPage(1);
      return;
    }

    const [from, to] = vals as [dayjs.Dayjs, dayjs.Dayjs];
    const today = dayjs(todayYmd()).startOf('day');

    // 1. Future dates not allowed
    if (from.isAfter(today, 'day') || to.isAfter(today, 'day')) {
      toast.error('Future dates are not allowed');
      return; // keep previous valid range
    }

    // 2. To Date cannot be earlier than From Date
    if (to.isBefore(from, 'day')) {
      toast.error('To Date cannot be earlier than From Date');
      return; // keep previous valid range
    }

    setDateRange([from, to]);
    setDateFrom(from.format('YYYY-MM-DD'));
    setDateTo(to.format('YYYY-MM-DD'));
    setPage(1);
  }, []);

  // ─── Approval handler ─────────────────────────────────────────────────────────
  const handleApproveReceipt = (receipt: Receipt) => {
    Modal.confirm({
      title: 'Approve Payment Receipt',
      content: (
        <div className="space-y-3">
          <p>
            Approve receipt <strong>{receipt.receipt_no}</strong> ({getCleanMode(receipt.receipt_mode)})?
          </p>
          <p className="text-sm text-slate-600">
            Amount: <strong>{formatNum(receipt.receipt_amount)}</strong>
          </p>
          <p className="text-sm text-slate-600">
            This will confirm the payment and post the GL entries immediately.
          </p>
        </div>
      ),
      okText: 'Approve',
      cancelText: 'Cancel',
      okButtonProps: { danger: false },
      onOk: async () => {
        try {
          setApprovingId(receipt.receipt_id);
          await api.post(`/ar/receipts/${receipt.receipt_id}/approve`, {});

          toast.success(`Receipt ${receipt.receipt_no} approved! GL entries posted.`);

          // Refetch receipts list and other related queries
          await queryClient.refetchQueries({ queryKey: ['receipts'], exact: false });
          await queryClient.refetchQueries({ queryKey: ['journals'], exact: false });
          await queryClient.refetchQueries({ queryKey: ['general-ledger'], exact: false });
          await queryClient.refetchQueries({ queryKey: ['ar/customers'], exact: false });
        } catch (err: any) {
          const errMsg = err?.response?.data?.detail || err?.message || 'Approval failed';
          toast.error(errMsg);
          console.error('Approval error:', err);
        } finally {
          setApprovingId(null);
        }
      },
    });
  };

  // ─── CSV Export ──────────────────────────────────────────────────────────────
  const exportToCSV = () => {
    if (filteredReceipts.length === 0) return toast.error('No data to export');

    const headers = ['RECEIPT NO', 'DATE', 'CUSTOMER', 'AMOUNT', 'ALLOCATED', 'UNALLOCATED', 'MODE', 'TYPE', 'STATUS'];
    const rows = filteredReceipts.map((r) => [
      r.receipt_no,
      formatDateShort(r.receipt_date),
      r.client_name,
      r.receipt_amount,
      r.allocated_amount,
      r.unallocated_amount,
      getCleanMode(r.receipt_mode),
      normalizeType(r.payment_type),
      (r.receipt_status || '').replace('RECEIPT_', ''),
    ]);

    const csv = [headers, ...rows].map((row) => row.map((f) => `"${f}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Receipts_${todayYmd()}_${dayjs().format('HH-mm')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredReceipts.length} receipts`);
  };

  // ─── Ant Design pagination config ────────────────────────────────────────────
  const pagination: TablePaginationConfig = {
    current: page,
    pageSize,
    total,
    showSizeChanger: true,
    pageSizeOptions: ['10', '20', '50', '100'],
    showTotal: (t, range) => `${range[0]}–${range[1]} of ${t} receipts`,
    onChange: (newPage, newSize) => {
      setPage(newPage);
      if (newSize !== pageSize) {
        setPageSize(newSize);
        setPage(1);   // reset to first page on page-size change
      }
    },
  };

  // ─── Columns ─────────────────────────────────────────────────────────────────
  // FIX (receipt number in grid): "RECEIPT NO" column removed entirely.
  const columns = [
    {
      title: 'DATE',
      dataIndex: 'receipt_date',
      key: 'date',
      render: formatDateShort,
      sorter: (a: Receipt, b: Receipt) => dayjs(a.receipt_date).unix() - dayjs(b.receipt_date).unix(),
    },
    {
      title: 'CUSTOMER',
      dataIndex: 'client_name',
      key: 'customer',
      ellipsis: true,
    },
    {
      title: 'AMOUNT',
      dataIndex: 'receipt_amount',
      key: 'amount',
      align: 'right' as const,
      render: (amt: number) => <span className="font-medium">{formatNum(amt)}</span>,
    },
    {
      title: 'ALLOCATED',
      dataIndex: 'allocated_amount',
      key: 'allocated',
      align: 'right' as const,
      render: (amt: number) => <span className="text-emerald-700">{formatNum(amt)}</span>,
    },
    {
      title: 'UNALLOCATED',
      dataIndex: 'unallocated_amount',
      key: 'unallocated',
      align: 'right' as const,
      render: (amt: number) =>
        amt > 0 ? <span className="text-orange-600">{formatNum(amt)}</span> : <span className="text-slate-400">{formatNum(0)}</span>,
    },
    {
      title: 'MODE',
      dataIndex: 'receipt_mode',
      key: 'mode',
      render: getCleanMode,
    },
    {
      title: 'TYPE',
      dataIndex: 'payment_type',
      key: 'type',
      render: getTypeBadge,
    },
    {
      title: 'STATUS',
      dataIndex: 'receipt_status',
      key: 'status',
      render: getStatusBadge,
    },
    {
      title: 'ACTIONS',
      key: 'actions',
      align: 'center' as const,
      render: (_: unknown, record: Receipt) => {
        const isPending = record.receipt_status === 'RECEIPT_CREATED';
        const approved = isApproved(record);
        return (
          <Space size="small">
            {isPending && (
              <Button
                type="primary"
                size="small"
                icon={<CheckCircleOutlined />}
                title="Approve"
                onClick={() => handleApproveReceipt(record)}
                loading={approvingId === record.receipt_id}
              />
            )}
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              title="View"
              // FIX (view icon not working): opens a real details modal instead of a toast stub
              onClick={() => setViewReceipt(record)}
            />
            <Button
              type="text"
              size="small"
              icon={<FileTextOutlined />}
              // FIX (PDF gating): disabled until the receipt is approved/confirmed
              title={approved ? 'Open Print Preview' : 'Available after approval'}
              disabled={!approved}
              onClick={() => generateReceiptPDF(record)}
            />
          </Space>
        );
      },
    },
  ];

  // ─── Loading skeleton ─────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex flex-col h-full bg-white">
        <div className="border-b bg-slate-50 px-6 py-4">
          <Skeleton.Input active style={{ width: 480 }} />
        </div>
        <div className="px-6 py-3 border-b">
          <Skeleton.Input active style={{ width: 320 }} />
        </div>
        <div className="px-6 pt-4">
          <Skeleton active paragraph={{ rows: 8 }} />
        </div>
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">

      {/* ── Filters ── */}
      <div className="shrink-0 border-b bg-slate-50 px-6 py-3 flex flex-wrap items-center gap-3">

        <DateRangeFilter
          value={dateRange}
          onChange={handleDateRangeChange}
          format="DD/MM/YYYY"
          placeholder={['From date', 'To date']}
          allowClear
          style={{ minWidth: 230 }}
          disabledDate={(current) => {
            // Block any date after today
            return !!current && current.isAfter(dayjs(todayYmd()), 'day');
          }}
        />

        <Select
          value={modeFilter || 'all'}
          onChange={(val) => handleFilterChange(setModeFilter)(val === 'all' ? '' : val)}
          style={{ width: 140 }}
          options={[
            { value: 'all', label: 'All Modes' },
            { value: 'Cash', label: 'Cash' },
            { value: 'UPI', label: 'UPI' },
            { value: 'Cheque', label: 'Cheque' },
            { value: 'DD', label: 'Demand Draft' },
            { value: 'Bank', label: 'Bank Transfer' },
          ]}
        />

        <Select
          value={typeFilter || 'all'}
          onChange={(val) => handleFilterChange(setTypeFilter)(val === 'all' ? '' : val)}
          style={{ width: 160 }}
          options={[
            { value: 'all', label: 'All Types' },
            { value: 'AGAINST INVOICE', label: 'Against Invoice' },
            { value: 'ON ACCOUNT', label: 'On Account' },
            { value: 'ADVANCE', label: 'Advance' },
          ]}
        />

        <div className="ml-auto flex items-center gap-2">
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} onClick={exportToCSV}>
            Export CSV
          </Button>
        </div>
      </div>

      {/* ── Summary bar ── */}
      <div className="shrink-0 px-6 py-2.5 border-b bg-white text-sm flex flex-wrap items-center gap-x-6 gap-y-1">
        <Text>
          Total:{' '}
          <Text strong>{formatNum(filteredReceipts.reduce((s, r) => s + r.receipt_amount, 0))}</Text>
        </Text>
        <Text>
          Allocated:{' '}
          <Text strong type="success">
            {formatNum(filteredReceipts.reduce((s, r) => s + r.allocated_amount, 0))}
          </Text>
        </Text>
        <Text>
          Unallocated:{' '}
          <Text strong type="warning">
            {formatNum(filteredReceipts.reduce((s, r) => s + r.unallocated_amount, 0))}
          </Text>
        </Text>
        <Text type="secondary" className="ml-auto">
          {isFetching ? 'Refreshing…' : `Showing ${filteredReceipts.length} of ${total} receipts`}
        </Text>
      </div>

      {/* ── Table ── */}
      <div className="flex-1 overflow-hidden">
        <Table
          columns={columns}
          dataSource={filteredReceipts}
          rowKey="receipt_id"
          loading={isFetching && !isLoading}
          pagination={pagination}
          scroll={{ x: 'min-content', y: 'calc(100vh - 260px)' }}
          size="middle"
          sticky
          locale={{
            emptyText: (
              <Empty
                image={<InboxOutlined style={{ fontSize: 48, color: '#cbd5e1' }} />}
                description={<Text type="secondary">No receipts found for the selected filters</Text>}
              />
            ),
          }}
          rowClassName="hover:bg-slate-50 transition-colors"
        />
      </div>

      {/* ── View Details Modal (FIX: eye icon now works) ── */}
      <Modal
        open={!!viewReceipt}
        onCancel={() => setViewReceipt(null)}
        title={viewReceipt ? `Receipt ${viewReceipt.receipt_no}` : 'Receipt Details'}
        footer={[
          <Button key="close" onClick={() => setViewReceipt(null)}>
            Close
          </Button>,
          <Button
            key="pdf"
            type="primary"
            icon={<FileTextOutlined />}
            disabled={!viewReceipt || !isApproved(viewReceipt)}
            onClick={() => viewReceipt && generateReceiptPDF(viewReceipt)}
          >
            Print Preview
          </Button>,
        ]}
      >
        {viewReceipt && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Receipt No">{viewReceipt.receipt_no}</Descriptions.Item>
            <Descriptions.Item label="Date">{formatDateShort(viewReceipt.receipt_date)}</Descriptions.Item>
            <Descriptions.Item label="Customer">{viewReceipt.client_name}</Descriptions.Item>
            <Descriptions.Item label="Amount">{formatNum(viewReceipt.receipt_amount)}</Descriptions.Item>
            <Descriptions.Item label="Allocated">{formatNum(viewReceipt.allocated_amount)}</Descriptions.Item>
            <Descriptions.Item label="Unallocated">{formatNum(viewReceipt.unallocated_amount)}</Descriptions.Item>
            <Descriptions.Item label="Mode">{getCleanMode(viewReceipt.receipt_mode)}</Descriptions.Item>
            <Descriptions.Item label="Type">{getTypeBadge(viewReceipt.payment_type)}</Descriptions.Item>
            <Descriptions.Item label="Status">{getStatusBadge(viewReceipt.receipt_status)}</Descriptions.Item>
            {viewReceipt.bank_name && (
              <Descriptions.Item label="Bank">{viewReceipt.bank_name}</Descriptions.Item>
            )}
            {viewReceipt.bank_reference && (
              <Descriptions.Item label="Bank Reference">{viewReceipt.bank_reference}</Descriptions.Item>
            )}
            {viewReceipt.remarks && (
              <Descriptions.Item label="Remarks">{viewReceipt.remarks}</Descriptions.Item>
            )}
            {viewReceipt.created_by && (
              <Descriptions.Item label="Created By">{viewReceipt.created_by}</Descriptions.Item>
            )}
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}