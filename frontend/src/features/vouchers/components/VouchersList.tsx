// frontend/src/features/vouchers/components/VouchersList.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Table,
  Button,
  Select,
  Tag,
  Space,
  Popconfirm,
  message,
  Empty,
  Card,
  Typography,
  ConfigProvider,
  Dropdown,
  Input,
  DatePicker,
  Modal,
  Alert,
  Statistic,
  Row,
  Col,
  List,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  DownloadOutlined,
  RollbackOutlined,
  SyncOutlined,
  CheckOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  WarningOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import { printVoucherPdf } from '../utils/printVoucherPdf';

import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import api from '@/lib/api';
import { formatDateTime } from '@/lib/dateFormat';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import NewReceiptVoucher from './NewReceiptVoucher';
import NewPaymentVoucher from './NewPaymentVoucher';
import ContraVoucher from './ContraVoucher';
import NewJournalVoucher from './NewJournalVoucher';
import NewCreditNoteVoucher from './NewCreditNoteVoucher';
import NewDebitNoteVoucher from './NewDebitNoteVoucher';
import { useVoucherViewDialog } from '../hooks/useVoucherViewDialog';

const { Text } = Typography;

// Tighter rows than the antd default, so more vouchers fit on screen
const TABLE_THEME = { components: { Table: { cellPaddingBlockSM: 4 } } };

const VOUCHER_TYPE_COLOR: Record<string, string> = {
  // Coarse / legacy
  RECEIPT: 'green',
  PAYMENT: 'red',
  CONTRA: 'blue',
  JOURNAL: 'default',
  SALES: 'purple',
  CASH_SALES: 'purple',
  PURCHASE: 'orange',
  CREDIT_NOTE: 'magenta',
  DEBIT_NOTE: 'volcano',
  REVERSAL: 'orange',

  // Specific types returned by the API
  BANK_RECEIPT: 'green',
  CASH_RECEIPT: 'green',
  BANK_PAYMENT: 'red',
  CASH_PAYMENT: 'red',
  SUPPLIER_PAYMENT: 'red',
  CUSTOMER_PAYMENT: 'green',
};

// Optional helper so the Tag always shows a clean label
const formatVoucherType = (type: string) =>
  (type || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

// ── Voucher row type (was previously referenced but never declared) ─────────
interface Voucher {
  id: number;
  date: string;
  voucher_number: string;
  voucher_type: string;
  particulars: string;
  amount: number;
  source?: string;
  is_posted: boolean;
  reference_number?: string;
  status?: string;
}

const isReversedVoucher = (record: Voucher) =>
  Boolean(
    record.reference_number?.startsWith('REV-') ||
      record.voucher_type === 'REVERSAL' ||
      record.source === 'MANUAL_REVERSE' ||
      record.status === 'reversed'
  );

// Same KPI card style as the FX Revaluation page
const Stat: React.FC<{
  label: string;
  value: React.ReactNode;
  color: string;
  highlight?: 'warn';
}> = ({ label, value, color, highlight }) => (
  <Card
    size="small"
    style={{
      height: '100%',
      background: highlight ? '#fffbe6' : '#fafafa',
      borderColor: highlight ? '#ffe58f' : undefined,
    }}
    bodyStyle={{ padding: '6px 10px' }}
  >
    <Text type="secondary" style={{ fontSize: 11, display: 'block', lineHeight: 1.3 }}>
      {label}
    </Text>
    <span style={{ fontSize: 16, fontWeight: 700, fontFamily: 'monospace', color }}>{value}</span>
  </Card>
);

const VouchersList: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setViewVoucher, dialog: voucherViewDialog } = useVoucherViewDialog();
  const { currentFiscalPeriod } = useFiscalPeriod();

  // ── Derive which "create" modal should be open based on the current route.
  // handleCreate() navigates to routes like /accounting/vouchers/receipt/new;
  // these booleans were previously referenced in JSX but never defined,
  // which caused a ReferenceError crash on mount.
  const modalOpenReceipt    = location.pathname === '/accounting/vouchers/receipt/new';
  const modalOpenPayment    = location.pathname === '/accounting/vouchers/payment/new';
  const modalOpenContra     = location.pathname === '/accounting/vouchers/contra/new';
  const modalOpenJournal    = location.pathname === '/accounting/vouchers/journal/new';
  const modalOpenCreditNote = location.pathname === '/accounting/vouchers/credit-note/new';
  const modalOpenDebitNote  = location.pathname === '/accounting/vouchers/debit-note/new';

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Edit Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editModalType, setEditModalType] = useState<'journal' | 'receipt' | 'payment' | 'contra'>('journal');
  const [editVoucherId, setEditVoucherId] = useState<number | null>(null);
  const [editInitialValues, setEditInitialValues] = useState<any>(null);
  const [editLoading, setEditLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [voucherTypeFilter, setVoucherTypeFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState<dayjs.Dayjs | null>(() => dayjs(todayYmd()));
  const [toDate, setToDate] = useState<dayjs.Dayjs | null>(() => dayjs(todayYmd()));
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'posted'>('all');

  // Sync
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncModalOpen, setShowSyncModal] = useState(false);
  const [syncResultModalOpen, setShowSyncResultModal] = useState(false);
  const [syncResult, setSyncResult] = useState<any>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Row-level action loading (reverse / post / delete)
  const [actionLoadingId, setActionLoadingId] = useState<number | string | null>(null);

  // Reset page on filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, voucherTypeFilter, sourceFilter, fromDate, toDate, statusFilter]);

  // Data Fetching
  const { data: apiData, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      'journals',
      search,
      voucherTypeFilter,
      sourceFilter,
      fromDate,
      toDate,
      statusFilter,
      currentPage,
      pageSize,
      currentFiscalPeriod?.id,
    ],
    queryFn: async () => {
      const params: any = {
        limit: pageSize,
        offset: (currentPage - 1) * pageSize,
      };

      if (statusFilter !== 'all') {
        params.status = statusFilter; // backend accepts status=draft|posted
      }
      if (voucherTypeFilter) params.voucher_type = voucherTypeFilter;
      if (sourceFilter) params.source = sourceFilter;

      // Independent From / To
      if (fromDate) params.from_date = fromDate.format('YYYY-MM-DD');
      if (toDate) params.to_date = toDate.format('YYYY-MM-DD');

      if (search) params.search = search;
      if (currentFiscalPeriod?.id) params.fiscal_period_id = currentFiscalPeriod.id;

      const res = await api.get('/journals', { params });
      return res.data;
    },
    staleTime: 60 * 1000,
  });

  const vouchers = apiData?.data || [];
  const totalRecords = apiData?.total || 0;

  // Status counts cover the rows on the current page; total comes from the API.
  const pageCounts = vouchers.reduce(
    (acc: { posted: number; draft: number; reversed: number }, v: Voucher) => {
      if (isReversedVoucher(v)) acc.reversed += 1;
      else if (v.is_posted) acc.posted += 1;
      else acc.draft += 1;
      return acc;
    },
    { posted: 0, draft: 0, reversed: 0 }
  );

  // Handle Edit
  const handleEdit = async (id: number) => {
    setEditLoading(true);
    try {
      const res = await api.get(`/journals/${id}`);
      const data = res.data;

      const voucherType = (data.voucher_type || '').toUpperCase();

      setEditVoucherId(id);
      setEditInitialValues({
        date: data.date?.split('T')[0] || '',
        voucherNo: data.voucher_number || '',
        reference: data.reference || '',
        narration: data.description || data.narration || '',
        lines: (data.lines || []).map((l: any, idx: number) => ({
          key: String(l.id || idx + 1),
          drCr: l.debit > 0 ? 'Dr' : 'Cr',
          accountId: String(l.account_id),
          accountName: l.account_name || '',
          accountCode: l.account_code || '',
          amount: l.debit > 0 ? l.debit : l.credit,
          narration: l.line_narration || l.description || '',
        })),
        mode: data.mode || 'Cash',
        instrumentNo: data.instrument_no || '',
        instrumentDate: data.instrument_date ? dayjs(data.instrument_date) : null,
      });

      if (voucherType === 'RECEIPT') setEditModalType('receipt');
      else if (voucherType === 'PAYMENT') setEditModalType('payment');
      else if (voucherType === 'CONTRA') setEditModalType('contra');
      else setEditModalType('journal');

      setEditModalOpen(true);
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Could not load voucher for editing');
    } finally {
      setEditLoading(false);
    }
  };

  const handleEditModalClose = () => {
    setEditModalOpen(false);
    setEditVoucherId(null);
    setEditInitialValues(null);
  };

  const handleEditSuccess = () => {
    handleEditModalClose();
    queryClient.refetchQueries({ queryKey: ['journals'] });
  };

  // ── Row action handlers (Reverse / Post / Delete) ───────────────────────
  // NOTE: these were referenced in `columns` below but never defined,
  // which would throw a ReferenceError as soon as a user clicked one of
  // these buttons. Endpoints are inferred from the naming conventions used
  // elsewhere in this file (e.g. `/journals/vouchers/manual`,
  // `/journals/${id}`) — please verify against your actual backend routes.

  const handleReverse = async (id: number) => {
    setActionLoadingId(id);
    try {
      await api.post(`/journals/${id}/reverse-vouchers`);
      message.success('Voucher reversed successfully');
      await queryClient.refetchQueries({ queryKey: ['journals'], exact: false });
    } catch (err: any) {
      message.error(err.response?.data?.detail || err.response?.data?.message || 'Failed to reverse voucher');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setActionLoadingId(id);
    try {
      await api.delete(`/journals/delete/${id}`);
      message.success('Draft deleted successfully');
      await queryClient.refetchQueries({ queryKey: ['journals'], exact: false });
    } catch (err: any) {
      message.error(err.response?.data?.detail || err.response?.data?.message || 'Failed to delete draft');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handlePost = async (voucherNumber: string) => {
    setActionLoadingId(voucherNumber);
    try {
      await api.post(`/journals/vouchers/${voucherNumber}/post`);
      message.success('Voucher posted successfully');
      await queryClient.refetchQueries({ queryKey: ['journals'], exact: false });
    } catch (err: any) {
      const errorMsg = err.response?.data?.detail
                    || err.response?.data?.message
                    || err.message
                    || 'Failed to post voucher';
      message.error(errorMsg);
    } finally {
      setActionLoadingId(null);
    }
  };

  // ── Sync handlers ─────────────────────────────────────────────────────────
  const handleCloseSyncModal = () => setShowSyncModal(false);

  const handleConfirmSync = async () => {
    handleCloseSyncModal();
    setSyncLoading(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const res = await fetch('/api/v1/accounting/full-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Sync failed');
      }
      const data = await res.json();
      setSyncResult(data);
      setShowSyncResultModal(true);
      await queryClient.refetchQueries({ queryKey: ['journals'], exact: false });
      message.success('Sync completed successfully');
    } catch (err: any) {
      const msg = err.message || 'Sync failed';
      setSyncError(msg);
      setShowSyncResultModal(true);
      message.error(msg);
    } finally {
      setSyncLoading(false);
    }
  };

  const handleCloseSyncResultModal = () => {
    setShowSyncResultModal(false);
    setSyncResult(null);
    setSyncError(null);
  };

  // ── Navigation ────────────────────────────────────────────────────────────

  const typeFilterItems = [
    { key: 'all',            label: 'All Types' },
    { key: 'BANK_RECEIPT',   label: 'Bank Receipt' },
    { key: 'CASH_RECEIPT',   label: 'Cash Receipt' },
    { key: 'BANK_PAYMENT',   label: 'Bank Payment' },
    { key: 'CASH_PAYMENT',   label: 'Cash Payment' },
    { key: 'SALES',          label: 'Sales' },
    { key: 'CASH_SALES',     label: 'Cash Sales' },
    { key: 'PURCHASE',       label: 'Purchase' },
    { key: 'JOURNAL',        label: 'Journal' },
    { key: 'CONTRA',         label: 'Contra' },
    { key: 'CREDIT_NOTE',    label: 'Credit Note' },
    { key: 'DEBIT_NOTE',     label: 'Debit Note' },
    { key: 'REVERSAL',       label: 'Reversal' },
  ];

  const createItems = [
    { key: 'receipt',     label: 'Receipt Voucher'     },
    { key: 'payment',     label: 'Payment Voucher'     },
    { key: 'contra',      label: 'Contra Voucher'      },
    { key: 'journal',     label: 'Journal Voucher'     },
    { key: 'credit-note', label: 'Credit Note Voucher' },
    { key: 'debit-note',  label: 'Debit Note Voucher'  },
  ];

  const handleCreate = ({ key }: { key: string }) => {
    const routes: Record<string, string> = {
      receipt:      '/accounting/vouchers/receipt/new',
      payment:      '/accounting/vouchers/payment/new',
      contra:       '/accounting/vouchers/contra/new',
      journal:      '/accounting/vouchers/journal/new',
      'credit-note':'/accounting/vouchers/credit-note/new',
      'debit-note': '/accounting/vouchers/debit-note/new',
    };
    const path = routes[key];
    if (path) navigate(path);
    else message.info(`Create ${key} – coming soon`);
  };

  // ── Table columns ─────────────────────────────────────────────────────────

  const columns: ColumnsType<Voucher> = [
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 120,
      sorter: (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      render: (date: string) => <Text strong style={{ whiteSpace: 'nowrap' }}>{dayjs(date).format('DD/MM/YYYY')}</Text>,
    },
    {
      title: 'Voucher No',
      dataIndex: 'voucher_number',
      key: 'voucher_number',
      width: 170,
      render: (v: string) => <Text code style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{v}</Text>,
    },
    {
      title: 'Type',
      dataIndex: 'voucher_type',
      key: 'voucher_type',
      width: 140,
      render: (type: string) => (
        <Tag color={VOUCHER_TYPE_COLOR[type?.toUpperCase()] || 'default'} style={{ margin: 0 }}>
          {formatVoucherType(type)}
        </Tag>
      ),
    },
    {
      title: 'Particulars',
      dataIndex: 'particulars',
      key: 'particulars',
      ellipsis: true,
    },
    {
      title: 'Status',
      dataIndex: 'is_posted',
      key: 'status',
      width: 90,
      render: (_: any, record: Voucher) => {
        if (isReversedVoucher(record)) {
          return <Tag color="volcano" style={{ margin: 0 }}>Reversed</Tag>;
        }
        return (
          <Tag color={record.is_posted ? 'green' : 'orange'} style={{ margin: 0 }}>
            {record.is_posted ? 'Posted' : 'Draft'}
          </Tag>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 160,
      align: 'center',
      fixed: 'right',
      render: (_, record) => {
        const isAlreadyReversed = isReversedVoucher(record);

        const isRowBusy =
          actionLoadingId === record.id || actionLoadingId === record.voucher_number;

        return (
          <Space size={4}>
            <Tooltip title="View">
              <Button
                size="small"
                aria-label="View voucher"
                icon={<EyeOutlined />}
                onClick={() => setViewVoucher(record.id)}
              />
            </Tooltip>
            <Tooltip title="Print">
              <Button
                size="small"
                aria-label="Print voucher"
                icon={<PrinterOutlined />}
                onClick={() => printVoucherPdf(record.id)}
              />
            </Tooltip>
            {record.is_posted ? (
              isAlreadyReversed ? (
                <Tooltip title="Already reversed">
                  <Button
                    size="small"
                    aria-label="Reverse voucher"
                    icon={<RollbackOutlined />}
                    disabled
                  />
                </Tooltip>
              ) : (
                <Popconfirm
                  title="Reverse Voucher"
                  description="This will create a reversal entry. Continue?"
                  okText="Reverse"
                  cancelText="Cancel"
                  onConfirm={() => handleReverse(record.id)}
                >
                  <Tooltip title="Reverse">
                    <Button
                      size="small"
                      aria-label="Reverse voucher"
                      icon={<RollbackOutlined />}
                      loading={isRowBusy}
                    />
                  </Tooltip>
                </Popconfirm>
              )
            ) : (
              <>
                <Tooltip title="Edit">
                  <Button
                    size="small"
                    aria-label="Edit voucher"
                    icon={<EditOutlined />}
                    onClick={() => handleEdit(record.id)}
                  />
                </Tooltip>
                <Popconfirm
                  title="Post Voucher"
                  description="This will finalize and post to ledger. Continue?"
                  okText="Post"
                  cancelText="Cancel"
                  onConfirm={() => handlePost(record.voucher_number)}
                >
                  <Tooltip title="Post">
                    <Button
                      type="primary"
                      size="small"
                      aria-label="Post voucher"
                      icon={<CheckOutlined />}
                      loading={isRowBusy}
                    />
                  </Tooltip>
                </Popconfirm>
                <Popconfirm
                  title="Delete Draft"
                  description="This draft will be permanently deleted. Continue?"
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  cancelText="Cancel"
                  onConfirm={() => handleDelete(record.id)}
                >
                  <Tooltip title="Delete draft">
                    <Button
                      size="small"
                      danger
                      aria-label="Delete draft"
                      icon={<DeleteOutlined />}
                      loading={isRowBusy}
                    />
                  </Tooltip>
                </Popconfirm>
              </>
            )}
          </Space>
        );
      },
    },
  ];

  // ── Render ────────────────────────────────────────────────────────────────
  const handleExport = () => {
    if (!vouchers.length) {
      message.warning('No vouchers available to export');
      return;
    }

    try {
      const headers = [
        'Date',
        'Voucher No',
        'Type',
        'Particulars',
        'Source',
        'Status',
      ];

      const rows = vouchers.map((voucher: Voucher) => [
        dayjs(voucher.date).format('DD/MM/YYYY'),
        voucher.voucher_number || '',
        formatVoucherType(voucher.voucher_type),
        voucher.particulars || '',
        voucher.source ? voucher.source.replace(/_/g, ' ') : '',
        voucher.is_posted ? 'Posted' : 'Draft',
      ]);

      // Escape CSV values correctly
      const escapeCsvValue = (value: any) => {
        const stringValue = String(value ?? '');

        if (
          stringValue.includes(',') ||
          stringValue.includes('"') ||
          stringValue.includes('\n') ||
          stringValue.includes('\r')
        ) {
          return `"${stringValue.replace(/"/g, '""')}"`;
        }

        return stringValue;
      };

      const csvContent = [
        headers.map(escapeCsvValue).join(','),
        ...rows.map((row: string[]) => row.map(escapeCsvValue).join(',')),
      ].join('\r\n');

      // Add BOM so Excel correctly detects UTF-8
      const blob = new Blob(['\uFEFF' + csvContent], {
        type: 'text/csv;charset=utf-8;',
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = `vouchers-${todayYmd()}-${dayjs().format('HHmmss')}.csv`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      URL.revokeObjectURL(url);

      message.success(`${vouchers.length} voucher(s) exported successfully`);
    } catch (error) {
      console.error('Export failed:', error);
      message.error('Failed to export vouchers');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f5f5f5' }}>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          // padding: '8px 12px',
        }}
      >
        {/* Filters and actions */}
        <Card size="small" style={{ flexShrink: 0 }} bodyStyle={{ padding: '6px 10px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Input
              size="small"
              placeholder="Voucher no, particulars"
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              style={{ width: 220 }}
            />
            <Select
              size="small"
              style={{ width: 150 }}
              value={voucherTypeFilter ?? 'all'}
              onChange={(key: string) => setVoucherTypeFilter(key === 'all' ? null : key)}
              options={typeFilterItems.map(({ key, label }) => ({ value: key, label }))}
              popupMatchSelectWidth={false}
            />
            <Select
              size="small"
              placeholder="Status"
              allowClear
              style={{ width: 100 }}
              value={statusFilter === 'all' ? undefined : statusFilter}
              onChange={(val) => setStatusFilter(val ?? 'all')}
              options={[
                { value: 'draft',  label: 'Draft'  },
                { value: 'posted', label: 'Posted' },
              ]}
            />
            <DatePicker
              size="small"
              value={fromDate}
              onChange={(val) => {
                if (val && toDate && val.isAfter(toDate, 'day')) {
                  message.warning('From date cannot be after To date');
                  setToDate(null);
                }
                setFromDate(val);
              }}
              format="DD/MM/YYYY"
              placeholder="From"
              allowClear
              style={{ width: 130 }}
            />
            <DatePicker
              size="small"
              value={toDate}
              onChange={(val) => {
                if (val && fromDate && val.isBefore(fromDate, 'day')) {
                  message.warning('To date cannot be earlier than From date');
                  return;
                }
                setToDate(val);
              }}
              disabledDate={(current) =>
                fromDate ? !!current && current.isBefore(fromDate, 'day') : false
              }
              format="DD/MM/YYYY"
              placeholder="To"
              allowClear
              style={{ width: 130 }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
              <Button
                size="small"
                icon={<ReloadOutlined spin={isFetching} />}
                onClick={async () => {
                  const result = await refetch();
                  if (result.isError) message.error('Failed to refresh vouchers');
                  else message.success('Vouchers refreshed');
                }}
              >
                Refresh
              </Button>
              <Button
                size="small"
                icon={<DownloadOutlined />}
                disabled={!vouchers.length}
                onClick={handleExport}
              >
                Export
              </Button>
              <Dropdown menu={{ items: createItems, onClick: handleCreate }} trigger={['click']}>
                <Button size="small" type="primary" icon={<PlusOutlined />}>Create Voucher</Button>
              </Dropdown>
            </div>
          </div>
        </Card>

        {/* Summary */}
        <Row gutter={8} style={{ flexShrink: 0 }}>
          <Col flex="1"><Stat label="Total Vouchers" value={totalRecords} color="#1677ff" /></Col>
          <Col flex="1"><Stat label="Posted (page)" value={pageCounts.posted} color="#52c41a" /></Col>
          <Col flex="1">
            <Stat
              label="Draft (page)"
              value={pageCounts.draft}
              color="#fa8c16"
              highlight={pageCounts.draft > 0 ? 'warn' : undefined}
            />
          </Col>
          <Col flex="1"><Stat label="Reversed (page)" value={pageCounts.reversed} color="#cf1322" /></Col>
        </Row>

        {/* Table */}
        <Card size="small" style={{ flexShrink: 0 }} bodyStyle={{ padding: 0 }}>
          <ConfigProvider theme={TABLE_THEME}>
            <Table<Voucher>
              columns={columns}
              dataSource={vouchers}
              rowKey="id"
              loading={isLoading}
              size="small"
              scroll={{ x: 900 }}
              sticky={{ offsetHeader: -8 }} // cancels the 8px page padding
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      search || voucherTypeFilter || fromDate || toDate || statusFilter !== 'all'
                        ? 'No vouchers match your filters'
                        : 'No vouchers found. Create your first one.'
                    }
                  />
                ),
              }}
              pagination={{
                current: currentPage,
                pageSize: pageSize,
                total: totalRecords,
                size: 'small',
                showSizeChanger: true,
                pageSizeOptions: ['10', '20', '50', '100'],
                showTotal: (total) => `${total} vouchers`,
                onChange: (page, size) => {
                  setCurrentPage(page);
                  if (size && size !== pageSize) {
                    setPageSize(size);
                    setCurrentPage(1);
                  }
                },
                style: { margin: '8px 12px' },
              }}
            />
          </ConfigProvider>
        </Card>
      </div>

      {/* Modals */}
      {modalOpenReceipt && (
        <NewReceiptVoucher
          key={`receipt-${location.key}`}
          open
          onClose={() => navigate('/accounting/vouchers', { state: { t: Date.now() } })}
        />
      )}

      {modalOpenPayment && (
        <NewPaymentVoucher
          key={`payment-${location.key}`}
          open
          onClose={() => navigate('/accounting/vouchers', { state: { t: Date.now() } })}
        />
      )}

      {modalOpenContra && (
        <ContraVoucher
          key={`contra-${location.key}`}
          open
          onClose={() => navigate('/accounting/vouchers', { state: { t: Date.now() } })}
        />
      )}

      {modalOpenJournal && (
        <NewJournalVoucher
          key={`journal-${location.key}`}
          open
          onClose={() => navigate('/accounting/vouchers', { state: { t: Date.now() } })}
        />
      )}

      {modalOpenCreditNote && (
        <NewCreditNoteVoucher
          key={location.key}
          open
          onClose={() => navigate('/accounting/vouchers')}
        />
      )}

      {modalOpenDebitNote && (
        <NewDebitNoteVoucher
          key={location.key}
          open
          onClose={() => navigate('/accounting/vouchers')}
        />
      )}

      {/* Edit Modal - Dynamic based on type */}
      {editModalOpen && (
        <>
          {editModalType === 'receipt' ? (
            <NewReceiptVoucher
              open={editModalOpen}
              onClose={handleEditModalClose}
              onSuccess={handleEditSuccess}
              initialValues={editInitialValues}
              editMode
              voucherId={editVoucherId}
            />
          ) : editModalType === 'payment' ? (
            <NewPaymentVoucher
              open={editModalOpen}
              onClose={handleEditModalClose}
              onSuccess={handleEditSuccess}
              initialValues={editInitialValues}
              editMode
              voucherId={editVoucherId}
            />
          ) : editModalType === 'contra' ? (
            <ContraVoucher
              open={editModalOpen}
              onClose={handleEditModalClose}
              onSuccess={handleEditSuccess}
              initialValues={editInitialValues}
              editMode
              voucherId={editVoucherId}
            />
          ) : (
            <NewJournalVoucher
              open={editModalOpen}
              onClose={handleEditModalClose}
              onSuccess={handleEditSuccess}
              initialValues={editInitialValues}
              editMode
              voucherId={editVoucherId}
              loading={editLoading}
            />
          )}
        </>
      )}

      {/* Sync Confirmation Modal */}
      <Modal
        title={<div className="flex items-center gap-2"><SyncOutlined /> Sync All Invoices & Ledger</div>}
        open={syncModalOpen}
        onCancel={handleCloseSyncModal}
        footer={[
          <Button key="cancel" onClick={handleCloseSyncModal}>Cancel</Button>,
          <Button key="sync" type="primary" onClick={handleConfirmSync} loading={syncLoading}>
            Yes, Sync Now
          </Button>,
        ]}
      >
        <Alert
          message="This will sync ALL approved sales invoices (AR) and GRN-DONE purchases (AP)"
          type="info"
          showIcon
          className="mb-2"
        />
        <div className="space-y-1 text-xs">
          <h4 className="font-semibold">This operation will:</h4>
          <ul className="list-disc pl-5">
            <li>Auto-create missing customer and supplier accounts</li>
            <li>Post GL entries for approved invoices</li>
            <li>Update AR and AP ledgers</li>
            <li>May take several seconds depending on volume</li>
          </ul>
        </div>
      </Modal>

      {/* Sync Result Modal */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            {syncError ? (
              <>
                <ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />
                Sync Failed
              </>
            ) : (
              <>
                <CheckCircleOutlined style={{ color: '#52c41a' }} />
                Sync Completed
              </>
            )}
          </div>
        }
        open={syncResultModalOpen}
        onCancel={handleCloseSyncResultModal}
        footer={[
          <Button key="close" type="primary" onClick={handleCloseSyncResultModal}>Close</Button>,
        ]}
      >
        {syncError ? (
          <Alert message="Sync Failed" description={syncError} type="error" showIcon />
        ) : syncResult ? (
          <div className="space-y-2">
            <Row gutter={8}>
              <Col xs={24} sm={8}>
                <Statistic title="Invoices Processed" value={syncResult.total_invoices_synced || 0} prefix={<CheckCircleOutlined />} />
              </Col>
              <Col xs={24} sm={8}>
                <Statistic title="Accounts Created" value={syncResult.total_coa_created || 0} />
              </Col>
              <Col xs={24} sm={8}>
                <Statistic title="GL Entries Posted" value={syncResult.total_gl_posted || 0} />
              </Col>
            </Row>
            <div className="bg-slate-50 p-2 rounded border">
              <h4 className="font-semibold mb-1">AR (Sales) Summary</h4>
              <p className="text-xs text-slate-700">{syncResult.ar_summary || 'No changes'}</p>
            </div>
            <div className="bg-slate-50 p-2 rounded border">
              <h4 className="font-semibold mb-1">AP (Purchases) Summary</h4>
              <p className="text-xs text-slate-700">{syncResult.ap_summary || 'No changes'}</p>
            </div>
            {syncResult.new_customer_accounts?.length > 0 && (
              <div className="bg-blue-50 p-2 rounded border border-blue-200">
                <h4 className="font-semibold mb-1 text-blue-900">New Customer Accounts</h4>
                <List
                  size="small"
                  dataSource={syncResult.new_customer_accounts}
                  renderItem={(account: any) => (
                    <List.Item>
                      <span className="font-mono text-xs">{account.code}</span>
                      <span className="text-xs">{account.name}</span>
                    </List.Item>
                  )}
                />
              </div>
            )}
            {syncResult.new_supplier_accounts?.length > 0 && (
              <div className="bg-purple-50 p-2 rounded border border-purple-200">
                <h4 className="font-semibold mb-1 text-purple-900">New Supplier Accounts</h4>
                <List
                  size="small"
                  dataSource={syncResult.new_supplier_accounts}
                  renderItem={(account: any) => (
                    <List.Item>
                      <span className="font-mono text-xs">{account.code}</span>
                      <span className="text-xs">{account.name}</span>
                    </List.Item>
                  )}
                />
              </div>
            )}
            {syncResult.errors?.length > 0 && (
              <Alert
                message={`${syncResult.errors.length} warnings or errors occurred`}
                description={
                  <ul className="list-disc pl-5">
                    {syncResult.errors.map((err: any, i: number) => {
                      const label =
                        typeof err === 'string'
                          ? err
                          : [err?.invoice_key, err?.error || err?.message]
                              .filter(Boolean)
                              .join(' — ') || JSON.stringify(err);
                      return (
                        <li key={i} className="text-xs">{label}</li>
                      );
                    })}
                  </ul>
                }
                type="warning"
                showIcon
                icon={<WarningOutlined />}
              />
            )}
            <div className="text-xs text-slate-500 text-right">
              Last sync: {formatDateTime(new Date())}
            </div>
          </div>
        ) : null}
      </Modal>

      {voucherViewDialog}
    </div>
  );
};

export default VouchersList;