import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PostingToolbar from './PostingToolbar';
import { fetchPurchaseInvoices, syncPurchaseInvoice } from '../api/accountingPostingApi';
import type { PurchaseInvoice, PostingStatus } from '../types/posting.types';

const { Text } = Typography;

const fmt = (n: number | null | undefined, d = 2) =>
  (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export const postingStatusTag = (status: PostingStatus) => {
  const map: Record<PostingStatus, { color: string; label: string }> = {
    PENDING: { color: 'orange', label: 'Pending' },
    POSTING: { color: 'processing', label: 'Posting…' },
    POSTED: { color: 'success', label: 'Posted' },
    FAILED: { color: 'error', label: 'Failed' },
    SKIPPED: { color: 'default', label: 'Skipped' },
    ALREADY_POSTED: { color: 'cyan', label: 'Already Posted' },
  };
  const cfg = map[status] ?? { color: 'default', label: status };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
};

interface PurchasePostingTableProps {
  onViewDetails: (invoiceId: number, type: 'PURCHASE') => void;
  refreshTrigger?: number;
}

const PurchasePostingTable: React.FC<PurchasePostingTableProps> = ({
  onViewDetails,
  refreshTrigger,
}) => {
  const [invoices, setInvoices] = useState<PurchaseInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  const [postingId, setPostingId] = useState<number | null>(null);

  const fetchData = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const data = await fetchPurchaseInvoices({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          search_invoice: searchInvoice || undefined,
          search_supplier: searchSupplier || undefined,
          status: statusFilter,
          date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
          date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
        });
        setInvoices(data.data ?? []);
        setTotal(data.total ?? 0);
      } catch {
        message.error('Failed to load purchase invoices');
      } finally {
        setLoading(false);
      }
    },
    [pagination.current, pagination.pageSize, searchInvoice, searchSupplier, statusFilter, dateRange],
  );

  useEffect(() => {
    fetchData(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.current, pagination.pageSize, refreshTrigger]);

  useEffect(() => {
    setPagination((p) => ({ ...p, current: 1 }));
  }, [searchInvoice, searchSupplier, statusFilter, dateRange]);

  const handlePost = async (invoiceId: number) => {
    setPostingId(invoiceId);
    try {
      const result = await syncPurchaseInvoice(invoiceId);
      if (result.status === 'SUCCESS') {
        message.success(`Posted — Voucher: ${result.voucherNumber}`);
      } else {
        message.warning(result.message);
      }
      fetchData(pagination.current, pagination.pageSize);
    } catch (err: any) {
      message.error(err?.response?.data?.detail ?? 'Posting failed');
    } finally {
      setPostingId(null);
    }
  };

  const columns: ColumnsType<PurchaseInvoice> = useMemo(
    () => [
      {
        title: 'Invoice No',
        dataIndex: 'invoice_no',
        key: 'invoice_no',
        width: 150,
        render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
      },
      {
        title: 'Invoice Date',
        dataIndex: 'invoice_date',
        key: 'invoice_date',
        width: 120,
        render: (v: string) => dayjs(v).format('DD-MMM-YYYY'),
      },
      {
        title: 'Supplier',
        dataIndex: 'supplier_name',
        key: 'supplier_name',
        render: (v: string) => <Text strong style={{ fontSize: 13 }}>{v}</Text>,
      },
      {
        title: 'CCY',
        dataIndex: 'currency',
        key: 'currency',
        width: 72,
        render: (v: string) => (
          <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 700 }}>
            {v}
          </Tag>
        ),
      },
      {
        title: 'Invoice Amount',
        dataIndex: 'invoice_amount',
        key: 'invoice_amount',
        align: 'right',
        width: 150,
        render: (v: number, row: PurchaseInvoice) => (
          <Text style={{ fontFamily: 'monospace' }}>
            {row.currency} {fmt(v)}
          </Text>
        ),
      },
      {
        title: 'Posting Status',
        dataIndex: 'posting_status',
        key: 'posting_status',
        width: 130,
        render: (v: PostingStatus) => postingStatusTag(v),
      },
      {
        title: 'Voucher Number',
        dataIndex: 'voucher_number',
        key: 'voucher_number',
        width: 150,
        render: (v?: string) =>
          v ? <Text code style={{ color: '#1677ff' }}>{v}</Text> : <Text type="secondary">—</Text>,
      },
      {
        title: 'Posted At',
        dataIndex: 'posted_at',
        key: 'posted_at',
        width: 160,
        render: (v?: string) =>
          v ? (
            <Text type="secondary">{dayjs(v).format('DD-MMM-YYYY HH:mm')}</Text>
          ) : (
            <Text type="secondary">—</Text>
          ),
      },
      {
        title: 'Action',
        key: 'action',
        fixed: 'right',
        width: 140,
        render: (_: any, row: PurchaseInvoice) => {
          const isPosted =
            row.posting_status === 'POSTED' || row.posting_status === 'ALREADY_POSTED';
          const isFailed = row.posting_status === 'FAILED';
          return (
            <Space size={4}>
              <Tooltip title="View Details">
                <Button
                  size="small"
                  icon={<EyeOutlined />}
                  onClick={() => onViewDetails(row.invoice_id, 'PURCHASE')}
                />
              </Tooltip>
              {isFailed ? (
                <Button
                  size="small"
                  type="default"
                  danger
                  icon={<SyncOutlined />}
                  loading={postingId === row.invoice_id}
                  onClick={() => handlePost(row.invoice_id)}
                >
                  Retry
                </Button>
              ) : (
                <Button
                  size="small"
                  type="primary"
                  icon={<SyncOutlined />}
                  disabled={isPosted}
                  loading={postingId === row.invoice_id}
                  onClick={() => handlePost(row.invoice_id)}
                >
                  Post
                </Button>
              )}
            </Space>
          );
        },
      },
    ],
    [onViewDetails, postingId],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PostingToolbar
        searchInvoicePlaceholder="Search Invoice No"
        searchPartyPlaceholder="Search Supplier"
        searchInvoice={searchInvoice}
        onSearchInvoiceChange={setSearchInvoice}
        searchParty={searchSupplier}
        onSearchPartyChange={setSearchSupplier}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        onRefresh={() => fetchData(pagination.current, pagination.pageSize)}
      />

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<PurchaseInvoice>
          columns={columns}
          dataSource={invoices}
          rowKey="invoice_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => setPagination({ current: page, pageSize: pageSize ?? 20 }),
            showTotal: (t) => `${t} invoices`,
          }}
        />
      </Card>
    </div>
  );
};

export default PurchasePostingTable;