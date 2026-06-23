// frontend/src/features/expenses/STIInvoices.tsx
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Table,
  Tag,
  Input,
  Select,
  Button,
  Space,
  Typography,
  Drawer,
  Descriptions,
  Divider,
  Empty,
  Alert,
  Badge,
  Tooltip,
  DatePicker,
  Statistic,
  Row,
  Col,
} from 'antd';
import api from '../../lib/api';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { FilterValue, SorterResult } from 'antd/es/table/interface';
import {
  SearchOutlined,
  ReloadOutlined,
  FileTextOutlined,
  EyeOutlined,
  FilterOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  DollarOutlined,
  FileSearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
interface STIInvoice {
  sti_invoice_id: number;
  sti_inv_no: string;
  sales_inv_id: number;
  sales_inv_no: string;
  client_id: number;
  client_name: string;
  commission_amt: number;
  commission_per: number;
  payment_date: string | null;
  collection_period: string | null;
  approval_status: string;
  payment_status: string;
}

interface PaginatedResponse {
  data: STIInvoice[];
  total: number;
  page: number;
  page_size: number;
  total_commission?: number;
}

interface QueryParams {
  page: number;
  page_size: number;
  search?: string;
  payment_status?: string;
  approval_status?: string;
  payment_date_from?: string;
  payment_date_to?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  } catch { return val; }
}

function formatAmount(val: string | number | null | undefined): string {
  const n = Number(val ?? 0);
  return isNaN(n)
    ? '—'
    : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const statusConfig: Record<string, { color: string; icon: React.ReactNode; label: string }> = {
  PAID:               { color: 'green',  icon: <CheckCircleOutlined />,       label: 'Paid' },
  PARTIAL:            { color: 'orange', icon: <ClockCircleOutlined />,       label: 'Partial' },
  PARTIAL_PAID:       { color: 'orange', icon: <ClockCircleOutlined />,       label: 'Partial Paid' },
  UNPAID:             { color: 'red',    icon: <ExclamationCircleOutlined />, label: 'Unpaid' },
  NOT_RECEIVED:       { color: 'red',    icon: <ExclamationCircleOutlined />, label: 'Not Received' },
  RECEIVED:           { color: 'green',  icon: <CheckCircleOutlined />,       label: 'Received' },
  PARTIALLY_RECEIVED: { color: 'orange', icon: <ClockCircleOutlined />,       label: 'Partial' },
};

const getStatusTag = (status?: string) => {
  const key = status?.toUpperCase().replace(/ /g, '_') ?? 'UNPAID';
  const cfg = statusConfig[key] ?? { color: 'default', icon: null, label: status ?? 'Unknown' };
  return (
    <Tag color={cfg.color} icon={cfg.icon} style={{ borderRadius: 20, fontWeight: 500, fontSize: 11 }}>
      {cfg.label}
    </Tag>
  );
};

// ─────────────────────────────────────────────
// Detail Drawer
// ─────────────────────────────────────────────
const InvoiceDrawer: React.FC<{ invoice: STIInvoice | null; onClose: () => void }> = ({ invoice, onClose }) => (
  <Drawer
    title={
      <Space>
        <FileTextOutlined />
        <span>{invoice?.sti_inv_no ?? `Invoice #${invoice?.sti_invoice_id}`}</span>
      </Space>
    }
    open={!!invoice}
    onClose={onClose}
    width={420}
    extra={invoice ? getStatusTag(invoice.payment_status) : null}
  >
    {invoice && (
      <>
        <Descriptions column={1} size="small" bordered labelStyle={{ fontWeight: 500, width: 150, background: '#f8fafc' }}>
          <Descriptions.Item label="STI Invoice No">
            <Text style={{ fontFamily: 'monospace', color: '#2563eb' }}>{invoice.sti_inv_no}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Sales Invoice No">
            <Text style={{ fontFamily: 'monospace' }}>{invoice.sales_inv_no}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Client">{invoice.client_name}</Descriptions.Item>
          <Descriptions.Item label="Payment Date">{formatDate(invoice.payment_date)}</Descriptions.Item>
          <Descriptions.Item label="Collection Period">{invoice.collection_period ?? '—'}</Descriptions.Item>
          <Descriptions.Item label="Approval Status">
            <Tag color={invoice.approval_status === 'APPROVED' ? 'green' : 'orange'} style={{ borderRadius: 20, fontSize: 11 }}>
              {invoice.approval_status}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Payment Status">{getStatusTag(invoice.payment_status)}</Descriptions.Item>
        </Descriptions>

        <Divider />

        <Row gutter={16}>
          <Col span={12}>
            <Statistic
              title="Commission %"
              value={invoice.commission_per}
              suffix="%"
              valueStyle={{ color: '#1e40af', fontSize: 22 }}
            />
          </Col>
          <Col span={12}>
            <Statistic
              title="Commission Amount"
              value={invoice.commission_amt}
              precision={2}
              valueStyle={{ color: '#059669', fontSize: 22 }}
              prefix={<DollarOutlined />}
            />
          </Col>
        </Row>
      </>
    )}
  </Drawer>
);

// ─────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────
const STIInvoices: React.FC = () => {
  const [invoices, setInvoices] = useState<STIInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalCommission, setTotalCommission] = useState(0);
  const [selectedInvoice, setSelectedInvoice] = useState<STIInvoice | null>(null);

  // Filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [approvalFilter, setApprovalFilter] = useState<string | undefined>(undefined);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  // Pagination & sort state
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | undefined>(undefined);

  // Debounce timer for search
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchInvoices = useCallback(async (params: QueryParams) => {
    setLoading(true);
    setError(null);
    try {
      // Build query string — only include defined params
      const query: Record<string, string> = {
        page: String(params.page),
        page_size: String(params.page_size),
      };
      if (params.search)            query.search = params.search;
      if (params.payment_status)    query.payment_status = params.payment_status;
      if (params.approval_status)   query.approval_status = params.approval_status;
      if (params.payment_date_from) query.payment_date_from = params.payment_date_from;
      if (params.payment_date_to)   query.payment_date_to = params.payment_date_to;
      if (params.sort_by)           query.sort_by = params.sort_by;
      if (params.sort_order)        query.sort_order = params.sort_order;

      const qs = new URLSearchParams(query).toString();
      const res = await api.get<PaginatedResponse | STIInvoice[]>(`/sti-invoices?${qs}`);

      // Handle both paginated and flat array responses
      if (Array.isArray(res.data)) {
        setInvoices(res.data);
        setTotalRecords(res.data.length);
        setTotalCommission(res.data.reduce((s, i) => s + Number(i.commission_amt ?? 0), 0));
      } else {
        setInvoices(res.data.data ?? []);
        setTotalRecords(res.data.total ?? 0);
        setTotalCommission(res.data.total_commission ?? res.data.data?.reduce((s, i) => s + Number(i.commission_amt ?? 0), 0) ?? 0);
      }
    } catch (err: any) {
      console.error('Failed to fetch STI invoices:', err);
      setError(err?.message || 'Failed to load invoices');
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Central fetch trigger — rebuilds params from current state
  const triggerFetch = useCallback((overrides: Partial<QueryParams> = {}) => {
    fetchInvoices({
      page: pagination.current,
      page_size: pagination.pageSize,
      search: search || undefined,
      payment_status: statusFilter,
      approval_status: approvalFilter,
      payment_date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
      payment_date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
      sort_by: sortBy,
      sort_order: sortOrder,
      ...overrides,
    });
  }, [fetchInvoices, pagination, search, statusFilter, approvalFilter, dateRange, sortBy, sortOrder]);

  // Initial load
  useEffect(() => {
    triggerFetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle filter changes → reset to page 1
  const applyFilters = useCallback((updates: Partial<{
    search: string;
    statusFilter: string | undefined;
    approvalFilter: string | undefined;
    dateRange: [dayjs.Dayjs, dayjs.Dayjs] | null;
  }>) => {
    const newSearch        = updates.search        !== undefined ? updates.search        : search;
    const newStatus        = updates.statusFilter  !== undefined ? updates.statusFilter  : statusFilter;
    const newApproval      = updates.approvalFilter !== undefined ? updates.approvalFilter : approvalFilter;
    const newDateRange     = updates.dateRange     !== undefined ? updates.dateRange     : dateRange;

    if (updates.search        !== undefined) setSearch(newSearch);
    if (updates.statusFilter  !== undefined) setStatusFilter(newStatus);
    if (updates.approvalFilter !== undefined) setApprovalFilter(newApproval);
    if (updates.dateRange     !== undefined) setDateRange(newDateRange);

    setPagination(prev => ({ ...prev, current: 1 }));

    fetchInvoices({
      page: 1,
      page_size: pagination.pageSize,
      search: newSearch || undefined,
      payment_status: newStatus,
      approval_status: newApproval,
      payment_date_from: newDateRange?.[0]?.format('YYYY-MM-DD'),
      payment_date_to: newDateRange?.[1]?.format('YYYY-MM-DD'),
      sort_by: sortBy,
      sort_order: sortOrder,
    });
  }, [search, statusFilter, approvalFilter, dateRange, pagination.pageSize, sortBy, sortOrder, fetchInvoices]);

  // Debounced search
  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      applyFilters({ search: value });
    }, 400);
  };

  // Table change handler (pagination + sort)
  const handleTableChange = (
    pag: TablePaginationConfig,
    _filters: Record<string, FilterValue | null>,
    sorter: SorterResult<STIInvoice> | SorterResult<STIInvoice>[],
  ) => {
    const s = Array.isArray(sorter) ? sorter[0] : sorter;
    const newSortBy = s?.field as string | undefined;
    const newSortOrder = s?.order === 'ascend' ? 'asc' : s?.order === 'descend' ? 'desc' : undefined;
    const newPage     = pag.current ?? 1;
    const newPageSize = pag.pageSize ?? pagination.pageSize;

    setSortBy(newSortBy);
    setSortOrder(newSortOrder);
    setPagination({ current: newPage, pageSize: newPageSize });

    fetchInvoices({
      page: newPage,
      page_size: newPageSize,
      search: search || undefined,
      payment_status: statusFilter,
      approval_status: approvalFilter,
      payment_date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
      payment_date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
      sort_by: newSortBy,
      sort_order: newSortOrder,
    });
  };

  const clearAllFilters = () => {
    setSearch('');
    setStatusFilter(undefined);
    setApprovalFilter(undefined);
    setDateRange(null);
    setSortBy(undefined);
    setSortOrder(undefined);
    setPagination(prev => ({ ...prev, current: 1 }));
    fetchInvoices({ page: 1, page_size: pagination.pageSize });
  };

  const hasActiveFilters = !!(search || statusFilter || approvalFilter || dateRange);

  // ── columns ───────────────────────────────
  const columns: ColumnsType<STIInvoice> = [
    {
      title: 'STI Invoice No',
      dataIndex: 'sti_inv_no',
      key: 'sti_inv_no',
      width: 140,
      ellipsis: true,
      sorter: true,
      render: (val) => (
        <Text style={{ fontFamily: 'monospace', color: '#2563eb', fontWeight: 600, fontSize: 12 }}>
          {val}
        </Text>
      ),
    },
    {
      title: 'Sales Invoice No',
      dataIndex: 'sales_inv_no',
      key: 'sales_inv_no',
      width: 170,
      ellipsis: true,
      sorter: true,
      render: (val) => (
        <Text style={{ fontFamily: 'monospace', fontSize: 12, color: '#475569' }}>{val}</Text>
      ),
    },
    {
      title: 'Client',
      dataIndex: 'client_name',
      key: 'client_name',
      ellipsis: true,
      sorter: true,
      render: (val) => (
        <span style={{ fontWeight: 500, fontSize: 13, color: '#0f172a' }}>{val || '—'}</span>
      ),
    },
    {
      title: 'Payment Date',
      dataIndex: 'payment_date',
      key: 'payment_date',
      width: 130,
      align: 'center',
      sorter: true,
      render: (val) => (
        <span style={{ fontSize: 12, color: val ? '#475569' : '#94a3b8' }}>{formatDate(val)}</span>
      ),
    },
    {
      title: 'Comm %',
      dataIndex: 'commission_per',
      key: 'commission_per',
      width: 80,
      align: 'right',
      sorter: true,
      render: (val) => (
        <span style={{ fontSize: 12, color: '#64748b' }}>{val != null ? `${val}%` : '—'}</span>
      ),
    },
    {
      title: 'Commission Amt',
      dataIndex: 'commission_amt',
      key: 'commission_amt',
      width: 150,
      align: 'right',
      sorter: true,
      render: (val) => (
        <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13, color: '#1e40af' }}>
          {formatAmount(val)}
        </span>
      ),
    },
    {
      title: 'Period',
      dataIndex: 'collection_period',
      key: 'collection_period',
      width: 70,
      align: 'center',
      render: (val) => (
        <span style={{ fontSize: 12, color: '#64748b' }}>{val ?? '—'}</span>
      ),
    },
    {
      title: 'Approval',
      dataIndex: 'approval_status',
      key: 'approval_status',
      width: 110,
      align: 'center',
      filters: [
        { text: 'Pending',  value: 'PENDING' },
        { text: 'Approved', value: 'APPROVED' },
        { text: 'Rejected', value: 'REJECTED' },
      ],
      render: (val) => (
        <Tag
          color={val === 'APPROVED' ? 'green' : val === 'REJECTED' ? 'red' : 'orange'}
          style={{ borderRadius: 20, fontSize: 11, fontWeight: 500 }}
        >
          {val}
        </Tag>
      ),
    },
    {
      title: 'Payment Status',
      dataIndex: 'payment_status',
      key: 'payment_status',
      width: 130,
      align: 'center',
      filters: [
        { text: 'Paid',         value: 'PAID' },
        { text: 'Partial',      value: 'PARTIAL' },
        { text: 'Partial Paid', value: 'PARTIAL_PAID' },
        { text: 'Unpaid',       value: 'UNPAID' },
      ],
      render: (val) => getStatusTag(val),
    },
    {
      title: '',
      key: 'actions',
      align: 'center',
      width: 48,
      fixed: 'right',
      render: (_, record) => (
        <Tooltip title="View details">
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined style={{ color: '#64748b' }} />}
            onClick={() => setSelectedInvoice(record)}
          />
        </Tooltip>
      ),
    },
  ];

  // Page commission total (from current page data)
  const pageCommission = invoices.reduce((s, i) => s + Number(i.commission_amt ?? 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>

      {/* ── Toolbar ── */}
      <div style={{
        padding: '10px 16px',
        borderBottom: '1px solid #e2e8f0',
        background: '#f8fafc',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
      }}>
        {/* Title + badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginRight: 4 }}>
          <FileSearchOutlined style={{ color: '#3b82f6', fontSize: 16 }} />
          <span style={{ fontWeight: 700, fontSize: 14, color: '#0f172a', letterSpacing: '-0.01em' }}>
            STI Invoices
          </span>
          {totalRecords > 0 && (
            <Badge
              count={totalRecords}
              overflowCount={9999}
              style={{ backgroundColor: '#3b82f6', fontSize: 11 }}
            />
          )}
        </div>

        {/* Search */}
        <Input
          placeholder="Search invoice no, client…"
          prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          allowClear
          onClear={() => applyFilters({ search: '' })}
          style={{ width: 240 }}
          size="middle"
        />

        {/* Payment Status filter */}
        <Select
          placeholder={<span style={{ color: '#94a3b8' }}><FilterOutlined /> Payment Status</span>}
          value={statusFilter}
          onChange={(v) => applyFilters({ statusFilter: v })}
          allowClear
          style={{ width: 160 }}
          size="middle"
        >
          <Option value="PAID">
            <Tag color="green" style={{ borderRadius: 20, fontSize: 11, margin: 0 }}>Paid</Tag>
          </Option>
          <Option value="PARTIAL">
            <Tag color="orange" style={{ borderRadius: 20, fontSize: 11, margin: 0 }}>Partial</Tag>
          </Option>
          <Option value="PARTIAL_PAID">
            <Tag color="orange" style={{ borderRadius: 20, fontSize: 11, margin: 0 }}>Partial Paid</Tag>
          </Option>
          <Option value="UNPAID">
            <Tag color="red" style={{ borderRadius: 20, fontSize: 11, margin: 0 }}>Unpaid</Tag>
          </Option>
        </Select>

        {/* Approval Status filter */}
        <Select
          placeholder={<span style={{ color: '#94a3b8' }}><FilterOutlined /> Approval</span>}
          value={approvalFilter}
          onChange={(v) => applyFilters({ approvalFilter: v })}
          allowClear
          style={{ width: 140 }}
          size="middle"
        >
          <Option value="PENDING">Pending</Option>
          <Option value="APPROVED">Approved</Option>
          <Option value="REJECTED">Rejected</Option>
        </Select>

        {/* Date range */}
        <RangePicker
          format="DD MMM YYYY"
          value={dateRange}
          placeholder={['Payment from', 'Payment to']}
          onChange={(v) => applyFilters({ dateRange: v as [dayjs.Dayjs, dayjs.Dayjs] | null })}
          allowClear
          size="middle"
          style={{ width: 280 }}
        />

        {/* Clear filters */}
        {hasActiveFilters && (
          <Button size="middle" type="link" danger onClick={clearAllFilters} style={{ padding: '0 4px' }}>
            Clear all
          </Button>
        )}

        {/* Refresh */}
        <Button
          icon={<ReloadOutlined />}
          onClick={() => triggerFetch()}
          loading={loading}
          size="middle"
          style={{ marginLeft: 'auto' }}
        >
          Refresh
        </Button>
      </div>

      {/* ── Summary Strip ── */}
      <div style={{
        padding: '8px 16px',
        borderBottom: '1px solid #e2e8f0',
        background: '#fff',
        display: 'flex',
        alignItems: 'center',
        gap: 32,
        flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>Total Commission</Text>
          <Text strong style={{ fontSize: 15, color: '#1e40af', fontFamily: 'monospace' }}>
            {formatAmount(totalCommission)}
          </Text>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>This Page</Text>
          <Text strong style={{ fontSize: 13, color: '#059669', fontFamily: 'monospace' }}>
            {formatAmount(pageCommission)}
          </Text>
        </div>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          {totalRecords > 0
            ? `${((pagination.current - 1) * pagination.pageSize) + 1}–${Math.min(pagination.current * pagination.pageSize, totalRecords)} of ${totalRecords} records`
            : 'No records'}
        </Text>
      </div>

      {/* ── Error ── */}
      {error && (
        <Alert
          type="error"
          message="Failed to load invoices"
          description={error}
          showIcon
          closable
          onClose={() => setError(null)}
          style={{ margin: '8px 16px' }}
        />
      )}

      {/* ── Table ── */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <Table<STIInvoice>
          columns={columns}
          dataSource={invoices}
          rowKey={(r) => String(r.sti_invoice_id)}
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{ y: 'calc(100vh - 260px)', x: 1050 }}
          onChange={handleTableChange}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total: totalRecords,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (total, range) => `${range[0]}–${range[1]} of ${total}`,
            size: 'small',
            style: { margin: '6px 12px' },
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={hasActiveFilters ? 'No invoices match your filters' : 'No STI invoices found'}
                style={{ padding: '40px 0' }}
              />
            ),
          }}
          rowClassName={() => 'sti-row'}
          bordered={false}
          onRow={(row) => ({
            onDoubleClick: () => setSelectedInvoice(row),
            style: { cursor: 'default' },
          })}
          summary={(pageData) => {
            if (pageData.length === 0) return null;
            const pgComm = pageData.reduce((s, r) => s + Number(r.commission_amt ?? 0), 0);
            return (
              <Table.Summary.Row style={{ background: '#f1f5f9', fontWeight: 600 }}>
                <Table.Summary.Cell index={0} colSpan={5}>
                  <Text strong style={{ fontSize: 11, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Page Total
                  </Text>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right">
                  <Text strong style={{ fontFamily: 'monospace', fontSize: 13, color: '#1e40af' }}>
                    {formatAmount(pgComm)}
                  </Text>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={6} colSpan={4} />
              </Table.Summary.Row>
            );
          }}
          className="sti-invoices-table"
        />
      </div>

      {/* ── Styles ── */}
      <style>{`
        .sti-invoices-table .ant-table-thead > tr > th {
          background: #f1f5f9 !important;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #64748b;
          padding: 8px 10px;
          border-bottom: 2px solid #e2e8f0 !important;
        }
        .sti-invoices-table .ant-table-thead > tr > th.ant-table-column-sort {
          background: #eff6ff !important;
          color: #3b82f6;
        }
        .sti-invoices-table .ant-table-tbody > tr > td {
          padding: 7px 10px;
          border-bottom: 1px solid #f1f5f9;
          transition: background 0.12s;
        }
        .sti-invoices-table .ant-table-tbody > tr:hover > td {
          background: #f0f9ff !important;
        }
        .sti-invoices-table .ant-table-tbody > tr.ant-table-row-selected > td {
          background: #eff6ff !important;
        }
        .sti-invoices-table .ant-table-summary > tr > td {
          border-top: 2px solid #e2e8f0;
          border-bottom: none;
        }
        .sti-invoices-table .ant-pagination {
          display: flex;
          align-items: center;
        }
      `}</style>

      {/* ── Drawer ── */}
      <InvoiceDrawer invoice={selectedInvoice} onClose={() => setSelectedInvoice(null)} />
    </div>
  );
};

export default STIInvoices;