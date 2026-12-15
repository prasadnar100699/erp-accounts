import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { Table, Input, Button, Tag, Typography, Space, Tooltip, DatePicker } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { SearchOutlined, ReloadOutlined, DownloadOutlined, EyeOutlined, BookOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { getSalesCreditNotes, SalesCreditNote } from '../../lib/salesCreditNoteApi';
import SalesCreditNoteDetailsModal from './SalesCreditNoteDetailsModal';
import SalesCreditNoteAccountingModal from './SalesCreditNoteAccountingModal';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

const actionBtnStyle = (color: string): React.CSSProperties => ({ color });

function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  const d = dayjs(val);
  return d.isValid() ? d.format('DD/MM/YYYY') : val;
}

function formatAmount(val: string | number | null | undefined): string {
  return val == null || !Number.isFinite(Number(val)) ? '—' : formatCurrencyFromMaster(val);
}

const SalesCreditNotes: React.FC = () => {
  const [notes, setNotes] = useState<SalesCreditNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(todayYmd()), dayjs(todayYmd())],
  );

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedNo, setSelectedNo] = useState('');

  // NEW — accounting preview/posting modal
  const [accountingModalId, setAccountingModalId] = useState<number | null>(null);

  const fetchNotes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSalesCreditNotes({
        fromDate: dateRange?.[0].format('YYYY-MM-DD'),
        toDate: dateRange?.[1].format('YYYY-MM-DD'),
      });
      setNotes(data ?? []);
    } catch (err) {
      console.error('Failed to fetch sales credit notes:', err);
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, [dateRange]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const filtered = useMemo(() => {
    if (!search.trim()) return notes;
    const q = search.toLowerCase();
    return notes.filter((n) =>
      n.credit_note_no?.toLowerCase().includes(q) ||
      n.sales_invoice_no?.toLowerCase().includes(q) ||
      (n.client_name ?? '').toLowerCase().includes(q)
    );
  }, [notes, search]);

  const totals = useMemo(() => ({
    total_amount: filtered.reduce((s, n) => s + Number(n.total_amount ?? 0), 0),
    final_amount: filtered.reduce((s, n) => s + Number(n.final_amount ?? 0), 0),
  }), [filtered]);

  const openDetailsModal = (n: SalesCreditNote) => {
    setSelectedId(n.credit_note_id);
    setSelectedNo(n.credit_note_no || '');
  };

  const closeDetailsModal = () => {
    setSelectedId(null);
    setSelectedNo('');
  };

  const exportCSV = () => {
    const headers = ['Credit Note No', 'Date', 'Client', 'Sales Invoice No', 'Payment Mode Category', 'Total', 'Tax', 'Discount', 'Final', 'Status', 'Posting', 'Reason'];
    const rows = filtered.map((n) => [
      n.credit_note_no || '',
      formatDate(n.credit_note_date),
      n.client_name || '',
      n.sales_invoice_no || '',
      n.payment_mode_category || '',
      Number(n.total_amount ?? 0).toFixed(2),
      Number(n.tax_amount ?? 0).toFixed(2),
      Number(n.discount_amount ?? 0).toFixed(2),
      Number(n.final_amount ?? 0).toFixed(2),
      n.approval_status ?? '',
      n.accounting_posted ? 'POSTED' : 'PENDING',
      n.reason ?? '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-credit-notes-${todayYmd()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<SalesCreditNote> = [
    {
      title: 'Credit Note No',
      dataIndex: 'credit_note_no',
      key: 'credit_note_no',
      ellipsis: true,
      sorter: (a, b) => (a.credit_note_no || '').localeCompare(b.credit_note_no || ''),
      render: (val: string) => <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>{val}</Text>,
    },
    {
      title: 'Date',
      dataIndex: 'credit_note_date',
      key: 'credit_note_date',
      align: 'center',
      sorter: (a, b) => new Date(a.credit_note_date ?? 0).getTime() - new Date(b.credit_note_date ?? 0).getTime(),
      render: (val) => <span style={{ fontSize: 12 }} className="text-slate-600">{formatDate(val)}</span>,
    },
    {
      title: 'Client',
      dataIndex: 'client_name',
      key: 'client_name',
      ellipsis: true,
      sorter: (a, b) => (a.client_name || '').localeCompare(b.client_name || ''),
      render: (val: string | null, record) => (
        <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>{val || `#${record.client_id ?? '—'}`}</span>
      ),
    },
    {
      title: 'Sales Invoice No',
      dataIndex: 'sales_invoice_no',
      key: 'sales_invoice_no',
      ellipsis: true,
      render: (val: string | null) => <span style={{ fontSize: 12 }} className="text-slate-600">{val || '—'}</span>,
    },
    {
      title: 'Payment Mode Category',
      dataIndex: 'payment_mode_category',
      key: 'payment_mode_category',
      ellipsis: true,
      render: (val: SalesCreditNote['payment_mode_category']) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">{val || '—'}</span>
      ),
    },
    {
      title: 'Total Amt',
      dataIndex: 'total_amount',
      key: 'total_amount',
      align: 'right',
      sorter: (a, b) => Number(a.total_amount ?? 0) - Number(b.total_amount ?? 0),
      render: (val) => <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>{formatAmount(val)}</span>,
    },
    {
      title: 'Final Amt',
      dataIndex: 'final_amount',
      key: 'final_amount',
      align: 'right',
      sorter: (a, b) => Number(a.final_amount ?? 0) - Number(b.final_amount ?? 0),
      render: (val) => <span className="font-mono font-semibold" style={{ fontSize: 12 }}>{formatAmount(val)}</span>,
    },
    {
      title: 'Status',
      dataIndex: 'approval_status',
      key: 'approval_status',
      align: 'center',
      width: 110,
      filters: [
        { text: 'Approved', value: 'APPROVED' },
        { text: 'Pending', value: 'PENDING' },
        { text: 'Rejected', value: 'REJECTED' },
      ],
      onFilter: (value, record) => (record.approval_status ?? 'PENDING').toUpperCase() === value,
      render: (val: string | null) => {
        const colorMap: Record<string, string> = { APPROVED: 'green', REJECTED: 'red' };
        const status = val || 'PENDING';
        return <Tag color={colorMap[status.toUpperCase()] ?? 'orange'} style={{ fontSize: 11, fontWeight: 500 }}>{status}</Tag>;
      },
    },
    {
      // NEW — posting status, independent of approval status
      title: 'Posting',
      dataIndex: 'accounting_posted',
      key: 'accounting_posted',
      align: 'center',
      width: 110,
      filters: [
        { text: 'Posted', value: true },
        { text: 'Pending', value: false },
      ],
      onFilter: (value, record) => Boolean(record.accounting_posted) === value,
      render: (posted: boolean, record) => {
        if (posted) {
          return <Tag color="blue" style={{ fontSize: 11, fontWeight: 500 }}>POSTED</Tag>;
        }
        if ((record.approval_status ?? '').toUpperCase() !== 'APPROVED') {
          return <Tag color="default" style={{ fontSize: 11 }}>—</Tag>;
        }
        return <Tag color="gold" style={{ fontSize: 11, fontWeight: 500 }}>PENDING</Tag>;
      },
    },
    {
      title: 'Reason',
      dataIndex: 'reason',
      key: 'reason',
      ellipsis: true,
      render: (val: string | null) => <span style={{ fontSize: 12 }} className="text-slate-500">{val || '—'}</span>,
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'center',
      width: 110,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="View Details">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<EyeOutlined />}
              style={actionBtnStyle('#64748B')}
              onClick={() => openDetailsModal(record)}
            />
          </Tooltip>
          <Tooltip title="Accounting Entry">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<BookOutlined />}
              style={actionBtnStyle(record.accounting_posted ? '#2563EB' : '#0EA5E9')}
              onClick={() => setAccountingModalId(record.credit_note_id)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3 flex-shrink-0">
        <Input
          placeholder="Credit note no, client, sales invoice…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ maxWidth: 340 }}
        />
        <DateRangeFilter
          value={dateRange}
          onChange={(dates) =>
            setDateRange(
              dates?.[0] && dates[1]
                ? [dates[0], dates[1]]
                : null,
            )
          }
          format="DD/MM/YYYY"
          placeholder={['From date', 'To date']}
          style={{ width: 250 }}
        />
        <Button icon={<ReloadOutlined />} onClick={fetchNotes} loading={loading}>
          Refresh
        </Button>
        <Button
          icon={<DownloadOutlined />}
          onClick={exportCSV}
          disabled={filtered.length === 0}
          style={{ marginLeft: 'auto', color: '#059669', borderColor: '#a7f3d0', background: '#ecfdf5' }}
        >
          Export CSV
        </Button>
      </div>

      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm flex-shrink-0">
        <Space size="large">
          <span>
            <Text type="secondary">Total Amount: </Text>
            <Text strong>{formatAmount(totals.total_amount)}</Text>
          </span>
          <span>
            <Text type="secondary">Total Final Amount: </Text>
            <Text strong>{formatAmount(totals.final_amount)}</Text>
          </span>
        </Space>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {filtered.length} of {notes.length}
        </Text>
      </div>

      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <Table<SalesCreditNote>
            columns={columns}
            dataSource={filtered}
            rowKey="credit_note_id"
            loading={loading}
            size="small"
            tableLayout="fixed"
            scroll={{ y: 'calc(100vh - 240px)' }}
            pagination={{
              pageSize: 50,
              showSizeChanger: true,
              pageSizeOptions: ['20', '50', '100'],
              showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
              size: 'small',
              style: { margin: '4px 12px' },
            }}
            rowClassName={() => 'hover:bg-slate-50 transition'}
            bordered={false}
            style={{ width: '100%' }}
            className="sales-credit-notes-table"
          />
        </div>
      </div>

      <style>{`
        .sales-credit-notes-table .ant-table-thead > tr > th {
          background: #f1f5f9;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          padding: 8px 8px;
        }
        .sales-credit-notes-table .ant-table-tbody > tr > td {
          padding: 6px 8px;
          border-bottom: 1px solid #f1f5f9;
        }
        .sales-credit-notes-table .ant-table-tbody > tr:hover > td {
          background: rgba(248, 250, 252, 0.7) !important;
        }
      `}</style>

      {selectedId !== null && (
        <SalesCreditNoteDetailsModal
          creditNoteId={selectedId}
          creditNoteNo={selectedNo}
          onClose={closeDetailsModal}
        />
      )}

      {accountingModalId !== null && (
        <SalesCreditNoteAccountingModal
          creditNoteId={accountingModalId}
          onClose={() => setAccountingModalId(null)}
          onPosted={() => fetchNotes()}
        />
      )}
    </div>
  );
};

export default SalesCreditNotes;