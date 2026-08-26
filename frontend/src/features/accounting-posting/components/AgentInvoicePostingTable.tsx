import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Space, Table, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import PostingToolbar from './PostingToolbar';
import { fetchAgentInvoices, syncAgentInvoice } from '../api/accountingPostingApi';
import { exportToCsv, postingStatusTag } from '../utils/postingUtils';
import type { AgentInvoice, PostingStatus } from '../types/posting.types';

const { Text } = Typography;

interface AgentInvoicePostingTableProps {
  onViewDetails: (invoiceId: number, type: 'AGENT_INVOICE') => void;
  refreshTrigger?: number;
}


const AgentInvoicePostingTable: React.FC<AgentInvoicePostingTableProps> = ({
  onViewDetails,
  refreshTrigger,
}) => {
  const [invoices, setInvoices] = useState<AgentInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [postingId, setPostingId] = useState<number | null>(null);

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAgentInvoices({
        search_invoice: searchInvoice || undefined,
        search_supplier: searchSupplier || undefined,
        status: statusFilter,
        date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
        date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
      });
      setInvoices(data);
    } catch (err) {
      message.error('Failed to load agent invoices');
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
      await syncAgentInvoice(invoiceId);
      message.success('Invoice posted successfully');
      fetchData();
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Posting failed';
      message.error(msg);
    } finally {
      setPostingId(null);
    }
  };

  const handleExport = () => {
    if (invoices.length === 0) {
      message.info('No records to export');
      return;
    }
    exportToCsv('agent-invoice-postings', invoices, [
      { header: 'Invoice No', accessor: (r) => r.invoiceNumber },
      { header: 'Date', accessor: (r) => dayjs(r.invoiceDate).format('DD-MMM-YYYY') },
      { header: 'Service Provider Account', accessor: (r) => r.supplierName ?? '' },
      { header: 'Currency', accessor: (r) => r.currencyCode ?? '' },
      { header: 'Amount', accessor: (r) => Number(r.grossAmount || 0).toLocaleString() },
      { header: 'Status', accessor: (r) => (r.accountingPosted ? 'POSTED' : 'PENDING') },
    ]);
  };

  const columns: ColumnsType<AgentInvoice> = useMemo(() => [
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
      title: 'Service Provider Account',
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
      render: (_, row: AgentInvoice) => (
        <Space>
          <Tooltip title="View Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => onViewDetails(row.invoiceId, 'AGENT_INVOICE')}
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
        onExport={handleExport}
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

export default AgentInvoicePostingTable;