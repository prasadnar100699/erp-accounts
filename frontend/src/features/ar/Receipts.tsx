import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// src/features/ar/Receipts.tsx
import React, { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DownloadOutlined,
  ReloadOutlined,
  EyeOutlined,
  InboxOutlined,
  CheckCircleOutlined,
  EditOutlined,
  CloseCircleOutlined,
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
  Input,
  Alert,
  Tooltip,
} from 'antd';
import type { TablePaginationConfig } from 'antd/es/table';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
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
  ledger_account_id?: number;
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
  if (norm === 'REJECTED') return <Tag color="error">Rejected</Tag>;
  return <Tag color="default">{norm || 'Unknown'}</Tag>;
};

const formatDateShort = (iso: string) => (iso ? dayjs(iso).format('DD/MM/YYYY') : '—');
const formatNum = (n: number) => formatCurrency(n);

/** Prefer the API's actionable business message over Axios' generic HTTP text. */
const getApiErrorMessage = (error: any, fallback: string): string => {
  const data = error?.response?.data;
  const message = data?.message ?? data?.detail ?? data?.error_description;
  if (Array.isArray(message)) return message.filter(Boolean).join(', ') || fallback;
  if (typeof message === 'string' && message.trim()) return message.trim();
  if (!error?.response && typeof error?.message === 'string') return error.message;
  return fallback;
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
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null);
  const [reviewPreview, setReviewPreview] = useState<any>(null);
  const [reviewLines, setReviewLines] = useState<any[]>([]);
  const [reviewAccounts, setReviewAccounts] = useState<any[]>([]);
  const [loadingReview, setLoadingReview] = useState(false);
  const [savingLines, setSavingLines] = useState(false);
  const [rejectingReceipt, setRejectingReceipt] = useState<Receipt | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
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
            Accounts will review the receipt and its accounting before it is posted to the General Ledger.
          </p>
        </div>
      ),
      okText: 'Approve',
      cancelText: 'Cancel',
      okButtonProps: { danger: false },
      onOk: async () => {
        try {
          setApprovingId(receipt.receipt_id);
          await api.post(`/ar/receipts/${receipt.receipt_id}/review`, { decision: 'APPROVE' });

          toast.success(`Receipt ${receipt.receipt_no} approved! GL entries posted.`);

          // Refetch receipts list and other related queries
          await queryClient.refetchQueries({ queryKey: ['receipts'], exact: false });
          await queryClient.refetchQueries({ queryKey: ['journals'], exact: false });
          await queryClient.refetchQueries({ queryKey: ['general-ledger'], exact: false });
          await queryClient.refetchQueries({ queryKey: ['ar/customers'], exact: false });
        } catch (err: any) {
          const errMsg = getApiErrorMessage(err, 'Unable to approve this receipt. Refresh the list and try again.');
          toast.error(errMsg);
          console.error('Approval error:', err);
        } finally {
          setApprovingId(null);
        }
      },
    });
  };

  const openEditLines = async (receipt: Receipt) => {
    setEditingReceipt(receipt);
    setLoadingReview(true);
    try {
      const res = await api.get(`/ar/receipts/${receipt.receipt_id}/review-preview`);
      setReviewPreview(res.data);
      setReviewLines(Array.isArray(res.data?.lines) ? res.data.lines : []);
      setReviewAccounts(Array.isArray(res.data?.accounts) ? res.data.accounts : []);
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, 'Unable to load receipt accounting lines. Refresh the list and try again.'));
      setEditingReceipt(null);
    } finally {
      setLoadingReview(false);
    }
  };

  const saveReviewLines = async () => {
    if (!editingReceipt) return;
    const debit = reviewLines.find((line) => line.line_key === 'RECEIPT_DEBIT');
    const credit = reviewLines.find((line) => line.line_key === 'AR_CREDIT');
    if (!debit?.account_id) return toast.error('Select a debit cash/bank ledger account');
    if (Math.abs(Number(debit.debit) - Number(credit?.credit)) > 0.001) {
      return toast.error('Debit and credit totals must be equal');
    }
    setSavingLines(true);
    try {
      await api.patch(`/ar/receipts/${editingReceipt.receipt_id}/review-lines`, { lines: reviewLines });
      toast.success('Accounting lines saved');
      setEditingReceipt(null);
      await queryClient.refetchQueries({ queryKey: ['receipts'], exact: false });
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, 'Unable to save accounting lines. Refresh the list and try again.'));
    } finally {
      setSavingLines(false);
    }
  };

  const handleRejectReceipt = async () => {
    if (!rejectingReceipt) return;
    if (!rejectReason.trim()) return toast.error('Enter a rejection reason');
    setRejecting(true);
    try {
      await api.post(`/ar/receipts/${rejectingReceipt.receipt_id}/review`, {
        decision: 'REJECT', remarks: rejectReason.trim(),
      });
      toast.success(`Receipt ${rejectingReceipt.receipt_no} rejected`);
      setRejectingReceipt(null);
      setRejectReason('');
      await queryClient.refetchQueries({ queryKey: ['receipts'], exact: false });
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, 'Receipt rejection failed. Refresh the list and try again.'));
    } finally {
      setRejecting(false);
    }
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
        return (
          <Space size={4}>
            {isPending && (
              <>
                <Tooltip title="Edit Lines">
                  <Button
                    type="text"
                    size="small"
                    icon={<EditOutlined />}
                    aria-label="Edit Lines"
                    onClick={() => void openEditLines(record)}
                  />
                </Tooltip>
                <Tooltip title="Approve">
                  <Button
                    type="text"
                    size="small"
                    className="text-emerald-600 hover:!text-emerald-700"
                    icon={<CheckCircleOutlined />}
                    aria-label="Approve"
                    loading={approvingId === record.receipt_id}
                    onClick={() => handleApproveReceipt(record)}
                  />
                </Tooltip>
                <Tooltip title="Reject">
                  <Button
                    type="text"
                    danger
                    size="small"
                    icon={<CloseCircleOutlined />}
                    aria-label="Reject"
                    onClick={() => {
                      setRejectingReceipt(record);
                      setRejectReason('');
                    }}
                  />
                </Tooltip>
              </>
            )}
            <Tooltip title="View">
              <Button
                type="text"
                size="small"
                icon={<EyeOutlined />}
                aria-label="View"
                onClick={() => setViewReceipt(record)}
              />
            </Tooltip>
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

      <Modal
        open={!!editingReceipt}
        onCancel={() => setEditingReceipt(null)}
        title={editingReceipt ? `Edit Accounting Lines – ${editingReceipt.receipt_no}` : 'Edit Receipt Lines'}
        width={900}
        confirmLoading={savingLines}
        onOk={() => void saveReviewLines()}
        okText="Save Lines"
        destroyOnClose
      >
        {loadingReview ? <Skeleton active paragraph={{ rows: 5 }} /> : reviewPreview && (
          <div className="space-y-3">
            <Alert type="info" showIcon message="Review posting lines before approval" description="The debit cash/bank ledger can be changed here. The customer receivable credit account is controlled by the configured accounting posting rules." />
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Receipt">{reviewPreview.receipt?.receipt_no}</Descriptions.Item>
              <Descriptions.Item label="Amount">{formatNum(Number(reviewPreview.receipt?.receipt_amount || 0))}</Descriptions.Item>
            </Descriptions>
            <Table
              rowKey="line_key"
              pagination={false}
              size="small"
              dataSource={reviewLines}
              columns={[
                { title: 'SIDE', dataIndex: 'side', width: 90 },
                { title: 'LEDGER ACCOUNT', dataIndex: 'account_id', render: (_: any, line: any) => line.editable ? (
                  <Select showSearch optionFilterProp="label" value={line.account_id || undefined}
                    placeholder="Select cash/bank ledger" style={{ width: '100%' }}
                    options={reviewAccounts.map((a: any) => ({ value: Number(a.id), label: `${a.code} – ${a.name}` }))}
                    onChange={(value) => { const account = reviewAccounts.find((a: any) => Number(a.id) === Number(value)); setReviewLines((prev) => prev.map((x) => x.line_key === line.line_key ? { ...x, account_id: value, account_code: account?.code, account_name: account?.name } : x)); }} />
                ) : <span>{line.account_name}</span> },
                { title: 'DEBIT', dataIndex: 'debit', align: 'right' as const, render: (v: number) => formatNum(Number(v || 0)) },
                { title: 'CREDIT', dataIndex: 'credit', align: 'right' as const, render: (v: number) => formatNum(Number(v || 0)) },
              ]}
            />
            <div className="flex justify-end gap-6 text-sm font-semibold">
              <span>Debit: {formatNum(reviewLines.reduce((sum, line) => sum + Number(line.debit || 0), 0))}</span>
              <span>Credit: {formatNum(reviewLines.reduce((sum, line) => sum + Number(line.credit || 0), 0))}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!rejectingReceipt}
        title={rejectingReceipt ? `Reject Receipt ${rejectingReceipt.receipt_no}` : 'Reject Receipt'}
        onCancel={() => setRejectingReceipt(null)}
        onOk={() => void handleRejectReceipt()}
        okText="Reject Receipt"
        okButtonProps={{ danger: true, loading: rejecting }}
      >
        <p className="mb-2">Please provide a reason. The receipt will remain unposted and its status will be marked Rejected.</p>
        <Input.TextArea rows={4} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Reason for rejection" maxLength={1000} />
      </Modal>

      {/* ── View Details Modal ── */}
      <Modal
        open={!!viewReceipt}
        onCancel={() => setViewReceipt(null)}
        title={viewReceipt ? `Receipt ${viewReceipt.receipt_no}` : 'Receipt Details'}
        footer={[
          <Button key="close" onClick={() => setViewReceipt(null)}>
            Close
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