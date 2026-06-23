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
} from 'antd';
import type { TablePaginationConfig } from 'antd/es/table';
import dayjs from 'dayjs';
import jsPDF from 'jspdf';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/ar-utils';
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

interface Filters {
  dateFrom: string;
  dateTo: string;
  mode: string;
  type: string;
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
const formatNum = (n: number) => formatCurrency(n, false);

// ─── PDF Generator ────────────────────────────────────────────────────────────

const generateReceiptPDF = (record: Receipt): void => {
  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  const W = doc.internal.pageSize.getWidth();   // 148mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm

  // ── Brand / Header bar ──
  doc.setFillColor(15, 76, 129);   // deep navy
  doc.rect(0, 0, W, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('PAYMENT RECEIPT', W / 2, 13, { align: 'center' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Alchem Industries ERP', W / 2, 21, { align: 'center' });

  // ── Receipt number pill ──
  doc.setFillColor(255, 196, 0);   // amber accent
  doc.roundedRect(W / 2 - 28, 31, 56, 10, 3, 3, 'F');
  doc.setTextColor(15, 76, 129);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(record.receipt_no, W / 2, 37.5, { align: 'center' });

  // ── Date ──
  doc.setTextColor(100, 100, 100);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${dayjs(record.receipt_date).format('DD MMM YYYY')}`, W / 2, 47, { align: 'center' });

  // ── Divider ──
  doc.setDrawColor(220, 220, 220);
  doc.line(10, 51, W - 10, 51);

  // ── Customer section ──
  doc.setFillColor(245, 248, 252);
  doc.roundedRect(10, 54, W - 20, 16, 2, 2, 'F');
  doc.setTextColor(80, 80, 80);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.text('CUSTOMER', 14, 60);
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(record.client_name || '—', 14, 67);

  // ── Amount highlight box ──
  doc.setFillColor(15, 76, 129);
  doc.roundedRect(10, 75, W - 20, 18, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('TOTAL AMOUNT RECEIVED', W / 2, 82, { align: 'center' });
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(`FBu ${formatNum(record.receipt_amount)}`, W / 2, 90, { align: 'center' });

  // ── Detail rows ──
  const rows: [string, string][] = [
    ['Allocated Amount', `FBu ${formatNum(record.allocated_amount)}`],
    ['Unallocated Amount', `FBu ${formatNum(record.unallocated_amount)}`],
    ['Payment Mode', getCleanMode(record.receipt_mode)],
    ['Payment Type', normalizeType(record.payment_type)],
    ['Status', (record.receipt_status || '').replace('RECEIPT_', '')],
  ];

  let y = 100;
  rows.forEach(([label, value], i) => {
    if (i % 2 === 0) {
      doc.setFillColor(250, 250, 250);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.rect(10, y, W - 20, 9, 'F');

    doc.setTextColor(110, 110, 110);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(label, 14, y + 6);

    doc.setTextColor(20, 20, 20);
    doc.setFont('helvetica', 'bold');
    doc.text(value, W - 14, y + 6, { align: 'right' });

    y += 9;
  });

  // ── Light border around rows ──
  doc.setDrawColor(230, 230, 230);
  doc.rect(10, 100, W - 20, 45);

  // ── Footer ──
  doc.setFillColor(15, 76, 129);
  doc.rect(0, pageH - 18, W, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Thank you for your payment!', W / 2, pageH - 10, { align: 'center' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text('This is a computer-generated receipt.', W / 2, pageH - 5, { align: 'center' });

  doc.save(`Receipt_${record.receipt_no}.pdf`);
  toast.success(`Receipt_${record.receipt_no}.pdf downloaded`);
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function Receipts() {
  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Filter state (passed directly to API)
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [modeFilter, setModeFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // Approval state
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const queryClient = useQueryClient();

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
            Amount: <strong>FBu {formatNum(receipt.receipt_amount)}</strong>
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
          const res = await api.post(`/ar/receipts/${receipt.receipt_id}/approve`, {});
          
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
    a.download = `Receipts_${dayjs().format('YYYY-MM-DD_HH-mm')}.csv`;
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
  // No fixed widths that cause overflow; let table distribute space naturally.
  const columns = [
    {
      title: 'RECEIPT NO',
      dataIndex: 'receipt_no',
      key: 'receipt_no',
      width: 140,
      render: (text: string) => (
        <span className="font-medium whitespace-nowrap">
          {text}
        </span>
      ),
      sorter: (a: Receipt, b: Receipt) =>
        a.receipt_no.localeCompare(b.receipt_no),
    },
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
      render: (amt: number) => <span className="font-medium">FBu {formatNum(amt)}</span>,
    },
    {
      title: 'ALLOCATED',
      dataIndex: 'allocated_amount',
      key: 'allocated',
      align: 'right' as const,
      render: (amt: number) => <span className="text-emerald-700">FBu {formatNum(amt)}</span>,
    },
    {
      title: 'UNALLOCATED',
      dataIndex: 'unallocated_amount',
      key: 'unallocated',
      align: 'right' as const,
      render: (amt: number) =>
        amt > 0 ? <span className="text-orange-600">FBu {formatNum(amt)}</span> : <span className="text-slate-400">0.00</span>,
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
      // Fixed to right — only this column uses fixed to avoid full horizontal scroll
      render: (_: unknown, record: Receipt) => {
        const isPending = record.receipt_status === 'RECEIPT_CREATED';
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
              onClick={() => toast.info('Receipt preview coming soon')}
            />
            <Button
              type="text"
              size="small"
              icon={<FileTextOutlined />}
              title="Download PDF"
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
    // Use flex column, fill the parent container provided by the route layout.
    // The parent must have a defined height (e.g. h-screen or h-full).
    <div className="flex flex-col h-full bg-white overflow-hidden">

      {/* ── Filters ── */}
      <div className="shrink-0 border-b bg-slate-50 px-6 py-3 flex flex-wrap items-center gap-3">

        <RangePicker
          value={dateRange}
          onChange={(vals) => {
            setDateRange(vals as [dayjs.Dayjs, dayjs.Dayjs] | null);
            if (vals) {
              setDateFrom(vals[0].format('YYYY-MM-DD'));
              setDateTo(vals[1].format('YYYY-MM-DD'));
            } else {
              setDateFrom('');
              setDateTo('');
            }
            setPage(1);
          }}
          format="DD-MMM-YYYY"
          placeholder={['From date', 'To date']}
          allowClear
          style={{ minWidth: 230 }}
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
          <Text strong>FBu {formatNum(filteredReceipts.reduce((s, r) => s + r.receipt_amount, 0))}</Text>
        </Text>
        <Text>
          Allocated:{' '}
          <Text strong type="success">
            FBu {formatNum(filteredReceipts.reduce((s, r) => s + r.allocated_amount, 0))}
          </Text>
        </Text>
        <Text>
          Unallocated:{' '}
          <Text strong type="warning">
            FBu {formatNum(filteredReceipts.reduce((s, r) => s + r.unallocated_amount, 0))}
          </Text>
        </Text>
        <Text type="secondary" className="ml-auto">
          {isFetching ? 'Refreshing…' : `Showing ${filteredReceipts.length} of ${total} receipts`}
        </Text>
      </div>

      {/* ── Table ──
          - No scroll.x → no horizontal scrollbar
          - scroll.y uses flex remaining space via CSS; the wrapper div grows to fill
            the remaining height and the table scrolls vertically inside it.
      ── */}
      <div className="flex-1 overflow-hidden">
        <Table
          columns={columns}
          dataSource={filteredReceipts}
          rowKey="receipt_id"
          loading={isFetching && !isLoading}   // subtle loading overlay on refetch; skeleton shown on first load
          pagination={pagination}
          // scroll.y fills remaining height. The magic: the parent div is flex-1 +
          // overflow-hidden; Ant Design Table renders its scroller inside, so we
          // pass a CSS calc that references the header (~55px) + filter bar (~57px)
          // + summary bar (~45px) + pagination (~56px) + table header (~40px).
          // Using min-content for x removes the horizontal scrollbar entirely.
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
    </div>
  );
}