// frontend/src/features/ar/ARClientsPage.tsx
import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  ConfigProvider,
  Flex,
  Input,
  InputNumber,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import type { TableColumnsType, TablePaginationConfig } from 'antd';
import type { SorterResult } from 'antd/es/table/interface';
import {
  ClearOutlined,
  DollarOutlined,
  DownloadOutlined,
  EyeOutlined,
  FilterOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { toast } from 'react-hot-toast';
import { formatCurrency } from '../../lib/ar-utils';
import { todayYmd } from '@/lib/dateFormat';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import api from '../../lib/api';
import { ReceivePaymentModalFinal } from './ReceivePaymentModalFinal';

const { Text } = Typography;

type ARCustomer = {
  id: string;
  name: string;
  code?: string;
  creditLimit: number;
  totalOutstanding: number;
  openInvoices?: number;
  hasOverdue?: boolean;
  overdueStatus?: string;
  currency?: string;
  debitTotal: number;
  creditTotal: number;
  unallocated_amount: number;
  unallocatedAmount: number;
  openInvoicesCount: number;
  credit_days?: number;
  type?: string;
  agingStatus?: string;
  client_id?: number;
};

interface ARClientsPageProps {
  onReceivePayment?: (customer: ARCustomer) => void;
  onViewLedger?: (customerId: string) => void;
  onViewDetails?: (customerId: string) => void;
}

type StatusFilter =
  | 'all'
  | 'outstanding'
  | 'open_invoices'
  | 'unallocated'
  | 'settled'
  | 'over_limit';

type SortBy = 'name' | 'outstanding' | 'debit' | 'credit' | 'credit_limit' | 'open_invoices';
type SortOrder = 'asc' | 'desc';

type AmountKey =
  | 'creditLimit'
  | 'debitTotal'
  | 'creditTotal'
  | 'unallocatedAmount'
  | 'totalOutstanding';

const AMOUNT_COLUMNS: {
  key: AmountKey;
  sortKey: SortBy;
  title: string;
  type?: 'danger' | 'success';
  strong?: boolean;
}[] = [
  { key: 'creditLimit', sortKey: 'credit_limit', title: 'Credit Limit' },
  { key: 'debitTotal', sortKey: 'debit', title: 'Debit', type: 'danger' },
  { key: 'creditTotal', sortKey: 'credit', title: 'Credit', type: 'success' },
  { key: 'unallocatedAmount', sortKey: 'outstanding', title: 'Unallocated' },
  { key: 'totalOutstanding', sortKey: 'outstanding', title: 'Outstanding', strong: true },
];

const STATUS_OPTIONS: { label: string; value: StatusFilter }[] = [
  { label: 'All Debtors', value: 'all' },
  { label: 'With Outstanding', value: 'outstanding' },
  { label: 'Open Invoices', value: 'open_invoices' },
  { label: 'Unallocated Credit', value: 'unallocated' },
  { label: 'Over Credit Limit', value: 'over_limit' },
  { label: 'Settled', value: 'settled' },
];

const SORT_PRESETS: { label: string; value: `${SortBy}:${SortOrder}` }[] = [
  { label: 'Name (A → Z)', value: 'name:asc' },
  { label: 'Name (Z → A)', value: 'name:desc' },
  { label: 'Outstanding (High → Low)', value: 'outstanding:desc' },
  { label: 'Outstanding (Low → High)', value: 'outstanding:asc' },
  { label: 'Open Invoices (Most)', value: 'open_invoices:desc' },
  { label: 'Debit (High → Low)', value: 'debit:desc' },
  { label: 'Credit Limit (High → Low)', value: 'credit_limit:desc' },
];

const normalizeCustomer = (c: any): ARCustomer => ({
  ...c,
  id: String(c.id),
  code: c.code || String(c.id ?? '').padStart(6, '0') || '—',
  creditLimit: Number(c.creditLimit ?? 0),
  debitTotal: Number(c.debitTotal ?? 0),
  creditTotal: Number(c.creditTotal ?? 0),
  unallocatedAmount: Number(c.unallocated_amount ?? 0),
  totalOutstanding: Number(c.totalOutstanding ?? 0),
  openInvoicesCount: Number(c.openInvoices ?? 0),
  hasOverdue: !!c.hasOverdue,
});

export const ARClientsPage: React.FC<ARClientsPageProps> = ({
  onReceivePayment,
  onViewDetails,
}) => {
  const navigate = useNavigate();
  const { currentFiscalPeriod } = useFiscalPeriod();

  const [customers, setCustomers] = useState<ARCustomer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [minOutstanding, setMinOutstanding] = useState<number | null>(null);
  const [debouncedMinOutstanding, setDebouncedMinOutstanding] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  const [paymentCustomer, setPaymentCustomer] = useState<ARCustomer | null>(null);

  // Debounce text & numeric inputs
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedMinOutstanding(minOutstanding);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [minOutstanding]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (debouncedSearch) count++;
    if (statusFilter !== 'all') count++;
    if (debouncedMinOutstanding !== null && debouncedMinOutstanding > 0) count++;
    if (sortBy !== 'name' || sortOrder !== 'asc') count++;
    return count;
  }, [debouncedSearch, statusFilter, debouncedMinOutstanding, sortBy, sortOrder]);

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setMinOutstanding(null);
    setDebouncedMinOutstanding(null);
    setSortBy('name');
    setSortOrder('asc');
    setPage(1);
  };

  const buildQueryParams = useCallback(
    (skip: number, limit: number) => ({
      skip,
      limit,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
      ...(debouncedMinOutstanding && debouncedMinOutstanding > 0
        ? { min_outstanding: debouncedMinOutstanding }
        : {}),
      sort_by: sortBy,
      sort_order: sortOrder,
    }),
    [debouncedSearch, statusFilter, debouncedMinOutstanding, sortBy, sortOrder],
  );

  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const skip = (page - 1) * pageSize;
      const response = await api.get('/ar/customers', {
        params: buildQueryParams(skip, pageSize),
      });
      const rows: any[] = response.data.data ?? [];
      setTotal(Number(response.data.total ?? rows.length));
      setCustomers(rows.map(normalizeCustomer));
    } catch (err) {
      console.error('Failed to load customers:', err);
      setError('Failed to load debtors. Please try again later.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, buildQueryParams]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers, currentFiscalPeriod]);

  const totals = useMemo(() => {
    const sum = (key: AmountKey | 'openInvoicesCount') =>
      customers.reduce((s, c) => s + (c[key] || 0), 0);
    return {
      creditLimit: sum('creditLimit'),
      debitTotal: sum('debitTotal'),
      creditTotal: sum('creditTotal'),
      unallocatedAmount: sum('unallocatedAmount'),
      totalOutstanding: sum('totalOutstanding'),
      openInvoicesCount: sum('openInvoicesCount'),
    };
  }, [customers]);

  const exportCSV = async () => {
    try {
      setExporting(true);
      const allRows: ARCustomer[] = [];
      let skip = 0;
      const batchSize = 500;
      while (true) {
        const res = await api.get('/ar/customers', {
          params: buildQueryParams(skip, batchSize),
        });
        const batch = (res.data.data ?? []).map(normalizeCustomer);
        allRows.push(...batch);
        if (allRows.length >= Number(res.data.total ?? 0) || batch.length < batchSize) break;
        skip += batchSize;
      }

      const headers = ['Debtor', 'Code', ...AMOUNT_COLUMNS.map((a) => a.title), 'Open Invoices'];
      const rows = allRows.map((c) => [
        c.name,
        c.code || '',
        ...AMOUNT_COLUMNS.map((a) => (c[a.key] || 0).toFixed(2)),
        c.openInvoicesCount,
      ]);
      const csv = [headers, ...rows]
        .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `receivables-${todayYmd()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  const viewDetails = (customer: ARCustomer) => {
    const numericId = customer.client_id ?? Number(customer.id);
    if (isNaN(numericId)) {
      toast.error('Invalid customer ID – please contact support');
      return;
    }
    onViewDetails?.(String(numericId));
    navigate(`/receivables/customers/${numericId}`);
  };

  const handleTableChange = (
    pagination: TablePaginationConfig,
    _filters: Record<string, any>,
    sorter: SorterResult<ARCustomer> | SorterResult<ARCustomer>[],
  ) => {
    // Handle sorting
    const singleSorter = Array.isArray(sorter) ? sorter[0] : sorter;
    if (singleSorter && singleSorter.columnKey) {
      const nextSortBy = singleSorter.columnKey as SortBy;
      const nextOrder: SortOrder = singleSorter.order === 'descend' ? 'desc' : 'asc';
      if (singleSorter.order) {
        if (nextSortBy !== sortBy || nextOrder !== sortOrder) {
          setSortBy(nextSortBy);
          setSortOrder(nextOrder);
          setPage(1);
          return;
        }
      } else if (sortBy !== 'name' || sortOrder !== 'asc') {
        setSortBy('name');
        setSortOrder('asc');
        setPage(1);
        return;
      }
    }

    // Handle pagination
    if (pagination.pageSize && pagination.pageSize !== pageSize) {
      setPageSize(pagination.pageSize);
      setPage(1);
    } else if (pagination.current) {
      setPage(pagination.current);
    }
  };

  const getAntSortOrder = (colSortKey: SortBy) => {
    if (sortBy !== colSortKey) return null;
    return sortOrder === 'desc' ? 'descend' : 'ascend';
  };

  const columns: TableColumnsType<ARCustomer> = [
    {
      title: 'Debtor Name',
      dataIndex: 'name',
      key: 'name',
      width: 230,
      fixed: 'left',
      ellipsis: true,
      sorter: true,
      sortOrder: getAntSortOrder('name'),
      render: (name: string, record) => {
        const isOverLimit =
          record.creditLimit > 0 && record.totalOutstanding > record.creditLimit;
        return (
          <Flex align="center" justify="space-between" gap={4}>
            <Text ellipsis={{ tooltip: name }}>{name}</Text>
            {isOverLimit && (
              <Tag color="red" style={{ marginInlineEnd: 0, fontSize: 10 }}>
                Over Limit
              </Tag>
            )}
          </Flex>
        );
      },
    },
    { title: 'Code', dataIndex: 'code', width: 90, align: 'center' },
    ...AMOUNT_COLUMNS.map(({ key, sortKey, title, type, strong }) => ({
      title,
      dataIndex: key,
      key: key === 'unallocatedAmount' ? 'unallocated' : sortKey,
      width: 135,
      align: 'right' as const,
      sorter: key !== 'unallocatedAmount',
      sortOrder: key !== 'unallocatedAmount' ? getAntSortOrder(sortKey) : null,
      render: (v: number) => (
        <Text type={type} strong={strong}>
          {formatCurrency(v || 0, false)}
        </Text>
      ),
    })),
    {
      title: 'Open',
      dataIndex: 'openInvoicesCount',
      key: 'open_invoices',
      width: 75,
      align: 'center',
      sorter: true,
      sortOrder: getAntSortOrder('open_invoices'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 90,
      fixed: 'right',
      align: 'center',
      render: (_, customer) => (
        <Space size={0}>
          <Tooltip title="View details">
            <Button
              type="text"
              size="small"
              aria-label="View details"
              icon={<EyeOutlined />}
              onClick={() => viewDetails(customer)}
            />
          </Tooltip>
          <Tooltip title="Generate receipt">
            <Button
              type="text"
              size="small"
              aria-label="Generate receipt"
              icon={<DollarOutlined />}
              onClick={() => {
                setPaymentCustomer(customer);
                onReceivePayment?.(customer);
              }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);

  return (
    <ConfigProvider theme={{ algorithm: theme.compactAlgorithm }}>
      <Flex vertical gap={8} style={{ height: '100%', padding: 8, background: '#fff' }}>
        {/* Row 1: Quick Status Segmented Bar + Actions */}
        <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
          <Segmented<StatusFilter>
            value={statusFilter}
            options={STATUS_OPTIONS}
            onChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
          />

          <Space>
            <Text type="secondary">
              Showing {startItem}–{endItem} of {total}
            </Text>
            <Button
              icon={<DownloadOutlined />}
              onClick={exportCSV}
              loading={exporting}
              disabled={total === 0}
            >
              Export CSV
            </Button>
          </Space>
        </Flex>

        {/* Row 2: Search, Min Outstanding, Sort Preset, Reset */}
        <Flex
          justify="space-between"
          align="center"
          wrap="wrap"
          gap={8}
          style={{
            padding: '6px 8px',
            background: '#fafafa',
            border: '1px solid #f0f0f0',
            borderRadius: 6,
          }}
        >
          <Flex align="center" wrap="wrap" gap={8}>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search debtor name or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 250 }}
            />

            <InputNumber
              min={0}
              placeholder="Min outstanding"
              value={minOutstanding}
              onChange={(val) => setMinOutstanding(val)}
              formatter={(value) => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
              parser={(value) => Number((value || '').replace(/,/g, ''))}
              style={{ width: 165 }}
              prefix={<FilterOutlined style={{ color: '#bfbfbf' }} />}
            />

            <Select
              value={`${sortBy}:${sortOrder}`}
              options={SORT_PRESETS}
              style={{ width: 205 }}
              onChange={(val) => {
                const [by, order] = val.split(':') as [SortBy, SortOrder];
                setSortBy(by);
                setSortOrder(order);
                setPage(1);
              }}
            />
          </Flex>

          {activeFilterCount > 0 && (
            <Badge count={activeFilterCount} size="small">
              <Button icon={<ClearOutlined />} onClick={resetFilters}>
                Reset Filters
              </Button>
            </Badge>
          )}
        </Flex>

        {error && (
          <Alert
            type="error"
            showIcon
            message={error}
            action={
              <Button size="small" onClick={fetchCustomers}>
                Retry
              </Button>
            }
          />
        )}

        <Table<ARCustomer>
          size="small"
          bordered
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={customers}
          onChange={handleTableChange}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '25', '50', '100'],
            showTotal: (t, range) => `${range[0]}-${range[1]} of ${t} debtors`,
            size: 'small',
          }}
          scroll={{ x: 1280, y: 'calc(100vh - 305px)' }}
          locale={{
            emptyText:
              activeFilterCount > 0
                ? 'No debtors match the selected filters'
                : 'No debtors found',
          }}
          summary={() => (
            <Table.Summary fixed>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0}>
                  <Text strong>PAGE TOTAL</Text>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={1} />
                {AMOUNT_COLUMNS.map(({ key, type }, i) => (
                  <Table.Summary.Cell key={key} index={i + 2} align="right">
                    <Text strong type={type}>
                      {formatCurrency(totals[key], false)}
                    </Text>
                  </Table.Summary.Cell>
                ))}
                <Table.Summary.Cell index={7} align="center">
                  <Text strong>{totals.openInvoicesCount}</Text>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={8} />
              </Table.Summary.Row>
            </Table.Summary>
          )}
        />
      </Flex>

      <ReceivePaymentModalFinal
        customer={paymentCustomer}
        isOpen={!!paymentCustomer}
        onClose={() => setPaymentCustomer(null)}
        onSuccess={fetchCustomers}
      />
    </ConfigProvider>
  );
};

export default ARClientsPage;