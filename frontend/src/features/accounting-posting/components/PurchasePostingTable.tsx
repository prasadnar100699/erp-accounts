import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import PostingToolbar from './PostingToolbar';
import { fetchPurchaseInvoices, syncPurchaseInvoice } from '../api/accountingPostingApi';
import { exportToCsv, postingStatusTag } from '../utils/postingUtils';
import type { PurchaseInvoice, PostingStatus } from '../types/posting.types';

const { Text } = Typography;

interface PurchasePostingTableProps {
  onViewDetails: (invoiceId: number, type: 'PURCHASE') => void;
  refreshTrigger?: number;
  onPosted?: () => void; // NEW
}

const PurchasePostingTable: React.FC<PurchasePostingTableProps> = ({
  onViewDetails,
  refreshTrigger,
  onPosted,
}) => {
  const [invoices, setInvoices] = useState<PurchaseInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [postingId, setPostingId] = useState<number | null>(null);

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  // Fetch — still pass filters so backend can narrow results when it supports them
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
      setInvoices(Array.isArray(data) ? data : []);
    } catch (err) {
      message.error('Failed to load purchase invoices');
    } finally {
      setLoading(false);
    }
  }, [searchInvoice, searchSupplier, statusFilter, dateRange]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshTrigger]);

  // ── Client-side filtering (guarantees UI filters work) ────────────────────
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      // Search by invoice number
      if (searchInvoice.trim()) {
        const q = searchInvoice.trim().toLowerCase();
        if (!(inv.invoiceNumber || '').toLowerCase().includes(q)) return false;
      }

      // Search by supplier
      if (searchSupplier.trim()) {
        const q = searchSupplier.trim().toLowerCase();
        if (!(inv.supplierName || '').toLowerCase().includes(q)) return false;
      }

      // Status filter
      if (statusFilter) {
        const derived: PostingStatus = inv.accountingPosted ? 'POSTED' : 'PENDING';
        if (statusFilter === 'POSTED' || statusFilter === 'ALREADY_POSTED') {
          if (derived !== 'POSTED') return false;
        } else if (statusFilter === 'PENDING') {
          if (derived !== 'PENDING') return false;
        } else {
          // FAILED / SKIPPED — only keep if the row somehow has that status
          // (purchase list typically only has PENDING / POSTED)
          return false;
        }
      }

      // Date range
      if (dateRange?.[0] && dateRange?.[1]) {
        const d = dayjs(inv.invoiceDate);
        if (!d.isValid()) return false;
        if (d.isBefore(dateRange[0], 'day') || d.isAfter(dateRange[1], 'day')) return false;
      }

      return true;
    });
  }, [invoices, searchInvoice, searchSupplier, statusFilter, dateRange]);

  const handlePost = async (invoiceId: number) => {
    setPostingId(invoiceId);
    try {
      await syncPurchaseInvoice(invoiceId);
      message.success('Invoice posted successfully');
      fetchData();
      onPosted?.(); // ← updates KPI counts without full page refresh
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Posting failed';
      message.error(msg);
    } finally {
      setPostingId(null);
    }
  };

  const handleExport = () => {
    if (filteredInvoices.length === 0) {
      message.info('No records to export');
      return;
    }
    exportToCsv('purchase-postings', filteredInvoices, [
      { header: 'Invoice No', accessor: (r) => r.invoiceNumber },
      { header: 'Date', accessor: (r) => dayjs(r.invoiceDate).format('DD-MMM-YYYY') },
      { header: 'Supplier', accessor: (r) => r.supplierName },
      { header: 'Amount', accessor: (r) => Number(r.grossAmount || 0).toLocaleString() },
      { header: 'Status', accessor: (r) => (r.accountingPosted ? 'POSTED' : 'PENDING') },
    ]);
  };

  const columns: ColumnsType<PurchaseInvoice> = useMemo(
    () => [
      {
        title: 'Invoice No',
        dataIndex: 'invoiceNumber',
        key: 'invoiceNumber',
        render: (v: string) => <Text code>{v}</Text>,
      },
      {
        title: 'Date',
        dataIndex: 'invoiceDate',
        key: 'invoiceDate',
        render: (v: string) => dayjs(v).format('DD-MMM-YYYY'),
      },
      {
        title: 'Supplier',
        dataIndex: 'supplierName',
        key: 'supplierName',
      },
      {
        title: 'Base Amount',
        key: 'baseAmount',
        align: 'right',
        render: (_: unknown, row: PurchaseInvoice) => {
          const gross = Number(row.grossAmount ?? row.totalAmount ?? 0);
          const tax = Number(row.taxAmount ?? 0);
          const base = gross - tax;
          return <span style={{ fontFamily: 'monospace' }}>{base.toLocaleString()}</span>;
        },
      },
      {
        title: 'Tax Amount',
        dataIndex: 'taxAmount',
        key: 'taxAmount',
        align: 'right',
        render: (v: number | null) => (
          <span style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
            {Number(v || 0).toLocaleString()}
          </span>
        ),
      },
      {
        title: 'Total Amount',
        dataIndex: 'grossAmount',
        key: 'grossAmount',
        align: 'right',
        render: (v: any) => (
          <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
            {Number(v || 0).toLocaleString()}
          </span>
        ),
      },
      {
        title: 'Status',
        dataIndex: 'accountingPosted',
        key: 'status',
        render: (posted: number | null) =>
          postingStatusTag(posted ? 'POSTED' : ('PENDING' as PostingStatus)),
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
        onRefresh={fetchData}
        onExport={handleExport}
      />

      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={filteredInvoices}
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