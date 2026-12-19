import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import PostingToolbar from './PostingToolbar';
import { fetchSalesInvoices, syncSalesInvoice } from '../api/accountingPostingApi';
import { exportToCsv, postingStatusTag, roundPostingAmount } from '../utils/postingUtils';
import type { SalesInvoice, PostingStatus } from '../types/posting.types';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

const fmt = (n: number | null | undefined, _d = 0, currencyCode?: string | null) =>
  formatCurrency(roundPostingAmount(n), {
    currencyCode,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

interface SalesPostingTableProps {
  onViewDetails: (invoiceId: number, type: 'SALES') => void;
  refreshTrigger?: number;
}

const invoiceTypeLabel = (invoiceType?: string) => {
  const t = String(invoiceType || '').toUpperCase();
  if (t.includes('CASH')) return 'Cash Sales Invoice';
  return 'Credit Sales Invoice';
};

const invoiceTypeColor = (invoiceType?: string) => {
  const t = String(invoiceType || '').toUpperCase();
  if (t.includes('CASH')) return 'cyan';
  return 'blue';
};

const AMOUNT_TYPE_OPTIONS = [
  { label: 'Invoice Amount', value: 'invoice_amount' },
  { label: 'Net Amount', value: 'final_amount' },
  { label: 'Discount Amount', value: 'discount_amount' },
  { label: 'Tax Amount', value: 'tax_amount' },
] as const;

type AmountType = (typeof AMOUNT_TYPE_OPTIONS)[number]['value'];

const SalesPostingTable: React.FC<SalesPostingTableProps> = ({
  onViewDetails,
  refreshTrigger,
}) => {
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchCustomer, setSearchCustomer] = useState('');
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(todayYmd()), dayjs(todayYmd())],
  );
  const [amountTypes, setAmountTypes] = useState<AmountType[]>([]);

  const [postingId, setPostingId] = useState<number | null>(null);

  const fetchData = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const data = await fetchSalesInvoices({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          search_invoice: searchInvoice || undefined,
          search_customer: searchCustomer || undefined,
          date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
          date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
        });
        setInvoices(data.data ?? []);
        setTotal(data.total ?? 0);
      } catch {
        message.error('Failed to load sales invoices');
      } finally {
        setLoading(false);
      }
    },
    [pagination.current, pagination.pageSize, searchInvoice, searchCustomer, dateRange],
  );

  useEffect(() => {
    fetchData(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.current, pagination.pageSize, refreshTrigger]);

  useEffect(() => {
    fetchData(1, pagination.pageSize);
    setPagination((p) => (p.current === 1 ? p : { ...p, current: 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInvoice, searchCustomer, dateRange]);

  // Only invoices that have non-zero values for every selected amount type
  const filteredInvoices = useMemo(() => {
    if (amountTypes.length === 0) return invoices;

    return invoices.filter((inv) =>
      amountTypes.every((key) => {
        const val = inv[key as keyof SalesInvoice];
        const num = typeof val === 'number' ? val : Number(val);
        return !Number.isNaN(num) && num !== 0;
      }),
    );
  }, [invoices, amountTypes]);

  const handlePost = async (invoiceId: number) => {
    setPostingId(invoiceId);
    try {
      const result = await syncSalesInvoice(invoiceId);

      if (result.status === 'SUCCESS' || result.status === 'ALREADY_POSTED') {
        const label = result.voucherNumber
          ? `Posted — Voucher: ${result.voucherNumber}`
          : result.journalEntryId
            ? `Posted successfully (Journal #${result.journalEntryId})`
            : 'Posted successfully';
        message.success(label);
      } else if (result.status === 'FAILED') {
        message.error(result.error ?? result.message ?? 'Posting failed');
      } else {
        message.warning(result.message ?? result.reason ?? result.status);
      }

      fetchData(pagination.current, pagination.pageSize);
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
    if (filteredInvoices.length === 0) {
      message.info('No records to export');
      return;
    }
    exportToCsv('sales-postings', filteredInvoices, [
      { header: 'Invoice No', accessor: (r) => r.invoice_no },
      { header: 'Invoice Type', accessor: (r) => invoiceTypeLabel(r.invoice_type) },
      { header: 'Invoice Date', accessor: (r) => dayjs(r.invoice_date).format('DD/MM/YYYY') },
      { header: 'Customer', accessor: (r) => r.customer_name },
      { header: 'Currency', accessor: (r) => r.currency },
      { header: 'Invoice Amount', accessor: (r) => fmt(r.invoice_amount) },
      { header: 'Net Amount', accessor: (r) => fmt(r.final_amount) },
      { header: 'Discount Amount', accessor: (r) => fmt(r.discount_amount) },
      { header: 'Tax Amount', accessor: (r) => fmt(r.tax_amount) },
      { header: 'Posting Status', accessor: (r) => r.posting_status },
      { header: 'Voucher Number', accessor: (r) => r.voucher_number ?? '' },
      { header: 'Posted At', accessor: (r) => (r.posted_at ? dayjs(r.posted_at).format('DD/MM/YYYY HH:mm:ss') : '') },
    ]);
  };

  const columns: ColumnsType<SalesInvoice> = useMemo(
    () => [
      {
        title: 'Invoice No',
        dataIndex: 'invoice_no',
        key: 'invoice_no',
        width: 150,
        render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
      },
      {
        title: 'Invoice Type',
        dataIndex: 'invoice_type',
        key: 'invoice_type',
        width: 170,
        render: (v?: string) => (
          <Tag color={invoiceTypeColor(v)}>{invoiceTypeLabel(v)}</Tag>
        ),
      },
      {
        title: 'Invoice Date',
        dataIndex: 'invoice_date',
        key: 'invoice_date',
        width: 120,
        render: (v: string) => dayjs(v).format('DD/MM/YYYY'),
      },
      {
        title: 'Customer',
        dataIndex: 'customer_name',
        key: 'customer_name',
        render: (v: string) => <Text strong style={{ fontSize: 13 }}>{v}</Text>,
      },
      {
        title: 'Invoice Amount',
        dataIndex: 'invoice_amount',
        key: 'invoice_amount',
        align: 'right',
        width: 150,
        render: (v: number, row: SalesInvoice) => (
          <Text strong style={{ fontFamily: 'monospace' }}>
            {fmt(v, 2, row.currency)}
          </Text>
        ),
      },
      {
        title: 'Net Amount',
        dataIndex: 'final_amount',
        key: 'final_amount',
        align: 'right',
        width: 150,
        render: (v: number, row: SalesInvoice) => (
          <Text style={{ fontFamily: 'monospace', color: '#52c41a' }}>
            {fmt(v, 2, row.currency)}
          </Text>
        ),
      },
      {
        title: 'Discount Amount',
        dataIndex: 'discount_amount',
        key: 'discount_amount',
        align: 'right',
        width: 150,
        render: (v: number, row: SalesInvoice) => (
          <Text style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
            {fmt(v, 2, row.currency)}
          </Text>
        ),
      },
      {
        title: 'Tax Amount',
        dataIndex: 'tax_amount',
        key: 'tax_amount',
        align: 'right',
        width: 140,
        render: (v: number, row: SalesInvoice) => (
          <Text style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
            {fmt(v, 2, row.currency)}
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
            <Text type="secondary">{dayjs(v).format('DD/MM/YYYY HH:mm:ss')}</Text>
          ) : (
            <Text type="secondary">—</Text>
          ),
      },
      {
        title: 'Action',
        key: 'action',
        fixed: 'right',
        width: 140,
        render: (_: any, row: SalesInvoice) => {
          const isPosted = row.posting_status === 'POSTED' || row.posting_status === 'ALREADY_POSTED';
          const isFailed = row.posting_status === 'FAILED';
          return (
            <Space size={4}>
              <Tooltip title="View Details">
                <Button
                  size="small"
                  icon={<EyeOutlined />}
                  onClick={() => onViewDetails(row.invoice_id, 'SALES')}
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
        searchPartyPlaceholder="Search Customer"
        searchInvoice={searchInvoice}
        onSearchInvoiceChange={setSearchInvoice}
        searchParty={searchCustomer}
        onSearchPartyChange={setSearchCustomer}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        amountTypes={amountTypes}
        onAmountTypesChange={(values) => setAmountTypes(values as AmountType[])}
        amountTypeOptions={[...AMOUNT_TYPE_OPTIONS]}
        onRefresh={() => fetchData(pagination.current, pagination.pageSize)}
        onExport={handleExport}
      />

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<SalesInvoice>
          columns={columns}
          dataSource={filteredInvoices}
          rowKey="invoice_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total: amountTypes.length === 0 ? total : filteredInvoices.length,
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

export default SalesPostingTable;