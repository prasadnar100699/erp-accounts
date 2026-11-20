// src/features/general-ledger/VouchersList.tsx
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
  Spin,
  Empty,
  Typography,
  Dropdown,
  Input,
  DatePicker,
  Modal,
  Alert,
  Statistic,
  Row,
  Col,
  List,
} from 'antd';
import {
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  FilterOutlined,
  DownloadOutlined,
  RollbackOutlined,
  SyncOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  WarningOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import { printVoucherPdf } from '../utils/printVoucherPdf';

import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import api from '@/lib/api';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import NewReceiptVoucher from './NewReceiptVoucher';
import NewPaymentVoucher from './NewPaymentVoucher';
import ContraVoucher from './ContraVoucher';
import NewJournalVoucher from './NewJournalVoucher';
import NewCreditNoteVoucher from './NewCreditNoteVoucher';
import NewDebitNoteVoucher from './NewDebitNoteVoucher';
import { useVoucherViewDialog } from '../hooks/useVoucherViewDialog';

const { Title, Text } = Typography;

const VOUCHER_TYPE_COLOR: Record<string, string> = {
  // Coarse / legacy
  RECEIPT: 'green',
  PAYMENT: 'red',
  CONTRA: 'blue',
  JOURNAL: 'default',
  SALES: 'purple',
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
  const [fromDate, setFromDate] = useState<dayjs.Dayjs | null>(null);
  const [toDate, setToDate] = useState<dayjs.Dayjs | null>(null);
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
  const { data: apiData, isLoading, refetch } = useQuery({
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
    { key: 'PURCHASE',       label: 'Purchase' },
    { key: 'JOURNAL',        label: 'Journal' },
    { key: 'CONTRA',         label: 'Contra' },
    { key: 'CREDIT_NOTE',    label: 'Credit Note' },
    { key: 'DEBIT_NOTE',     label: 'Debit Note' },
    { key: 'REVERSAL',       label: 'Reversal' },
  ];

  const handleTypeFilter = ({ key }: { key: string }) => {
    setVoucherTypeFilter(key === 'all' ? null : key);
  };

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

  const handleModalClose = () => navigate('/accounting/vouchers');

  // ── Table columns ─────────────────────────────────────────────────────────

  const columns: ColumnsType<Voucher> = [
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 110,
      sorter: (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      render: (date: string) => dayjs(date).format('DD-MMM-YYYY'),
    },
    {
      title: 'Voucher No',
      dataIndex: 'voucher_number',
      key: 'voucher_number',
      width: 145,
    },
    {
      title: 'Type',
      dataIndex: 'voucher_type',
      key: 'voucher_type',
      width: 140,
      render: (type: string) => (
        <Tag color={VOUCHER_TYPE_COLOR[type?.toUpperCase()] || 'default'}>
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
    // {
    //   title: 'Amount',
    //   dataIndex: 'amount',
    //   key: 'amount',
    //   width: 140,
    //   align: 'right',
    //   render: (amt: number) =>
    //     (Number(amt) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    // },
    // {
    //   title: 'Source',
    //   dataIndex: 'source',
    //   key: 'source',
    //   width: 160,
    //   render: (src?: string) =>
    //     src ? <Tag color="geekblue">{src.replace(/_/g, ' ')}</Tag> : '—',
    // },
    {
      title: 'Status',
      dataIndex: 'is_posted',
      key: 'status',
      width: 110,
      render: (_: any, record: Voucher) => {
        const isReversal =
          record.reference_number?.startsWith('REV-') ||
          record.voucher_type === 'REVERSAL' ||
          record.source === 'MANUAL_REVERSE' ||
          record.status === 'reversed';

        if (isReversal) return <Tag color="orange">Reversed</Tag>;
        return (
          <Tag color={record.is_posted ? 'success' : 'warning'}>
            {record.is_posted ? 'Posted' : 'Draft'}
          </Tag>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 300,
      align: 'center',
      fixed: 'right',
      render: (_, record) => {
        const isAlreadyReversed =
          record.reference_number?.startsWith('REV-') ||
          record.voucher_type === 'REVERSAL' ||
          record.source === 'MANUAL_REVERSE' ||
          record.status === 'reversed';

        const isRowBusy =
          actionLoadingId === record.id || actionLoadingId === record.voucher_number;

        return (
          <Space size="small">
            <Button
              type="text"
              icon={<EyeOutlined />}
              onClick={() => setViewVoucher(record.id)}
            />
            <Button
              type="text"
              icon={<PrinterOutlined />}
              title="Print voucher"
              onClick={() => printVoucherPdf(record.id)}
            />
            {record.is_posted ? (
              isAlreadyReversed ? (
                <Button icon={<RollbackOutlined />} size="small" disabled>
                  Reverse
                </Button>
              ) : (
                <Popconfirm
                  title="Reverse Voucher"
                  description="This will create a reversal entry. Continue?"
                  okText="Reverse"
                  cancelText="Cancel"
                  onConfirm={() => handleReverse(record.id)}
                >
                  <Button icon={<RollbackOutlined />} size="small" loading={isRowBusy}>
                    Reverse
                  </Button>
                </Popconfirm>
              )
            ) : (
              <>
                <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record.id)} />
                <Popconfirm
                  title="Post Voucher"
                  description="This will finalize and post to ledger. Continue?"
                  okText="Post"
                  cancelText="Cancel"
                  onConfirm={() => handlePost(record.voucher_number)}
                >
                  <Button type="primary" size="small" loading={isRowBusy}>Post</Button>
                </Popconfirm>
                <Popconfirm
                  title="Delete Draft"
                  description="This draft will be permanently deleted. Continue?"
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  cancelText="Cancel"
                  onConfirm={() => handleDelete(record.id)}
                >
                  <Button danger size="small" icon={<DeleteOutlined />} loading={isRowBusy} />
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
        dayjs(voucher.date).format('DD-MMM-YYYY'),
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
        ...rows.map((row) => row.map(escapeCsvValue).join(',')),
      ].join('\r\n');

      // Add BOM so Excel correctly detects UTF-8
      const blob = new Blob(['\uFEFF' + csvContent], {
        type: 'text/csv;charset=utf-8;',
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = `vouchers-${dayjs().format('YYYY-MM-DD-HHmmss')}.csv`;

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
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Header */}
      <div className="border-b bg-slate-50 px-6 py-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 flex-shrink-0">
        <div>
          <Title level={5} style={{ margin: 0 }}>Vouchers</Title>
          <Text type="secondary" className="text-sm">
            All accounting vouchers including system-generated and manual entries
          </Text>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            icon={<ReloadOutlined />}
            onClick={async () => {
              try {
                await refetch();
                message.success('Vouchers refreshed');
              } catch {
                // react-query already surfaces the error state; optional extra toast:
                message.error('Failed to refresh vouchers');
              }
            }}
          >
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} disabled={!vouchers.length} onClick={handleExport}>
            Export
          </Button>
          <Dropdown menu={{ items: createItems, onClick: handleCreate }} trigger={['click']}>
            <Button type="primary" icon={<PlusOutlined />}>Create Voucher</Button>
          </Dropdown>
        </div>
      </div>

      {/* Filters */}
      <div className="border-b px-6 py-4 bg-white flex-shrink-0">
        <div className="flex flex-wrap gap-4 items-end">
          <Dropdown menu={{ items: typeFilterItems, onClick: handleTypeFilter }} trigger={['click']}>
            <Button icon={<FilterOutlined />}>{voucherTypeFilter || 'All Types'}</Button>
          </Dropdown>

          {/* <Select
            placeholder="Source"
            allowClear
            style={{ width: 180 }}
            value={sourceFilter}
            onChange={(val) => setSourceFilter(val as string | null)}
            options={[
              { value: '',                 label: 'All Sources' },
              { value: 'CUSTOMER_PAYMENT', label: 'Customer Payment' },
              { value: 'SUPPLIER_PAYMENT', label: 'Supplier Payment' },
              { value: 'SALES_INVOICE',    label: 'Sales Invoice' },
              { value: 'PURCHASE_INVOICE', label: 'Purchase Invoice' },
              { value: 'MANUAL_RECEIPT',   label: 'Manual Receipt' },
              { value: 'MANUAL_PAYMENT',   label: 'Manual Payment' },
              { value: 'MANUAL_JOURNAL',   label: 'Manual Journal' },
              { value: 'MANUAL_CONTRA',    label: 'Contra' },
              { value: 'MANUAL_REVERSE',   label: 'Manual Reverse' },
            ]}
          /> */}

          <DatePicker
            value={fromDate}
            onChange={(val) => {
              if (val && toDate && val.isAfter(toDate, 'day')) {
                message.warning('From date cannot be after To date');
                setToDate(null);
              }
              setFromDate(val);
            }}
            format="DD-MMM-YYYY"
            placeholder="From"
            allowClear
            style={{ width: 150 }}
          />
          <DatePicker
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
            format="DD-MMM-YYYY"
            placeholder="To"
            allowClear
            style={{ width: 150 }}
          />

          <Select
            placeholder="Status"
            allowClear
            style={{ width: 140 }}
            value={statusFilter}
            // onChange={(val) => setStatusFilter(val as any)}
            onChange={(val) => setStatusFilter((val ?? 'all') as any)}
            options={[
              { value: 'all',    label: 'All'    },
              { value: 'draft',  label: 'Draft'  },
              { value: 'posted', label: 'Posted' },
            ]}
          />

          <Input
            placeholder="Search voucher no, particulars..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 240 }}
          />
        </div>
      </div>

      {/* Table Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <Spin spinning={isLoading} className="flex-1">
          {vouchers.length === 0 && !isLoading ? (
            <Empty
              className="flex items-center justify-center h-full"
              description={
                search || voucherTypeFilter || fromDate || toDate || statusFilter !== 'all'
                  ? 'No vouchers match your filters'
                  : 'No vouchers found. Create your first one.'
              }
            />
          ) : (
            <Table
              columns={columns}
              dataSource={vouchers}
              rowKey="id"
              pagination={{
                current: currentPage,
                pageSize: pageSize,
                total: totalRecords,
                showSizeChanger: true,
                showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} items`,
                onChange: (page, size) => {
                  setCurrentPage(page);
                  if (size && size !== pageSize) {
                    setPageSize(size);
                    setCurrentPage(1);
                  }
                },
                position: ['bottomRight'],
              }}
              scroll={{ x: 1200, y: 'calc(100vh - 320px)' }}
              size="middle"
              sticky
            />
          )}
        </Spin>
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
          className="mb-4"
        />
        <div className="space-y-2 text-sm">
          <h4 className="font-semibold">This operation will:</h4>
          <ul className="list-disc pl-5 space-y-1">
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
                <ExclamationCircleOutlined style={{ color: '#ff4d4f', fontSize: 18 }} />
                Sync Failed
              </>
            ) : (
              <>
                <CheckCircleOutlined style={{ color: '#52c41a', fontSize: 18 }} />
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
          <Alert message="Sync Failed" description={syncError} type="error" showIcon className="mb-4" />
        ) : syncResult ? (
          <div className="space-y-4">
            <Row gutter={16}>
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
            <div className="bg-slate-50 p-4 rounded border">
              <h4 className="font-semibold mb-2">AR (Sales) Summary</h4>
              <p className="text-sm text-slate-700">{syncResult.ar_summary || 'No changes'}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded border">
              <h4 className="font-semibold mb-2">AP (Purchases) Summary</h4>
              <p className="text-sm text-slate-700">{syncResult.ap_summary || 'No changes'}</p>
            </div>
            {syncResult.new_customer_accounts?.length > 0 && (
              <div className="bg-blue-50 p-4 rounded border border-blue-200">
                <h4 className="font-semibold mb-2 text-blue-900">New Customer Accounts</h4>
                <List
                  size="small"
                  dataSource={syncResult.new_customer_accounts}
                  renderItem={(account: any) => (
                    <List.Item>
                      <span className="font-mono text-sm">{account.code}</span>
                      <span className="text-sm">{account.name}</span>
                    </List.Item>
                  )}
                />
              </div>
            )}
            {syncResult.new_supplier_accounts?.length > 0 && (
              <div className="bg-purple-50 p-4 rounded border border-purple-200">
                <h4 className="font-semibold mb-2 text-purple-900">New Supplier Accounts</h4>
                <List
                  size="small"
                  dataSource={syncResult.new_supplier_accounts}
                  renderItem={(account: any) => (
                    <List.Item>
                      <span className="font-mono text-sm">{account.code}</span>
                      <span className="text-sm">{account.name}</span>
                    </List.Item>
                  )}
                />
              </div>
            )}
            {syncResult.errors?.length > 0 && (
              <Alert
                message={`${syncResult.errors.length} warnings or errors occurred`}
                description={
                  <ul className="list-disc pl-5 space-y-1">
                    {syncResult.errors.map((err: any, i: number) => {
                      const label =
                        typeof err === 'string'
                          ? err
                          : [err?.invoice_key, err?.error || err?.message]
                              .filter(Boolean)
                              .join(' — ') || JSON.stringify(err);
                      return (
                        <li key={i} className="text-sm">{label}</li>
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
              Last sync: {new Date().toLocaleString()}
            </div>
          </div>
        ) : null}
      </Modal>

      {voucherViewDialog}
    </div>
  );
};

export default VouchersList;