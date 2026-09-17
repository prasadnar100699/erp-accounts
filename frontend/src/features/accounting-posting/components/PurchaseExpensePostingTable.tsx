import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import PostingToolbar from './PostingToolbar';
import {
  fetchPendingPurchaseExpenses,
  syncPurchaseExpense,
} from '../api/accountingPostingApi';
import { exportToCsv, postingStatusTag } from '../utils/postingUtils';
import type { PurchaseExpensePosting, PostingStatus } from '../types/posting.types';

const { Text } = Typography;

const fmt = (n: number | null | undefined, d = 2) =>
  (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

interface Props {
  onViewDetails: (expenseId: number, type: 'PURCHASE_EXPENSE') => void;
  refreshTrigger?: number;
  onPosted?: () => void;
}

const PurchaseExpensePostingTable: React.FC<Props> = ({
  onViewDetails,
  refreshTrigger,
  onPosted,
}) => {
  const [rows, setRows] = useState<PurchaseExpensePosting[]>([]);
  const [loading, setLoading] = useState(false);
  const [postingId, setPostingId] = useState<number | null>(null);

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchParty, setSearchParty] = useState('');
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPendingPurchaseExpenses();
      setRows(data ?? []);
    } catch {
      message.error('Failed to load purchase expenses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshTrigger]);

  const filtered = rows.filter((r) => {
    if (searchInvoice && !String(r.invoiceNumber || '').toLowerCase().includes(searchInvoice.toLowerCase())) {
      return false;
    }
    if (searchParty && !String(r.supportingAccountName || '').toLowerCase().includes(searchParty.toLowerCase())) {
      return false;
    }
    if (dateRange) {
      const d = dayjs(r.invoiceDate);
      if (d.isBefore(dateRange[0], 'day') || d.isAfter(dateRange[1], 'day')) return false;
    }
    return true;
  });

  const handlePost = async (expenseId: number) => {
    setPostingId(expenseId);
    try {
      const result = await syncPurchaseExpense(expenseId);

      if (result.status === 'SUCCESS' || result.status === 'ALREADY_POSTED') {
        message.success(
          result.voucherNumber
            ? `Posted — Voucher: ${result.voucherNumber}`
            : result.journalEntryId
              ? `Posted (Journal #${result.journalEntryId})`
              : 'Posted successfully',
        );
        onPosted?.();
      } else {
        message.error(result.error ?? result.message ?? 'Posting failed');
      }
      fetchData();
    } catch (err: any) {
      message.error(
        err?.response?.data?.message ??
          err?.response?.data?.detail ??
          err?.message ??
          'Posting failed',
      );
    } finally {
      setPostingId(null);
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) {
      message.info('No records to export');
      return;
    }
    exportToCsv('purchase-expense-postings', filtered, [
      { header: 'Expense ID', accessor: (r) => r.expenseId },
      { header: 'Invoice No', accessor: (r) => r.invoiceNumber },
      { header: 'Date', accessor: (r) => dayjs(r.invoiceDate).format('DD-MMM-YYYY') },
      { header: 'Supporting Account', accessor: (r) => r.supportingAccountName ?? '' },
      { header: 'Amount', accessor: (r) => fmt(Number(r.amount)) },
      { header: 'Currency', accessor: (r) => r.currencyCode ?? '' },
      { header: 'Transport', accessor: (r) => r.transportMode ?? '' },
      { header: 'FX Rate', accessor: (r) => r.invoiceFxRate ?? '' },
      { header: 'FX Missing', accessor: (r) => (r.fxRateMissing ? 'YES' : '') },
    ]);
  };

  const columns: ColumnsType<PurchaseExpensePosting> = [
    {
      title: 'Invoice No',
      dataIndex: 'invoiceNumber',
      key: 'invoiceNumber',
      width: 150,
      render: (v: string) => <Text code style={{ fontSize: 12 }}>{v || '—'}</Text>,
    },
    {
      title: 'Date',
      dataIndex: 'invoiceDate',
      key: 'invoiceDate',
      width: 120,
      render: (v: string) => (v ? dayjs(v).format('DD-MMM-YYYY') : '—'),
    },
    {
      title: 'Supporting Account',
      dataIndex: 'supportingAccountName',
      key: 'supportingAccountName',
      render: (v: string) => <Text strong style={{ fontSize: 13 }}>{v || '—'}</Text>,
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      width: 140,
      render: (v: number | string, row) => (
        <Text strong style={{ fontFamily: 'monospace' }}>
          {row.currencyCode ? `${row.currencyCode} ` : ''}
          {fmt(Number(v))}
        </Text>
      ),
    },
    {
      title: 'Transport',
      dataIndex: 'transportMode',
      key: 'transportMode',
      width: 110,
      render: (v: string, row) => (
        <Tag color={row.isLocal === false ? 'blue' : 'green'}>
          {v || (row.isLocal === false ? 'International' : 'Local')}
        </Tag>
      ),
    },
    {
      title: 'FX Rate',
      key: 'fx',
      width: 110,
      render: (_, row) =>
        row.fxRateMissing ? (
          <Tag color="error">Missing</Tag>
        ) : row.invoiceFxRate != null ? (
          <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.invoiceFxRate}</Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      width: 140,
      render: (_, row) => (
        <Space size={4}>
          <Tooltip title="View Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => onViewDetails(row.expenseId, 'PURCHASE_EXPENSE')}
            />
          </Tooltip>
          <Button
            size="small"
            type="primary"
            icon={<SyncOutlined />}
            loading={postingId === row.expenseId}
            disabled={!!row.fxRateMissing}
            onClick={() => handlePost(row.expenseId)}
          >
            Post
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PostingToolbar
        searchInvoicePlaceholder="Search Invoice No"
        searchPartyPlaceholder="Search Supporting Account"
        searchInvoice={searchInvoice}
        onSearchInvoiceChange={setSearchInvoice}
        searchParty={searchParty}
        onSearchPartyChange={setSearchParty}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        onRefresh={fetchData}
        onExport={handleExport}
      />

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<PurchaseExpensePosting>
          columns={columns}
          dataSource={filtered}
          rowKey="expenseId"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            pageSize: 20,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (t) => `${t} expenses`,
          }}
        />
      </Card>
    </div>
  );
};

export default PurchaseExpensePostingTable;