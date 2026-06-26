import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import PostingToolbar from './PostingToolbar';
import { fetchPurchaseInvoices, syncPurchaseInvoice } from '../api/accountingPostingApi';
import { postingStatusTag } from '../utils/postingUtils';        // ←←← THIS IS THE FIX
import type { PurchaseInvoice, PostingStatus } from '../types/posting.types';

const { Text } = Typography;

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
  const [postingId, setPostingId] = useState<number | null>(null);

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPurchaseInvoices({
        search_invoice: searchInvoice || undefined,
        search_supplier: searchSupplier || undefined,
        status: statusFilter,
        date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
        date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
      });
      setInvoices(data);
    } catch (err) {
      message.error('Failed to load purchase invoices');
    } finally {
      setLoading(false);
    }
  }, [searchInvoice, searchSupplier, statusFilter, dateRange]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshTrigger]);

  const handlePost = async (invoiceId: number) => {
    setPostingId(invoiceId);
    try {
      await syncPurchaseInvoice(invoiceId);
      message.success('Invoice posted successfully');
      fetchData();
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Posting failed';
      message.error(msg);
    } finally {
      setPostingId(null);
    }
  };

  const columns: ColumnsType<PurchaseInvoice> = useMemo(() => [
    { 
      title: 'Invoice No', 
      dataIndex: 'invoiceNumber', 
      key: 'invoiceNumber', 
      render: (v: string) => <Text code>{v}</Text> 
    },
    { 
      title: 'Date', 
      dataIndex: 'invoiceDate', 
      key: 'invoiceDate', 
      render: (v: string) => dayjs(v).format('DD-MMM-YYYY') 
    },
    { 
      title: 'Supplier', 
      dataIndex: 'supplierName', 
      key: 'supplierName' 
    },
    { 
      title: 'Amount', 
      dataIndex: 'grossAmount', 
      key: 'grossAmount', 
      align: 'right',
      render: (v: any) => Number(v || 0).toLocaleString() 
    },
    {
      title: 'Status',
      dataIndex: 'accountingPosted',
      key: 'status',
      render: (posted: number | null) => 
        postingStatusTag(posted ? 'POSTED' : 'PENDING' as PostingStatus),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      render: (_, row: PurchaseInvoice) => (
        <Space>
          <Tooltip title="View Details">
            <Button 
              size="small" 
              icon={<EyeOutlined />} 
              onClick={() => onViewDetails(row.invoiceId, 'PURCHASE')} 
            />
          </Tooltip>
          <Button
            size="small"
            type="primary"
            icon={<SyncOutlined />}
            loading={postingId === row.invoiceId}
            disabled={!!row.accountingPosted}
            onClick={() => handlePost(row.invoiceId)}
          >
            Post
          </Button>
        </Space>
      ),
    },
  ], [onViewDetails, postingId]);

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
        onRefresh={fetchData}
      />

      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={invoices}
          rowKey="invoiceId"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={false}
        />
      </Card>
    </div>
  );
};

export default PurchasePostingTable;